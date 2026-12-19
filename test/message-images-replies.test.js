const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('fs'),vm=require('vm'),path=require('path'),os=require('os');
const {IncomingImages}=require('../qqproto/lib/incoming-images');
function bridgeFunction(name,next,globals={}){const s=fs.readFileSync(path.join(__dirname,'../scripts/proto_bridge.js'),'utf8');const start=s.indexOf('  function '+name+'('),end=s.indexOf('  function '+next+'(',start);return vm.runInNewContext(s.slice(start,end)+'\n'+name,{text:v=>v==null?'':String(v),...globals});}
test('native received replies use sourceMsgIdInRecords and map sender UID fields',()=>{
 const convert=bridgeFunction('convertElement','segmentText');const out=convert({elementType:7,replyElement:{replayMsgId:'0',sourceMsgIdInRecords:'7700889304421466889',senderUid:'10001',senderUidStr:'u_fixture',sourceMsgText:'question'}});
 assert.equal(out.data.id,'7700889304421466889');assert.equal(out.data.sender_uin,'10001');
});
test('outgoing native replies use measured senderUid and senderUidStr fields',()=>{
 const cache=new Map([['7700889304421466889',{message_id:'7700889304421466889',sequence:'123',client_seq:'4',sender:{uin:10001,uid:'u_fixture'},is_group:true,group_id:12345}]]);
 const build=bridgeFunction('buildSendElements','waitForSend',{messageCache:cache});const out=build({elements:[{type:'reply',data:{id:'7700889304421466889'}}]})[0].replyElement;
 assert.equal(out.senderUid,'10001');assert.equal(out.senderUidStr,'u_fixture');assert.equal(out.replayMsgSeq,'123');
});
test('incoming image uses QQ downloaded bytes and a local HTTP URL without mutating original',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'negi-incoming-')),file=path.join(dir,'fixture.png');fs.writeFileSync(file,Buffer.from('89504e470d0a1a0a','hex'));
 try{let calls=0;const helper=new IncomingImages({fetchImages:async()=>{calls++;return {images:[{md5:'fixture',path:file}]};},localUrl:f=>'http://127.0.0.1:5151/api/file?path='+encodeURIComponent(f)});
 const event={message_id:'1',elements:[{type:'image',data:{md5:'FIXTURE',file:'fixture.png',url:'/download?appid=1407'}}]};
 const out=await helper.event(event);assert.equal(out.elements[0].data.path,file);assert.match(out.elements[0].data.url,/^http:\/\/127/);assert.equal(event.elements[0].data.path,undefined);assert.equal(calls,1);
 await helper.event(out);assert.equal(calls,1);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('media RPC failure preserves text and image event instead of dropping user messages',async()=>{
 const helper=new IncomingImages({fetchImages:async()=>{throw Error('fixture');},localUrl:f=>f});const event={message_id:'1',elements:[{type:'image',data:{url:'https://example.invalid/image'}},{type:'text',data:{text:'answer'}}]};const out=await helper.event(event);assert.equal(out.elements[1].data.text,'answer');assert.equal(out.elements.length,2);
});

test('outgoing echo prefers replayMsgId over the different sourceMsgIdInRecords',()=>{
 const convert=bridgeFunction('convertElement','segmentText');const out=convert({elementType:7,replyElement:{replayMsgId:'7700889304421466889',sourceMsgIdInRecords:'7700889304421466999'}});assert.equal(out.data.id,'7700889304421466889');
});
