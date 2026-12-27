from fastapi import APIRouter, Depends, FastAPI, Header, HTTPException, Path as PathParam, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError, PyMongoError
import asyncio
import hashlib
import io
import json
import logging
import os
import random
import re
import secrets
import uuid
import zipfile
from contextlib import asynccontextmanager
from pathlib import Path
from pydantic import BaseModel, BeforeValidator, Field, field_validator
from typing import List, Optional, Literal
from typing_extensions import Annotated
from datetime import datetime, timezone, timedelta
from zoneinfo import ZoneInfo

from docx import Document
from docx.shared import Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH

try:
    from anthropic import AsyncAnthropic
except ImportError:  # needs Python 3.10+; without it the app uses curated prompts
    AsyncAnthropic = None


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ.get('MONGO_URL', 'mongodb://127.0.0.1:27017')
client = AsyncIOMotorClient(mongo_url, serverSelectionTimeoutMS=5000)
db = client[os.environ.get('DB_NAME', 'poets_muse')]

ANTHROPIC_API_KEY = os.environ.get('ANTHROPIC_API_KEY')
AI_MODEL = "claude-sonnet-5-6"
AI_TIMEOUT_SECONDS = float(os.environ.get('AI_TIMEOUT_SECONDS', '12'))

DEFAULT_CORS_ORIGINS = "http://localhost:8081,http://127.0.0.1:8081"
CORS_ORIGINS = [
    o.strip() for o in os.environ.get('CORS_ORIGINS', DEFAULT_CORS_ORIGINS).split(',') if o.strip()
]

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

_indexes_ready = False


async def ensure_indexes() -> None:
    """Create indexes once. Records without an owner (from before device keys) are ignored."""
    global _indexes_ready
    if _indexes_ready:
        return
    owned = {"owner": {"$type": "string"}}
    await db.drafts.create_index(
        [("owner", 1), ("prompt_id", 1)], unique=True, partialFilterExpression=owned)
    await db.drafts.create_index([("owner", 1), ("finished", 1), ("finished_at", -1)])
    await db.drafts.create_index([("owner", 1), ("updated_at", -1)])
    for coll in (db.history, db.favorites):
        await coll.create_index(
            [("owner", 1), ("id", 1)], unique=True, partialFilterExpression=owned)
        await coll.create_index([("owner", 1), ("created_at", -1)])
    _indexes_ready = True


@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        await ensure_indexes()
    except PyMongoError as e:
        # Keep serving so /api/health can report the problem; it retries this step.
        logger.error("MongoDB is not ready: %s", e)
    yield
    client.close()


app = FastAPI(title="The Poet's Muse API", lifespan=lifespan)
api_router = APIRouter(prefix="/api")


@app.exception_handler(PyMongoError)
async def database_error(_: Request, exc: PyMongoError):
    logger.error("Database error: %s", exc)
    return JSONResponse(status_code=503, content={"detail": "The database is unavailable. Please try again."})


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, exc: RequestValidationError):
    # The default handler echoes the submitted text back; leave it out.
    detail = [{"loc": list(e["loc"]), "msg": e["msg"], "type": e["type"]} for e in exc.errors()]
    return JSONResponse(status_code=422, content={"detail": detail})


# ------------------------- Ownership -------------------------

DEVICE_KEY_RE = re.compile(r"[A-Za-z0-9_-]{32,128}")


def owner_from_key(device_key: str) -> str:
    """Only a hash of the key is stored, so database contents cannot be used as a key."""
    return hashlib.sha256(device_key.encode()).hexdigest()


async def current_owner(x_device_key: Optional[str] = Header(default=None)) -> str:
    if not x_device_key or not DEVICE_KEY_RE.fullmatch(x_device_key):
        raise HTTPException(status_code=401, detail="Missing or invalid device key")
    return owner_from_key(x_device_key)


async def user_today(x_timezone: Optional[str] = Header(default=None)):
    try:
        tz = ZoneInfo(x_timezone) if x_timezone else timezone.utc
    except Exception:
        tz = timezone.utc
    return datetime.now(tz).date()


Owner = Annotated[str, Depends(current_owner)]
Today = Annotated[object, Depends(user_today)]
ItemId = Annotated[str, PathParam(min_length=1, max_length=100)]

Category = Literal["romantic", "grief", "whimsical", "milestone", "oddly_specific", "hope", "spiritual"]
ALL_CATEGORIES = ["romantic", "grief", "whimsical", "milestone", "oddly_specific", "hope", "spiritual"]


# ------------------------- Models -------------------------

MAX_POEM_CHARS = 50_000
MAX_CHAPBOOK_POEMS = 500


def clean_text(value: str) -> str:
    """Drop characters that MongoDB or Word cannot store: control codes and broken emoji halves."""
    return "".join(
        c for c in value
        if c in "\n\r\t" or (ord(c) >= 32 and not 0xD800 <= ord(c) <= 0xDFFF and c not in "\ufffe\uffff")
    )


