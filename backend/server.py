from fastapi import FastAPI, APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import io
import zipfile
import logging
import random
import re
import uuid
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Literal
from datetime import datetime, timezone, date, timedelta

from docx import Document
from docx.shared import Pt, RGBColor, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH

from emergentintegrations.llm.chat import LlmChat, UserMessage


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

EMERGENT_LLM_KEY = os.environ.get('EMERGENT_LLM_KEY')

app = FastAPI()
api_router = APIRouter(prefix="/api")

Category = Literal["romantic", "grief", "whimsical", "milestone", "oddly_specific", "hope", "spiritual"]
ALL_CATEGORIES = ["romantic", "grief", "whimsical", "milestone", "oddly_specific", "hope", "spiritual"]


# ------------------------- Models -------------------------

class Prompt(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    persona: str
    scenario: str
    category: Category
    source: Literal["curated", "ai"] = "curated"
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


class GenerateRequest(BaseModel):
    category: Optional[str] = None  # one of ALL_CATEGORIES or "all"


class SaveFavoriteRequest(BaseModel):
    prompt: Prompt


class DraftPayload(BaseModel):
    text: str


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
    handle: Optional[str] = None
    commission_url: Optional[str] = None
    watermark_enabled: Optional[bool] = None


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

async def generate_ai_prompt(category: Optional[str] = None) -> dict:
    """Generate a fresh prompt scenario using Claude Sonnet 4.5."""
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
        "Return ONLY valid minified JSON with exactly these keys: "
        '{"persona":"First name, age","scenario":"the request in 2-4 sentences"}'
    )

    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"poets-muse-{uuid.uuid4()}",
        system_message=system_message,
    ).with_model("anthropic", "claude-sonnet-4-5-20250929")

    user_msg = UserMessage(
        text=f"Give me a fresh {category_descriptions[chosen]} request. Make it feel unlike anything common. Return only JSON."
    )

    try:
        response = await chat.send_message(user_msg)
        text = response.strip()
        # strip markdown fences if any
        if text.startswith("```"):
            text = text.strip("`")
            if text.startswith("json"):
                text = text[4:]
            text = text.strip()
        import json as _json
        data = _json.loads(text)
        persona = str(data.get("persona", "A stranger")).strip()
        scenario = str(data.get("scenario", "")).strip()
        if not scenario:
            raise ValueError("empty scenario")
        return {"persona": persona, "scenario": scenario, "category": chosen, "source": "ai"}
    except Exception as e:
        logging.warning(f"AI generation failed, falling back to curated: {e}")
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


# ------------------------- Routes -------------------------

@api_router.get("/")
async def root():
    return {"message": "Poet's Muse API", "prompts_in_library": len(CURATED)}


@api_router.post("/prompts/generate", response_model=Prompt)
async def generate_prompt(req: GenerateRequest):
    category = req.category if req.category and req.category != "all" else None

    # Hybrid: ~50% AI, 50% curated
    use_ai = random.random() < 0.5 and EMERGENT_LLM_KEY

    if use_ai:
        data = await generate_ai_prompt(category)
    else:
        data = pick_curated(category)

    prompt = Prompt(**data)
    # Save to history
    await db.history.insert_one(prompt.model_dump())
    # Bump streak (activity counts even without writing)
    await _bump_streak(increment_poems=False)
    return prompt


@api_router.get("/prompts/history", response_model=List[Prompt])
async def get_history():
    docs = await db.history.find({}, {"_id": 0}).sort("created_at", -1).to_list(50)
    return [Prompt(**d) for d in docs]


@api_router.delete("/prompts/history/{prompt_id}")
async def delete_history_item(prompt_id: str):
    result = await db.history.delete_one({"id": prompt_id})
    return {"deleted": result.deleted_count}


@api_router.delete("/prompts/history")
async def clear_history():
    result = await db.history.delete_many({})
    return {"deleted": result.deleted_count}


@api_router.post("/prompts/favorites", response_model=Prompt)
async def save_favorite(req: SaveFavoriteRequest):
    existing = await db.favorites.find_one({"id": req.prompt.id}, {"_id": 0})
    if existing:
        return Prompt(**existing)
    await db.favorites.insert_one(req.prompt.model_dump())
    return req.prompt


