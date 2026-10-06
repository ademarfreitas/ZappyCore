/**
 * API pública e webhooks (PROPOSTA-ESTRATEGICA, complementos; plano Empresa+ CRM).
 *
 * Chave: "zc_" + 32 bytes; só o hash fica no banco (como a senha). Mostrada
 * UMA vez ao criar. Escopo de leitura ou leitura+escrita. Revogável.
 * Rotas (JSON, Authorization: Bearer <chave>):
 *   GET  /api/v1/vendas?de=&ate=     GET /api/v1/clientes      GET /api/v1/produtos
 *   GET  /api/v1/contas?situacao=    GET /api/v1/dre?p=mes
 *   POST /api/v1/clientes            (escrita) { nome, telefone?, email?, documento? }
 * Limite: 120 chamadas por minuto por chave.
 *
 * Webhooks: a empresa cadastra uma URL https e escolhe os eventos
 * (venda.criada, nota.autorizada, conta.paga, cliente.criado). Cada envio vai
 * assinado: cabeçalho X-Zappy-Assinatura = HMAC-SHA256(segredo, corpo) em hex.
 * Falhou: tenta de novo (1, 5, 30 min, 2 h, 12 h) e desiste depois de 5.
 */
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { consulta } from './banco.js';
import { cifra, decifra } from './cifra.js';
import { audita } from './auditoria.js';

const hash = (t) => createHash('sha256').update(String(t)).digest('hex');
export const EVENTOS = ['venda.criada', 'nota.autorizada', 'conta.paga', 'cliente.criado'];
const ESPERA_MIN = [1, 5, 30, 120, 720];

// ---------------------------------------------------------------- chaves

export async function criaChave(casaId, { nome, escrita = false }, pessoaId = null) {
  const n = String(nome ?? '').trim().slice(0, 60);
  if (!n) return { erro: 'Dê um nome à chave (ex.: "Loja virtual").' };
  const token = `zc_${randomBytes(32).toString('base64url')}`;
  await consulta('INSERT INTO api_chave (casa_id, nome, prefixo, token_hash, escrita) VALUES ($1,$2,$3,$4,$5)', [casaId, n, token.slice(0, 10), hash(token), !!escrita]);
  await audita(casaId, { pessoaId, entidade: 'api_chave', acao: 'criou', depois: { nome: n, escrita: !!escrita } });
  return { ok: true, token };
}

export async function chavesDaCasa(casaId) {
  return (await consulta(`SELECT id, nome, prefixo, escrita, criada_em, usada_em, revogada_em FROM api_chave WHERE casa_id = $1 ORDER BY criada_em DESC`, [casaId])).rows;
}

export async function revogaChave(casaId, id, pessoaId = null) {
  const r = await consulta(`UPDATE api_chave SET revogada_em = now() WHERE id = $1 AND casa_id = $2 AND revogada_em IS NULL RETURNING nome`, [id, casaId]);
  if (r.rowCount) await audita(casaId, { pessoaId, entidade: 'api_chave', entidadeId: id, acao: 'revogou', depois: { nome: r.rows[0].nome } });
  return r.rowCount ? { ok: true } : { erro: 'Chave não encontrada.' };
}

const usoPorChave = new Map();
/** Quem é a chave (ou null). Conta o uso para o limite por minuto. */
export async function autentica(cabecalho) {
  const token = String(cabecalho ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!/^zc_[A-Za-z0-9_-]{30,60}$/.test(token)) return null;
  const k = (await consulta(`UPDATE api_chave SET usada_em = now() WHERE token_hash = $1 AND revogada_em IS NULL RETURNING id, casa_id, escrita`, [hash(token)])).rows[0];
  if (!k) return null;
  const agora = Date.now();
  const lista = (usoPorChave.get(k.id) ?? []).filter((t) => agora - t < 60000);
  lista.push(agora);
  usoPorChave.set(k.id, lista);
  if (usoPorChave.size > 10000) usoPorChave.clear();
  return { ...k, acimaDoLimite: lista.length > 120 };
}