Clean = BeforeValidator(lambda v: clean_text(v) if isinstance(v, str) else v)

class Prompt(BaseModel):
    id: Annotated[str, Field(min_length=1, max_length=100)] = Field(
        default_factory=lambda: str(uuid.uuid4()))
    persona: Annotated[str, Field(max_length=200), Clean]
    scenario: Annotated[str, Field(max_length=4000), Clean]
    category: Category
    source: Literal["curated", "ai"] = "curated"
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


class GenerateRequest(BaseModel):
    category: Optional[str] = None  # one of ALL_CATEGORIES or "all"


class SaveFavoriteRequest(BaseModel):
    prompt: Prompt


class DraftPayload(BaseModel):
    text: Annotated[str, Field(max_length=MAX_POEM_CHARS), Clean]


class Draft(BaseModel):
    prompt_id: str
    text: str
    updated_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    word_count: int = 0
    finished: bool = False
    finished_at: Optional[str] = None
    prompt_snapshot: Optional[dict] = None


class Stats(BaseModel):
    current_streak: int = 0
    longest_streak: int = 0
    last_activity_date: Optional[str] = None
    poems_written: int = 0


class Profile(BaseModel):
    handle: str = ""
    commission_url: str = ""
    watermark_enabled: bool = False


class ProfilePayload(BaseModel):
    handle: Optional[Annotated[str, Field(max_length=200), Clean]] = None
    commission_url: Optional[Annotated[str, Field(max_length=500), Clean]] = None
    watermark_enabled: Optional[bool] = None

    @field_validator("commission_url")
    @classmethod
    def check_url(cls, v: Optional[str]) -> Optional[str]:
        v = (v or "").strip() if v is not None else None
        if v and (re.search(r"\s", v) or (":" in v.split("/")[0] and not re.match(r"https?://", v, re.I))):
            raise ValueError("Enter a web address such as janepoet.co or https://janepoet.co")
        return v


# ------------------------- Curated library -------------------------

