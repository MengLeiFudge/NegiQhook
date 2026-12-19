'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('fs');
const vm=require('vm');
const {toOneBotEvents}=require('../qqproto/protocols/onebot11/events');
const {systemMembership,MembershipDelivery}=require('../qqproto/lib/native-membership');

test('processed native leave notices reach frameworks and never become requests',async()=>{
 const source=fs.readFileSync('scripts/proto_bridge.js','utf8');
 const start=source.indexOf('  function handleGroupNotifies(');
 const end=source.indexOf('  function handleBuddyReqChange(',start);
 const events=[];
 const handler=vm.runInNewContext(source.slice(start,end)+'\nhandleGroupNotifies',{
  REQUEST_NOTIFY_TYPES:new Set([1,5,7]),emittedRequests:new Set(),text:String,
  normalizeSysNotify:item=>item,withRequestUserIds:async items=>items,
  emit:event=>events.push(event),currentSelf:()=>({uin:10001}),trimSet(){},appendLog(){},
  handleSystemMembership:item=>{if(item.type===11){events.push({type:'group_member',action:'quit'});return true;}return false;}
 });
 handler([{type:11,status:2,seq:'1797063073000000'}],false);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(events.length,1);
 assert.equal(events[0].action,'quit');
});

test('native system notice time, deduplication and current membership are preserved',async()=>{
 const now=Math.floor(Date.now()/1000);
 const item={type:11,status:2,seq:String(BigInt(now)*1000000n),group:{groupCode:'12345'},user1:{uid:'u_member'}};
 const notice=systemMembership(item,{uin:10001},now);
 assert.equal(notice.time,now);
 const events=[];
 const delivery=new MembershipDelivery({startedAt:now-1,resolve:async()=>10002,emit:event=>events.push(event)});
 assert.equal(await delivery.deliver(notice),true);
 assert.equal(await delivery.deliver(notice),false);
 assert.equal(await delivery.deliver({...notice,notice_id:'tip:other'}),false);
 assert.equal(await delivery.deliver({...notice,time:now-100,notice_id:'old'}),false);
 assert.equal(events.length,1);
 assert.equal(events[0].operator_uin,10002);
 assert.equal(systemMembership({...item,type:7},{uin:10001},now),null);
 assert.equal(systemMembership({...item,type:9,user2:{uid:'u_admin'}},{uin:10001},now).action,'kick');
 assert.equal(systemMembership({...item,type:12},{uin:10001},now).action,'unset_admin');
});

test('OneBot membership subtypes preserve kicks, invitation and voluntary operator',()=>{
 const base={type:'group_member',group_id:12345,user_uin:10002,self_id:10001};
 const convert=event=>toOneBotEvents(event,{store:{self:{uin:10001}}})[0];
 assert.equal(convert({...base,action:'kick',operator_uin:10003}).sub_type,'kick');
 assert.equal(convert({...base,action:'kick',user_uin:10001,operator_uin:10003}).sub_type,'kick_me');
 assert.equal(convert({...base,action:'invite',operator_uin:10003}).sub_type,'invite');
 assert.equal(convert({...base,action:'quit'}).operator_id,10002);
});

test('member leave invalidates current member cache and admin changes update role',()=>{
 const {Store}=require('../qqproto/core/store');
 const store=new Store();store.setMembers('12345',[{uid:'u_member',uin:10002,role:3}]);
 store.applyEvent({type:'group_admin',action:'unset_admin',group_id:12345,user_uid:'u_member',user_uin:10002});
 assert.equal(store.members.get('12345').get('u_member').role,2);
 store.applyEvent({type:'group_member',action:'quit',group_id:12345,user_uid:'u_member',user_uin:10002});
 assert.equal(store.members.get('12345').size,0);
});
