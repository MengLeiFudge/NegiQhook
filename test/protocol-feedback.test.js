'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createActions} = require('../qqproto/protocols/onebot11/actions');
const {MessageUnique} = require('../qqproto/core/message-unique');
const {Core} = require('../qqproto/core');
const {Store} = require('../qqproto/core/store');
const {toBridgeSegments} = require('../qqproto/protocols/onebot11/segments');
function harness() {
 const unique = new MessageUnique(); const store = new Store(); const sent=[];
 const core={store, async friends(){return [];}, async resolveChannel(id) {return {scene:'group',group_id:String(id),peer_uid:String(id)};},
 async send(target,segments,channel) {sent.push({target,segments,channel}); return {message_id:'7700889304421466999',time:1,channel:channel||{scene:'group',group_id:String(target)}};}};
 return {...createActions({core,store,unique,logger:{}}),unique,sent};
}
test('verification feedback maps a OneBot reply to the native 64-bit ID',async()=>{
 const h=harness();const id=h.unique.createUniqueMsgId('2:12345','7700889304421466889');
 await h.actions.send_group_msg({group_id:12345,message:[{type:'reply',data:{id}},{type:'text',data:{text:'correct'}}]});
 assert.equal(h.sent[0].segments[0].data.id,'7700889304421466889');
});
test('reply IDs from another conversation or missing IDs fail before any send',async()=>{
 const h=harness();const id=h.unique.createUniqueMsgId('2:99999','7700889304421466889');
 await assert.rejects(h.actions.send_group_msg({group_id:12345,message:`[CQ:reply,id=${id}]answer`}),/conversation/);
 await assert.rejects(h.actions.send_group_msg({group_id:12345,message:'[CQ:reply,id=99999]answer'}),/unknown message/);
 assert.equal(h.sent.length,0);
});
test('private send carries an explicit scene even when numeric IDs overlap groups',async()=>{
 const h=harness(); await h.actions.send_private_msg({user_id:12345,message:'private'});
 assert.equal(h.sent[0].channel.scene,'private');
 assert.equal(h.sent[0].channel.user_id,'12345');
});
test('classic faces supported by the native bridge pass the OneBot validator',()=>{
 assert.equal(toBridgeSegments([{type:'face',data:{id:14}}])[0].type,'face');
});
test('echoed image uses download URL instead of MD5 file identifier',async()=>{
 const resolved=[];const core=new Core({rpc:{},logger:{},imageSource:{resolve:async raw=>{resolved.push(raw);return 'cached.png';}}});
 const out=await core.prepareSegments([{type:'image',data:{file:'A'.repeat(32)+'.jpg',url:'https://example.invalid/image.jpg',path:'Z:/missing.jpg'}}],{scene:'private'});
 assert.equal(resolved[0],'https://example.invalid/image.jpg');assert.equal(out[0].data.file,'cached.png');
});
