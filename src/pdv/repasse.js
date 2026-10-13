/**
 * Conciliação da maquininha: um depósito da operadora paga várias vendas de
 * uma vez, já sem a taxa. Aqui o depósito (do extrato OFX ou digitado) acha
 * as vendas no cartão que ele pagou, mostra a taxa que a operadora cobrou de
 * verdade contra a contratada, e, confirmado:
 *
 *   · os recebíveis e as taxas daquelas vendas ficam "repassados" (e pagos,
 *     se ainda estavam a cair);
 *   · a diferença de taxa vira lançamento (cobrou mais) ou abate a taxa
 *     prevista (cobrou menos) — a margem do relatório fica a real;
 *   · o dinheiro passa da conta "maquininha (a receber)" para o banco;
 *   · a linha do extrato fica conciliada.
 *
 * O "a receber" de cada venda é a unidade: (venda, dia previsto), com o bruto
 * e a taxa dela naquele dia. Estorno no cartão (devolução) entra negativo: a
 * operadora desconta do depósito.
 */
import { consulta, transacao } from '../banco.js';
import { contasPdv } from './config.js';
import { audita } from '../auditoria.js';
import { taxaContratadaDoRepasse, MARGEM_ALERTA } from './recebiveis.js';
import { registraBaixa, sincronizaComLivro } from '../baixas.js';

const cent = (v) => Math.round((Number(v) || 0) * 100) / 100;
const somaDias = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** A diferença aceita entre o depósito e o líquido previsto: R$ 0,10 ou 1,5% do bruto (taxa diferente da contratada). */
export const tolerancia = (bruto) => Math.max(0.1, Math.abs(bruto) * 0.015);

/**
 * Pura. Acha as vendas que o depósito paga. `unidades`: [{ chave, dia, bruto,
 * taxa, liquido }]. Tenta, nesta ordem: um dia só; dias seguidos (o fim de
 * semana que cai junto na segunda); todo o atrasado até o dia; e, por fim,
 * uma combinação exata de vendas. Fica a de menor diferença. null se nada fecha.
 */
export function encontraRepasse(depositado, dia, unidades, { antes = 7, depois = 3 } = {}) {
  const alvo = cent(depositado);
  if (!(alvo > 0)) return null;
  const de = somaDias(dia, -antes), ate = somaDias(dia, depois);
  const janela = unidades.filter((u) => u.dia >= de && u.dia <= ate).sort((a, b) => a.dia.localeCompare(b.dia) || a.chave.localeCompare(b.chave));
  if (!janela.length) return null;
  const monta = (us, modo) => {
    const bruto = cent(us.reduce((s, u) => s + u.bruto, 0)), taxa = cent(us.reduce((s, u) => s + u.taxa, 0)), liquido = cent(us.reduce((s, u) => s + u.liquido, 0));
    return { modo, chaves: us.map((u) => u.chave), vendas: us.length, de: us[0].dia, ate: us[us.length - 1].dia, bruto, taxa, liquido, diferenca: cent(alvo - liquido) };
  };
  const dias = [...new Set(janela.map((u) => u.dia))];
  const doDia = (d) => janela.filter((u) => u.dia === d);
  const opcoes = [];
  dias.forEach((d) => opcoes.push(monta(doDia(d), 'dia')));
  for (let i = 0; i < dias.length; i++) {
    for (let n = 2; n <= 4 && i + n <= dias.length; n++) opcoes.push(monta(dias.slice(i, i + n).flatMap(doDia), 'periodo'));
  }
  const atrasadas = janela.filter((u) => u.dia <= dia);
  if (atrasadas.length) opcoes.push(monta(atrasadas, 'periodo'));
  const boas = opcoes.filter((o) => Math.abs(o.diferenca) <= tolerancia(o.bruto) && o.diferenca <= o.taxa + 0.005);
  if (boas.length) {
    // menor diferença; empate: o período que termina mais perto do depósito, e o mais curto
    const dist = (o) => Math.abs(Date.parse(o.ate) - Date.parse(dia));
    return boas.sort((a, b) => Math.abs(a.diferenca) - Math.abs(b.diferenca) || dist(a) - dist(b) || a.vendas - b.vendas)[0];
  }
  // combinação exata (centavo a centavo) de até 40 vendas da janela
  const itens = janela.slice(-40), meta = Math.round(alvo * 100);
  let alcance = new Map([[0, []]]);
  for (let k = 0; k < itens.length; k++) {
    const v = Math.round(itens[k].liquido * 100);
    const novo = new Map(alcance);
    for (const [s, us] of alcance) {
      const t = s + v;
      if (t > meta + 2 || novo.has(t)) continue;
      novo.set(t, [...us, k]);
      if (novo.size > 150000) break;
    }
    alcance = novo;
    for (const d of [0, -1, 1, -2, 2]) if (alcance.has(meta + d) && alcance.get(meta + d).length) return monta(alcance.get(meta + d).map((i) => itens[i]), 'combinacao');
  }
  return null;
}

