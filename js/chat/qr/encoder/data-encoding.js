/* qr/encoder/data-encoding.js
   Byte-mode data encoding: version choice, bit buffer, data codewords, block interleaving */

import { rsEncode } from "./galois-and-reed-solomon.js";
import { EC_TABLE } from "./capacity-tables.js";

// number of bits used for the byte-mode character-count indicator, by version range
function charCountBits(version) {
  if (version <= 9) return 8;
  return 16; // versions 10-40 (we never need the >16-bit tier since byte mode tops out under 65536 anyway)
}

// --- bit buffer helper ---
function BitBuffer() {
  return {
    bits: [],
    put(val, len) {
      for (let i = len - 1; i >= 0; i--) this.bits.push((val >>> i) & 1);
    },
  };
}

export function pickVersion(dataByteLength) {
  for (let v = 1; v <= 40; v++) {
    const row = EC_TABLE.L[v];
    const totalDataCodewords = row[2] * row[3] + row[4] * row[5];
    // 4 bits mode indicator + char-count-indicator bits + 8 bits per data byte
    const headerBits = 4 + charCountBits(v);
    const capacityBits = totalDataCodewords * 8;
    const neededBits = headerBits + dataByteLength * 8;
    if (neededBits <= capacityBits) return v;
  }
  return -1; // too large for any QR version
}

export function buildDataCodewords(version, bytes) {
  const row = EC_TABLE.L[version];
  const totalDataCodewords = row[2] * row[3] + row[4] * row[5];

  const bb = BitBuffer();
  bb.put(0b0100, 4); // byte mode indicator
  bb.put(bytes.length, charCountBits(version));
  for (const b of bytes) bb.put(b, 8);

  // terminator (up to 4 bits of 0), pad to byte boundary
  const terminatorLen = Math.min(4, totalDataCodewords * 8 - bb.bits.length);
  if (terminatorLen > 0) bb.put(0, terminatorLen);
  while (bb.bits.length % 8 !== 0) bb.bits.push(0);

  // pad bytes alternating 0xEC/0x11 until full
  const padBytes = [0xec, 0x11];
  let p = 0;
  while (bb.bits.length / 8 < totalDataCodewords) {
    bb.put(padBytes[p % 2], 8);
    p++;
  }

  const codewords = [];
  for (let i = 0; i < bb.bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bb.bits[i + j];
    codewords.push(byte);
  }
  return codewords;
}

export function interleaveBlocks(version, dataCodewords) {
  const row = EC_TABLE.L[version];
  const [, ecPerBlock, blocks1, len1, blocks2, len2] = row;

  const blocks = [];
  let offset = 0;
  for (let i = 0; i < blocks1; i++) {
    blocks.push(dataCodewords.slice(offset, offset + len1));
    offset += len1;
  }
  for (let i = 0; i < blocks2; i++) {
    blocks.push(dataCodewords.slice(offset, offset + len2));
    offset += len2;
  }

  const ecBlocks = blocks.map(b => rsEncode(b, ecPerBlock));

  const maxDataLen = Math.max(len1, blocks2 > 0 ? len2 : 0);
  const result = [];
  for (let i = 0; i < maxDataLen; i++) {
    for (const b of blocks) if (i < b.length) result.push(b[i]);
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const eb of ecBlocks) result.push(eb[i]);
  }
  return result;
}

export function codewordsToBits(codewords) {
  const bits = [];
  for (const cw of codewords) for (let i = 7; i >= 0; i--) bits.push((cw >>> i) & 1);
  return bits;
}