// ---------------------------------------------------------------- leitura

const dataOk = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(s ?? '') ? s : null);

export async function respondeApi(chave, metodo, caminho, q, corpo, { hoje }) {
  const casaId = chave.casa_id;
  const pagina = Math.max(1, Number(q.get('pagina')) || 1), por = Math.min(200, Math.max(1, Number(q.get('por_pagina')) || 100));
  const off = (pagina - 1) * por;
  if (metodo === 'GET' && caminho === '/api/v1/vendas') {
    const de = dataOk(q.get('de')) ?? `${hoje.slice(0, 7)}-01`, ate = dataOk(q.get('ate')) ?? hoje;
    const r = await consulta(`SELECT v.id, v.numero, v.data::text AS data, v.total::float AS total, v.forma_pagamento, v.status, cl.id AS cliente_id, cl.nome AS cliente
      FROM venda v LEFT JOIN cliente cl ON cl.id = v.cliente_id WHERE v.casa_id = $1 AND v.data BETWEEN $2 AND $3 ORDER BY v.data DESC, v.numero DESC LIMIT $4 OFFSET $5`, [casaId, de, ate, por, off]);
    return { status: 200, corpo: { de, ate, pagina, dados: r.rows } };
  }
  if (metodo === 'GET' && caminho === '/api/v1/clientes') {
    const r = await consulta(`SELECT id, nome, telefone, email, documento, criado_em FROM cliente WHERE casa_id = $1 ORDER BY nome LIMIT $2 OFFSET $3`, [casaId, por, off]);
    return { status: 200, corpo: { pagina, dados: r.rows } };
  }
  if (metodo === 'GET' && caminho === '/api/v1/produtos') {
    const r = await consulta(`SELECT id, nome, tipo, preco::float AS preco, estoque::float AS estoque, codigo_barras FROM produto WHERE casa_id = $1 AND ativo ORDER BY nome LIMIT $2 OFFSET $3`, [casaId, por, off]);
    return { status: 200, corpo: { pagina, dados: r.rows } };
  }
  if (metodo === 'GET' && caminho === '/api/v1/contas') {
    const sit = q.get('situacao') === 'paga' ? 'baixado' : 'pendente';
    const r = await consulta(`SELECT m.id, m.tipo, m.valor::float AS valor, m.data_caixa::text AS vencimento, m.situacao, c.rotulo AS categoria, cl.nome AS cliente, fo.nome AS fornecedor
      FROM movimento m JOIN categoria c ON c.id = m.categoria LEFT JOIN cliente cl ON cl.id = m.cliente_id LEFT JOIN fornecedor fo ON fo.id = m.fornecedor_id
      WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.tipo IN ('entrada', 'saida') AND m.situacao = $2
      ORDER BY m.data_caixa LIMIT $3 OFFSET $4`, [casaId, sit, por, off]);
    return { status: 200, corpo: { pagina, dados: r.rows } };
  }
  if (metodo === 'GET' && caminho === '/api/v1/dre') {
    const { dreGerencial } = await import('./gerencial.js');
    const d = await dreGerencial(casaId, hoje, { codigo: ['mes', 'mes-anterior', 'ano'].includes(q.get('p')) ? q.get('p') : 'mes' });
    const { grupos, ...resumo } = d.atual;
    return { status: 200, corpo: { periodo: { de: d.periodo.de, ate: d.periodo.ate }, ...resumo } };
  }
  if (metodo === 'POST' && caminho === '/api/v1/clientes') {
    if (!chave.escrita) return { status: 403, corpo: { erro: 'Esta chave é só de leitura.' } };
    const nome = String(corpo?.nome ?? '').trim().slice(0, 120);
    if (!nome) return { status: 422, corpo: { erro: 'nome é obrigatório' } };
    const r = (await consulta(`INSERT INTO cliente (casa_id, nome, telefone, email, documento) VALUES ($1,$2,$3,$4,$5) RETURNING id, nome`,
      [casaId, nome, corpo.telefone ? String(corpo.telefone).replace(/\D/g, '').slice(0, 15) : null, corpo.email ? String(corpo.email).slice(0, 120) : null,
        corpo.documento ? String(corpo.documento).replace(/\D/g, '').slice(0, 14) : null])).rows[0];
    await disparaEvento(casaId, 'cliente.criado', { id: r.id, nome: r.nome, origem: 'api' });
    return { status: 201, corpo: r };
  }
  return { status: 404, corpo: { erro: 'Rota não encontrada.', rotas: ['GET /api/v1/vendas', 'GET /api/v1/clientes', 'GET /api/v1/produtos', 'GET /api/v1/contas', 'GET /api/v1/dre', 'POST /api/v1/clientes'] } };
}

