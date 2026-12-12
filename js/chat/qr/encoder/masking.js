/* qr/encoder/masking.js
   Mask patterns and the penalty score used to choose the best one */

// --- masking ---
export function applyMask(mat, maskFn) {
  const { size, modules, isFunction } = mat;
  const out = Array.from({ length: size }, () => new Array(size).fill(0));
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const v = modules[r][c] || 0;
      out[r][c] = isFunction[r][c] ? v : v ^ (maskFn(r, c) ? 1 : 0);
    }
  }
  return out;
}

export const MASK_FNS = [
  (r, c) => (r + c) % 2 === 0,
  (r, c) => r % 2 === 0,
  (r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

export function penaltyScore(grid) {
  const size = grid.length;
  let score = 0;

  // rule 1: runs of 5+ same-color modules, per row and column
  function runPenalty(getVal) {
    let total = 0;
    for (let i = 0; i < size; i++) {
      let runColor = -1,
        runLen = 0;
      for (let j = 0; j < size; j++) {
        const v = getVal(i, j);
        if (v === runColor) {
          runLen++;
        } else {
          if (runLen >= 5) total += 3 + (runLen - 5);
          runColor = v;
          runLen = 1;
        }
      }
      if (runLen >= 5) total += 3 + (runLen - 5);
    }
    return total;
  }
  score += runPenalty((r, c) => grid[r][c]);
  score += runPenalty((r, c) => grid[c][r]);

  // rule 2: 2x2 blocks of the same color
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = grid[r][c];
      if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) score += 3;
    }
  }

  // rule 3: finder-like patterns (1:1:3:1:1 ratio with 4 light modules on one side)
  const patternA = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
  const patternB = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
  function matchesAt(arr, i, pattern) {
    for (let k = 0; k < pattern.length; k++) if (arr[i + k] !== pattern[k]) return false;
    return true;
  }
  for (let r = 0; r < size; r++) {
    const row = grid[r];
    for (let c = 0; c <= size - 11; c++) {
      if (matchesAt(row, c, patternA) || matchesAt(row, c, patternB)) score += 40;
    }
  }
  for (let c = 0; c < size; c++) {
    const col = grid.map(row => row[c]);
    for (let r = 0; r <= size - 11; r++) {
      if (matchesAt(col, r, patternA) || matchesAt(col, r, patternB)) score += 40;
    }
  }

  // rule 4: overall dark-module proportion
  let dark = 0;
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) dark += grid[r][c];
  const percent = (dark * 100) / (size * size);
  const prevMult = Math.floor(Math.abs(percent - 50) / 5);
  score += prevMult * 10;

  return score;
}
