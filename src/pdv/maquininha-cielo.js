/**
 * Cielo LIO — integração remota (Order Manager): o PDV cria o pedido na nuvem
 * da Cielo e o libera para pagamento; ele aparece na LIO da loja, o operador
 * escolhe o pedido e o cliente paga. O PDV consulta o pedido até ficar pago.
 *
 * Documentação oficial:
 *   https://developercielo.github.io/manual/cielo-lio  (seção "Integração Remota")
 *   https://github.com/DeveloperCielo/LIO-SDK-API-Integracao-Remota-v1-PHP
 *     (SDK oficial da Cielo, gerado da especificação: docs/Api/OrderManagementApi.md
 *      e docs/Model/*.md — endereços, cabeçalhos e campos abaixo vêm de lá)
 *
 * Base: https://api.cielo.com.br/order-management/v1 (produção) ou
 *       https://api.cielo.com.br/sandbox-lio/order-management/v1 (sandbox);
 *       CIELO_API troca a base, para o servidor falso dos testes.
 *   POST /orders                       cria o pedido (status DRAFT), price em centavos
 *   PUT  /orders/{id}?operation=PLACE  libera o pedido para pagamento na LIO
 *   GET  /orders/{id}                  status (DRAFT, ENTERED, CANCELED, PAID, APPROVED,
 *                                      REJECTED, RE-ENTERED, CLOSED), remaining e transactions[]
 *   PUT  /orders/{id}?operation=CANCEL cancela o que não foi pago
 *   PUT  /orders/{id}?operation=CLOSE  fecha o pedido pago
 * Cabeçalhos: client-id, access-token e merchant-id (gerados no cadastro do
 * desenvolvedor na Cielo).
 *
 * Limites da integração remota: o pedido vai para as LIOs do estabelecimento
 * (não para uma escolhida); débito/crédito e parcelas o operador escolhe na
 * LIO; estorno só na própria LIO (não há rota de estorno na API remota).
 */

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
export const BASES_CIELO = {
  producao: 'https://api.cielo.com.br/order-management/v1',
  sandbox: 'https://api.cielo.com.br/sandbox-lio/order-management/v1',
};
const base = (ambiente) => (process.env.CIELO_API || BASES_CIELO[ambiente] || BASES_CIELO.producao).replace(/\/+$/, '');

/** A bandeira da Cielo (card.brand: "VISA", "MASTERCARD", "ELO"…) na nossa lista. Pura. */
export function bandeiraDaCielo(nome) {
  const s = String(nome ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (!s) return null;
  if (s.startsWith('visa')) return 'visa';
  if (s.startsWith('master') || s.startsWith('maestro')) return 'master';
  if (s.startsWith('elo')) return 'elo';
  if (s.startsWith('amex') || s.startsWith('americanexpress')) return 'amex';
  if (s.startsWith('hiper')) return 'hiper';
  return 'outra';
}

/** O corpo do pedido (Body do SDK: number, reference, status, items, notes, price). Pura. */
export function corpoDoPedidoCielo({ valor, ref, empresa = null }) {
  const centavos = Math.round(cent(valor) * 100);
  return {
    number: ref, reference: ref, status: 'DRAFT', notes: `${empresa ?? 'Venda'} — PDV`.slice(0, 60), price: centavos,
    items: [{ sku: 'ZAPPY-PDV', sku_type: 'PTY', name: 'Venda no PDV', unit_price: centavos, quantity: 1, unit_of_measure: 'EACH' }],
  };
}

/** O pedido da Cielo em português. Pura. Pago: o pedido sem nada a pagar e a transação com autorização. */
export function estadoDaCielo(pedido) {
  const st = String(pedido?.status ?? '').toUpperCase();
  const ts = Array.isArray(pedido?.transactions) ? pedido.transactions : [];
  const t = ts.find((x) => x?.authorization_code) ?? null;
  if (['PAID', 'APPROVED', 'CLOSED'].includes(st) && Number(pedido?.remaining ?? 0) === 0 && t) {
    const last = t.card?.last === undefined || t.card?.last === null ? null : String(t.card.last).padStart(4, '0');
    return {
      estado: 'aprovado', bandeira: bandeiraDaCielo(t.card?.brand), autorizacao: String(t.authorization_code).slice(0, 40),
      final: /^\d{4}$/.test(last ?? '') ? last : null, pagamento: t.id ? String(t.id).slice(0, 80) : null,
    };
  }
  if (st === 'CANCELED') return { estado: 'cancelado', motivo: 'Pedido cancelado na LIO.' };
  if (st === 'REJECTED') return { estado: 'recusado', motivo: 'Cartão recusado.' };
  return { estado: 'aguardando', etapa: st === 'DRAFT' ? 'Mandando para a LIO…' : 'Na LIO: abra o pedido na maquininha e passe o cartão.' };
}

/** Chamada à API. `cred` = { clientId, accessToken, merchantId, ambiente }. `fetch` injetável (testes). */
export async function chamaCielo(cred, metodo, caminho, corpo = null, { fetch: f = globalThis.fetch } = {}) {
  if (!cred?.clientId || !cred?.accessToken || !cred?.merchantId) throw Object.assign(new Error('Faltam as credenciais da Cielo LIO (PDV → Configurar).'), { amigavel: true });
  const r = await f(`${base(cred.ambiente)}${caminho}`, {
    method: metodo, signal: AbortSignal.timeout(12000),
    headers: { 'client-id': cred.clientId, 'access-token': cred.accessToken, 'merchant-id': cred.merchantId, 'content-type': 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const txt = await r.text();
  let j = null;
  try { j = txt ? JSON.parse(txt) : null; } catch { j = null; }
  if (!r.ok) {
    const msg = (Array.isArray(j) ? j[0]?.message : j?.message) || `HTTP ${r.status}`;
    throw Object.assign(new Error(r.status === 401 ? 'A Cielo recusou as credenciais. Confira em PDV → Configurar.' : `Cielo: ${msg}`), { amigavel: true, status: r.status });
  }
  return j;
}

/** O adaptador (a mesma interface do Mercado Pago em maquininha.js). */
export const CIELO = {
  nome: 'Cielo LIO',
  async cria(cred, p, opts) {
    const j = await chamaCielo(cred, 'POST', '/orders', corpoDoPedidoCielo(p), opts);
    if (!j?.id) throw Object.assign(new Error('A Cielo não devolveu o número do pedido.'), { amigavel: true });
    await chamaCielo(cred, 'PUT', `/orders/${encodeURIComponent(j.id)}?operation=PLACE`, null, opts);
    return { ext: String(j.id) };
  },
  async consulta(cred, x, opts) {
    const j = await chamaCielo(cred, 'GET', `/orders/${encodeURIComponent(x.ext_id)}`, null, opts);
    const e = estadoDaCielo(j);
    if (e.estado === 'aprovado' && String(j?.status).toUpperCase() !== 'CLOSED') {
      await chamaCielo(cred, 'PUT', `/orders/${encodeURIComponent(x.ext_id)}?operation=CLOSE`, null, opts).catch(() => {});
    }
    return e;
  },
  async cancela(cred, x, opts) {
    await chamaCielo(cred, 'PUT', `/orders/${encodeURIComponent(x.ext_id)}?operation=CANCEL`, null, opts);
  },
  async estorna() {
    throw Object.assign(new Error('a Cielo LIO não faz estorno pela integração remota'), { amigavel: true });
  },
};