async function contaMaquininha(casaId) {
  return (await consulta(`SELECT id FROM carteira WHERE casa_id = $1 AND papel = 'maquininha'`, [casaId])).rows[0]?.id ?? null;
}

/**
 * Os recebíveis do cartão ainda não repassados, por venda e dia previsto
 * (entre `de` e `ate`). Cada um com os ids dos lançamentos (para confirmar).
 */
export async function recebiveisAbertos(casaId, { de = '2000-01-01', ate = '2999-12-31' } = {}, c = null) {
  const q = c ? (s, p) => c.query(s, p) : consulta;
  const maq = c ? (await c.query(`SELECT id FROM carteira WHERE casa_id = $1 AND papel = 'maquininha'`, [casaId])).rows[0]?.id : await contaMaquininha(casaId);
  if (!maq) return [];
  const r = await q(
    `SELECT COALESCE(m.venda_id::text, m.id::text) AS venda, m.data_caixa::text AS dia, v.numero,
            array_agg(m.id) AS ids,
            COALESCE(sum(m.valor) FILTER (WHERE m.tipo = 'entrada'), 0)::float AS bruto,
            COALESCE(sum(m.valor) FILTER (WHERE m.tipo = 'saida' AND m.categoria = 'taxas_cartao'), 0)::float AS taxa,
            COALESCE(sum(m.valor) FILTER (WHERE m.tipo = 'saida' AND m.categoria <> 'taxas_cartao'), 0)::float AS estorno,
            bool_or(m.situacao = 'pendente') AS pendente
       FROM movimento m LEFT JOIN venda v ON v.id = m.venda_id
      WHERE m.casa_id = $1 AND m.carteira_id = $2 AND m.repasse_id IS NULL AND m.cancelado_em IS NULL
        AND m.data_caixa BETWEEN $3::date AND $4::date
        AND ((m.auto_liquida AND m.tipo IN ('entrada', 'saida')) OR (m.tipo = 'saida' AND m.categoria = 'devolucao'))
      GROUP BY 1, 2, 3 ORDER BY 2, 3`, [casaId, maq, de, ate]);
  return r.rows.map((x) => {
    const bruto = cent(x.bruto - x.estorno);
    return { chave: `${x.venda}|${x.dia}`, venda: x.venda, numero: x.numero, dia: x.dia, ids: x.ids, bruto, taxa: cent(x.taxa), liquido: cent(bruto - x.taxa), pendente: x.pendente, estorno: x.estorno > 0 };
  });
}

/** Sugere as vendas de um depósito (valor e dia). */
export async function sugereRepasse(casaId, depositado, dia) {
  const unidades = await recebiveisAbertos(casaId, { de: somaDias(dia, -45), ate: somaDias(dia, 3) });
  const s = encontraRepasse(depositado, dia, unidades);
  return s ? { ...s, unidades: unidades.filter((u) => s.chaves.includes(u.chave)) } : null;
}

/**
 * Confirma o repasse: o depósito `depositado` no `dia` pagou as `chaves`.
 * Opcionalmente ligado a uma linha do extrato (`extratoId`).
 */
