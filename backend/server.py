from fastapi import FastAPI, APIRouter, HTTPException, Request
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import random
import uuid
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Literal
from datetime import datetime, timezone, date, timedelta

from emergentintegrations.llm.chat import LlmChat, UserMessage
from emergentintegrations.payments.stripe.checkout import (
    StripeCheckout,
    CheckoutSessionRequest,
    CheckoutStatusResponse,
)


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

EMERGENT_LLM_KEY = os.environ.get('EMERGENT_LLM_KEY')
STRIPE_API_KEY = os.environ.get('STRIPE_API_KEY')

# Fixed product catalog (server-side, never trust client amounts)
PRODUCTS = {
    "postcard": {"id": "postcard", "label": "Typewriter Postcard", "amount": 12.0, "currency": "usd"},
    "chapbook": {"id": "chapbook", "label": "Pocket Chapbook (up to 20 poems)", "amount": 38.0, "currency": "usd"},
}

app = FastAPI()
api_router = APIRouter(prefix="/api")

Category = Literal["romantic", "grief", "whimsical", "milestone", "oddly_specific"]
ALL_CATEGORIES = ["romantic", "grief", "whimsical", "milestone", "oddly_specific"]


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


class CheckoutRequest(BaseModel):
    product_id: str  # "postcard" or "chapbook"
    origin_url: str
    prompt_ids: List[str] = Field(default_factory=list)
    note: Optional[str] = None  # e.g. dedication


class Order(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    session_id: str
    product_id: str
    amount: float
    currency: str
    status: str = "pending"  # pending | paid | fulfillment_mocked | cancelled | expired
    prompt_ids: List[str] = Field(default_factory=list)
    shipping: Optional[dict] = None
    fulfillment: Optional[dict] = None
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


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
            {"key": "grief", "label": "Memorial"},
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
    )
    await db.drafts.replace_one(
        {"prompt_id": prompt_id}, draft.model_dump(), upsert=True
    )
    # If the user just crossed from empty to having content, count a poem written
    was_empty = (not existing) or (not existing.get("text", "").strip())
    now_has = bool(payload.text.strip())
    if was_empty and now_has:
        await _bump_streak(increment_poems=True)
    else:
        await _bump_streak(increment_poems=False)
    return draft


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


# ------------------------- Products & Orders (Stripe) -------------------------

@api_router.get("/products")
async def list_products():
    return {"products": list(PRODUCTS.values())}


@api_router.get("/orders")
async def list_orders():
    docs = await db.orders.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return docs


async def _fulfill_order_mock(order_doc: dict) -> dict:
    """
    MOCKED fulfillment. In production, replace this body with a call to your
    print partner's API:

      - Postcards: Lob (https://docs.lob.com/#tag/Postcards)
          POST https://api.lob.com/v1/postcards with {front, back, to: address, ...}
      - Chapbooks: Lulu xPress (https://developers.lulu.com/api-reference)
          POST https://api.lulu.com/print-jobs/ with pod_package_id + line_items (PDF url)

    Store the returned partner order ID on the order so you can later webhook
    status updates (printed → shipped → delivered).
    """
    logger.info(f"[MOCKED fulfillment] would print order {order_doc.get('id')}")
    return {
        "partner": "MOCKED",
        "status": "queued_for_print",
        "note": "Wire Lob (postcards) or Lulu xPress (chapbooks) here.",
        "queued_at": datetime.now(timezone.utc).isoformat(),
    }