// ---------------------------------------------------------------- webhooks

/** IP de rede interna, loopback, link-local, CGNAT ou reservado (pura). */
export function ipInterno(ip) {
  const s = String(ip ?? '').toLowerCase().replace(/^\[|\]$/g, '');
  const v4 = s.startsWith('::ffff:') ? s.slice(7) : s;
  if (isIP(v4) === 4) {
    const [a, b] = v4.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  if (isIP(s) === 6) return s === '::' || s === '::1' || /^f[cd]/.test(s) || /^fe[89ab]/.test(s);
  return true;
}

/**
 * O destino do webhook é a internet de verdade? Resolve o nome e recusa se
 * QUALQUER endereço for interno (sem isso, um nome apontando para 10.x ou para
 * o metadata do Google passava). `resolve` é trocável nos testes.
 */
export async function destinoPublico(url, { resolve = (h) => lookup(h, { all: true }) } = {}) {
  let host;
  try { host = new URL(url).hostname.replace(/^\[|\]$/g, ''); } catch { return false; }
  if (!host || /^localhost$/i.test(host) || /\.(local|internal|localhost)$/i.test(host)) return false;
  if (isIP(host)) return !ipInterno(host);
  try {
    const ends = await resolve(host);
    return ends.length > 0 && ends.every((e) => !ipInterno(e.address));
  } catch {
    return false;
  }
}

export async function criaWebhook(casaId, { url, eventos = [] }, pessoaId = null, { confere = destinoPublico } = {}) {
  const u = String(url ?? '').trim();
  if (!/^https:\/\/[^\s/$.?#].[^\s]*$/i.test(u) || u.length > 300) return { erro: 'Use uma URL https completa.' };
  if (!(await confere(u))) return { erro: 'Endereço interno (ou que não existe) não é permitido. Use o endereço público do seu sistema.' };
  const ev = eventos.filter((e) => EVENTOS.includes(e));
  if (!ev.length) return { erro: 'Escolha pelo menos um evento.' };
  const segredo = randomBytes(24).toString('base64url');
  const c = cifra(segredo, 100);
  if (!c) return { erro: 'Servidor sem chave de cifra.' };
  await consulta('INSERT INTO webhook (casa_id, url, segredo, segredo_chave, eventos) VALUES ($1,$2,$3,$4,$5)', [casaId, u, c.dado, c.versao, ev]);
  await audita(casaId, { pessoaId, entidade: 'webhook', acao: 'criou', depois: { url: u, eventos: ev } });
  return { ok: true, segredo };
}

export async function webhooksDaCasa(casaId) {
  return (await consulta(`SELECT id, url, eventos, ativo, criado_em, ultimo_status, ultimo_em FROM webhook WHERE casa_id = $1 ORDER BY criado_em DESC`, [casaId])).rows;
}

export async function apagaWebhook(casaId, id, pessoaId = null) {
  const r = await consulta('DELETE FROM webhook WHERE id = $1 AND casa_id = $2 RETURNING url', [id, casaId]);
  if (r.rowCount) await audita(casaId, { pessoaId, entidade: 'webhook', entidadeId: id, acao: 'apagou', antes: { url: r.rows[0].url } });
  return { ok: true };
}

/** Enfileira o evento para os webhooks da empresa que o assinam (não espera a entrega). */
export async function disparaEvento(casaId, evento, dados) {
  const hooks = (await consulta(`SELECT id FROM webhook WHERE casa_id = $1 AND ativo AND $2 = ANY(eventos)`, [casaId, evento]).catch(() => ({ rows: [] }))).rows;
  for (const h of hooks) {
    await consulta('INSERT INTO webhook_envio (webhook_id, evento, corpo) VALUES ($1,$2,$3)', [h.id, evento, JSON.stringify({ evento, em: new Date().toISOString(), dados })]);
  }
  return hooks.length;
}

export const assina = (segredo, corpo) => createHmac('sha256', segredo).update(corpo).digest('hex');

/**
 * Entrega o que estiver na fila (chamado pelo job). `enviar` e `confere` são
 * trocáveis nos testes. O destino é conferido de novo a cada envio (o nome pode
 * ter passado a apontar para dentro) e redirecionamento NÃO é seguido.
 * Cabeçalhos: x-zappy-assinatura = HMAC(corpo) (o de sempre) e, para quem quiser
 * barrar reenvio, x-zappy-momento (segundos) + x-zappy-assinatura-v2 = HMAC("momento.corpo").
 */
export async function entregaFila({ enviar = fetch, limite = 50, confere = enviar === fetch ? destinoPublico : async () => true } = {}) {
  // reserva os envios (empurra proxima_em 10 min) antes de enviar: outra instância
  // rodando o mesmo job não pega os mesmos (SKIP LOCKED) — cada envio sai uma vez
  const fila = (await consulta(
    `WITH pega AS (
       SELECT e.id FROM webhook_envio e JOIN webhook w ON w.id = e.webhook_id
        WHERE e.entregue_em IS NULL AND e.proxima_em <= now() AND e.tentativas < 5 AND w.ativo
        ORDER BY e.proxima_em LIMIT $1 FOR UPDATE OF e SKIP LOCKED)
     UPDATE webhook_envio e SET proxima_em = now() + interval '10 minutes' FROM pega, webhook w
      WHERE e.id = pega.id AND w.id = e.webhook_id
      RETURNING e.id, e.evento, e.corpo, e.tentativas, w.id AS webhook_id, w.url, w.segredo, w.segredo_chave`, [limite])).rows;
  let ok = 0;
  for (const e of fila) {
    const corpo = JSON.stringify(e.corpo);
    const segredo = decifra(e.segredo, e.segredo_chave);
    let status = 0;
    const momento = String(Math.floor(Date.now() / 1000));
    try {
      if (await confere(e.url)) {
        const r = await enviar(e.url, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10000), body: corpo,
          headers: { 'content-type': 'application/json', 'x-zappy-evento': e.evento, 'x-zappy-assinatura': assina(segredo ?? '', corpo),
            'x-zappy-momento': momento, 'x-zappy-assinatura-v2': assina(segredo ?? '', `${momento}.${corpo}`) } });
        status = r.status;
      }
    } catch { status = 0; }
    const entregue = status >= 200 && status < 300;
    await consulta(`UPDATE webhook_envio SET tentativas = tentativas + 1, ultimo_status = $2, entregue_em = CASE WHEN $3 THEN now() END,
      proxima_em = now() + make_interval(mins => $4) WHERE id = $1`, [e.id, status, entregue, ESPERA_MIN[Math.min(e.tentativas, 4)]]);
    await consulta('UPDATE webhook SET ultimo_status = $2, ultimo_em = now() WHERE id = $1', [e.webhook_id, status]);
    if (entregue) ok++;
  }
  return { tentadas: fila.length, entregues: ok };
}
