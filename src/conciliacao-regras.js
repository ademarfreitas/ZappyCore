/**
 * Conciliação bancária por regras, com nota de confiança (0 a 100).
 *
 * Para cada linha pendente do extrato (OFX ou CSV), o lançamento mais
 * provável ganha uma nota que soma:
 *   · valor  — exato: 60 (valor diferente não é candidato: confirmar exige o
 *              mesmo valor — o que falta pagar ou o que foi pago);
 *   · data   — mesmo dia: 25; 1 dia: 20; 2: 15; 3: 10; até 7: 5;
 *   · quem   — o CPF/CNPJ do cliente ou fornecedor aparece na linha: 15; o
 *              nome parecido: até 12 (pela parte do nome que aparece);
 *   · único  — é o único lançamento em aberto com esse valor perto da data: +5.
 * (no máximo 100). Valor exato no mesmo dia e único dá 90: entra no "aceitar
 * em lote" (≥ 90). Valor exato no mesmo dia, com dois candidatos, dá 85: o
 * usuário escolhe.
 *
 * Sem lançamento que sirva, as regras dizem o que CRIAR (com um clique):
 *   · do usuário: "se a descrição contém X, categoria Y" (regra_conciliacao),
 *     a de texto mais longo ganha — confiança 95;
 *   · a padrão: tarifa bancária (tarifa, pacote/cesta de serviços, manutenção
 *     de conta, anuidade, IOF) numa saída → "Juros e tarifas bancárias" — 90.
 * Um lançamento que já existe ganha da regra (criar duplicaria).
 */
import { consulta } from './banco.js';
import { concilia } from './conciliacao.js';
import { audita } from './auditoria.js';
import { sugestoesDoExtrato } from './pdv/repasse.js';
import { ehMesFechado, mensagemMesFechado } from './fechamento.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
export const LOTE_MINIMO = 90;
export const CATEGORIA_TARIFA = 'juros_tarifas';

/** minúsculo, sem acento, só letras, números e espaço. Pura. */
export const normaliza = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Os CPFs/CNPJs (só os dígitos) que aparecem num texto, com ou sem pontuação. Pura. */
export function documentosDoTexto(t) {
  const achados = String(t ?? '').match(/\d[\d./-]{9,20}\d/g) ?? [];
  return [...new Set(achados.map((x) => x.replace(/\D/g, '')).filter((d) => d.length === 11 || d.length === 14))];
}

const VAZIAS = new Set(['ltda', 'me', 'mei', 'epp', 'eireli', 'sa', 'de', 'da', 'do', 'das', 'dos', 'e', 'comercio', 'servicos', 'industria', 'cia', 'pix', 'ted', 'doc']);

/** Quanto do nome (0 a 1) aparece no texto da linha: a fração das palavras do nome, sem as vazias. Pura. */
export function semelhancaDeNome(texto, nome) {
  const palavras = normaliza(nome).split(' ').filter((p) => p.length >= 3 && !VAZIAS.has(p));
  if (!palavras.length) return 0;
  const t = ` ${normaliza(texto)} `;
  return palavras.filter((p) => t.includes(` ${p} `)).length / palavras.length;
}

