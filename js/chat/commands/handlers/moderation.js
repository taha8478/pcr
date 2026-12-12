/* commands/handlers/moderation.js
   Host moderation commands.
   Each handler receives the parsed command ({ cmd, parts, rest, restText, t }) and returns true when it handled it. */

import { msg } from "../../ui/messages.js";
import { doKick, doUnban, setFlag } from "../../features/moderation.js";

export const handlers = {
  "/kick": ({ rest }) => {
    if (!rest[0]) {
      msg("system", "usage: /kick <user> [reason]", "err");
      return true;
    }
    doKick(rest[0], rest.slice(1).join(" "), false);
    return true;
  },
  "/ban": ({ rest }) => {
    if (!rest[0]) {
      msg("system", "usage: /ban <user>", "err");
      return true;
    }
    doKick(rest[0], "banned by host", true);
    return true;
  },
  "/unban": ({ rest, restText }) => {
    if (!rest[0]) {
      msg("system", "usage: /unban <user>", "err");
      return true;
    }
    doUnban(restText);
    return true;
  },
  "/op": ({ rest, restText }) => {
    if (!rest[0]) {
      msg("system", "usage: /op <user>", "err");
      return true;
    }
    setFlag(restText, "op", true);
    return true;
  },
  "/deop": ({ rest, restText }) => {
    if (!rest[0]) {
      msg("system", "usage: /deop <user>", "err");
      return true;
    }
    setFlag(restText, "op", false);
    return true;
  },
  "/voice": ({ rest, restText }) => {
    if (!rest[0]) {
      msg("system", "usage: /voice <user>", "err");
      return true;
    }
    setFlag(restText, "voice", true);
    return true;
  },
  "/devoice": ({ rest, restText }) => {
    if (!rest[0]) {
      msg("system", "usage: /devoice <user>", "err");
      return true;
    }
    setFlag(restText, "voice", false);
    return true;
  },
};
