/**
 * Maquininha integrada ao PDV (TEF por API) e Pix com confirmação automática.
 *
 * O PDV manda o valor para a maquininha; o cliente passa o cartão; a
 * aprovação volta sozinha, com bandeira, autorização e final do cartão — sem
 * o operador digitar nada. No Pix, o QR é dinâmico (do provedor) e a venda
 * conclui quando o pagamento cai.
 *
 * Provedores (a mesma interface):
 *   · simulada     — para testes, sandbox e demonstração: aprova em ~3 s;
 *                    valor terminado em ,13 é recusado ("cartão recusado").
 *   · mercadopago  — Mercado Pago Point (maquininha em "modo PDV") pela
 *                    Integration API, e Pix pela API de pagamentos. Cada
 *                    empresa usa o próprio access token (cifrado no banco).
 *
 * Endereços do Mercado Pago (MERCADOPAGO_API troca a base, para o simulador):
 *   POST   /point/integration-api/devices/{device}/payment-intents
 *   GET    /point/integration-api/payment-intents/{id}
 *   DELETE /point/integration-api/devices/{device}/payment-intents/{id}
 *   GET    /point/integration-api/devices · PATCH …/devices/{id} {operating_mode:'PDV'}
 *   POST   /v1/payments (pix) · GET /v1/payments/{id} · PUT /v1/payments/{id} {status:'cancelled'}
 *
 * Stone, PagBank, Cielo e Getnet integram por app no próprio terminal (SDK),
 * não por API aberta — ficam para quando houver o app Android do Zappy.
 */
import { randomUUID, randomInt } from 'node:crypto';
import { consulta } from '../banco.js';
import { cifra, decifra } from '../cifra.js';
import { payloadPix, qrSvg } from '../pix.js';

export const PROVEDORES = {
  nenhum: 'Sem integração (o operador digita a bandeira e a autorização)',
  simulada: 'Maquininha simulada (teste e demonstração)',
  mercadopago: 'Mercado Pago Point + Pix',
};
const ESTADOS_FINAIS = new Set(['aprovado', 'recusado', 'cancelado', 'erro']);
const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
const base = () => (process.env.MERCADOPAGO_API || 'https://api.mercadopago.com').replace(/\/+$/, '');

/** A bandeira do Mercado Pago na nossa lista (visa, master, elo, amex, hiper, outra). */
export function bandeiraDoMp(id) {
  const s = String(id ?? '').toLowerCase().replace(/^deb/, '');
  if (s.startsWith('visa')) return 'visa';
  if (s.startsWith('master')) return 'master';
  if (s.startsWith('elo')) return 'elo';
  if (s.startsWith('amex')) return 'amex';
  if (s.startsWith('hiper')) return 'hiper';
  return s ? 'outra' : null;
}

/** O estado do Mercado Pago em português (intenção de pagamento + pagamento). Pura. */
export function estadoDoMp(intencao, pagamento) {
  const st = String(intencao?.state ?? '').toUpperCase();
  if (pagamento?.status === 'approved') return { estado: 'aprovado' };
  if (pagamento?.status === 'rejected') return { estado: 'recusado', motivo: motivoMp(pagamento.status_detail) };
  if (['CANCELED', 'ABANDONED'].includes(st)) return { estado: 'cancelado', motivo: st === 'ABANDONED' ? 'Ninguém passou o cartão a tempo.' : 'Cancelada na maquininha.' };
  if (st === 'ERROR') return { estado: 'erro', motivo: 'A maquininha deu erro. Tente de novo.' };
  return { estado: 'aguardando', etapa: st === 'ON_TERMINAL' ? 'Na maquininha: peça para passar ou aproximar o cartão.' : st === 'PROCESSING' ? 'Processando…' : 'Mandando para a maquininha…' };
}
const motivoMp = (d) => ({
  cc_rejected_insufficient_amount: 'Saldo ou limite insuficiente.', cc_rejected_bad_filled_security_code: 'Código de segurança errado.',
  cc_rejected_call_for_authorize: 'O banco pede autorização: o cliente precisa ligar para o banco.', cc_rejected_card_disabled: 'Cartão bloqueado.',
  cc_rejected_high_risk: 'Recusado pela análise de risco.', cc_rejected_max_attempts: 'Tentativas demais com esse cartão.',
}[d] ?? 'Cartão recusado.');

// ------------------------------------------------------------------ configuração

