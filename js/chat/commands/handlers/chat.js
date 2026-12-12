/* commands/handlers/chat.js
   Chat commands: users, messages, away, topic.
   Each handler receives the parsed command ({ cmd, parts, rest, restText, t }) and returns true when it handled it. */

import { chat, modal } from "../../core/dom-refs.js";
import { msg } from "../../ui/messages.js";
import { changeNick, setBio } from "../../features/user-settings.js";
import { renderUsers, currentRoster, findUser } from "../../ui/roster-and-users.js";
import { sysBlock } from "../../ui/status-bar.js";
import { sendPublic } from "../../messaging/send.js";
import { sendDm } from "../../messaging/direct-messages.js";
import { ignoreUser, setAway } from "../../features/ignore-and-away.js";
import { doPing } from "../../features/ping.js";
import { S } from "../../core/state.js";
import { setTopic } from "../../features/moderation.js";
import { broadcastControl } from "../../network/host.js";
import { bootstrapReady } from "../../network/bootstrap-state.js";

const h3 = () => {
  renderUsers();
  const list = currentRoster().map(u => u.nick);
  msg("system", list.join(", ") || "no users", "sys");
  return true;
};

const h6 = ({ cmd, rest }) => {
  if (!rest[0] || !rest[1]) {
    msg("system", `usage: ${cmd} <user> <message>`, "err");
    return true;
  }
  sendDm(rest[0], rest.slice(1).join(" "));
  return true;
};

const h13 = () => {
  modal.classList.remove("hide");
  return true;
};

export const handlers = {
  "/clear": () => {
    chat.innerHTML = "";
    return true;
  },
  "/nick": ({ rest, restText }) => {
    if (!rest[0]) msg("system", "usage: /nick <name>", "err");
    else changeNick(restText);
    return true;
  },
  "/bio": ({ restText }) => {
    setBio(restText);
    return true;
  },
  "/users": h3,
  "/names": h3,
  "/who": h3,
  "/whois": ({ rest, restText }) => {
    if (!rest[0]) {
      msg("system", "usage: /whois <user>", "err");
      return true;
    }
    const u = findUser(restText);
    if (!u) {
      msg("system", "user not found", "err");
      return true;
    }
    sysBlock([
      u.nick,
      `role: ${u.role}`,
      `status: ${u.connected ? "connected" : "disconnected"}`,
      `bio: ${u.bio || "(none)"}`,
      `away: ${u.away ? "yes" : "no"}`,
      `operator: ${u.op ? "yes" : "no"}`,
      `voice: ${u.voice ? "yes" : "no"}`,
    ]);
    return true;
  },
  "/me": ({ rest, restText }) => {
    if (!rest[0]) {
      msg("system", "usage: /me <action>", "err");
      return true;
    }
    sendPublic(restText, true);
    return true;
  },
  "/msg": h6,
  "/query": h6,
  "/ignore": ({ rest, restText }) => {
    if (!rest[0]) {
      msg("system", "usage: /ignore <user>", "err");
      return true;
    }
    ignoreUser(restText, true);
    return true;
  },
  "/unignore": ({ rest, restText }) => {
    if (!rest[0]) {
      msg("system", "usage: /unignore <user>", "err");
      return true;
    }
    ignoreUser(restText, false);
    return true;
  },
  "/away": ({ restText }) => {
    setAway(restText);
    return true;
  },
  "/ping": ({ rest }) => {
    doPing(rest[0] || "");
    return true;
  },
  "/topic": ({ rest, restText }) => {
    if (!rest[0]) msg("system", S.topic ? `topic: ${S.topic}` : "no topic set", "sys");
    else setTopic(restText);
    return true;
  },
  "/invite": ({ rest, restText }) => {
    if (!rest[0]) {
      msg("system", "usage: /invite <user>", "err");
      return true;
    }
    const target = restText;
    if (!findUser(target)) {
      msg("system", "user not found", "err");
      return true;
    }
    msg("system", `invite noted — share the invite code with ${target} to let them join`, "note");
    if (S.role === "host") broadcastControl({ type: "invite", by: S.nick, target }, "");
    else if (S.role === "peer" && bootstrapReady())
      S.peerData.send(JSON.stringify({ type: "invite", target }));
    return true;
  },
  "/join": h13,
  "/room": h13,
};
