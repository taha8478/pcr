/* core/dom-refs.js
   DOM references and the few pieces of mutable UI state shared across the chat code
   (part of the chat window — all chat scripts share one global scope and must load in the order listed in chat.html) */
"use strict";

const $ = id => document.getElementById(id);
const chat = $("chat"), input = $("input"), modal = $("modal");
const sd = $("sd"), stext = $("stext"), users = $("users"), ut = $("ut");
let pinned=true, newCount=0, unreadCount=0, lastDayKey="";
const appEl = $("app"), workEl = $("work"), statusEl = $("status"), barEl = $("bar");
