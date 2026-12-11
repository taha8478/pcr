/* windows/window-factory.js
   Creating a chat window (an <iframe> that loads chat.html)
   (part of the host page — all host scripts share one global scope and must load in the order listed in index.html) */
function num(v,d){ return (typeof v==="number" && isFinite(v))?v:d; }

function newWindow(opts){
  opts=opts||{};
  if(ov.on) exitOverview();
  var k=wins.length%8;                      /* tiny cascade so stacked windows stay distinguishable */
  var ww=Math.min(1120,vw()*0.96), hh=Math.min(720,vh()*0.9);
  var idn=++seq;
  var w={
    id:idn, state:"normal", mini:null, snap:null, restore:null,
    unread:0, conn:"wait", nick:"", renamed:false,
    name:"Chat "+idn, color:PALETTE[(idn-1)%PALETTE.length],
    n:{ w:ww, h:hh, x:(vw()-ww)/2+k*26, y:(vh()-hh)/2+k*26 }
  };
  var sv=opts.saved;
  if(sv && typeof sv==="object"){
    if(typeof sv.name==="string" && sv.name) w.name=sv.name.slice(0,24);
    if(typeof sv.color==="string" && PALETTE.indexOf(sv.color)>=0) w.color=sv.color;
    w.renamed=!!sv.renamed;
    if(sv.state==="minimized"||sv.state==="maximized") w.state=sv.state;
    if(sv.n){ w.n={w:num(sv.n.w,ww),h:num(sv.n.h,hh),x:num(sv.n.x,w.n.x),y:num(sv.n.y,w.n.y)}; }
    if(sv.mini){ w.mini={x:num(sv.mini.x,0),y:num(sv.mini.y,0)}; }
    if(sv.snap==="l"||sv.snap==="r"){ w.snap=sv.snap; }
    if(sv.restore){ w.restore={w:num(sv.restore.w,ww),h:num(sv.restore.h,hh)}; }
  }
  var el=document.createElement("div"); el.className="win";
  el.style.setProperty("--wc",w.color);
  var f=document.createElement("iframe");
  f.className="wf";
  f.title=w.name;
  f.setAttribute("allow","camera *; microphone *; clipboard-read *; clipboard-write *; autoplay *; fullscreen *; display-capture *");
  el.appendChild(f);
  var d=document.createElement("div"); d.className="wdrag"; el.appendChild(d);
  var cover=document.createElement("div"); cover.className="wcover"; el.appendChild(cover);
  var lab=document.createElement("div"); lab.className="wlabel"; el.appendChild(lab);
  w.el=el; w.frame=f; w.drag=d; w.label=lab;
  ["n","s","e","w","ne","nw","se","sw"].forEach(function(dir){
    var h=document.createElement("div"); h.className="rz "+dir;
    el.appendChild(h); wireResize(w,h,dir);
  });
  wireDrag(w);
  d.addEventListener("contextmenu",function(e){ e.preventDefault(); openCtx(w,e.clientX,e.clientY); });
  cover.addEventListener("click",function(){ exitOverview(w); });
  cover.addEventListener("contextmenu",function(e){ e.preventDefault(); });
  wins.push(w);
  layer.appendChild(el);
  host.classList.add("has-win");
  f.addEventListener("load",function(){
    try{ f.contentWindow.focus(); }catch(e){}
    post(w,{t:"mute",v:!soundOn});
    if(w.state!=="normal") post(w,{t:"setstate",state:w.state});
  });
  f.src=CHAT_URL;
  layout(w);
  raise(w,false);
  if(!opts.silent) sfx("open");
  scheduleSave();
  if(!reduceMotion && el.animate){            /* grow out of the glass button */
    var ox=isMobile()?0:vw()/2-(w.n.x+w.n.w/2), oy=isMobile()?0:vh()/2-(w.n.y+w.n.h/2);
    el.animate([
      {transform:"translate("+ox+"px,"+oy+"px) scale(.14)",opacity:0},
      {transform:"none",opacity:1}
    ],{duration:440,delay:opts.delay||0,easing:"cubic-bezier(.2,.9,.25,1)",fill:"backwards"});
  }
  return w;
}
