// QR encoder for matchday poster URLs. Byte mode, error correction M.

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function mul(a, b) {
  return a && b ? EXP[LOG[a] + LOG[b]] : 0;
}

function rsGenerator(ec) {
  let poly = [1];
  for (let i = 0; i < ec; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= mul(poly[j], EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ec) {
  const gen = rsGenerator(ec);
  const res = data.concat(new Array(ec).fill(0));
  for (let i = 0; i < data.length; i++) {
    const factor = res[i];
    if (!factor) continue;
    for (let j = 0; j < gen.length; j++) res[i + j] ^= mul(gen[j], factor);
  }
  return res.slice(data.length);
}

// version: size, data codewords, EC per block, group1 blocks, group1 data, group2 blocks, group2 data, alignment centres
const VERSIONS = {
  1: { size: 21, data: 16, ec: 10, g1: 1, d1: 16, g2: 0, d2: 0, align: [] },
  2: { size: 25, data: 28, ec: 16, g1: 1, d1: 28, g2: 0, d2: 0, align: [6, 18] },
  3: { size: 29, data: 44, ec: 26, g1: 1, d1: 44, g2: 0, d2: 0, align: [6, 22] },
  4: { size: 33, data: 64, ec: 18, g1: 2, d1: 32, g2: 0, d2: 0, align: [6, 26] },
  5: { size: 37, data: 86, ec: 24, g1: 2, d1: 43, g2: 0, d2: 0, align: [6, 30] },
  6: { size: 41, data: 108, ec: 16, g1: 4, d1: 27, g2: 0, d2: 0, align: [6, 34] },
  7: { size: 45, data: 124, ec: 18, g1: 4, d1: 31, g2: 0, d2: 0, align: [6, 22, 38] },
  8: { size: 49, data: 154, ec: 22, g1: 2, d1: 38, g2: 2, d2: 39, align: [6, 24, 42] },
  9: { size: 53, data: 182, ec: 22, g1: 3, d1: 36, g2: 2, d2: 37, align: [6, 26, 46] },
  10: { size: 57, data: 216, ec: 26, g1: 4, d1: 43, g2: 1, d2: 44, align: [6, 28, 50] },
};

function chooseVersion(len) {
  for (let v = 1; v <= 10; v++) {
    if (len + 2 <= VERSIONS[v].data) return v;
  }
  return 10;
}

function bitsToBytes(bits) {
  const out = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | (bits[i + j] || 0);
    out.push(b);
  }
  return out;
}

function encodeBlocks(text, version) {
  const spec = VERSIONS[version];
  const bytes = [...new TextEncoder().encode(text)].slice(0, spec.data - 2);
  const bits = [0, 1, 0, 0];
  const lenBits = version < 10 ? 8 : 16;
  for (let i = lenBits - 1; i >= 0; i--) bits.push((bytes.length >> i) & 1);
  for (const b of bytes) for (let i = 7; i >= 0; i--) bits.push((b >> i) & 1);
  const cap = spec.data * 8;
  for (let i = 0; i < 4 && bits.length < cap; i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const data = bitsToBytes(bits);
  const pad = [0xec, 0x11];
  let p = 0;
  while (data.length < spec.data) data.push(pad[p++ % 2]);

  const blocks = [];
  let offset = 0;
  for (let i = 0; i < spec.g1; i++) {
    const chunk = data.slice(offset, offset + spec.d1);
    offset += spec.d1;
    blocks.push({ data: chunk, ec: rsEncode(chunk, spec.ec) });
  }
  for (let i = 0; i < spec.g2; i++) {
    const chunk = data.slice(offset, offset + spec.d2);
    offset += spec.d2;
    blocks.push({ data: chunk, ec: rsEncode(chunk, spec.ec) });
  }
  const out = [];
  const maxData = Math.max(spec.d1, spec.d2);
  for (let i = 0; i < maxData; i++) for (const b of blocks) if (i < b.data.length) out.push(b.data[i]);
  for (let i = 0; i < spec.ec; i++) for (const b of blocks) out.push(b.ec[i]);
  return out;
}

function placeFinder(mod, reserved, x, y) {
  for (let dy = -1; dy <= 7; dy++) {
    for (let dx = -1; dx <= 7; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= mod.length || yy >= mod.length) continue;
      reserved[yy][xx] = 1;
      const on = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6 && (dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4));
      if (dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6) mod[yy][xx] = on ? 1 : 0;
      else mod[yy][xx] = 0;
    }
  }
}

function placeAlign(mod, reserved, cx, cy) {
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      reserved[cy + dy][cx + dx] = 1;
      mod[cy + dy][cx + dx] = Math.max(Math.abs(dx), Math.abs(dy)) !== 1 ? 1 : 0;
    }
  }
}

function maskFn(id, x, y) {
  switch (id) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
    case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    default: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
  }
}

function formatBits(mask) {
  const data = (0b00 << 3) | mask;
  let d = data << 10;
  for (let i = 14; i >= 10; i--) if ((d >> i) & 1) d ^= 0x537 << (i - 10);
  return ((data << 10) | (d & 0x3ff)) ^ 0x5412;
}

