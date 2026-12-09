'use strict';
// Additive compatibility, not a JavaScript security sandbox. The existing
// wallet program must retain its complete syntax tree and command wiring.
// Extra functions are inert declarations; existing code cannot reference their
// new names. They may be exported without replacing any existing export.
const crypto=require('node:crypto'),acorn=require('./vendor/acorn/acorn');
const sha=text=>crypto.createHash('sha256').update(text).digest('hex');
const normalize=source=>String(source).replace(/\r\n/g,'\n');
function tree(value){
  if(Array.isArray(value))return value.map(tree);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).filter(k=>!['start','end','loc','range'].includes(k)&&!(k==='raw'&&value.type==='Literal')).sort().map(k=>[k,tree(value[k])]));
  return typeof value==='bigint'?{bigint:String(value)}:value;
}
const fingerprint=node=>sha(JSON.stringify(tree(node)));
function walk(node,visit){if(!node||typeof node!=='object')return;visit(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(x=>walk(x,visit));else if(value&&typeof value==='object')walk(value,visit);}
function exportsNode(node){return node.type==='ExpressionStatement'&&node.expression?.type==='AssignmentExpression'&&node.expression.operator==='='&&node.expression.left?.type==='MemberExpression'&&!node.expression.left.computed&&node.expression.left.object?.name==='module'&&node.expression.left.property?.name==='exports'&&node.expression.right?.type==='ObjectExpression';}
function exportName(property){return !property.computed&&property.type==='Property'&&property.kind==='init'&&!property.method?(property.key.type==='Identifier'?property.key.name:typeof property.key.value==='string'?property.key.value:null):null;}
function label(node,index){return node.type==='FunctionDeclaration'?'function '+node.id.name:exportsNode(node)?'module.exports':node.type==='VariableDeclaration'?'binding '+node.declarations.map(d=>d.id.name||d.id.type).join(','):'statement '+index;}
function parse(source){if(Buffer.byteLength(source,'utf8')>1024*1024)throw Error('Wallet source exceeds contract size limit');return acorn.parse(source,{ecmaVersion:2022,sourceType:'script'});}
function describe(source){
  const ast=parse(normalize(source)),identifiers=new Set();walk(ast,node=>{if(node.type==='Identifier')identifiers.add(node.name);});
  return {nodes:ast.body.map((node,i)=>({label:label(node,i),sha256:fingerprint(node)})),identifiers:[...identifiers].sort(),exports:ast.body.filter(exportsNode).flatMap(n=>n.expression.right.properties.map(exportName))};
}
function fail(kind,detail){throw Error('Unreviewed '+kind+' wallet recovery source contract: '+detail);}
function compatible(source,profile,kind){
  let ast;try{ast=parse(source);}catch{fail(kind,'invalid or unsupported syntax');}
  const protectedNames=new Set(profile.identifiers),added=new Set();
  // Collect new names before checking exports, independently of declaration
  // order. Hoisted declarations must not shadow even a built-in or property
  // identifier used anywhere in the reviewed program.
  for(const node of ast.body)if(node.type==='FunctionDeclaration'&&!protectedNames.has(node.id?.name)){
    const name=node.id?.name;if(!name||added.has(name))fail(kind,'duplicate extension binding');added.add(name);
    walk(node,part=>{
      if(['AssignmentExpression','UpdateExpression','WithStatement','ImportExpression','NewExpression','ThisExpression'].includes(part.type)||(part.type==='UnaryExpression'&&part.operator==='delete'))fail(kind,'extension contains an unreviewed mutation');
      if(part.type==='Identifier'&&['eval','Function','globalThis','global','process','module','exports','require','Reflect','Proxy'].includes(part.name))fail(kind,'extension uses a dynamic or global binding');
    });
  }
  const expectedExports=new Set(profile.exports),extraExports=new Set();let index=0;
  for(const original of ast.body){
    if(original.type==='FunctionDeclaration'&&added.has(original.id.name))continue;
    let node=original;
    if(exportsNode(node)){
      const properties=[];
      for(const property of node.expression.right.properties){
        const name=exportName(property);
        if(expectedExports.has(name)){properties.push(property);continue;}
        if(!name||['__proto__','prototype','constructor'].includes(name)||extraExports.has(name)||!added.has(property.value?.name)||property.value.type!=='Identifier')fail(kind,'extension changes export wiring');
        extraExports.add(name);
      }
      node={...node,expression:{...node.expression,right:{...node.expression.right,properties}}};
    }
    const expected=profile.nodes[index];
    if(!expected||fingerprint(node)!==expected.sha256)fail(kind,expected?.label||'extra top-level execution');
    index++;
  }
  if(index!==profile.nodes.length)fail(kind,'missing original wallet code');
  return true;
}
function identity(source,kind,expected){
  source=normalize(source);const identities=require('./walletRecoveryIdentities.json'),digest=sha(source);
  const choices=expected?[expected]:identities[kind]||[];
  if(choices.includes(digest))return digest;
  const profiles=require('./walletSourceContracts.json')[kind]||{};
  for(const key of choices){const profile=profiles[key];if(!profile)continue;try{compatible(source,profile,kind);return key;}catch(error){if(expected)throw error;}}
  fail(kind,'no matching reviewed host contract');
}
module.exports={identity,describe,compatible};
