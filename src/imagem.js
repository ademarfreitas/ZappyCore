/**
 * Imagem, sem biblioteca: conferir o logo que a empresa manda e desenhar o
 * símbolo do Zappy Core em PNG.
 *
 * Por que PNG desenhado aqui: a planilha do Excel só aceita imagem de bitmap
 * de forma confiável (SVG só nas versões novas), e o símbolo são três
 * retângulos — cabe num rasterizador de trinta linhas, sem trazer uma
 * biblioteca de imagem inteira para o servidor.
 */
import { deflateSync } from 'node:zlib';

// ------------------------------------------------------------------ PNG

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (const b of buf) c = TABELA_CRC[(c ^ b) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function pedaco(tipo, dados) {
  const cab = Buffer.alloc(8);
  cab.writeUInt32BE(dados.length, 0);
  cab.write(tipo, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([cab.subarray(4), dados])), 0);
  return Buffer.concat([cab, dados, crc]);
}

/** RGBA (Uint8Array de largura × altura × 4) → arquivo PNG. */
export function codificaPng(largura, altura, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(largura, 0);
  ihdr.writeUInt32BE(altura, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8 bits, RGBA
  const linhas = Buffer.alloc((largura * 4 + 1) * altura);
  for (let y = 0; y < altura; y++) {
    linhas[y * (largura * 4 + 1)] = 0; // sem filtro
    Buffer.from(rgba.buffer, rgba.byteOffset + y * largura * 4, largura * 4).copy(linhas, y * (largura * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
    pedaco('IHDR', ihdr), pedaco('IDAT', deflateSync(linhas)), pedaco('IEND', Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------ conferir o logo

const PNG = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);

/** Largura e altura do JPEG, lidas do marcador SOF. */
function medidasJpeg(b) {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xFF) return null;
    const marca = b[i + 1];
    const tam = b.readUInt16BE(i + 2);
    // SOF0..SOF15, menos DHT (C4), JPG (C8) e DAC (CC)
    if (marca >= 0xC0 && marca <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(marca)) {
      return { altura: b.readUInt16BE(i + 5), largura: b.readUInt16BE(i + 7) };
    }
    i += 2 + tam;
  }
  return null;
}

/**
 * O que a imagem é, pelo conteúdo (nunca pela extensão ou pelo tipo que o
 * navegador disse): `{ tipo: 'png'|'jpeg', largura, altura }` ou null.
 */
export function leImagem(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24) return null;
  if (buf.subarray(0, 8).equals(PNG) && buf.toString('ascii', 12, 16) === 'IHDR') {
    return { tipo: 'png', largura: buf.readUInt32BE(16), altura: buf.readUInt32BE(20) };
  }
  if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) {
    const m = medidasJpeg(buf);
    return m ? { tipo: 'jpeg', ...m } : null;
  }
  return null;
}

// ------------------------------------------- o símbolo do Zappy Core

const MARINHO = [0x12, 0x26, 0x3F];
const MENTA = [0x3F, 0xD3, 0x9B];
const BRANCO = [0xFF, 0xFF, 0xFF];

// a mesma geometria de marca.js, na grade de 64
const dentroRet = (x, y, x0, y0, l, a, r) => {
  if (x < x0 || x > x0 + l || y < y0 || y > y0 + a) return false;
  const cx = Math.min(Math.max(x, x0 + r), x0 + l - r);
  const cy = Math.min(Math.max(y, y0 + r), y0 + a - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};
// a diagonal: (32,25) (52,25) (32,39) (12,39)
const dentroDiagonal = (x, y) => y >= 25 && y <= 39 && x >= 32 - (y - 25) * (20 / 14) && x <= 52 - (y - 25) * (20 / 14);

function corNoPonto(x, y) {
  if (!dentroRet(x, y, 0, 0, 64, 64, 15)) return null;
  if (dentroRet(x, y, 12, 12, 40, 10, 3) || dentroRet(x, y, 12, 42, 40, 10, 3)) return BRANCO;
  if (dentroDiagonal(x, y)) return MENTA;
  return MARINHO;
}

const CACHE = new Map();

/** O ícone (quadrado marinho, Z branco e menta) em PNG, com borda suavizada. */
export function iconeZappyPng(tamanho = 128) {
  if (CACHE.has(tamanho)) return CACHE.get(tamanho);
  const rgba = new Uint8Array(tamanho * tamanho * 4);
  const S = 4; // 4 × 4 amostras por pixel
  for (let py = 0; py < tamanho; py++) {
    for (let px = 0; px < tamanho; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const c = corNoPonto(((px + (sx + 0.5) / S) / tamanho) * 64, ((py + (sy + 0.5) / S) / tamanho) * 64);
          if (c) { r += c[0]; g += c[1]; b += c[2]; a++; }
        }
      }
      const i = (py * tamanho + px) * 4;
      if (a) { rgba[i] = r / a; rgba[i + 1] = g / a; rgba[i + 2] = b / a; rgba[i + 3] = (a / (S * S)) * 255; }
    }
  }
  const png = codificaPng(tamanho, tamanho, rgba);
  CACHE.set(tamanho, png);
  return png;
}
