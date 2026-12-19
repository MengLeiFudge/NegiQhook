'use strict';
const fs=require('fs'),path=require('path');
const {sniffImage,MAX_IMAGE_BYTES}=require('./image-source');
// QQ can re-encode the original as JPEG: the wire length and MD5 then no
// longer describe the local file. Only accept that case with a complete JPEG
// structure and the exact original dimensions, never a thumbnail or prefix.
function jpegDimensions(bytes){
 if(bytes.length<4||bytes[0]!==0xff||bytes[1]!==0xd8)return null;
 let at=2,dimensions=null,scan=false;
 while(at<bytes.length){
  if(bytes[at++]!==0xff)return null;
  while(bytes[at]===0xff)at++;
  const marker=bytes[at++];
  if(marker===0xd9)return scan&&dimensions&&at===bytes.length?dimensions:null;
  if(marker===0||marker===0xd8||marker===undefined)return null;
  if(marker===1||marker>=0xd0&&marker<=0xd7)continue;
  if(at+2>bytes.length)return null;
  const size=bytes.readUInt16BE(at);if(size<2||at+size>bytes.length)return null;
  if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){
   if(size<8)return null;dimensions={width:bytes.readUInt16BE(at+5),height:bytes.readUInt16BE(at+3)};
   if(!dimensions.width||!dimensions.height)return null;
  }
  at+=size;
  if(marker===0xda){
   if(!dimensions)return null;scan=true;
   while(at<bytes.length){
    if(bytes[at]!==0xff){at++;continue;}
    let next=at+1;while(bytes[next]===0xff)next++;
    if(bytes[next]===0||bytes[next]>=0xd0&&bytes[next]<=0xd7){at=next+1;continue;}
    break;
   }
  }
 }
 return null;
}
function completeImage(file,expected,pic={}){
 try{
  if(!path.isAbsolute(String(file||'')))return false;
  const st=fs.statSync(file);if(!st.isFile()||st.size<3||st.size>MAX_IMAGE_BYTES)return false;
  const fd=fs.openSync(file,'r'),head=Buffer.alloc(16);try{fs.readSync(fd,head,0,head.length,0);}finally{fs.closeSync(fd);}
  if(!sniffImage(head))return false;
  if(expected<=0||st.size===expected)return true;
  const width=Number(pic.picWidth),height=Number(pic.picHeight);
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<=0||height<=0)return false;
  const actual=jpegDimensions(fs.readFileSync(file));return !!actual&&actual.width===width&&actual.height===height;
 }catch(_){return false;}
}
// Keep each download tied to its message AND element. QQ supplies the final path.
async function fetchNativeImages(service,event,timeoutMs=12000){
 if(!event||event.synthetic||!/^\d+$/.test(String(event.message_id||'')))throw Error('image download needs a real cached message');
 const peer={chatType:event.is_group?2:1,peerUid:event.is_group?String(event.group_id||event.peer_uid):String(event.peer_uid),guildId:''};
 const result=await service.getMsgsByMsgId(peer,[String(event.message_id)]);
 if(Number(result?.result)!==0)throw Error('image message lookup failed: '+result?.result);
 const raw=result.msgList?.find(m=>String(m.msgId)===String(event.message_id));if(!raw)throw Error('image message no longer available in QQ');
 const images=(raw.elements||[]).filter(e=>Number(e.elementType)===2&&e.picElement);
 return Promise.all(images.map(async element=>{
  const pic=element.picElement,expected=Number(pic.fileSize)||0;if(expected<0||expected>MAX_IMAGE_BYTES)throw Error('QQ image exceeds the 30 MB limit');
  let target=String(pic.sourcePath||'');
  if(!completeImage(target,expected,pic)){
   let listener,timer,poll,resolve,reject,reportedPath='',completed=false;const done=new Promise((yes,no)=>{resolve=yes;reject=no;});
   try{
    if(typeof service.addKernelMsgListener==='function')listener=service.addKernelMsgListener(new Proxy({},{get:(_,key)=>(...args)=>{
     if(key!=='onRichMediaDownloadComplete')return;const report=args.find(x=>String(x?.msgId||'')===String(raw.msgId)&&String(x?.msgElementId||'')===String(element.elementId));if(!report)return;
     const error=Number(report.fileErrCode)||Number(report.fileSrvErrCode);
     if(error){reject(Error('QQ image download failed: '+error));return;}
     if(Number(report.thumbSize)>0||report.fileDownType!==undefined&&Number(report.fileDownType)!==1)return;
     completed=true;reportedPath=String(report.filePath||'');
     if(completeImage(reportedPath,expected,pic))resolve(reportedPath);
     // Completion may arrive before the final rename/write is visible.

    }}));
    timer=setTimeout(()=>reject(Error(completed?'QQ image completion has no complete full-resolution file after '+timeoutMs+'ms':'QQ image download did not finish within '+timeoutMs+'ms')),timeoutMs);
    poll=setInterval(()=>{if(reportedPath&&completeImage(reportedPath,expected,pic))resolve(reportedPath);else if(completeImage(target,expected,pic))resolve(target);},50);
    const request=service.downloadRichMedia({fileModelId:'0',downSourceType:0,downloadSourceType:0,triggerType:1,msgId:raw.msgId,chatType:raw.chatType,peerUid:raw.peerUid,elementId:element.elementId,thumbSize:0,downloadType:1,filePath:''});
    Promise.resolve(request).then(r=>{if(r&&typeof r.result==='number'&&r.result!==0)reject(Error('QQ image download failed: '+r.result));},reject);
    target=await done;
   }finally{clearTimeout(timer);clearInterval(poll);if(listener!==undefined)try{service.removeKernelMsgListener(listener);}catch(_){}}
  }
  return {file:String(pic.fileName||''),md5:String(pic.md5HexStr||''),path:target,size:fs.statSync(target).size,thumb:false};
 }));
}
module.exports={fetchNativeImages,completeImage,jpegDimensions};
