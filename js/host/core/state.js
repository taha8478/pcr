/* core/state.js
   Host-page state: the host element, the window list, geometry constants, window colour palette
   (part of the host page — all host scripts share one global scope and must load in the order listed in index.html) */
var root=document.documentElement;
var CHAT_URL="chat.html";            /* every floating window is an <iframe> that loads this page */
var host=document.getElementById("host");
var layer=document.getElementById("winLayer");
var wins=[], zTop=10, seq=0;
var MIN_W=520, MIN_H=360, BAR=43, DOCK=86, MDOCK=72;
var PALETTE=["#4cc38a","#5aa9ff","#c58bff","#ff9f5a","#ff6f91","#e5d05a"];

