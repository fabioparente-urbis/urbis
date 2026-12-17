// Gera ícones PNG lisos (azul com faixa clara) sem biblioteca — só para a instalação de teste.
import fs from "node:fs"; import zlib from "node:zlib";
const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const bloco = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
for (const n of [192, 512]) {
  const linhas = [];
  for (let y = 0; y < n; y++) { const l = Buffer.alloc(1 + n * 3); for (let x = 0; x < n; x++) { const faixa = y > n * 0.62 && y < n * 0.7 && x > n * 0.2 && x < n * 0.8; l.set(faixa ? [244, 246, 251] : [31, 47, 107], 1 + x * 3); } linhas.push(l); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(n, 0); ihdr.writeUInt32BE(n, 4); ihdr[8] = 8; ihdr[9] = 2;
  fs.writeFileSync(`publico/icone-${n}.png`, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloco("IHDR", ihdr), bloco("IDAT", zlib.deflateSync(Buffer.concat(linhas))), bloco("IEND", Buffer.alloc(0))]));
}
console.log("ícones ok");
