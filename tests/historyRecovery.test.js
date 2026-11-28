"use strict";
// Regression tests: an interrupted market-history leg for an owner whose
// wallet receipt list is full must not block NPC purchase recovery forever.
// Run from the mod folder: node --test tests/historyRecovery.test.js
// Optionally set NMB_BETTER_SQLITE3 to the host's better-sqlite3 path.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
// CI uses Node's SQLite; native qualification also runs with better-sqlite3.
const Database = process.env.NMB_BETTER_SQLITE3 ? require(process.env.NMB_BETTER_SQLITE3) : class {
  constructor(filename) { this.sqlite = new (require("node:sqlite").DatabaseSync)(filename); }
  exec(sql) { return this.sqlite.exec(sql); }
  prepare(sql) { return this.sqlite.prepare(sql); }
  close() { this.sqlite.close(); }
  transaction(fn) { return (...args) => {
    this.exec("BEGIN");
    try { const result = fn(...args); this.exec("COMMIT"); return result; }
    catch (error) { this.exec("ROLLBACK"); throw error; }
  }; }
};
const {createNativeBridge} = require(path.join(__dirname, "../lib/settlement.js"));

const KEY = "npc-market:1795770564676:140000005:209:60011773:history:seller";
const filetime = (ms) => (BigInt(ms) * 10000n + 116444736000000000n).toString();

function setup({history = [], saturated = true, receipt = null, entryAgeMs = 3600000, includeEntry = false,
  isCorp = false, intentState = "pending", intentOwnerID, readResult, projection} = {}) {
  const entry = {transactionDate: filetime(Date.now() - entryAgeMs), typeID: 209, quantity: 2, price: 62.5,
    stationID: 60011773, buyerID: 140000006, sellerID: 140000005, journalRefID: -1, clientID: 140000006};
  if (includeEntry) history = [...history, {...entry, transactionID: 42, locationID: 60011773, accountID: 1000}];
  projection ??= history;
  const owner = {id: isCorp ? 98000001 : 140000005, isCorp, accountKey: isCorp ? 1003 : null};
  const reads = [];
  const appended = [];
  const native = {
    walletReceipts: {findOwnerReceipt: () => receipt, isOwnerReceiptListSaturated: () => saturated},
    database: {readPersisted: (table, target) => {
      reads.push({table, target});
      return readResult || {success: true, data: history.map((item) => ({...item}))};
    }},
    wallet: {
      getCharacterMarketTransactions: () => projection.map((item) => ({...item})),
      appendCharacterMarketTransactionAsync: async (id, value) => { appended.push({id, value}); return {success: true}; },
    },
    corpWallet: {
      getCorporationMarketTransactions: () => projection.map((item) => ({...item})),
      appendCorporationMarketTransactionAsync: async (id, accountKey, value) => {
        appended.push({id, accountKey, value}); return {success: true};
      },
    },
  };
  const bridge = createNativeBridge(native);
  const db = new Database(":memory:");
  bridge.attach({db, getConfig: () => ({ironMode: true})});
  db.prepare("INSERT INTO nm_native_outbox(operation_key,payload) VALUES (?,?)").run(KEY, JSON.stringify({owner, entry}));
  db.prepare("INSERT INTO nm_wallet_intents VALUES (?,?,?,?)").run(KEY, intentOwnerID ?? owner.id, isCorp ? 1 : 0, intentState);
  const state = () => ({
    outbox: db.prepare("SELECT state FROM nm_native_outbox WHERE operation_key=?").get(KEY).state,
    intent: db.prepare("SELECT state FROM nm_wallet_intents WHERE operation_key=?").get(KEY).state,
  });
  test.after(() => db.close());
  return {bridge, entry, appended, state, native, owner, reads, db};
}

