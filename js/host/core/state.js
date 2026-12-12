/* core/state.js
   Host-page state: the host element, the window list, geometry constants, window colour palette */

const root = document.documentElement;
export const CHAT_URL = "chat.html"; /* every floating window is an <iframe> that loads this page */
export const host = document.getElementById("host");
export const layer = document.getElementById("winLayer");
export const wins = [];
export const MIN_W = 520,
  MIN_H = 360,
  BAR = 43,
  DOCK = 86,
  MDOCK = 72;
export const PALETTE = ["#4cc38a", "#5aa9ff", "#c58bff", "#ff9f5a", "#ff6f91", "#e5d05a"];
