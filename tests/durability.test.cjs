'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=process.env.EVEJS_TEST_ROOT,D=require(path.join(root,'server/node_modules/better-sqlite3'));
const {_createDurabilityForTests:createDurability,createNativeBridge}=require('../lib/settlement');
function fixture(t,{corp=false}={}){
 const base=path.resolve(__dirname,'../.test-runtime');fs.mkdirSync(base,{recursive:true});
 const dir=fs.mkdtempSync(path.join(base,'durability-')),file=path.join(dir,'world.sqlite'),writer=new D(file);
 writer.pragma('journal_mode=WAL');writer.pragma('application_id=0x45564744');writer.pragma('user_version=36');
 writer.exec(`CREATE TABLE character_wallets(row_id INTEGER PRIMARY KEY,character_id INTEGER,balance_cents INTEGER);
 CREATE TABLE character_wallet_commands(parent_id INTEGER,command_id TEXT,command_type TEXT,fingerprint TEXT,command_result_json TEXT);
 CREATE TABLE corporation_wallet_owners(row_id INTEGER PRIMARY KEY,corporation_id INTEGER);
 CREATE TABLE corporation_wallets(row_id INTEGER PRIMARY KEY,parent_id INTEGER);
 CREATE TABLE corporation_wallet_commands(parent_id INTEGER,command_id TEXT,command_type TEXT,fingerprint TEXT,command_result_json TEXT);
 INSERT INTO character_wallets VALUES(1,2,10000);
 INSERT INTO corporation_wallet_owners VALUES(1,98000001);
 INSERT INTO corporation_wallets VALUES(10,1);`);
 const key='npc-market:durability:wallet:seller-credit',intent={owner_id:corp?98000001:2,is_corp:corp?1:0};
 const expected={commandID:key,commandType:corp?'corporation.adjust-isk':'character.adjust-isk',fingerprint:'reviewed-command-fingerprint'};
 const native={root,database:{_sqliteDbPath:file,flushDurable:async()=>({success:true})},walletReceipts:{findOwnerReceipt:()=>expected}};
 const fence=createDurability(native,{Database:D,timeoutMS:500,intervalMS:5});
 let store;
 t.after(()=>{store?.close();writer.close();assert.ok(dir.startsWith(base+path.sep));fs.rmSync(dir,{recursive:true,force:true});});
 return {writer,file,key,intent,expected,native,fence,
  insert(fingerprint=expected.fingerprint){writer.prepare(`INSERT INTO ${corp?'corporation_wallet_commands':'character_wallet_commands'} VALUES(?,?,?,?,?)`).run(corp?10:1,key,expected.commandType,fingerprint,'{"success":true}');},
  bridge(){store=require('../lib/store').createStore(path.join(dir,'mod.sqlite'),{Database:D});const bridge=createNativeBridge(native);bridge.attach(store);return {store,bridge};}};
}
test('a wallet ACK remains pending until its exact owner receipt commits',async t=>{
 const f=fixture(t),{store,bridge}=f.bridge();bridge.walletMetadata({idempotencyKey:f.key},2,false);
 f.writer.exec('BEGIN');f.insert();let done=false;
 const pending=bridge.walletAcknowledged({idempotencyKey:f.key},{success:true}).then(()=>{done=true;});
 await new Promise(r=>setTimeout(r,25));assert.equal(done,false);
 assert.equal(store.db.prepare('SELECT state FROM nm_wallet_intents').get().state,'pending');
 f.writer.exec('COMMIT');await pending;
 assert.equal(store.db.prepare('SELECT state FROM nm_wallet_intents').get().state,'acknowledged');
 assert.equal(f.writer.prepare('SELECT balance_cents FROM character_wallets').get().balance_cents,10000);
});
test('corporation receipts use the corporation owner and its wallet parent',async t=>{
 const f=fixture(t,{corp:true});f.insert();await f.fence.wallet(f.key,f.intent,{success:true});
});
test('missing durable receipt times out without inventing a receipt',async t=>{
 const f=fixture(t),fence=createDurability(f.native,{Database:D,timeoutMS:25,intervalMS:5});
 await assert.rejects(fence.wallet(f.key,f.intent,{success:true}),/not yet durable/);
 assert.equal(f.writer.prepare('SELECT count(*) n FROM character_wallet_commands').get().n,0);
});
test('changed durable fingerprint and duplicate receipts fail closed',async t=>{
 const f=fixture(t);f.insert('different');await assert.rejects(f.fence.wallet(f.key,f.intent,{success:true}),/differs/);
 f.writer.exec('DELETE FROM character_wallet_commands');f.insert();f.insert();
 await assert.rejects(f.fence.wallet(f.key,f.intent,{success:true}),/duplicate durable/);
});
test('unknown group schema never acknowledges the mod intent',async t=>{
 const f=fixture(t),{store,bridge}=f.bridge();bridge.walletMetadata({idempotencyKey:f.key},2,false);f.writer.pragma('user_version=37');
 await assert.rejects(bridge.walletAcknowledged({idempotencyKey:f.key},{success:true}),/unreviewed grouped wallet schema/);
 assert.equal(store.db.prepare('SELECT state FROM nm_wallet_intents').get().state,'pending');
});
test('world fences await the supported group API and reject failed saves',async()=>{
 let release;const fence=createDurability({database:{flushDurable:()=>new Promise(r=>{release=r;})}});
 let done=false;const pending=fence.world().then(()=>{done=true;});await Promise.resolve();assert.equal(done,false);
 release({success:true});await pending;assert.equal(done,true);
 await assert.rejects(createDurability({database:{flushDurable:async()=>({success:false,errorMsg:'OWNER_FENCED'})}}).world(),/OWNER_FENCED/);
});

