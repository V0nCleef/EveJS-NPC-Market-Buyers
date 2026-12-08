"use strict";
// Dashboard work only. Never changes the engine's pricing or settlement path.
function createPreviewQueue({quotes,clock=Date.now,concurrency=2,capacity=1000}){
  const entries=new Map(),waiting=[];let active=0;
  const key=(order,c)=>JSON.stringify([c.useEveAveragePrices,c.referenceRegionID,c.referenceStationID,
    c.historyLookbackDays,c.ironMode,c.maxQuoteAgeSeconds,order.typeID,order.stationID,order.quantity]);
  function pump(){
    while(active<concurrency&&waiting.length){
      const entry=waiting.shift();entry.state='loading';active++;
      Promise.resolve().then(()=>quotes.get(entry.order.typeID,entry.config,entry.order)).then(quote=>{
        entry.quote=quote;entry.state='complete';
      },()=>{entry.quote=null;entry.state='error';}).finally(()=>{
        const now=clock(),q=entry.quote;
        entry.retryAt=Math.max(now+1000,Math.min(now+300000,q?.expiresAt??now+30000,
          Number.isFinite(q?.updatedAt)?q.updatedAt+entry.config.maxQuoteAgeSeconds*1000:Infinity));
        active--;pump();
      });
    }
  }
  function preview(order,config){
    const id=key(order,config);let entry=entries.get(id);
    if(entry&&entry.retryAt<=clock()){entries.delete(id);entry=null;}
    if(!entry){
      if(entries.size>=capacity){
        const disposable=[...entries].find(([,e])=>e.state==='complete'||e.state==='error');
        if(disposable)entries.delete(disposable[0]);
      }
      if(entries.size<capacity){
        entry={order:{...order},config:{...config},state:'queued',retryAt:Infinity};
        entries.set(id,entry);waiting.push(entry);pump();
      }
    }
    const cached=quotes.peek(order.typeID,config,order),quote=entry?.quote||cached;
    const usable=quote?.confidence==='high'&&quote.referencePrice>0&&Number.isFinite(quote.updatedAt)&&
      quote.updatedAt<=clock()+60000&&clock()-quote.updatedAt<=config.maxQuoteAgeSeconds*1000;
    return {quote,state:usable?'complete':entry?.state||'queued',
      failed:entry?.state==='error'||Boolean(entry?.quote&&(entry.quote.error||entry.quote.localError))};
  }
  return {preview,status:()=>({active,queued:waiting.length,retained:entries.size})};
}
module.exports={createPreviewQueue};
