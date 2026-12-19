'use strict';
const fs=require('fs');const http=require('http');const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const html=fs.readFileSync(process.argv[2]||'qqproto/config.html','utf8');
 const config={revision:1,config:{satori:{enable:false,host:'127.0.0.1',port:5141,token:''},onebot:{enable:true,networks:[]}},status:{onebot:[]}};
 // Intercept every request: no live config changes or connections from this test.
 const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})});
 try {
  const page=await browser.newPage();
  await page.route('**/*',r=>{const u=new URL(r.request().url());r.fulfill({contentType:u.pathname==='/config'?'text/html':'application/json',body:u.pathname==='/config'?html:JSON.stringify(u.pathname==='/api/network-config'?config:{bridgeConnected:true,self:{uin:10001,nick:'fixture'}})});});
  for(const viewport of [{width:1100,height:800},{width:390,height:700},{width:320,height:480}]) {
   await page.setViewportSize(viewport);await page.goto('http://127.0.0.1:59999/config');
   await page.locator('#addBtn').click();await page.locator('#addMenu').waitFor({state:'visible'});
   const visibility=await page.locator('#addMenu').evaluate(menu=>{const r=menu.getBoundingClientRect();const last=menu.querySelector('button:last-child');last.scrollIntoView({block:'nearest'});const b=last.getBoundingClientRect();const hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return {body:menu.parentElement===document.body,left:r.left,right:r.right,top:r.top,bottom:r.bottom,lastHit:last===hit||last.contains(hit)};});
   assert.ok(visibility.lastHit,'last menu item is clipped: '+JSON.stringify(visibility));
   assert.ok(visibility.body,'menu must escape clipping ancestors');
   assert.ok(visibility.left>=0&&visibility.right<=viewport.width+1);
   await page.locator('[data-add="wsClient"]').click();
   assert.ok(await page.locator('#mask').isVisible());await page.keyboard.press('Escape');
   assert.equal(await page.locator('#mask').count(),0);
   console.log('PASS viewport',viewport.width,viewport.height);
  }
  await page.locator('#addBtn').click();
  await page.locator('#addMenu').waitFor({state:'visible'});
  fs.mkdirSync('build',{recursive:true});
  await page.screenshot({path:'build/config-menu.png',fullPage:true});
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
