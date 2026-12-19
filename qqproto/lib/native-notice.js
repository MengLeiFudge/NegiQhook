'use strict';
function parseNudge(raw){
 for(const element of raw?.elements||[]){const tip=element.grayTipElement?.jsonGrayTipElement;if(Number(tip?.busiId)!==1061)continue;let json;try{json=JSON.parse(tip.jsonStr);}catch(_){continue;}const users=(json.items||[]).filter(i=>i.type==='qq');if(users.length<2)continue;return {type:'nudge',time:Number(raw.msgTime)||Math.floor(Date.now()/1000),native_id:String(raw.msgId||''),chat_type:Number(raw.chatType),group_id:Number(raw.chatType)===2?Number(raw.peerUid)||0:0,operator_uid:String(users[0].uid||''),operator_uin:Number(users[0].uin)||0,target_uid:String(users[1].uid||''),target_uin:Number(users[1].uin)||0};
 }return null;
}
module.exports={parseNudge};
