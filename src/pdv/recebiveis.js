/**
 * O contrato com a maquininha e os alertas da conciliação do cartão.
 *
 *   · taxa contratada por bandeira, modalidade e faixa de parcelas (tabela
 *     taxa_contratada). '*' vale para qualquer bandeira; a bandeira exata
 *     ganha do '*'. Sem linha que sirva, vale a taxa que o PDV previu na venda
 *     (venda_pagamento.taxa, das taxas do PDV → Configurar).
 *   · no repasse (pdv/repasse.js → confirmaRepasse), a taxa contratada das
 *     vendas que o depósito pagou fica guardada ao lado da cobrada (bruto −
 *     depositado). Cobrou acima: alerta.
 *   · alertas da Control Tower (alertas.js → detecta): taxa acima do
 *     contratado e venda no cartão que não caiu na data prevista.
 *
 * Venda com mais de um cartão: a taxa contratada dela é a média das taxas
 * de cada pagamento, pesada pelo valor (exato no caso comum, um cartão por venda).
 */
import { consulta } from '../banco.js';
import { BANDEIRAS } from './venda.js';
import { aReceberPorDia } from './repasse.js';

const cent = (v) => Math.round((Number(v) || 0) * 100) / 100;
const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const virg = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
const ddmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const somaDias = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** Taxa cobrada acima da contratada só alerta a partir de R$ 0,05 (arredondamento da operadora). */
export const MARGEM_ALERTA = 0.05;

/**
 * Pura. A taxa contratada (%) para um pagamento, ou null se a tabela não tem.
 * `tabela`: [{ bandeira, modalidade, parcelas_de, parcelas_ate, pct }].
 */
export function pctContratado(tabela, { bandeira, modalidade, parcelas = 1 }) {
  const n = modalidade === 'credito' ? Math.max(1, Number(parcelas) || 1) : 1;
  const serve = (t) => t.modalidade === modalidade && n >= t.parcelas_de && n <= t.parcelas_ate;
  const exata = tabela.find((t) => serve(t) && t.bandeira === bandeira);
  const qualquer = tabela.find((t) => serve(t) && t.bandeira === '*');
  const t = exata ?? qualquer;
  return t ? Number(t.pct) : null;
}

/**
 * Pura. A taxa contratada (R$) de cada unidade do repasse. `unidades`: as de
 * repasse.js ({ venda, bruto, taxa }); `pagamentos`: venda_id → [{ forma,
 * valor, taxa, parcelas, bandeira }] (só cartão). Sem pagamento conhecido
 * (lançamento solto), vale a taxa prevista da própria unidade.
 */
export function taxaContratadaDasUnidades(unidades, pagamentos, tabela) {
  let total = 0;
  for (const u of unidades) {
    const ps = pagamentos.get(u.venda) ?? [];
    const peso = ps.reduce((s, p) => s + Number(p.valor), 0);
    if (!ps.length || !(peso > 0)) { total += u.taxa; continue; }
    const pctMedio = ps.reduce((s, p) => {
      const contr = pctContratado(tabela, { bandeira: p.bandeira ?? 'outra', modalidade: p.forma, parcelas: p.parcelas });
      const previsto = Number(p.valor) > 0 ? (Number(p.taxa) / Number(p.valor)) * 100 : 0;
      return s + Number(p.valor) * (contr ?? previsto);
    }, 0) / peso;
    total += u.bruto * (pctMedio / 100);
  }
  return cent(total);
}

/** A tabela de taxas contratadas da empresa. `c` = transação (opcional). */
export async function taxasContratadas(casaId, c = null) {
  const q = c ? (s, p) => c.query(s, p) : consulta;
  return (await q(
    `SELECT id, bandeira, modalidade, parcelas_de, parcelas_ate, pct::float AS pct FROM taxa_contratada
      WHERE casa_id = $1 ORDER BY modalidade DESC, bandeira = '*', bandeira, parcelas_de`, [casaId])).rows;
}

