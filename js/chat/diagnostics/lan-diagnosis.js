/* diagnostics/lan-diagnosis.js
   Same-network diagnosis (hotspot / Wi-Fi) */

import { msg } from "../ui/messages.js";
import { myV6 } from "../network/ipv6-filter.js";

/* ---- same-network diagnosis (hotspot / Wi-Fi) ---- */
export function diagLan(pc) {
  try {
    const sdp = (pc.localDescription && pc.localDescription.sdp) || "";
    const mdns = /candidate:\S+ \d+ \w+ \d+ \S+\.local \d+ typ host/i.test(sdp);
    const found = [
      ...new Set(
        [
          ...sdp.matchAll(
            /candidate:\S+ \d+ \w+ \d+ ((?:[23][0-9a-f]{3}|f[cd][0-9a-f]{2}):[0-9a-f:]+) \d+ typ host/gi
          ),
        ].map(m => m[1])
      ),
    ];
    if (found.length)
      msg(
        "system",
        "📡 your IPv6 in this code: " +
          found.join(", ") +
          " — this is the address the other device will try to reach",
        "note"
      );
    if (mdns && myV6())
      msg("system", "using your manual IPv6 (" + myV6() + ") instead of the hidden .local address", "note");
    const hostIps = (sdp.match(/typ host/g) || []).length;
    if (mdns) {
      msg(
        "system",
        "⚠ this device's IPv6 address is hidden behind a .local (mDNS) name, so it can't be used. Allow the microphone once (only used to reveal your address) and open the app from http(s) or localhost, not from content:// or a file manager.",
        "err"
      );
    }
    if (!/candidate:\S+ \d+ \w+ \d+ (?:[23][0-9a-f]{3}|f[cd][0-9a-f]{2}):\S+ \d+ typ host/i.test(sdp)) {
      msg(
        "system",
        "⚠ this device has no usable IPv6 address, and this app only works over IPv6. Turn IPv6 on (mobile APN protocol IPv4/IPv6, router IPv6) and make sure the page can read your address (microphone allowed, opened from http(s)/localhost).",
        "err"
      );
    }
    if (false) {
      msg("system", "⚠ no LAN address was found in the connection offer — the network path may fail.", "err");
    }
    if (!pc.__lanDiag) {
      pc.__lanDiag = true;
      pc.addEventListener("connectionstatechange", () => {
        if (pc.connectionState === "failed") {
          msg(
            "system",
            "connection failed. Most likely reasons: (1) a long delay between sending your reply code and applying the confirmation code — apply it within ~20 s; (2) the hotspot/Wi-Fi blocks devices from talking to each other (client isolation); (3) LAN address hidden (see the ⚠ above); (4) cellular carrier NAT. Start over with a fresh reply code after fixing one of these, and use 'copy diagnostics' to see more.",
            "err"
          );
        }
      });
    }
  } catch {}
}
