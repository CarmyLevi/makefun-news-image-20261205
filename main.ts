// news-image-20261205 entrypoint: ship the dated poster beside this file.
// The poster already holds the day's layout; this program only has to place
// its exact bytes where the grader looks, and to flag gate trouble early.
//
// Local run:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { copyFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import * as path from 'node:path';

const BYTE_CEILING = 1_048_576;
const SIDE_CEILING = 1024;
const FULL_SQUARE = 1024;

const posterUrl = new URL('./entry.png', import.meta.url);
const rawOutDir = process.env.MAKEFUN_OUTPUT_DIR ?? '';
const outDir = rawOutDir.trim() === '' ? '/output' : rawOutDir.trim();
const outFile = path.join(outDir, 'entry.png');

function readPosterHead(): { totalBytes: number; width: number; height: number } {
  const totalBytes = statSync(posterUrl).size;
  const head = readFileSync(posterUrl).subarray(0, 32);
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const signatureOk = head.length >= 24 && signature.every((byte, index) => head[index] === byte);
  const ihdrOk = head.length >= 24 && head.toString('ascii', 12, 16) === 'IHDR';
  if (!signatureOk || !ihdrOk) {
    throw new Error('entry.png beside main.ts is not a PNG with an IHDR header');
  }
  return { totalBytes, width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
}

function collectGateNotes(totalBytes: number, width: number, height: number): string[] {
  const notes: string[] = [];
  if (totalBytes > BYTE_CEILING) {
    notes.push(`poster weighs ${totalBytes} bytes, over the ${BYTE_CEILING}-byte ceiling`);
  }
  if (width > SIDE_CEILING || height > SIDE_CEILING) {
    notes.push(`poster measures ${width}x${height}, over the ${SIDE_CEILING}x${SIDE_CEILING} ceiling`);
  }
  if (width < 1 || height < 1) {
    notes.push(`poster measures ${width}x${height}, under the 1x1 floor`);
  }
  if (width !== FULL_SQUARE || height !== FULL_SQUARE) {
    notes.push(`poster measures ${width}x${height}, not the full ${FULL_SQUARE}x${FULL_SQUARE} square this entry was drawn at`);
  }
  return notes;
}

const CRC_TABLE: number[] = (() => {
  const table: number[] = [];
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) === 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table.push(c >>> 0);
  }
  return table;
})();

function crc32Of(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function walkPosterChunks(): string[] {
  const whole = readFileSync(posterUrl);
  const notes: string[] = [];
  let offset = 8;
  let chunkIndex = 0;
  let sawEnd = false;
  while (offset + 8 <= whole.length) {
    const dataLength = whole.readUInt32BE(offset);
    const chunkType = whole.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + dataLength;
    const crcEnd = dataEnd + 4;
    if (crcEnd > whole.length) {
      notes.push(`chunk ${chunkType} at byte ${offset} runs past the end of the file`);
      return notes;
    }
    if (chunkIndex === 0 && chunkType !== 'IHDR') {
      notes.push(`first chunk is ${chunkType}, not IHDR`);
    }
    const storedCrc = whole.readUInt32BE(dataEnd);
    const computedCrc = crc32Of(whole.subarray(offset + 4, dataEnd));
    if (storedCrc !== computedCrc) {
      notes.push(`chunk ${chunkType} at byte ${offset} fails its checksum`);
    }
    offset = crcEnd;
    chunkIndex += 1;
    if (chunkType === 'IEND') {
      sawEnd = true;
      break;
    }
  }
  if (!sawEnd) {
    notes.push('no IEND chunk found, so the poster looks truncated');
  } else if (offset !== whole.length) {
    notes.push(`${whole.length - offset} stray bytes sit after IEND`);
  }
  return notes;
}

const poster = readPosterHead();
for (const note of collectGateNotes(poster.totalBytes, poster.width, poster.height)) {
  console.error(`poster check: ${note}`);
}
for (const note of walkPosterChunks()) {
  console.error(`poster check: ${note}`);
}
mkdirSync(outDir, { recursive: true });
copyFileSync(posterUrl, outFile);
const placedBytes = statSync(outFile).size;
if (placedBytes !== poster.totalBytes) {
  console.error(`poster check: placed copy holds ${placedBytes} bytes, source holds ${poster.totalBytes}`);
}
console.log(`poster placed: ${poster.totalBytes} bytes, ${poster.width}x${poster.height} -> ${outFile}`);
