#!/usr/bin/env node
// Crops a PNG with Node built-ins only (zlib): decode, cut a rectangle, encode.
// The side-panel shots from bin/ui-snapshots.js carry a grey margin to the
// right of the 380 px panel (headless Chrome's minimum window width); the site
// needs the panel alone. Handles what Chrome writes: 8-bit, non-interlaced,
// greyscale, RGB or RGBA (with or without alpha).
//
//   node bin/png-crop.js <in.png> <out.png> <width> [height] [x] [y]
const fs = require('fs');
const zlib = require('zlib');

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CHANNELS = { 0: 1, 2: 3, 4: 2, 6: 4 };

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function decodePng(buf) {
  if (!buf.subarray(0, 8).equals(SIGNATURE)) throw new Error('png-crop: not a PNG file');
  let pos = 8;
  let ihdr;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') ihdr = { width: data.readUInt32BE(0), height: data.readUInt32BE(4), depth: data[8], colorType: data[9], interlace: data[12] };
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (!ihdr) throw new Error('png-crop: no IHDR');
  const ch = CHANNELS[ihdr.colorType];
  if (ihdr.depth !== 8 || !ch || ihdr.interlace) throw new Error('png-crop: only 8-bit, non-interlaced grey/RGB/RGBA PNGs');
  const bpp = ch;
  const stride = ihdr.width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const px = Buffer.alloc(stride * ihdr.height);
  for (let y = 0; y < ihdr.height; y++) {
    const f = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const out = px.subarray(y * stride, (y + 1) * stride);
    const prev = y ? px.subarray((y - 1) * stride, y * stride) : null;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? out[i - bpp] : 0;
      const b = prev ? prev[i] : 0;
      const c = prev && i >= bpp ? prev[i - bpp] : 0;
      let v = line[i];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (f !== 0) throw new Error(`png-crop: unknown filter ${f}`);
      out[i] = v & 0xff;
    }
  }
  return { width: ihdr.width, height: ihdr.height, colorType: ihdr.colorType, channels: ch, pixels: px };
}

// Filter "Up" on every row but the first: small and simple, and screenshots
// (flat colour, repeated rows) compress well with it.
function encodePng({ width, height, colorType, channels, pixels }) {
  const stride = width * channels;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = pixels.subarray(y * stride, (y + 1) * stride);
    const o = y * (stride + 1);
    if (!y) {
      raw[o] = 0;
      row.copy(raw, o + 1);
      continue;
    }
    raw[o] = 2;
    const prev = pixels.subarray((y - 1) * stride, y * stride);
    for (let i = 0; i < stride; i++) raw[o + 1 + i] = (row[i] - prev[i]) & 0xff;
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  return Buffer.concat([SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

function cropPng(buf, { x = 0, y = 0, width, height }) {
  const img = decodePng(buf);
  width = width || img.width - x;
  height = height || img.height - y;
  if (x < 0 || y < 0 || width < 1 || height < 1 || x + width > img.width || y + height > img.height) {
    throw new Error(`png-crop: ${width}x${height} at ${x},${y} is outside the ${img.width}x${img.height} image`);
  }
  const ch = img.channels;
  const pixels = Buffer.alloc(width * height * ch);
  for (let r = 0; r < height; r++) img.pixels.copy(pixels, r * width * ch, ((y + r) * img.width + x) * ch, ((y + r) * img.width + x + width) * ch);
  return encodePng({ width, height, colorType: img.colorType, channels: ch, pixels });
}

module.exports = { cropPng, decodePng, encodePng, crc32 };

if (require.main === module) {
  const [inFile, outFile, w, h, x, y] = process.argv.slice(2);
  if (!inFile || !outFile || !w) {
    console.error('usage: node bin/png-crop.js <in.png> <out.png> <width> [height] [x] [y]');
    process.exit(2);
  }
  try {
    fs.writeFileSync(outFile, cropPng(fs.readFileSync(inFile), { width: Number(w), height: h ? Number(h) : undefined, x: Number(x || 0), y: Number(y || 0) }));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
