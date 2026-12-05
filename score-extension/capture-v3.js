(() => {
'use strict';
if(!/\/web\/frame\/c-resume\//.test(location.pathname))return;
const p=window.CanvasRenderingContext2D?.prototype;if(!p)return;
const fill=p.fillText,clear=p.clearRect,draw=p.drawImage;
let entries=new Map(),buffers=new WeakMap();
function allowed(ctx){return !!ctx.canvas;}
function store(ctx){if(ctx.canvas?.id==='resume')return entries;let m=buffers.get(ctx.canvas);if(!m){m=new Map();buffers.set(ctx.canvas,m);}return m;}
function point(ctx,x,y){
 let t;try{t=ctx.getTransform();}catch(_){}
 let px=t?t.a*x+t.c*y+t.e:x,py=t?t.b*x+t.d*y+t.f:y;
 const c=ctx.canvas,rect=c.getBoundingClientRect?.();
 const scale=rect?.width&&c.width?rect.width/c.width:1;
 let offset=rect?.top||0;
 try{if(ctx.canvas?.id==='resume'){const f=window.frameElement,s=f?.closest('.resume-detail-wrap');if(s)offset+=f.getBoundingClientRect().top-s.getBoundingClientRect().top+s.scrollTop;}}catch(_){}
 return {x:px*scale,y:py*scale+offset,scale};
}
p.clearRect=function(x,y,w,h){
 const result=Reflect.apply(clear,this,[x,y,w,h]);
 try{if(allowed(this)&&w>0&&h>0){const a=point(this,x,y),b=point(this,x+w,y+h);const m=store(this);for(const [k,v]of m)if(v.y>=a.y-2&&v.y<=b.y+2&&v.x>=a.x-2&&v.x<=b.x+2)m.delete(k);}}catch(_){}
 return result;
};
p.fillText=function(text,x,y,...rest){
 const result=Reflect.apply(fill,this,[text,x,y,...rest]);
 try{if(allowed(this)&&typeof text==='string'&&text.length&& !text.includes('Boss-TraceID test')&&entries.size<80000){
 const a=point(this,x,y);let width=0;try{width=this.measureText(text).width*a.scale;}catch(_){}
 const key=Math.round(a.x*2)+':'+Math.round(a.y*2);
 store(this).set(key,{text,x:a.x,y:a.y,width});
 }}catch(_){}
 return result;
};
if(typeof draw==='function')p.drawImage=function(image,...args){
 const result=Reflect.apply(draw,this,[image,...args]);
 try{const source=buffers.get(image);if(source&&source.size){
 let sx=0,sy=0,sw=image.width,sh=image.height,dx,dy,dw,dh;
 if(args.length===2){[dx,dy]=args;dw=sw;dh=sh;}
 else if(args.length===4){[dx,dy,dw,dh]=args;}
 else if(args.length===8){[sx,sy,sw,sh,dx,dy,dw,dh]=args;}
 if(sw&&sh&&Number.isFinite(dx)&&Number.isFinite(dy)){
 const target=store(this);for(const v of source.values())if(v.x>=sx&&v.x<sx+sw&&v.y>=sy&&v.y<sy+sh){
 const a=point(this,dx+(v.x-sx)*dw/sw,dy+(v.y-sy)*dh/sh);
 target.set(Math.round(a.x*2)+':'+Math.round(a.y*2),{...v,x:a.x,y:a.y,width:v.width*dw/sw*a.scale});
 }}
 }}catch(_){}
 return result;
};
window.addEventListener('message',e=>{
 if(e.origin!==location.origin)return;const d=e.data;if(!d||typeof d!=='object')return;
 if(d.type==='SET_RESUME'&&e.source===window.parent){entries=new Map();buffers=new WeakMap();return;}
 if(d.type!=='BOSS_COPY_RENDERED_READ'||e.source!==window||typeof d.id!=='string')return;
 const sorted=[...entries.values()].sort((a,b)=>a.y-b.y||a.x-b.x),rows=[];
 for(const item of sorted){let row=rows[rows.length-1];if(!row||Math.abs(row.y-item.y)>2){row={y:item.y,items:[]};rows.push(row);}row.items.push(item);}
 const lines=rows.map(row=>{let out='',end=null;for(const i of row.items.sort((a,b)=>a.x-b.x)){const gap=end===null?0:i.x-end;out+=(gap>5&&[...i.text].length>1&&out&&!/\s$/.test(out)&&!/^\s/.test(i.text)&&!/[\u3400-\u9fff]$/.test(out)&&! /^[\u3400-\u9fff]/.test(i.text)?' ':'')+i.text;end=i.x+i.width;}return out.trim();});
 const collapsed=lines.some(l=>l.includes('查看全部'));
 const text=lines.map(l=>l.replace(/查看全部|收起/g,'').trim()).filter(Boolean).join('\n');
 window.postMessage({type:'BOSS_COPY_RENDERED_RESULT',id:d.id,text,collapsed},location.origin);
});
})();
