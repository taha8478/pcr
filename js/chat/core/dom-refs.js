/* core/dom-refs.js
   DOM references and the few pieces of mutable UI state shared across the chat code */

export const $ = id => document.getElementById(id);
export const chat = $("chat"),
  input = $("input"),
  modal = $("modal");
export const sd = $("sd"),
  stext = $("stext"),
  users = $("users"),
  ut = $("ut");

export const appEl = $("app"),
  workEl = $("work"),
  statusEl = $("status"),
  barEl = $("bar");