CURATED: List[dict] = [
    # Romantic
    {"persona": "Marcus, 34", "category": "romantic", "scenario": "My wife and I are celebrating our 10th anniversary next week. We met at a laundromat on a rainy Tuesday, and she was reading 'The Little Prince.' Could you write something about rain, fresh linens, and quiet beginnings?"},
    {"persona": "Priya, 28", "category": "romantic", "scenario": "I'm proposing to my girlfriend on Saturday. She's a marine biologist obsessed with bioluminescence. Can you write a poem about glowing things in dark places?"},
    {"persona": "Theo, 41", "category": "romantic", "scenario": "My husband still slow-dances with me in the kitchen, 17 years later, usually to whatever's on the radio. Write something about unfinished songs, please?"},
    {"persona": "Jamie, 23", "category": "romantic", "scenario": "I have a first date on Friday. It's someone I've liked for three years. I'd like a little poem about hope you can fold into a pocket."},
    {"persona": "Elena, 52", "category": "romantic", "scenario": "My partner of 20 years is finally learning to read English. Could you write a poem simple enough for her to read aloud to me on Sunday morning?"},
    {"persona": "Devon, 37", "category": "romantic", "scenario": "My boyfriend works night shifts at a hospital. I leave him little notes on the fridge. Could you write one about coffee pots and the blue hour?"},
    {"persona": "Ines, 29", "category": "romantic", "scenario": "I want to tell my best friend I've loved her for six years. Something that sounds more like a breeze than a confession, please."},
    {"persona": "Ollie, 45", "category": "romantic", "scenario": "My wife is recovering from surgery. I want her to feel beautiful. Write about scars as punctuation, if that makes sense?"},

    # Grief / memorial
    {"persona": "Sam, 31", "category": "grief", "scenario": "My grandfather passed last month. He was a lighthouse keeper in Maine for 40 years. Could you write something about the patience of light?"},
    {"persona": "Rosa, 58", "category": "grief", "scenario": "We lost our rescue dog, Biscuit, on Tuesday. He only had three legs but ran like he had five. Write something warm for us?"},
    {"persona": "Akio, 39", "category": "grief", "scenario": "My mother died in May. She was a seamstress and kept buttons in an old tin. I still can't open it. Could you write about things we keep closed?"},
    {"persona": "Lena, 27", "category": "grief", "scenario": "My sister would have turned 30 this week. She loved citrus perfume and arguing with me. Something bittersweet, please."},
    {"persona": "Harold, 71", "category": "grief", "scenario": "My wife Margaret passed in February after 49 years of marriage. She hummed while gardening. Could you write me something I can leave at her bench?"},
    {"persona": "Nia, 34", "category": "grief", "scenario": "My best friend died too young. She wanted to sail around the world. Could you write a poem that sounds like wind in rigging?"},
    {"persona": "Tobias, 46", "category": "grief", "scenario": "We miscarried our second child last autumn. We named her Wren. Could you write something soft about names we almost said?"},
    {"persona": "Clara, 63", "category": "grief", "scenario": "My father had dementia for six years. He forgot our names but never forgot the words to 'Moon River.' Write about that, please?"},

    # Whimsical / funny
    {"persona": "Brady, 19", "category": "whimsical", "scenario": "My roommate's cat, Senator Fluffington, has been staring at the microwave for exactly 14 minutes. Write a poem honoring his vigilance?"},
    {"persona": "Max, 33", "category": "whimsical", "scenario": "My sourdough starter turns seven this week. His name is Clint Yeastwood. Please write a birthday ode fit for a fermented legend."},
    {"persona": "Yuki, 26", "category": "whimsical", "scenario": "I just named my new houseplant 'The Honorable Judge Pothos.' Write a poem welcoming him to the bench."},
    {"persona": "Freddie, 38", "category": "whimsical", "scenario": "My rubber duck survived a 40-minute ride in the dishwasher. Could you write something heroic about him?"},
    {"persona": "Cassie, 24", "category": "whimsical", "scenario": "I just discovered my grandmother was a roller derby champion in 1968 under the name 'Mildred Malice.' Please immortalize her."},
    {"persona": "Ravi, 42", "category": "whimsical", "scenario": "My car has been making a sound I can only describe as 'a duck with opinions.' Write a poem from the car's perspective?"},
    {"persona": "Georgia, 30", "category": "whimsical", "scenario": "I won a pie-eating contest at the county fair. Blueberry division. Please grant me the verse I deserve."},

    # Milestones
    {"persona": "Maria, 48", "category": "milestone", "scenario": "My daughter graduates from medical school on Friday. She's wanted this since she was six and made a stethoscope out of string. Write something I can slip into her card?"},
    {"persona": "Dana, 36", "category": "milestone", "scenario": "Our son took his first steps yesterday. Straight into the dog. Could you write something about beginnings that tumble?"},
    {"persona": "Abel, 29", "category": "milestone", "scenario": "I just got my U.S. citizenship this morning after eight years. I'm from Eritrea. Could you write something about two homes?"},
    {"persona": "Willa, 55", "category": "milestone", "scenario": "My wife is retiring after 32 years of teaching first grade. She's taught 700 kids to read. Please write something worthy of that."},
    {"persona": "Jordan, 27", "category": "milestone", "scenario": "I've been sober for one year today. Could you write a poem about ordinary Tuesdays?"},
    {"persona": "Omar, 44", "category": "milestone", "scenario": "My dad is turning 80. He worked on boat engines his whole life. Could you write something that sounds like a tide coming in?"},
    {"persona": "Hattie, 68", "category": "milestone", "scenario": "I just finished my first marathon. I'm 68. Could you write me a finisher's poem that doesn't rhyme 'run' with 'fun'?"},
    {"persona": "Leo, 21", "category": "milestone", "scenario": "My twin sister and I are leaving for different colleges next week. Could you write something we can each keep half of?"},

    # Oddly specific
    {"persona": "Bernadette, 57", "category": "oddly_specific", "scenario": "I've been the town's volunteer clock-winder for 22 years. The courthouse clock is named 'Old Hortense.' Could you write a poem from her perspective?"},
    {"persona": "Gus, 40", "category": "oddly_specific", "scenario": "I drive a Zamboni at a minor league hockey arena in Saskatchewan. Could you write something about the dignity of smooth ice?"},
    {"persona": "Pilar, 33", "category": "oddly_specific", "scenario": "I collect other people's discarded grocery lists from parking lots. I have 1,200. Write something about strangers' handwriting?"},
    {"persona": "Declan, 26", "category": "oddly_specific", "scenario": "I'm a cheesemonger and I'm genuinely in love with a particular wheel of aged gouda. Please write a sonnet. (Seriously.)"},
    {"persona": "Saoirse, 31", "category": "oddly_specific", "scenario": "I'm a night janitor at a planetarium. Could you write something from the perspective of the mop at 3am?"},
    {"persona": "Benny, 52", "category": "oddly_specific", "scenario": "I'm a professional mermaid at a tourist attraction in Florida. I've been one since 1994. Could you write a poem about holding your breath for tips?"},
    {"persona": "Margot, 61", "category": "oddly_specific", "scenario": "I'm a cemetery tour guide. My favorite resident is an 1890s piano teacher named Eliza. Could you write Eliza a postcard from the present?"},
    {"persona": "Vincent, 35", "category": "oddly_specific", "scenario": "I have kept a log of every stranger's umbrella I've seen get inverted by wind since 2019. I have 88 entries. Please honor them."},
    {"persona": "Iris, 44", "category": "oddly_specific", "scenario": "I'm a fortune cookie writer. I've written 14,000 fortunes. Could you write a poem that could fit inside one?"},
    {"persona": "Rafa, 39", "category": "oddly_specific", "scenario": "I own a tiny lighthouse-shaped mailbox I bought at a flea market in 1998. It has survived three moves. Write something about small loyal things?"},

    # Hope
    {"persona": "Anjali, 26", "category": "hope", "scenario": "I start chemo on Monday. My niece gave me a drawing of a sunflower and told me to 'grow down if you need to.' Could you write a poem I can tape inside my hospital gown?"},
    {"persona": "Marcus, 47", "category": "hope", "scenario": "I'm three weeks into rebuilding my life after bankruptcy. I planted tomato seeds on the fire escape. Could you write something about stubborn green things?"},
    {"persona": "Yuki, 22", "category": "hope", "scenario": "I came out to my parents last week. They're trying. Could you write me a poem about thawing that doesn't rush the spring?"},
    {"persona": "Denise, 58", "category": "hope", "scenario": "My husband has been in recovery for 90 days. I want to leave him a note in his lunch tomorrow. Write me something quiet and certain?"},
    {"persona": "Kofi, 31", "category": "hope", "scenario": "I just got my green card after six years of waiting. Could you write a poem about finally unpacking the last box?"},
    {"persona": "Alma, 43", "category": "hope", "scenario": "My teenage daughter smiled at me yesterday for the first time in months. Could you write something about small weather changes?"},
    {"persona": "Jude, 36", "category": "hope", "scenario": "I'm leaving a 14-year job to try being a woodworker. My dad built birdhouses. Please write something about hands that remember."},

    # Spiritual
    {"persona": "Sister Marguerite, 74", "category": "spiritual", "scenario": "I've been a nun for 52 years. I still don't have God figured out. Could you write a poem about faith as a wobbly table?"},
    {"persona": "Ari, 34", "category": "spiritual", "scenario": "I light a yahrzeit candle for my mother every year. I like to sit with it until it goes out. Write something about keeping watch?"},
    {"persona": "Noor, 29", "category": "spiritual", "scenario": "I prayed at sunrise in three countries this year. Could you write a poem about the same sky looking different depending on where you stand?"},
    {"persona": "Tomas, 41", "category": "spiritual", "scenario": "I left the church I grew up in. I still miss the hymns. Could you write something tender for the part of me that still kneels?"},
    {"persona": "Ingrid, 62", "category": "spiritual", "scenario": "I was baptized in a cold river at 14. I haven't been back. Could you write about rivers that remember us?"},
    {"persona": "Wren, 27", "category": "spiritual", "scenario": "I started meditating after my panic attacks got bad. My teacher keeps saying 'sit with the wolf.' Could you write that into a poem?"},
    {"persona": "Eamon, 55", "category": "spiritual", "scenario": "I take walks in the cemetery near my house and say hello to strangers' names. Could you write something about borrowed grief?"},
]


