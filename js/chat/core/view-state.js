/* js/chat/core/view-state.js
   Mutable UI state that several modules read AND write (ES module imports are read-only, so such values live as properties of one shared object). */

export const view = {
  pinned: true,
  newCount: 0,
  unreadCount: 0,
  lastDayKey: "",
  histRestoring: false,
  recordTimerInterval: null,
  audioCtx: null,
};