@api_router.get("/prompts/favorites", response_model=List[Prompt])
async def get_favorites():
    docs = await db.favorites.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return [Prompt(**d) for d in docs]


@api_router.delete("/prompts/favorites/{prompt_id}")
async def delete_favorite(prompt_id: str):
    result = await db.favorites.delete_one({"id": prompt_id})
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


async def _bump_streak(increment_poems: bool = False) -> Stats:
    today = date.today().isoformat()
    doc = await db.stats.find_one({"_id": "global"}) or {
        "_id": "global",
        "current_streak": 0,
        "longest_streak": 0,
        "last_activity_date": None,
        "poems_written": 0,
    }
    last = doc.get("last_activity_date")
    if last != today:
        if last:
            prev_day = (date.today() - timedelta(days=1)).isoformat()
            doc["current_streak"] = doc.get("current_streak", 0) + 1 if last == prev_day else 1
        else:
            doc["current_streak"] = 1
        doc["longest_streak"] = max(doc.get("longest_streak", 0), doc["current_streak"])
        doc["last_activity_date"] = today

    if increment_poems:
        doc["poems_written"] = doc.get("poems_written", 0) + 1

    await db.stats.replace_one({"_id": "global"}, doc, upsert=True)
    return Stats(
        current_streak=doc["current_streak"],
        longest_streak=doc["longest_streak"],
        last_activity_date=doc["last_activity_date"],
        poems_written=doc["poems_written"],
    )


@api_router.get("/stats", response_model=Stats)
async def get_stats():
    doc = await db.stats.find_one({"_id": "global"})
    if not doc:
        return Stats()
    return Stats(
        current_streak=doc.get("current_streak", 0),
        longest_streak=doc.get("longest_streak", 0),
        last_activity_date=doc.get("last_activity_date"),
        poems_written=doc.get("poems_written", 0),
    )


@api_router.get("/drafts/{prompt_id}", response_model=Draft)
async def get_draft(prompt_id: str):
    doc = await db.drafts.find_one({"prompt_id": prompt_id}, {"_id": 0})
    if not doc:
        return Draft(prompt_id=prompt_id, text="", word_count=0)
    return Draft(**doc)


@api_router.put("/drafts/{prompt_id}", response_model=Draft)
async def save_draft(prompt_id: str, payload: DraftPayload):
    existing = await db.drafts.find_one({"prompt_id": prompt_id}, {"_id": 0})
    wc = _word_count(payload.text)
    draft = Draft(
        prompt_id=prompt_id,
        text=payload.text,
        word_count=wc,
        finished=bool(existing and existing.get("finished")),
        finished_at=existing.get("finished_at") if existing else None,
        prompt_snapshot=existing.get("prompt_snapshot") if existing else None,
    )
    await db.drafts.replace_one(
        {"prompt_id": prompt_id}, draft.model_dump(), upsert=True
    )
    was_empty = (not existing) or (not existing.get("text", "").strip())
    now_has = bool(payload.text.strip())
    if was_empty and now_has:
        await _bump_streak(increment_poems=True)
    else:
        await _bump_streak(increment_poems=False)
    return draft


async def _prompt_snapshot(prompt_id: str) -> Optional[dict]:
    doc = await db.history.find_one({"id": prompt_id}, {"_id": 0})
    if not doc:
        doc = await db.favorites.find_one({"id": prompt_id}, {"_id": 0})
    return doc


@api_router.post("/drafts/{prompt_id}/finish", response_model=Draft)
async def finish_draft(prompt_id: str):
    existing = await db.drafts.find_one({"prompt_id": prompt_id}, {"_id": 0})
    if not existing or not (existing.get("text") or "").strip():
        raise HTTPException(status_code=400, detail="Cannot finish an empty draft")
    snapshot = existing.get("prompt_snapshot") or await _prompt_snapshot(prompt_id)
    updated = {
        **existing,
        "finished": True,
        "finished_at": datetime.now(timezone.utc).isoformat(),
        "prompt_snapshot": snapshot,
    }
    await db.drafts.replace_one({"prompt_id": prompt_id}, updated, upsert=True)
    await _bump_streak(increment_poems=False)
    return Draft(**updated)


