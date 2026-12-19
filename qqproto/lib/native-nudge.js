'use strict';
async function sendNativeNudge(service,peer,params,self){
 const target=String(params.user_id||'');if(!/^[1-9]\d*$/.test(target))throw new Error('nudge needs a positive user_id');
 const destination=String(params.target_id||target);if(!/^[1-9]\d*$/.test(destination))throw new Error('nudge needs a positive target_id');
 // This native method accepts QQ numbers, not NT uids, for its last two arguments.
 const friend=Number(peer.chatType)===2?'0':target;
 const result=await service.sendNudge(peer,destination,friend);
 if(!result||Number(result.result)!==0)throw new Error('sendNudge: '+(result?.errMsg||'failed')+' (result='+result?.result+')');
 return {user_id:Number(target),target_id:Number(destination),group_id:Number(params.group_id)||0};
}
module.exports={sendNativeNudge};