function versionBits(version) {
  let d = version << 12;
  for (let i = 17; i >= 12; i--) if ((d >> i) & 1) d ^= 0x1f25 << (i - 12);
  return (version << 12) | (d & 0xfff);
}

export function qrMatrix(text) {
  const version = chooseVersion(new TextEncoder().encode(String(text || '')).length);
  const spec = VERSIONS[version];
  const size = spec.size;
  const mod = Array.from({ length: size }, () => Array(size).fill(0));
  const reserved = Array.from({ length: size }, () => Array(size).fill(0));
  placeFinder(mod, reserved, 0, 0);
  placeFinder(mod, reserved, size - 7, 0);
  placeFinder(mod, reserved, 0, size - 7);
  for (let i = 8; i < size - 8; i++) {
    reserved[6][i] = reserved[i][6] = 1;
    mod[6][i] = mod[i][6] = i % 2 === 0 ? 1 : 0;
  }
  reserved[size - 8][8] = 1;
  mod[size - 8][8] = 1;
  if (spec.align.length) {
    for (const a of spec.align) {
      for (const b of spec.align) {
        if ((a === 6 && b === 6) || (a === 6 && b === spec.align[spec.align.length - 1] && false)) continue;
        if (reserved[b] && reserved[b][a] && (a < 9 && b < 9)) continue;
        if (a < 9 && b < 9) continue;
        if (a < 9 && b > size - 10) continue;
        if (a > size - 10 && b < 9) continue;
        placeAlign(mod, reserved, a, b);
      }
    }
  }
  for (let i = 0; i < 9; i++) {
    reserved[8][i] = reserved[i][8] = 1;
    if (i < 8) {
      reserved[8][size - 1 - i] = 1;
      reserved[size - 1 - i][8] = 1;
    }
  }
  reserved[8][8] = 1;
  reserved[8][size - 8] = 1;
  if (version >= 7) {
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 3; j++) {
        reserved[i][size - 11 + j] = 1;
        reserved[size - 11 + j][i] = 1;
      }
    }
  }
  const data = encodeBlocks(String(text || ''), version);
  const bits = [];
  for (const b of data) for (let i = 7; i >= 0; i--) bits.push((b >> i) & 1);
  let k = 0, dir = -1, y = size - 1;
  for (let x = size - 1; x > 0; x -= 2) {
    if (x === 6) x--;
    for (;;) {
      for (let dx = 0; dx < 2; dx++) {
        const xx = x - dx;
        if (!reserved[y][xx]) mod[y][xx] = bits[k++] || 0;
      }
      y += dir;
      if (y < 0 || y >= size) { y -= dir; dir = -dir; break; }
    }
  }
  let best = 0, bestScore = Infinity, bestMod = null;
  for (let mask = 0; mask < 8; mask++) {
    const copy = mod.map(row => row.slice());
    for (let yy = 0; yy < size; yy++) {
      for (let xx = 0; xx < size; xx++) {
        if (!reserved[yy][xx] && maskFn(mask, xx, yy)) copy[yy][xx] ^= 1;
      }
    }
    const fmt = formatBits(mask);
    const put = (x, y, bit) => { copy[y][x] = bit; };
    for (let i = 0; i <= 5; i++) put(8, i, (fmt >> i) & 1);
    put(8, 7, (fmt >> 6) & 1);
    put(8, 8, (fmt >> 7) & 1);
    put(7, 8, (fmt >> 8) & 1);
    for (let i = 9; i < 15; i++) put(14 - i, 8, (fmt >> i) & 1);
    for (let i = 0; i < 8; i++) put(size - 1 - i, 8, (fmt >> i) & 1);
    for (let i = 8; i < 15; i++) put(8, size - 15 + i, (fmt >> i) & 1);
    put(8, size - 8, 1);
    if (version >= 7) {
      const vb = versionBits(version);
      for (let i = 0; i < 18; i++) {
        const bit = (vb >> i) & 1;
        copy[Math.floor(i / 3)][size - 11 + (i % 3)] = bit;
        copy[size - 11 + (i % 3)][Math.floor(i / 3)] = bit;
      }
    }
    let dark = 0;
    for (const row of copy) for (const cell of row) dark += cell;
    const score = Math.abs(dark * 100 / (size * size) - 50);
    if (score < bestScore) { bestScore = score; best = mask; bestMod = copy; }
  }
  return bestMod;
}

export function qrSvg(text, sizePx) {
  const mod = qrMatrix(text);
  const n = mod.length;
  const dim = sizePx || 280;
  const cells = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) if (mod[y][x]) cells.push(`<rect x="${x}" y="${y}" width="1" height="1"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 ${n + 4} ${n + 4}" width="${dim}" height="${dim}" role="img" aria-label="Matchday check-in QR code"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><g fill="#000D52">${cells.join('')}</g></svg>`;
}
