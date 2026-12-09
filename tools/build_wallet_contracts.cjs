'use strict';
// Reproducible fingerprints only: never copies stock source into the package.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {describe}=require('../lib/walletSourceContract'),ids=require('../lib/walletRecoveryIdentities.json');
const [stocks,output]=process.argv.slice(2);if(!stocks||!output)throw Error('Usage: node tools/build_wallet_contracts.cjs STOCKS_DIR OUTPUT_JSON');
const names={receipt:'walletAuthorityReceiptState.js',transport:'walletAuthorityTransport.js',worker:'walletAuthorityProcess.worker.js',legacy:'walletState.js'},result={};
for(const [version,host] of Object.entries(ids.hosts))for(const [kind,name] of Object.entries(names)){
 const source=fs.readFileSync(path.join(stocks,'stock-'+version.replace('.',''),'server/src/services/account',name),'utf8').replace(/\r\n/g,'\n');
 const hash=crypto.createHash('sha256').update(source).digest('hex');if(hash!==host[kind])throw Error('Unreviewed stock input: '+version+' '+kind);
 (result[kind]??={})[hash]=describe(source);
}
fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n');
