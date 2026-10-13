/**
 * Campanha: uma mensagem para um grupo de clientes, mandada um a um pelo
 * WhatsApp do próprio dono (link wa.me: sem custo da Meta, sem risco de
 * bloqueio por disparo em massa, com a voz da empresa).
 *
 * O grupo é um filtro (segmento, etiqueta, cidade, produto comprado, os que
 * mais compram, aniversariantes). Oferta só vai para quem aceitou receber
 * (LGPD); relacionamento (pós-venda, aniversário, agradecimento) vai para
 * todos com telefone.
 *
 * O RETORNO: quem recebeu e comprou nos 7 dias seguintes, e quanto.
 */
import { consulta, transacao } from '../banco.js';
import { SEGMENTOS } from './metricas.js';
import { preenche, linkZap } from './acoes.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const JANELA_RETORNO = 7;

/** O filtro, só com o que vale. Pura. */
export function filtroLimpo(f) {
  const x = {};
  if (SEGMENTOS[f?.segmento]) x.segmento = f.segmento;
  const et = String(f?.etiqueta ?? '').trim().toLowerCase().slice(0, 30);
  if (et) x.etiqueta = et;
  const cid = String(f?.cidade ?? '').trim().slice(0, 80);
  if (cid) x.cidade = cid;
  if (UUID.test(f?.produto ?? '')) x.produto = f.produto;
  if (f?.maiores === '1' || f?.maiores === true) x.maiores = true;
  if (f?.aniversario === '1' || f?.aniversario === true) x.aniversario = true;
  if (f?.deve === '1' || f?.deve === true) x.deve = true;
  if (f?.ofertas === '1' || f?.ofertas === true) x.ofertas = true;
  return x;
}

/** Quem entra no filtro. `compradores` = Set de ids que compraram o produto do filtro. Pura. */
export function filtraClientes(clientes, filtro, { compradores = null } = {}) {
  const norm = (s) => String(s ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  return clientes.filter((c) => (!filtro.segmento || c.segmento === filtro.segmento)
    && (!filtro.etiqueta || (c.etiquetas ?? []).includes(filtro.etiqueta))
    && (!filtro.cidade || norm(c.cidade) === norm(filtro.cidade))
    && (!filtro.produto || (compradores && compradores.has(c.id)))
    && (!filtro.maiores || c.maior)
    && (!filtro.aniversario || (c.aniversarioEm !== null && c.aniversarioEm <= 30))
    && (!filtro.deve || c.deve > 0)
    && (!filtro.ofertas || c.ofertas));
}

/** Os ids de quem já comprou um produto. */
export async function compradoresDoProduto(casaId, produtoId) {
  if (!produtoId) return null;
  const r = await consulta(
    `SELECT DISTINCT v.cliente_id FROM venda_item i JOIN venda v ON v.id = i.venda_id AND v.casa_id = i.casa_id
      WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.cliente_id IS NOT NULL AND i.produto_id = $2`, [casaId, produtoId]);
  return new Set(r.rows.map((x) => x.cliente_id));
}

/** Confere o formulário da campanha. Pura. */
export function validaCampanha(f) {
  const erros = {};
  const nome = String(f.nome ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!nome) erros.nome = 'Dê um nome (ex.: "Volta às aulas").';
  const mensagem = String(f.mensagem ?? '').replace(/\r\n/g, '\n').trim().slice(0, 1000);
  if (mensagem.length < 5) erros.mensagem = 'Escreva a mensagem.';
  const tipo = f.tipo === 'relacionamento' ? 'relacionamento' : 'oferta';
  const filtro = filtroLimpo(f);
  return Object.keys(erros).length ? { ok: false, erros } : { ok: true, dados: { nome, mensagem, tipo, filtro } };
}

export async function criaCampanha(casaId, d, { pessoaId = null } = {}) {
  return transacao(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 371))', [casaId]);
    const numero = (await c.query('SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM campanha WHERE casa_id = $1', [casaId])).rows[0].n;
    const r = (await c.query(
      'INSERT INTO campanha (casa_id, numero, nome, filtro, mensagem, tipo, criado_por) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
      [casaId, numero, d.nome, JSON.stringify(d.filtro), d.mensagem, d.tipo, pessoaId])).rows[0];
    return { ok: true, id: r.id, numero };
  });
}

