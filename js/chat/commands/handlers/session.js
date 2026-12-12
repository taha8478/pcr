/* commands/handlers/session.js
   Session commands: reload, rejoin, calls, leave.
   Each handler receives the parsed command ({ cmd, parts, rest, restText, t }) and returns true when it handled it. */

import { doCycle } from "../../network/heartbeat.js";
import { startCall, answerCall, declineOrHangup } from "../../features/voice-calls.js";
import { doLeave } from "../../features/leave.js";

const h3 = () => {
  declineOrHangup();
  return true;
};

const h6 = () => {
  doLeave();
  return true;
};

export const handlers = {
  "/rejoin": () => {
    doCycle();
    return true;
  },
  "/call": ({ rest }) => {
    startCall(rest[0]);
    return true;
  },
  "/answer": () => {
    answerCall();
    return true;
  },
  "/decline": h3,
  "/hangup": h3,
  "/reload": () => {
    location.reload();
    return true;
  },
  "/cycle": () => {
    doCycle();
    return true;
  },
  "/quit": h6,
  "/part": h6,
  "/leave": h6,
};
