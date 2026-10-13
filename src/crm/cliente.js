/**
 * O lado do cliente no CRM: os dados de relacionamento (aniversário, origem,
 * aceite de ofertas, próximo passo), as etiquetas, as anotações e a linha do
 * tempo com tudo o que aconteceu com ele.
 */
import { consulta } from '../banco.js';
import { ORIGENS } from './metricas.js';

const limpa = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const dataValida = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v ?? '') && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) ? v : null);

/** "Noiva", "  revenda " → "noiva", "revenda". Só letras, números, espaço e hífen. */
export function etiquetaLimpa(t) {
  const e = String(t ?? '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N} -]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 30);
  return e.length ? e : null;
}

/**
 * Dados sensíveis (LGPD, art. 5º II) não viram etiqueta de marketing: saúde,
 * religião, política, orientação sexual, origem racial, biometria.
 */
const SENSIVEIS = /(doen[cç]|diabet|cancer|hiv|gravid|gestant|depress|ansiedad|remedio|psiquiat|religi|evangel|catolic|espirit|umband|candombl|igreja|partido|petista|bolsonar|lula|gay|lesbic|\btrans\b|bissex|negr[oa]|pard[oa]|indigen|biometr|deficien)/i;
// compara sem acento: "diabético", "evangélica", "católico" caem no mesmo radical
export const etiquetaSensivel = (e) => SENSIVEIS.test(String(e ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, ''));

/** Confere o formulário de relacionamento. Pura. */
export function validaRelacionamento(f, hoje) {
  const erros = {};
  const aniversario = f.aniversario ? dataValida(f.aniversario) : null;
  if (f.aniversario && !aniversario) erros.aniversario = 'Data inválida.';
  if (aniversario && aniversario > hoje) erros.aniversario = 'O aniversário não pode estar no futuro.';
  const origem = f.origem && ORIGENS[f.origem] ? f.origem : null;
  const proximoContato = f.proximo_contato ? dataValida(f.proximo_contato) : null;
  if (f.proximo_contato && !proximoContato) erros.proximo_contato = 'Data inválida.';
  const proximoPasso = limpa(f.proximo_passo, 200) || null;
  if (proximoPasso && !proximoContato) erros.proximo_contato = 'Diga quando.';
  return Object.keys(erros).length ? { ok: false, erros }
    : { ok: true, dados: { aniversario, origem, proximoContato, proximoPasso, ofertas: f.ofertas === '1' || f.ofertas === 'on' || f.ofertas === true } };
}

export async function salvaRelacionamento(casaId, clienteId, d, { origemDoAceite = 'painel' } = {}) {
  // o aceite guarda QUANDO e DE ONDE (prova do consentimento); desmarcar apaga
  await consulta(
    `UPDATE cliente SET aniversario = $3, origem = $4, proximo_contato = $5, proximo_passo = $6,
            ofertas_aceite_em = CASE WHEN $7 THEN COALESCE(ofertas_aceite_em, now()) ELSE NULL END,
            ofertas_origem = CASE WHEN $7 THEN COALESCE(ofertas_origem, $8) ELSE NULL END
      WHERE id = $2 AND casa_id = $1`,
    [casaId, clienteId, d.aniversario, d.origem, d.proximoContato, d.proximoPasso, d.ofertas, origemDoAceite]);
}

/** Marca o próximo passo (do botão rápido e do WhatsApp). */
export async function marcaProximoPasso(casaId, clienteId, { data, passo }) {
  await consulta('UPDATE cliente SET proximo_contato = $3, proximo_passo = $4 WHERE id = $2 AND casa_id = $1',
    [casaId, clienteId, dataValida(data), limpa(passo, 200) || null]);
}

export async function adicionaEtiqueta(casaId, clienteId, texto) {
  const e = etiquetaLimpa(texto);
  if (!e) return { erro: 'Escreva a etiqueta.' };
  if (etiquetaSensivel(e)) return { erro: 'Essa etiqueta descreve um dado sensível (saúde, religião, política…). Pela LGPD, não use para marketing.' };
  const n = (await consulta('SELECT count(*)::int AS n FROM cliente_etiqueta WHERE cliente_id = $1', [clienteId])).rows[0].n;
  if (n >= 20) return { erro: 'No máximo 20 etiquetas por cliente.' };
  await consulta('INSERT INTO cliente_etiqueta (casa_id, cliente_id, etiqueta) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [casaId, clienteId, e]);
  return { ok: true, etiqueta: e };
}

export async function removeEtiqueta(casaId, clienteId, texto) {
  await consulta('DELETE FROM cliente_etiqueta WHERE casa_id = $1 AND cliente_id = $2 AND etiqueta = $3', [casaId, clienteId, etiquetaLimpa(texto)]);
}

/** As etiquetas mais usadas da empresa (para sugerir e para o filtro). */
export async function etiquetasDaCasa(casaId) {
  return (await consulta('SELECT etiqueta, count(*)::int AS n FROM cliente_etiqueta WHERE casa_id = $1 GROUP BY 1 ORDER BY n DESC, 1 LIMIT 40', [casaId])).rows;
}

export async function adicionaNota(casaId, clienteId, texto, pessoaId = null) {
  const t = String(texto ?? '').trim().slice(0, 1000);
  if (!t) return { erro: 'Escreva a anotação.' };
  await consulta('INSERT INTO cliente_nota (casa_id, cliente_id, texto, pessoa_id) VALUES ($1, $2, $3, $4)', [casaId, clienteId, t, pessoaId]);
  return { ok: true };
}

export async function apagaNota(casaId, notaId) {
  await consulta('DELETE FROM cliente_nota WHERE id = $2 AND casa_id = $1', [casaId, notaId]);
}

/**
 * A linha do tempo: vendas, pagamentos, orçamentos, devoluções, cobranças,
 * campanhas, oportunidades e anotações — o mais novo em cima.
 */
export async function linhaDoTempo(casaId, clienteId, limite = 40) {
  const r = await consulta(
    `SELECT * FROM (
       -- a venda lançada depois (no dia seguinte, ou importada) fica no dia em que aconteceu
       SELECT 'venda' AS tipo, CASE WHEN (v.criado_em AT TIME ZONE 'America/Sao_Paulo')::date = v.data THEN v.criado_em
                                    ELSE (v.data::timestamp + interval '12 hours') AT TIME ZONE 'America/Sao_Paulo' END AS quando, 'Venda nº ' || v.numero AS titulo, v.total::float AS valor, NULL::text AS texto,
              NULL::text AS link, NULL::uuid AS id
         FROM venda v WHERE v.casa_id = $1 AND v.cliente_id = $2 AND v.status = 'confirmada'
       UNION ALL
       -- um item por pagamento (livro movimento_baixa), parcial incluído, na data dele
       SELECT 'pagamento', (b.data::timestamp + interval '12 hours') AT TIME ZONE 'America/Sao_Paulo', 'Pagou', b.valor::float,
              CASE WHEN m.parcela_total > 1 THEN 'parcela ' || m.parcela_n || '/' || m.parcela_total END, NULL, NULL
         FROM movimento_baixa b JOIN movimento m ON m.id = b.movimento_id
        WHERE m.casa_id = $1 AND m.cliente_id = $2 AND m.tipo = 'entrada'
          AND m.cancelado_em IS NULL AND m.venda_id IS NOT NULL
          AND b.data > (SELECT v2.data FROM venda v2 WHERE v2.id = m.venda_id)
       UNION ALL
       SELECT 'orcamento', COALESCE(p.respondido_em, p.enviado_em, p.criado_em),
              'Orçamento nº ' || p.numero || ' · ' || CASE p.status WHEN 'rascunho' THEN 'rascunho' WHEN 'enviado' THEN 'enviado'
                WHEN 'aprovado' THEN 'aprovado' WHEN 'recusado' THEN 'recusado' ELSE 'cancelado' END,
              p.total::float, p.motivo, '/orcamentos/' || p.id, NULL
         FROM proposta p WHERE p.casa_id = $1 AND p.cliente_id = $2
       UNION ALL
       SELECT 'devolucao', d.criado_em, 'Devolução nº ' || d.numero, d.valor::float, d.motivo, NULL, NULL
         FROM devolucao d JOIN venda v ON v.id = d.venda_id WHERE d.casa_id = $1 AND v.cliente_id = $2
       UNION ALL
       SELECT 'cobranca', o.criada_em, 'Cobrança enviada pelo WhatsApp', (o.efeitos->>'valor')::float, NULL, NULL, NULL
         FROM operacao o WHERE o.casa_id = $1 AND o.acao = 'cobranca' AND o.interpretacao->>'clienteId' = $2::text
       UNION ALL
       SELECT 'campanha', ce.enviado_em, 'Campanha: ' || c.nome, NULL, NULL, '/crm/campanhas/' || c.id, NULL
         FROM campanha_envio ce JOIN campanha c ON c.id = ce.campanha_id WHERE ce.casa_id = $1 AND ce.cliente_id = $2
       UNION ALL
       SELECT 'oportunidade', o.criado_em, 'Oportunidade: ' || o.titulo || CASE o.etapa WHEN 'ganho' THEN ' · ganha' WHEN 'perdido' THEN ' · perdida' ELSE '' END,
              o.valor::float, NULL, '/crm/oportunidades/' || o.id, NULL
         FROM oportunidade o WHERE o.casa_id = $1 AND o.cliente_id = $2
       UNION ALL
       SELECT 'nota', n.criado_em, COALESCE(pe.nome, 'Anotação'), NULL, n.texto, NULL, n.id
         FROM cliente_nota n LEFT JOIN pessoa pe ON pe.id = n.pessoa_id WHERE n.casa_id = $1 AND n.cliente_id = $2
     ) x ORDER BY quando DESC LIMIT $3`, [casaId, clienteId, limite]);
  return r.rows;
}
