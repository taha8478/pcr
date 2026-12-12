/* qr/encoder/matrix.js
   The module matrix: function patterns, alignment, placing the data bits */

import { ALIGNMENT_TABLE } from "./capacity-tables.js";

// --- matrix construction ---
function sizeForVersion(v) {
  return 17 + v * 4;
}

export function createMatrix(version) {
  const size = sizeForVersion(version);
  const modules = Array.from({ length: size }, () => new Array(size).fill(null));
  const isFunction = Array.from({ length: size }, () => new Array(size).fill(false));

  function setFunc(r, c, val) {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    modules[r][c] = val ? 1 : 0;
    isFunction[r][c] = true;
  }

  function placeFinder(row, col) {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = row + r,
          cc = col + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isCore = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        const inFinder = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        let val = 0;
        if (inFinder && (isBorder || isCore)) val = 1;
        setFunc(rr, cc, val);
      }
    }
  }
  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // dark module (always present, position depends on version)
  setFunc(4 * version + 9, 8, true);

  // alignment patterns (version 1 has none)
  const alignPositions = alignmentPositions(version);
  for (const r of alignPositions) {
    for (const c of alignPositions) {
      // skip the three that overlap the finder patterns
      if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const isBorder = Math.abs(dr) === 2 || Math.abs(dc) === 2;
          const isCenter = dr === 0 && dc === 0;
          setFunc(r + dr, c + dc, isBorder || isCenter);
        }
      }
    }
  }

  // reserve format-info areas (filled in later once mask is chosen) and version-info area (v>=7)
  for (let i = 0; i < 9; i++) {
    if (i !== 6) setFunc(8, i, false);
    if (i !== 6) setFunc(i, 8, false);
  }
  for (let i = 0; i < 8; i++) {
    setFunc(8, size - 1 - i, false);
    setFunc(size - 1 - i, 8, false);
  }
  setFunc(size - 8, 8, false);

  if (version >= 7) {
    for (let r = 0; r < 6; r++)
      for (let c = 0; c < 3; c++) {
        setFunc(r, size - 11 + c, false);
        setFunc(size - 11 + c, r, false);
      }
  }

  return { size, modules, isFunction };
}

function alignmentPositions(version) {
  return ALIGNMENT_TABLE[version] || [];
}

export function placeData(mat, dataBits) {
  const { size, modules, isFunction } = mat;
  let bitIndex = 0;
  let dir = -1; // upward
  let col = size - 1;
  while (col > 0) {
    if (col === 6) col--; // skip the vertical timing column
    for (let i = 0; i < size; i++) {
      const row = dir === -1 ? size - 1 - i : i;
      for (const c of [col, col - 1]) {
        if (isFunction[row][c]) continue;
        const bit = bitIndex < dataBits.length ? dataBits[bitIndex] : 0;
        modules[row][c] = bit;
        bitIndex++;
      }
    }
    dir = -dir;
    col -= 2;
  }
}
