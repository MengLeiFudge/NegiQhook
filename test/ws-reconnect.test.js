'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('events');
const {WsConnection}=require('../qqproto/lib/ws');
test('heartbeat termination emits close exactly once so reverse adapter reconnects',()=>{const socket=new EventEmitter();socket.destroy=()=>socket.emit('close');const ws=new WsConnection(socket,{},'/');let closes=0;ws.on('close',()=>closes++);ws.terminate();socket.emit('close');assert.equal(closes,1);assert.equal(ws.readyState,3);});

test('reverse client reconnects and processes actions after a forced transport close',async()=>{
 const http=require('http'),{WsServer}=require('../qqproto/lib/ws'),{WsClientAdapter}=require('../qqproto/protocols/onebot11/network/ws-client');const server=http.createServer(),wsServer=new WsServer(server,{requireMasked:true}),connections=[];let replies=0;
 wsServer.on('connection',c=>{connections.push(c);c.on('error',()=>{});c.on('message',text=>{const x=JSON.parse(text);if(x.echo==='reconnected'&&x.status==='ok')replies++;});if(connections.length===2)c.send(JSON.stringify({action:'get_status',echo:'reconnected'}));});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const log={info(){},warn(){},debug(){}};const adapter=new WsClientAdapter('test',{url:`ws://127.0.0.1:${server.address().port}/`,reconnectInterval:1000},{selfId:'10001',online:true,handleAction:async(a,p,echo)=>({status:'ok',retcode:0,data:{online:true},echo})},log);
 const until=async check=>{const end=Date.now()+4000;while(!check()){if(Date.now()>end)throw Error('reconnect did not complete');await new Promise(r=>setTimeout(r,10));}};
 try{await adapter.open();await until(()=>adapter.session&&connections.length===1);adapter.connection.terminate();assert.equal(adapter.listening,false);assert.equal(adapter.session,null);await until(()=>replies===1);assert.equal(connections.length,2);assert.equal(adapter.listening,true);}finally{await adapter.close();for(const c of connections)c.terminate();wsServer.close();await new Promise(r=>server.close(r));}
});
