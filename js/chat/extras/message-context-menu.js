/* extras/message-context-menu.js
   Right-click / long-press context menu on messages (reply, copy, hide, edit, delete)
   (self-contained: wrapped in its own function, does not share names with the rest of the chat code) */
(() => {
  "use strict";
  const chat = document.getElementById("chat");
  if (chat) {
    let menu = null,
      openedAt = 0,
      lp = null,
      lx = 0,
      ly = 0;
    let opener = null;
    const close = ret => {
      if (menu) {
        const had = menu.contains(document.activeElement);
        menu.remove();
        menu = null;
        if ((ret || had) && opener && opener.isConnected) {
          try {
            opener.focus({ preventScroll: true });
          } catch (_) {}
        }
      }
    };
    const openMenu = (row, x, y) => {
      close();
      openedAt = Date.now();
      opener = row;
      menu = document.createElement("div");
      menu.className = "ctxm";
      menu.setAttribute("role", "menu");
      menu.addEventListener("keydown", e => {
        const bs = [...menu.querySelectorAll("button")];
        const i = bs.indexOf(document.activeElement);
        if (e.key === "ArrowDown") {
          e.preventDefault();
          bs[(i + 1) % bs.length].focus();
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          bs[(i - 1 + bs.length) % bs.length].focus();
        } else if (e.key === "Tab") {
          close(true);
        }
      });
      const items = [
        [
          "Reply",
          () =>
            (row.querySelector(".btext") || row).dispatchEvent(new MouseEvent("dblclick", { bubbles: true })),
        ],
        [
          "Copy text",
          () => {
            const t = row.dataset.text || row.innerText;
            if (navigator.clipboard) navigator.clipboard.writeText(t).catch(() => {});
          },
        ],
        [
          "Hide on this device",
          () => {
            row.style.display = "none";
          },
        ],
      ];
      if (row.classList.contains("self")) {
        const act = a =>
          chat.dispatchEvent(new CustomEvent("pcr-msgaction", { detail: { act: a, mid: row.dataset.mid } }));
        if (row.dataset.text !== undefined) items.push(["Edit", () => act("edit")]);
        items.push(["Delete for everyone", () => act("delete")]);
      }
      for (const [l, f] of items) {
        const b = document.createElement("button");
        b.type = "button";
        b.setAttribute("role", "menuitem");
        b.textContent = l;
        b.onclick = () => {
          close();
          f();
        };
        menu.appendChild(b);
      }
      document.body.appendChild(menu);
      const w = menu.offsetWidth,
        h = menu.offsetHeight;
      menu.style.left = Math.max(4, Math.min(x, innerWidth - w - 4)) + "px";
      menu.style.top = Math.max(4, Math.min(y, innerHeight - h - 4)) + "px";
      const fb = menu.querySelector("button");
      if (fb) fb.focus({ preventScroll: true });
    };
    const rowOf = e => {
      const t = e.target;
      return t.closest && !t.closest("a,video,audio,.picker,.reaction") ? t.closest(".msg[data-mid]") : null;
    };
    chat.addEventListener("contextmenu", e => {
      const r = rowOf(e);
      if (!r) return;
      e.preventDefault();
      openMenu(r, e.clientX, e.clientY);
    });
    chat.addEventListener("keydown", e => {
      const r = e.target;
      if (!r || !r.matches || !r.matches(".msg[data-mid]")) return;
      if (e.key === "Enter" || e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
        e.preventDefault();
        const b = r.getBoundingClientRect();
        openMenu(r, b.left + 24, b.top + Math.min(b.height, 40));
      }
    });
    chat.addEventListener(
      "touchstart",
      e => {
        const r = rowOf(e);
        if (!r) return;
        const t = e.touches[0];
        lx = t.clientX;
        ly = t.clientY;
        clearTimeout(lp);
        lp = setTimeout(() => {
          openMenu(r, lx, ly);
          if (navigator.vibrate) navigator.vibrate(12);
        }, 550);
      },
      { passive: true }
    );
    const cancelLp = () => clearTimeout(lp);
    chat.addEventListener("touchend", cancelLp, { passive: true });
    chat.addEventListener("touchcancel", cancelLp, { passive: true });
    chat.addEventListener(
      "touchmove",
      e => {
        const t = e.touches[0];
        if (Math.abs(t.clientX - lx) > 10 || Math.abs(t.clientY - ly) > 10) cancelLp();
      },
      { passive: true }
    );
    document.addEventListener("click", () => {
      if (Date.now() - openedAt > 350) close();
    });
    addEventListener("keydown", e => {
      if (e.key === "Escape") close(true);
    });
  }
})();
