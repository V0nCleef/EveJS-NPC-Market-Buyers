"use strict";
const {AsyncLocalStorage}=require('node:async_hooks');
const crypto=require('node:crypto');
const path=require('node:path');
const {isRegisteredPlayerBot,createPlayerBotSellerCheck}=require('./botSeller');
const MARKER='npc-market-buyers:institution:v1';

// New hosts acknowledge wallet commands before their two-second save group.
// Observe the owning store's receipt; neither force a save nor trust a timer.
function createDurability(native,{Database,timeoutMS=15000,intervalMS=25}={}) {
  const grouped=typeof native.database?.flushDurable==='function';
  const fail=message=>{const e=Error('NPC settlement durability: '+message);e.code='NPC_DURABILITY_BARRIER';return e;};
  async function world(){
    if(!grouped)return;
    const saved=await native.database.flushDurable();
    if(saved?.success!==true)throw fail(saved?.errorMsg||'world save was not acknowledged');
  }
  async function wallet(key,intent,result){
    if(!grouped)return;
    if(!intent||!Number.isSafeInteger(intent.owner_id)||intent.owner_id<=0)throw fail('wallet intent owner is missing');
    const target={kind:intent.is_corp?'corporation':'character',ownerID:intent.owner_id};
    const expected=native.walletReceipts?.findOwnerReceipt(target,key);
    if(!expected||expected.commandID!==key||typeof expected.commandType!=='string'||typeof expected.fingerprint!=='string')
      throw fail('owner acknowledgement has no exact receipt');
    const Driver=Database||require(path.join(native.root,'server/node_modules/better-sqlite3'));
    const db=new Driver(native.database._sqliteDbPath,{readonly:true,fileMustExist:true});
    try{
      db.pragma('query_only=ON');
      if(db.pragma('application_id',{simple:true})!==0x45564744||db.pragma('user_version',{simple:true})!==36)
        throw fail('unreviewed grouped wallet schema');
      const statement=db.prepare(intent.is_corp?
        `SELECT c.command_id,c.command_type,c.fingerprint,json_extract(c.command_result_json,'$.success') success
          FROM corporation_wallet_owners o JOIN corporation_wallets w ON w.parent_id=o.row_id
          JOIN corporation_wallet_commands c ON c.parent_id=w.row_id WHERE o.corporation_id=? AND c.command_id=?`:
        `SELECT c.command_id,c.command_type,c.fingerprint,json_extract(c.command_result_json,'$.success') success
          FROM character_wallets o JOIN character_wallet_commands c ON c.parent_id=o.row_id
          WHERE o.character_id=? AND c.command_id=?`);
      const deadline=performance.now()+timeoutMS;
      do{
        const rows=statement.all(intent.owner_id,key);
        if(rows.length>1)throw fail('duplicate durable owner receipts');
        if(rows.length){
          const r=rows[0];
          if(r.fingerprint!==expected.fingerprint||r.command_type!==expected.commandType||
              Boolean(r.success)!==(result?.success===true))throw fail('durable owner receipt differs from acknowledgement');
          return;
        }
        await new Promise(resolve=>setTimeout(resolve,intervalMS));
      }while(performance.now()<deadline);
      throw fail('owner receipt is not yet durable; retain the pending intent and retry');
    }finally{db.close();}
  }
  return {grouped,world,wallet};
}

