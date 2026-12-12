/* qr/encoder/format-info.js
   Format information and version information (BCH-encoded) placement */

const FORMAT_GENERATOR = 0x537;
const FORMAT_MASK = 0x5412;
export function formatBits(eccLevel, maskIndex) {
  const eccBits = { L: 1, M: 0, Q: 3, H: 2 }[eccLevel]; // per spec's 2-bit ECC-level encoding
  let data = (eccBits << 3) | maskIndex;
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >> i) & 1) rem ^= FORMAT_GENERATOR << (i - 10);
  }
  let bits = ((data << 10) | rem) ^ FORMAT_MASK;
  return bits & 0x7fff;
}

export function placeFormatInfo(mat, bits) {
  const { size, modules } = mat;
  const bitArr = [];
  for (let i = 0; i < 15; i++) bitArr.push((bits >> i) & 1); // LSB-first — bitArr[i] is bit i of the 15-bit format value
  for (let i = 0; i < 6; i++) modules[i][8] = bitArr[i];
  modules[7][8] = bitArr[6];
  modules[8][8] = bitArr[7];
  modules[8][7] = bitArr[8];
  for (let i = 9; i < 15; i++) modules[8][14 - i] = bitArr[i];

  for (let i = 0; i < 8; i++) modules[8][size - 1 - i] = bitArr[i];
  for (let i = 8; i < 15; i++) modules[size - 15 + i][8] = bitArr[i];
  modules[size - 8][8] = 1; // dark module, always 1
}

const VERSION_GENERATOR = 0x1f25;
function versionBits(version) {
  let rem = version << 12;
  for (let i = 17; i >= 12; i--) {
    if ((rem >> i) & 1) rem ^= VERSION_GENERATOR << (i - 12);
  }
  return (version << 12) | rem;
}

export function placeVersionInfo(mat, version) {
  if (version < 7) return;
  const { size, modules } = mat;
  const bits = versionBits(version);
  for (let i = 0; i < 18; i++) {
    const bit = (bits >> i) & 1;
    const row = Math.floor(i / 3);
    const col = i % 3;
    modules[size - 11 + col][row] = bit;
    modules[row][size - 11 + col] = bit;
  }
}