export async function confirmaRepasse(casaId, { dia, depositado, chaves, extratoId = null, pessoaId = null }) {
  depositado = cent(depositado);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia ?? '') || !(depositado > 0)) return { erro: 'Informe o dia e o valor do depósito.' };
  const pedidas = new Set([].concat(chaves ?? []).map(String));
  if (!pedidas.size) return { erro: 'Nenhuma venda escolhida para este depósito.' };
  const r = await transacao(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 53))', [casaId]);
    if (extratoId) {
      const e = (await c.query(`SELECT id, valor::float AS valor, data::text AS data FROM extrato_bancario WHERE id = $1 AND casa_id = $2 AND situacao = 'pendente' FOR UPDATE`, [extratoId, casaId])).rows[0];
      if (!e) return { erro: 'Linha do extrato não encontrada ou já conciliada.' };
      if (cent(e.valor) !== depositado) return { erro: 'O valor não é o da linha do extrato.' };
    }
    const todas = await recebiveisAbertos(casaId, {}, c);
    const us = todas.filter((u) => pedidas.has(u.chave));
    if (us.length !== pedidas.size) return { erro: 'Alguma dessas vendas já foi conciliada ou cancelada. Recarregue a página.' };
    const ids = us.flatMap((u) => u.ids);
    await c.query('SELECT id FROM movimento WHERE id = ANY($1::uuid[]) FOR UPDATE', [ids]);
    const bruto = cent(us.reduce((s, u) => s + u.bruto, 0)), taxa = cent(us.reduce((s, u) => s + u.taxa, 0));
    const liquido = cent(bruto - taxa), diferenca = cent(depositado - liquido);
    if (diferenca > taxa + 0.005) return { erro: `O depósito (R$ ${depositado.toFixed(2).replace('.', ',')}) é maior que o bruto dessas vendas: falta venda nessa conta.` };
    const contas = await contasPdv(c, casaId);
    // a taxa que a operadora cobrou de verdade, contra a contratada (por bandeira, modalidade e parcelas)
    const cobrada = cent(bruto - depositado);
    const contratada = await taxaContratadaDoRepasse(c, casaId, us);
    const rep = (await c.query(
      `INSERT INTO repasse_cartao (casa_id, data, depositado, bruto, taxa_prevista, diferenca, vendas, extrato_id, pessoa_id, taxa_contratada, taxa_cobrada)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`, [casaId, dia, depositado, bruto, taxa, diferenca, us.length, extratoId, pessoaId, contratada, cobrada])).rows[0];
    // o que ainda estava "a cair" fica pago no dia do depósito, pelo livro de pagamentos (baixas.js)
    const abertos = (await c.query(
      `SELECT id, (valor - COALESCE(valor_baixado, 0))::float AS falta FROM movimento WHERE id = ANY($1::uuid[]) AND situacao = 'pendente' ORDER BY id`, [ids])).rows;
    const baixados = [];
    for (const m of abertos) {
      if (m.falta > 0.004) await registraBaixa(c, { casaId, movimentoId: m.id, valor: cent(m.falta), data: dia, meio: 'cartão' });
      baixados.push(m.id);
    }
    await c.query('UPDATE movimento SET repasse_id = $2 WHERE id = ANY($1::uuid[])', [ids, rep.id]);
    const efeitos = { baixados, taxas: [], ajuste: null, transferencia: null };
    if (diferenca < -0.004) {
      // a operadora cobrou mais que o contratado: a diferença é taxa também
      // (nasce em aberto e é paga pelo livro, no dia do depósito)
      efeitos.ajuste = (await c.query(
        `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, carteira_id, valor_baixado, repasse_id)
         VALUES ($1, 'saida', $2, $3, $3, 'pendente', 'negocio', 'taxas_cartao', $4, 0, $5) RETURNING id`,
        [casaId, -diferenca, dia, contas.maquininha, rep.id])).rows[0].id;
      await registraBaixa(c, { casaId, movimentoId: efeitos.ajuste, valor: -diferenca, data: dia, meio: 'cartão' });
    } else if (diferenca > 0.004) {
      // cobrou menos: a taxa prevista diminui (da maior para a menor)
      let resta = diferenca;
      const taxas = (await c.query(`SELECT id, valor::float AS valor FROM movimento WHERE id = ANY($1::uuid[]) AND tipo = 'saida' AND categoria = 'taxas_cartao' ORDER BY valor DESC`, [ids])).rows;
      for (const t of taxas) {
        if (resta <= 0.004) break;
        const tira = cent(Math.min(t.valor, resta));
        resta = cent(resta - tira);
        efeitos.taxas.push({ id: t.id, valor: t.valor });
        if (t.valor - tira <= 0.004) await c.query(`UPDATE movimento SET cancelado_em = now() WHERE id = $1`, [t.id]);
        else await c.query(`UPDATE movimento SET valor = valor - $2, valor_baixado = CASE WHEN situacao = 'baixado' THEN valor - $2 ELSE valor_baixado END WHERE id = $1`, [t.id, tira]);
      }
    }
    // o dinheiro sai do "a receber" da maquininha e entra no banco
    efeitos.transferencia = (await c.query(
      `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, carteira_id, carteira_destino_id, valor_baixado, baixado_em, repasse_id)
       VALUES ($1, 'transferencia', $2, $3, $3, 'baixado', 'negocio', 'transferencia_neg', $4, $5, $2, $3, $6) RETURNING id`,
      [casaId, depositado, dia, contas.maquininha, contas.banco, rep.id])).rows[0].id;
    await c.query('UPDATE repasse_cartao SET efeitos = $2 WHERE id = $1', [rep.id, JSON.stringify(efeitos)]);
    if (extratoId) await c.query(`UPDATE extrato_bancario SET situacao = 'conciliado', movimento_id = $2 WHERE id = $1`, [extratoId, efeitos.transferencia]);
    const acima = cobrada > contratada + MARGEM_ALERTA ? cent(cobrada - contratada) : 0;
    return { ok: true, id: rep.id, vendas: us.length, bruto, taxa, liquido, diferenca, depositado, contratada, cobrada, acima };
  });
  if (r.ok) await audita(casaId, { pessoaId, entidade: 'repasse_cartao', entidadeId: r.id, acao: 'conciliou', depois: { depositado, vendas: r.vendas, diferenca: r.diferenca, extrato: extratoId } });
  return r;
}