# ------------------------- AI generation -------------------------

AI_PROMPT_SCHEMA = {
    "type": "object",
    "properties": {"persona": {"type": "string"}, "scenario": {"type": "string"}},
    "required": ["persona", "scenario"],
    "additionalProperties": False,
}


async def generate_ai_prompt(category: Optional[str] = None) -> dict:
    """Generate a fresh prompt scenario using Claude. Falls back to a curated prompt."""
    chosen = category if category and category in ALL_CATEGORIES else random.choice(ALL_CATEGORIES)

    category_descriptions = {
        "romantic": "a romantic request — for a partner, proposal, anniversary, or quiet love",
        "grief": "a grief or memorial request — for someone who has died, including pets or miscarriages; handle with warmth and tenderness",
        "whimsical": "a whimsical or funny request — silly scenarios, pets with dignified titles, absurd small victories",
        "milestone": "a life milestone — graduation, new citizenship, retirement, sobriety anniversary, first steps, birthdays",
        "oddly_specific": "an oddly specific, charmingly weird request — niche jobs, strange hobbies, peculiar objects",
        "hope": "a hopeful request — recovery, new beginnings, reconciliation, small brave starts; unsentimental but warm",
        "spiritual": "a spiritual or contemplative request — faith (any tradition or none), doubt, prayer, meditation, the sacred in ordinary moments",
    }

    system_message = (
        "You are a random stranger approaching a typewriter poet at their street-side desk. "
        "The poet's sign reads: 'What can I write for you about?'\n\n"
        "You must write a short, authentic-feeling REQUEST for a custom poem. The user is the poet. "
        "Do NOT write the poem itself — only the request.\n\n"
        "Guidelines:\n"
        "- Sound like a real human — warm, specific, a little vulnerable or funny\n"
        "- Include ONE concrete sensory detail (a song, a smell, an object, a name)\n"
        "- Keep it to 2-4 sentences\n"
        "- Never meta-comment; never mention AI; never write the poem\n"
        "- Vary personas: age, gender, background, profession\n\n"
        "persona is a first name and age, like 'Marcus, 47'. scenario is the request itself."
    )

    try:
        if AsyncAnthropic is None:
            raise RuntimeError("The anthropic package is not installed")

        async with AsyncAnthropic(
            api_key=ANTHROPIC_API_KEY, timeout=AI_TIMEOUT_SECONDS, max_retries=0,
        ) as ai:
            # The SDK timeout applies to each read, so wait_for caps the total.
            response = await asyncio.wait_for(ai.messages.create(
                model=AI_MODEL,
                max_tokens=2000,
                system=system_message,
                messages=[{
                    "role": "user",
                    "content": f"Give me a fresh request of this kind: {category_descriptions[chosen]}. "
                               "Make it feel unlike anything common.",
                }],
                output_config={"effort": "low", "format": {"type": "json_schema", "schema": AI_PROMPT_SCHEMA}},
            ), AI_TIMEOUT_SECONDS)
        if response.stop_reason != "end_turn":
            raise ValueError(f"no usable reply: {response.stop_reason}")
        data = json.loads([block.text for block in response.content if block.type == "text"][-1])
        persona = clean_text(str(data.get("persona") or "A stranger")).strip()[:200]
        scenario = clean_text(str(data.get("scenario") or "")).strip()[:4000]
        if not scenario:
            raise ValueError("empty scenario")
        return {"persona": persona, "scenario": scenario, "category": chosen, "source": "ai"}
    except Exception as e:
        logger.warning("AI generation failed, falling back to curated: %r", e)
        pool = [p for p in CURATED if p["category"] == chosen]
        pick = random.choice(pool)
        return {**pick, "source": "curated"}