test('grouped history acknowledgement waits for durability and atomically finishes its outbox',async t=>{
 const f=fixture(t),{store,bridge}=f.bridge();bridge.walletMetadata({idempotencyKey:f.key},2,false);
 store.db.prepare('INSERT INTO nm_native_outbox(operation_key,payload) VALUES (?,?)').run(f.key,'{}');
 let done=false;const finish=()=>store.db.prepare("UPDATE nm_native_outbox SET state='sent' WHERE operation_key=?").run(f.key);
 const pending=bridge.walletAcknowledged({idempotencyKey:f.key},{success:true},finish).then(()=>{done=true;});
 await new Promise(r=>setTimeout(r,25));assert.equal(done,false);
 assert.equal(store.db.prepare('SELECT state FROM nm_wallet_intents').get().state,'pending');
 assert.equal(store.db.prepare('SELECT state FROM nm_native_outbox').get().state,'pending');
 f.insert();await pending;
 assert.equal(store.db.prepare('SELECT state FROM nm_wallet_intents').get().state,'acknowledged');
 assert.equal(store.db.prepare('SELECT state FROM nm_native_outbox').get().state,'sent');
});

test('grouped history outbox refusal rolls acknowledgement back after its durable owner receipt',async t=>{
 const f=fixture(t),{store,bridge}=f.bridge();bridge.walletMetadata({idempotencyKey:f.key},2,false);
 store.db.prepare('INSERT INTO nm_native_outbox(operation_key,payload) VALUES (?,?)').run(f.key,'{}');f.insert();
 store.db.exec("CREATE TRIGGER refuse_history BEFORE UPDATE ON nm_native_outbox BEGIN SELECT RAISE(ABORT,'outbox unavailable'); END");
 const finish=()=>store.db.prepare("UPDATE nm_native_outbox SET state='sent' WHERE operation_key=?").run(f.key);
 await assert.rejects(bridge.walletAcknowledged({idempotencyKey:f.key},{success:true},finish),/outbox unavailable/);
 assert.equal(store.db.prepare('SELECT state FROM nm_wallet_intents').get().state,'pending');
 assert.equal(store.db.prepare('SELECT state FROM nm_native_outbox').get().state,'pending');
 store.db.exec('DROP TRIGGER refuse_history');await bridge.walletAcknowledged({idempotencyKey:f.key},{success:true},finish);
 assert.equal(store.db.prepare('SELECT state FROM nm_wallet_intents').get().state,'acknowledged');
 assert.equal(store.db.prepare('SELECT state FROM nm_native_outbox').get().state,'sent');
});
