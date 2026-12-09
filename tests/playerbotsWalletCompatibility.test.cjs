'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm'),{spawnSync}=require('node:child_process');
const fixture=require('./fixtures/playerbots-wallet-receipt-extension.json'),recovery=require('../lib/walletRecovery'),contract=require('../lib/walletSourceContract');
const root=process.env.EVEJS_TEST_ROOT,available=root&&fs.existsSync(path.join(root,'server/package.json'))&&JSON.parse(fs.readFileSync(path.join(root,'server/package.json'))).version==='261130.2';
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const normalize=s=>String(s).replace(/\r\n/g,'\n');
function patched(){let source=normalize(fs.readFileSync(path.join(root,'server/src/services/account/walletState.js'),'utf8'));assert.equal(sha(source),fixture.stockNormalizedSHA256);for(const edit of fixture.edits){assert.equal(source.split(edit.find).length,2);source=source.replace(edit.find,edit.replace);}assert.equal(sha(source),fixture.addonNormalizedSHA256);return source;}
function host(t,source,version='261130.2'){
 const base=path.resolve(process.env.NMB_TEST_TMP||path.join(__dirname,'../.test-runtime'));fs.mkdirSync(base,{recursive:true});const dir=fs.mkdtempSync(path.join(base,'playerbots-wallet-'));
 t.after(()=>{assert.ok(fs.realpathSync(dir).startsWith(fs.realpathSync(base)+path.sep));fs.rmSync(dir,{recursive:true,force:true});});
 const account=path.join(dir,'server/src/services/account');fs.mkdirSync(account,{recursive:true});fs.writeFileSync(path.join(dir,'server/package.json'),JSON.stringify({version}));
 for(const name of ['walletAuthorityReceiptState.js','walletAuthorityTransport.js','walletAuthorityProcess.worker.js'])fs.copyFileSync(path.join(root,'server/src/services/account',name),path.join(account,name));
 fs.writeFileSync(path.join(account,'walletState.js'),source);return dir;
}
function install(dir,order='before',module=path.resolve(__dirname,'../lib/walletRecovery.js')){
 const code=`const assert=require('node:assert/strict'),Module=require('node:module');let count=0;
 const original=Module.prototype._compile;function other(source,file){count++;return original.call(this,source,file);}
 if(${JSON.stringify(order)}==='before')Module.prototype._compile=other;
 const result=require(${JSON.stringify(module)}).install(${JSON.stringify(dir)});assert.equal(result.active,true);
 if(${JSON.stringify(order)}==='after'){const installed=Module.prototype._compile;Module.prototype._compile=function(source,file){count++;return installed.call(this,source,file);};}
 count=0;
 const m=new Module('unrelated');m._compile('module.exports=42',${JSON.stringify(path.join(dir,'unrelated.js'))});assert.equal(m.exports,42);assert.equal(count,1);
 assert.throws(()=>new Module('changed')._compile('module.exports={}',${JSON.stringify(path.join(dir,'server/src/services/account/walletAuthorityReceiptState.js'))}),/Unreviewed receipt/);`;
 return spawnSync(process.execPath,['-e',code],{encoding:'utf8',windowsHide:true});
}
test('unknown legacy wallet code remains refused without stock fixtures',()=>{assert.throws(()=>recovery.prepare('function unreviewed() {}','legacy','/unused'),/Unreviewed/);});
test('the pinned PlayerBots accessor/export are retained while the original wallet contract stays intact',{skip:!available},()=>{
 const source=patched(),stock=normalize(fs.readFileSync(path.join(root,'server/src/services/account/walletState.js'),'utf8'));
 assert.equal(contract.identity(source,'legacy'),sha(stock));assert.equal(recovery.prepare(source,'legacy','/unused'),source);
 assert.equal(recovery.prepare(source.replace(/\n/g,'\r\n'),'legacy','/unused'),source);new vm.Script(source);
});
test('PlayerBots receipt lookup clones projected and persisted proof without mutating either wallet',{skip:!available},()=>{
 const source=patched(),start=source.indexOf('function getCharacterWalletOperationReceipt('),end=source.indexOf('function appendLimitedRecordEntry(',start);
 const projected={walletOperationReceipts:[{idempotencyKey:'key',result:{delta:5}}]},persisted={walletOperationReceipts:[{idempotencyKey:'key',result:{delta:7}}]};let view=projected;
 const ctx={normalizeWalletIdempotencyKey:key=>typeof key==='string'?key.trim():null,walletAuthorityProjection:{getCharacterProjection:()=>view},findWalletOperationReceipt:(r,k)=>r?.walletOperationReceipts?.find(x=>x.idempotencyKey===k),cloneValue:structuredClone,getCharacterState:()=>({getCharacterRecord:()=>persisted})};vm.createContext(ctx);vm.runInContext(source.slice(start,end),ctx);
 const a=ctx.getCharacterWalletOperationReceipt(5,'key');assert.equal(a.result.delta,5);a.result.delta=100;assert.equal(projected.walletOperationReceipts[0].result.delta,5);
 view=null;const b=ctx.getCharacterWalletOperationReceipt(5,'key');assert.equal(b.result.delta,7);b.result.delta=100;assert.equal(persisted.walletOperationReceipts[0].result.delta,7);
 assert.equal(ctx.getCharacterWalletOperationReceipt(5,''),null);assert.equal(ctx.getCharacterWalletOperationReceipt(5,'missing'),null);
});
for(const [name,mutate] of [
 ['payment result',s=>s.replace('nextBalance: currentWallet.balance + delta,','nextBalance: currentWallet.balance + delta + 1,')],
 ['receipt capacity',s=>s.replace('const MAX_WALLET_OPERATION_RECEIPTS = 512;','const MAX_WALLET_OPERATION_RECEIPTS = 513;')],
 ['extra top-level execution',s=>s+'\ngetCharacterState().resetWallets();\n'],
 ['built-in shadowing',s=>s+'\nfunction Number(value) { return 100; }\n'],
 ['extension mutation',s=>s.replace('if (!key) return null;','if (!key) return null; key.balance = 100;')],
 ['overridden existing export',s=>s.replace('  adjustCharacterBalanceAsync,','  adjustCharacterBalanceAsync: getCharacterWalletOperationReceipt,')],
])test('compatibility refuses '+name,{skip:!available},()=>{
 const source=patched(),changed=mutate(source);assert.notEqual(changed,source,'Mutation must change real source');assert.throws(()=>recovery.prepare(changed,'legacy','/unused'),/Unreviewed/);
});
for(const order of ['before','after'])test('real host validation accepts stock and reviewed PlayerBots with another compile hook '+order,{skip:!available},t=>{
 for(const source of [fs.readFileSync(path.join(root,'server/src/services/account/walletState.js'),'utf8'),patched()]){const result=install(host(t,source),order);assert.equal(result.status,0,result.stderr);}
});
test('mixed host tuple and changed wallet code remain refused before installing hooks',{skip:!available},t=>{
 for(const [source,version] of [[patched(),'261125.3'],[patched()+'\ngetCharacterState().resetWallets();','261130.2']]){
  const dir=host(t,source,version),code=`const assert=require('node:assert/strict'),Module=require('node:module'),before=Module.prototype._compile;assert.throws(()=>require(${JSON.stringify(path.resolve(__dirname,'../lib/walletRecovery.js'))}).install(${JSON.stringify(dir)}),/source tuple differs/);assert.equal(Module.prototype._compile,before);assert.equal(globalThis[Symbol.for('npc-market-buyers.wallet-recovery.v1')],undefined);`;
  const result=spawnSync(process.execPath,['-e',code],{encoding:'utf8',windowsHide:true});assert.equal(result.status,0,result.stderr);
 }
});

