/**
 * Stone Connect 2.0: o PDV manda o pedido para uma maquininha Stone (Smart POS)
 * pela API da Pagar.me, e a maquininha abre a tela de pagamento sozinha
 * ("pedido direto").
 *
 * Documentação oficial (out/2026):
 *   https://connect-stone.stone.com.br/reference/criar-pedido
 *   https://connect-stone.stone.com.br/reference/pedido-direto
 *   https://connect-stone.stone.com.br/reference/poi-payment-settings
 *   https://connect-stone.stone.com.br/reference/obter-pedido
 *   https://connect-stone.stone.com.br/reference/fechamento-de-um-pedido
 *   https://connect-stone.stone.com.br/reference/cancelamento-de-pedido
 *   https://connect-stone.stone.com.br/reference/recebendo-um-pagamento (webhook charge.paid)
 *   https://connect-stone.stone.com.br/reference/autenticação-copy-1
 *
 * Endereços (STONE_API troca a base, para o servidor falso dos testes):
 *   POST  /core/v5/orders                    cria o pedido aberto, com poi_payment_settings
 *   GET   /core/v5/orders/{order_id}         consulta (a Stone pede: só para resiliência)
 *   PATCH /core/v5/orders/{order_id}/closed  fecha: { status: 'paid' } depois de pago,
 *                                            { status: 'canceled' } para tirar da maquininha
 * Autenticação: Basic com a Secret Key como usuário e senha vazia, e o
 * cabeçalho ServiceRefererName (o id de parceiro no Stone Partner Program).
 *
 * O que a Stone NÃO tem por API: estorno ("não há rota de API para estorno:
 * pelo POS ou pelo Portal Stone"), ambiente de teste (é direto em produção).
 * O aviso de pago vem por webhook (charge.paid) — aqui ele só faz o PDV
 * consultar o pedido na hora; o corpo do aviso nunca é tomado como verdade.
 */

const base = () => (process.env.STONE_API || 'https://api.pagar.me').replace(/\/+$/, '');
const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;