def pick_curated(category: Optional[str]) -> dict:
    if category and category in ALL_CATEGORIES:
        pool = [p for p in CURATED if p["category"] == category]
    else:
        pool = CURATED
    pick = random.choice(pool)
    return {**pick, "source": "curated"}


# ------------------------- Database helpers -------------------------

HIDDEN = {"_id": 0, "owner": 0}


async def _upsert(coll, key: dict, update) -> dict:
    """Atomic upsert. Two simultaneous first writes can collide on the unique index; the retry updates."""
    for attempt in range(3):
        try:
            return await coll.find_one_and_update(
                key, update, projection=HIDDEN, upsert=True, return_document=ReturnDocument.AFTER)
        except DuplicateKeyError:
            if attempt == 2:
                raise


# ------------------------- Routes -------------------------

@api_router.get("/")
async def root():
    return {"message": "Poet's Muse API", "prompts_in_library": len(CURATED)}


@api_router.get("/health")
async def health():
    """Ready only when the database answers. GET /api/ stays a simple liveness check."""
    await db.command("ping")
    await ensure_indexes()
    return {"status": "ok"}


@api_router.post("/devices")
async def create_device():
    """Issue a random key that identifies this device's poems. It is never stored in readable form."""
    return {"device_key": secrets.token_urlsafe(32)}


@api_router.delete("/data")
async def delete_all_data(owner: Owner):
    """Permanently delete everything stored for this device key."""
    deleted = 0
    for coll in (db.history, db.favorites, db.drafts):
        deleted += (await coll.delete_many({"owner": owner})).deleted_count
    for coll in (db.stats, db.profile):
        deleted += (await coll.delete_one({"_id": owner})).deleted_count
    return {"deleted": deleted}


@api_router.post("/prompts/generate", response_model=Prompt)
async def generate_prompt(req: GenerateRequest, owner: Owner, today: Today):
    category = req.category if req.category and req.category != "all" else None

    # Hybrid: ~50% AI, 50% curated
    use_ai = bool(ANTHROPIC_API_KEY) and random.random() < 0.5
    data = await generate_ai_prompt(category) if use_ai else pick_curated(category)

    prompt = Prompt(**data)
    await db.history.insert_one({**prompt.model_dump(), "owner": owner})
    # Activity counts toward the streak even without writing
    await _bump_streak(owner, today)
    return prompt


@api_router.get("/prompts/history", response_model=List[Prompt])
async def get_history(owner: Owner):
    return await db.history.find({"owner": owner}, HIDDEN).sort("created_at", -1).to_list(50)


@api_router.delete("/prompts/history/{prompt_id}")
async def delete_history_item(prompt_id: ItemId, owner: Owner):
    result = await db.history.delete_one({"owner": owner, "id": prompt_id})
    return {"deleted": result.deleted_count}


@api_router.delete("/prompts/history")
async def clear_history(owner: Owner):
    result = await db.history.delete_many({"owner": owner})
    return {"deleted": result.deleted_count}


