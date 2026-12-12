/* core/ui-refs.js
   References to the dock / menu / help / toolbar elements and a few flags */

import { runtime } from "./runtime.js";

export const baseTitle = document.title;
export const dockEl = document.getElementById("dock");
export const ctxEl = document.getElementById("ctx");
export const helpEl = document.getElementById("help");
export const tbNew = document.getElementById("tbNew"),
  tbOv = document.getElementById("tbOv"),
  tbSnd = document.getElementById("tbSnd"),
  tbHelp = document.getElementById("tbHelp");
export const ov = { on: false };

try {
  runtime.soundOn = localStorage.getItem("pcr_sound") !== "off";
} catch (e) {}