@api_router.post("/orders/checkout")
async def create_checkout(req: CheckoutRequest):
    if not STRIPE_API_KEY:
        raise HTTPException(status_code=500, detail="Stripe not configured")
    if req.product_id not in PRODUCTS:
        raise HTTPException(status_code=400, detail="Unknown product")

    product = PRODUCTS[req.product_id]
    host_url = req.origin_url.rstrip("/")
    webhook_url = f"{host_url}/api/webhook/stripe"
    success_url = f"{host_url}/order-success?session_id={{CHECKOUT_SESSION_ID}}"
    cancel_url = f"{host_url}/chapbook" if req.product_id == "chapbook" else f"{host_url}/"

    stripe = StripeCheckout(api_key=STRIPE_API_KEY, webhook_url=webhook_url)
    checkout_req = CheckoutSessionRequest(
        amount=float(product["amount"]),
        currency=product["currency"],
        success_url=success_url,
        cancel_url=cancel_url,
        metadata={
            "product_id": product["id"],
            "prompt_ids": ",".join(req.prompt_ids[:50]),
            "note": (req.note or "")[:200],
        },
    )
    session = await stripe.create_checkout_session(checkout_req)

    # Seed a payment_transactions record (mandatory per integration guideline)
    tx = {
        "id": str(uuid.uuid4()),
        "session_id": session.session_id,
        "product_id": product["id"],
        "amount": float(product["amount"]),
        "currency": product["currency"],
        "status": "initiated",
        "payment_status": "unpaid",
        "metadata": {
            "product_id": product["id"],
            "prompt_ids": req.prompt_ids,
            "note": req.note or "",
        },
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.payment_transactions.insert_one(tx)

    # Seed an order record
    order = Order(
        session_id=session.session_id,
        product_id=product["id"],
        amount=float(product["amount"]),
        currency=product["currency"],
        status="pending",
        prompt_ids=req.prompt_ids,
    )
    await db.orders.insert_one(order.model_dump())

    return {
        "url": session.url,
        "session_id": session.session_id,
        "amount": product["amount"],
        "currency": product["currency"],
        "product": product,
    }


@api_router.get("/orders/status/{session_id}")
async def get_order_status(session_id: str, http_request: Request):
    if not STRIPE_API_KEY:
        raise HTTPException(status_code=500, detail="Stripe not configured")

    host_url = str(http_request.base_url).rstrip("/")
    webhook_url = f"{host_url}/api/webhook/stripe"
    stripe = StripeCheckout(api_key=STRIPE_API_KEY, webhook_url=webhook_url)

    try:
        status: CheckoutStatusResponse = await stripe.get_checkout_status(session_id)
    except Exception as e:
        logger.warning(f"get_checkout_status failed for {session_id}: {e}")
        await db.payment_transactions.update_one(
            {"session_id": session_id},
            {"$set": {"status": "error", "payment_status": "unknown"}},
        )
        return {
            "status": "error",
            "payment_status": "unknown",
            "amount_total": 0,
            "currency": "usd",
            "metadata": {},
        }

    tx = await db.payment_transactions.find_one({"session_id": session_id})
    already_processed = tx and tx.get("status") == "complete"

    await db.payment_transactions.update_one(
        {"session_id": session_id},
        {
            "$set": {
                "status": "complete" if status.payment_status == "paid" else status.status,
                "payment_status": status.payment_status,
                "amount_total": status.amount_total,
            }
        },
    )

    # Only trigger fulfillment ONCE on transition to paid
    if status.payment_status == "paid" and not already_processed:
        order = await db.orders.find_one({"session_id": session_id})
        if order and order.get("status") != "paid":
            fulfillment = await _fulfill_order_mock(order)
            await db.orders.update_one(
                {"session_id": session_id},
                {
                    "$set": {
                        "status": "paid",
                        "fulfillment": fulfillment,
                    }
                },
            )

    return {
        "status": status.status,
        "payment_status": status.payment_status,
        "amount_total": status.amount_total,
        "currency": status.currency,
        "metadata": status.metadata,
    }


@api_router.post("/webhook/stripe")
async def stripe_webhook(request: Request):
    if not STRIPE_API_KEY:
        raise HTTPException(status_code=500, detail="Stripe not configured")
    body = await request.body()
    sig = request.headers.get("Stripe-Signature", "")
    host_url = str(request.base_url).rstrip("/")
    stripe = StripeCheckout(
        api_key=STRIPE_API_KEY,
        webhook_url=f"{host_url}/api/webhook/stripe",
    )
    try:
        ev = await stripe.handle_webhook(body, sig)
    except Exception as e:
        logger.warning(f"stripe webhook parse error: {e}")
        raise HTTPException(status_code=400, detail="bad webhook")

    if ev.event_type == "checkout.session.completed" and ev.payment_status == "paid":
        tx = await db.payment_transactions.find_one({"session_id": ev.session_id})
        if tx and tx.get("status") != "complete":
            await db.payment_transactions.update_one(
                {"session_id": ev.session_id},
                {"$set": {"status": "complete", "payment_status": "paid"}},
            )
            order = await db.orders.find_one({"session_id": ev.session_id})
            if order and order.get("status") != "paid":
                fulfillment = await _fulfill_order_mock(order)
                await db.orders.update_one(
                    {"session_id": ev.session_id},
                    {"$set": {"status": "paid", "fulfillment": fulfillment}},
                )
    return {"received": True}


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
