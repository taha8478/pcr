/* messaging/reply.js
   Reply to a message
   (part of the chat window — all chat scripts share one global scope and must load in the order listed in chat.html) */
"use strict";

/* ---------------- reply (double-click a message) ---------------- */

function setReplyTarget(mid,nick,text){
  if(!nick) return;
  S.replyTo={mid,nick,text:replySnippet(text)};
  $("replyBarText").innerHTML = `replying to <b>${esc(nick)}</b>: ${esc(S.replyTo.text)}`;
  $("replyBar").classList.remove("hidden");
  input.focus();
}

function cancelReply(){
  S.replyTo=null;
  $("replyBar").classList.add("hidden");
  $("replyBarText").innerHTML="";
}
