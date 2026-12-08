"use strict";
// Presentation only: recovery and retry decisions stay with the engine.
function enginePhase(config,status){
  if(status.pending>0){
    if(status.busy)return status.lastError?'recovering':'settling';
    return status.lastError||status.ready===false?'recovery_blocked':'recovery_pending';
  }
  if(status.ready===false)return 'unavailable';
  if(status.lastError)return status.busy?'retrying':'buying_error';
  if(!config.enabled)return 'paused';
  return status.running?'active':'stopped';
}
module.exports={enginePhase};
