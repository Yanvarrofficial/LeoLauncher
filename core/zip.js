'use strict';
// Достаёт один маленький файл из jar, не распаковывая остальное.
const fs = require('fs'), zlib = require('zlib');

module.exports = function read(file, name, max = 1 << 20) {
  const f = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(f).size, n = Math.min(size, 65557), b = Buffer.alloc(n);
    fs.readSync(f, b, 0, n, size - n);
    let e = n - 22; while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--;
    if (e < 0) return null;
    const len = b.readUInt32LE(e + 12), at = b.readUInt32LE(e + 16);
    if (len > 32 << 20 || at + len > size) return null;
    const c = Buffer.alloc(len); fs.readSync(f, c, 0, len, at);
    for (let i = 0; i + 46 <= len && c.readUInt32LE(i) === 0x02014b50;) {
      const nl = c.readUInt16LE(i + 28), xl = c.readUInt16LE(i + 30), cl = c.readUInt16LE(i + 32);
      if (c.toString('utf8', i + 46, i + 46 + nl) === name) {
        const how = c.readUInt16LE(i + 10), cs = c.readUInt32LE(i + 20), us = c.readUInt32LE(i + 24), lo = c.readUInt32LE(i + 42);
        if (cs > max || us > max) return null;
        const h = Buffer.alloc(30); fs.readSync(f, h, 0, 30, lo);
        const d = Buffer.alloc(cs); fs.readSync(f, d, 0, cs, lo + 30 + h.readUInt16LE(26) + h.readUInt16LE(28));
        return how === 0 ? d : how === 8 ? zlib.inflateRawSync(d, { maxOutputLength: max }) : null;
      }
      i += 46 + nl + xl + cl;
    }
    return null;
  } catch { return null; } finally { fs.closeSync(f); }
};