/** Desfaz um repasse: tudo volta a "a receber", a taxa volta a ser a prevista, a linha do extrato volta a pendente. */
export async function desfazRepasse(casaId, id, { pessoaId = null } = {}) {
  const r = await transacao(async (c) => {
    const rep = (await c.query('SELECT * FROM repasse_cartao WHERE id = $1 AND casa_id = $2 FOR UPDATE', [id, casaId])).rows[0];
    if (!rep) return { erro: 'Repasse não encontrado.' };
    const ef = rep.efeitos ?? {};
    const criados = [ef.ajuste, ef.transferencia].filter(Boolean);
    if (criados.length) await c.query('DELETE FROM movimento WHERE id = ANY($1::uuid[]) AND casa_id = $2', [criados, casaId]);
    for (const t of ef.taxas ?? []) {
      await c.query(`UPDATE movimento SET valor = $2, cancelado_em = NULL, valor_baixado = CASE WHEN situacao = 'baixado' THEN $2 ELSE valor_baixado END WHERE id = $1 AND casa_id = $3`, [t.id, t.valor, casaId]);
    }
    if (ef.baixados?.length) {
      // tira do livro os pagamentos que o repasse fez (no dia do depósito, meio 'cartão') e o movimento volta ao que o livro diz;
      // outro pagamento da mesma conta no mesmo dia (feito à mão) fica onde está
      await c.query(`DELETE FROM movimento_baixa WHERE casa_id = $2 AND movimento_id = ANY($1::uuid[]) AND data = $3::date AND meio = 'cartão'`, [ef.baixados, casaId, rep.data]);
      await sincronizaComLivro(c, ef.baixados);
    }
    await c.query('UPDATE movimento SET repasse_id = NULL WHERE repasse_id = $1 AND casa_id = $2', [id, casaId]);
    if (rep.extrato_id) await c.query(`UPDATE extrato_bancario SET situacao = 'pendente', movimento_id = NULL WHERE id = $1 AND casa_id = $2`, [rep.extrato_id, casaId]);
    await c.query('DELETE FROM repasse_cartao WHERE id = $1', [id]);
    return { ok: true, depositado: Number(rep.depositado) };
  });
  if (r.ok) await audita(casaId, { pessoaId, entidade: 'repasse_cartao', entidadeId: id, acao: 'desfez', antes: { depositado: r.depositado } });
  return r;
}