function createGate(timeoutMS=30000) {
  const context=new AsyncLocalStorage();let tail=Promise.resolve();
  function wrap(fn) { return async function(...args) {
    if(context.getStore()?.active)return fn.apply(this,args);
    let release;const turn=new Promise(resolve=>{release=resolve;});
    const previous=tail;tail=previous.then(()=>turn,()=>turn);
    let timeout;
    try { await Promise.race([previous,new Promise((_,reject)=>{
      timeout=setTimeout(()=>reject(Error('Market mutation queue timeout; retry later')),timeoutMS);
    })]); }
    catch(error){previous.finally(release);throw error;}
    finally{clearTimeout(timeout);}
    const lease={active:true};
    try{return await context.run(lease,()=>fn.apply(this,args));}finally{lease.active=false;release();}
  }; }
  return {wrap};
}
function definitive(message){const error=Error(message);error.definitive=true;return error;}
function money(value){return Math.round(Number(value)*100);}
function createNativeBridge(native) {
  const isBotSeller=createPlayerBotSellerCheck(native);
  const durability=createDurability(native);
  const gate=createGate();let store=null,closed=false,readiness={ready:false,reason:'Native settlement has not been checked'};
  const db=()=>{if(!store||closed)throw Error('NPC market store unavailable');return store.db;};
  const orphan=require('./orphanReconciliation').createOrphanReconciliation({native,db,store:()=>store,walletMetadata,walletAcknowledged});
  function attach(value) {
    if(!value||!value.db)throw Error('NPC market persistent store required');
    if(store && store!==value)throw Error('NPC market bridge already bound');
    store=value;closed=false;
    db().exec(`CREATE TABLE IF NOT EXISTS nm_native_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS nm_native_ops(operation_key TEXT PRIMARY KEY, fingerprint TEXT NOT NULL,
        state TEXT NOT NULL, order_json TEXT NOT NULL, quantity INTEGER NOT NULL,
        saga_json TEXT, result_json TEXT, updated_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS nm_funding(operation_key TEXT PRIMARY KEY, day TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,state TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS nm_native_outbox(operation_key TEXT PRIMARY KEY, payload TEXT NOT NULL,
        state TEXT NOT NULL DEFAULT 'pending');
      CREATE TABLE IF NOT EXISTS nm_wallet_intents(operation_key TEXT PRIMARY KEY, owner_id INTEGER NOT NULL,
        is_corp INTEGER NOT NULL, state TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS nm_wallet_anchors(operation_key TEXT PRIMARY KEY, owner_id INTEGER NOT NULL,
        is_corp INTEGER NOT NULL, snapshot_sha TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS nm_native_ops_recovery ON nm_native_ops(state,updated_at);
      CREATE INDEX IF NOT EXISTS nm_native_outbox_pending ON nm_native_outbox(state);`);
  }
  async function ready(){
    try {
    const health=await native.marketDaemonClient.call('Health',{});
    if(!health||!Array.isArray(health.capabilities)||!health.capabilities.includes('conditional-fill-v1'))
      throw Error('NPC Market Buyers requires native market capability conditional-fill-v1');
    if(!native.authority.isWalletAuthorityProcessEnabled())
      throw Error('NPC Market Buyers requires the durable wallet authority process');
    readiness={ready:true,reason:null,capability:'conditional-fill-v1',walletAuthority:true};
    return true;
    } catch(error){readiness={ready:false,reason:String(error.message||error)};throw error;}
  }
  // `replayProven` is set only by drainOutbox after it has proven from the
  // owner's own market history that the command never committed.
  function walletMetadata(options,ownerID,isCorp=false,{replayProven=false}={}) {
    const key=String(options&&options.idempotencyKey||'');
    let recoverOnly=false;
    if(!key.startsWith('npc-market:'))return {};
    if(ownerID) {
      const target={kind:isCorp?'corporation':'character',ownerID};
      const intent=db().prepare('SELECT owner_id,is_corp FROM nm_wallet_intents WHERE operation_key=?').get(key);
      if(intent) {
        if(intent.owner_id!==ownerID||Boolean(intent.is_corp)!==isCorp)throw Error('NPC wallet intent owner mismatch');
        // The game-process mirror can lag at startup or after owner restart.
        // Every protected money replay is decided by the actual wallet owner,
        // even when that mirror appears empty, unsaturated or has an old hit.
        if(native.receiptRecovery===true&&(key.includes(':wallet:')||key.endsWith(':funding')))recoverOnly=true;
        else if(!replayProven&&receiptUnprovable(target,key))
          throw Error(`NPC wallet receipt may have been evicted; owner reconciliation required (command ${key}, ${target.kind} ${ownerID})`);
      } else {
        let snapshot=null;
        if(native.receiptRecovery===true&&(key.includes(':wallet:')||key.endsWith(':funding'))){
          if(typeof native.database?.readPersisted!=='function')throw Error('Authoritative pre-dispatch wallet read unavailable');
          const record=native.database.readPersisted('walletAuthorityState','/'+(isCorp?'corporation:':'character:')+ownerID);
          if(record?.success===true)snapshot=require('./walletRecovery').ownerSnapshotSHA(record.data,target);
          else if(record?.errorMsg!=='ENTRY_NOT_FOUND')throw Error('Authoritative pre-dispatch wallet read failed');
        }
        db().transaction(()=>{
          db().prepare('INSERT INTO nm_wallet_intents VALUES (?,?,?,?)').run(key,ownerID,isCorp?1:0,'pending');
          if(snapshot)db().prepare('INSERT INTO nm_wallet_anchors VALUES (?,?,?,?)').run(key,ownerID,isCorp?1:0,snapshot);
        })();
      }
    }
    return {commandID:key,source:'npc-market-buyers',...(recoverOnly?{npcMarketRecoverOnly:true}:{})};
  }
  function hasWalletReceipt(options,ownerID,isCorp=false) {
    const key=String(options&&options.idempotencyKey||'');
    const target={kind:isCorp?'corporation':'character',ownerID};
    return Boolean(key.startsWith('npc-market:')&&native.walletReceipts&&(
      native.walletReceipts.findOwnerReceipt(target,key)||
      // The actual owner decides replay and enforces funds. A stale game-side
      // balance must not prevent its exact saved receipt from being checked.
      (native.receiptRecovery===true&&key.includes(':wallet:')&&
        db().prepare('SELECT 1 FROM nm_wallet_intents WHERE operation_key=? AND owner_id=? AND is_corp=?').get(key,ownerID,isCorp?1:0))));
  }
  function walletAcknowledged(options,result,onAcknowledged) {
    const key=String(options&&options.idempotencyKey||'');
    if(!key.startsWith('npc-market:'))return;
    if(result&&result.fingerprintMismatch)throw Error('NPC wallet command receipt fingerprint mismatch; owner reconciliation required');
    const acknowledge=()=>{
      const mark=()=>db().prepare("UPDATE nm_wallet_intents SET state='acknowledged' WHERE operation_key=?").run(key);
      // Wait outside SQLite; then acknowledge and finish the history row in
      // one synchronous transaction. A refused outbox write rolls both back.
      if(onAcknowledged)return db().transaction(()=>{mark();onAcknowledged();})();
      mark();
    };
    if(durability.grouped){
      const intent=db().prepare('SELECT owner_id,is_corp FROM nm_wallet_intents WHERE operation_key=?').get(key);
      return durability.wallet(key,intent,result).then(acknowledge);
    }
    return acknowledge();
  }
  function hasUnacknowledgedWallet(operationKey) {
    const prefix=operationKey+':wallet:';
    return Boolean(db().prepare("SELECT 1 FROM nm_wallet_intents WHERE state='pending' AND substr(operation_key,1,?)=? LIMIT 1").get(prefix.length,prefix));
  }
  function identity(stationID) {
    const stored=db().prepare("SELECT value FROM nm_native_meta WHERE key='buyerID'").get();
    let id=stored?Number(stored.value):0;
    if(!id) {
      // Recover an identity if the world write committed before the mod DB did.
      const rows=native.database.read('characters','/');
      const matches=Object.entries(rows.success&&rows.data||{}).filter(([,r])=>r&&r.npcMarketInstitution===MARKER);
      if(matches.length>1)throw Error('Multiple institutional buyer identities; owner reconciliation required');
      id=matches.length?Number(matches[0][0]):native.allocator.reserveCharacterID();
      db().prepare('INSERT INTO nm_native_meta VALUES (?,?)').run('buyerID',String(id));
    }
    const existing=native.characters.peekCharacterRecord(id);
    if(existing) {
      if(existing.npcMarketInstitution!==MARKER||existing.accountId!==null)
        throw Error('Institutional buyer identity collision');
      return id;
    }
    const station=native.getStationRecord(stationID);
    if(!station)throw definitive('Unsupported market station');
    const timestamp=(BigInt(Date.now())*10000n+116444736000000000n).toString();
    // Native itemStore treats accountId:null as an owner without a login and
    // skips its player starter-ship bootstrap. Suppress skill grants as well.
    const record={accountId:null,characterName:'EveJS Institutional Procurement',npcMarketInstitution:MARKER,suppressSkillBootstrap:true,
      description:'Server-managed NPC Market Buyers institution. No login account. Purchased goods retained in station hangars.',
      gender:1,bloodlineID:1,ancestryID:1,raceID:1,typeID:1373,corporationID:1000009,
      schoolID:11,allianceID:0,factionID:500001,stationID,homeStationID:stationID,cloneStationID:stationID,
      solarSystemID:native.getStationSolarSystemID(stationID),
      constellationID:native.getStationConstellationID(stationID),regionID:Number(station.regionID||station.regionId||0),
      createDateTime:timestamp,startDateTime:timestamp,logoffDate:timestamp,
      balance:0,aurBalance:0,plexBalance:0,balanceChange:0,walletJournal:[],marketTransactions:[],
      employmentHistory:[],standingData:{char:[],corp:[],npc:[]},characterAttributes:{charisma:20,intelligence:20,memory:20,perception:20,willpower:20},
      skillPoints:0,freeSkillPoints:0,shipID:0,skillHistory:[],boosters:[],implants:[],jumpClones:[]};
    const write=native.database.write('characters',`/${id}`,record);
    if(!write||!write.success)throw Error('Institutional identity creation failed');
    if(!durability.grouped){
      const flush=native.database.flushTableSync('characters');
      if(!flush||!flush.success)throw Error('Institutional identity persistence failed');
    }
    return id;
  }
  function normalize(ownerOrder,escrow) {
    const row=native.getOwnerOrderResponseOrder(ownerOrder);
    const sellerID=Number(escrow.ownerId),seller=native.characters.peekCharacterRecord(sellerID);
    if(!seller||Number(seller.accountId)<=0||seller.npcMarketInstitution)return null;
    const ownerID=Number(ownerOrder.owner_id),isCorp=Boolean(ownerOrder.is_corp);
    if(row.bid||ownerOrder.state!=='open'||String(ownerOrder.source||row.source)!=='player')return null;
    if(isCorp ? Number(escrow.walletOwnerId)!==ownerID : ownerID!==sellerID)return null;
    const entered=Number(row.vol_entered),remaining=Number(row.vol_remaining);
    const originalQuantity=Number.isSafeInteger(entered)&&entered>=remaining&&entered>0?entered:null;
    return {orderID:String(ownerOrder.order_id||row.order_id),sellerID,ownerID,isCorp,
      accountKey:isCorp?Number(escrow.accountKey):null,typeID:Number(row.type_id),stationID:Number(row.station_id),
      regionID:Number(row.region_id),price:Number(row.price),quantity:remaining,originalQuantity,source:'player',
      issuedAt:row.issued_at,
      expiresAt:Number.isFinite(Date.parse(row.issued_at))&&Number(row.duration_days)>0?
        new Date(Date.parse(row.issued_at)+Number(row.duration_days)*86400000).toISOString():null,
      reason:isCorp&&!native.authority.isWalletAuthorityProcessEnabled()?'corp wallet authority unavailable':null};
  }
  async function listOrders(){
    const orders=[];
    for(const escrow of native.listEscrowRecords()) {
      if(escrow.escrowType==='buy'||escrow.escrowType==='seed-fill'||escrow.pendingFill||escrow.state==='placing')continue;
      // Registered player-bots have real accounts and player-source orders,
      // but are still NPCs. Exclude NEW procurement before daemon/quote work.
      // Keep normalize()/buy()/recovery unchanged for existing bot journals.
      const sellerID=Number(escrow.ownerId);
      if(!Number.isSafeInteger(sellerID)||sellerID<=0||isBotSeller(sellerID))continue;
      let current;
      try{current=await native.fetchOrderById(escrow.orderId);}catch(error){if(String(error.message||'').includes('not found'))continue;throw error;}
      const order=normalize(current,escrow);if(order)orders.push(order);
    }
    return orders;
  }
  async function fund(buyerID,operationKey,grossISK) {
    if(!Number.isSafeInteger(money(grossISK))||money(grossISK)<=0)throw definitive('Purchase amount exceeds supported wallet precision');
    let receipt=db().prepare('SELECT * FROM nm_funding WHERE operation_key=?').get(operationKey);
    if(!receipt) {
      const wallet=native.wallet.getCharacterWallet(buyerID);
      if(!wallet)throw Error('Institutional buyer wallet unavailable');
      const amount=Math.max(0,money(grossISK)-money(wallet.balance));
      const day=new Date().toISOString().slice(0,10),config=store.getConfig();
      const issued=db().prepare('SELECT COALESCE(SUM(amount_cents),0) AS n FROM nm_funding WHERE day=?').get(day).n;
      if(!config.ironMode&&issued+amount>money(config.dailyBudgetISK))throw definitive('Limited mode: daily institutional funding cap exhausted');
      db().prepare('INSERT INTO nm_funding VALUES (?,?,?,?)').run(operationKey,day,amount,'pending');
      receipt={amount_cents:amount,state:'pending'};
    }
    if(receipt.state==='committed')return;
    if(receipt.amount_cents>0) {
      const fundingOptions={description:'NPC Market Buyers: receipted institutional procurement funding',entryTypeID:native.wallet.JOURNAL_ENTRY_TYPE.GM_CASH_TRANSFER,
          ownerID1:buyerID,ownerID2:buyerID,referenceID:buyerID,idempotencyKey:`${operationKey}:funding`};
      const result=await native.wallet.adjustCharacterBalanceAsync(buyerID,receipt.amount_cents/100,
        fundingOptions,walletMetadata(fundingOptions,buyerID,false));
      await walletAcknowledged(fundingOptions,result);
      if(!result||!result.success||result.fingerprintMismatch)throw Error('Institutional funding receipt mismatch or failure');
    }
    db().prepare("UPDATE nm_funding SET state='committed' WHERE operation_key=?").run(operationKey);
  }
  async function compensated(saga) {
    if(!saga.npcMarketExpected)return;
    prepareSaga(saga);
    if(saga.status!=='compensating'||['buyerDebited','sellerCredited','taxDebited','priceImprovementRefunded'].some(key=>saga[key]!==false)||
      !Array.isArray(saga.itemLegs)||saga.itemLegs.some(leg=>leg.destinationItem&&leg.compensated!==true))
      throw Error('NPC compensation is not complete');
    const key=saga.operationKey,row=db().prepare('SELECT state FROM nm_native_ops WHERE operation_key=?').get(key);
    if(row?.state==='settled')throw Error('Committed NPC purchase cannot be rejected as compensated');
    if(hasUnacknowledgedWallet(key))throw Error('NPC compensation has an unacknowledged wallet command');
    // Stock startup recovery can finish before the Buyers engine runs. Save
    // its fully undone World state BEFORE recording completion and before
    // stock clears the last escrow anchor. Replays then have no money/item leg
    // left to repeat, even if a stop interrupts that final anchor cleanup.
    await durability.world();
    db().prepare("UPDATE nm_native_ops SET state='rejected',saga_json=NULL,result_json=?,updated_at=? WHERE operation_key=?")
      .run(JSON.stringify({state:'rejected',operationKey:key,reason:'Native compensation completed'}),Date.now(),key);
  }
  function completed(saga,fill) {
    const operationKey=saga.operationKey;
    if(!saga.npcMarketExpected)return;
    const current=db().prepare('SELECT * FROM nm_native_ops WHERE operation_key=?').get(operationKey);
    if(!current)throw Error('Native NPC receipt anchor missing');
    const order=JSON.parse(current.order_json);
    const result={state:'settled',operationKey,quantity:saga.tradedQuantity,grossISK:saga.grossCost,
      orderID:String(saga.orderID),buyerID:saga.buyerCharacterID,sellerID:saga.sellerCharacterID,
      remainingQuantity:Number(fill.vol_remaining),taxISK:saga.salesTax,goodsDisposition:'retained in institutional station hangar'};
    const date=(BigInt(new Date(saga.createdAt).getTime())*10000n+116444736000000000n).toString();
    const entry={transactionDate:date,typeID:saga.typeID,quantity:saga.tradedQuantity,price:saga.orderPrice,
      stationID:saga.destinationStationID,buyerID:saga.buyerWalletID,sellerID:saga.sellerWalletID,journalRefID:-1};
    db().transaction(()=>{
      for(const [side,owner] of [['buyer',{id:saga.buyerCharacterID,isCorp:false}],
        ['seller',{id:saga.sellerWalletID,isCorp:saga.sellerIsCorp,accountKey:saga.sellerAccountKey}]]) {
        let historyEntry={...entry,clientID:side==='buyer'?saga.sellerWalletID:saga.buyerWalletID};
        if(owner.isCorp&&typeof native.marketWalletAccountID==='function'){
          const buyerAccountID=native.marketWalletAccountID({id:saga.buyerWalletID,isCorp:false});
          const sellerWalletAccountID=native.marketWalletAccountID(owner);
          const sellerAccountID=sellerWalletAccountID===buyerAccountID?sellerWalletAccountID+8:sellerWalletAccountID;
          historyEntry={...historyEntry,buyerID:saga.buyerCharacterID,sellerID:saga.sellerCharacterID,
            accountID:sellerAccountID,buyerAccountID,sellerAccountID,keyID:owner.accountKey};
        }
        // Existing outbox payloads may already have committed owner commands.
        // Preserve their exact bytes and fingerprints across a host/mod update.
        db().prepare('INSERT OR IGNORE INTO nm_native_outbox(operation_key,payload) VALUES (?,?)').run(
          `${operationKey}:history:${side}`,JSON.stringify({owner,entry:historyEntry}));
      }
      db().prepare("UPDATE nm_native_ops SET state='settled',saga_json=?,result_json=?,updated_at=? WHERE operation_key=?")
        .run(JSON.stringify(saga),JSON.stringify(result),Date.now(),operationKey);
    })();
  }
  function prepareSaga(saga) {
    if(!String(saga?.operationKey||'').startsWith('npc-market:'))return;
    const op=db().prepare('SELECT * FROM nm_native_ops WHERE operation_key=?').get(saga.operationKey);
    if(!op)throw Error('Native NPC receipt anchor missing');
    const order=JSON.parse(op.order_json);
    const fingerprint=crypto.createHash('sha256').update(JSON.stringify({order,quantity:op.quantity})).digest('hex');
    if(op.fingerprint!==fingerprint||String(saga.orderID)!==order.orderID||saga.tradedQuantity!==op.quantity||
        saga.sellerCharacterID!==order.sellerID||saga.sellerWalletID!==order.ownerID||
        saga.sellerIsCorp!==order.isCorp||saga.typeID!==order.typeID||
        saga.destinationStationID!==order.stationID||saga.orderPrice!==order.price||saga.availableQuantity!==order.quantity)
      throw Error('Native NPC saga differs from its immutable purchase');
    const expected={owner_id:order.ownerID,is_corp:order.isCorp,type_id:order.typeID,
      station_id:order.stationID,price:order.price,vol_remaining:order.quantity,source:'player'};
    if(saga.npcMarketExpected&&JSON.stringify(saga.npcMarketExpected)!==JSON.stringify(expected))
      throw Error('Native NPC conditional fill identity differs');
    // The typed host schema owns pendingFill's fields. Reconstruct this guard
    // from our durable immutable purchase on every execution, including native
    // recovery; never add an extension field to the host's persisted saga.
    Object.defineProperty(saga,'npcMarketExpected',{value:expected,enumerable:false,configurable:true});
  }
  // A market-history leg interrupted mid-command (e.g. "Authority client is
  // shutting down") leaves a pending wallet intent. On retry, walletMetadata
  // refuses when the owner's receipt list is full, because a missing receipt
  // could mean "committed, then evicted". For history legs the owner's market
  // history itself is durable evidence, so decide from that instead of
  // blocking every later NPC purchase forever.
  //
  // Use durable owner state, not the asynchronous wallet projection: recovery
  // can run before the authority publishes its startup snapshot.
  const HISTORY_LIMIT=2000;            // MAX_MARKET_TRANSACTION_ENTRIES in walletState/corpWalletState
  const HISTORY_SAFE_AGE_MS=29*86400000; // walletMarketTransactionRetention keeps 30 days
  function receiptUnprovable(target,key) {
    return Boolean(native.walletReceipts&&!native.walletReceipts.findOwnerReceipt(target,key)&&
      native.walletReceipts.isOwnerReceiptListSaturated(target));
  }
  function fileTimeMs(value) {
    try{return Number((BigInt(String(value))-116444736000000000n)/10000n);}catch{return NaN;}
  }
  function ownerHistory(owner) {
    if(typeof native.database?.readPersisted!=='function')return null;
    if(owner.isCorp&&(!Number.isInteger(owner.accountKey)||owner.accountKey<1000||owner.accountKey>1006))return null;
    const target=owner.isCorp?`/corporation:${owner.id}/wallet/divisions/${owner.accountKey}/marketTransactions`:
      `/character:${owner.id}/marketTransactions`;
    const result=native.database.readPersisted('walletAuthorityState',target);
    return result&&result.success&&Array.isArray(result.data)?result.data:null;
  }
  function sameHistoryEntry(stored,entry) {
    return stored&&String(stored.transactionDate)===String(entry.transactionDate)&&
      Number(stored.typeID)===Number(entry.typeID)&&Number(stored.quantity)===Number(entry.quantity)&&
      money(stored.price)===money(entry.price)&&Number(stored.stationID)===Number(entry.stationID)&&
      Number(stored.clientID)===Number(entry.clientID)&&
      Number(stored.buyerID)===Number(entry.buyerID)&&Number(stored.sellerID)===Number(entry.sellerID)&&
      ['accountID','buyerAccountID','sellerAccountID','keyID'].every(field=>entry[field]===undefined||Number(stored[field])===Number(entry[field]));
  }
  // 'committed' | 'absent' | null (cannot prove either; stay blocked).
  function historyLegOutcome(owner,entry,key) {
    const history=ownerHistory(owner);
    if(!Array.isArray(history))return null;
    const matches=history.filter(stored=>sameHistoryEntry(stored,entry)).length;
    if(matches){
      // Two fills can have identical millisecond timestamps and payloads.
      // One retained history row must not acknowledge both commands.
      const peers=db().prepare(`SELECT payload FROM nm_native_outbox WHERE operation_key<>?
        AND json_extract(payload,'$.owner.id')=? AND json_extract(payload,'$.entry.transactionDate')=?`)
        .all(key,owner.id,String(entry.transactionDate)).filter(row=>{
          const other=JSON.parse(row.payload);
          return Boolean(other.owner.isCorp)===Boolean(owner.isCorp)&&other.owner.accountKey===owner.accountKey&&sameHistoryEntry(other.entry,entry);
        });
      return matches>=peers.length+1?'committed':null;
    }
    // Absence proves nothing if the entry could have been trimmed by the size
    // cap or by the 30-day retention pass.
    const at=fileTimeMs(entry.transactionDate);
    const age=Date.now()-at;
    if(!Number.isFinite(at)||age<0||age>=HISTORY_SAFE_AGE_MS)return null;
    if(history.length>=HISTORY_LIMIT)return null;
    return 'absent';
  }
  async function drainOutbox() {
    for(const row of db().prepare("SELECT * FROM nm_native_outbox WHERE state='pending' ORDER BY operation_key").all()) {
      const {owner,entry}=JSON.parse(row.payload),intent={idempotencyKey:row.operation_key};
      const target={kind:owner.isCorp?'corporation':'character',ownerID:owner.id};
      const pendingIntent=db().prepare('SELECT * FROM nm_wallet_intents WHERE operation_key=?').get(row.operation_key);
      if(pendingIntent&&(pendingIntent.owner_id!==owner.id||Boolean(pendingIntent.is_corp)!==Boolean(owner.isCorp)))
        throw Error('NPC wallet intent owner mismatch');
      // A prior successful append may have been acknowledged just before a
      // crash left the outbox pending. Its durable acknowledgement is enough.
      if(pendingIntent?.state==='acknowledged'){
        db().prepare("UPDATE nm_native_outbox SET state='sent' WHERE operation_key=?").run(row.operation_key);
        continue;
      }
      let replayProven=false;
      if(pendingIntent&&receiptUnprovable(target,row.operation_key)) {
        const outcome=historyLegOutcome(owner,entry,row.operation_key);
        if(outcome==='committed'){
          db().transaction(()=>{
            db().prepare("UPDATE nm_wallet_intents SET state='acknowledged' WHERE operation_key=?").run(row.operation_key);
            db().prepare("UPDATE nm_native_outbox SET state='sent' WHERE operation_key=?").run(row.operation_key);
          })();
          continue;
        }
        replayProven=outcome==='absent';
      }
      const metadata=walletMetadata(intent,owner.id,owner.isCorp,{replayProven});
      const result=owner.isCorp?await native.corpWallet.appendCorporationMarketTransactionAsync(owner.id,owner.accountKey,entry,metadata):
        await native.wallet.appendCharacterMarketTransactionAsync(owner.id,entry,metadata);
      if(!result||!result.success||result.fingerprintMismatch)throw Error('Market history outbox receipt failed');
      await walletAcknowledged(intent,result,()=>{
        db().prepare("UPDATE nm_native_outbox SET state='sent' WHERE operation_key=?").run(row.operation_key);
      });
    }
  }
  async function buyUnlocked(order,quantity,operationKey) {
    if(!Number.isSafeInteger(quantity)||quantity<=0||!String(operationKey).startsWith('npc-market:'))throw definitive('Invalid NPC purchase');
    await ready();
    const fingerprint=crypto.createHash('sha256').update(JSON.stringify({order,quantity})).digest('hex');
    let op=db().prepare('SELECT * FROM nm_native_ops WHERE operation_key=?').get(operationKey);
    if(op&&op.fingerprint!==fingerprint)throw definitive('NPC operation key reused for different purchase');
    if(op&&op.state==='settled'){
      const anchor=native.getEscrowRecord(order.orderID);
      if(anchor&&anchor.pendingFill&&anchor.pendingFill.operationKey===operationKey)
        await native.executePlayerSellFillSaga(anchor,anchor.pendingFill,String(order.typeID));
      await durability.world();
      db().prepare('UPDATE nm_native_ops SET saga_json=NULL WHERE operation_key=?').run(operationKey);
      await drainOutbox();return JSON.parse(op.result_json);
    }
    if(op&&op.state==='rejected')throw definitive('NPC purchase previously rejected');
    let escrow=native.getEscrowRecord(order.orderID),saga;
    saga=escrow&&escrow.pendingFill;
    if(saga&&saga.operationKey!==operationKey)throw Error('Another pending market operation owns escrow');
    if(!saga) {
      if(op&&op.saga_json) {
        const previous=JSON.parse(op.saga_json);
        if(escrow&&!escrow.pendingFill&&Number(escrow.fillAttemptSequence)>=previous.attempt&&
            Number(escrow.remainingQuantity)===order.quantity) {
          db().prepare("UPDATE nm_native_ops SET state='rejected',updated_at=? WHERE operation_key=?").run(Date.now(),operationKey);
          throw definitive('NPC purchase previously compensated');
        }
        if(!escrow&&native.orphan?.qualified){
          const operation=db().prepare('SELECT * FROM nm_operations WHERE operation_key=?').get(operationKey);
          await orphan.run(operation,op,order,quantity,operationKey);
          throw definitive('NPC purchase compensated after a proven terminal zero fill; original receipts retained');
        }
        throw Error('Pending native settlement lost its escrow anchor; owner reconciliation required');
      }
      if(!escrow||escrow.pendingFill)throw definitive('Order no longer available');
      const current=await native.fetchOrderById(order.orderID),checked=normalize(current,escrow);
      if(!checked||checked.reason||checked.price!==order.price||checked.quantity!==order.quantity||
          checked.ownerID!==order.ownerID||checked.sellerID!==order.sellerID||checked.typeID!==order.typeID||
          checked.stationID!==order.stationID||checked.isCorp!==order.isCorp||quantity>checked.quantity)
        throw definitive(checked&&checked.reason||'Order changed, closed or no longer eligible');
      if(!op)db().prepare('INSERT INTO nm_native_ops VALUES (?,?,?,?,?,?,?,?)').run(operationKey,fingerprint,'pending',JSON.stringify(order),quantity,null,null,Date.now());
      const buyerID=identity(order.stationID),grossISK=money(order.price*quantity)/100;
      await durability.world();
      await fund(buyerID,operationKey,grossISK);
      const context=native.buildCharacterMarketContext(null,order.sellerID,order.stationID);
      saga=native.buildPlayerSellFillSaga({sellOrder:current,escrowRecord:escrow,sellerCharacterID:order.sellerID,
        sellerWalletID:order.ownerID,sellerIsCorp:order.isCorp,sellerAccountKey:order.accountKey,
        buyerCharacterID:buyerID,destinationStationID:order.stationID,typeID:order.typeID,tradedQuantity:quantity,
        availableQuantity:order.quantity,orderPrice:order.price,grossCost:grossISK,
        salesTax:native.computeSalesTaxAmount(context,grossISK),stationMarketOwnerID:native.getMarketCounterpartyOwnerID(order.stationID)});
      saga.operationKey=operationKey;
      // Custody keys were derived before the externally stable operation key.
      saga.itemLegs.forEach((leg,index)=>{leg.forwardKey=`${operationKey}:inventory:${index}`;leg.compensationKey=`${operationKey}:inventory-compensate:${index}`;});
      prepareSaga(saga);
      native.persistPlayerSellFillSaga(escrow,saga);
      db().prepare('UPDATE nm_native_ops SET saga_json=?,updated_at=? WHERE operation_key=?').run(JSON.stringify(saga),Date.now(),operationKey);
    }
    await durability.world();
    try {
      const result=await native.executePlayerSellFillSaga(escrow,saga,String(order.typeID));
      if(result.compensated){db().prepare("UPDATE nm_native_ops SET state='rejected',updated_at=? WHERE operation_key=?").run(Date.now(),operationKey);throw definitive('NPC purchase compensated');}
    }catch(error){
      const remaining=native.getEscrowRecord(order.orderID);
      if(!remaining||!remaining.pendingFill) {
        const committed=db().prepare('SELECT state FROM nm_native_ops WHERE operation_key=?').get(operationKey);
        if(!committed||committed.state!=='settled'){
          db().prepare("UPDATE nm_native_ops SET state='rejected',updated_at=? WHERE operation_key=?").run(Date.now(),operationKey);
          error.definitive=true;
        }
      }
      throw error;
    }
    await durability.world();
    db().prepare('UPDATE nm_native_ops SET saga_json=NULL WHERE operation_key=?').run(operationKey);
    await drainOutbox();
    const receipt=db().prepare('SELECT result_json FROM nm_native_ops WHERE operation_key=?').get(operationKey);
    if(!receipt||!receipt.result_json)throw Error('Committed NPC receipt missing');
    native.notifyOwnOrdersChanged(order.sellerID,[{...JSON.parse(JSON.stringify(order)),order_id:order.orderID,
      owner_id:order.ownerID,is_corp:order.isCorp,row:{type_id:order.typeID,price:order.price,station_id:order.stationID,
        vol_remaining:JSON.parse(receipt.result_json).remainingQuantity}}],
      JSON.parse(receipt.result_json).remainingQuantity?'PartialFill':'Filled',order.isCorp);
    return JSON.parse(receipt.result_json);
  }
  async function attempt(order,quantity,operationKey) {
    try{return await buyUnlocked(order,quantity,operationKey);}catch(error){
      if(error.definitive){
        const row=db().prepare('SELECT fingerprint,state FROM nm_native_ops WHERE operation_key=?').get(operationKey),anchor=native.getEscrowRecord(order.orderID);
        const fingerprint=crypto.createHash('sha256').update(JSON.stringify({order,quantity})).digest('hex');
        if(row&&row.state!=='settled'&&row.fingerprint===fingerprint&&(!anchor||!anchor.pendingFill))
          db().prepare("UPDATE nm_native_ops SET state='rejected',saga_json=NULL,updated_at=? WHERE operation_key=?").run(Date.now(),operationKey);
      }
      throw error;
    }
  }
  const buy=gate.wrap(attempt);
  const recover=gate.wrap(async()=>{
    await ready();await drainOutbox();
    for(const row of db().prepare("SELECT * FROM nm_native_ops WHERE state IN ('pending','settled') AND saga_json IS NOT NULL ORDER BY updated_at").all()) {
      const order=JSON.parse(row.order_json),anchor=native.getEscrowRecord(order.orderID);
      if(row.state==='settled'&&(!anchor||!anchor.pendingFill||anchor.pendingFill.operationKey!==row.operation_key)){
        await durability.world();
        db().prepare('UPDATE nm_native_ops SET saga_json=NULL WHERE operation_key=?').run(row.operation_key);continue;
      }
      try{await attempt(order,row.quantity,row.operation_key);}catch(error){if(!error.definitive)throw error;}
    }
    // Funding-only pending operations also need a deterministic retry.
    for(const row of db().prepare("SELECT * FROM nm_native_ops WHERE state='pending' AND saga_json IS NULL ORDER BY updated_at").all())
      try{await attempt(JSON.parse(row.order_json),row.quantity,row.operation_key);}catch(error){if(!error.definitive)throw error;}
  });
  return {attach,ready,status:()=>({...readiness}),walletMetadata,hasWalletReceipt,walletAcknowledged,hasUnacknowledgedWallet,
    completed,compensated,prepareSaga,durableWorld:durability.world,wrap:gate.wrap,listOrders,buy,recover,
    close(){closed=true;isBotSeller.close();},_testing:{identity,normalize,fund,drainOutbox}};
}
module.exports={createNativeBridge,createGate,isRegisteredPlayerBot,_createDurabilityForTests:createDurability};
