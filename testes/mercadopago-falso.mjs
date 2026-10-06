/**
 * O Mercado Pago de mentira (Point + Pix), para testes e sandbox: as rotas que
 * src/pdv/maquininha.js usa, com os mesmos campos e estados, sem dinheiro.
 *
 * Regras do falso:
 *   · token certo no Authorization ("Bearer APP_USR-FALSO-…"), senão 401;
 *   · a maquininha "MAQ-1" existe; outra → 404;
 *   · uma intenção por maquininha de cada vez (outra aberta → 409, como o real);
 *   · a intenção nasce OPEN; `passa(id, { recusa })` faz o cliente passar o
 *     cartão: FINISHED com um pagamento approved (ou rejected); `abandona(id)`
 *     → ABANDONED. Com `automatico: ms`, passa sozinha depois de ms;
 *   · Pix: POST /v1/payments devolve o qr_code; `pagaPix(id)` → approved
 *     (ou automático, como acima).
 * Tudo o que chega fica em `pedidos`.
 */
import http from 'node:http';

export const TOKEN_FALSO = 'APP_USR-FALSO-1234567890-abcdefghijklmnop';

export async function iniciaMercadoPagoFalso(porta = 0, { automatico = null, modoPdv = false } = {}) {
  const pedidos = [];
  const intencoes = new Map();
  const pagamentos = new Map();
  const dispositivos = new Map([['MAQ-1', { id: 'MAQ-1', operating_mode: modoPdv ? 'PDV' : 'STANDALONE', store_id: 'LOJA-1' }]]);
  let seq = 1000;

  const novoPagamento = (dados) => { const id = ++seq; const p = { id, ...dados }; pagamentos.set(String(id), p); return p; };
  const passa = (id, { recusa = false, bandeira = 'master', debito = false } = {}) => {
    const it = intencoes.get(id);
    if (!it || !['OPEN', 'ON_TERMINAL'].includes(it.state)) return false;
    const pg = novoPagamento({
      status: recusa ? 'rejected' : 'approved', status_detail: recusa ? 'cc_rejected_insufficient_amount' : 'accredited',
      payment_method_id: debito || it.payment?.type === 'debit_card' ? `deb${bandeira}` : bandeira, authorization_code: recusa ? null : String(300000 + seq),
      card: { last_four_digits: '1234' }, installments: it.payment?.installments ?? 1, transaction_amount: it.amount / 100,
    });
    it.state = 'FINISHED'; it.payment = { ...it.payment, id: pg.id };
    return true;
  };
  const abandona = (id) => { const it = intencoes.get(id); if (it) it.state = 'ABANDONED'; };
  const pagaPix = (id) => { const p = pagamentos.get(String(id)); if (p && p.status === 'pending') p.status = 'approved'; };

  const servidor = http.createServer(async (req, res) => {
    let corpo = '';
    for await (const b of req) corpo += b;
    const json = corpo ? (() => { try { return JSON.parse(corpo); } catch { return null; } })() : null;
    pedidos.push({ metodo: req.method, caminho: req.url, corpo: json, cabecalhos: req.headers });
    const responde = (status, j) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(j ?? {}));
    if (req.headers.authorization !== `Bearer ${TOKEN_FALSO}`) return responde(401, { message: 'invalid access token' });
    const u = new URL(req.url, 'http://x');
    let m;
    if (req.method === 'GET' && u.pathname === '/point/integration-api/devices') return responde(200, { devices: [...dispositivos.values()], paging: { total: dispositivos.size } });
    if (req.method === 'PATCH' && (m = u.pathname.match(/^\/point\/integration-api\/devices\/([^/]+)$/))) {
      const d = dispositivos.get(m[1]);
      if (!d) return responde(404, { message: 'device not found' });
      d.operating_mode = json?.operating_mode ?? d.operating_mode;
      return responde(200, { operating_mode: d.operating_mode });
    }
    if (req.method === 'POST' && (m = u.pathname.match(/^\/point\/integration-api\/devices\/([^/]+)\/payment-intents$/))) {
      const d = dispositivos.get(m[1]);
      if (!d) return responde(404, { message: 'device not found' });
      if (d.operating_mode !== 'PDV') return responde(400, { message: 'device is not in PDV mode' });
      if ([...intencoes.values()].some((x) => x.device_id === d.id && ['OPEN', 'ON_TERMINAL', 'PROCESSING'].includes(x.state))) return responde(409, { message: 'device has a pending intent' });
      if (!(json?.amount >= 100) || !Number.isInteger(json.amount)) return responde(400, { message: 'amount must be an integer in cents >= 100' });
      const id = `intent-${++seq}`;
      intencoes.set(id, { id, device_id: d.id, amount: json.amount, state: 'OPEN', payment: { ...json.payment }, additional_info: json.additional_info });
      if (automatico) setTimeout(() => passa(id, { recusa: json.amount % 100 === 13 }), automatico);
      return responde(201, { id, device_id: d.id, amount: json.amount });
    }
    if (req.method === 'GET' && (m = u.pathname.match(/^\/point\/integration-api\/payment-intents\/([^/]+)$/))) {
      const it = intencoes.get(m[1]);
      return it ? responde(200, it) : responde(404, { message: 'intent not found' });
    }
    if (req.method === 'DELETE' && (m = u.pathname.match(/^\/point\/integration-api\/devices\/([^/]+)\/payment-intents\/([^/]+)$/))) {
      const it = intencoes.get(m[2]);
      if (!it) return responde(404, { message: 'intent not found' });
      if (it.state === 'FINISHED') return responde(409, { message: 'intent already finished' });
      it.state = 'CANCELED';
      return responde(200, { id: it.id });
    }
    if (req.method === 'POST' && u.pathname === '/v1/payments') {
      if (json?.payment_method_id !== 'pix' || !(json.transaction_amount > 0) || !json.payer?.email) return responde(400, { message: 'invalid pix payment' });
      if (!req.headers['x-idempotency-key']) return responde(400, { message: 'X-Idempotency-Key required' });
      const p = novoPagamento({ status: 'pending', payment_method_id: 'pix', transaction_amount: json.transaction_amount, external_reference: json.external_reference,
        point_of_interaction: { transaction_data: { qr_code: `00020101021226850014br.gov.bcb.pix2563qr.mercadopago.falso/${seq}5204000053039865406${json.transaction_amount.toFixed(2)}5802BR6304FAKE`, qr_code_base64: 'iVBOR' } } });
      if (automatico) setTimeout(() => pagaPix(p.id), automatico);
      return responde(201, p);
    }
    if (req.method === 'POST' && (m = u.pathname.match(/^\/v1\/payments\/(\d+)\/refunds$/))) {
      const p = pagamentos.get(m[1]);
      if (!p) return responde(404, { message: 'payment not found' });
      if (p.status !== 'approved') return responde(400, { message: 'payment not approved' });
      p.status = 'refunded';
      return responde(201, { id: ++seq, payment_id: p.id, amount: p.transaction_amount, status: 'approved' });
    }
    if ((m = u.pathname.match(/^\/v1\/payments\/(\d+)$/))) {
      const p = pagamentos.get(m[1]);
      if (!p) return responde(404, { message: 'payment not found' });
      if (req.method === 'GET') return responde(200, p);
      if (req.method === 'PUT') { if (p.status === 'pending' && json?.status === 'cancelled') p.status = 'cancelled'; return responde(200, p); }
    }
    return responde(404, { message: 'not found' });
  });
  await new Promise((ok) => servidor.listen(porta, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${servidor.address().port}`;
  return { url, pedidos, intencoes, pagamentos, dispositivos, passa, abandona, pagaPix, fecha: () => new Promise((ok) => servidor.close(ok)) };
}
