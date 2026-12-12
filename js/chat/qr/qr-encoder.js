/* qr/qr-encoder.js
   Offline QR-code encoder (byte mode, no dependencies) */

/* ---------------- offline QR code encoder (byte mode, no dependencies) ----------------
   Implements ISO/IEC 18004 closely enough for real-world scanning: Reed–Solomon
   error correction, automatic version selection (1-40), all 8 mask patterns
   evaluated against the standard penalty rules, and correct format/version
   info encoding. No CDN, no external library — this is the entire encoder.
   Byte mode only (simplest, always safe for our base64/JSON-ish payloads). */

import {
  pickVersion,
  buildDataCodewords,
  interleaveBlocks,
  codewordsToBits,
} from "./encoder/data-encoding.js";
import { createMatrix, placeData } from "./encoder/matrix.js";
import { applyMask, MASK_FNS, penaltyScore } from "./encoder/masking.js";
import { formatBits, placeFormatInfo, placeVersionInfo } from "./encoder/format-info.js";

// --- public entry point ---
// returns {size, matrix} where matrix[r][c] is 0 (light) or 1 (dark), or null if the data is too large
function encode(text) {
  const bytes = Array.from(new TextEncoder().encode(text));
  const version = pickVersion(bytes.length);
  if (version < 0) return null;

  const dataCodewords = buildDataCodewords(version, bytes);
  const finalCodewords = interleaveBlocks(version, dataCodewords);
  const dataBits = codewordsToBits(finalCodewords);

  const mat = createMatrix(version);
  placeData(mat, dataBits);

  let best = null,
    bestScore = Infinity,
    bestMaskIdx = 0;
  for (let m = 0; m < 8; m++) {
    const grid = applyMask(mat, MASK_FNS[m]);
    const sc = penaltyScore(grid);
    if (sc < bestScore) {
      bestScore = sc;
      best = grid;
      bestMaskIdx = m;
    }
  }

  const fBits = formatBits("L", bestMaskIdx);
  const finalMat = { size: mat.size, modules: best };
  placeFormatInfo(finalMat, fBits);
  placeVersionInfo(finalMat, version);

  return { size: finalMat.size, matrix: finalMat.modules, version };
}

export const QR = { encode };
