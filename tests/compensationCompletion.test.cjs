'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Database=process.env.NMB_BETTER_SQLITE3?require(process.env.NMB_BETTER_SQLITE3):class{
 constructor(file){this.db=new(require('node:sqlite').DatabaseSync)(file);}exec(s){return this.db.exec(s);}prepare(s){return this.db.prepare(s);}close(){this.db.close();}
 pragma(s){return this.prepare('PRAGMA '+s).all();}transaction(fn){return()=>{this.exec('BEGIN');try{const r=fn();this.exec('COMMIT');return r;}catch(e){this.exec('ROLLBACK');throw e;}};}
};
function fixture(t){
 const store=require('../lib/store').createStore(':memory:',{Database}),key='npc-market:1:10:34:60003760',order={orderID:'55',sellerID:10,ownerID:10,isCorp:false,typeID:34,stationID:60003760,price:10,quantity:6,source:'player'};
 let flushes=0,failFlush=false;
 const native={database:{async flushDurable(){flushes++;return {success:!failFlush};}},getEscrowRecord:()=>null,marketDaemonClient:{call:async()=>({capabilities:['conditional-fill-v1']})},authority:{isWalletAuthorityProcessEnabled:()=>true}};
 const bridge=require('../lib/settlement').createNativeBridge(native);bridge.attach(store);
 const engine=require('../lib/engine').createEngine({store,adapter:{ready:bridge.ready,recover:bridge.recover,buy:bridge.buy},getConfig:()=>store.getConfig(),log:{error(){}}});
 store.db.prepare('INSERT INTO nm_native_ops VALUES (?,?,?,?,?,?,?,?)').run(key,crypto.createHash('sha256').update(JSON.stringify({order,quantity:1})).digest('hex'),'pending',JSON.stringify(order),1,'{}',null,1);
 store.db.prepare(`INSERT INTO nm_operations(operation_key,cycle_id,group_key,day,seller_id,type_id,quantity,cost_cents,state,order_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
  .run(key,'1','group','2026-12-01',10,34,1,1000,'pending',JSON.stringify(order),1,1);
 const saga={operationKey:key,status:'compensating',orderID:'55',tradedQuantity:1,availableQuantity:6,sellerCharacterID:10,sellerWalletID:10,sellerIsCorp:false,typeID:34,destinationStationID:60003760,orderPrice:10,grossCost:10,
  buyerDebited:false,sellerCredited:false,taxDebited:false,priceImprovementRefunded:false,itemLegs:[{destinationItem:{itemID:17},compensated:true}]};
 bridge.prepareSaga(saga);t.after(()=>store.close());
 return {store,key,saga,bridge,engine,flushes:()=>flushes,failFlush:()=>{failFlush=true;},state:()=>store.db.prepare('SELECT * FROM nm_native_ops WHERE operation_key=?').get(key)};
}
test('stock recovery records completed compensation before clearing the last anchor; Buyers then rejects without another payment',async t=>{
 const f=fixture(t);await f.bridge.compensated(f.saga);assert.equal(f.flushes(),1);assert.equal(f.state().state,'rejected');assert.equal(f.state().saga_json,null);
 const before=f.store.db.prepare('SELECT COUNT(*) n FROM nm_wallet_intents').get().n;
 const checked=await f.engine.checkRecovery();assert.equal(checked.status.pending,0);assert.equal(f.store.db.prepare('SELECT state FROM nm_operations').get().state,'rejected');
 assert.equal(f.store.db.prepare('SELECT COUNT(*) n FROM nm_wallet_intents').get().n,before);await f.bridge.compensated(f.saga);assert.equal(f.state().state,'rejected');
});
for(const flag of ['buyerDebited','sellerCredited','taxDebited','priceImprovementRefunded'])test('partial compensation retains the anchor when '+flag+' remains',async t=>{
 const f=fixture(t);f.saga[flag]=true;await assert.rejects(f.bridge.compensated(f.saga),/not complete/);assert.equal(f.state().state,'pending');assert.equal(f.flushes(),0);
});
test('incomplete item return, pending wallet, failed durability and committed purchases cannot be marked compensated',async t=>{
 const f=fixture(t);f.saga.itemLegs[0].compensated=false;await assert.rejects(f.bridge.compensated(f.saga),/not complete/);f.saga.itemLegs[0].compensated=true;
 f.store.db.prepare('INSERT INTO nm_wallet_intents VALUES (?,?,?,?)').run(f.key+':wallet:buyer-debit',20,0,'pending');
 await assert.rejects(f.bridge.compensated(f.saga),/unacknowledged/);f.store.db.exec("UPDATE nm_wallet_intents SET state='acknowledged'");
 f.failFlush();await assert.rejects(f.bridge.compensated(f.saga),/durability/);assert.equal(f.state().state,'pending');
 f.store.db.exec("UPDATE nm_native_ops SET state='settled'");await assert.rejects(f.bridge.compensated(f.saga),/cannot be rejected/);
});
test('the stock compensation seam notifies Buyers before anchor removal and leaves ordinary trades alone',{skip:!process.env.EVEJS_TEST_ROOT},async()=>{
 const source=require('../lib/marketAdapter').prepareMarketSource(fs.readFileSync(path.join(process.env.EVEJS_TEST_ROOT,'server/src/services/market/marketProxyService.js'),'utf8'));
 const start=source.indexOf('async function compensatePlayerSellFillSaga('),end=source.indexOf('async function executePlayerSellFillSagaUnlocked(',start);
 const events=[],context={persistPlayerSellFillSaga(){},__npcMarketBuyerBridge:{compensated:async()=>events.push('buyers-completion')},requireDurableMarketSagaWrite(){},putEscrowRecordDurable(){events.push('stock-anchor-clear');return {success:true};}};
 vm.createContext(context);vm.runInContext(source.slice(start,end),context);
 for(const npc of [true,false]){events.length=0;await context.compensatePlayerSellFillSaga({}, {npcMarketExpected:npc,itemLegs:[],operationKey:npc?'npc-market:1':'ordinary'},'34');assert.deepEqual(events,npc?['buyers-completion','stock-anchor-clear']:['stock-anchor-clear']);}
});
