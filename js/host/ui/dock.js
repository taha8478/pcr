/* ui/dock.js
   Dock */

import { wins } from "../core/state.js";
import { baseTitle, dockEl, tbOv } from "../core/ui-refs.js";
import { focusWin } from "../windows/helpers.js";
import { openCtx } from "./context-menu.js";

/* ---------- dock ---------- */
export function renderDock() {
  let total = 0;
  dockEl.classList.toggle("on", wins.length > 0);
  dockEl.innerHTML = "";
  wins.forEach(function (w, i) {
    total += w.unread || 0;
    const b = document.createElement("button");
    b.type = "button";
    b.className =
      "dk" + (w.el.classList.contains("active") ? " act" : "") + (w.state === "minimized" ? " min" : "");
    b.style.setProperty("--wc", w.color);
    b.style.setProperty("--i", String(i)); // position in the dock: staggers the hide animation
    b.setAttribute("aria-label", w.name);
    const n = document.createElement("span");
    n.textContent = String(i + 1);
    b.appendChild(n);
    const cd = document.createElement("span");
    cd.className = "cd " + w.conn;
    b.appendChild(cd);
    if (w.unread) {
      const bd = document.createElement("span");
      bd.className = "bdg";
      bd.textContent = w.unread > 99 ? "99+" : String(w.unread);
      b.appendChild(bd);
    }
    const tip = document.createElement("span");
    tip.className = "tip";
    const t1 = document.createElement("b");
    t1.textContent = w.name;
    const t2 = document.createElement("i");
    t2.textContent =
      (w.nick ? w.nick + " · " : "") +
      (w.conn === "ok" ? "connected" : w.conn === "bad" ? "offline" : "not connected") +
      (w.state === "minimized" ? " · minimized" : "");
    tip.appendChild(t1);
    tip.appendChild(t2);
    b.appendChild(tip);
    b.addEventListener("click", function () {
      focusWin(w);
    });
    b.addEventListener("contextmenu", function (e) {
      e.preventDefault();
      openCtx(w, e.clientX, e.clientY - 10);
    });
    dockEl.appendChild(b);
  });
  document.title = (total ? "(" + total + ") " : "") + baseTitle;
  let ob = tbOv.querySelector(".bdg");
  if (total) {
    if (!ob) {
      ob = document.createElement("span");
      ob.className = "bdg";
      tbOv.appendChild(ob);
    }
    ob.textContent = total > 99 ? "99+" : String(total);
  } else if (ob) {
    ob.remove();
  }
}