/** Cadastra (ou troca) uma taxa contratada. Devolve { ok } ou { erro }. */
export async function salvaTaxaContratada(casaId, { bandeira, modalidade, de = 1, ate = null, pct }) {
  const b = bandeira === '*' || BANDEIRAS[bandeira] ? bandeira : null;
  if (!b) return { erro: 'Escolha a bandeira.' };
  if (!['debito', 'credito'].includes(modalidade)) return { erro: 'Escolha débito ou crédito.' };
  const p = Number(String(pct ?? '').replace('%', '').replace(',', '.').trim());
  if (!Number.isFinite(p) || p < 0 || p > 30) return { erro: 'A taxa tem de ficar entre 0% e 30%.' };
  let pd = modalidade === 'debito' ? 1 : Math.trunc(Number(de) || 1);
  let pa = modalidade === 'debito' ? 1 : Math.trunc(Number(ate) || pd);
  if (pd < 1 || pa > 24 || pa < pd) return { erro: 'As parcelas vão de 1 a 24 (a primeira não pode passar da última).' };
  const sobrepoe = (await consulta(
    `SELECT 1 FROM taxa_contratada WHERE casa_id = $1 AND bandeira = $2 AND modalidade = $3 AND parcelas_de <> $4
        AND parcelas_de <= $5 AND parcelas_ate >= $4`, [casaId, b, modalidade, pd, pa])).rowCount;
  if (sobrepoe) return { erro: 'Essa faixa de parcelas cruza com outra já cadastrada para a mesma bandeira. Apague a outra antes.' };
  await consulta(
    `INSERT INTO taxa_contratada (casa_id, bandeira, modalidade, parcelas_de, parcelas_ate, pct) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (casa_id, bandeira, modalidade, parcelas_de) DO UPDATE SET parcelas_ate = EXCLUDED.parcelas_ate, pct = EXCLUDED.pct`,
    [casaId, b, modalidade, pd, pa, Math.round(p * 1000) / 1000]);
  return { ok: true };
}

export async function apagaTaxaContratada(casaId, id) {
  await consulta('DELETE FROM taxa_contratada WHERE id = $1 AND casa_id = $2', [id, casaId]);
}

/** A taxa contratada (R$) das unidades de um repasse, lida no banco. `c` = a transação de quem chama. */
export async function taxaContratadaDoRepasse(c, casaId, unidades) {
  const vendas = [...new Set(unidades.map((u) => u.venda))].filter((v) => /^[0-9a-f-]{36}$/.test(v));
  const tabela = await taxasContratadas(casaId, c);
  const pagamentos = new Map();
  if (vendas.length) {
    const r = await c.query(
      `SELECT venda_id::text AS venda, forma, valor::float AS valor, taxa::float AS taxa, COALESCE(parcelas, 1) AS parcelas, bandeira
         FROM venda_pagamento WHERE casa_id = $1 AND venda_id = ANY($2::uuid[]) AND forma IN ('debito', 'credito')`, [casaId, vendas]);
    for (const p of r.rows) pagamentos.set(p.venda, [...(pagamentos.get(p.venda) ?? []), p]);
  }
  return taxaContratadaDasUnidades(unidades, pagamentos, tabela);
}

/**
 * Os alertas da maquininha para a Control Tower (alertas.js):
 *   · taxa acima do contratado num repasse dos últimos 30 dias (um por repasse);
 *   · dia previsto de depósito que passou e não caiu (um por dia previsto).
 */
export async function alertasDaMaquininha(casaId, hoje) {
  const out = [];
  const reps = (await consulta(
    `SELECT id, data::text AS data, vendas, bruto::float AS bruto, taxa_contratada::float AS contratada, taxa_cobrada::float AS cobrada
       FROM repasse_cartao WHERE casa_id = $1 AND data >= $2::date - 30 AND taxa_contratada IS NOT NULL
        AND taxa_cobrada > taxa_contratada + $3`, [casaId, hoje, MARGEM_ALERTA])).rows;
  for (const r of reps) {
    const amais = cent(r.cobrada - r.contratada);
    const pc = r.bruto > 0 ? (r.cobrada / r.bruto) * 100 : 0, pk = r.bruto > 0 ? (r.contratada / r.bruto) * 100 : 0;
    out.push({ origem: 'pdv', chave: `maq:taxa:${r.id}`, nivel: pc - pk >= 0.5 ? 'vermelho' : 'ambar',
      titulo: `A maquininha cobrou ${reais(amais)} a mais que a taxa contratada`,
      detalhe: `No depósito de ${ddmm(r.data)} (${r.vendas} venda${r.vendas === 1 ? '' : 's'}, ${reais(r.bruto)} bruto): taxa de ${virg(pc)}% contra ${virg(pk)}% contratada. Cobre a diferença da operadora.`,
      prazo: somaDias(hoje, 5), link: '/conciliacao/maquininha', valor: amais });
  }
  const ar = await aReceberPorDia(casaId, hoje);
  const limite = somaDias(hoje, -3);
  for (const d of ar.dias.filter((x) => x.dia < limite)) {
    const numeros = ar.unidades.filter((u) => u.dia === d.dia && u.numero).map((u) => `nº ${u.numero}`).slice(0, 5);
    out.push({ origem: 'pdv', chave: `maq:atraso:${d.dia}`, nivel: 'ambar',
      titulo: `Cartão não caiu: ${reais(d.liquido)} previstos para ${ddmm(d.dia)}`,
      detalhe: `${d.vendas} venda${d.vendas === 1 ? '' : 's'} no cartão${numeros.length ? ` (${numeros.join(', ')})` : ''} sem depósito conciliado. Confira o extrato; se não caiu, fale com a operadora.`,
      prazo: somaDias(hoje, 2), link: '/conciliacao/maquininha', valor: d.liquido });
  }
  return out;
}