@api_router.post("/drafts/{prompt_id}/unfinish", response_model=Draft)
async def unfinish_draft(prompt_id: str):
    existing = await db.drafts.find_one({"prompt_id": prompt_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="No draft")
    updated = {**existing, "finished": False, "finished_at": None}
    await db.drafts.replace_one({"prompt_id": prompt_id}, updated, upsert=True)
    return Draft(**updated)


@api_router.get("/completed")
async def list_completed():
    docs = await db.drafts.find({"finished": True}, {"_id": 0}).sort("finished_at", -1).to_list(500)
    out = []
    for d in docs:
        snap = d.get("prompt_snapshot") or await _prompt_snapshot(d["prompt_id"])
        out.append({"draft": Draft(**d).model_dump(), "prompt": snap})
    return out


# ------------------------- Chapbook DOCX + Portfolio ZIP -------------------------

class ChapbookDocxRequest(BaseModel):
    title: str = "Letters from Strangers"
    prompt_ids: List[str] = Field(default_factory=list)


def _safe_filename(s: str) -> str:
    s = re.sub(r"[^A-Za-z0-9_\- ]+", "", s).strip().replace(" ", "-")
    return s[:60] or "untitled"


async def _profile_doc() -> dict:
    doc = await db.profile.find_one({"_id": "me"}, {"_id": 0}) or {
        "handle": "", "commission_url": "", "watermark_enabled": False,
    }
    return doc


@api_router.post("/chapbook/docx")
async def chapbook_docx(req: ChapbookDocxRequest):
    # Gather finished drafts matching the requested prompt_ids (preserve selection order).
    finished = await db.drafts.find({"finished": True}, {"_id": 0}).to_list(500)
    index = {d["prompt_id"]: d for d in finished}
    picks = [index[pid] for pid in req.prompt_ids if pid in index] or finished
    if not picks:
        raise HTTPException(status_code=400, detail="No finished poems to compile")

    profile = await _profile_doc()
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
        snap = d.get("prompt_snapshot") or await _prompt_snapshot(d["prompt_id"]) or {}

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
async def portfolio_zip():
    finished = await db.drafts.find({"finished": True}, {"_id": 0}).sort("finished_at", -1).to_list(500)
    if not finished:
        raise HTTPException(status_code=404, detail="No finished poems yet")
    profile = await _profile_doc()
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
            snap = d.get("prompt_snapshot") or await _prompt_snapshot(d["prompt_id"]) or {}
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
async def delete_draft(prompt_id: str):
    result = await db.drafts.delete_one({"prompt_id": prompt_id})
    return {"deleted": result.deleted_count}


@api_router.get("/drafts")
async def list_drafts():
    docs = await db.drafts.find({}, {"_id": 0}).sort("updated_at", -1).to_list(200)
    return [Draft(**d) for d in docs]


# ------------------------- Profile (poet handle / watermark) -------------------------

@api_router.get("/profile", response_model=Profile)
async def get_profile():
    doc = await db.profile.find_one({"_id": "me"}, {"_id": 0})
    if not doc:
        return Profile()
    return Profile(**doc)


@api_router.put("/profile", response_model=Profile)
async def update_profile(payload: ProfilePayload):
    doc = await db.profile.find_one({"_id": "me"}) or {
        "_id": "me",
        "handle": "",
        "commission_url": "",
        "watermark_enabled": False,
    }
    if payload.handle is not None:
        doc["handle"] = payload.handle.strip().lstrip("@")[:40]
    if payload.commission_url is not None:
        doc["commission_url"] = payload.commission_url.strip()[:120]
    if payload.watermark_enabled is not None:
        doc["watermark_enabled"] = bool(payload.watermark_enabled)
    await db.profile.replace_one({"_id": "me"}, doc, upsert=True)
    return Profile(
        handle=doc.get("handle", ""),
        commission_url=doc.get("commission_url", ""),
        watermark_enabled=doc.get("watermark_enabled", False),
    )


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
