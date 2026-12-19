'use strict';
async function readNativeMessage(service,params={},timeoutMs=6000){
 const id=String(params.message_id||'');if(!/^\d{13,}$/.test(id))throw Error('message_id must be an exact native decimal string');
 let timer;const lookup=async()=>{
  const match=result=>{if(result&&typeof result.result==='number'&&result.result!==0)throw Error('QQ message lookup failed: '+result.result);return result?.msgList?.find(m=>String(m.msgId)===id);};
  const type=Number(params.chat_type),uid=String(params.peer_uid||'');
  if([1,2].includes(type)&&uid){const raw=match(await service.getMsgsByMsgId({chatType:type,peerUid:uid,guildId:''},[id]));if(raw){if(Number(raw.chatType)!==type||String(raw.peerUid)!==uid)throw Error('QQ returned a message from another conversation');return raw;}}
  // A quoted record may exist only behind the native reply-source API.
  // Read its real root and sequence; never substitute the quote preview.
  if(typeof service.getSourceOfReplyMsg==='function')for(const root of (params.reply_roots||[]).slice(0,8)){
   const peer={chatType:Number(root.chat_type),peerUid:String(root.peer_uid||''),guildId:''};
   if(![1,2].includes(peer.chatType)||!peer.peerUid||uid&&(uid!==peer.peerUid||type!==peer.chatType))continue;
   if(root.sequence){
    const result=await service.getSourceOfReplyMsg(peer,String(root.message_id),String(root.sequence));
    if(Number(result?.result)===0){const raw=match(result);if(raw&&Number(raw.chatType)===peer.chatType&&String(raw.peerUid)===peer.peerUid&&String(raw.msgSeq)===String(root.sequence))return raw;}
    continue;
   }
   const roots=await service.getMsgsByMsgId(peer,[String(root.message_id)]);
   const message=roots?.msgList?.find(m=>String(m.msgId)===String(root.message_id)&&Number(m.chatType)===peer.chatType&&String(m.peerUid)===peer.peerUid);
   for(const el of message?.elements||[]){const q=el.replyElement;if(!q||![q.replayMsgId,q.sourceMsgIdInRecords,q.replyMsgId].some(x=>String(x)===id)||!q.replayMsgSeq||String(q.replayMsgSeq)==='0')continue;
    const result=await service.getSourceOfReplyMsg(peer,String(message.msgId),String(q.replayMsgSeq));
    if(Number(result?.result)!==0)continue;
    const raw=match(result);if(raw&&Number(raw.chatType)===peer.chatType&&String(raw.peerUid)===peer.peerUid&&String(raw.msgSeq)===String(q.replayMsgSeq))return raw;
   }
  }
  if(typeof service.queryMsgsWithFilterEx!=='function')return null;
  const time=String(BigInt(id)>>32n);
  for(const chatType of [1,2].includes(type)?[type]:[2,1]){
   const raw=match(await service.queryMsgsWithFilterEx(id,'0','0',{chatInfo:{chatType,peerUid:uid,guildId:''},filterMsgToTime:time,filterMsgFromTime:time,isIncludeCurrent:true,pageLimit:1}));
   if(raw){if(uid&&(String(raw.peerUid)!==uid||Number(raw.chatType)!==chatType))throw Error('QQ returned a message from another conversation');return raw;}
  }return null;
 };
 try{return await Promise.race([lookup(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('QQ exact message lookup timed out')),timeoutMs);})]);}finally{clearTimeout(timer);}
}
module.exports={readNativeMessage};