/** A bandeira da Stone (scheme_name: "MasterCard", "Visa", "Elo"…) na nossa lista. Pura. */
export function bandeiraDaStone(nome) {
  const s = String(nome ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (!s) return null;
  if (s.startsWith('visa')) return 'visa';
  if (s.startsWith('master') || s.startsWith('maestro')) return 'master';
  if (s.startsWith('elo')) return 'elo';
  if (s.startsWith('amex') || s.startsWith('americanexpress')) return 'amex';
  if (s.startsWith('hiper')) return 'hiper';
  return 'outra';
}

/** O corpo do "pedido direto" para uma maquininha (valores em centavos). Pura. */
export function corpoDoPedidoStone({ valor, forma, parcelas = 1, serial, ref, empresa = null }) {
  const centavos = Math.round(cent(valor) * 100);
  const tipo = { debito: 'debit', credito: 'credit', pix: 'pix' }[forma];
  return {
    customer: { name: String(empresa || 'Consumidor').slice(0, 64) },
    items: [{ amount: centavos, description: `${empresa ?? 'Venda'} — PDV`.slice(0, 60), quantity: 1, code: ref }],
    closed: false,
    poi_payment_settings: {
      visible: true,
      print_order_receipt: false,
      display_name: ref,
      devices_serial_number: [String(serial)],
      payment_setup: { type: tipo, installments: forma === 'credito' ? parcelas : 1, installment_type: 'merchant' },
    },
  };
}

/**
 * O pedido da Stone em português. Pura. `pedido` = o objeto order da Pagar.me
 * (com charges[]). Pago: a bandeira, a autorização e o final do cartão vêm da
 * charge paga (metadata da transação no POS, ou last_transaction.card).
 */
export function estadoDaStone(pedido) {
  const st = String(pedido?.status ?? '').toLowerCase();
  const charges = Array.isArray(pedido?.charges) ? pedido.charges : [];
  const paga = charges.find((c) => String(c?.status).toLowerCase() === 'paid');
  if (st === 'paid' || paga) {
    const md = paga?.metadata ?? {};
    const card = paga?.last_transaction?.card ?? {};
    const autorizacao = md.authorization_code ?? paga?.last_transaction?.acquirer_auth_code ?? paga?.id ?? null;
    const final = /^\d{4}$/.test(String(card.last_four_digits ?? '')) ? String(card.last_four_digits) : null;
    return {
      estado: 'aprovado', bandeira: bandeiraDaStone(md.scheme_name ?? card.brand), autorizacao: autorizacao ? String(autorizacao).slice(0, 40) : null,
      final, pagamento: paga?.id ? String(paga.id).slice(0, 80) : null,
    };
  }
  if (st === 'canceled') return { estado: 'cancelado', motivo: 'Pedido cancelado na maquininha.' };
  if (st === 'failed' || charges.some((c) => String(c?.status).toLowerCase() === 'failed')) return { estado: 'recusado', motivo: 'Cartão recusado.' };
  return { estado: 'aguardando', etapa: 'Na maquininha: peça para passar ou aproximar o cartão.' };
}

/** O id do pedido no aviso (webhook charge.paid / charge.refunded): data.order.id. Pura. */
export const pedidoDoAvisoStone = (corpo) => {
  const id = corpo?.data?.order?.id ?? null;
  return typeof id === 'string' && /^[A-Za-z0-9_-]{4,80}$/.test(id) ? id : null;
};

/** Chamada à API. `cred` = { chave, parceiro }. `fetch` injetável (testes). */
export async function chamaStone(cred, metodo, caminho, corpo = null, { fetch: f = globalThis.fetch } = {}) {
  if (!cred?.chave) throw Object.assign(new Error('Sem a chave da Stone (PDV → Configurar).'), { amigavel: true });
  if (!cred?.parceiro) throw Object.assign(new Error('Falta o código de parceiro Stone (ServiceRefererName) em PDV → Configurar.'), { amigavel: true });
  const r = await f(`${base()}${caminho}`, {
    method: metodo, signal: AbortSignal.timeout(12000),
    headers: { authorization: `Basic ${Buffer.from(`${cred.chave}:`).toString('base64')}`, ServiceRefererName: cred.parceiro, 'content-type': 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const txt = await r.text();
  let j = null;
  try { j = txt ? JSON.parse(txt) : null; } catch { j = null; }
  if (!r.ok) {
    const msg = j?.message || `HTTP ${r.status}`;
    throw Object.assign(new Error(r.status === 401 ? 'A Stone recusou a chave. Confira em PDV → Configurar.' : `Stone: ${msg}`), { amigavel: true, status: r.status });
  }
  return j;
}

/** O adaptador (a mesma interface do Mercado Pago em maquininha.js). */
export const STONE = {
  nome: 'Stone',
  async cria(cred, p, opts) {
    const j = await chamaStone(cred, 'POST', '/core/v5/orders', corpoDoPedidoStone({ ...p, serial: cred.serial }), opts);
    if (!j?.id) throw Object.assign(new Error('A Stone não devolveu o número do pedido.'), { amigavel: true });
    return { ext: String(j.id) };
  },
  async consulta(cred, x, opts) {
    const j = await chamaStone(cred, 'GET', `/core/v5/orders/${encodeURIComponent(x.ext_id)}`, null, opts);
    const e = estadoDaStone(j);
    // pago: a Stone pede que o parceiro feche o pedido (senão a maquininha para de mostrar pedidos novos)
    if (e.estado === 'aprovado' && j?.closed === false) await chamaStone(cred, 'PATCH', `/core/v5/orders/${encodeURIComponent(x.ext_id)}/closed`, { status: 'paid' }, opts).catch(() => {});
    return e;
  },
  async cancela(cred, x, opts) {
    await chamaStone(cred, 'PATCH', `/core/v5/orders/${encodeURIComponent(x.ext_id)}/closed`, { status: 'canceled' }, opts);
  },
  async estorna() {
    throw Object.assign(new Error('a Stone não faz estorno pela API'), { amigavel: true });
  },
};
