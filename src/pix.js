/**
 * Pix da fatura: o "copia e cola" (BR Code, padrão EMV do Banco Central) e o
 * QR Code dele, gerados aqui, sem banco nem intermediário no meio.
 *
 * É Pix ESTÁTICO: o dinheiro cai direto na chave da empresa, com valor e
 * identificador da fatura já preenchidos. A baixa continua sendo o "Receber"
 * de sempre — a conciliação automática (Pix dinâmico com aviso de pagamento)
 * precisa de um PSP e é a fase 2.
 *
 * Um campo errado aqui não dá erro: dá um QR que o app do banco recusa, na
 * frente do cliente. Por isso cada campo é validado e o teste confere o CRC
 * contra um exemplo conhecido.
 */
import qrcode from 'qrcode-generator';
import { documentoValido } from './empresa.js';

const so = (t) => String(t ?? '').replace(/\D/g, '');
const EVP = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]{1,64}@[^\s@.]+(\.[^\s@.]+)+$/;

/**
 * Qual chave é, e como ela vai no QR. Devolve `{ tipo, chave }` ou null.
 *   "123.456.789-09" → CPF · "12.345.678/0001-90" → CNPJ ·
 *   "+55 11 99999-8888" → celular · "a@b.com" → e-mail · uuid → aleatória
 * Onze dígitos sem "+" podem ser CPF ou celular: CPF válido vence; o resto
 * precisa do "+55" ou dos parênteses do DDD para ser lido como celular.
 */
export function chavePix(texto) {
  const t = String(texto ?? '').trim();
  if (!t) return null;
  if (t.includes('@')) {
    const e = t.toLowerCase();
    return EMAIL.test(e) && e.length <= 77 ? { tipo: 'email', chave: e } : null;
  }
  if (EVP.test(t)) return { tipo: 'aleatoria', chave: t.toLowerCase() };
  const d = so(t);
  const pareceCelular = t.startsWith('+') || /\(\d{2}\)/.test(t);
  if (!pareceCelular && d.length === 14 && documentoValido(d)) return { tipo: 'cnpj', chave: d };
  if (!pareceCelular && d.length === 11 && documentoValido(d)) return { tipo: 'cpf', chave: d };
  const cel = d.startsWith('55') && d.length === 13 ? d : d.length === 11 ? `55${d}` : null;
  if (cel && /^55[1-9][1-9]9\d{8}$/.test(cel)) return { tipo: 'celular', chave: `+${cel}` };
  return null;
}

export const ROTULO_CHAVE = { cpf: 'CPF', cnpj: 'CNPJ', celular: 'celular', email: 'e-mail', aleatoria: 'chave aleatória' };

/** Nome e cidade no QR: sem acento, só letras, números e espaço, no tamanho do padrão. */
function textoPix(t, max) {
  return String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, max).trim();
}

const campo = (id, valor) => `${id}${String(valor.length).padStart(2, '0')}${valor}`;

/** CRC16-CCITT (polinômio 0x1021, início 0xFFFF), como pede o BR Code. */
export function crc16(texto) {
  let crc = 0xffff;
  for (const b of Buffer.from(texto, 'utf8')) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * O "copia e cola". `txid` identifica a fatura no extrato do banco (até 25
 * letras e números). Devolve `{ ok, payload }` ou `{ ok: false, erro }`.
 */
export function payloadPix({ chave, nome, cidade, valor, txid }) {
  const k = chavePix(chave);
  if (!k) return { ok: false, erro: 'chave Pix inválida' };
  const n = textoPix(nome, 25) || 'RECEBEDOR';
  const c = textoPix(cidade, 15) || 'BRASIL';
  const v = Number(valor);
  if (!(v > 0) || v > 99_999_999) return { ok: false, erro: 'valor inválido' };
  const id = String(txid ?? '').replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***';
  const conta = campo('00', 'br.gov.bcb.pix') + campo('01', k.chave);
  const semCrc = campo('00', '01')
    + campo('26', conta)
    + campo('52', '0000')
    + campo('53', '986')
    + campo('54', v.toFixed(2))
    + campo('58', 'BR')
    + campo('59', n)
    + campo('60', c)
    + campo('62', campo('05', id))
    + '6304';
  return { ok: true, payload: semCrc + crc16(semCrc), tipo: k.tipo };
}

/**
 * O QR Code em SVG (vetor: nítido em qualquer tela e na impressão). Nível de
 * correção M, borda de 4 módulos como pede a norma. Um <path> só, sem script.
 */
export function qrSvg(texto, { tamanho = 240 } = {}) {
  const q = qrcode(0, 'M');
  q.addData(texto, 'Byte');
  q.make();
  const n = q.getModuleCount();
  const borda = 4;
  const lado = n + borda * 2;
  let d = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + borda} ${y + borda}h1v1h-1z`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}" width="${tamanho}" height="${tamanho}" shape-rendering="crispEdges" role="img" aria-label="QR Code do Pix"><rect width="${lado}" height="${lado}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
