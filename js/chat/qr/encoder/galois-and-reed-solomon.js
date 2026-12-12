/* qr/encoder/galois-and-reed-solomon.js
   Galois-field arithmetic and Reed–Solomon error correction */

// --- Galois Field GF(256) arithmetic for Reed–Solomon ---
const GF_EXP = new Array(512);
const GF_LOG = new Array(256);
(function initGF() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();
function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

// generator polynomial for `degree` EC codewords
function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= gfMul(poly[j], 1);
      next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
    }
    poly = next;
  }
  return poly; // highest-degree coefficient first
}

export function rsEncode(dataCodewords, ecCount) {
  const generator = rsGeneratorPoly(ecCount);
  const result = dataCodewords.concat(new Array(ecCount).fill(0));
  for (let i = 0; i < dataCodewords.length; i++) {
    const coeff = result[i];
    if (coeff === 0) continue;
    for (let j = 0; j < generator.length; j++) {
      result[i + j] ^= gfMul(generator[j], coeff);
    }
  }
  return result.slice(dataCodewords.length);
}
