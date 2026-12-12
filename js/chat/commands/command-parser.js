/* commands/command-parser.js
   The /command parser: validates the command name and dispatches to the handler of its group (see handlers/). */

import { msg } from "../ui/messages.js";
import { handlers as infoCommands } from "./handlers/info.js";
import { handlers as chatCommands } from "./handlers/chat.js";
import { handlers as moderationCommands } from "./handlers/moderation.js";
import { handlers as settingsCommands } from "./handlers/settings.js";
import { handlers as sessionCommands } from "./handlers/session.js";

const HANDLERS = {
  ...infoCommands,
  ...chatCommands,
  ...moderationCommands,
  ...settingsCommands,
  ...sessionCommands,
};

/* returns true when the line was a command (handled or rejected), false for ordinary text */
export function command(t) {
  const parts = t.trim().split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const rest = parts.slice(1);
  const restText = rest.join(" ");

  const known = [
    "/help",
    "/clear",
    "/nick",
    "/bio",
    "/users",
    "/names",
    "/who",
    "/whois",
    "/me",
    "/msg",
    "/query",
    "/ignore",
    "/unignore",
    "/away",
    "/ping",
    "/topic",
    "/invite",
    "/join",
    "/part",
    "/kick",
    "/ban",
    "/unban",
    "/op",
    "/deop",
    "/voice",
    "/devoice",
    "/status",
    "/version",
    "/time",
    "/motd",
    "/echo",
    "/reload",
    "/cycle",
    "/quit",
    "/leave",
    "/room",
    "/export",
    "/search",
    "/history",
    "/calendar",
    "/accent",
    "/theme",
    "/autopaste",
    "/connect",
    "/delay",
    "/ipv6",
    "/lang",
    "/rejoin",
    "/call",
    "/answer",
    "/decline",
    "/hangup",
    "/mute",
    "/unmute",
    "/security",
    "/network",
    "/bootstrap",
    "/perms",
    "/nettest",
  ];

  if (!cmd.startsWith("/")) return false;
  if (!known.includes(cmd)) {
    msg("system", `unknown command: ${cmd}`, "err");
    return true;
  }

  const handler = HANDLERS[cmd];
  return handler ? handler({ cmd, parts, rest, restText, t }) : false;
}
