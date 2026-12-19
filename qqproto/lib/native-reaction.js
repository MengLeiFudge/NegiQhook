
'use strict';
// Reactions address the final server sequence, not the optimistic send echo.
async function setNativeReaction(service, event, params = {}) {
  if (Number(event.chat_type) !== 2) {
    const error = new Error('QQ message reactions are supported for group messages only on this build');
    error.code = 'unsupported_context';
    throw error;
  }
  const peer = {chatType:2,peerUid:String(event.peer_uid || event.group_id),guildId:''};
  const result = await service.getMsgsByMsgId(peer,[String(event.message_id)]);
  if (Number(result?.result) !== 0) throw new Error('reaction message lookup failed: '+result?.result);
  const raw = result.msgList?.find(item=>String(item.msgId)===String(event.message_id));
  const sequence = String(raw?.msgSeq || '');
  if (!/^[1-9]\d*$/.test(sequence)) throw new Error('reaction message has no final kernel sequence');
  const emojiId = String(params.emoji_id || params.key || '');
  if (!/^[1-9]\d*$/.test(emojiId)) throw new Error('emoji_id must be a positive QQ emoji identifier');
  const emojiType = String(params.emoji_type || (emojiId.length>3?'2':'1'));
  if (!['1','2'].includes(emojiType)) throw new Error('emoji_type must be 1 or 2');
  const set = params.set !== false && params.set !== 'false' && params.set !== 0 && params.set !== '0';
  const response = await service.setMsgEmojiLikes(peer,sequence,emojiId,emojiType,set);
  if (response && Number(response.result)!==0) throw new Error('setMsgEmojiLikes: '+(response.errMsg||'failed')+' (result='+response.result+')');
  return {message_id:String(event.message_id),sequence,emoji_id:emojiId,emoji_type:emojiType,set};
}
module.exports={setNativeReaction};

async function getNativeReactionLikes(service,event,params={}) {
  if(Number(event.chat_type)!==2)throw new Error('QQ message reactions are supported for group messages only on this build');
  const peer={chatType:2,peerUid:String(event.peer_uid||event.group_id),guildId:''};
  const found=await service.getMsgsByMsgId(peer,[String(event.message_id)]);
  if(Number(found?.result)!==0)throw new Error('reaction message lookup failed: '+found?.result);
  const raw=found.msgList?.find(m=>String(m.msgId)===String(event.message_id));
  if(!/^[1-9]\d*$/.test(String(raw?.msgSeq||'')))throw new Error('reaction message has no final kernel sequence');
  const emoji=String(params.emoji_id||'');if(!/^[1-9]\d*$/.test(emoji))throw new Error('emoji_id must be positive');
  const type=String(params.emoji_type||(emoji.length>3?'2':'1'));if(!['1','2'].includes(type))throw new Error('emoji_type must be 1 or 2');
  const result=await service.getMsgEmojiLikesList(peer,String(raw.msgSeq),emoji,type,String(params.cookie||''),false,Math.max(1,Math.min(Number(params.count)||20,100)));
  if(Number(result?.result)!==0)throw new Error('getMsgEmojiLikesList failed: '+result?.result);
  return {users:(result.emojiLikesList||[]).map(u=>({user_id:Number(u.tinyId)||0,nickname:String(u.nickName||''),avatar:String(u.headUrl||'')})),next_cookie:String(result.cookie||''),is_last_page:!!result.isLastPage};
}
module.exports.getNativeReactionLikes=getNativeReactionLikes;
