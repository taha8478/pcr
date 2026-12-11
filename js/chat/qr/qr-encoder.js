/* qr/qr-encoder.js
   Offline QR-code encoder (byte mode, no dependencies)
   (part of the chat window — all chat scripts share one global scope and must load in the order listed in chat.html) */
"use strict";

/* ---------------- offline QR code encoder (byte mode, no dependencies) ----------------
   Implements ISO/IEC 18004 closely enough for real-world scanning: Reed–Solomon
   error correction, automatic version selection (1-40), all 8 mask patterns
   evaluated against the standard penalty rules, and correct format/version
   info encoding. No CDN, no external library — this is the entire encoder.
   Byte mode only (simplest, always safe for our base64/JSON-ish payloads). */

/* ---------------- offline QR code encoder (byte mode, no dependencies) ----------------
 Implements ISO/IEC 18004 closely enough for real-world scanning: Reed–Solomon
 error correction, automatic version selection, all 8 mask patterns evaluated
 against the standard penalty rules, and correct format/version info encoding.
 Byte mode only — sufficient and simplest for our base64/JSON-ish payloads. */

const QR = (function(){

// --- Galois Field GF(256) arithmetic for Reed–Solomon ---
const GF_EXP = new Array(512);
const GF_LOG = new Array(256);
(function initGF(){
  let x = 1;
  for(let i=0;i<255;i++){
    GF_EXP[i]=x;
    GF_LOG[x]=i;
    x <<= 1;
    if(x & 0x100) x ^= 0x11d;
  }
  for(let i=255;i<512;i++) GF_EXP[i]=GF_EXP[i-255];
})();
function gfMul(a,b){
  if(a===0||b===0) return 0;
  return GF_EXP[GF_LOG[a]+GF_LOG[b]];
}

// generator polynomial for `degree` EC codewords
function rsGeneratorPoly(degree){
  let poly=[1];
  for(let i=0;i<degree;i++){
    const next=new Array(poly.length+1).fill(0);
    for(let j=0;j<poly.length;j++){
      next[j]     ^= gfMul(poly[j],1);
      next[j+1]   ^= gfMul(poly[j],GF_EXP[i]);
    }
    poly=next;
  }
  return poly; // highest-degree coefficient first
}

function rsEncode(dataCodewords, ecCount){
  const generator=rsGeneratorPoly(ecCount);
  const result=dataCodewords.concat(new Array(ecCount).fill(0));
  for(let i=0;i<dataCodewords.length;i++){
    const coeff=result[i];
    if(coeff===0) continue;
    for(let j=0;j<generator.length;j++){
      result[i+j] ^= gfMul(generator[j],coeff);
    }
  }
  return result.slice(dataCodewords.length);
}

// --- Version capacity / EC tables (byte mode only, subset needed: versions 1-40) ---
// Each entry: [totalCodewords, ecCodewordsPerBlock, numBlocksGroup1, dataCodewordsGroup1, numBlocksGroup2, dataCodewordsGroup2]
// Sourced from the QR spec's standard tables, per error-correction level.
const EC_TABLE = {
  L: [
    null,
    [26,7,1,19,0,0],[44,10,1,34,0,0],[70,15,1,55,0,0],[100,20,1,80,0,0],[134,26,1,108,0,0],
    [172,18,2,68,0,0],[196,20,2,78,0,0],[242,24,2,97,0,0],[292,30,2,116,0,0],[346,18,2,68,2,69],
    [404,20,4,81,0,0],[466,24,2,92,2,93],[532,26,4,107,0,0],[581,30,3,115,1,116],[655,22,5,87,1,88],
    [733,24,5,98,1,99],[815,28,1,107,5,108],[901,30,5,120,1,121],[991,28,3,113,4,114],[1085,28,3,107,5,108],
    [1156,28,4,116,4,117],[1258,28,2,111,7,112],[1364,30,4,121,5,122],[1474,30,6,117,4,118],[1588,26,8,106,4,107],
    [1706,28,10,114,2,115],[1828,30,8,122,4,123],[1921,30,3,117,10,118],[2051,30,7,116,7,117],[2185,30,5,115,10,116],
    [2323,30,13,115,3,116],[2465,30,17,115,0,0],[2611,30,17,115,1,116],[2761,30,13,115,6,116],[2876,30,12,121,7,122],
    [3034,30,6,121,14,122],[3196,30,17,122,4,123],[3362,30,4,122,18,123],[3532,30,20,117,4,118],[3706,30,19,118,6,119]
  ]
  // Only "L" is used in this app (maximizes capacity for our fairly large payloads).
};

// number of bits used for the byte-mode character-count indicator, by version range
function charCountBits(version){
  if(version<=9) return 8;
  return 16; // versions 10-40 (we never need the >16-bit tier since byte mode tops out under 65536 anyway)
}

// --- bit buffer helper ---
function BitBuffer(){
  return { bits:[], put(val,len){ for(let i=len-1;i>=0;i--) this.bits.push((val>>>i)&1); } };
}

function pickVersion(dataByteLength){
  for(let v=1;v<=40;v++){
    const row=EC_TABLE.L[v];
    const totalDataCodewords = row[2]*row[3] + row[4]*row[5];
    // 4 bits mode indicator + char-count-indicator bits + 8 bits per data byte
    const headerBits = 4 + charCountBits(v);
    const capacityBits = totalDataCodewords*8;
    const neededBits = headerBits + dataByteLength*8;
    if(neededBits <= capacityBits) return v;
  }
  return -1; // too large for any QR version
}

function buildDataCodewords(version, bytes){
  const row=EC_TABLE.L[version];
  const totalDataCodewords = row[2]*row[3] + row[4]*row[5];

  const bb=BitBuffer();
  bb.put(0b0100,4); // byte mode indicator
  bb.put(bytes.length, charCountBits(version));
  for(const b of bytes) bb.put(b,8);

  // terminator (up to 4 bits of 0), pad to byte boundary
  const terminatorLen=Math.min(4, totalDataCodewords*8 - bb.bits.length);
  if(terminatorLen>0) bb.put(0,terminatorLen);
  while(bb.bits.length % 8 !== 0) bb.bits.push(0);

  // pad bytes alternating 0xEC/0x11 until full
  const padBytes=[0xEC,0x11];
  let p=0;
  while(bb.bits.length/8 < totalDataCodewords){
    bb.put(padBytes[p%2],8);
    p++;
  }

  const codewords=[];
  for(let i=0;i<bb.bits.length;i+=8){
    let byte=0;
    for(let j=0;j<8;j++) byte=(byte<<1)|bb.bits[i+j];
    codewords.push(byte);
  }
  return codewords;
}

function interleaveBlocks(version, dataCodewords){
  const row=EC_TABLE.L[version];
  const [, ecPerBlock, blocks1, len1, blocks2, len2] = row;

  const blocks=[];
  let offset=0;
  for(let i=0;i<blocks1;i++){ blocks.push(dataCodewords.slice(offset,offset+len1)); offset+=len1; }
  for(let i=0;i<blocks2;i++){ blocks.push(dataCodewords.slice(offset,offset+len2)); offset+=len2; }

  const ecBlocks=blocks.map(b=>rsEncode(b,ecPerBlock));

  const maxDataLen=Math.max(len1, blocks2>0?len2:0);
  const result=[];
  for(let i=0;i<maxDataLen;i++){
    for(const b of blocks) if(i<b.length) result.push(b[i]);
  }
  for(let i=0;i<ecPerBlock;i++){
    for(const eb of ecBlocks) result.push(eb[i]);
  }
  return result;
}

// --- matrix construction ---
function sizeForVersion(v){ return 17 + v*4; }

function createMatrix(version){
  const size=sizeForVersion(version);
  const modules=Array.from({length:size},()=>new Array(size).fill(null));
  const isFunction=Array.from({length:size},()=>new Array(size).fill(false));

  function setFunc(r,c,val){
    if(r<0||r>=size||c<0||c>=size) return;
    modules[r][c]=val?1:0;
    isFunction[r][c]=true;
  }

  function placeFinder(row,col){
    for(let r=-1;r<=7;r++){
      for(let c=-1;c<=7;c++){
        const rr=row+r, cc=col+c;
        if(rr<0||rr>=size||cc<0||cc>=size) continue;
        const isBorder = r===0||r===6||c===0||c===6;
        const isCore = r>=2&&r<=4&&c>=2&&c<=4;
        const inFinder = r>=0&&r<=6&&c>=0&&c<=6;
        let val=0;
        if(inFinder && (isBorder||isCore)) val=1;
        setFunc(rr,cc,val);
      }
    }
  }
  placeFinder(0,0);
  placeFinder(0,size-7);
  placeFinder(size-7,0);

  // timing patterns
  for(let i=8;i<size-8;i++){
    setFunc(6,i, i%2===0);
    setFunc(i,6, i%2===0);
  }

  // dark module (always present, position depends on version)
  setFunc(4*version+9, 8, true);

  // alignment patterns (version 1 has none)
  const alignPositions = alignmentPositions(version);
  for(const r of alignPositions){
    for(const c of alignPositions){
      // skip the three that overlap the finder patterns
      if((r===6&&c===6) || (r===6&&c===size-7) || (r===size-7&&c===6)) continue;
      for(let dr=-2;dr<=2;dr++){
        for(let dc=-2;dc<=2;dc++){
          const isBorder=Math.abs(dr)===2||Math.abs(dc)===2;
          const isCenter=dr===0&&dc===0;
          setFunc(r+dr,c+dc, isBorder||isCenter);
        }
      }
    }
  }

  // reserve format-info areas (filled in later once mask is chosen) and version-info area (v>=7)
  for(let i=0;i<9;i++){
    if(i!==6) setFunc(8,i,false);
    if(i!==6) setFunc(i,8,false);
  }
  for(let i=0;i<8;i++){
    setFunc(8,size-1-i,false);
    setFunc(size-1-i,8,false);
  }
  setFunc(size-8,8,false);

  if(version>=7){
    for(let r=0;r<6;r++) for(let c=0;c<3;c++){ setFunc(r,size-11+c,false); setFunc(size-11+c,r,false); }
  }

  return {size, modules, isFunction};
}

// alignment-pattern center coordinates, per version — this is the QR
// spec's Annex E table verbatim. Spacing isn't uniform across the matrix
// (it varies to keep patterns off the timing/data areas cleanly), so this
// is a fixed lookup table rather than a formula.
const ALIGNMENT_TABLE = [
  [],
  [],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50],
  [6,30,54],[6,32,58],[6,34,62],[6,26,46,66],[6,26,48,70],[6,26,50,74],[6,30,54,78],
  [6,30,56,82],[6,30,58,86],[6,34,62,90],[6,28,50,72,94],[6,26,50,74,98],[6,30,54,78,102],
  [6,28,54,80,106],[6,32,58,84,110],[6,30,58,86,114],[6,34,62,90,118],[6,26,50,74,98,122],
  [6,30,54,78,102,126],[6,26,52,78,104,130],[6,30,56,82,108,134],[6,34,60,86,112,138],
  [6,30,58,86,114,142],[6,34,62,90,118,146],[6,30,54,78,102,126,150],[6,24,50,76,102,128,154],
  [6,28,54,80,106,132,158],[6,32,58,84,110,136,162],[6,26,54,82,110,138,166],[6,30,58,86,114,142,170]
];

function alignmentPositions(version){
  return ALIGNMENT_TABLE[version] || [];
}

function placeData(mat, dataBits){
  const {size, modules, isFunction} = mat;
  let bitIndex=0;
  let dir=-1; // upward
  let col=size-1;
  while(col>0){
    if(col===6) col--; // skip the vertical timing column
    for(let i=0;i<size;i++){
      const row = dir===-1 ? size-1-i : i;
      for(const c of [col, col-1]){
        if(isFunction[row][c]) continue;
        const bit = bitIndex<dataBits.length ? dataBits[bitIndex] : 0;
        modules[row][c]=bit;
        bitIndex++;
      }
    }
    dir=-dir;
    col-=2;
  }
}

function codewordsToBits(codewords){
  const bits=[];
  for(const cw of codewords) for(let i=7;i>=0;i--) bits.push((cw>>>i)&1);
  return bits;
}

// --- masking ---
function applyMask(mat, maskFn){
  const {size, modules, isFunction} = mat;
  const out=Array.from({length:size},()=>new Array(size).fill(0));
  for(let r=0;r<size;r++){
    for(let c=0;c<size;c++){
      const v=modules[r][c]||0;
      out[r][c] = isFunction[r][c] ? v : (v ^ (maskFn(r,c)?1:0));
    }
  }
  return out;
}

const MASK_FNS = [
  (r,c)=>(r+c)%2===0,
  (r,c)=>r%2===0,
  (r,c)=>c%3===0,
  (r,c)=>(r+c)%3===0,
  (r,c)=>(Math.floor(r/2)+Math.floor(c/3))%2===0,
  (r,c)=>((r*c)%2)+((r*c)%3)===0,
  (r,c)=>(((r*c)%2)+((r*c)%3))%2===0,
  (r,c)=>(((r+c)%2)+((r*c)%3))%2===0
];

function penaltyScore(grid){
  const size=grid.length;
  let score=0;

  // rule 1: runs of 5+ same-color modules, per row and column
  function runPenalty(getVal){
    let total=0;
    for(let i=0;i<size;i++){
      let runColor=-1, runLen=0;
      for(let j=0;j<size;j++){
        const v=getVal(i,j);
        if(v===runColor){ runLen++; }
        else{ if(runLen>=5) total += 3+(runLen-5); runColor=v; runLen=1; }
      }
      if(runLen>=5) total += 3+(runLen-5);
    }
    return total;
  }
  score += runPenalty((r,c)=>grid[r][c]);
  score += runPenalty((r,c)=>grid[c][r]);

  // rule 2: 2x2 blocks of the same color
  for(let r=0;r<size-1;r++){
    for(let c=0;c<size-1;c++){
      const v=grid[r][c];
      if(v===grid[r][c+1] && v===grid[r+1][c] && v===grid[r+1][c+1]) score+=3;
    }
  }

  // rule 3: finder-like patterns (1:1:3:1:1 ratio with 4 light modules on one side)
  const patternA=[1,0,1,1,1,0,1,0,0,0,0];
  const patternB=[0,0,0,0,1,0,1,1,1,0,1];
  function matchesAt(arr,i,pattern){
    for(let k=0;k<pattern.length;k++) if(arr[i+k]!==pattern[k]) return false;
    return true;
  }
  for(let r=0;r<size;r++){
    const row=grid[r];
    for(let c=0;c<=size-11;c++){
      if(matchesAt(row,c,patternA)||matchesAt(row,c,patternB)) score+=40;
    }
  }
  for(let c=0;c<size;c++){
    const col=grid.map(row=>row[c]);
    for(let r=0;r<=size-11;r++){
      if(matchesAt(col,r,patternA)||matchesAt(col,r,patternB)) score+=40;
    }
  }

  // rule 4: overall dark-module proportion
  let dark=0;
  for(let r=0;r<size;r++) for(let c=0;c<size;c++) dark+=grid[r][c];
  const percent = (dark*100)/(size*size);
  const prevMult=Math.floor(Math.abs(percent-50)/5);
  score += prevMult*10;

  return score;
}

const FORMAT_GENERATOR = 0x537;
const FORMAT_MASK = 0x5412;
function formatBits(eccLevel, maskIndex){
  const eccBits = {L:1, M:0, Q:3, H:2}[eccLevel]; // per spec's 2-bit ECC-level encoding
  let data = (eccBits<<3) | maskIndex;
  let rem = data<<10;
  for(let i=14;i>=10;i--){
    if((rem>>i)&1) rem ^= FORMAT_GENERATOR<<(i-10);
  }
  let bits = ((data<<10)|rem) ^ FORMAT_MASK;
  return bits & 0x7fff;
}

function placeFormatInfo(mat, bits){
  const {size, modules} = mat;
  const bitArr=[];
  for(let i=0;i<15;i++) bitArr.push((bits>>i)&1); // LSB-first — bitArr[i] is bit i of the 15-bit format value
  for(let i=0;i<6;i++) modules[i][8]=bitArr[i];
  modules[7][8]=bitArr[6];
  modules[8][8]=bitArr[7];
  modules[8][7]=bitArr[8];
  for(let i=9;i<15;i++) modules[8][14-i]=bitArr[i];

  for(let i=0;i<8;i++) modules[8][size-1-i]=bitArr[i];
  for(let i=8;i<15;i++) modules[size-15+i][8]=bitArr[i];
  modules[size-8][8]=1; // dark module, always 1
}

const VERSION_GENERATOR = 0x1f25;
function versionBits(version){
  let rem = version<<12;
  for(let i=17;i>=12;i--){
    if((rem>>i)&1) rem ^= VERSION_GENERATOR<<(i-12);
  }
  return (version<<12) | rem;
}

function placeVersionInfo(mat, version){
  if(version<7) return;
  const {size, modules} = mat;
  const bits=versionBits(version);
  for(let i=0;i<18;i++){
    const bit=(bits>>i)&1;
    const row=Math.floor(i/3);
    const col=i%3;
    modules[size-11+col][row]=bit;
    modules[row][size-11+col]=bit;
  }
}

// --- public entry point ---
// returns {size, matrix} where matrix[r][c] is 0 (light) or 1 (dark), or null if the data is too large
function encode(text){
  const bytes = Array.from(new TextEncoder().encode(text));
  const version = pickVersion(bytes.length);
  if(version<0) return null;

  const dataCodewords = buildDataCodewords(version, bytes);
  const finalCodewords = interleaveBlocks(version, dataCodewords);
  const dataBits = codewordsToBits(finalCodewords);

  const mat = createMatrix(version);
  placeData(mat, dataBits);

  let best=null, bestScore=Infinity, bestMaskIdx=0;
  for(let m=0;m<8;m++){
    const grid=applyMask(mat, MASK_FNS[m]);
    const sc=penaltyScore(grid);
    if(sc<bestScore){ bestScore=sc; best=grid; bestMaskIdx=m; }
  }

  const fBits=formatBits("L", bestMaskIdx);
  const finalMat = {size:mat.size, modules:best};
  placeFormatInfo(finalMat, fBits);
  placeVersionInfo(finalMat, version);

  return {size:finalMat.size, matrix:finalMat.modules, version};
}

return {encode};
})();
