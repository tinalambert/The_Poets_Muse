// Run with: npm test   (uses Node's own test runner; needs Node 22.18 or newer)
import test from "node:test";
import assert from "node:assert/strict";
import { DraftSession } from "../src/draftSession.ts";
import { dailyTrigger } from "../src/notificationTrigger.ts";

function setup(serverText, backup = null) {
  const s = { text: serverText, saves: [], backup, loadFails: false, saveFails: false, gate: null };
  const session = new DraftSession(
    {
      load: async () => {
        if (s.loadFails) throw new Error("offline");
        return { text: s.text };
      },
      save: async (t) => {
        if (s.gate) await s.gate;
        if (s.saveFails) throw new Error("offline");
        s.saves.push(t);
        s.text = t;
        return { text: t };
      },
    },
    {
      read: async () => s.backup,
      write: async (b) => void (s.backup = b),
      remove: async () => void (s.backup = null),
    }
  );
  return { s, session };
}
const settle = () => new Promise((r) => setTimeout(r, 5));

test("C1: a failed load followed by Back never touches the poem", async () => {
  const { s, session } = setup("My masterpiece");
  s.loadFails = true;
  await assert.rejects(session.load());
  session.edit("");
  assert.equal(await session.flush(), null);
  assert.deepEqual([s.text, s.saves, s.backup], ["My masterpiece", [], null]);
});

test("C1: Back before a slow load finishes never touches the poem", async () => {
  const { s, session } = setup("Another poem");
  const loading = session.load();
  await session.flush();
  await loading;
  assert.deepEqual([s.text, s.saves], ["Another poem", []]);
});

test("unchanged text is not saved again", async () => {
  const { s, session } = setup("same");
  await session.load();
  await session.flush();
  assert.deepEqual(s.saves, []);
});

test("C2: a failed save is reported, kept on the device, and restored next time", async () => {
  const { s, session } = setup("v1");
  await session.load();
  s.saveFails = true;
  session.edit("v2");
  await assert.rejects(session.flush());
  await settle();
  assert.deepEqual(s.backup, { text: "v2", base: "v1" });

  const next = setup("v1", s.backup);
  assert.equal((await next.session.load()).restored, true);
  assert.equal(next.session.text, "v2");
  await next.session.flush();
  await settle();
  assert.deepEqual([next.s.text, next.s.backup], ["v2", null]);
});

test("a device copy never silently replaces a newer saved poem", async () => {
  const { s, session } = setup("newer elsewhere", { text: "mine", base: "old" });
  const r = await session.load();
  assert.equal(r.conflict, "mine");
  assert.equal(session.text, "newer elsewhere");
  await session.flush();
  assert.equal(s.text, "newer elsewhere");
});

test("saves run in order and the last edit wins", async () => {
  const { s, session } = setup("");
  await session.load();
  let open;
  s.gate = new Promise((r) => (open = r));
  session.edit("one");
  const a = session.flush();
  await settle();
  session.edit("two");
  const b = session.flush();
  open();
  await Promise.all([a, b]);
  await settle();
  assert.deepEqual([s.saves, s.backup], [["one", "two"], null]);
});

test("a closed session cannot bring back a deleted poem", async () => {
  const { s, session } = setup("poem");
  await session.load();
  session.edit("poem!");
  await session.close();
  await session.flush();
  assert.deepEqual(s.saves, []);
});

test("H2: the notification repeats daily", () => {
  assert.deepEqual(dailyTrigger(9, 30), { type: "daily", hour: 9, minute: 30, channelId: "daily-muse" });
});
