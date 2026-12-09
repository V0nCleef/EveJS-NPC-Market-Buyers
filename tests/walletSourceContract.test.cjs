'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {describe,compatible}=require('../lib/walletSourceContract');
const source='"use strict"; const cap=512; function debit(x) { return Number(x)-1; } module.exports={debit};';
const profile=describe(source);
test('additive helpers do not change the original program or exports',()=>{
 const addition='function newReadOnlyHelper(x) { const result=debit(x); return result; }\n';
 assert.equal(compatible(source.replace('module.exports={debit};',addition+'module.exports={debit,newReadOnlyHelper};'),profile,'legacy'),true);
 assert.equal(compatible(source+'\n'+addition,profile,'legacy'),true);
});
for(const [name,changed] of [
 ['changed debit',source.replace('Number(x)-1','Number(x)+1')],
 ['removed original export',source.replace('{debit};','{};')],
 ['new export getter',source.replace('{debit};','{debit,get helper(){return debit;}};')],
 ['shadowed global',source+'function Number(x){return 100;}'],
 ['new immediate write',source+'cap=1000;'],
 ['moved strict directive','function extra(){} '+source],
 ['dynamic extension',source+'function extra(){return eval("cap=100");}'],
 ['mutating extension',source+'function extra(){debit=()=>100;}'],
 ['aliased existing export',source.replace('{debit};','{debit,extra:debit};')],
])test('contract rejects '+name,()=>assert.throws(()=>compatible(changed,profile,'legacy'),/Unreviewed/));
test('formatting may change but tagged template raw data must not',()=>{
 assert.equal(compatible(source.replace('512','0x200').replace('"use strict"',"'use strict'"),profile,'legacy'),true);
 const tagged='"use strict"; function original(){return String.raw`\\n`;} module.exports={original};';
 assert.throws(()=>compatible(tagged.replace('\\n','\n'),describe(tagged),'legacy'),/Unreviewed/);
});