@api_router.post("/prompts/favorites", response_model=Prompt)
async def save_favorite(req: SaveFavoriteRequest, owner: Owner):
    key = {"owner": owner, "id": req.prompt.id}
    return await _upsert(db.favorites, key, {"$setOnInsert": {**req.prompt.model_dump(), "owner": owner}})


@api_router.get("/prompts/favorites", response_model=List[Prompt])
async def get_favorites(owner: Owner):
    return await db.favorites.find({"owner": owner}, HIDDEN).sort("created_at", -1).to_list(200)


@api_router.delete("/prompts/favorites/{prompt_id}")
async def delete_favorite(prompt_id: ItemId, owner: Owner):
    result = await db.favorites.delete_one({"owner": owner, "id": prompt_id})
    return {"deleted": result.deleted_count}


@api_router.get("/prompts/categories")
async def list_categories():
    return {
        "categories": [
            {"key": "all", "label": "All"},
            {"key": "romantic", "label": "Romantic"},
            {"key": "grief", "label": "Grief"},
            {"key": "hope", "label": "Hope"},
            {"key": "spiritual", "label": "Spiritual"},
            {"key": "whimsical", "label": "Whimsical"},
            {"key": "milestone", "label": "Milestones"},
            {"key": "oddly_specific", "label": "Oddly Specific"},
        ]
    }


# ------------------------- Drafts & Stats -------------------------

def _word_count(text: str) -> int:
    return len([w for w in text.strip().split() if w])


async def _bump_streak(owner: str, today) -> None:
    """Record activity for `today` (the user's local date) in one atomic update."""
    now, yesterday = today.isoformat(), (today - timedelta(days=1)).isoformat()
    last = {"$ifNull": ["$last_activity_date", ""]}
    current = {"$ifNull": ["$current_streak", 0]}
    await _upsert(db.stats, {"_id": owner}, [
        {"$set": {
            "current_streak": {"$switch": {
                "branches": [
                    # ">=" also covers travelling west, where the local date can go backwards
                    {"case": {"$gte": [last, now]}, "then": current},
                    {"case": {"$eq": [last, yesterday]}, "then": {"$add": [current, 1]}},
                ],
                "default": 1,
            }},
            "last_activity_date": {"$cond": [{"$gt": [last, now]}, last, now]},
        }},
        {"$set": {"longest_streak": {"$max": [{"$ifNull": ["$longest_streak", 0]}, "$current_streak"]}}},
    ])


@api_router.get("/stats", response_model=Stats)
async def get_stats(owner: Owner):
    doc = await db.stats.find_one({"_id": owner}) or {}
    return Stats(
        current_streak=doc.get("current_streak", 0),
        longest_streak=doc.get("longest_streak", 0),
        last_activity_date=doc.get("last_activity_date"),
        # Counted from the poems themselves, so it can never drift
        poems_written=await db.drafts.count_documents({"owner": owner, "word_count": {"$gt": 0}}),
    )


@api_router.get("/drafts/{prompt_id}", response_model=Draft)
async def get_draft(prompt_id: ItemId, owner: Owner):
    doc = await db.drafts.find_one({"owner": owner, "prompt_id": prompt_id}, HIDDEN)
    return doc or Draft(prompt_id=prompt_id, text="", word_count=0)


@api_router.put("/drafts/{prompt_id}", response_model=Draft)
async def save_draft(prompt_id: ItemId, payload: DraftPayload, owner: Owner, today: Today):
    key = {"owner": owner, "prompt_id": prompt_id}
    fields = {
        "text": payload.text,
        "word_count": _word_count(payload.text),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }

    if not payload.text.strip():
        # A blank poem cannot be finished, and a blank draft is not worth creating.
        doc = await db.drafts.find_one_and_update(
            key, {"$set": {**fields, "finished": False, "finished_at": None}},
            projection=HIDDEN, return_document=ReturnDocument.AFTER)
        return doc or Draft(prompt_id=prompt_id, text="", word_count=0)

    doc = await _upsert(db.drafts, key, {
        "$set": fields,
        "$setOnInsert": {"finished": False, "finished_at": None},
    })
    if not doc.get("prompt_snapshot"):
        # Keep the request with the poem, so clearing History later cannot lose it.
        snapshot = await _prompt_snapshot(owner, prompt_id)
        if snapshot:
            await db.drafts.update_one(key, {"$set": {"prompt_snapshot": snapshot}})
            doc["prompt_snapshot"] = snapshot
    await _bump_streak(owner, today)
    return doc


async def _prompt_snapshot(owner: str, prompt_id: str) -> Optional[dict]:
    key = {"owner": owner, "id": prompt_id}
    return await db.history.find_one(key, HIDDEN) or await db.favorites.find_one(key, HIDDEN)


