/* core/ui-refs.js
   References to the dock / menu / help / toolbar elements and a few flags
   (part of the host page — all host scripts share one global scope and must load in the order listed in index.html) */
var baseTitle=document.title;
var dockEl=document.getElementById("dock");
var ctxEl=document.getElementById("ctx"), ctxOpen=false;
var helpEl=document.getElementById("help"), helpOpen=false;
var tbNew=document.getElementById("tbNew"), tbOv=document.getElementById("tbOv"),
    tbSnd=document.getElementById("tbSnd"), tbHelp=document.getElementById("tbHelp");
var ov={on:false};
var soundOn=true;
try{ soundOn=localStorage.getItem("pcr_sound")!=="off"; }catch(e){}
