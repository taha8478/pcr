/* js/host/core/runtime.js
   Mutable host state that several modules read AND write (ES module imports are read-only, so such values live as properties of one shared object). */

export const runtime = {
  zTop: 10,
  seq: 0,
  ctxOpen: false,
  helpOpen: false,
  soundOn: true,
};
