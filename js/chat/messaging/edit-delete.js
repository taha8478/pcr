/* messaging/edit-delete.js
   Edit / delete own messages */

import { chat, input } from "../core/dom-refs.js";
import { MAX_MSG } from "../core/constants.js";
import { S } from "../core/state.js";
import { linkify, esc, isSafeMid } from "../core/utils.js";
import { msg } from "../ui/messages.js";
import { roomReady } from "../network/bootstrap-state.js";
import { aesEncryptJson, aesDecryptJson } from "../crypto/e2ee.js";
import { rid } from "../crypto/auth-proof.js";
import { network } from "../network/network-api.js";
import { idbReq, histDb, histKey } from "../history/encrypted-history.js";

/* ---- edit / delete own messages (author-checked) ---- */
function findMsgEl(mid) {
  return isSafeMid(mid) ? chat.querySelector('.msg[data-mid="' + mid + '"]') : null;
}
function applyDelete(mid, nick) {
  const el = findMsgEl(mid);
  if (!el || el.dataset.nick !== nick) return false;
  const nx = el.nextElementSibling;
  // if the removed bubble was the head of a group, promote the next one so its name header shows
  if (
    !el.classList.contains("cont") &&
    nx &&
    nx.classList.contains("cont") &&
    nx.dataset.gnick === el.dataset.gnick
  )
    nx.classList.remove("cont");
  try {
    S.reactions.delete(mid);
  } catch {}
  el.remove();
  return true;
}
function applyEdit(mid, nick, text) {
  const el = findMsgEl(mid);
  if (!el || el.dataset.nick !== nick || el.dataset.text === undefined) return false;
  const bt = el.querySelector(".btext");
  if (!bt || bt.classList.contains("deleted")) return false;
  bt.innerHTML = linkify(esc(text)) + ' <span class="edited">(edited)</span>';
  el.dataset.text = text;
  return true;
}
async function histMutate(mid, nick, newText) {
  try {
    const key = await histKey(),
      db = await histDb();
    const t1 = db.transaction("log").objectStore("log");
    const [rows, keys] = await Promise.all([idbReq(t1.getAll()), idbReq(t1.getAllKeys())]);
    const ops = [];
    for (let i = 0; i < rows.length; i++) {
      let rec;
      try {
        rec = JSON.parse(
          new TextDecoder().decode(
            await crypto.subtle.decrypt({ name: "AES-GCM", iv: rows[i].iv }, key, rows[i].ct)
          )
        );
      } catch {
        continue;
      }
      if (rec.m !== mid || rec.n !== nick) continue;
      if (newText === null) {
        ops.push([keys[i], null]);
      } else {
        rec.t = newText;
        const iv = crypto.getRandomValues(new Uint8Array(12));
        ops.push([
          keys[i],
          {
            iv,
            ct: await crypto.subtle.encrypt(
              { name: "AES-GCM", iv },
              key,
              new TextEncoder().encode(JSON.stringify(rec))
            ),
          },
        ]);
      }
    }
    if (!ops.length) return;
    const st = db.transaction("log", "readwrite").objectStore("log");
    for (const [k, v] of ops) {
      if (v === null) st.delete(k);
      else st.put(v, k);
    }
  } catch {}
}
export async function handleMsgMod(m, nick) {
  if (!m || !nick || S.ignored.has(nick.toLowerCase())) return;
  const r = isSafeMid(m.rid) ? m.rid : null;
  if (!r || S.seenIds.has(r)) return;
  S.seenIds.add(r);
  const mid = isSafeMid(m.mid) ? m.mid : null;
  if (!mid) return;
  if (m.type === "msg-delete") {
    if (applyDelete(mid, nick)) histMutate(mid, nick, null);
    return;
  }
  if (m.type === "msg-edit") {
    if (typeof m.iv !== "string" || typeof m.ciphertext !== "string" || !S.roomKey) return;
    const { text } = await aesDecryptJson(S.roomKey, m.iv, m.ciphertext);
    const t = String(text || "").slice(0, MAX_MSG);
    if (t.trim() && applyEdit(mid, nick, t)) histMutate(mid, nick, t);
  }
}
export async function doEdit(mid, text) {
  text = text.slice(0, MAX_MSG);
  const el = findMsgEl(mid);
  if (!el || el.dataset.nick !== S.nick || !S.roomKey || !roomReady()) {
    msg("system", "cannot edit this message", "err");
    return;
  }
  let enc;
  try {
    enc = await aesEncryptJson(S.roomKey, { text });
  } catch {
    msg("system", "could not encrypt the edit", "err");
    return;
  }
  if (!applyEdit(mid, S.nick, text)) return;
  histMutate(mid, S.nick, text);
  network
    .broadcast({ type: "msg-edit", mid, nick: S.nick, rid: rid(), iv: enc.iv, ciphertext: enc.ciphertext })
    .catch(() => {});
}
function doDelete(mid) {
  const el = findMsgEl(mid);
  if (!el || el.dataset.nick !== S.nick || !roomReady()) return;
  if (!applyDelete(mid, S.nick)) return;
  histMutate(mid, S.nick, null);
  network.broadcast({ type: "msg-delete", mid, nick: S.nick, rid: rid() }).catch(() => {});
}
export function cancelEdit() {
  if (S.editMid) {
    S.editMid = null;
    input.placeholder = S.editPh || "";
    input.value = "";
    input.style.height = "auto";
  }
}
chat.addEventListener("pcr-msgaction", ev => {
  const { act, mid } = ev.detail || {},
    el = findMsgEl(mid);
  if (!el || el.dataset.nick !== S.nick) return;
  if (act === "delete") doDelete(mid);
  else if (act === "edit" && el.dataset.text !== undefined) {
    S.editMid = mid;
    S.editPh = input.placeholder;
    input.placeholder = "editing — Enter to save, Esc to cancel";
    input.value = el.dataset.text;
    input.focus();
    input.dispatchEvent(new Event("input"));
  }
});
