"use strict";
// Only authored, fixed-size portraits. No user-controlled filesystem paths.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const manifest=Object.assign({}, require('../client/lyra/manifest.json'),{"Amarr-reactions": [56764, "6a7db053345897c4fb8474401000051970df2184cfd47a65e334e751a35b544b"], "Caldari-reactions": [56455, "e881ea04a133fca30db8b9e5ba9685e6f8190eee91800487b4fcb09b7771a1e8"], "Gallente-reactions": [55088, "f249f0810c97589054f922e4ddaa364379730e8c390b451d24a199871b95833b"], "Minmatar-reactions": [55507, "5c3c64904723264e679607ae78c96e6533a1d74369a65d13e3f9ca639b0e0a0a"], "Neutral-reactions": [56457, "30176838ed662c5aca89407c3f1d7b9a99c3f663cfd5928e86d868539df3500a"]});
const chunkSize=16384;
const portraits=new Map();
function part({key,digest,offset}){
  const invalid=()=>{throw Error('Invalid Lyra portrait request');};
  if(typeof key!=='string'||!/^(Amarr|Caldari|Gallente|Minmatar|Neutral)-(awake|snooze|alert|reactions)$/.test(key)||
     !Object.hasOwn(manifest,key)||!Number.isSafeInteger(offset)||offset<0||offset%chunkSize!==0)invalid();
  const [size,expected]=manifest[key];
  if(!Number.isSafeInteger(size)||size<64||size>65536||offset>=size||digest!==expected)invalid();
  if(!portraits.has(key)){
    const filename=path.join(__dirname,'..','client','lyra',key+'.png');
    const record=fs.lstatSync(filename);
    if(!record.isFile()||record.size!==size)invalid();
    const bytes=fs.readFileSync(filename);
    if(crypto.createHash('sha256').update(bytes).digest('hex')!==expected||
       bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||bytes.readUInt32BE(16)!==192||bytes.readUInt32BE(20)!==192)invalid();
    portraits.set(key,bytes);
  }
  return {key,digest,offset,size,chunk:portraits.get(key).subarray(offset,offset+chunkSize).toString('base64')};
}
module.exports={part};
