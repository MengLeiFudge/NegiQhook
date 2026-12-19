'use strict';

function systemMembership(item,self,now=Math.floor(Date.now()/1000)){
 const action=new Map([[9,'kick'],[10,'kick'],[11,'quit'],[8,'set_admin'],[12,'unset_admin'],[13,'unset_admin']]).get(Number(item?.type));
 if(!action)return null;
 let time=Number(item.actionTime)||0;
 if(!time&&/^\d+$/.test(String(item.seq)))time=Number(BigInt(item.seq)/1000000n);
 if(!Number.isSafeInteger(time)||time<=0||time>now+60)return null;
 const groupId=Number(item.group?.groupCode)||0;
 const uid=String(item.user1?.uid||'');
 if(!groupId||!uid)return null;
 return {type:action.endsWith('admin')?'group_admin':'group_member',action,time,self_id:Number(self.uin)||0,
  group_id:groupId,chat_type:2,is_group:true,user_uid:uid,user_nick:String(item.user1?.nickName||''),
  operator_uid:action==='quit'?uid:String(item.user2?.uid||''),operator_nick:String(item.user2?.nickName||''),
  notice_id:'system:'+String(item.seq)};
}

class MembershipDelivery{
 constructor({resolve,emit,invalidate,startedAt=Math.floor(Date.now()/1000)}){
  this.resolve=resolve;this.emit=emit;this.invalidate=invalidate;this.startedAt=startedAt;
  this.ids=new Set();this.recent=new Map();
 }
 async deliver(event){
  if(!event||event.time<this.startedAt)return false;
  const identity=event.notice_id;
  if(identity&&this.ids.has(identity))return false;
  if(identity){this.ids.add(identity);while(this.ids.size>2000)this.ids.delete(this.ids.values().next().value);}
  const key=[event.type,event.action,event.group_id,event.user_uid||event.user_uin].join(':');
  const previous=this.recent.get(key);
  if(previous!==undefined&&Math.abs(event.time-previous)<=3)return false;
  this.recent.delete(key);this.recent.set(key,event.time);
  while(this.recent.size>2000)this.recent.delete(this.recent.keys().next().value);
  const [user,operator]=await Promise.all([event.user_uin||this.resolve(event.user_uid),event.operator_uin||this.resolve(event.operator_uid)]);
  if(!Number(user))throw Error('membership notification has no resolved user');
  this.invalidate?.(event.group_id);
  this.emit({...event,user_uin:Number(user),operator_uin:Number(operator)||(event.action==='quit'?Number(user):0)});
  return true;
 }
}

module.exports={systemMembership,MembershipDelivery};