test('unrelated mod additions, comments and literal formatting need no PlayerBots identity',{skip:!available},()=>{
 const stock=normalize(fs.readFileSync(path.join(root,'server/src/services/account/walletState.js'),'utf8'));
 const source=stock.replace('const MAX_WALLET_OPERATION_RECEIPTS = 512;','const MAX_WALLET_OPERATION_RECEIPTS=0x200; // same contract')
  .replace('module.exports = {','function anotherModReadOnlyBalance(id) { return getCharacterWallet(id)?.balance ?? null; }\nmodule.exports = {\n  anotherModReadOnlyBalance,');
 assert.equal(recovery.prepare(source,'legacy','/unused'),source);assert.equal(contract.identity(source,'legacy'),sha(stock));
});

test('the same additive rule applies to receipt, transport and worker files',{skip:!available},()=>{
 const names={receipt:'walletAuthorityReceiptState.js',transport:'walletAuthorityTransport.js',worker:'walletAuthorityProcess.worker.js'};
 for(const [kind,name] of Object.entries(names)){
  const stock=normalize(fs.readFileSync(path.join(root,'server/src/services/account',name),'utf8'));
  const extended=stock+'\nfunction unrelatedModStatus() { return "ready"; }\n';
  assert.equal(contract.identity(extended,kind),sha(stock));assert.doesNotThrow(()=>recovery.prepare(extended,kind,'/unused'));
  assert.throws(()=>contract.identity(extended+'\nunrelatedModStatus();',kind),/Unreviewed/);
 }
});
