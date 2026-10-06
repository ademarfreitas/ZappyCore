/**
 * Verificação em duas etapas (TOTP, RFC 6238): o código de 6 dígitos que muda
 * a cada 30 segundos no Google Authenticator, Microsoft Authenticator, Authy…
 *
 * Sem dependência: HMAC-SHA1 do crypto do Node. O segredo (20 bytes) fica
 * CIFRADO no banco (cifra.js); aceita o código da janela atual e de uma
 * janela antes/depois (relógio do celular um pouco fora), e o mesmo código
 * não vale duas vezes (`ultimoPasso`).
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32(buf) {
  let bits = 0, valor = 0, out = '';
  for (const b of buf) {
    valor = (valor << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(valor >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(valor << (5 - bits)) & 31];
  return out;
}

export function deBase32(txt) {
  const s = String(txt ?? '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, valor = 0;
  const out = [];
  for (const ch of s) {
    valor = (valor << 5) | B32.indexOf(ch); bits += 5;
    if (bits >= 8) { out.push((valor >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export const novoSegredo = () => base32(randomBytes(20));

/** O código de um passo (30 s). */
export function codigo(segredo, passo) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(passo));
  const h = createHmac('sha1', deBase32(segredo)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, '0');
}

export const passoDe = (ms = Date.now()) => Math.floor(ms / 30000);

/**
 * Confere o código. Devolve o passo aceito (para gravar e não aceitar de novo)
 * ou null. `ultimoPasso`: o último passo já usado por esta pessoa.
 */
export function confere(segredo, digitado, { agora = Date.now(), ultimoPasso = null, janela = 1 } = {}) {
  const d = String(digitado ?? '').replace(/\D/g, '');
  if (!segredo || d.length !== 6) return null;
  const atual = passoDe(agora);
  for (let k = -janela; k <= janela; k++) {
    const p = atual + k;
    if (ultimoPasso !== null && p <= ultimoPasso) continue;
    const esperado = Buffer.from(codigo(segredo, p));
    if (timingSafeEqual(esperado, Buffer.from(d))) return p;
  }
  return null;
}

/** O endereço que o app autenticador lê pelo QR Code. */
export function urlDoApp(segredo, { conta, emissor = 'Zappy Core' }) {
  const rot = encodeURIComponent(`${emissor}:${conta}`);
  return `otpauth://totp/${rot}?secret=${segredo}&issuer=${encodeURIComponent(emissor)}&algorithm=SHA1&digits=6&period=30`;
}