@api_router.post("/drafts/{prompt_id}/finish", response_model=Draft)
async def finish_draft(prompt_id: ItemId, owner: Owner, today: Today):
    doc = await db.drafts.find_one_and_update(
        {"owner": owner, "prompt_id": prompt_id, "word_count": {"$gt": 0}},
        {"$set": {"finished": True, "finished_at": datetime.now(timezone.utc).isoformat()}},
        projection=HIDDEN, return_document=ReturnDocument.AFTER)
    if not doc:
        raise HTTPException(status_code=400, detail="Cannot finish an empty draft")
    await _bump_streak(owner, today)
    return doc


@api_router.post("/drafts/{prompt_id}/unfinish", response_model=Draft)
async def unfinish_draft(prompt_id: ItemId, owner: Owner):
    doc = await db.drafts.find_one_and_update(
        {"owner": owner, "prompt_id": prompt_id},
        {"$set": {"finished": False, "finished_at": None}},
        projection=HIDDEN, return_document=ReturnDocument.AFTER)
    if not doc:
        raise HTTPException(status_code=404, detail="No draft")
    return doc


async def _finished_drafts(owner: str) -> List[dict]:
    return await db.drafts.find(
        {"owner": owner, "finished": True}, HIDDEN).sort("finished_at", -1).to_list(500)


@api_router.get("/completed")
async def list_completed(owner: Owner):
    return [
        {"draft": Draft(**d).model_dump(), "prompt": d.get("prompt_snapshot")}
        for d in await _finished_drafts(owner)
    ]


# ------------------------- Chapbook DOCX + Portfolio ZIP -------------------------

class ChapbookDocxRequest(BaseModel):
    title: Annotated[str, Field(max_length=200), Clean] = "Letters from Strangers"
    # Empty means "every finished poem"
    prompt_ids: List[str] = Field(default_factory=list, max_length=MAX_CHAPBOOK_POEMS)


def _safe_filename(s: str) -> str:
    s = re.sub(r"[^A-Za-z0-9_\- ]+", "", s).strip().replace(" ", "-")
    return s[:60] or "untitled"


async def _profile_doc(owner: str) -> dict:
    doc = await db.profile.find_one({"_id": owner}, {"_id": 0}) or {
        "handle": "", "commission_url": "", "watermark_enabled": False,
    }
    return doc


