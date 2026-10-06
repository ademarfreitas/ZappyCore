/**
 * Cifra da descrição livre.
 *
 * SEGURANCA.md: valor, data e categoria ficam em claro (o produto soma e agrupa
 * por eles); a descrição livre é o que mais machuca num vazamento e o que menos
 * serve para conta — então vai cifrada na aplicação. Um dump do banco entrega
 * "R$ 1.200, estrutura, dia 10", não "aluguel da sala da Rua X".
 *
 * AES-256-GCM: além de esconder, detecta adulteração. Formato gravado:
 * iv (12 bytes) · etiqueta (16) · texto cifrado.
 *
 * Chaves versionadas no ambiente: DESCRICAO_CHAVE_1, DESCRICAO_CHAVE_2… (32
 * bytes em base64). Cifra sempre com a maior; decifra com a que a linha diz
 * (`descricao_chave`). Trocar de chave = criar a próxima versão; as linhas
 * antigas continuam legíveis enquanto a chave antiga existir.
 *
 * Sem chave nenhuma, `cifra` devolve null e a descrição simplesmente não é
 * guardada — nunca cai para texto em claro.
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

function chaves() {
  const m = new Map();
  for (const [k, v] of Object.entries(process.env)) {
    const x = k.match(/^DESCRICAO_CHAVE_(\d+)$/);
    if (!x || !v) continue;
    const b = Buffer.from(v, 'base64');
    if (b.length === 32) m.set(Number(x[1]), b);
  }
  return m;
}

export function versaoAtual() {
  const vs = [...chaves().keys()];
  return vs.length ? Math.max(...vs) : null;
}

/** { dado: Buffer, versao } ou null quando não há chave ou texto. `max`: corte do texto. */
export function cifra(texto, max = 200) {
  const t = String(texto ?? '').trim();
  const versao = versaoAtual();
  if (!t || versao === null) return null;
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', chaves().get(versao), iv);
  const corpo = Buffer.concat([c.update(t.slice(0, max), 'utf8'), c.final()]);
  return { dado: Buffer.concat([iv, c.getAuthTag(), corpo]), versao };
}

/** Texto, ou null se a chave daquela versão não estiver disponível ou o dado foi mexido. */
export function decifra(dado, versao) {
  if (!dado || versao === null || versao === undefined) return null;
  const chave = chaves().get(Number(versao));
  if (!chave) return null;
  try {
    const b = Buffer.isBuffer(dado) ? dado : Buffer.from(dado);
    const d = createDecipheriv('aes-256-gcm', chave, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}
