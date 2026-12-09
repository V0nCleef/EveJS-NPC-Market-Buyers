'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createNativeBridge,isRegisteredPlayerBot}=require('../lib/settlement');
test('only an exact bot registry record identifies an NPC; absent older tables and human entries remain eligible',()=>{
 assert.equal(isRegisteredPlayerBot({read:(t,p)=>{assert.equal(t,'playerBots');assert.equal(p,'/20');return {success:true,data:{characterID:20}};}},20),true);
 for(const errorMsg of ['TABLE_NOT_FOUND','ENTRY_NOT_FOUND'])assert.equal(isRegisteredPlayerBot({read:()=>({success:false,errorMsg})},10),false);
 for(const result of [{success:true,data:{characterID:21}},{success:false,errorMsg:'READ_FAILED'},null])assert.throws(()=>isRegisteredPlayerBot({read:()=>result},20),/identity|lookup/);
 assert.throws(()=>isRegisteredPlayerBot({},20),/unavailable/);
});
test('new checks skip registered NPC offers before market RPCs while existing journal normalization is preserved',async()=>{
 const fetched=[],record=id=>({orderId:String(id),ownerId:id===1?20:10,typeId:34}),
  native={database:{read:(_t,p)=>p==='/20'?{success:true,data:{characterID:20}}:{success:false,errorMsg:'ENTRY_NOT_FOUND'}},
   listEscrowRecords:()=>[record(1),record(2)],characters:{peekCharacterRecord:()=>({accountId:1})},getOwnerOrderResponseOrder:o=>o,
   fetchOrderById:async id=>{fetched.push(id);return {order_id:id,owner_id:10,is_corp:false,bid:false,state:'open',source:'player',type_id:34,station_id:60003760,price:10,vol_remaining:6,vol_entered:6};}};
 const bridge=createNativeBridge(native),orders=await bridge.listOrders();assert.deepEqual(fetched,['2']);assert.equal(orders.length,1);assert.equal(orders[0].sellerID,10);
 const botOrder={order_id:'1',owner_id:20,is_corp:false,bid:false,state:'open',source:'player',type_id:34,station_id:60003760,price:10,vol_remaining:6,vol_entered:6};
 assert.equal(bridge._testing.normalize(botOrder,record(1)).sellerID,20,'old pending bot work can still validate and recover');
});
test('an unreadable identity registry refuses new scanning rather than buying an unclassified NPC',async()=>{
 let fetched=false;const bridge=createNativeBridge({listEscrowRecords:()=>[{orderId:'1',ownerId:20}],database:{read:()=>({success:false,errorMsg:'READ_FAILED'})},fetchOrderById:async()=>{fetched=true;}});
 await assert.rejects(bridge.listOrders(),/identity lookup failed/);assert.equal(fetched,false);
});
test('a copied save retains bot identity without its owning mod loaded; schema and identity mismatches fail closed',t=>{
 const fs=require('node:fs'),path=require('node:path'),{DatabaseSync}=require('node:sqlite');
 const scratch=path.resolve(process.env.NMB_TEST_TMP||path.join(__dirname,'../.test-runtime'));fs.mkdirSync(scratch,{recursive:true});
 const temp=fs.mkdtempSync(path.join(scratch,'bot-identity-')),file=path.join(temp,'world.sqlite'),write=new DatabaseSync(file);
 const Driver=class{constructor(p,options){this.db=new DatabaseSync(p,{readOnly:options.readonly});}prepare(s){return this.db.prepare(s);}pragma(s){return this.db.prepare('PRAGMA '+s).all();}close(){this.db.close();}};
 const create=()=>require('../lib/botSeller').createPlayerBotSellerCheck({database:{tableExists:()=>false,_sqliteDbPath:file}},{Database:Driver});
 let check=create();t.after(()=>{check.close();write.close();assert.ok(fs.realpathSync(temp).startsWith(fs.realpathSync(scratch)+path.sep));fs.rmSync(temp,{recursive:true,force:true});});
 assert.equal(check(20),false);write.exec("CREATE TABLE playerBots(key TEXT PRIMARY KEY,json TEXT NOT NULL)");write.prepare('INSERT INTO playerBots VALUES (?,?)').run('20',JSON.stringify({characterID:20}));
 assert.equal(check(20),true);assert.equal(check(10),false);
 write.prepare('UPDATE playerBots SET json=?').run(JSON.stringify({characterID:21}));assert.throws(()=>check(20),/identity mismatch/);
 check.close();write.exec('ALTER TABLE playerBots ADD COLUMN unexpected TEXT');check=create();assert.throws(()=>check(20),/Unreviewed/);
});
