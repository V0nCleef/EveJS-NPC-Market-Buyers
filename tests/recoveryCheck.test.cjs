'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createEngine}=require('../lib/engine'),{DEFAULTS}=require('../lib/config');
const D=process.env.NMB_BETTER_SQLITE3?require(process.env.NMB_BETTER_SQLITE3):class{
 constructor(f){this.db=new(require('node:sqlite').DatabaseSync)(f);}exec(s){return this.db.exec(s);}prepare(s){return this.db.prepare(s);}close(){this.db.close();}
 transaction(fn){return()=>{this.exec('BEGIN');try{const r=fn();this.exec('COMMIT');return r;}catch(e){this.exec('ROLLBACK');throw e;}};}
};
test('manual recovery settles only existing work without relisting, new purchases, random draws, due changes or policy changes',async()=>{
 const db=new D(':memory:');let draws=0,lists=0,retries=0,config={...DEFAULTS};const order={sellerID:42,typeID:34,price:10};
 const adapter={recover:async()=>{},listOrders:async()=>{lists++;return [];},buy:async()=>{retries++;return {state:'settled',quantity:1,grossISK:10};}};
 const engine=createEngine({adapter,store:{db},getConfig:()=>config,clock:()=>1000000,random:()=>{draws++;return 0;}});
 db.prepare(`INSERT INTO nm_operations(operation_key,cycle_id,group_key,day,seller_id,type_id,quantity,cost_cents,state,order_json,created_at,updated_at)
 VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run('npc-market:1:42:34:1','1','42:34:1','2026-12-01',42,34,1,1000,'pending',JSON.stringify(order),1,1);
 db.prepare('INSERT INTO nm_engine_meta VALUES (?,?)').run('nextDueAt','900000');
 const result=await engine.checkRecovery();assert.equal(result.status.pending,0);assert.equal(result.status.busy,false);assert.equal(retries,1);
 await engine.checkRecovery();assert.equal(retries,1);assert.equal(draws,0);assert.equal(lists,0);
 assert.equal(db.prepare("SELECT value FROM nm_engine_meta WHERE key='nextDueAt'").get().value,'900000');assert.deepEqual(config,DEFAULTS);db.close();
});
test('an unprovable recovery stays visible and a concurrent check shares the one pending attempt',async()=>{
 const db=new D(':memory:');let release,attempts=0;
 const engine=createEngine({adapter:{recover:()=>{attempts++;return new Promise((ok,no)=>{release=()=>no(Error('No exact receipt'));});}},
  store:{db},getConfig:()=>DEFAULTS,clock:()=>1000000,log:{error(){}}});
 const first=engine.checkRecovery(),second=engine.checkRecovery();assert.equal(attempts,1);release();
 const [a,b]=await Promise.all([first,second]);assert.equal(a.coalesced,false);assert.equal(b.coalesced,true);assert.equal(a.status.lastError,'No exact receipt');assert.equal(a.status.busy,false);db.close();
});
