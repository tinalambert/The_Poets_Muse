"""Give poems saved before device keys existed to one device.

Copy the key from the app (Settings > Your Poem Key), then from the backend folder:

    python scripts/claim_legacy_data.py             # shows what would change
    python scripts/claim_legacy_data.py --apply     # makes the change

The key is asked for, not passed as an argument, so it stays out of shell history.
Nothing is deleted. If the device already has the same item, the old copy is skipped.
"""
import argparse
import getpass
import hashlib
import os
import re
import sys
from pathlib import Path

from dotenv import load_dotenv
from pymongo import MongoClient


def claim(db, owner: str, apply: bool) -> dict:
    report = {}
    for name, key in (("history", "id"), ("favorites", "id"), ("drafts", "prompt_id")):
        moved = skipped = 0
        seen = set(db[name].distinct(key, {"owner": owner}))
        # Newest first, so if old duplicates exist the latest one is kept.
        order = "updated_at" if name == "drafts" else "created_at"
        for doc in db[name].find({"owner": {"$exists": False}}).sort(order, -1):
            if doc.get(key) in seen:
                skipped += 1
                continue
            seen.add(doc.get(key))
            moved += 1
            if apply:
                db[name].update_one({"_id": doc["_id"]}, {"$set": {"owner": owner}})
        report[name] = {"claimed": moved, "skipped": skipped}
    for name, old_id in (("stats", "global"), ("profile", "me")):
        old = db[name].find_one({"_id": old_id})
        exists = db[name].find_one({"_id": owner}) is not None
        ok = bool(old) and not exists
        if ok and apply:
            db[name].insert_one({**old, "_id": owner})
        report[name] = {"claimed": int(ok), "skipped": int(bool(old) and exists)}
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    device_key = getpass.getpass("Poem key: ").strip()
    if not re.fullmatch(r"[A-Za-z0-9_-]{32,128}", device_key):
        sys.exit("That does not look like a poem key.")
    load_dotenv(Path(__file__).resolve().parents[1] / ".env")
    database = MongoClient(os.environ.get("MONGO_URL", "mongodb://127.0.0.1:27017"))[
        os.environ.get("DB_NAME", "poets_muse")]
    for collection, counts in claim(database, hashlib.sha256(device_key.encode()).hexdigest(), args.apply).items():
        print(f"{collection:10} {counts}")
    print("Done." if args.apply else "Nothing changed yet. Run again with --apply.")