export async function campanhaDaCasa(casaId, id) {
  return (await consulta(
    `SELECT id, numero, nome, filtro, mensagem, tipo, criado_em FROM campanha WHERE id = $1 AND casa_id = $2`, [id, casaId])).rows[0] ?? null;
}

/**
 * A fila da campanha: os clientes do filtro (oferta: só quem aceitou), com a
 * mensagem de cada um e se já foi.
 */
export async function filaDaCampanha(casaId, campanha, medidas, { empresa = '' } = {}) {
  const filtro = { ...campanha.filtro, ofertas: campanha.tipo === 'oferta' ? true : campanha.filtro.ofertas };
  const compradores = await compradoresDoProduto(casaId, filtro.produto);
  const enviados = new Map((await consulta('SELECT cliente_id, enviado_em FROM campanha_envio WHERE campanha_id = $1', [campanha.id])).rows
    .map((x) => [x.cliente_id, x.enviado_em]));
  // quem pediu para sair (respondeu SAIR) não recebe — nem oferta, nem relacionamento
  const todos = filtraClientes(medidas.clientes, filtro, { compradores }).filter((c) => !c.descadastrado);
  // quem já recebeu continua na lista (mesmo que tenha mudado de segmento)
  const ids = new Set(todos.map((c) => c.id));
  for (const id of enviados.keys()) if (!ids.has(id)) { const c = medidas.clientes.find((x) => x.id === id); if (c && !c.descadastrado) todos.push(c); }
  const fila = todos.map((c) => {
    const msg = preenche(campanha.mensagem, { nome: c.nome, empresa });
    return { id: c.id, nome: c.nome, telefone: c.telefone, segmento: c.segmento, total: c.total, msg, zap: linkZap(c.telefone, msg), enviado: enviados.get(c.id) ?? null };
  });
  // sem telefone não entra na fila, mas a tela diz quantos ficaram de fora
  const semTelefone = fila.filter((x) => !x.zap).length;
  const saiu = filtraClientes(medidas.clientes, filtro, { compradores }).filter((c) => c.descadastrado).length;
  const semAceite = campanha.tipo === 'oferta'
    ? filtraClientes(medidas.clientes, { ...campanha.filtro, ofertas: false }, { compradores }).filter((c) => !c.ofertas).length : 0;
  return { fila: fila.filter((x) => x.zap).sort((a, b) => (!!a.enviado - !!b.enviado) || b.total - a.total), semTelefone, semAceite, saiu };
}

export async function registraEnvio(casaId, campanhaId, clienteId) {
  await consulta(
    `INSERT INTO campanha_envio (campanha_id, casa_id, cliente_id)
     SELECT $2, $1, $3 WHERE EXISTS (SELECT 1 FROM campanha WHERE id = $2 AND casa_id = $1)
        AND EXISTS (SELECT 1 FROM cliente WHERE id = $3 AND casa_id = $1)
     ON CONFLICT DO NOTHING`, [casaId, campanhaId, clienteId]);
}

/** O retorno de cada campanha: enviados, quem comprou em até 7 dias e quanto. */
export async function campanhasComRetorno(casaId, id = null) {
  return (await consulta(
    `SELECT c.id, c.numero, c.nome, c.tipo, c.filtro, c.criado_em,
            count(e.cliente_id)::int AS enviados,
            count(DISTINCT r.cliente_id)::int AS compraram,
            COALESCE(sum(r.total), 0)::float AS vendido
       FROM campanha c
       LEFT JOIN campanha_envio e ON e.campanha_id = c.id
       LEFT JOIN LATERAL (
         SELECT v.cliente_id, sum(v.total) AS total FROM venda v
          WHERE v.casa_id = c.casa_id AND v.cliente_id = e.cliente_id AND v.status = 'confirmada'
            AND v.criado_em >= e.enviado_em AND v.criado_em < e.enviado_em + make_interval(days => ${JANELA_RETORNO})
          GROUP BY v.cliente_id) r ON true
      WHERE c.casa_id = $1 AND ($2::uuid IS NULL OR c.id = $2)
      GROUP BY c.id ORDER BY c.criado_em DESC LIMIT 50`, [casaId, id])).rows;
}
