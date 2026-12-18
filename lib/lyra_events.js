'use strict';
// Presentation-only. Observer failures must never enter the engine's settlement catch.
const path=require('node:path');
const valid=id=>Number.isSafeInteger(id)&&id>0;
const cents=x=>typeof x==='number'&&x>=0&&Number.isSafeInteger(Math.round(x*100))?Math.round(x*100):null;
const idOf=s=>Number(s?.characterID??s?.charid);
function confirmed(db,row){
  if(!row||!valid(row.character_id)||!valid(row.id)||!['purchase','recovery','rejected'].includes(row.kind))return;
  const d=JSON.parse(row.details);
  const key=row.kind==='purchase'?row.operation_key:d.operationKey;
  if(typeof key!=='string'||!key.startsWith('npc-market:')||key.length>256)return;
  const op=db.prepare('SELECT * FROM nm_operations WHERE operation_key=? AND seller_id=?').get(key,row.character_id);
  if(!op)return;
  if(row.kind==='recovery')return op.state==='pending'?{kind:'blocked',key}:null;
  if(row.kind==='rejected')return op.state==='rejected'?{kind:'rejected'}:null;
  if(op.state!=='settled'||op.offline_purchase!==0||d.offlinePurchase!==false)return;
  const native=db.prepare('SELECT state,quantity,result_json FROM nm_native_ops WHERE operation_key=?').get(key);
  if(native?.state!=='settled'||native.quantity!==op.quantity)return;
  const order=JSON.parse(op.order_json),r=JSON.parse(op.result_json),n=JSON.parse(native.result_json);
  if(!valid(op.quantity)||!valid(op.cost_cents)||!valid(op.type_id)||order.sellerID!==op.seller_id||
     order.source!=='player'||order.typeID!==op.type_id||typeof order.isCorp!=='boolean'||
     !/^[1-9][0-9]{0,19}$/.test(order.orderID)||!valid(order.quantity)||order.quantity<op.quantity)return;
  const tax=cents(r.taxISK);
  if(tax===null||tax>op.cost_cents)return;
  for(const item of [r,n,d]){
    if(item.state!=='settled'||item.operationKey!==key||item.sellerID!==op.seller_id||
       String(item.orderID)!==order.orderID||item.quantity!==op.quantity||
       item.remainingQuantity!==order.quantity-op.quantity||cents(item.grossISK)!==op.cost_cents||
       cents(item.taxISK)!==tax)return;
  }
  return {kind:'sale',type:op.type_id,order:order.orderID,corp:order.isCorp,units:op.quantity,
    gross:op.cost_cents,tax,last:r.remainingQuantity===0};
}
function createFeed({root,store,engine,clock=Date.now,defer=setImmediate,getSessions}){
  const subscriptions=new WeakMap();
  const sessions=getSessions||(()=>require(path.join(root,'server/src/services/chat/sessionRegistry')).getSessions());
  const live=(s,id)=>idOf(s)===id&&!s.socket?.destroyed&&!s._characterControlDisconnected&&typeof s.sendNotification==='function';
  const fail=()=>{}; // No raw receipt, server id or exception reaches the pilot.
  let attached=false;
  // Offline batches can yield after recording activity but before clearing busy.
  // Only a pending transition may schedule a bounded, per-session recheck.
  function check(s,observer,transition,attempt=0){
    try{
      if(subscriptions.get(s)!==observer||observer.transition!==transition||!live(s,observer.pilot))return;
      const status=engine.status();
      if(status.busy&&attempt<8){
        observer.timer=setTimeout(()=>check(s,observer,transition,attempt+1),Math.min(100*2**attempt,3000));
        observer.timer.unref?.();
        return;
      }
      observer.transition=observer.timer=null;
      if(status.busy)return;
      const {key,send}=transition;
      const op=store.db.prepare('SELECT state FROM nm_operations WHERE operation_key=? AND seller_id=?').get(key,observer.pilot);
      if(!observer.blocked&&op?.state==='pending'&&status.pending>0&&status.lastError){
        send({kind:'blocked'},'blocked');
        observer.blocked=key;
      }else if(observer.blocked===key&&['settled','rejected'].includes(op?.state)&&
               status.pending===0&&!status.lastError&&status.running&&store.getConfig().enabled){
        send({kind:'resumed'},'resumed');
        observer.blocked=null;
      }
    }catch(e){
      if(observer.transition===transition)observer.transition=observer.timer=null;
      fail();
    }
  }
  function publish(value){
    if(!['purchase','recovery','rejected'].includes(value.kind)||!valid(value.characterID)||!value.operationKey)return;
    const id=value.characterID,key=value.operationKey;
    defer(()=>{
      try{
        const targets=sessions().filter(s=>subscriptions.get(s)?.pilot===id&&live(s,id));
        if(!targets.length)return;
        const row=store.db.prepare('SELECT id,character_id,kind,details,operation_key FROM nm_activity WHERE operation_key=? AND character_id=?').get(key,id);
        if(!row||row.kind!==value.kind)return;
        const item=confirmed(store.db,row);
        for(const s of targets){
          try{
            const observer=subscriptions.get(s);
            const send=(e,tag)=>s.sendNotification('OnNpcMarketBuyersLyra','clientID',
              [JSON.stringify({...e,pilot:id,seq:String(row.id)+'-'+tag,at:clock()})]);
            if(item?.kind==='sale'&&row.id>observer.after){
              observer.after=row.id;
              send(item,'sale');
            }
            if(!observer.transition&&(observer.blocked||item?.kind==='blocked')){
              observer.transition={key:observer.blocked||item.key,send};
              check(s,observer,observer.transition);
            }
          }catch(e){fail();}
        }
      }catch(e){fail();}
    });
  }
  return function subscribe(session,pilot,enabled){
    if(typeof enabled!=='boolean'||!valid(pilot)||!live(session,pilot))throw Error('Invalid Lyra session');
    const previous=subscriptions.get(session);
    if(previous?.timer)clearTimeout(previous.timer);
    if(!enabled){subscriptions.delete(session);return {listening:false};}
    const after=store.db.prepare('SELECT COALESCE(MAX(id),0) AS id FROM nm_activity').get().id;
    if(!attached){
      const original=store.recordActivity;
      if(typeof original!=='function')throw Error('Activity unavailable');
      store.recordActivity=function(value){
        const result=original.call(store,value);
        try{publish(value);}catch(e){fail();}
        return result;
      };
      attached=true;
    }
    subscriptions.set(session,{pilot,after,blocked:false});
    return {listening:true};
  };
}
module.exports={confirmed,createFeed};