/** O que a tela mostra (nunca o token). */
export function resumoMaquininha(cfg) {
  const m = cfg?.maquininha ?? {};
  const provedor = PROVEDORES[m.provedor] ? m.provedor : 'nenhum';
  return { provedor, deviceId: m.deviceId ?? null, temToken: !!m.token, integrada: provedor === 'simulada' || (provedor === 'mercadopago' && !!m.token && !!m.deviceId),
    pixIntegrado: provedor === 'simulada' || (provedor === 'mercadopago' && !!m.token) };
}

/** Grava provedor, maquininha e (se veio) o token, cifrado. Token em branco mantém o atual. */
export async function salvaMaquininha(casaId, { provedor, deviceId = null, token = null, pixEmail = null }) {
  if (!PROVEDORES[provedor]) return { erro: 'Escolha o provedor.' };
  const atual = (await consulta('SELECT pdv_config FROM casa WHERE id = $1', [casaId])).rows[0]?.pdv_config ?? {};
  const m = { ...(atual.maquininha ?? {}), provedor, deviceId: deviceId ? String(deviceId).trim().slice(0, 80) : null, pixEmail: pixEmail ? String(pixEmail).trim().slice(0, 120) : (atual.maquininha?.pixEmail ?? null) };
  const t = String(token ?? '').trim();
  if (t) {
    if (!/^(APP_USR|TEST)-[A-Za-z0-9-]{20,190}$/.test(t)) return { erro: 'Esse não parece um access token do Mercado Pago (começa com APP_USR- ou TEST-).' };
    const c = cifra(t, 200);
    if (!c) return { erro: 'O servidor está sem a chave de cifra: não dá para guardar o token com segurança.' };
    m.token = { dado: c.dado.toString('base64'), versao: c.versao };
  }
  if (provedor !== 'mercadopago') { delete m.token; m.deviceId = null; }
  await consulta(`UPDATE casa SET pdv_config = jsonb_set(pdv_config, '{maquininha}', $2::jsonb) WHERE id = $1`, [casaId, JSON.stringify(m)]);
  return { ok: true };
}

function tokenDe(cfg) {
  const t = cfg?.maquininha?.token;
  return t ? decifra(Buffer.from(t.dado, 'base64'), t.versao) : null;
}

