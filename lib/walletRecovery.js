"use strict";
// Protection runs in the wallet owner. Its existing receipt field is saved in
// the same owner record/group as the balance: no second database claims a
// payment committed. The Buyers database decides retention, never payment.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),Module=require('node:module');
const COMMAND='npc-market.recover-adjustment-v1',KEY=Symbol.for('npc-market-buyers.wallet-recovery.v1');
const MAX_PINNED=4096;
const npc=key=>typeof key==='string'&&key.startsWith('npc-market:');
const clone=value=>structuredClone(value);
function blocked(message){const error=Error('NPC wallet recovery blocked: '+message);error.code='NPC_WALLET_PROOF_REQUIRED';throw error;}
function operationKey(key){return /^(npc-market:[^:]+:\d+:\d+:\d+)(?::(?:wallet|history):.+|:funding)$/.exec(key)?.[1]||null;}
function createJournal(root,{Database}={}){
  const file=path.join(require('./statePaths').stateRoot(root),'state.sqlite');
  let db;
  function open(){
    if(!db){
      const Driver=Database||require(path.join(root,'server/node_modules/better-sqlite3'));
      require('./activeUpdate').checkSchema(root,(_root,relative)=>{
        if(relative!=='_local/npc-market-buyers/state.sqlite')blocked('unexpected bookkeeping path');
        return file;
      },{Database:Driver});
      db=new Driver(file,{readonly:true,fileMustExist:true});db.pragma('query_only=ON');db.pragma('busy_timeout=1000');
    }
    return db;
  }
  function intent(key,target){
    const row=open().prepare('SELECT owner_id,is_corp,state FROM nm_wallet_intents WHERE operation_key=?').get(key);
    if(!row||row.owner_id!==target?.ownerID||Boolean(row.is_corp)!==(target.kind==='corporation')||!['pending','acknowledged'].includes(row.state))blocked('missing or mismatched immutable wallet intent');
    return row;
  }
  function complete(key){
    const op=operationKey(key);if(!op)return false;
    const row=open().prepare(`SELECT e.state engine,n.state native,n.saga_json saga FROM nm_operations e
      JOIN nm_native_ops n ON n.operation_key=e.operation_key WHERE e.operation_key=?`).get(op);
    if(!row||!['settled','rejected'].includes(row.engine)||!['settled','rejected'].includes(row.native)||row.saga!==null)return false;
    const low=op+':',high=low+'\uffff';
    if(open().prepare("SELECT 1 FROM nm_wallet_intents WHERE operation_key>=? AND operation_key<? AND state<>'acknowledged' LIMIT 1").get(low,high))return false;
    if(open().prepare("SELECT 1 FROM nm_native_outbox WHERE operation_key>=? AND operation_key<? AND state<>'sent' LIMIT 1").get(low,high))return false;
    return !open().prepare("SELECT 1 FROM nm_funding WHERE operation_key=? AND state<>'committed'").get(op);
  }
  function fundingContext(key){
    const op=operationKey(key);if(!op||key!==op+':wallet:buyer-debit')return null;
    const d=open();return {
      engine:d.prepare('SELECT * FROM nm_operations WHERE operation_key=?').get(op),
      native:d.prepare('SELECT * FROM nm_native_ops WHERE operation_key=?').get(op),
      funding:d.prepare('SELECT * FROM nm_funding WHERE operation_key=?').get(op),
      buyerID:Number(d.prepare("SELECT value FROM nm_native_meta WHERE key='buyerID'").get()?.value)
    };
  }
  function dispatchAnchor(key){
    const d=open();if(!d.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='nm_wallet_anchors'").get())return null;
    return d.prepare('SELECT owner_id,is_corp,snapshot_sha FROM nm_wallet_anchors WHERE operation_key=?').get(key)||null;
  }
  return {intent,complete,fundingContext,dispatchAnchor,close(){db?.close();db=null;}};
}
function createProtection(journal){
  function retained(receipts,limit){
    const ordinary=receipts.slice(0,limit),seen=new Set(ordinary.map(r=>r.commandID));
    for(const receipt of receipts.slice(limit)){
      if(!npc(receipt?.commandID)||seen.has(receipt.commandID))continue;
      let completed=false;try{completed=journal.complete(receipt.commandID);}catch{/* Unavailable bookkeeping cannot authorize eviction. */}
      if(!completed){ordinary.push(receipt);seen.add(receipt.commandID);}
    }
    return ordinary;
  }
  function beforeCommand(target,key,receipts){
    if(!npc(key))return;
    const intent=journal.intent(key,target);
    if(!receipts.some(r=>r?.commandID===key)&&receipts.filter(r=>npc(r?.commandID)&&!journal.complete(r.commandID)).length>=MAX_PINNED)
      blocked('unfinished receipt capacity reached; finish existing settlements first');
    return intent;
  }
  return {retained,beforeCommand,fundingContext:key=>journal.fundingContext(key),dispatchAnchor:key=>journal.dispatchAnchor(key)};
}
function cents(value){
  const numeric=Number(value),scaled=numeric*100,rounded=Math.round(scaled);
  if(!Number.isFinite(scaled)||!Number.isSafeInteger(rounded))blocked('invalid receipt money precision');
  if(Math.abs(scaled-rounded)>0.0001){
    // Keep every formerly accepted cent value (and persisted anchor) unchanged.
    // Large valid decimals can acquire multiplication noise beyond the fixed
    // tolerance. Admit only a canonical two-decimal amount whose exact decimal
    // cents agree with the safe rounded integer, never a wider numeric epsilon.
    const decimal=/^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(String(numeric));
    if(!decimal)blocked('invalid receipt money precision');
    const magnitude=BigInt(decimal[2])*100n+BigInt((decimal[3]||'').padEnd(2,'0'));
    const exact=decimal[1]? -magnitude:magnitude;
    if(exact!==BigInt(rounded))blocked('invalid receipt money precision');
  }
  return rounded;
}
function ownerSnapshotSHA(owner,target){
  if(!owner||!Number.isSafeInteger(target?.ownerID)||!['character','corporation'].includes(target.kind))blocked('missing dispatch owner snapshot');
  const receipts=target.kind==='character'?owner.walletAuthorityReceipts:owner.wallet?.authorityReceipts;
  if(receipts!=null&&!Array.isArray(receipts))blocked('invalid dispatch receipt ledger');
  const authority=(receipts||[]).map(r=>[r?.commandID??null,r?.commandType??null,r?.fingerprint??null,r?.committedAt??null]);
  let state;
  if(target.kind==='character'){
    if(owner.characterID!==target.ownerID)blocked('dispatch snapshot owner differs');
    const legacy=owner.walletOperationReceipts;if(legacy!=null&&!Array.isArray(legacy))blocked('invalid legacy dispatch ledger');
    state={balanceCents:cents(owner.balance),authority,legacy:(legacy||[]).map(r=>[r?.idempotencyKey??null,r?.fingerprint??null])};
  }else{
    if(owner.corporationID!==target.ownerID||!owner.wallet||typeof owner.wallet!=='object')blocked('dispatch corporation snapshot differs');
    state={wallet:{...owner.wallet,authorityReceipts:authority}};
  }
  const canonical=v=>{if(typeof v==='number'&&!Number.isFinite(v))blocked('invalid dispatch snapshot number');return typeof v==='bigint'?{$bigint:v.toString()}:v instanceof Date?v.toISOString():Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;};
  return crypto.createHash('sha256').update(JSON.stringify(canonical({target,state}))).digest('hex');
}
function matchingLegacy(owner,payload,key){
  // This is the reviewed personal adjust-ISK legacy fingerprint. A journal row
  // or balance alone is never used. Corporation recovery needs its exact
  // authority receipt; earlier NPC corporation payloads omitted the legacy key.
  const options=payload.options||{};
  if(options.idempotencyKey!==key||!Number.isSafeInteger(payload.charId)||typeof options.description!=='string')return null;
  for(const field of ['referenceID','entryTypeID','ownerID1','ownerID2'])if(!Number.isSafeInteger(options[field]))return null;
  const expected={charId:payload.charId,amount:payload.amount,referenceID:Number(options.referenceID||options.ownerID2||0),
    entryTypeID:Number(options.entryTypeID||10),ownerID1:Number(options.ownerID1||payload.charId),ownerID2:Number(options.ownerID2||0),
    accountKey:Number(options.accountKey||1000),description:options.description,currency:Number(options.currency||1)};
  const found=(owner?.walletOperationReceipts||[]).filter(r=>r?.idempotencyKey===key);
  if(found.length!==1)return null;
  const receipt=found[0];let fingerprint;try{fingerprint=JSON.parse(receipt.fingerprint);}catch{return null;}
  if(JSON.stringify(Object.keys(fingerprint).sort())!==JSON.stringify(Object.keys(expected).sort())||
    Object.keys(expected).some(k=>fingerprint[k]!==expected[k]))return null;
  const result=receipt.result,entry=result?.journalEntry;
  if(!result||result.success===false||result.capped===true||result.fingerprintMismatch===true||result.data?.characterID!==payload.charId||
    cents(result.delta)!==cents(payload.amount)||cents(result.previousBalance)+cents(result.delta)!==cents(result.data.balance)||
    !entry||cents(entry.amount)!==cents(payload.amount)||cents(entry.balance)!==cents(result.data.balance)||
    ['referenceID','entryTypeID','ownerID1','ownerID2','accountKey','currency','description'].some(k=>entry[k]!==expected[k]))return null;
  return {success:true,...clone(result)};
}
function unspentFunding(receiptState,owner,payload,key){
  // The full ledgers normally make absence ambiguous. There is one stronger
  // proof: this operation's ORIGINAL zero-to-full funding is still newest in
  // BOTH owner ledgers, predates its saga, and remains wholly unspent. The
  // reviewed authority prepends every command; no later debit can have rolled
  // out while that original funding remains first. Never infer this from a
  // balance, a Buyers flag, or a reconstructed funding receipt alone.
  const op=operationKey(key);if(!op||key!==op+':wallet:buyer-debit')return false;
  const context=receiptState.npcFundingContext?.(key),{engine:e,native:n,funding:f,buyerID}=context||{};
  if(!e||!n||!f||e.state!=='pending'||n.state!=='pending'||f.state!=='committed'||buyerID!==payload.charId)return false;
  const order=JSON.parse(n.order_json),s=JSON.parse(n.saga_json);
  if(e.operation_key!==op||n.operation_key!==op||f.operation_key!==op||e.order_json!==n.order_json||
    n.fingerprint!==crypto.createHash('sha256').update(JSON.stringify({order,quantity:n.quantity})).digest('hex')||
    e.quantity!==n.quantity||!Number.isSafeInteger(n.quantity)||n.quantity<=0||
    order.source!=='player'||order.isCorp!==false||order.ownerID!==order.sellerID||
    e.seller_id!==order.sellerID||e.type_id!==order.typeID||
    !new RegExp('^npc-market:[^:]+:'+order.sellerID+':'+order.typeID+':'+order.stationID+'$').test(op)||
    s?.schemaVersion!==1||s.operationKey!==op||s.direction!=='buyer-consumes-player-sell'||s.status!=='forward'||
    s.buyerCharacterID!==buyerID||s.buyerWalletID!==buyerID||s.buyerIsCorp!==false||s.chargeBuyerWallet!==true||
    s.sellerCharacterID!==order.sellerID||s.sellerWalletID!==order.sellerID||s.sellerIsCorp!==false||
    String(s.orderID)!==order.orderID||s.typeID!==order.typeID||s.destinationStationID!==order.stationID||
    s.tradedQuantity!==n.quantity||s.orderPrice!==order.price||s.availableQuantity!==order.quantity||
    cents(s.grossCost)!==cents(order.price*n.quantity)||e.cost_cents!==cents(s.grossCost)||f.amount_cents!==e.cost_cents||f.amount_cents<=0||
    ['buyerDebited','sellerCredited','taxDebited','daemonAttempted','crossingDaemonAttempted','priceImprovementRefunded'].some(k=>s[k]!==false)||
    s.crossingOrderID!==null||s.fillResponse!==null||s.crossingFillResponse!==null||s.priceImprovementRefund!==0||
    !Array.isArray(s.itemLegs)||!s.itemLegs.length||s.itemLegs.some(l=>l.destinationItem!==null||l.compensated!==false))return false;
  const expectedDebit={charId:buyerID,amount:-s.grossCost,options:{description:'Market purchase of '+s.typeID,
    ownerID1:buyerID,ownerID2:order.sellerID,referenceID:order.stationID,entryTypeID:2,idempotencyKey:key}};
  if(receiptState.fingerprint('character.adjust-isk',payload)!==receiptState.fingerprint('character.adjust-isk',expectedDebit))return false;
  const fundKey=op+':funding',authority=owner.walletAuthorityReceipts,legacy=owner.walletOperationReceipts;
  if(!Array.isArray(authority)||!Array.isArray(legacy)||authority[0]?.commandID!==fundKey||legacy[0]?.idempotencyKey!==fundKey||
    authority.filter(r=>r?.commandID===fundKey).length!==1||legacy.filter(r=>r?.idempotencyKey===fundKey).length!==1)return false;
  const fundPayload={charId:buyerID,amount:f.amount_cents/100,options:{description:'NPC Market Buyers: receipted institutional procurement funding',
    entryTypeID:3,ownerID1:buyerID,ownerID2:buyerID,referenceID:buyerID,idempotencyKey:fundKey}};
  const a=authority[0],r=a.result,l=matchingLegacy(owner,fundPayload,fundKey),at=Date.parse(a.committedAt),created=Date.parse(s.createdAt);
  if(a.commandType!=='character.adjust-isk'||a.fingerprint!==receiptState.fingerprint('character.adjust-isk',fundPayload)||
    !Number.isFinite(at)||!Number.isFinite(created)||at>created||!l||r?.success!==true||r.duplicate!==false||r.capped===true||r.fingerprintMismatch===true||
    r.data?.characterID!==buyerID||cents(r.previousBalance)!==0||cents(l.previousBalance)!==0||
    cents(r.delta)!==f.amount_cents||cents(r.data.balance)!==f.amount_cents||cents(owner.balance)!==f.amount_cents||
    !r.journalEntry||r.journalEntry.transactionID!==l.journalEntry.transactionID||r.journalEntry.transactionDate!==l.journalEntry.transactionDate||
    Object.keys(l.journalEntry).some(k=>r.journalEntry[k]!==l.journalEntry[k]))return false;
  return true;
}
function recover(receiptState,ownerState,request,metadata){
  const {commandType,payload}=request||{},key=metadata?.commandID;
  if(!npc(key)||key.length>320||!['character.adjust-isk','corporation.adjust-isk'].includes(commandType))blocked('unsupported recovery request');
  const target=commandType==='character.adjust-isk'?{kind:'character',ownerID:payload?.charId}:{kind:'corporation',ownerID:payload?.corporationID};
  if(!Number.isSafeInteger(target.ownerID)||target.ownerID<=0)blocked('unsupported recovery owner');
  const refusal=message=>blocked(`${message} (command ${key}, ${target.kind} ${target.ownerID})`);
  const intent=receiptState.assertNpcIntent(target,key);
  const fingerprint=receiptState.fingerprint(commandType,payload),existing=receiptState.findOwnerReceipt(target,key);
  if(existing){if(existing.commandType!==commandType||existing.fingerprint!==fingerprint)refusal('saved authority receipt differs from the original command');return;}
  const owner=target.kind==='character'?ownerState.getCharacterRecord(target.ownerID):ownerState.getCorporationRuntime(target.ownerID);
  const legacy=target.kind==='character'?(owner?.walletOperationReceipts||[]).filter(r=>r?.idempotencyKey===key):[];
  const result=commandType==='character.adjust-isk'?matchingLegacy(owner,payload,key):null;
  if(!result){
    // This is the existing no-eviction proof, checked IN the owner rather than
    // its possibly stale game-process mirror. A successful/failed acknowledged
    // intent or a contradictory legacy receipt cannot use absence as proof.
    const anchor=receiptState.npcDispatchAnchor?.(key);
    if(anchor&&(anchor.owner_id!==target.ownerID||anchor.is_corp!==(target.kind==='corporation'?1:0)||!/^[a-f0-9]{64}$/.test(anchor.snapshot_sha)))refusal('dispatch snapshot identity differs');
    if(owner&&intent?.state==='pending'&&legacy.length===0&&receiptState.isOwnerReceiptListSaturated(target)===false)return;
    // This immutable BEFORE-dispatch snapshot is not a payment receipt. An
    // exact current owner match proves no intervening wallet command could
    // have committed and then rolled out. Only then may the original command
    // execute normally. Old intents without this proof are never backfilled.
    if(owner&&intent?.state==='pending'&&legacy.length===0&&anchor&&ownerSnapshotSHA(owner,target)===anchor.snapshot_sha)return;
    if(commandType==='character.adjust-isk'&&owner&&intent?.state==='pending'&&legacy.length===0&&unspentFunding(receiptState,owner,payload,key))return;
    refusal('no exact surviving payment receipt; owner reconciliation required');
  }
  result.duplicate=true; // Restored proof must never masquerade as original fresh funding.
  const saved=receiptState.restoreNpcReceipt(target,{commandID:key,commandType,fingerprint,committedAt:new Date().toISOString(),result});
  if(saved?.success!==true)refusal('restored receipt was not saved');
  // The ordinary authority path now returns this exact result as a duplicate.
  // Its normal durability barrier must still succeed before the saga advances.
}
function once(source,needle,replacement){if(source.split(needle).length!==2)throw Error('NPC wallet recovery source seam changed');return source.replace(needle,replacement);}
function prepare(source,kind,root){
  source=String(source).replace(/\r\n/g,'\n');
  require('./walletSourceContract').identity(source,kind);
  const helper=JSON.stringify(__filename),rootText=JSON.stringify(root);
  if(kind==='receipt'){
    source=once(source,'  const existing = (canPersistReceipt ? getReceipts(target) : []).find(',
      `  require(${helper}).protection(${rootText}).beforeCommand(target, commandID, canPersistReceipt ? getReceipts(target) : []);\n  const existing = (canPersistReceipt ? getReceipts(target) : []).find(`);
    source=once(source,'record.walletAuthorityReceipts = receipts.slice(0, MAX_RECEIPTS);',`record.walletAuthorityReceipts = require(${helper}).protection(${rootText}).retained(receipts, MAX_RECEIPTS);`);
    source=once(source,'runtime.wallet.authorityReceipts = receipts.slice(0, MAX_RECEIPTS);',`runtime.wallet.authorityReceipts = require(${helper}).protection(${rootText}).retained(receipts, MAX_RECEIPTS);`);
    source=once(source,'module.exports = {',`module.exports = {\n  npcDispatchAnchor(key) { return require(${helper}).protection(${rootText}).dispatchAnchor(key); },\n  npcFundingContext(key) { return require(${helper}).protection(${rootText}).fundingContext(key); },\n  assertNpcIntent(target,key) { return require(${helper}).protection(${rootText}).beforeCommand(target,key,getReceipts(target)); },\n  restoreNpcReceipt(target,receipt) {\n    require(${helper}).protection(${rootText}).beforeCommand(target,receipt.commandID,getReceipts(target));\n    return appendReceipt(target,receipt);\n  },`);
  }else if(kind==='transport'){
    source=once(source,'        return await client.call(commandType, payload, {',`        const recovery = metadata.npcMarketRecoverOnly === true;\n        return await client.call(recovery ? ${JSON.stringify(COMMAND)} : commandType, recovery ? {commandType,payload} : payload, {`);
  }else if(kind==='worker'){
    source=once(source,'    const outcome = receiptState.executeIdempotently(',`    if (commandType === ${JSON.stringify(COMMAND)}) {\n      const request = payload;\n      require(${helper}).recover(receiptState, require(path.join(__dirname, './walletAuthorityOwnerState')), request, context.metadata);\n      commandType = request.commandType; payload = request.payload;\n    }\n    const outcome = receiptState.executeIdempotently(`);
  }
  return source;
}
let instance;
function protection(root){if(!instance)instance=createProtection(createJournal(root));return instance;}
function install(root){
  if(globalThis[KEY])return globalThis[KEY];
  const version=JSON.parse(fs.readFileSync(path.join(root,'server/package.json'),'utf8')).version;
  if(['261028.1','261108.1'].includes(version)){
    // Keep the shipped older host route and its receipt-eviction refusal.
    // New owner-process hooks are enabled only on the separately reviewed
    // 261115.2+ files below. Do not silently downgrade an unknown new host.
    const identity=require('./orphanHostIdentities.json').qualified.find(row=>row.evejs===version);
    const digest=name=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'server/src/services',name),'utf8').replace(/\r\n/g,'\n')).digest('hex');
    if(identity&&digest('account/walletState.js')===identity.walletSource&&digest('market/marketProxyService.js')===identity.marketSource)
      return {active:false,reason:'reviewed_legacy_host_keeps_existing_guard'};
    throw Error('Unreviewed legacy wallet recovery host');
  }
  const names={receipt:'walletAuthorityReceiptState.js',transport:'walletAuthorityTransport.js',worker:'walletAuthorityProcess.worker.js',legacy:'walletState.js'};
  const host=require('./walletRecoveryIdentities.json').hosts?.[version];
  if(!host)throw Error('Unreviewed wallet recovery host version');
  const canonical=p=>path.resolve(p).replace(/\\/g,'/')[process.platform==='win32'?'toLowerCase':'toString']();
  const files=new Map();
  for(const [kind,name] of Object.entries(names)){
    const file=path.join(root,'server/src/services/account',name);
    const source=fs.readFileSync(file,'utf8');
    try{require('./walletSourceContract').identity(source,kind,host[kind]);}
    catch(error){throw Error('Wallet recovery host source tuple differs: '+kind+' ('+error.message+')');}
    prepare(source,kind,root);
    if(kind!=='legacy'){
      if(require.cache[file])throw Error('Wallet recovery must load before the wallet authority');
      files.set(canonical(file),kind);
    }
  }
  const compile=Module.prototype._compile;
  Module.prototype._compile=function(source,filename){const kind=files.get(canonical(filename));return compile.call(this,kind?prepare(source,kind,root):source,filename);};
  return globalThis[KEY]={active:true,root};
}
module.exports={COMMAND,install,prepare,protection,recover,ownerSnapshotSHA,unspentFunding,createJournal,createProtection,matchingLegacy,operationKey,MAX_PINNED};
