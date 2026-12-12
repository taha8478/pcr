/* network/ipv6-filter.js
   IPv6-only ICE candidate filtering */

// IPv6-only candidate filtering: only public (2xxx/3xxx) and ULA (fdxx) IPv6 host candidates are kept.
// IPv4, mDNS .local names, link-local fe80::, srflx and relay candidates are always dropped.
export function hostDelayMs() {
  try {
    const v = localStorage.getItem("pcr_host_delay");
    if (v !== null) {
      const n = Number(v);
      if (Number.isFinite(n)) return Math.max(0, Math.min(120, n)) * 1000;
    }
  } catch {}
  return 25000;
}
export function myV6() {
  try {
    return localStorage.getItem("pcr_my_v6") || "";
  } catch {
    return "";
  }
}
function v6Filter(sdp) {
  try {
    const my = myV6();
    if (my)
      sdp = String(sdp).replace(
        /(a=candidate:\S+ \d+ \w+ \d+ )\S+\.local( \d+ typ host)/gi,
        "$1" + my + "$2"
      );
    const usable = a => /^(?:[23][0-9a-f]{3}|f[cd][0-9a-f]{2}):/i.test(a); // public (2xxx/3xxx) or ULA (fc00::/7)
    return String(sdp)
      .split(/\r?\n/)
      .filter(l => {
        if (!l.startsWith("a=candidate:")) return true;
        const p = l.split(" ");
        return p[7] === "host" && usable(p[4] || ""); // IPv6 host addresses only — no IPv4, no .local, no fe80::, no srflx/relay
      })
      .join("\r\n");
  } catch {
    return sdp;
  }
}
export function desc(d) {
  return { type: d.type, sdp: v6Filter(d.sdp) };
}
