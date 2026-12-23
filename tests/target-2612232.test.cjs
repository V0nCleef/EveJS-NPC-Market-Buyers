'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=process.env.EVEJS_TEST_ROOT,skip=!root||require(path.join(root,'server/package.json')).version!=='261223.2';
const recovery=require('../lib/walletRecovery'),contracts=require('../lib/walletSourceContract');
function file(name){return path.join(root,'server/src/services',name+'.js');}
function load(source,filename,dependencies){
 const m={exports:{}};
 const local=name=>{
  const id=path.basename(name);
  if(Object.hasOwn(dependencies,id))return dependencies[id];
  if(['node:crypto','node:path'].includes(name))return require(name);
  throw Error('Unexpected dependency '+name);
 };
 new Function('module','exports','require','__dirname',source)(m,m.exports,local,path.dirname(filename));return m.exports;
}
test('261223.2 owner and indexed mirror keep personal and corporate payment IDs across restart and saturation',{skip},()=>{
 const mirror=require(file('account/walletAuthorityMirror'));
 const ownerPath=file('account/walletAuthorityOwnerState'),receiptPath=file('account/walletAuthorityReceiptState');
 const prepared=recovery.prepare(fs.readFileSync(receiptPath,'utf8'),'receipt',root);
 const table={},journal={intent:()=>({state:'pending'}),complete:()=>false};
 function connect(owns){
  const gameStore={ensureTable(){},read:(_,key)=>({success:true,data:table[key.slice(1)]}),write:(_,key,data)=>{table[key.slice(1)]=data;return {success:true}}};
  const owner=load(fs.readFileSync(ownerPath,'utf8'),ownerPath,{gameStore,persistenceRoles:{roleMayMutateTable:()=>owns},walletAuthorityMirror:mirror});
  const receipt=load(prepared,receiptPath,{walletAuthorityOwnerState:owner,walletAuthorityMirror:mirror,logger:{warn(){}},'walletRecovery.js':{protection:()=>recovery.createProtection(journal)}});
  return {owner,receipt};
 }
 for(const kind of ['character','corporation']){
  const id=kind==='character'?140000099:98000091,key=kind+':'+id,target={kind,ownerID:id};
  const commandType=kind+'.adjust-isk',metadata={commandID:'npc-market:1:'+id+':34:60003760:wallet:seller-credit'};
  const payload={amount:2.17,...(kind==='character'?{charId:id}:{corporationID:id})};
  table[key]=kind==='character'?{characterID:id,balance:5000000000.13}:{corporationID:id,wallet:{divisions:{1:{balance:5000000000.13,adjustmentReceipts:{prior:1}}}}};
  const wallet=r=>kind==='character'?r:r.wallet.divisions[1];
  const before=structuredClone(table[key]),first=connect(true);let calls=0;
  const apply=()=>{
   calls++;
   const mutate=r=>{wallet(r).balance=(Math.round(wallet(r).balance*100)+217)/100;return r};
   const save=kind==='character'?first.owner.updateCharacterRecord:first.owner.updateCorporationRuntime;
   assert.equal(save(id,mutate).success,true);
   return {success:true,delta:2.17};
  };
  assert.equal(first.receipt.executeIdempotently(commandType,payload,metadata,apply).duplicate,false);
  assert.equal(wallet(table[key]).balance,5000000002.30);assert.equal(wallet(before).balance,5000000000.13);
  const old=first.receipt.findOwnerReceipt(target,metadata.commandID);
  const list=kind==='character'?table[key].walletAuthorityReceipts:table[key].wallet.authorityReceipts;
  list.unshift(...Array.from({length:1023},(_,i)=>({commandID:'other:'+i})));
  first.receipt.executeIdempotently(commandType,payload,{commandID:'other:last'},()=>({success:true}));
  table[key]=JSON.parse(JSON.stringify(table[key]));
  const restarted=connect(true),game=connect(false);
  mirror.replaceAll([{key,record:mirror.gameCopyRecord(key,table[key])}]);
  assert.equal(mirror.receiptCount(key),1025);
  for(const ledger of [game.receipt,restarted.receipt]){
   assert.ok(ledger.isOwnerReceiptListSaturated(target));
   const found=ledger.findOwnerReceipt(target,metadata.commandID);assert.deepEqual(found,old);
   found.result.delta=999;assert.equal(ledger.findOwnerReceipt(target,metadata.commandID).result.delta,2.17);
  }
  if(kind==='corporation'){
   assert.equal(wallet(game.owner.getCorporationRuntime(id)).adjustmentReceipts,undefined);
   assert.deepEqual(wallet(restarted.owner.getCorporationRuntime(id)).adjustmentReceipts,{prior:1});
  }
  recovery.recover(restarted.receipt,restarted.owner,{commandType,payload},metadata);
  assert.equal(restarted.receipt.executeIdempotently(commandType,payload,metadata,apply).duplicate,true);
  assert.throws(()=>recovery.recover(restarted.receipt,restarted.owner,{commandType,payload:{...payload,amount:9}},metadata),/differs/);
  assert.equal(calls,1);assert.equal(wallet(table[key]).balance,5000000002.30);
  mirror.apply([{key,record:before}]);assert.equal(game.receipt.findOwnerReceipt(target,metadata.commandID),null);
  assert.equal(restarted.receipt.findOwnerReceipt(target,metadata.commandID).commandID,metadata.commandID);
 }
});
test('261223.2 receipt retirement skips outstanding stock and Buyers keys, removes completed stock only',{skip},async()=>{
 const p=file('inventory/marketItemCustody'),s=fs.readFileSync(p,'utf8');
 const start=s.indexOf('const FILL_SAGA_RECEIPT_KEY'),end=s.indexOf('module.exports',start);assert.ok(start>0&&end>start);
 const keys=['npc-market:1:20:34:60003760:inventory:0','npc-market:1:20:34:60003760:inventory-compensate:0','market:player-sell-fill:open:inventory:0','market:player-sell-fill:closed:inventory:0'];
 const removed=[],itemStore={listIdempotentGrantReceiptStorageKeys:()=>keys,pruneIdempotentGrantReceiptsInSlice(slice,predicate){
  for(const idempotencyKey of slice)if(predicate({metadata:{itemCustody:{idempotencyKey}}}))removed.push(idempotencyKey);
  return {removed:removed.length};
 }};
 const sweep=load('const path=require("node:path");\n'+s.slice(start,end)+'\nmodule.exports=sweepFinishedFillSagaReceipts',p,{itemStore,logger:{info(){}}});
 assert.deepEqual(await sweep([{pendingFill:{operationKey:'market:player-sell-fill:open'}}]),{complete:true,removed:1});
 assert.deepEqual(removed,[keys[3]]);
});
test('261223.2 wallet extensions remain additive only and cannot swap a different version in',{skip},()=>{
 const ids=require('../lib/walletRecoveryIdentities.json').hosts;
 const wallet=fs.readFileSync(file('account/walletState'),'utf8'),expected=ids['261223.2'].legacy;
 assert.equal(contracts.identity(wallet+'\nfunction readExtra(r){return r.walletAuthorityReceipts;}\n','legacy',expected),expected);
 assert.throws(()=>contracts.identity(wallet.replace('MEDAL_ISSUED: 88','MEDAL_ISSUED: 99'),'legacy',expected),/Unreviewed/);
 assert.throws(()=>contracts.identity(wallet,'legacy',ids['261130.2'].legacy),/Unreviewed/);
});
