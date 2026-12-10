'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const current=require('../lib/walletRecovery'),previous=require('./fixtures/financial-v135/walletRecovery');
const target={kind:'character',ownerID:10},owner=balance=>({characterID:10,balance,walletAuthorityReceipts:[],walletOperationReceipts:[]});
function legacy(balance,amount=1){
 const key='npc-market:1:20:34:60003760:wallet:seller-credit',options={idempotencyKey:key,referenceID:60003760,entryTypeID:2,ownerID1:10,ownerID2:20,description:'Synthetic decimal regression'};
 const fingerprint={charId:10,amount,referenceID:60003760,entryTypeID:2,ownerID1:10,ownerID2:20,accountKey:1000,description:options.description,currency:1};
 const next=Math.round((balance+amount)*100)/100,result={success:true,data:{characterID:10,balance:next},previousBalance:balance,delta:amount,journalEntry:{...fingerprint,amount,balance:next}};
 return {key,payload:{charId:10,amount,options},owner:{...owner(next),walletOperationReceipts:[{idempotencyKey:key,fingerprint:JSON.stringify(fingerprint),result}]},result};
}
test('ordinary billion-ISK decimal balances produce an owner anchor without changing money',()=>{
 for(const value of [9000000000.03,10000000000.04,20000000000.01]){
  const record=owner(value),before=structuredClone(record);
  assert.match(current.ownerSnapshotSHA(record,target),/^[a-f0-9]{64}$/);assert.deepEqual(record,before);
 }
});
test('cent-fraction sweep accepts valid large balances and preserves every existing accepted anchor',()=>{
 let formerlyBlocked=0;
 for(const base of [1e9,2e9,5e9,8e9,9e9,10e9,20e9,50e9,1e12,1e13])for(let fraction=0;fraction<100;fraction++)for(const sign of [-1,1]){
  const record=owner(sign*(base*100+fraction)/100);let old;
  try{old=previous.ownerSnapshotSHA(record,target);}catch{formerlyBlocked++;}
  const next=current.ownerSnapshotSHA(record,target);if(old)assert.equal(next,old,'stored anchor identity changed');
 }
 assert.ok(formerlyBlocked>0);
});
test('real sub-cent and unsafe/non-finite amounts remain blocked',()=>{
 for(const value of [0.001,1.005,-1.005,9000000000.031,10000000000.005,Infinity,-Infinity,NaN,Number.MAX_SAFE_INTEGER])
  assert.throws(()=>current.ownerSnapshotSHA(owner(value),target),/invalid receipt money precision/);
});
test('large-balance legacy credits and debits retain exact receipt arithmetic',()=>{
 for(const balance of [9000000000.03,10000000000.04,20000000000.01])for(const amount of [1,-1,100.01,-100.01,9000000000.03,-9000000000.03]){
  const f=legacy(balance,amount),before=structuredClone(f.owner);
  assert.equal(current.matchingLegacy(f.owner,f.payload,f.key).delta,amount);assert.deepEqual(f.owner,before);
 }
});
test('a one-cent mismatch and contradictory receipt remain refused at a large balance',()=>{
 const f=legacy(9000000000.03);f.result.data.balance+=0.01;
 assert.equal(current.matchingLegacy(f.owner,f.payload,f.key),null);
 const g=legacy(9000000000.03);g.result.capped=true;assert.equal(current.matchingLegacy(g.owner,g.payload,g.key),null);
 const h=legacy(9000000000.03);h.payload.options.ownerID2=21;assert.equal(current.matchingLegacy(h.owner,h.payload,h.key),null);
});
test('missing authority proof restores only the exact large-balance legacy result and repeated recovery never pays',()=>{
 const f=legacy(9000000000.03),before=structuredClone(f.owner);let saved=null,restores=0;
 const receipts={assertNpcIntent:()=>({state:'pending'}),fingerprint:()=> 'exact-original-payload',findOwnerReceipt:()=>saved,
  restoreNpcReceipt:(_target,receipt)=>{saved=receipt;restores++;return {success:true};}};
 const request={commandType:'character.adjust-isk',payload:f.payload},metadata={commandID:f.key},state={getCharacterRecord:()=>f.owner};
 current.recover(receipts,state,request,metadata);assert.equal(restores,1);assert.equal(saved.result.duplicate,true);
 current.recover(receipts,state,request,metadata);assert.equal(restores,1);assert.deepEqual(f.owner,before);
});
