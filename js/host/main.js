/* js/host/main.js
   Entry point. Importing every module here (in the original order) makes sure each one runs.
   Dependencies between modules are declared by each module's own import lines. */

import "./core/runtime.js";
import "./core/state.js";
import "./windows/layout.js";
import "./windows/momentum.js";
import "./windows/snap.js";
import "./windows/drag-and-resize.js";
import "./windows/window-factory.js";
import "./bridge/chat-frames.js";
import "./ui/glass-button.js";
import "./ui/dust.js";
import "./core/ui-refs.js";
import "./audio/sounds.js";
import "./core/saved-layout.js";
import "./windows/helpers.js";
import "./ui/dock.js";
import "./ui/dock-autohide.js";
import "./ui/context-menu.js";
import "./ui/overview.js";
import "./ui/toolbar-and-shortcuts.js";
import "./ui/background-clock.js";
import "./boot.js";