test("saturated receipts + entry absent from history: replays the leg once", async () => {
  const t = setup({history: [{transactionDate: "1", typeID: 1, quantity: 1, price: 1, stationID: 1, clientID: 1}]});
  await t.bridge._testing.drainOutbox();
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

test("restart after acknowledgement completes the outbox without replay or retained receipt", async () => {
  const t = setup({intentState: "acknowledged"});
  await t.bridge._testing.drainOutbox();
  assert.equal(t.appended.length, 0);
  assert.deepEqual(t.state(), {outbox: "sent", intent: "acknowledged"});
});

test("committed history cannot bypass the immutable intent owner", async () => {
  const t = setup({includeEntry: true, intentOwnerID: 140000099});
  await assert.rejects(t.bridge._testing.drainOutbox(), /owner mismatch/);
  assert.equal(t.appended.length, 0);
  assert.deepEqual(t.state(), {outbox: "pending", intent: "pending"});
});

test("history proof reads durable owner state rather than a stale wallet projection", async () => {
  const t = setup({includeEntry: true, projection: []});
  await t.bridge._testing.drainOutbox();
  assert.equal(t.appended.length, 0);
  assert.deepEqual(t.reads, [{table: "walletAuthorityState", target: "/character:140000005/marketTransactions"}]);
});

test("unavailable durable history stays blocked even when the projection is empty", async () => {
  const t = setup({readResult: {success: false, errorMsg: "READ_ERROR"}});
  await assert.rejects(t.bridge._testing.drainOutbox(), /may have been evicted/);
  assert.equal(t.appended.length, 0);
});

test("future transaction timestamps do not prove absence", async () => {
  const t = setup({entryAgeMs: -86400000});
  await assert.rejects(t.bridge._testing.drainOutbox(), /may have been evicted/);
  assert.equal(t.appended.length, 0);
});

for (const includeEntry of [false, true]) test(`corporation division history ${includeEntry ? "committed" : "absent"}`, async () => {
  const t = setup({isCorp: true, includeEntry});
  await t.bridge._testing.drainOutbox();
  assert.equal(t.appended.length, includeEntry ? 0 : 1);
  if (!includeEntry) assert.equal(t.appended[0].accountKey, 1003);
  assert.deepEqual(t.reads, [{table: "walletAuthorityState", target: "/corporation:98000001/wallet/divisions/1003/marketTransactions"}]);
  assert.deepEqual(t.state(), {outbox: "sent", intent: "acknowledged"});
});

for (const field of ["buyerID", "sellerID", "accountID", "buyerAccountID", "sellerAccountID", "keyID"]) {
  test(`history proof checks ${field}`, async () => {
    const t = setup();
    t.entry[field] = 1234;
    t.db.prepare("UPDATE nm_native_outbox SET payload=? WHERE operation_key=?").run(JSON.stringify({owner: t.owner, entry: t.entry}), KEY);
    t.native.database.readPersisted = () => ({success: true, data: [{...t.entry, [field]: 4321}]});
    await t.bridge._testing.drainOutbox();
    assert.equal(t.appended.length, 1, "different transaction must not be acknowledged as ours");
  });
}

for (const result of [{success: true, data: null}, {success: true, data: {}}, {success: false}]) {
  test(`malformed or failed durable history read ${JSON.stringify(result)} stays blocked`, async () => {
    const t = setup({readResult: result});
    await assert.rejects(t.bridge._testing.drainOutbox(), /may have been evicted/);
    assert.equal(t.appended.length, 0);
  });
}

test("missing durable read API stays blocked", async () => {
  const t = setup(); delete t.native.database.readPersisted;
  await assert.rejects(t.bridge._testing.drainOutbox(), /may have been evicted/);
  assert.equal(t.appended.length, 0);
});

test("matching old history proves commitment without a new append", async () => {
  const t = setup({includeEntry: true, entryAgeMs: 31 * 86400000});
  await t.bridge._testing.drainOutbox();
  assert.equal(t.appended.length, 0);
});

test("wallet ISK legs retain their eviction refusal", () => {
  const t = setup(); const key = KEY.replace(":history:seller", ":wallet:seller-credit");
  t.db.prepare("INSERT INTO nm_wallet_intents VALUES (?,?,?,?)").run(key, t.owner.id, 0, "pending");
  assert.throws(() => t.bridge.walletMetadata({idempotencyKey: key}, t.owner.id), /may have been evicted/);
});

test("lost reply after the history commit recovers without a second append", async () => {
  const t = setup(); let committed = false;
  t.native.database.readPersisted = () => ({success: true, data: committed ? [t.entry] : []});
  t.native.wallet.appendCharacterMarketTransactionAsync = async () => {
    t.appended.push(t.entry); committed = true; throw Error("reply lost after commit");
  };
  await assert.rejects(t.bridge._testing.drainOutbox(), /reply lost/);
  assert.deepEqual(t.state(), {outbox: "pending", intent: "pending"});
  await t.bridge._testing.drainOutbox();
  assert.equal(t.appended.length, 1);
  assert.deepEqual(t.state(), {outbox: "sent", intent: "acknowledged"});
});

for (const result of [{success: false}, {success: true, fingerprintMismatch: true}, null]) {
  test(`failed or mismatching append ${JSON.stringify(result)} remains pending`, async () => {
    const t = setup(); t.native.wallet.appendCharacterMarketTransactionAsync = async () => result;
    await assert.rejects(t.bridge._testing.drainOutbox(), /outbox receipt failed/);
    assert.deepEqual(t.state(), {outbox: "pending", intent: "pending"});
  });
}

test("outbox write failure rolls back the acknowledgement and retry reconciles the committed history", async () => {
  const t = setup(); let committed = false;
  t.native.database.readPersisted = () => ({success: true, data: committed ? [t.entry] : []});
  t.native.wallet.appendCharacterMarketTransactionAsync = async () => {
    t.appended.push(t.entry); committed = true; return {success: true};
  };
  t.db.exec("CREATE TRIGGER fail_outbox BEFORE UPDATE ON nm_native_outbox BEGIN SELECT RAISE(ABORT, 'simulated outbox write failure'); END;");
  await assert.rejects(t.bridge._testing.drainOutbox(), /simulated outbox write failure/);
  assert.deepEqual(t.state(), {outbox: "pending", intent: "pending"});
  t.db.exec("DROP TRIGGER fail_outbox");
  await t.bridge._testing.drainOutbox();
  assert.equal(t.appended.length, 1);
  assert.deepEqual(t.state(), {outbox: "sent", intent: "acknowledged"});
});

test("one history row cannot acknowledge two identical millisecond fills", async () => {
  const t = setup({includeEntry: true});
  t.db.prepare("INSERT INTO nm_native_outbox(operation_key,payload) VALUES (?,?)")
    .run(KEY + ":other", JSON.stringify({owner: t.owner, entry: t.entry}));
  await assert.rejects(t.bridge._testing.drainOutbox(), /may have been evicted/);
  assert.equal(t.appended.length, 0);
  assert.deepEqual(t.state(), {outbox: "pending", intent: "pending"});
});
