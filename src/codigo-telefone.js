/**
 * O código de 6 dígitos da segunda etapa, mandado no telefone (mfa.js para
 * donos e funcionários, parceiro-acesso.js para o contador).
 *
 * Canais:
 *   · whatsapp — o principal: todo mundo no Zappy tem WhatsApp, e o modelo de
 *     autenticação (WHATSAPP_MODELO_CODIGO) sai mesmo fora da janela de 24 h;
 *   · sms — a reserva para quando o WhatsApp não chega (o token da Meta já
 *     venceu mais de uma vez). Só aparece com um provedor configurado
 *     (SMS_PROVEDOR); nenhum foi contratado ainda, então hoje fica desligado.
 *
 * O código é sorteado aqui e guardado SÓ como hash, amarrado ao desafio
 * (hash de "token:código"): o mesmo código não vale em outro desafio.
 */
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { comRemetente } from './envios.js';

export const MINUTOS_DO_CODIGO = 5;
export const MAX_ENVIOS = 3;
export const SEGUNDOS_ENTRE_ENVIOS = 30;
export const CANAIS = { whatsapp: 'WhatsApp', sms: 'SMS' };

export const novoCodigo = () => String(randomInt(0, 1_000_000)).padStart(6, '0');
export const hashDoCodigo = (token, codigo) => createHash('sha256').update(`${token}:${String(codigo ?? '').replace(/\D/g, '')}`).digest('hex');
export const finalDoTelefone = (t) => String(t ?? '').replace(/\D/g, '').slice(-4);

/** O código digitado confere com o hash guardado? Tempo constante. */
export function codigoConfere(token, digitado, guardado) {
  if (!guardado || !/^\d{6}$/.test(String(digitado ?? '').replace(/\D/g, ''))) return false;
  const a = Buffer.from(hashDoCodigo(token, digitado), 'hex'), b = Buffer.from(String(guardado), 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

/** O SMS só existe com provedor configurado. */
export const smsLigado = () => !!enviaSms.provedor();

/** Pode mandar de novo? (no máximo 3 envios, com 30 s entre eles) */
export function podeReenviar({ envios = 0, enviado_em = null }, agora = Date.now()) {
  if (envios >= MAX_ENVIOS) return { erro: 'limite' };
  if (enviado_em && agora - new Date(enviado_em).getTime() < SEGUNDOS_ENTRE_ENVIOS * 1000) return { erro: 'espere' };
  return { ok: true };
}

export const ERROS_DO_ENVIO = {
  limite: 'Já mandamos o código três vezes. Entre de novo com o e-mail e a senha.',
  espere: `Espere ${SEGUNDOS_ENTRE_ENVIOS} segundos para pedir outro código.`,
  canal: 'Este jeito de mandar o código não está disponível.',
  falhou: 'Não consegui mandar o código agora. Tente de novo em instantes.',
};

/**
 * SMS pelo provedor configurado. Nenhum provedor está ligado ainda: quando
 * houver contrato, a chamada dele entra aqui (e só aqui).
 */
export async function enviaSms(/* telefone, texto */) {
  return false;
}
enviaSms.provedor = () => process.env.SMS_PROVEDOR || null;

/**
 * Manda o código pelo canal. `envia` troca o envio de verdade (testes).
 * Com `casaId`, a mensagem conta no custo do WhatsApp da empresa.
 */
export async function mandaCodigo(canal, telefone, codigo, { casaId = null, envia = null } = {}) {
  if (envia) return !!(await envia(canal, telefone, codigo));
  if (canal === 'sms') {
    if (!smsLigado()) return false;
    return !!(await enviaSms(telefone, `Zappy Core: seu código é ${codigo}. Vale ${MINUTOS_DO_CODIGO} minutos. Não passe para ninguém.`));
  }
  if (canal !== 'whatsapp') return false;
  const { enviaCodigo } = await import('./whatsapp.js');
  const manda = () => enviaCodigo(telefone, codigo, MINUTOS_DO_CODIGO);
  return !!(await (casaId ? comRemetente(casaId, 'modelo', manda) : manda()));
}
