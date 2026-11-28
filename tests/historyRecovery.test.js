"use strict";
// Regression tests: an interrupted market-history leg for an owner whose
// wallet receipt list is full must not block NPC purchase recovery forever.
// Run from the mod folder: node --test test/historyRecovery.test.js
// Needs better-sqlite3; set NMB_BETTER_SQLITE3 to its path if it is not
// resolvable from here (e.g. <EveJS>/server/node_modules/better-sqlite3).
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const Database = require(process.env.NMB_BETTER_SQLITE3 || "better-sqlite3");
const {createNativeBridge} = require(path.join(__dirname, "../lib/settlement.js"));

const KEY = "npc-market:1795770564676:140000005:209:60011773:history:seller";
const filetime = (ms) => (BigInt(ms) * 10000n + 116444736000000000n).toString();

function setup({history = [], saturated = true, receipt = null, entryAgeMs = 3600000, includeEntry = false} = {}) {
  const entry = {transactionDate: filetime(Date.now() - entryAgeMs), typeID: 209, quantity: 2, price: 62.5,
    stationID: 60011773, buyerID: 140000006, sellerID: 140000005, journalRefID: -1, clientID: 140000006};
  if (includeEntry) history = [...history, {...entry, transactionID: 42, locationID: 60011773, accountID: 1000}];
  const owner = {id: 140000005, isCorp: false, accountKey: null};
  const appended = [];
  const native = {
    walletReceipts: {findOwnerReceipt: () => receipt, isOwnerReceiptListSaturated: () => saturated},
    wallet: {
      getCharacterMarketTransactions: () => history.map((item) => ({...item})),
      appendCharacterMarketTransactionAsync: async (id, value) => { appended.push({id, value}); return {success: true}; },
    },
    corpWallet: {},
  };
  const bridge = createNativeBridge(native);
  const db = new Database(":memory:");
  bridge.attach({db, getConfig: () => ({ironMode: true})});
  db.prepare("INSERT INTO nm_native_outbox(operation_key,payload) VALUES (?,?)").run(KEY, JSON.stringify({owner, entry}));
  db.prepare("INSERT INTO nm_wallet_intents VALUES (?,?,?,?)").run(KEY, owner.id, 0, "pending");
  const state = () => ({
    outbox: db.prepare("SELECT state FROM nm_native_outbox WHERE operation_key=?").get(KEY).state,
    intent: db.prepare("SELECT state FROM nm_wallet_intents WHERE operation_key=?").get(KEY).state,
  });
  return {bridge, entry, appended, state};
}

test("saturated receipts + entry absent from history: replays the leg once", async () => {
  const t = setup({history: [{transactionDate: "1", typeID: 1, quantity: 1, price: 1, stationID: 1, clientID: 1}]});
  await t.bridge._testing.drainOutbox();
  assert.equal(t.appended.length, 1);
  assert.deepEqual(t.state(), {outbox: "sent", intent: "acknowledged"});
});

test("saturated receipts + entry already in history: marks sent without appending", async () => {
  // History holds the entry as the wallet normalizes it (extra fields added).
  const t = setup({includeEntry: true});
  await t.bridge._testing.drainOutbox();
  assert.equal(t.appended.length, 0);
  assert.deepEqual(t.state(), {outbox: "sent", intent: "acknowledged"});
});

test("history at its size cap: absence is not proof, stays blocked", async () => {
  const filler = Array.from({length: 2000}, (_, i) => ({transactionDate: String(i), typeID: 1, quantity: 1, price: 1, stationID: 1, clientID: 1}));
  const t = setup({history: filler});
  await assert.rejects(t.bridge._testing.drainOutbox(), /may have been evicted.*history:seller/);
  assert.equal(t.appended.length, 0);
  assert.deepEqual(t.state(), {outbox: "pending", intent: "pending"});
});

test("entry near the 30-day retention edge: absence is not proof, stays blocked", async () => {
  const t = setup({entryAgeMs: 29.5 * 86400000});
  await assert.rejects(t.bridge._testing.drainOutbox(), /may have been evicted/);
  assert.equal(t.appended.length, 0);
});

test("receipt list not saturated: unchanged behaviour, replays normally", async () => {
  const t = setup({saturated: false});
  await t.bridge._testing.drainOutbox();
  assert.equal(t.appended.length, 1);
  assert.deepEqual(t.state(), {outbox: "sent", intent: "acknowledged"});
});

test("receipt present: unchanged behaviour, wallet authority dedupes", async () => {
  const t = setup({receipt: {commandID: KEY}});
  await t.bridge._testing.drainOutbox();
  assert.equal(t.appended.length, 1); // authority returns the cached result for a known commandID
  assert.deepEqual(t.state(), {outbox: "sent", intent: "acknowledged"});
});