/** Os repasses recentes, com a taxa que a operadora cobrou de verdade. */
export async function repassesRecentes(casaId, limite = 30) {
  return (await consulta(
    `SELECT id, data::text AS data, depositado::float AS depositado, bruto::float AS bruto, taxa_prevista::float AS taxa_prevista,
            diferenca::float AS diferenca, vendas, extrato_id IS NOT NULL AS do_extrato, criado_em,
            taxa_contratada::float AS taxa_contratada, taxa_cobrada::float AS taxa_cobrada
       FROM repasse_cartao WHERE casa_id = $1 ORDER BY data DESC, criado_em DESC LIMIT $2`, [casaId, limite])).rows
    .map((x) => ({ ...x, taxaReal: cent(x.taxa_prevista - x.diferenca), pctReal: x.bruto > 0 ? Math.round(((x.taxa_prevista - x.diferenca) / x.bruto) * 10000) / 100 : null,
      pctPrevisto: x.bruto > 0 ? Math.round((x.taxa_prevista / x.bruto) * 10000) / 100 : null,
      // acima do contrato (null: repasse de antes da tabela de taxas contratadas)
      acima: x.taxa_contratada === null ? null : (x.taxa_cobrada > x.taxa_contratada + MARGEM_ALERTA ? cent(x.taxa_cobrada - x.taxa_contratada) : 0),
      pctContratado: x.taxa_contratada !== null && x.bruto > 0 ? Math.round((x.taxa_contratada / x.bruto) * 10000) / 100 : null }));
}

/**
 * O "a receber" por dia previsto (a tela e a IA): quanto deveria ter caído e
 * não foi conciliado ainda. Só conta como atrasado o que passou 2 dias úteis
 * (aprox. 3 corridos) do previsto.
 */
export async function aReceberPorDia(casaId, hoje) {
  const us = await recebiveisAbertos(casaId, { de: somaDias(hoje, -120), ate: somaDias(hoje, 400) });
  const dias = new Map();
  for (const u of us) {
    const d = dias.get(u.dia) ?? { dia: u.dia, vendas: 0, bruto: 0, taxa: 0, liquido: 0 };
    d.vendas++; d.bruto = cent(d.bruto + u.bruto); d.taxa = cent(d.taxa + u.taxa); d.liquido = cent(d.liquido + u.liquido);
    dias.set(u.dia, d);
  }
  const lista = [...dias.values()].sort((a, b) => a.dia.localeCompare(b.dia));
  const limite = somaDias(hoje, -3);
  const atrasado = lista.filter((d) => d.dia < limite);
  return { dias: lista, atrasado: { dias: atrasado.length, liquido: cent(atrasado.reduce((s, d) => s + d.liquido, 0)) }, unidades: us };
}

/**
 * Para a tela da conciliação: as linhas de depósito do extrato (entrada sem
 * par 1-para-1) com a sugestão de vendas no cartão. Cada venda é sugerida a
 * uma linha só (as mais antigas primeiro).
 */
export async function sugestoesDoExtrato(casaId, linhas) {
  const alvo = linhas.filter((l) => l.valor > 0 && !l.sugestao).sort((a, b) => a.data.localeCompare(b.data));
  if (!alvo.length) return new Map();
  let unidades = await recebiveisAbertos(casaId, { de: somaDias(alvo[0].data, -45), ate: somaDias(alvo[alvo.length - 1].data, 3) });
  if (!unidades.length) return new Map();
  const res = new Map();
  for (const l of alvo) {
    const s = encontraRepasse(l.valor, l.data, unidades);
    if (!s) continue;
    res.set(l.id, s);
    const usadas = new Set(s.chaves);
    unidades = unidades.filter((u) => !usadas.has(u.chave));
  }
  return res;
}
