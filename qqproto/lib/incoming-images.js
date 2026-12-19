'use strict';
const fs=require('fs');
const {MediaUrls}=require('./media-urls');
// Restore usable image URLs through the QQ client, not a separate packet stack.
// Each RPC is bounded; failures preserve the message and stay visible.
class IncomingImages {
 constructor({fetchImages,localUrl,logger}) {this.fetchImages=fetchImages;this.localUrl=localUrl;this.log=logger;this.pending=new Map();this.warnedAt=0;}
 async event(event) {
  if(!Array.isArray(event.elements)||!event.elements.some(el=>el.type==='image'))return event;
  const needs=event.elements.filter(el=>el.type==='image').some(el=>el.data?.thumb || !this.existing(el.data?.path));
  let images=[];
  if(needs)try {
   const id=String(event.message_id);
   let pending=this.pending.get(id);
   if(!pending){pending=Promise.resolve().then(()=>this.fetchImages(id)).finally(()=>this.pending.delete(id));this.pending.set(id,pending);}
   images=(await pending).images||[];
  }catch(error){if(Date.now()-this.warnedAt>30000){this.warnedAt=Date.now();this.log?.warn('QQ image download unavailable: '+error.message);}}
  return {...event,elements:event.elements.map(el=>{
   if(el.type!=='image')return el;
   const data=el.data||{};
   const match=images.find(x=>data.md5&&x.md5.toLowerCase()===String(data.md5).toLowerCase())||images.find(x=>data.file&&x.file===data.file);
   const file=!data.thumb&&this.existing(data.path)?data.path:match?.path;
   if(!this.existing(file)){const url=new MediaUrls().absolute(data.url);return url?{...el,data:{...data,url:url.href}}:el;}
   return {...el,data:{...data,path:file,thumb:false,url:this.localUrl(file)}};
  })};
 }
 existing(file){try{return !!file&&fs.statSync(file).isFile();}catch(_){return false;}}
}
module.exports={IncomingImages};
