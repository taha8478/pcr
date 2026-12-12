/* js/shared/early-preferences.js
   Runs in <head> of both pages before anything is painted: low-power ("lite") mode,
   the saved accent colour and the saved light/dark theme. */
try {
  var d = document.documentElement,
    n = navigator;
  if (
    (n.hardwareConcurrency && n.hardwareConcurrency <= 4) ||
    (n.deviceMemory && n.deviceMemory <= 2) ||
    matchMedia("(prefers-reduced-motion:reduce)").matches
  )
    d.classList.add("lite");
  var ac = localStorage.getItem("pcr_accent");
  if (ac && /^#[0-9a-f]{6}$/i.test(ac)) d.style.setProperty("--c", ac);
  if (localStorage.getItem("pcr_theme") === "light") d.classList.add("light");
} catch (e) {}
