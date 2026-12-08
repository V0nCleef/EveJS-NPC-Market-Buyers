'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createPreviewQueue}=require('../lib/previewQuotes'),{installService}=require('../lib/service');
const {enginePhase}=require('../lib/status'),{DEFAULTS}=require('../lib/config');
const pause=()=>new Promise(resolve=>setImmediate(resolve));
async function drain(queue){for(let n=0;n<500;n++){if(!queue.status().active&&!queue.status().queued)return;await pause();}throw Error('Queue did not drain');}
test('all 200 displayed contexts out of 400 orders resolve with at most two lookups, including tail loot',async()=>{
 let active=0,maximum=0;const calls=[],now=1000000,cache=new Map();
 const orders=Array.from({length:400},(_,i)=>({orderID:String(i+1),sellerID:42,typeID:100+i,stationID:60003760,price:10,quantity:1}));
 const quotes={peek:id=>cache.get(id),get:async id=>{active++;maximum=Math.max(maximum,active);calls.push(id);await pause();active--;const q={referencePrice:10,confidence:'high',updatedAt:now,expiresAt:now+60000};cache.set(id,q);return q;}};
 class Service{};installService(Service,{store:{getConfig:()=>DEFAULTS,getRevision:()=>1,statistics:{activeOrders:()=>({activeCount:400})}},quotes,
   engine:{previewAllowance:()=>({})},adapter:{ready:async()=>{},listOrders:async()=>orders},hasStaffAccountRole:()=>false,clock:()=>now});
 const service=new Service(),get=async()=>JSON.parse(await service.Handle_NpcMarketGetOrders([],{charid:42}));
 const first=await get();assert.equal(first.orders.length,200);assert.equal(first.summary.activeCount,400);
 assert.ok(first.orders.every(o=>o.preview.reason==='quote_pending'));
 for(let i=0;i<500&&calls.length<200;i++)await pause();await pause();await pause();
 const last=await get();assert.equal(new Set(calls).size,200);assert.equal(maximum,2);
 assert.ok(last.orders.every(o=>o.preview.reason==='eligible'));assert.equal(last.orders[199].preview.referencePrice,10);
 await get();assert.equal(calls.length,200,'polling does not duplicate fresh work');
});
test('failed early lookups do not starve later ones; retries are bounded and real missing prices stay distinct',async()=>{
 let now=1000000;const calls=[];
 const queue=createPreviewQueue({clock:()=>now,quotes:{peek:()=>null,get:async id=>{calls.push(id);if(id===1)throw Error('offline');return {referencePrice:null,confidence:'unavailable',updatedAt:now,expiresAt:now+60000};}}});
 const order=id=>({typeID:id,stationID:1,quantity:1});
 for(let id=1;id<=200;id++)queue.preview(order(id),DEFAULTS);await drain(queue);
 assert.equal(calls.length,200);assert.equal(queue.preview(order(1),DEFAULTS).state,'error');
 assert.equal(queue.preview(order(200),DEFAULTS).state,'complete');
 assert.equal(queue.preview(order(200),DEFAULTS).failed,false);
 assert.equal(calls.length,200);now+=30001;queue.preview(order(1),DEFAULTS);await drain(queue);assert.equal(calls.length,201);
});
test('deduplication retains source, region, station, quantity and freshness boundaries',async()=>{
 let now=1000000;const calls=[],q={referencePrice:8,confidence:'high',updatedAt:now,expiresAt:now+1000};
 const queue=createPreviewQueue({clock:()=>now,quotes:{peek:()=>null,get:async(id,c,o)=>{calls.push([id,c.useEveAveragePrices,c.referenceRegionID,o.stationID,o.quantity]);return q;}}});
 const order={typeID:34,stationID:1,quantity:1};
 queue.preview(order,DEFAULTS);queue.preview({...order},DEFAULTS);
 queue.preview({...order,stationID:2},DEFAULTS);queue.preview({...order,quantity:2},DEFAULTS);
 queue.preview(order,{...DEFAULTS,useEveAveragePrices:!DEFAULTS.useEveAveragePrices});
 queue.preview(order,{...DEFAULTS,referenceRegionID:999});await drain(queue);assert.equal(calls.length,5);
 now+=1001;queue.preview(order,DEFAULTS);await drain(queue);assert.equal(calls.length,6);
});
test('blocked recovery is visible even with a healthy worker or buying paused; presentation never recovers or clears money',()=>{
 const base={running:true,ready:true,pending:1,busy:false,lastError:'unacknowledged receipt'};
 assert.equal(enginePhase(DEFAULTS,base),'recovery_blocked');
 assert.equal(enginePhase({...DEFAULTS,enabled:false},base),'recovery_blocked');
 assert.equal(enginePhase(DEFAULTS,{...base,busy:true}),'recovering');
 assert.equal(enginePhase(DEFAULTS,{...base,busy:true,lastError:''}),'settling');
 assert.equal(enginePhase(DEFAULTS,{...base,lastError:''}),'recovery_pending');
 assert.equal(enginePhase(DEFAULTS,{...base,pending:0}),'buying_error');
 assert.equal(enginePhase(DEFAULTS,{...base,pending:0,busy:true}),'retrying');
 assert.equal(enginePhase(DEFAULTS,{...base,pending:0,lastError:''}),'active');
 assert.equal(base.pending,1);assert.equal(base.lastError,'unacknowledged receipt');
});
test('only staff can request a recovery check, checks are rate limited, and settings are not written',async()=>{
 let checks=0,now=1000000,writes=0;
 class Service{};installService(Service,{store:{getConfig:()=>DEFAULTS,saveConfig:()=>writes++},quotes:{},
  engine:{checkRecovery:async()=>{checks++;return {status:{pending:1,lastError:'No exact receipt',busy:false}};}},
  adapter:{ready:async()=>{}},hasStaffAccountRole:s=>s.staff===true,clock:()=>now});
 const s=new Service(),ask=async session=>JSON.parse(await s.Handle_NpcMarketCheckRecovery([],session));
 assert.equal((await ask({charid:42})).success,false);assert.equal(checks,0);
 const result=await ask({charid:42,staff:true});assert.equal(result.success,true);assert.equal(result.status.phase,'recovery_blocked');
 assert.equal((await ask({charid:42,staff:true})).success,false);assert.equal(checks,1);now+=15000;
 await ask({charid:42,staff:true});assert.equal(checks,2);assert.equal(writes,0);
});
