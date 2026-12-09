'use strict';
const fs=require('node:fs'),path=require('node:path');
function isRegisteredPlayerBot(database,characterID){
  if(typeof database?.read!=='function')throw Error('Player-bot identity store is unavailable');
  const found=database.read('playerBots','/'+characterID);
  if(found?.success===true){
    if(found.data?.characterID!==characterID)throw Error('Player-bot registry identity mismatch');
    return true;
  }
  if(found?.success===false&&['ENTRY_NOT_FOUND','TABLE_NOT_FOUND'].includes(found.errorMsg))return false;
  throw Error('Player-bot identity lookup failed');
}
function createPlayerBotSellerCheck(native,{Database}={}){
  let db,statement;
  function check(characterID){
    const database=native.database;
    // A loaded owning mod's live table includes its not-yet-saved identities.
    // Old copied saves can retain an unregistered generic JSON table even
    // without that mod loaded. Read that exact selected store, never a default
    // database, and never register/create/rewrite the foreign table.
    if(typeof database?.tableExists!=='function'||database.tableExists('playerBots'))return isRegisteredPlayerBot(database,characterID);
    const file=database._sqliteDbPath;if(!file)return false;
    if(!path.isAbsolute(file)||!fs.statSync(file).isFile())throw Error('Selected bot identity store is not a physical SQLite file');
    if(!db){const Driver=Database||require(path.join(native.root,'server/node_modules/better-sqlite3'));db=new Driver(file,{readonly:true,fileMustExist:true});db.pragma('query_only=ON');db.pragma('busy_timeout=1000');}
    if(!statement){
      const table=db.prepare("SELECT type FROM sqlite_master WHERE name='playerBots'").get();if(!table)return false;
      const columns=db.prepare('PRAGMA table_info(playerBots)').all();
      if(table.type!=='table'||columns.length!==2||!columns.some(c=>c.name==='key'&&c.type.toUpperCase()==='TEXT'&&c.pk===1)||
        !columns.some(c=>c.name==='json'&&c.type.toUpperCase()==='TEXT'&&c.notnull===1))throw Error('Unreviewed bot identity table schema');
      statement=db.prepare('SELECT json FROM playerBots WHERE key=?');
    }
    const row=statement.get(String(characterID));if(!row)return false;
    let value;try{value=JSON.parse(row.json);}catch{throw Error('Malformed bot identity record');}
    if(value?.characterID!==characterID)throw Error('Player-bot registry identity mismatch');return true;
  }
  check.close=()=>{db?.close();db=null;statement=null;};return check;
}
module.exports={isRegisteredPlayerBot,createPlayerBotSellerCheck};
