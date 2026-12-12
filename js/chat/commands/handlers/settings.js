/* commands/handlers/settings.js
   Settings commands: export, search, theme, language, connection options.
   Each handler receives the parsed command ({ cmd, parts, rest, restText, t }) and returns true when it handled it. */

import { exportChat, searchChat } from "../../features/export-search.js";
import { msg } from "../../ui/messages.js";
import { S } from "../../core/state.js";
import { hostDelayMs, myV6 } from "../../network/ipv6-filter.js";
import { langApplyAll } from "../../features/language.js";
import { histClear, histOn } from "../../history/encrypted-history.js";

export const handlers = {
  "/export": () => {
    exportChat();
    return true;
  },
  "/search": ({ rest, restText }) => {
    if (!rest[0]) msg("system", "usage: /search <term>", "err");
    else searchChat(restText);
    return true;
  },
  "/autopaste": ({ rest }) => {
    const a = (rest[0] || "").toLowerCase();
    if (a !== "on" && a !== "off") {
      let on = false;
      try {
        on = localStorage.getItem("pcr_autopaste") === "1";
      } catch {}
      msg(
        "system",
        `auto-paste of connection codes is ${on ? "ON" : "OFF"} — usage: /autopaste on | off (only works if the browser already granted clipboard access; it never asks again)`,
        "sys"
      );
      return true;
    }
    try {
      if (a === "on") localStorage.setItem("pcr_autopaste", "1");
      else localStorage.removeItem("pcr_autopaste");
    } catch {}
    msg("system", "auto-paste " + a.toUpperCase(), "sys");
    return true;
  },
  "/connect": () => {
    let n = 0;
    for (const p of S.peers.values()) {
      if (p._startChecks) {
        p._startChecks("manual");
        p._startChecks = null;
        n++;
      }
    }
    if (!n) msg("system", "no waiting connection attempt", "sys");
    return true;
  },
  "/delay": ({ rest }) => {
    const a = (rest[0] || "").trim();
    if (!/^\d{1,3}$/.test(a) || Number(a) > 120) {
      msg(
        "system",
        `usage: /delay <0-120 seconds> — host waits this long after creating an answer before trying to connect (now ${hostDelayMs() / 1000}s; 0 = off)`,
        "sys"
      );
      return true;
    }
    try {
      localStorage.setItem("pcr_host_delay", a);
    } catch {}
    msg("system", `host connection delay set to ${a} s (applies to the next answer you create)`, "sys");
    return true;
  },
  "/ipv6": ({ rest }) => {
    const a = (rest[0] || "").trim();
    if (!a) {
      msg(
        "system",
        myV6()
          ? "manual IPv6: " + myV6() + "  (/ipv6 clear to remove)"
          : "usage: /ipv6 <your public IPv6>  — only needed when the browser hides your address behind a .local name. /ipv6 clear removes it",
        "sys"
      );
      return true;
    }
    if (a.toLowerCase() === "clear") {
      try {
        localStorage.removeItem("pcr_my_v6");
      } catch {}
      msg("system", "manual IPv6 removed", "sys");
      return true;
    }
    if (!/^[23][0-9a-f]{3}:[0-9a-f:]+$/i.test(a)) {
      msg(
        "system",
        "that doesn't look like a public IPv6 address (it should start with 2 or 3, e.g. 2a01:…)",
        "err"
      );
      return true;
    }
    try {
      localStorage.setItem("pcr_my_v6", a);
    } catch {}
    msg(
      "system",
      "manual IPv6 saved — it replaces hidden .local addresses in the codes you create from now on",
      "sys"
    );
    return true;
  },
  "/lang": ({ rest }) => {
    const a = (rest[0] || "").toLowerCase();
    if (a !== "fa" && a !== "en") {
      msg(
        "system",
        "usage: /lang fa | en  (translates the interface labels; system messages stay English)",
        "sys"
      );
      return true;
    }
    try {
      if (a === "fa") localStorage.setItem("pcr_lang", "fa");
      else localStorage.removeItem("pcr_lang");
    } catch {}
    langApplyAll(a === "fa");
    msg(
      "system",
      a === "fa" ? "زبان رابط فارسی شد (پیام‌های سیستمی هنوز انگلیسی‌ان)" : "interface language: English",
      "sys"
    );
    return true;
  },
  "/theme": ({ rest }) => {
    const a = (rest[0] || "").toLowerCase();
    if (a !== "light" && a !== "dark") {
      msg("system", "usage: /theme light | dark  (light mode is experimental)", "sys");
      return true;
    }
    const on = a === "light";
    try {
      if (on) localStorage.setItem("pcr_theme", "light");
      else localStorage.removeItem("pcr_theme");
    } catch {}
    const docs = [document];
    try {
      docs.push(parent.document);
      for (const f of parent.document.querySelectorAll("iframe")) {
        try {
          docs.push(f.contentDocument);
        } catch {}
      }
    } catch {}
    for (const d of docs)
      try {
        d.documentElement.classList.toggle("light", on);
      } catch {}
    msg(
      "system",
      on ? "light theme on (experimental) — /theme dark to go back" : "dark theme restored",
      "sys"
    );
    return true;
  },
  "/accent": ({ rest }) => {
    const a = (rest[0] || "").toLowerCase();
    if (a === "reset") {
      try {
        localStorage.removeItem("pcr_accent");
      } catch {}
      document.documentElement.style.removeProperty("--c");
      try {
        parent.document.documentElement.style.removeProperty("--c");
      } catch {}
      msg("system", "accent color reset", "sys");
      return true;
    }
    if (!/^#[0-9a-f]{6}$/.test(a)) {
      msg("system", "usage: /accent #rrggbb | reset  (e.g. /accent #ff8a5b)", "sys");
      return true;
    }
    try {
      localStorage.setItem("pcr_accent", a);
    } catch {}
    document.documentElement.style.setProperty("--c", a);
    try {
      parent.document.documentElement.style.setProperty("--c", a);
    } catch {}
    msg("system", "accent color set to " + a, "sys");
    return true;
  },
  "/calendar": ({ rest }) => {
    const a = (rest[0] || "").toLowerCase();
    if (a !== "fa" && a !== "en") {
      msg(
        "system",
        "usage: /calendar fa | en  (fa = Persian digits + Jalali dates; applies to new messages)",
        "sys"
      );
      return true;
    }
    try {
      if (a === "fa") localStorage.setItem("pcr_cal", "fa");
      else localStorage.removeItem("pcr_cal");
    } catch {}
    msg(
      "system",
      a === "fa"
        ? "تقویم شمسی و ارقام فارسی فعال شد (برای پیام‌های جدید)"
        : "Gregorian calendar and Latin digits restored",
      "sys"
    );
    return true;
  },
  "/history": ({ rest }) => {
    const a = (rest[0] || "").toLowerCase();
    if (a === "off") {
      try {
        localStorage.setItem("pcr_hist_off", "1");
      } catch {}
      msg(
        "system",
        "chat history saving is OFF (existing saved history is kept; use /history clear to erase it)",
        "sys"
      );
    } else if (a === "on") {
      try {
        localStorage.removeItem("pcr_hist_off");
      } catch {}
      msg("system", "chat history saving is ON — messages are stored encrypted on this device", "sys");
    } else if (a === "clear") {
      histClear()
        .then(() => msg("system", "saved chat history erased", "sys"))
        .catch(() => msg("system", "could not erase history", "err"));
    } else msg("system", `history is ${histOn() ? "ON" : "OFF"} — usage: /history on | off | clear`, "sys");
    return true;
  },
  "/mute": () => {
    S.muted = true;
    msg("system", "notification sound muted", "sys");
    return true;
  },
  "/unmute": () => {
    S.muted = false;
    msg("system", "notification sound unmuted", "sys");
    return true;
  },
};
