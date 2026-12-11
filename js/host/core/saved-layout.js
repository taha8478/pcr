/* core/saved-layout.js
   Saved layout: positions, sizes, names, colours
   (part of the host page — all host scripts share one global scope and must load in the order listed in index.html) */
/* ---------- saved layout (positions, sizes, names, colours) ---------- */
var LS_KEY="pcr_layout_v1", saveT=0;
function saveNow(){
  try{
    localStorage.setItem(LS_KEY,JSON.stringify(wins.map(function(w){
      return {name:w.name,color:w.color,renamed:w.renamed,state:w.state,n:w.n,mini:w.mini,snap:w.snap,restore:w.restore};
    })));
  }catch(e){}
}
function scheduleSave(){ clearTimeout(saveT); saveT=setTimeout(saveNow,250); }
window.addEventListener("pagehide",saveNow);
function restoreLayout(){
  try{
    var a=JSON.parse(localStorage.getItem(LS_KEY)||"[]");
    if(Array.isArray(a)) a.slice(0,8).forEach(function(sv,i){ newWindow({saved:sv,delay:i*110,silent:true}); });
  }catch(e){}
}