const diasEntre = (a, b) => Math.round(Math.abs(Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86400000);

/**
 * Pura. A nota de um candidato para a linha. `linha` = { data, valor, memo,
 * documento }; `cand` = { valor (o que falta ou o pago), data, quem, documento };
 * `unico` = é o único candidato com o valor exato. Devolve { confianca, motivos } ou null.
 */
export function pontua(linha, cand, { unico = false } = {}) {
  const alvo = cent(Math.abs(linha.valor)), v = cent(cand.valor);
  let pontos = 0;
  const motivos = [];
  if (v !== alvo) return null;
  pontos += 60; motivos.push('valor exato');
  const d = diasEntre(linha.data, cand.data);
  const pd = d === 0 ? 25 : d === 1 ? 20 : d === 2 ? 15 : d === 3 ? 10 : d <= 7 ? 5 : 0;
  pontos += pd;
  motivos.push(d === 0 ? 'mesmo dia' : `${d} dia${d === 1 ? '' : 's'} de diferença`);
  if (cand.quem) {
    const docs = new Set([...documentosDoTexto(linha.memo), ...(linha.documento ? [linha.documento] : [])]);
    const docCand = String(cand.documento ?? '').replace(/\D/g, '');
    if (docCand && docs.has(docCand)) { pontos += 15; motivos.push(`CPF/CNPJ de ${cand.quem}`); }
    else {
      const s = semelhancaDeNome(linha.memo, cand.quem);
      if (s > 0) { pontos += Math.round(12 * s); motivos.push(`nome parecido com ${cand.quem}`); }
    }
  }
  if (unico) { pontos += 5; motivos.push('único com esse valor'); }
  return { confianca: Math.min(100, pontos), motivos };
}

const TARIFA = /\b(tarifa|tar|pacote (de )?serv|cesta (de )?serv|manut(encao)? (de )?conta|anuidade|iof|tx (de )?manut)/;

/**
 * Pura. A regra que serve para a linha (para CRIAR o lançamento), ou null.
 * `regras`: [{ id, contem (normalizado), sentido, categoria }].
 */
export function regraQueServe(linha, regras) {
  const t = ` ${normaliza(linha.memo)} `;
  const sentido = linha.valor > 0 ? 'entrada' : 'saida';
  const doUsuario = regras
    .filter((r) => (r.sentido === 'qualquer' || r.sentido === sentido) && t.includes(` ${r.contem} `))
    .sort((a, b) => b.contem.length - a.contem.length)[0];
  if (doUsuario) return { categoria: doUsuario.categoria, regraId: doUsuario.id, confianca: 95, motivo: `regra: contém “${doUsuario.contem}”` };
  if (sentido === 'saida' && TARIFA.test(t)) return { categoria: CATEGORIA_TARIFA, regraId: null, confianca: 90, motivo: 'tarifa bancária' };
  return null;
}

// --------------------------------------------------------------- regras do usuário

export async function regrasDaCasa(casaId) {
  return (await consulta(
    `SELECT r.id, r.contem, r.sentido, r.categoria, c.rotulo FROM regra_conciliacao r JOIN categoria c ON c.id = r.categoria
      WHERE r.casa_id = $1 ORDER BY length(r.contem) DESC, r.contem`, [casaId])).rows;
}

export async function criaRegra(casaId, { contem, sentido = 'qualquer', categoria, pessoaId = null }) {
  const t = normaliza(contem).slice(0, 60);
  if (t.length < 2) return { erro: 'Digite o texto que a descrição do banco contém (pelo menos 2 letras).' };
  if (!['entrada', 'saida', 'qualquer'].includes(sentido)) return { erro: 'Escolha entrada, saída ou qualquer.' };
  const cat = (await consulta(`SELECT id FROM categoria WHERE id = $1 AND escopo = 'negocio'`, [categoria])).rows[0];
  if (!cat) return { erro: 'Escolha a categoria.' };
  const r = (await consulta(
    `INSERT INTO regra_conciliacao (casa_id, contem, sentido, categoria, pessoa_id) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (casa_id, contem, sentido) DO UPDATE SET categoria = EXCLUDED.categoria RETURNING id`, [casaId, t, sentido, cat.id, pessoaId])).rows[0];
  await audita(casaId, { pessoaId, entidade: 'regra_conciliacao', entidadeId: r.id, acao: 'criou', depois: { contem: t, sentido, categoria: cat.id } });
  return { ok: true, id: r.id };
}

export async function apagaRegra(casaId, id, { pessoaId = null } = {}) {
  const r = await consulta('DELETE FROM regra_conciliacao WHERE id = $1 AND casa_id = $2 RETURNING contem, categoria', [id, casaId]);
  if (r.rowCount) await audita(casaId, { pessoaId, entidade: 'regra_conciliacao', entidadeId: id, acao: 'apagou', antes: r.rows[0] });
}

// --------------------------------------------------------------- sugestões

/** Os lançamentos que podem ser o par da linha: mesmo sentido, mesmo valor, até 7 dias, ainda sem linha. */
async function candidatos(casaId, l) {
  const alvo = Math.abs(l.valor);
  return (await consulta(
    `SELECT m.id, m.situacao, c.rotulo AS categoria,
            (CASE WHEN m.situacao = 'pendente' THEN m.valor - COALESCE(m.valor_baixado, 0) ELSE m.valor END)::float AS valor,
            (CASE WHEN m.situacao = 'baixado' THEN COALESCE(m.baixado_em, m.data_caixa) ELSE m.data_caixa END)::text AS data,
            COALESCE(cl.nome, fo.nome) AS quem, COALESCE(cl.documento, fo.documento) AS documento
       FROM movimento m JOIN categoria c ON c.id = m.categoria
       LEFT JOIN cliente cl ON cl.id = m.cliente_id LEFT JOIN fornecedor fo ON fo.id = m.fornecedor_id
      WHERE m.casa_id = $1 AND m.cancelado_em IS NULL AND m.bolso = 'negocio' AND NOT COALESCE(m.auto_liquida, false)
        AND m.tipo = $2
        AND (CASE WHEN m.situacao = 'pendente' THEN m.valor - COALESCE(m.valor_baixado, 0) ELSE m.valor END) = $3
        AND abs((CASE WHEN m.situacao = 'baixado' THEN COALESCE(m.baixado_em, m.data_caixa) ELSE m.data_caixa END) - $4::date) <= 7
        AND NOT EXISTS (SELECT 1 FROM extrato_bancario x WHERE x.movimento_id = m.id)
      LIMIT 30`, [casaId, l.valor > 0 ? 'entrada' : 'saida', alvo, l.data])).rows;
}

/**
 * Para cada linha: { melhor (o lançamento com a maior nota, ou null), regra
 * (o que criar, ou null), sugestao (a que vale: o lançamento, se houver; senão
 * a regra), alternativas (quantos candidatos) }.
 */
export async function sugestoesPontuadas(casaId, linhas) {
  const regras = await regrasDaCasa(casaId);
  const res = new Map();
  for (const l of linhas) {
    const cs = await candidatos(casaId, l);
    const notas = cs.map((c) => ({ ...c, ...pontua(l, c, { unico: cs.length === 1 }) })).filter((c) => c.confianca !== undefined)
      .sort((a, b) => b.confianca - a.confianca || (a.situacao === 'pendente' ? -1 : 1));
    const melhor = notas[0] ?? null;
    const regra = regraQueServe(l, regras);
    const sugestao = melhor ? { tipo: 'movimento', id: melhor.id, confianca: melhor.confianca, motivos: melhor.motivos, categoria: melhor.categoria, quem: melhor.quem, data: melhor.data, situacao: melhor.situacao }
      : regra ? { tipo: 'regra', categoria: regra.categoria, confianca: regra.confianca, motivos: [regra.motivo] } : null;
    res.set(l.id, { melhor, regra, sugestao, alternativas: notas.length });
  }
  return res;
}

/** As linhas pendentes que não são depósito da maquininha (essas vão pelo repasse). */
async function pendentes(casaId) {
  return (await consulta(
    `SELECT id, data::text AS data, valor::float AS valor, memo, documento FROM extrato_bancario
      WHERE casa_id = $1 AND situacao = 'pendente' ORDER BY data, id LIMIT 1000`, [casaId])).rows;
}

/**
 * Aceita de uma vez as sugestões com confiança ≥ `minimo`: confirma o
 * lançamento sugerido (dando baixa se estava em aberto) ou cria o da regra.
 * Um lançamento serve a uma linha só: a de nota maior fica com ele.
 */
/** As linhas que o lote aceitaria: [{ l, s }], a nota maior primeiro. */
async function filaDoLote(casaId, minimo) {
  const linhas = await pendentes(casaId);
  if (!linhas.length) return [];
  const sug = await sugestoesPontuadas(casaId, linhas);
  // o depósito da maquininha vai pelo repasse (pdv/repasse.js): regra nenhuma cria lançamento para ele
  const cartao = await sugestoesDoExtrato(casaId, linhas);
  return linhas.map((l) => ({ l, s: sug.get(l.id)?.sugestao })).filter((x) => x.s && x.s.confianca >= minimo && !(x.s.tipo === 'regra' && cartao.has(x.l.id)))
    .sort((a, b) => b.s.confianca - a.s.confianca);
}

/** Quantas linhas o "aceitar em lote" pegaria agora, e quanto somam (para a proposta do agente). */
export async function previaDoLote(casaId, { minimo = LOTE_MINIMO } = {}) {
  const fila = await filaDoLote(casaId, minimo);
  return { quantas: fila.length, valor: cent(fila.reduce((s, x) => s + Math.abs(Number(x.l.valor)), 0)) };
}

export async function aceitaEmLote(casaId, { minimo = LOTE_MINIMO, pessoaId = null } = {}) {
  const fila = await filaDoLote(casaId, minimo);
  let feitas = 0, criadas = 0;
  // linha de mês fechado (fechamento.js): o banco recusa; o lote pula ela e segue com as outras
  const tenta = (f) => f().catch((e) => { if (ehMesFechado(e)) return { erro: mensagemMesFechado(e) }; throw e; });
  const usados = new Set();
  for (const { l, s } of fila) {
    if (s.tipo === 'movimento') {
      if (usados.has(s.id)) continue;
      const r = await tenta(() => concilia(casaId, l.id, { movimentoId: s.id, pessoaId }));
      if (r.ok) { feitas++; usados.add(s.id); }
    } else {
      const r = await tenta(() => concilia(casaId, l.id, { categoria: s.categoria, pessoaId }));
      if (r.ok) { feitas++; criadas++; }
    }
  }
  return { feitas, criadas };
}