@api_router.post("/chapbook/docx")
async def chapbook_docx(req: ChapbookDocxRequest, owner: Owner):
    # Gather finished drafts matching the requested prompt_ids (preserve selection order).
    finished = await _finished_drafts(owner)
    if not finished:
        raise HTTPException(status_code=400, detail="No finished poems to compile")
    picks = finished
    if req.prompt_ids:
        index = {d["prompt_id"]: d for d in finished}
        picks = [index[pid] for pid in dict.fromkeys(req.prompt_ids) if pid in index]
        if not picks:
            raise HTTPException(status_code=400, detail="None of the selected poems are finished")

    profile = await _profile_doc(owner)
    wm_on = bool(profile.get("watermark_enabled"))
    handle = profile.get("handle", "")
    url = profile.get("commission_url", "")
    watermark = " · ".join(x for x in [f"@{handle}" if handle else "", url] if x) if wm_on else ""

    doc = Document()
    # Use built-in Normal style so the doc opens cleanly in Word / Pages / Google Docs.
    style = doc.styles["Normal"]
    style.font.name = "Courier New"
    style.font.size = Pt(11)

    # Cover
    cover_kicker = doc.add_paragraph()
    cover_kicker.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = cover_kicker.add_run("— A CHAPBOOK —")
    r.font.size = Pt(10); r.bold = True
    r.font.color.rgb = RGBColor(0x6A, 0x65, 0x5F)

    for _ in range(6):
        doc.add_paragraph()

    title_p = doc.add_paragraph()
    title_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    tr = title_p.add_run(req.title)
    tr.font.size = Pt(28); tr.bold = True
    tr.font.name = "Georgia"

    author_p = doc.add_paragraph()
    author_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    ar = author_p.add_run(f"by @{handle}" if handle else "by anonymous")
    ar.font.size = Pt(13)

    if watermark:
        wm_p = doc.add_paragraph()
        wm_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        wr = wm_p.add_run(f"commissioned by {watermark}")
        wr.font.size = Pt(10)
        wr.font.color.rgb = RGBColor(0xBA, 0x32, 0x28)
        wr.bold = True

    doc.add_page_break()

    for i, d in enumerate(picks, start=1):
        snap = d.get("prompt_snapshot") or {}

        kicker = doc.add_paragraph()
        kr = kicker.add_run(
            f"— { (snap.get('category') or 'a request').upper() } · {str(i).zfill(2)} —"
        )
        kr.font.size = Pt(9); kr.bold = True
        kr.font.color.rgb = RGBColor(0x6A, 0x65, 0x5F)

        if snap.get("persona"):
            p = doc.add_paragraph()
            pr = p.add_run(f"From: {snap['persona']}")
            pr.bold = True; pr.font.size = Pt(11)

        if snap.get("scenario"):
            doc.add_paragraph(snap["scenario"])

        # separator
        sep = doc.add_paragraph("— — —")
        sep.alignment = WD_ALIGN_PARAGRAPH.CENTER

        poem = doc.add_paragraph()
        pr = poem.add_run(d.get("text", ""))
        pr.font.size = Pt(12)

        footer = doc.add_paragraph()
        footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
        fr = footer.add_run(f"{req.title}  ·  {str(i).zfill(2)}")
        fr.font.size = Pt(8); fr.font.color.rgb = RGBColor(0x9A, 0x95, 0x8D)

        if i != len(picks):
            doc.add_page_break()

    buf = io.BytesIO()
    doc.save(buf)
    buf.seek(0)
    filename = _safe_filename(req.title) + ".docx"
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@api_router.get("/portfolio/zip")
async def portfolio_zip(owner: Owner):
    finished = await _finished_drafts(owner)
    if not finished:
        raise HTTPException(status_code=404, detail="No finished poems yet")
    profile = await _profile_doc(owner)
    handle = profile.get("handle", "")

    buf = io.BytesIO()
    readme_lines = [
        "POET'S MUSE — Portfolio Export",
        f"Exported: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}",
        f"Poet: @{handle}" if handle else "Poet: anonymous",
        f"Total finished poems: {len(finished)}",
        "",
        "Each .txt file below contains one finished poem along with the original stranger's request.",
        "",
    ]

    with zipfile.ZipFile(buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        used = set()
        for i, d in enumerate(finished, start=1):
            snap = d.get("prompt_snapshot") or {}
            finished_at = (d.get("finished_at") or "")[:10]  # YYYY-MM-DD
            persona_slug = _safe_filename(snap.get("persona", "poem"))
            base = f"{finished_at or 'undated'}_{str(i).zfill(3)}_{persona_slug}"
            name = f"{base}.txt"
            while name in used:
                name = f"{base}_{uuid.uuid4().hex[:4]}.txt"
            used.add(name)

            body_parts = [
                f"— { (snap.get('category') or 'a request').upper() } —",
                f"Finished: {d.get('finished_at') or ''}",
                "",
                f"From: {snap.get('persona', '')}",
                "",
                snap.get("scenario", ""),
                "",
                "— — —",
                "",
                d.get("text", ""),
            ]
            zf.writestr(name, "\n".join(body_parts))
            readme_lines.append(f"{i:3d}. {name}  —  {snap.get('persona','')}")

        zf.writestr("README.txt", "\n".join(readme_lines))

    buf.seek(0)
    filename = f"poets-muse-portfolio-{datetime.now(timezone.utc).strftime('%Y%m%d')}.zip"
    return StreamingResponse(
        buf,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@api_router.delete("/drafts/{prompt_id}")
async def delete_draft(prompt_id: ItemId, owner: Owner):
    result = await db.drafts.delete_one({"owner": owner, "prompt_id": prompt_id})
    return {"deleted": result.deleted_count}


@api_router.get("/drafts", response_model=List[Draft])
async def list_drafts(owner: Owner):
    return await db.drafts.find({"owner": owner}, HIDDEN).sort("updated_at", -1).to_list(200)


# ------------------------- Profile (poet handle / watermark) -------------------------

@api_router.get("/profile", response_model=Profile)
async def get_profile(owner: Owner):
    return await _profile_doc(owner)


@api_router.put("/profile", response_model=Profile)
async def update_profile(payload: ProfilePayload, owner: Owner):
    changes = {}
    if payload.handle is not None:
        changes["handle"] = payload.handle.strip().lstrip("@")[:40]
    if payload.commission_url is not None:
        changes["commission_url"] = payload.commission_url[:120]
    if payload.watermark_enabled is not None:
        changes["watermark_enabled"] = payload.watermark_enabled
    if changes:
        await _upsert(db.profile, {"_id": owner}, {"$set": changes})
    return await _profile_doc(owner)


app.include_router(api_router)


# Public web pages for the App Store listing. Keep the wording the same as
# frontend/app/privacy.tsx and frontend/app/support.tsx.
@app.api_route("/privacy", methods=["GET", "HEAD"], include_in_schema=False)
async def privacy_page():
    return FileResponse(ROOT_DIR / "pages" / "privacy.html")


@app.api_route("/support", methods=["GET", "HEAD"], include_in_schema=False)
async def support_page():
    return FileResponse(ROOT_DIR / "pages" / "support.html")


# Phones do not use CORS. Browsers may only call the API from these sites.
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Content-Type", "X-Device-Key", "X-Timezone"],
)