async function mp(cfg, metodo, caminho, corpo = null, extra = {}) {
  const token = tokenDe(cfg);
  if (!token) throw Object.assign(new Error('Sem o token do Mercado Pago (PDV → Configurar).'), { amigavel: true });
  const r = await fetch(`${base()}${caminho}`, {
    method: metodo, signal: AbortSignal.timeout(12000),
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...extra },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const txt = await r.text();
  let j = null;
  try { j = txt ? JSON.parse(txt) : null; } catch { j = null; }
  if (!r.ok) {
    const msg = j?.message || j?.error || `HTTP ${r.status}`;
    throw Object.assign(new Error(r.status === 401 ? 'O Mercado Pago recusou o token. Confira em PDV → Configurar.' : r.status === 409 ? 'A maquininha já tem uma cobrança em andamento. Cancele na maquininha ou espere.' : `Mercado Pago: ${msg}`), { amigavel: true, status: r.status });
  }
  return j;
}

/** As maquininhas Point da conta (para escolher na configuração). */
export async function dispositivosMp(cfg) {
  const j = await mp(cfg, 'GET', '/point/integration-api/devices');
  return (j?.devices ?? []).map((d) => ({ id: d.id, modo: d.operating_mode, loja: d.store_id ?? null }));
}
/** Põe a maquininha em modo PDV (sem isso ela não recebe cobrança do sistema). */
export async function modoPdvMp(cfg, deviceId) {
  await mp(cfg, 'PATCH', `/point/integration-api/devices/${encodeURIComponent(deviceId)}`, { operating_mode: 'PDV' });
}

// ------------------------------------------------------------------ cobrar

/**
 * Manda a cobrança. `p` = { forma: debito|credito|pix, valor, parcelas, sessaoId, pessoaId, empresa }.
 * Devolve { id, estado, pix?: { copia, svg } } ou { erro }.
 */
export async function cobra(casaId, cfg, p) {
  const r = resumoMaquininha(cfg);
  const forma = ['debito', 'credito', 'pix'].includes(p.forma) ? p.forma : null;
  const valor = cent(p.valor);
  const parcelas = forma === 'credito' ? Math.max(1, Math.min(12, Math.trunc(Number(p.parcelas) || 1))) : 1;
  if (!forma) return { erro: 'Forma inválida para a maquininha.' };
  if (!(valor >= 1)) return { erro: 'Valor mínimo na maquininha: R$ 1,00.' };
  if (forma === 'pix' ? !r.pixIntegrado : !r.integrada) return { erro: 'A maquininha não está configurada (PDV → Configurar).' };
  const linha = (await consulta(
    `INSERT INTO pdv_cobranca (casa_id, sessao_id, provedor, forma, valor, parcelas, pessoa_id) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [casaId, p.sessaoId ?? null, r.provedor, forma, valor, parcelas, p.pessoaId ?? null])).rows[0];
  const ref = `ZC-${linha.id}`;
  try {
    let ext = null, pixCopia = null;
    if (r.provedor === 'simulada') {
      ext = `SIM-${randomUUID().slice(0, 8)}`;
      if (forma === 'pix') {
        const casa = (await consulta('SELECT pix_chave, pix_cidade, negocio_nome FROM casa WHERE id = $1', [casaId])).rows[0];
        const pp = casa?.pix_chave ? payloadPix({ chave: casa.pix_chave, nome: casa.negocio_nome, cidade: casa.pix_cidade, valor, txid: ext.replace(/-/g, '') }) : null;
        pixCopia = pp?.ok ? pp.payload : `00020126SIMULADO${ext}5204000053039865406${valor.toFixed(2)}5802BR6304ABCD`;
      }
    } else if (forma === 'pix') {
      const pg = await mp(cfg, 'POST', '/v1/payments', {
        transaction_amount: valor, payment_method_id: 'pix', description: `${p.empresa ?? 'Venda'} — PDV`.slice(0, 60), external_reference: ref,
        payer: { email: cfg.maquininha?.pixEmail || 'pagador@zappycore.com.br' },
      }, { 'x-idempotency-key': linha.id });
      ext = String(pg.id);
      pixCopia = pg?.point_of_interaction?.transaction_data?.qr_code ?? null;
      if (!pixCopia) throw Object.assign(new Error('O Mercado Pago não devolveu o QR do Pix. A conta tem chave Pix cadastrada?'), { amigavel: true });
    } else {
      const it = await mp(cfg, 'POST', `/point/integration-api/devices/${encodeURIComponent(cfg.maquininha.deviceId)}/payment-intents`, {
        amount: Math.round(valor * 100),
        description: `${p.empresa ?? 'Venda'} — PDV`.slice(0, 60),
        payment: { type: forma === 'debito' ? 'debit_card' : 'credit_card', installments: parcelas, installments_cost: 'seller' },
        additional_info: { external_reference: ref, print_on_terminal: true },
      });
      ext = String(it.id);
    }
    await consulta('UPDATE pdv_cobranca SET ext_id = $2, pix_copia = $3, atualizado_em = now() WHERE id = $1', [linha.id, ext, pixCopia]);
    return { ok: true, id: linha.id, estado: 'aguardando', forma, valor, parcelas, pix: pixCopia ? { copia: pixCopia, svg: qrSvg(pixCopia, { tamanho: 200 }) } : null };
  } catch (e) {
    const motivo = e.amigavel ? e.message : 'Não consegui falar com a maquininha. Confira a internet e tente de novo.';
    await consulta(`UPDATE pdv_cobranca SET estado = 'erro', motivo = $2, atualizado_em = now() WHERE id = $1`, [linha.id, motivo.slice(0, 200)]);
    if (!e.amigavel) console.error('maquininha:', e.message);
    return { erro: motivo, id: linha.id };
  }
}

const publico = (x) => ({ id: x.id, forma: x.forma, valor: Number(x.valor), parcelas: x.parcelas, estado: x.estado, motivo: x.motivo, etapa: x.etapa ?? null,
  bandeira: x.bandeira, autorizacao: x.autorizacao, final: x.final_cartao, usada: !!x.venda_id });

/** O estado de agora (pergunta ao provedor enquanto está aguardando). */
export async function acompanha(casaId, cfg, id, { agora = null } = {}) {
  // o tempo que passou é medido no relógio do banco (o do servidor pode estar adiantado ou atrasado)
  const x = (await consulta('SELECT *, extract(epoch FROM now() - criado_em) * 1000 AS passou_ms FROM pdv_cobranca WHERE id = $1 AND casa_id = $2', [id, casaId])).rows[0];
  if (!x) return null;
  if (ESTADOS_FINAIS.has(x.estado)) return publico(x);
  let novo = null;
  try {
    if (x.provedor === 'simulada') {
      const passou = agora === null ? Number(x.passou_ms) : agora - new Date(x.criado_em).getTime();
      if (passou >= 3000) {
        novo = Math.round(Number(x.valor) * 100) % 100 === 13
          ? { estado: 'recusado', motivo: 'Cartão recusado (simulação: valor terminado em ,13).' }
          : { estado: 'aprovado', bandeira: x.forma === 'pix' ? null : 'visa', autorizacao: x.forma === 'pix' ? `E${randomInt(1e8, 1e9)}` : String(randomInt(100000, 999999)), final: x.forma === 'pix' ? null : '4242' };
      } else return { ...publico(x), etapa: x.forma === 'pix' ? 'Esperando o Pix cair…' : 'Na maquininha: peça para passar ou aproximar o cartão.' };
    } else if (x.forma === 'pix') {
      const pg = await mp(cfg, 'GET', `/v1/payments/${encodeURIComponent(x.ext_id)}`);
      if (pg?.status === 'approved') novo = { estado: 'aprovado', autorizacao: String(pg.id).slice(0, 40), pagamento: String(pg.id) };
      else if (['cancelled', 'rejected', 'expired'].includes(pg?.status)) novo = { estado: pg.status === 'rejected' ? 'recusado' : 'cancelado', motivo: 'O Pix não foi pago.' };
      else return { ...publico(x), etapa: 'Esperando o Pix cair…' };
    } else {
      const it = await mp(cfg, 'GET', `/point/integration-api/payment-intents/${encodeURIComponent(x.ext_id)}`);
      const pgId = it?.payment?.id;
      const pg = pgId && ['FINISHED', 'PROCESSED'].includes(String(it.state).toUpperCase()) ? await mp(cfg, 'GET', `/v1/payments/${encodeURIComponent(pgId)}`) : null;
      const e = estadoDoMp(it, pg);
      if (e.estado === 'aguardando') return { ...publico(x), etapa: e.etapa };
      novo = { ...e, bandeira: pg ? bandeiraDoMp(pg.payment_method_id) : null, autorizacao: pg?.authorization_code ? String(pg.authorization_code).slice(0, 40) : (pg ? String(pg.id).slice(0, 40) : null),
        final: /^\d{4}$/.test(pg?.card?.last_four_digits ?? '') ? pg.card.last_four_digits : null, pagamento: pgId ? String(pgId) : null };
    }
  } catch (e) {
    // sem resposta do provedor agora: continua aguardando (a tela pergunta de novo)
    return { ...publico(x), etapa: e.amigavel ? e.message : 'Sem resposta da maquininha… tentando de novo.' };
  }
  const r = (await consulta(
    `UPDATE pdv_cobranca SET estado = $3, motivo = $4, bandeira = $5, autorizacao = $6, final_cartao = $7, pagamento_ext = COALESCE($8, pagamento_ext), atualizado_em = now()
      WHERE id = $1 AND casa_id = $2 AND estado = 'aguardando' RETURNING *`,
    [id, casaId, novo.estado, novo.motivo ?? null, novo.bandeira ?? null, novo.autorizacao ?? null, novo.final ?? null, novo.pagamento ?? null])).rows[0];
  return publico(r ?? (await consulta('SELECT * FROM pdv_cobranca WHERE id = $1', [id])).rows[0]);
}

/** Cancela o que ainda não foi pago (na maquininha e aqui). */
export async function cancelaCobranca(casaId, cfg, id) {
  const x = (await consulta('SELECT * FROM pdv_cobranca WHERE id = $1 AND casa_id = $2', [id, casaId])).rows[0];
  if (!x) return { erro: 'Cobrança não encontrada.' };
  if (x.estado !== 'aguardando') return { erro: x.estado === 'aprovado' ? 'Já foi aprovada: para devolver, cancele a venda (estorno).' : 'Essa cobrança já terminou.' };
  if (x.provedor === 'mercadopago' && x.ext_id) {
    try {
      if (x.forma === 'pix') await mp(cfg, 'PUT', `/v1/payments/${encodeURIComponent(x.ext_id)}`, { status: 'cancelled' });
      else await mp(cfg, 'DELETE', `/point/integration-api/devices/${encodeURIComponent(cfg.maquininha.deviceId)}/payment-intents/${encodeURIComponent(x.ext_id)}`);
    } catch (e) {
      // o cliente pode ter acabado de pagar: confere antes de dar como cancelada
      const agora = await acompanha(casaId, cfg, id);
      if (agora?.estado === 'aprovado') return { erro: 'O pagamento acabou de ser aprovado — não dá mais para cancelar.', aprovado: true };
      if (e.status !== 404) return { erro: e.amigavel ? e.message : 'Não consegui cancelar na maquininha. Cancele nela.' };
    }
  }
  await consulta(`UPDATE pdv_cobranca SET estado = 'cancelado', motivo = 'Cancelada no PDV.', atualizado_em = now() WHERE id = $1 AND estado = 'aguardando'`, [id]);
  return { ok: true };
}

/**
 * Cobranças esquecidas (o navegador fechou com a maquininha esperando): depois
 * de `minutos`, pergunta ao provedor uma última vez — aprovada fica aprovada
 * (aparece para a venda ser concluída), o resto vira "cancelada por tempo".
 * Devolve quantas foram encerradas.
 */
export async function expiraCobrancas(minutos = 30) {
  const velhas = (await consulta(
    `SELECT c.id, c.casa_id, k.pdv_config FROM pdv_cobranca c JOIN casa k ON k.id = c.casa_id
      WHERE c.estado = 'aguardando' AND c.criado_em < now() - make_interval(mins => $1) LIMIT 200`, [minutos])).rows;
  let encerradas = 0;
  for (const x of velhas) {
    const cfg = { maquininha: x.pdv_config?.maquininha ?? {} };
    const agora = await acompanha(x.casa_id, cfg, x.id).catch(() => null);
    if (agora && agora.estado !== 'aguardando') continue;
    if (x.pdv_config?.maquininha?.provedor === 'mercadopago') await cancelaCobranca(x.casa_id, cfg, x.id).catch(() => {});
    const r = await consulta(`UPDATE pdv_cobranca SET estado = 'cancelado', motivo = 'Expirou: ninguém concluiu no PDV.', atualizado_em = now()
                                WHERE id = $1 AND estado = 'aguardando'`, [x.id]);
    encerradas += r.rowCount;
  }
  return encerradas;
}

/**
 * Venda cancelada: devolve no cartão/Pix as cobranças aprovadas dela (pelo
 * provedor). Devolve { estornadas, falhas: [motivo] } — a falha não desfaz o
 * cancelamento: o operador faz o estorno na maquininha.
 */
/**
 * As cobranças aprovadas que pagaram a venda. Pegue ANTES de cancelar: o
 * cancelamento apaga a venda e a ligação (venda_id) vira nula.
 */
export async function cobrancasDaVenda(casaId, vendaId) {
  return (await consulta(`SELECT * FROM pdv_cobranca WHERE casa_id = $1 AND venda_id = $2 AND estado = 'aprovado'`, [casaId, vendaId])).rows;
}

export async function estornaCobrancas(casaId, cfg, lista) {
  let estornadas = 0;
  const falhas = [];
  for (const x of lista) {
    try {
      if (x.provedor === 'mercadopago') {
        const pg = x.pagamento_ext ?? (x.forma === 'pix' ? x.ext_id : null);
        if (!pg) throw Object.assign(new Error('sem o número do pagamento'), { amigavel: true });
        await mp(cfg, 'POST', `/v1/payments/${encodeURIComponent(pg)}/refunds`, {}, { 'x-idempotency-key': `estorno-${x.id}` });
      }
      await consulta(`UPDATE pdv_cobranca SET estado = 'estornado', atualizado_em = now() WHERE id = $1 AND casa_id = $2`, [x.id, casaId]);
      estornadas++;
    } catch (e) {
      falhas.push(`${x.forma === 'pix' ? 'Pix' : 'Cartão'} de R$ ${Number(x.valor).toFixed(2).replace('.', ',')}: ${e.amigavel ? e.message : 'sem resposta do provedor'} — faça o estorno na maquininha.`);
    }
  }
  return { estornadas, falhas };
}

/**
 * Para a venda: confere que a cobrança é desta empresa, está aprovada, tem o
 * valor e a forma do pagamento e ainda não foi usada. `c` = a transação da
 * venda (trava a linha até gravar). Devolve a linha ou { erro }.
 */
export async function cobrancaParaVenda(c, casaId, id, { forma, valor }) {
  const x = (await c.query('SELECT * FROM pdv_cobranca WHERE id = $1 AND casa_id = $2 FOR UPDATE', [id, casaId])).rows[0];
  if (!x) return { erro: 'Cobrança da maquininha não encontrada.' };
  if (x.estado !== 'aprovado') return { erro: 'A cobrança da maquininha não foi aprovada.' };
  if (x.venda_id) return { erro: 'Essa cobrança da maquininha já pagou outra venda.' };
  if (x.forma !== forma || Math.abs(Number(x.valor) - valor) > 0.009) return { erro: 'O pagamento não bate com a cobrança aprovada na maquininha.' };
  return x;
}
