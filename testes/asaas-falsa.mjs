/**
 * O Asaas de mentira, para os testes: as rotas da API v3 que a assinatura usa,
 * com os mesmos campos e status (docs.asaas.com), sem dinheiro de verdade.
 *
 * Regras da falsa:
 *   · chave certa no cabeçalho `access_token` ("CHAVE-FALSA"), senão 401;
 *   · cliente sem cpfCnpj válido (11 ou 14 dígitos): 400 com errors[];
 *   · criar assinatura gera a primeira cobrança PENDING no nextDueDate, com
 *     invoiceUrl;
 *   · `paga(id)` marca RECEIVED e gera a próxima cobrança (um ciclo depois),
 *     como o provedor faz; `vence(id)` marca OVERDUE;
 *   · DELETE da assinatura apaga as cobranças em aberto dela.
 * Tudo o que chega fica em `pedidos`, para o teste conferir.
 */
import http from 'node:http';

const CHAVE = 'CHAVE-FALSA';

function somaCiclo(iso, ciclo) {
  const passo = ciclo === 'YEARLY' ? 12 : 1;
  const [a, m, d] = iso.split('-').map(Number);
  const alvo = new Date(Date.UTC(a, m - 1 + passo, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth(), Math.min(d, ultimo))).toISOString().slice(0, 10);
}

/**
 * `checkout` (só o ambiente de teste usa): { aviso: url do webhook, token,
 * voltar: para onde ir depois de pagar } — liga a página /i/<cobrança>, onde se
 * "paga" com Pix ou cartão (ou se deixa vencer), e o aviso chega ao Zappy como
 * o do Asaas de verdade.
 */
