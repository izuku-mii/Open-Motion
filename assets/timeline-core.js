/* Open Motion timeline core (JS reference + optional Rust/WASM backend).
   Same maths as timeline-core/src/lib.rs. If assets/timeline_core.wasm exists and passes
   a self-test against the JS code, it is used automatically; otherwise JS runs. */
(function(){
'use strict';
var EPS=1e-3,FILL=0,FIT=1,STRETCH=2;
var js={
 layoutClips:function(starts,durs,px,pad,minW,outL,outW){
  var n=Math.min(starts.length,durs.length,outL.length,outW.length);
  for(var i=0;i<n;i++){outL[i]=pad+starts[i]*px;var w=durs[i]*px;outW[i]=w>minW?w:minW;}
 },
 layoutKeys:function(times,px,pad,off,out){
  var n=Math.min(times.length,out.length);
  for(var i=0;i<n;i++)out[i]=pad+times[i]*px+off;
 },
 rippleShifts:function(starts,pivots,deltas,out){
  var m=Math.min(pivots.length,deltas.length),n=Math.min(starts.length,out.length);
  for(var i=0;i<n;i++){var s=0;for(var j=0;j<m;j++)if(starts[i]>=pivots[j]-EPS)s+=deltas[j];out[i]=s;}
 },
 fitRect:function(sw,sh,fw,fh,mode,out){
  var valid=sw>0&&sh>0&&fw>0&&fh>0;
  if(!valid||mode===STRETCH){out[0]=fw;out[1]=fh;return;}
  var a=sw/sh,f=fw/fh,wider=a>f;
  if(mode===FIT){if(wider){out[0]=fw;out[1]=fw/a;}else{out[0]=fh*a;out[1]=fh;}}
  else if(wider){out[0]=fh*a;out[1]=fh;}
  else{out[0]=fw;out[1]=fw/a;}
 }
};
var core={backend:'js',FILL:FILL,FIT:FIT,STRETCH:STRETCH,EPS:EPS};
Object.keys(js).forEach(function(k){core[k]=js[k];});
core.js=js;

function useWasm(ex){
 var mem=function(){return new Float64Array(ex.memory.buffer);};
 function put(arr){var p=ex.tl_alloc(arr.length);mem().set(arr,p/8);return p;}
 function take(p,n){return Array.prototype.slice.call(mem().subarray(p/8,p/8+n));}
 return {
  layoutClips:function(starts,durs,px,pad,minW,outL,outW){
   var n=Math.min(starts.length,durs.length,outL.length,outW.length);if(!n)return;
   var a=put(starts),b=put(durs),l=ex.tl_alloc(n),w=ex.tl_alloc(n);
   ex.tl_layout_clips(a,b,n,px,pad,minW,l,w);
   var L=take(l,n),W=take(w,n);for(var i=0;i<n;i++){outL[i]=L[i];outW[i]=W[i];}
   ex.tl_free(a,starts.length);ex.tl_free(b,durs.length);ex.tl_free(l,n);ex.tl_free(w,n);
  },
  layoutKeys:function(times,px,pad,off,out){
   var n=Math.min(times.length,out.length);if(!n)return;
   var a=put(times),o=ex.tl_alloc(n);ex.tl_layout_keys(a,n,px,pad,off,o);
   var R=take(o,n);for(var i=0;i<n;i++)out[i]=R[i];ex.tl_free(a,times.length);ex.tl_free(o,n);
  },
  rippleShifts:function(starts,pivots,deltas,out){
   var n=Math.min(starts.length,out.length),m=Math.min(pivots.length,deltas.length);if(!n)return;
   var s=put(starts),pv=put(pivots.length?pivots:[0]),d=put(deltas.length?deltas:[0]),o=ex.tl_alloc(n);
   ex.tl_ripple_shifts(s,n,pv,d,m,o);var R=take(o,n);for(var i=0;i<n;i++)out[i]=R[i];
   ex.tl_free(s,starts.length);ex.tl_free(pv,Math.max(1,pivots.length));ex.tl_free(d,Math.max(1,deltas.length));ex.tl_free(o,n);
  },
  fitRect:function(sw,sh,fw,fh,mode,out){
   var o=ex.tl_alloc(2);ex.tl_fit_rect(sw,sh,fw,fh,mode,o);var R=take(o,2);out[0]=R[0];out[1]=R[1];ex.tl_free(o,2);
  }
 };
}
function selfTest(w){
 var s=[0,2.5,7],d=[1,3,.1],aL=[0,0,0],aW=[0,0,0],bL=[0,0,0],bW=[0,0,0];
 js.layoutClips(s,d,37.5,98,22,aL,aW);w.layoutClips(s,d,37.5,98,22,bL,bW);
 var r1=[0,0,0],r2=[0,0,0];js.rippleShifts(s,[2.5,7],[1.5,-.5],r1);w.rippleShifts(s,[2.5,7],[1.5,-.5],r2);
 var f1=[0,0],f2=[0,0];js.fitRect(1920,1080,1080,1920,FIT,f1);w.fitRect(1920,1080,1080,1920,FIT,f2);
 var k1=[0,0,0],k2=[0,0,0];js.layoutKeys(s,37.5,98,-3,k1);w.layoutKeys(s,37.5,98,-3,k2);
 var all=[[aL,bL],[aW,bW],[r1,r2],[f1,f2],[k1,k2]];
 return all.every(function(p){return p[0].every(function(v,i){return Math.abs(v-p[1][i])<1e-9;});});
}
core.loadWasm=function(url){
 if(typeof WebAssembly==='undefined'||typeof fetch!=='function')return Promise.resolve(false);
 return fetch(url||'./assets/timeline_core.wasm').then(function(r){if(!r.ok)throw 0;return r.arrayBuffer();})
  .then(function(b){return WebAssembly.instantiate(b,{});})
  .then(function(m){
   var ex=m.instance.exports;if(!ex.tl_alloc||!ex.tl_layout_clips||ex.tl_version()!==1)throw 0;
   var w=useWasm(ex);if(!selfTest(w))throw 0;
   Object.keys(w).forEach(function(k){core[k]=w[k];});core.backend='wasm';return true;
  }).catch(function(){return false;});
};
window.omsTimelineCore=core;
core.ready=core.loadWasm();
})();
