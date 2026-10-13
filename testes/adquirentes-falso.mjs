/**
 * Stone (Connect 2.0, API da Pagar.me) e Cielo LIO (integração remota) de
 * mentira, para os testes: as rotas que src/pdv/maquininha-stone.js e
 * maquininha-cielo.js usam, com os mesmos campos e estados, sem dinheiro.
 *
 *   Stone: Basic com a chave certa e o ServiceRefererName, senão 401.
 *     POST /core/v5/orders → pedido "pending"; `pagaStone(id, { bandeira })` faz
 *     o cliente pagar (charge "paid" com metadata.scheme_name e authorization_code);
 *     GET /core/v5/orders/{id}; PATCH /core/v5/orders/{id}/closed { status }.
 *   Cielo: client-id, access-token e merchant-id certos, senão 401.
 *     POST /orders (DRAFT) · PUT /orders/{id}?operation=PLACE|CANCEL|CLOSE ·
 *     GET /orders/{id}; `pagaCielo(id)` → PAID com a transação.
 * Tudo o que chega fica em `pedidos`.
 */
import http from 'node:http';

export const STONE_FALSA = { chave: 'sk_falsa1234567890', parceiro: 'PARCEIRO-ZAPPY' };
export const CIELO_FALSA = { clientId: 'cli-falso-123', accessToken: 'tok-falso-456', merchantId: 'mer-falso-789' };

export async function iniciaAdquirentesFalsos(porta = 0) {
  const pedidos = [];
  const stone = new Map();
  const cielo = new Map();
  let seq = 1;

  const pagaStone = (id, { bandeira = 'Visa', final = '4242' } = {}) => {
    const o = stone.get(id);
    if (!o || o.status !== 'pending') return false;
    o.status = 'paid';
    o.charges = [{ id: `ch_${seq++}`, status: 'paid', amount: o.amount, metadata: { scheme_name: bandeira, authorization_code: `A${100000 + seq}`, installment_quantity: '1' }, last_transaction: { card: { last_four_digits: final } } }];
    return true;
  };
  const pagaCielo = (id, { bandeira = 'MASTERCARD' } = {}) => {
    const o = cielo.get(id);
    if (!o || o.status !== 'ENTERED') return false;
    o.status = 'PAID'; o.remaining = 0;
    o.transactions = [{ id: `t${seq++}`, status: 'CONFIRMED', authorization_code: String(500000 + seq), card: { brand: bandeira, last: 7 }, amount: String(o.price) }];
    return true;
  };

  const servidor = http.createServer(async (req, res) => {
    const partes = [];
    for await (const p of req) partes.push(p);
    const txt = Buffer.concat(partes).toString('utf8');
    let corpo = null;
    try { corpo = txt ? JSON.parse(txt) : null; } catch { corpo = null; }
    const url = new URL(req.url, 'http://x');
    pedidos.push({ metodo: req.method, caminho: url.pathname, busca: url.search, cabecalhos: req.headers, corpo });
    const responde = (st, j) => { res.writeHead(st, { 'content-type': 'application/json' }).end(j === undefined ? '' : JSON.stringify(j)); };
    let m;
    if (url.pathname.startsWith('/core/v5/')) {
      const basic = `Basic ${Buffer.from(`${STONE_FALSA.chave}:`).toString('base64')}`;
      if (req.headers.authorization !== basic || req.headers.servicereferername !== STONE_FALSA.parceiro) return responde(401, { message: 'Authorization has been denied for this request.' });
      if (req.method === 'POST' && url.pathname === '/core/v5/orders') {
        const id = `or_${seq++}`;
        const o = { id, status: 'pending', closed: false, amount: corpo?.items?.[0]?.amount ?? 0, poi_payment_settings: corpo?.poi_payment_settings, charges: [] };
        stone.set(id, o);
        return responde(200, o);
      }
      if (req.method === 'GET' && (m = url.pathname.match(/^\/core\/v5\/orders\/([^/]+)$/))) return stone.has(m[1]) ? responde(200, stone.get(m[1])) : responde(404, { message: 'Order not found' });
      if (req.method === 'PATCH' && (m = url.pathname.match(/^\/core\/v5\/orders\/([^/]+)\/closed$/))) {
        const o = stone.get(m[1]);
        if (!o) return responde(404, { message: 'Order not found' });
        o.closed = true;
        if (corpo?.status === 'canceled' && o.status === 'pending') o.status = 'canceled';
        return responde(200, o);
      }
      return responde(404, { message: 'not found' });
    }
    if (req.headers['client-id'] !== CIELO_FALSA.clientId || req.headers['access-token'] !== CIELO_FALSA.accessToken || req.headers['merchant-id'] !== CIELO_FALSA.merchantId) return responde(401, [{ message: 'Unauthorized' }]);
    if (req.method === 'POST' && url.pathname === '/orders') {
      const id = `ord-${seq++}`;
      cielo.set(id, { id, status: 'DRAFT', price: corpo?.price ?? 0, remaining: corpo?.price ?? 0, number: corpo?.number, items: corpo?.items ?? [], transactions: [] });
      return responde(201, { id });
    }
    if ((m = url.pathname.match(/^\/orders\/([^/]+)$/))) {
      const o = cielo.get(m[1]);
      if (!o) return responde(404, [{ message: 'Order not found' }]);
      if (req.method === 'GET') return responde(200, o);
      if (req.method === 'PUT') {
        const op = String(url.searchParams.get('operation') ?? '').toUpperCase();
        if (op === 'PLACE' && o.status === 'DRAFT') o.status = 'ENTERED';
        else if (op === 'CANCEL' && o.status !== 'PAID') o.status = 'CANCELED';
        else if (op === 'CLOSE' && o.status === 'PAID') o.status = 'CLOSED';
        else return responde(400, [{ message: `operação ${op} inválida em ${o.status}` }]);
        return responde(200);
      }
    }
    return responde(404, [{ message: 'not found' }]);
  });
  await new Promise((ok) => servidor.listen(porta, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${servidor.address().port}`;
  return { url, pedidos, stone, cielo, pagaStone, pagaCielo, fecha: () => new Promise((ok) => servidor.close(ok)) };
}