export async function iniciaAsaasFalsa(porta = 0, checkout = null) {
  const pedidos = [];
  const clientes = new Map();
  const assinaturas = new Map();
  const cobrancas = new Map();
  let seq = 0;
  let base = '';

  const json = (res, status, corpo) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(corpo)); };
  const erro = (res, status, description) => json(res, status, { errors: [{ code: 'invalid', description }] });
  const lerCorpo = (req) => new Promise((ok) => { const p = []; req.on('data', (x) => p.push(x)); req.on('end', () => ok(Buffer.concat(p).toString('utf8'))); });

  function novaCobranca(s, dueDate) {
    const id = `pay_${String(++seq).padStart(6, '0')}`;
    const c = { object: 'payment', id, customer: s.customer, subscription: s.id, value: s.value, netValue: Number((s.value - 1.99).toFixed(2)),
      billingType: s.billingType, status: 'PENDING', dueDate, paymentDate: null, clientPaymentDate: null,
      invoiceUrl: `${base}/i/${id}`, externalReference: s.externalReference ?? null, deleted: false };
    cobrancas.set(id, c);
    return c;
  }

  /** O cliente pagou (Pix): RECEIVED no vencimento (ou `quando`), e o provedor já gera a próxima. */
  function paga(id, quando = null) {
    const c = cobrancas.get(id);
    c.status = 'RECEIVED';
    c.billingType = 'PIX';
    c.paymentDate = c.clientPaymentDate = quando ?? c.dueDate;
    const s = assinaturas.get(c.subscription);
    if (s && !s.deleted) {
      s.nextDueDate = somaCiclo(c.dueDate, s.cycle);
      novaCobranca(s, s.nextDueDate);
    }
    return c;
  }

  let evento = 0;
  async function avisa(event, c) {
    await fetch(checkout.aviso, { method: 'POST', headers: { 'content-type': 'application/json', 'asaas-access-token': checkout.token },
      body: JSON.stringify({ id: `evt_sandbox_${Date.now()}_${++evento}`, event, dateCreated: new Date().toISOString(), payment: { object: 'payment', id: c.id } }) })
      .catch((e) => console.error('asaas falso: aviso não chegou:', e.message));
  }
  const brl = (v) => `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;
  async function paginaDePagamento(req, res, id, acao) {
    const c = cobrancas.get(id);
    if (!c || c.deleted) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('cobrança não encontrada'); return; }
    if (req.method === 'POST' && acao) {
      if (acao === 'vencer') { c.status = 'OVERDUE'; await avisa('PAYMENT_OVERDUE', c); }
      else if (['PENDING', 'OVERDUE'].includes(c.status)) {
        paga(id);
        c.billingType = acao === 'pix' ? 'PIX' : 'CREDIT_CARD';
        await avisa(acao === 'pix' ? 'PAYMENT_RECEIVED' : 'PAYMENT_CONFIRMED', c);
      }
      res.writeHead(303, { location: checkout.voltar ?? '/' }).end();
      return;
    }
    const s = assinaturas.get(c.subscription);
    const aberta = ['PENDING', 'OVERDUE'].includes(c.status);
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Pagamento (simulado)</title><style>body{font:15px system-ui,sans-serif;background:#F2F4F7;margin:0;color:#15181D}main{max-width:420px;margin:40px auto;background:#fff;border-radius:14px;padding:24px;box-shadow:0 2px 12px rgba(0,0,0,.06)}
.faixa{background:#FFF4D6;color:#6B4E00;border-radius:8px;padding:8px 12px;font-size:13px;margin-bottom:16px}h1{font-size:20px;margin:0 0 4px}.v{font-size:30px;font-weight:700;margin:14px 0}
button{width:100%;padding:13px;border-radius:10px;border:0;font-size:15px;font-weight:700;cursor:pointer;margin-top:10px}.pix{background:#16805C;color:#fff}.cartao{background:#0E1B2E;color:#fff}.vencer{background:#fff;border:1px solid #D0D5DD;color:#A8380A;font-weight:600}
.ok{background:#EAF5F0;color:#0B5C42;border-radius:8px;padding:10px 12px}</style>
<main><div class="faixa">⚠️ Asaas SIMULADO — ambiente de teste. Nenhum dinheiro de verdade.</div>
<h1>${s?.description ?? 'Cobrança'}</h1><div style="color:#667">Vencimento ${c.dueDate.split('-').reverse().join('/')}</div><div class="v">${brl(c.value)}</div>
${aberta ? `<form method="post" action="/i/${id}/pix"><button class="pix">Pagar com Pix (simulado)</button></form>
<form method="post" action="/i/${id}/cartao"><button class="cartao">Pagar com cartão (simulado)</button></form>
<form method="post" action="/i/${id}/vencer"><button class="vencer">Deixar vencer (testar atraso)</button></form>`
    : `<div class="ok">Cobrança ${c.status === 'RECEIVED' || c.status === 'CONFIRMED' ? 'paga' : c.status}.</div>`}
${checkout.voltar ? `<p style="text-align:center;margin-top:18px"><a href="${checkout.voltar}">Voltar ao Zappy Core</a></p>` : ''}</main></html>`);
  }

  const servidor = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const texto = await lerCorpo(req);
    // a página de pagamento (invoiceUrl): só no ambiente de teste, com `checkout`
    const fatura = url.pathname.match(/^\/i\/(pay_\d+)(\/(pix|cartao|vencer))?$/);
    if (fatura && checkout) return paginaDePagamento(req, res, fatura[1], fatura[3]);
    const corpo = texto ? JSON.parse(texto) : undefined;
    pedidos.push({ metodo: req.method, caminho: url.pathname + url.search, corpo, cabecalhos: { ua: req.headers['user-agent'] } });
    if (req.headers.access_token !== CHAVE) return json(res, 401, {});
    const p = url.pathname.replace(/^\/v3/, '');
    let m;
    if (req.method === 'POST' && p === '/customers') {
      const doc = String(corpo?.cpfCnpj ?? '').replace(/\D/g, '');
      if (![11, 14].includes(doc.length)) return erro(res, 400, 'O CPF/CNPJ informado é inválido.');
      const c = { object: 'customer', id: `cus_${String(++seq).padStart(6, '0')}`, ...corpo };
      clientes.set(c.id, c);
      return json(res, 200, c);
    }
    if (req.method === 'POST' && p === '/subscriptions') {
      if (!clientes.has(corpo?.customer)) return erro(res, 400, 'Cliente inválido.');
      if (!(corpo.value > 0)) return erro(res, 400, 'Valor inválido.');
      const s = { object: 'subscription', id: `sub_${String(++seq).padStart(6, '0')}`, status: 'ACTIVE', deleted: false, ...corpo };
      assinaturas.set(s.id, s);
      novaCobranca(s, s.nextDueDate);
      return json(res, 200, s);
    }
    if ((m = p.match(/^\/subscriptions\/([^/]+)\/payments$/)) && req.method === 'GET') {
      const data = [...cobrancas.values()].filter((c) => c.subscription === m[1] && !c.deleted);
      return json(res, 200, { object: 'list', hasMore: false, totalCount: data.length, limit: 20, offset: 0, data });
    }
    if ((m = p.match(/^\/subscriptions\/([^/]+)$/))) {
      const s = assinaturas.get(m[1]);
      if (!s || s.deleted) return erro(res, 404, 'Assinatura não encontrada.');
      if (req.method === 'GET') return json(res, 200, s);
      if (req.method === 'PUT') {
        Object.assign(s, Object.fromEntries(Object.entries(corpo ?? {}).filter(([k]) => k !== 'updatePendingPayments')));
        if (corpo?.nextDueDate && corpo.updatePendingPayments) {
          for (const c of cobrancas.values()) if (c.subscription === s.id && c.status === 'PENDING' && !c.deleted) c.dueDate = corpo.nextDueDate;
        }
        return json(res, 200, s);
      }
      if (req.method === 'DELETE') {
        s.deleted = true;
        s.status = 'INACTIVE';
        for (const c of cobrancas.values()) if (c.subscription === s.id && ['PENDING', 'OVERDUE'].includes(c.status)) c.deleted = true;
        return json(res, 200, { deleted: true, id: s.id });
      }
    }
    if (req.method === 'POST' && p === '/payments') {
      if (!clientes.has(corpo?.customer)) return erro(res, 400, 'Cliente inválido.');
      if (!(corpo.value >= 5)) return erro(res, 400, 'O valor mínimo da cobrança é R$ 5,00.');
      const id = `pay_${String(++seq).padStart(6, '0')}`;
      const c = { object: 'payment', id, customer: corpo.customer, subscription: null, value: corpo.value, netValue: Number((corpo.value - 1.99).toFixed(2)),
        billingType: corpo.billingType, status: 'PENDING', dueDate: corpo.dueDate, paymentDate: null, clientPaymentDate: null,
        invoiceUrl: `${base}/i/${id}`, externalReference: corpo.externalReference ?? null, description: corpo.description, deleted: false };
      cobrancas.set(id, c);
      return json(res, 200, c);
    }
    // o Pix da cobrança (copia e cola): só para a que ainda está em aberto, como o provedor
    if ((m = p.match(/^\/payments\/([^/]+)\/pixQrCode$/)) && req.method === 'GET') {
      const c = cobrancas.get(m[1]);
      if (!c || c.deleted) return erro(res, 404, 'Cobrança não encontrada.');
      if (!['PENDING', 'OVERDUE'].includes(c.status)) return erro(res, 400, 'Cobrança já paga.');
      return json(res, 200, { encodedImage: 'iVBORw0KGgo=', payload: `00020126580014br.gov.bcb.pix0136falsa-${c.id}5204000053039865406${c.value.toFixed(2)}6304ABCD`, expirationDate: `${c.dueDate} 23:59:59` });
    }
    if ((m = p.match(/^\/payments\/([^/]+)$/)) && req.method === 'GET') {
      const c = cobrancas.get(m[1]);
      return c ? json(res, 200, c) : erro(res, 404, 'Cobrança não encontrada.');
    }
    return erro(res, 404, 'rota da falsa não existe');
  });

  await new Promise((ok) => servidor.listen(porta, '127.0.0.1', ok));
  base = `http://127.0.0.1:${servidor.address().port}`;

  return {
    base,
    chave: CHAVE,
    pedidos,
    clientes,
    assinaturas,
    cobrancas,
    /** O cliente pagou (Pix): RECEIVED hoje, e o provedor já gera a próxima. */
    paga,
    vence(id) { cobrancas.get(id).status = 'OVERDUE'; return cobrancas.get(id); },
    estorna(id, status = 'REFUNDED') { cobrancas.get(id).status = status; return cobrancas.get(id); },
    abertasDe: (subId) => [...cobrancas.values()].filter((c) => c.subscription === subId && !c.deleted && ['PENDING', 'OVERDUE'].includes(c.status)),
    fecha: () => new Promise((ok) => servidor.close(ok)),
  };
}
