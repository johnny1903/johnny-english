// Vẽ icon PNG (micro trắng trên nền xanh) cho màn hình chính điện thoại.
import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';

function segment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

// Toạ độ theo khung 512 giống icon.svg
const white = (x, y) =>
  segment(x, y, 256, 164, 256, 244) <= 60 ||
  (y >= 244 && Math.abs(Math.hypot(x - 256, y - 244) - 112) <= 17) ||
  segment(x, y, 256, 356, 256, 408) <= 17 ||
  segment(x, y, 200, 408, 312, 408) <= 17;

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

for (const size of [180, 512]) {
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let hits = 0;
      for (const ox of [0.25, 0.75]) for (const oy of [0.25, 0.75]) if (white(((x + ox) * 512) / size, ((y + oy) * 512) / size)) hits++;
      const mix = hits / 4;
      [0x17, 0x46, 0xa2].forEach((c, i) => (raw[y * (size * 3 + 1) + 1 + x * 3 + i] = Math.round(c + (255 - c) * mix)));
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  writeFileSync(new URL(`../web/icons/icon-${size}.png`, import.meta.url), png);
}
console.log('Đã tạo icon.');
