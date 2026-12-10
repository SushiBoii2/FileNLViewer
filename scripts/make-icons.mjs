// Generates the Tauri icon set from a tiny vector-style drawing.
// Run with: npm run icons
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'src-tauri/icons');
mkdirSync(outDir, { recursive: true });

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let crc = -1;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ -1) >>> 0;
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const ihdr = pngChunk('IHDR', header);
  const idat = pngChunk('IDAT', deflateSync(raw, { level: 9 }));
  const iend = pngChunk('IEND', Buffer.alloc(0));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ihdr, idat, iend]);
}

function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function drawMaster(size) {
  const scale = 4;
  const s = size * scale;
  const buffer = Buffer.alloc(s * s * 4);

  const radius = s * 0.215;
  const inset = s * 0.035;

  const insideRounded = (x, y, left, top, right, bottom, r) => {
    if (x < left || y < top || x > right || y > bottom) return false;
    const cx = Math.min(Math.max(x, left + r), right - r);
    const cy = Math.min(Math.max(y, top + r), bottom - r);
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  };

  const circles = [
    { x: 0.275, y: 0.4, r: 0.095, tone: 1 },
    { x: 0.735, y: 0.33, r: 0.082, tone: 0.82 },
    { x: 0.56, y: 0.735, r: 0.082, tone: 0.7 },
  ];
  const edges = [
    [0, 1],
    [0, 2],
    [1, 2],
  ];

  for (let y = 0; y < s; y += 1) {
    for (let x = 0; x < s; x += 1) {
      const i = (y * s + x) * 4;
      const u = x / s;
      const v = y / s;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;

      if (insideRounded(u, v, inset, inset, 1 - inset, 1 - inset, radius / s)) {
        const gradient = 1 - v * 0.45;
        r = Math.round(24 * gradient);
        g = Math.round(24 * gradient);
        b = Math.round(27 * gradient);
        a = 255;
        // Border
        const borderDistance = Math.min(
          Math.abs(u - inset),
          Math.abs(v - inset),
          Math.abs(1 - inset - u),
          Math.abs(1 - inset - v),
        );
        if (borderDistance < 0.006) {
          r = 54;
          g = 54;
          b = 60;
        }
      }

      // Edges
      for (const [from, to] of edges) {
        const A = circles[from];
        const B = circles[to];
        const distance = distanceToSegment(u, v, A.x, A.y, B.x, B.y);
        if (distance < 0.017 && insideRounded(u, v, inset, inset, 1 - inset, 1 - inset, radius / s)) {
          const t = 0.55;
          r = Math.round(r * (1 - t) + 148 * t);
          g = Math.round(g * (1 - t) + 148 * t);
          b = Math.round(b * (1 - t) + 154 * t);
        }
      }

      // Nodes
      for (const circle of circles) {
        const distance = Math.hypot(u - circle.x, v - circle.y);
        if (distance < circle.r) {
          const tone = 214 * circle.tone + 26;
          r = Math.round(tone);
          g = Math.round(tone);
          b = Math.round(Math.min(255, tone + 6));
          a = 255;
        }
      }

      buffer[i] = r;
      buffer[i + 1] = g;
      buffer[i + 2] = b;
      buffer[i + 3] = a;
    }
  }

  // Box-filter downsample for clean antialiased edges.
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < scale; sy += 1) {
        for (let sx = 0; sx < scale; sx += 1) {
          const i = ((y * scale + sy) * s + (x * scale + sx)) * 4;
          r += buffer[i];
          g += buffer[i + 1];
          b += buffer[i + 2];
          a += buffer[i + 3];
        }
      }
      const count = scale * scale;
      const o = (y * size + x) * 4;
      out[o] = Math.round(r / count);
      out[o + 1] = Math.round(g / count);
      out[o + 2] = Math.round(b / count);
      out[o + 3] = Math.round(a / count);
    }
  }
  return out;
}

function makeIcon(size) {
  return encodePng(size, size, drawMaster(size));
}

function makeIco(png) {
  const header = Buffer.alloc(6 + 16);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header[6] = 0;
  header[7] = 0;
  header[8] = 0;
  header[9] = 0;
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(22, 18);
  return Buffer.concat([header, png]);
}

const png32 = makeIcon(32);
const png128 = makeIcon(128);
const png256 = makeIcon(256);
const png512 = makeIcon(512);

writeFileSync(resolve(outDir, '32x32.png'), png32);
writeFileSync(resolve(outDir, '128x128.png'), png128);
writeFileSync(resolve(outDir, '128x128@2x.png'), png256);
writeFileSync(resolve(outDir, 'icon.png'), png512);
writeFileSync(resolve(outDir, 'icon.ico'), makeIco(png256));

console.log('Wrote src-tauri/icons (32, 128, 256, 512, ico)');
