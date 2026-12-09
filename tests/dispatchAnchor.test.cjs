'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {ownerSnapshotSHA,recover}=require('../lib/walletRecovery');
const id=20,key='npc-market:1:10:34:60003760:funding',target={kind:'character',ownerID:id};
const Database=process.env.NMB_BETTER_SQLITE3?require(process.env.NMB_BETTER_SQLITE3):class{
 constructor(file){this.db=new(require('node:sqlite').DatabaseSync)(file);}exec(s){return this.db.exec(s);}prepare(s){return this.db.prepare(s);}close(){this.db.close();}
 pragma(s){return this.prepare('PRAGMA '+s).all();}transaction(fn){return()=>{this.exec('BEGIN');try{const r=fn();this.exec('COMMIT');return r;}catch(e){this.exec('ROLLBACK');throw e;}};}
};
function fixture(){
 const owner={characterID:id,balance:0,walletAuthorityReceipts:Array.from({length:1024},(_,i)=>({commandID:'old:'+i,commandType:'character.adjust-isk',fingerprint:'fp:'+i,committedAt:'2026-12-01T00:00:00.000Z'})),walletOperationReceipts:[]};
 const anchor={owner_id:id,is_corp:0,snapshot_sha:ownerSnapshotSHA(owner,target)};
 const receipt={assertNpcIntent:()=>({state:'pending'}),findOwnerReceipt:()=>null,fingerprint:()=> 'payload',isOwnerReceiptListSaturated:()=>true,npcDispatchAnchor:()=>anchor,
  restoreNpcReceipt:()=>assert.fail('A dispatch proof must not fabricate a payment receipt')};
 return {owner,anchor,receipt,ownerState:{getCharacterRecord:()=>owner},request:{commandType:'character.adjust-isk',payload:{charId:id,amount:10,options:{idempotencyKey:key}}},metadata:{commandID:key}};
}
test('full ledgers with an exact immutable pre-dispatch snapshot prove an interrupted funding request never committed',()=>{
 const f=fixture(),before=JSON.stringify(f.owner);assert.doesNotThrow(()=>recover(f.receipt,f.ownerState,f.request,f.metadata));assert.equal(JSON.stringify(f.owner),before);
});
for(const [name,mutate] of [
 ['balance change',f=>{f.owner.balance=10;}],['later command',f=>{f.owner.walletAuthorityReceipts.unshift({commandID:'later'});} ],
 ['rolled receipts',f=>{f.owner.walletAuthorityReceipts=Array.from({length:1024},(_,i)=>({commandID:'new:'+i}));}],
 ['legacy change',f=>{f.owner.walletOperationReceipts.push({idempotencyKey:'other',fingerprint:'other'});} ],
 ['wrong owner',f=>{f.anchor.owner_id++;}],['wrong owner kind',f=>{f.anchor.is_corp=1;}],['malformed digest',f=>{f.anchor.snapshot_sha='invalid';}],
 ['already acknowledged intent',f=>{f.receipt.assertNpcIntent=()=>({state:'acknowledged'});} ],
 ['old intent without snapshot',f=>{f.receipt.npcDispatchAnchor=()=>null;}]
])test('pre-dispatch recovery refuses '+name,()=>{const f=fixture();mutate(f);assert.throws(()=>recover(f.receipt,f.ownerState,f.request,f.metadata),/recovery blocked/);});
test('corporation snapshots also prove unchanged state without a guessed personal legacy receipt',()=>{
 const f=fixture(),corp={corporationID:50,wallet:{divisions:{1000:{balance:0}},authorityReceipts:f.owner.walletAuthorityReceipts}},t={kind:'corporation',ownerID:50};
 f.request={commandType:'corporation.adjust-isk',payload:{corporationID:50,accountKey:1000,delta:10}};f.ownerState.getCorporationRuntime=()=>corp;
 f.anchor.owner_id=50;f.anchor.is_corp=1;f.anchor.snapshot_sha=ownerSnapshotSHA(corp,t);
 assert.doesNotThrow(()=>recover(f.receipt,f.ownerState,f.request,f.metadata));corp.wallet.divisions[1000].balance=10;
 assert.throws(()=>recover(f.receipt,f.ownerState,f.request,f.metadata),/no exact/);
});
test('a different surviving payment fingerprint cannot use an unchanged dispatch snapshot',()=>{
 const f=fixture();f.receipt.findOwnerReceipt=()=>({commandType:'character.adjust-isk',fingerprint:'different'});assert.throws(()=>recover(f.receipt,f.ownerState,f.request,f.metadata),/differs/);
});
test('first dispatch saves intent and immutable snapshot together; retries never overwrite it with current state',t=>{
 const f=fixture(),store=require('../lib/store').createStore(':memory:',{Database});t.after(()=>store.close());let reads=0;
 const native={receiptRecovery:true,database:{readPersisted:()=>{reads++;return {success:true,data:f.owner};}}};
 const bridge=require('../lib/settlement').createNativeBridge(native);bridge.attach(store);
 assert.equal(bridge.walletMetadata({idempotencyKey:key},id).npcMarketRecoverOnly,undefined);
 const saved=store.db.prepare('SELECT * FROM nm_wallet_anchors').get();assert.equal(saved.snapshot_sha,f.anchor.snapshot_sha);assert.equal(reads,1);
 f.owner.balance=10;assert.equal(bridge.walletMetadata({idempotencyKey:key},id).npcMarketRecoverOnly,true);
 assert.deepEqual(store.db.prepare('SELECT * FROM nm_wallet_anchors').get(),saved);assert.equal(reads,1);
});
test('failed authoritative reads and conflicting anchors cannot leave a newly dispatchable intent',t=>{
 const store=require('../lib/store').createStore(':memory:',{Database});t.after(()=>store.close());let failed=true;const f=fixture();
 const bridge=require('../lib/settlement').createNativeBridge({receiptRecovery:true,database:{readPersisted:()=>failed?{success:false,errorMsg:'READ_ERROR'}:{success:true,data:f.owner}}});bridge.attach(store);
 assert.throws(()=>bridge.walletMetadata({idempotencyKey:key},id),/read failed/);assert.equal(store.db.prepare('SELECT COUNT(*) n FROM nm_wallet_intents').get().n,0);
 failed=false;store.db.prepare('INSERT INTO nm_wallet_anchors VALUES (?,?,?,?)').run(key,id,0,'existing');
 assert.throws(()=>bridge.walletMetadata({idempotencyKey:key},id));assert.equal(store.db.prepare('SELECT COUNT(*) n FROM nm_wallet_intents').get().n,0);
});
