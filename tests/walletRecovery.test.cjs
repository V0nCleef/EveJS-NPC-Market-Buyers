'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createProtection,createJournal,matchingLegacy,recover,unspentFunding,operationKey,MAX_PINNED,prepare}=require('../lib/walletRecovery');
const key='npc-market:123:140000051:34:60003760:wallet:buyer-debit',id=140000050;
function testDatabase(){return process.env.NMB_BETTER_SQLITE3?require(process.env.NMB_BETTER_SQLITE3):class{
 constructor(file,options={}){this.db=new(require('node:sqlite').DatabaseSync)(file,{readOnly:Boolean(options.readonly)});}
 exec(sql){return this.db.exec(sql);}prepare(sql){return this.db.prepare(sql);}close(){this.db.close();}
 pragma(sql,options={}){const rows=this.prepare('PRAGMA '+sql).all();return options.simple?Object.values(rows[0]||{})[0]:rows;}
 transaction(fn){return()=>{this.exec('BEGIN');try{const r=fn();this.exec('COMMIT');return r;}catch(e){this.exec('ROLLBACK');throw e;}};}
};}
function fixture({commandKey=key,amount=-100}={}){
 const options={idempotencyKey:commandKey,referenceID:60003760,entryTypeID:2,ownerID1:id,ownerID2:140000051,description:'Synthetic purchase'};
 const payload={charId:id,amount,options};
 const fingerprint={charId:id,amount,referenceID:60003760,entryTypeID:2,ownerID1:id,ownerID2:140000051,accountKey:1000,description:options.description,currency:1};
 const result={data:{characterID:id,balance:1000+amount},previousBalance:1000,delta:amount,journalEntry:{...fingerprint,amount,balance:1000+amount}};
 const owner={walletOperationReceipts:[{idempotencyKey:commandKey,fingerprint:JSON.stringify(fingerprint),result}]};
 let saved=null;
 const receiptState={assertNpcIntent:()=>({state:'pending'}),isOwnerReceiptListSaturated:()=>true,
  fingerprint:()=> 'exact-payload',findOwnerReceipt:()=>saved,restoreNpcReceipt:(target,r)=>{saved=r;return {success:true};}};
 return {owner,payload,result,receiptState,ownerState:{getCharacterRecord:()=>owner},request:{commandType:'character.adjust-isk',payload},metadata:{commandID:commandKey},saved:()=>saved};
}
test('an unfinished payment survives more than 1024 later authority commands and can be released only after completion',()=>{
 let complete=false;const p=createProtection({complete:()=>complete}),receipt={commandID:key};let receipts=[receipt];
 for(let i=0;i<2000;i++)receipts=p.retained([{commandID:'ordinary:'+i},...receipts],1024);
 assert.equal(receipts.length,1025);assert.equal(receipts.at(-1),receipt);
 assert.equal(new Set(receipts.map(r=>r.commandID)).size,1025);
 complete=true;receipts=p.retained([{commandID:'ordinary:finished'},...receipts],1024);
 assert.equal(receipts.length,1024);assert.ok(!receipts.includes(receipt));
});
test('unavailable bookkeeping preserves proof instead of authorizing eviction',()=>{
 const p=createProtection({complete:()=>{throw Error('locked');}}),receipt={commandID:key};
 assert.equal(p.retained([...Array.from({length:1024},(_,i)=>({commandID:String(i)})),receipt],1024).at(-1),receipt);
});
test('new NPC money is refused before execution at the unfinished receipt capacity',()=>{
 const p=createProtection({intent(){},complete:()=>false}),receipts=Array.from({length:MAX_PINNED},(_,i)=>({commandID:'npc-market:'+i}));
 assert.throws(()=>p.beforeCommand({},key,receipts),/capacity/);
 assert.doesNotThrow(()=>p.beforeCommand({},receipts[0].commandID,receipts));
 assert.doesNotThrow(()=>p.beforeCommand({},'ordinary',receipts));
});
test('immutable owner mismatches are checked before a wallet command',()=>{
 const p=createProtection({intent:()=>{throw Error('owner mismatch');}});
 assert.throws(()=>p.beforeCommand({},key,[]),/owner mismatch/);
});
test('a matching retained legacy receipt restores proof without applying money',()=>{
 const f=fixture(),before=JSON.stringify(f.owner);
 recover(f.receiptState,f.ownerState,f.request,f.metadata);
 assert.equal(f.saved().result.delta,-100);assert.equal(f.saved().result.success,true);
 assert.equal(JSON.stringify(f.owner),before);recover(f.receiptState,f.ownerState,f.request,f.metadata);
 assert.equal(f.saved().fingerprint,'exact-payload');
});
test('a funding credit can recover its exact legacy proof without minting it again',()=>{
 const f=fixture({commandKey:operationKey(key)+':funding',amount:100}),before=JSON.stringify(f.owner);
 recover(f.receiptState,f.ownerState,f.request,f.metadata);assert.equal(f.saved().result.delta,100);assert.equal(JSON.stringify(f.owner),before);
});
for(const [name,mutate] of [
 ['amount',f=>{f.payload.amount=-101;}],['owner',f=>{f.payload.charId++;}],
 ['party',f=>{f.payload.options.ownerID2++;}],['reference',f=>{f.payload.options.referenceID++;}],
 ['description',f=>{f.payload.options.description='different';}],
 ['result amount',f=>{f.result.delta=-99;}],['result owner',f=>{f.result.data.characterID++;}],
 ['balance arithmetic',f=>{f.result.previousBalance++;}],['capped credit',f=>{f.result.capped=true;}],
 ['failed result',f=>{f.result.success=false;}],
 ['journal amount',f=>{f.result.journalEntry.amount=-99;}],['journal owner',f=>{f.result.journalEntry.ownerID2++;}],
 ['duplicate legacy keys',f=>{f.owner.walletOperationReceipts.push({...f.owner.walletOperationReceipts[0]});}],
 ['missing proof',f=>{f.owner.walletOperationReceipts=[];}],['malformed fingerprint',f=>{f.owner.walletOperationReceipts[0].fingerprint='broken';}]
])test('recovery refuses '+name+' without restoring or executing money',()=>{
 const f=fixture();mutate(f);assert.throws(()=>recover(f.receiptState,f.ownerState,f.request,f.metadata),/recovery blocked/);assert.equal(f.saved(),null);
});
test('a different saved authority fingerprint stays blocked',()=>{
 const f=fixture();f.receiptState.findOwnerReceipt=()=>({commandType:'character.adjust-isk',fingerprint:'different'});
 assert.throws(()=>recover(f.receiptState,f.ownerState,f.request,f.metadata),/differs/);assert.equal(f.saved(),null);
});
test('exact authority proof works without legacy receipts',()=>{
 const f=fixture();f.owner.walletOperationReceipts=[];f.receiptState.findOwnerReceipt=()=>({commandType:'character.adjust-isk',fingerprint:'exact-payload'});
 assert.doesNotThrow(()=>recover(f.receiptState,f.ownerState,f.request,f.metadata));assert.equal(f.saved(),null);
});
test('a corporation with no authority proof is refused rather than inferring a payment',()=>{
 const f=fixture();f.request={commandType:'corporation.adjust-isk',payload:{corporationID:98000001,accountKey:1000,delta:100}};
 f.ownerState.getCorporationRuntime=()=>({wallet:{}});
 assert.throws(()=>recover(f.receiptState,f.ownerState,f.request,f.metadata),/no exact/);assert.equal(f.saved(),null);
});
test('only the actual owner can prove a pending command never issued, with an unsaturated ledger and no contradictory legacy proof',()=>{
 const f=fixture();f.owner.walletOperationReceipts=[];f.receiptState.isOwnerReceiptListSaturated=()=>false;
 assert.doesNotThrow(()=>recover(f.receiptState,f.ownerState,f.request,f.metadata));assert.equal(f.saved(),null);
 f.receiptState.assertNpcIntent=()=>({state:'acknowledged'});
 assert.throws(()=>recover(f.receiptState,f.ownerState,f.request,f.metadata),/no exact/);
 f.receiptState.assertNpcIntent=()=>({state:'pending'});f.ownerState.getCharacterRecord=()=>null;
 assert.throws(()=>recover(f.receiptState,f.ownerState,f.request,f.metadata),/no exact/);
});
test('a contradictory legacy proof cannot become permission to execute even below capacity',()=>{
 const f=fixture();f.receiptState.isOwnerReceiptListSaturated=()=>false;f.payload.amount=-101;
 assert.throws(()=>recover(f.receiptState,f.ownerState,f.request,f.metadata),/no exact/);assert.equal(f.saved(),null);
});
function fundingFixture(){
 const crypto=require('node:crypto'),f=fixture(),op=operationKey(key);
 const canonical=v=>v&&typeof v==='object'?(Array.isArray(v)?v.map(canonical):Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]))):v;
 f.receiptState.fingerprint=(commandType,payload)=>crypto.createHash('sha256').update(JSON.stringify(canonical({commandType,payload}))).digest('base64url');
 const order={orderID:'55',sellerID:140000051,ownerID:140000051,isCorp:false,typeID:34,stationID:60003760,price:100,quantity:6,source:'player'};
 const s={schemaVersion:1,operationKey:op,direction:'buyer-consumes-player-sell',status:'forward',orderID:'55',buyerCharacterID:id,buyerWalletID:id,buyerIsCorp:false,
  chargeBuyerWallet:true,sellerCharacterID:order.sellerID,sellerWalletID:order.ownerID,sellerIsCorp:false,typeID:34,destinationStationID:60003760,
  tradedQuantity:1,availableQuantity:6,orderPrice:100,grossCost:100,buyerDebited:false,sellerCredited:false,taxDebited:false,daemonAttempted:false,
  crossingDaemonAttempted:false,priceImprovementRefunded:false,crossingOrderID:null,fillResponse:null,crossingFillResponse:null,priceImprovementRefund:0,
  itemLegs:[{destinationItem:null,compensated:false}],createdAt:'2026-12-01T00:00:01.000Z'};
 f.payload.options.description='Market purchase of 34';
 f.context={buyerID:id,engine:{operation_key:op,state:'pending',quantity:1,cost_cents:10000,seller_id:order.sellerID,type_id:34,order_json:JSON.stringify(order)},
  native:{operation_key:op,state:'pending',quantity:1,order_json:JSON.stringify(order),saga_json:JSON.stringify(s),fingerprint:crypto.createHash('sha256').update(JSON.stringify({order,quantity:1})).digest('hex')},
  funding:{operation_key:op,state:'committed',amount_cents:10000}};
 f.receiptState.npcFundingContext=()=>f.context;
 const fundKey=op+':funding',options={description:'NPC Market Buyers: receipted institutional procurement funding',entryTypeID:3,ownerID1:id,ownerID2:id,referenceID:id,idempotencyKey:fundKey};
 const p={charId:id,amount:100,options},fp={charId:id,amount:100,referenceID:id,entryTypeID:3,ownerID1:id,ownerID2:id,accountKey:1000,description:options.description,currency:1};
 const r={success:true,duplicate:false,data:{characterID:id,balance:100},previousBalance:0,delta:100,journalEntry:{transactionID:17,transactionDate:'123',referenceID:id,entryTypeID:3,ownerID1:id,ownerID2:id,accountKey:1000,description:options.description,currency:1,amount:100,balance:100}};
 f.owner.balance=100;f.owner.walletAuthorityReceipts=[{commandID:fundKey,commandType:'character.adjust-isk',fingerprint:f.receiptState.fingerprint('character.adjust-isk',p),committedAt:'2026-12-01T00:00:00.000Z',result:r},...Array.from({length:1023},(_,i)=>({commandID:'older:'+i}))];
 f.owner.walletOperationReceipts=[{idempotencyKey:fundKey,fingerprint:JSON.stringify(fp),result:structuredClone(r)},...Array.from({length:511},(_,i)=>({idempotencyKey:'older:'+i}))];
 f.saga=s;f.saveSaga=()=>{f.context.native.saga_json=JSON.stringify(s);};return f;
}
test('full owner ledgers can prove this exact original buyer debit never issued using newest untouched zero-to-full funding',()=>{
 const f=fundingFixture(),before=JSON.stringify(f.owner);
 assert.equal(unspentFunding(f.receiptState,f.owner,f.payload,key),true);recover(f.receiptState,f.ownerState,f.request,f.metadata);
 assert.equal(f.saved(),null,'no synthetic payment receipt');assert.equal(JSON.stringify(f.owner),before,'proof check never changes money');
});
for(const [name,mutate] of [
 ['later authority command',f=>f.owner.walletAuthorityReceipts.unshift({commandID:'later'})],
 ['later legacy command',f=>f.owner.walletOperationReceipts.unshift({idempotencyKey:'later'})],
 ['spent balance',f=>{f.owner.balance=0;}],['partial funding',f=>{f.context.funding.amount_cents=9999;}],
 ['uncommitted funding',f=>{f.context.funding.state='pending';}],['wrong buyer',f=>{f.context.buyerID++;}],
 ['changed purchase',f=>{f.context.native.fingerprint='wrong';}],['changed engine order',f=>{f.context.engine.order_json='{}';}],
 ['replayed funding',f=>{f.owner.walletAuthorityReceipts[0].result.duplicate=true;}],
 ['restored funding after saga',f=>{f.owner.walletAuthorityReceipts[0].committedAt='2026-12-01T00:00:02.000Z';}],
 ['invalid funding timestamp',f=>{f.owner.walletAuthorityReceipts[0].committedAt='invalid';}],
 ['wrong funding fingerprint',f=>{f.owner.walletAuthorityReceipts[0].fingerprint='wrong';}],
 ['wrong journal identity',f=>{f.owner.walletAuthorityReceipts[0].result.journalEntry.transactionID++;}],
 ['nonzero previous balance',f=>{f.owner.walletAuthorityReceipts[0].result.previousBalance=1;}],
 ['failed funding',f=>{f.owner.walletAuthorityReceipts[0].result.success=false;}],
 ['capped funding',f=>{f.owner.walletAuthorityReceipts[0].result.capped=true;}],
 ['wrong debit description',f=>{f.payload.options.description='different';}],
 ['changed debit amount',f=>{f.payload.amount=-99;}],
 ['already debited saga',f=>{f.saga.buyerDebited=true;f.saveSaga();}],
 ['changed item custody',f=>{f.saga.itemLegs[0].destinationItem={itemID:42};f.saveSaga();}],
 ['daemon already attempted',f=>{f.saga.daemonAttempted=true;f.saveSaga();}],
 ['compensating saga',f=>{f.saga.status='compensating';f.saveSaga();}],
 ['corporation seller',f=>{f.saga.sellerIsCorp=true;f.saveSaga();}],
 ['acknowledged debit intent',f=>{f.receiptState.assertNpcIntent=()=>({state:'acknowledged'});}]
])test('full-ledger funding proof refuses '+name,()=>{
 const f=fundingFixture();mutate(f);assert.throws(()=>recover(f.receiptState,f.ownerState,f.request,f.metadata),/recovery blocked/);assert.equal(f.saved(),null);
});
test('all protected money replays reach the actual owner despite stale empty, unsaturated or positive game-side mirrors',()=>{
 for(const view of [{saturated:false,receipt:null},{saturated:true,receipt:null},{saturated:false,receipt:{commandID:key}}]){
  const store=require('../lib/store').createStore(':memory:',{Database:testDatabase()});
  try{
   const bridge=require('../lib/settlement').createNativeBridge({receiptRecovery:true,database:{readPersisted:()=>({success:false,errorMsg:'ENTRY_NOT_FOUND'})},walletReceipts:{findOwnerReceipt:()=>view.receipt,isOwnerReceiptListSaturated:()=>view.saturated}});bridge.attach(store);
   for(const commandKey of [key,operationKey(key)+':funding']){
    assert.equal(bridge.walletMetadata({idempotencyKey:commandKey},id,false).npcMarketRecoverOnly,undefined);
    assert.equal(bridge.walletMetadata({idempotencyKey:commandKey},id,false).npcMarketRecoverOnly,true);
   }
   assert.equal(bridge.hasWalletReceipt({idempotencyKey:key},id,false),true,'fresh-balance preflight yields to authoritative replay/funds checks');
  }finally{store.close();}
 }
});
test('non-NPC recovery and changed host source fail closed',()=>{
 const f=fixture();assert.throws(()=>recover(f.receiptState,f.ownerState,f.request,{commandID:'ordinary'}),/unsupported/);
 assert.throws(()=>prepare('function changed(){}','receipt','/unused'),/Unreviewed/);
 assert.equal(operationKey(key),'npc-market:123:140000051:34:60003760');assert.equal(operationKey('unrecognized'),null);
});
test('an activated loader refuses startup outside a reviewed EveJS root instead of silently running unguarded',()=>{
 const child=require('node:child_process').spawnSync(process.execPath,['--require',require('node:path').resolve(__dirname,'../loader.js.disabled'),'-e',''],{encoding:'utf8',windowsHide:true});
 assert.notEqual(child.status,0);assert.match(child.stderr,/Startup refused/);
});
test('real bookkeeping releases a pin only after both settlements, saga, wallet acknowledgements, funding and history complete; unknown schemas retain it',t=>{
 const fs=require('node:fs'),path=require('node:path');
 const Database=testDatabase();
 const base=path.resolve(process.env.NMB_TEST_TMP||path.join(__dirname,'../.test-runtime'));fs.mkdirSync(base,{recursive:true});
 const root=fs.mkdtempSync(path.join(base,'wallet-pins-')),store=require('../lib/store').createStore(path.join(root,'_local/npc-market-buyers/state.sqlite'),{Database});
 require('../lib/settlement').createNativeBridge({}).attach(store);
 require('../lib/engine').createEngine({store,adapter:{},getConfig:()=>store.getConfig()});
 const op=operationKey(key),db=store.db;
 db.prepare(`INSERT INTO nm_operations(operation_key,cycle_id,group_key,day,seller_id,type_id,quantity,cost_cents,state,order_json,created_at,updated_at)
 VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(op,'123','group','2026-12-01',140000051,34,1,10000,'pending','{}',1,1);
 db.prepare('INSERT INTO nm_native_ops VALUES (?,?,?,?,?,?,?,?)').run(op,'fixture','pending','{}',1,'{}',null,1);
 db.prepare('INSERT INTO nm_wallet_intents VALUES (?,?,?,?)').run(key,id,0,'pending');
 db.prepare('INSERT INTO nm_funding VALUES (?,?,?,?)').run(op,'2026-12-01',10000,'pending');
 db.prepare('INSERT INTO nm_native_outbox VALUES (?,?,?)').run(op+':history:seller','{}','pending');
 let journal=createJournal(root,{Database});
 t.after(()=>{journal.close();store.close();assert.ok(fs.realpathSync(root).startsWith(fs.realpathSync(base)+path.sep));fs.rmSync(root,{recursive:true,force:true});});
 journal.intent(key,{kind:'character',ownerID:id});assert.throws(()=>journal.intent(key,{kind:'character',ownerID:id+1}),/mismatched/);
 assert.equal(journal.complete(key),false);
 for(const sql of ["UPDATE nm_operations SET state='settled'","UPDATE nm_native_ops SET state='settled'","UPDATE nm_native_ops SET saga_json=NULL",
  "UPDATE nm_wallet_intents SET state='acknowledged'","UPDATE nm_funding SET state='committed'"]){db.exec(sql);assert.equal(journal.complete(key),false);}
 db.exec("UPDATE nm_native_outbox SET state='sent'");assert.equal(journal.complete(key),true);
 journal.close();journal=createJournal(root,{Database});assert.equal(journal.complete(key),true);journal.close();
 db.pragma('user_version=99');journal=createJournal(root,{Database});assert.throws(()=>journal.complete(key),/schema/);
 const p=createProtection(journal),original={commandID:key};assert.equal(p.retained([...Array.from({length:1024},(_,i)=>({commandID:String(i)})),original],1024).at(-1),original);
});
