'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const MAX_FILE_BYTES=64*1024*1024;
async function fetchNativeFile(service,events,params={},timeoutMs=30000){
 const id=String(params.file_id||''),group=String(params.group_id||''),message=String(params.message_id||'');
 const candidates=events.filter(e=>!e.synthetic&&(!group||String(e.group_id)===group)&&(!message||String(e.message_id)===message)&&e.elements?.some(el=>el.type==='file'&&[el.data?.file_uuid,el.data?.name,el.data?.element_id].some(v=>v&&String(v)===id)));
 if(!candidates.length)throw new Error('unknown message file: only observed files in the current bridge cache are readable');
 const matches=[];
 for(const event of candidates){const peer={chatType:Number(event.chat_type)|| (event.is_group?2:1),peerUid:String(event.peer_uid||event.group_id),guildId:''};const result=await service.getMsgsByMsgId(peer,[String(event.message_id)]);if(Number(result?.result)!==0)throw new Error('file message lookup failed: '+result?.result);
 const raw=result.msgList?.find(m=>String(m.msgId)===String(event.message_id));for(const element of raw?.elements||[]){const file=element.fileElement;if(Number(element.elementType)===3&&file&&[file.fileUuid,file.fileName,element.elementId].some(v=>v&&String(v)===id))matches.push({peer,raw,element,file});}}
 if(!matches.length)throw new Error('file is no longer available in QQ');
 const uuids=new Set(matches.map(m=>String(m.file.fileUuid||m.raw.msgId+':'+m.element.elementId)));if(uuids.size>1)throw new Error('ambiguous file name; use file_id and group_id instead');
 const {raw,element,file}=matches[matches.length-1];const expected=Number(file.fileSize);if(!Number.isSafeInteger(expected)||expected<0||expected>MAX_FILE_BYTES)throw new Error('file exceeds 64 MB limit or has invalid size');
 const target=String(file.filePath||'');if(!path.isAbsolute(target))throw new Error('QQ did not provide an absolute file download path');
 const ready=()=>{try{const s=fs.statSync(target);return s.isFile()&&s.size===expected&&verifyFile(target,expected,file.fileMd5,Number(file.transferStatus)===2);}catch(_){return false;}};
 if(!ready()){const invocation=service.downloadRichMedia({fileModelId:'',downSourceType:1,triggerType:1,msgId:String(raw.msgId),chatType:Number(raw.chatType),peerUid:String(raw.peerUid),elementId:String(element.elementId),thumbSize:0,downloadType:1,filePath:target});let failure;Promise.resolve(invocation).then(r=>{if(r&&Number(r.result)!==0)failure=new Error('file download failed: '+r.result);},e=>{failure=e});const start=Date.now();while(!ready()&&Date.now()-start<timeoutMs){if(failure)throw failure;await new Promise(r=>setTimeout(r,100));}if(!ready())throw new Error('QQ file download timed out');}
 return {file:target,file_id:String(file.fileUuid||id),file_name:String(file.fileName||path.basename(target)),file_size:expected};
}
function verifyFile(target,size,md5,completed=false){
 try{const st=fs.statSync(target);if(!st.isFile()||st.size!==size)return false;
 if(/^[a-f0-9]{32}$/i.test(String(md5||'')))return crypto.createHash('md5').update(fs.readFileSync(target)).digest('hex').toLowerCase()===String(md5).toLowerCase();
 return completed;
 }catch(_){return false;}
}
async function downloadNativeGroupFile(service,messages,info,group,timeoutMs=30000){
 const model=String(info.fileModelId||''),size=Number(info.fileSize);if(!model)throw new Error('group file model unavailable; list its folder first');
 if(!Number.isSafeInteger(size)||size<0||size>MAX_FILE_BYTES)throw new Error('file exceeds 64 MB limit or has invalid size');
 const ready=p=>path.isAbsolute(String(p||''))&&verifyFile(p,size,info.md5,true);
 let resolve,reject,timer,listener;const done=new Promise((yes,no)=>{resolve=yes;reject=no;});
 try{listener=messages.addKernelMsgListener(new Proxy({},{get:(_,key)=>(...args)=>{if(key!=='onRichMediaDownloadComplete')return;const report=args.find(x=>String(x?.commonFileInfo?.fileModelId||'')===model);if(!report)return;
 if(ready(report.filePath))resolve(String(report.filePath));else reject(new Error('QQ group file download is incomplete or checksum does not match'));}}));
 timer=setTimeout(()=>reject(new Error('QQ group file download timed out')),timeoutMs);
 const call=service.downloadFileForModelId({chatType:2,peerUid:String(group),guildId:''},[model],'');
 Promise.resolve(call).then(r=>{if(r&&typeof r.result==='number'&&r.result!==0)reject(new Error('QQ group file download failed: '+r.result));},reject);
 const target=await done;return {file:target,file_id:String(info.fileId||''),file_name:String(info.fileName||path.basename(target)),file_size:size};
 }finally{clearTimeout(timer);if(listener!==undefined)try{messages.removeKernelMsgListener(listener);}catch(_){}}
}
function serialExecutor(){let tail=Promise.resolve();return task=>{const next=tail.then(task);tail=next.catch(()=>{});return next;};}
module.exports={fetchNativeFile,downloadNativeGroupFile,verifyFile,serialExecutor,MAX_FILE_BYTES};
