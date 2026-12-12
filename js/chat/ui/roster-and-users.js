/* ui/roster-and-users.js
   Roster, avatars and the users list (right panel) */

import { users, ut } from "../core/dom-refs.js";
import { MESH_STATE } from "../core/constants.js";
import { S } from "../core/state.js";
import { esc } from "../core/utils.js";
import { getMeshConnectionState } from "../network/mesh-registry.js";

/* ---------------- roster ---------------- */

function buildRoster() {
  const list = [
    {
      id: "host",
      nick: S.nick,
      role: "host",
      connected: true,
      away: !!S.awaySelf,
      awayMsg: S.awayMsgSelf || "",
      op: true,
      voice: true,
      bio: S.bioSelf || "",
    },
  ];
  for (const p of S.peers.values()) {
    if (!p.connected) continue;
    list.push({
      id: p.id,
      nick: p.nick,
      role: "peer",
      connected: true,
      away: !!p.away,
      awayMsg: p.awayMsg || "",
      op: !!p.op,
      voice: !!p.voice,
      bio: p.bio || "",
    });
  }
  return list;
}

export function currentRoster() {
  if (S.role === "host") return buildRoster();
  if (Array.isArray(S.roster) && S.roster.length) return S.roster;
  return [
    {
      id: S.id || "me",
      nick: S.nick,
      role: S.role || "peer",
      connected: true,
      away: !!S.awaySelf,
      awayMsg: S.awayMsgSelf || "",
      op: false,
      voice: false,
      bio: S.bioSelf || "",
    },
  ];
}

export function sendRoster() {
  const list = buildRoster();
  for (const p of S.peers.values()) {
    if (p.connected && p.dc?.readyState === "open") {
      try {
        p.dc.send(JSON.stringify({ type: "users", users: list }));
      } catch {}
    }
  }
  renderUsers();
}

const AVATAR_COLORS = [
  "#67e480",
  "#58d5ff",
  "#f3d36b",
  "#ff6b7a",
  "#c792ea",
  "#5bd6c0",
  "#ff9f68",
  "#8ea6ff",
];

function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function avatarColor(nick) {
  return AVATAR_COLORS[hashStr(String(nick || "?").toLowerCase()) % AVATAR_COLORS.length];
}

function avatarInitial(nick) {
  const n = String(nick || "?").trim();
  return n ? [...n][0].toUpperCase() : "?";
}

export function avatarHtml(nick) {
  return `<span class="avatar" style="background:${avatarColor(nick)}">${esc(avatarInitial(nick))}</span>`;
}

// a small state glyph for a participant's direct mesh
// connection, from *our own* point of view. "Member of room" (we know
// about them, from the Host-pushed registry) and "direct connection
// established" are different things — this renders the latter.
export function meshStatusGlyph(participantId) {
  const state = getMeshConnectionState(participantId);
  switch (state) {
    case MESH_STATE.CONNECTED:
      return { glyph: "●", cls: "mesh-direct", title: "direct connection" };
    case MESH_STATE.CONNECTING:
    case MESH_STATE.SIGNALING:
      return { glyph: "○", cls: "mesh-connecting", title: "connecting…" };
    case MESH_STATE.FAILED:
      return { glyph: "⚠", cls: "mesh-failed", title: "direct connection failed" };
    default:
      return { glyph: "×", cls: "mesh-offline", title: "not directly connected" };
  }
}

export function renderUsers() {
  users.innerHTML = "";
  const list = currentRoster();
  let meshUp = 0,
    meshTotal = 0;
  for (const u of list) {
    const d = document.createElement("div");
    d.className = "u" + (u.nick === S.nick ? " me" : "");
    if (u.bio) d.title = u.bio;
    let html = `${avatarHtml(u.nick)}<span>${esc(u.nick)}</span>`;
    if (u.role !== "host" && u.op) html += `<span class="tag op">op</span>`;
    if (u.voice) html += `<span class="tag voice">voice</span>`;
    if (u.away) html += `<span class="tag away">away</span>`;
    // Mesh status only makes sense for peer role, looking at other
    // participants (Host<->Peer edges use the original direct bootstrap
    // connection and aren't part of the mesh graph, so they're skipped).
    if (S.role === "peer" && u.nick !== S.nick && u.id && u.id !== "host") {
      meshTotal++;
      const st = meshStatusGlyph(u.id);
      if (st.cls === "mesh-direct") meshUp++;
      html += `<span class="tag ${st.cls}" title="${esc(st.title)}">${st.glyph}</span>`;
    }
    d.innerHTML = html;
    users.appendChild(d);
  }
  ut.textContent =
    S.role === "peer" && meshTotal > 0
      ? `USERS · ${list.length} · direct ${meshUp}/${meshTotal}`
      : "USERS · " + list.length;
}

export function findUser(nick) {
  nick = String(nick || "")
    .trim()
    .toLowerCase();
  return currentRoster().find(u => u.nick.toLowerCase() === nick);
}
