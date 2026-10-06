/**
 * Cashback e reconquista: a venda identificada devolve um pouco em crédito
 * para a próxima compra, e o cliente que está sumindo recebe um "bônus de
 * volta" com o aviso no WhatsApp (do dono, um clique, como o resto do CRM).
 *
 * O crédito é um vale (a mesma tabela do vale-troca), UM por cliente, com
 * origem 'cashback': no caixa ele se usa como o vale (forma "vale"), e o PDV
 * já sugere o código quando o cliente é escolhido. Não é dinheiro novo: o
 * crédito só vira desconto quando é usado — o mesmo tratamento do vale-troca.
 *
 * Regras:
 *   · ganha cashback a venda com cliente, sobre o que foi pago na hora (o que
 *     foi pago com vale ou na caderneta não conta);
 *   · cada crédito renova a validade; o saldo vencido não volta;
 *   · venda cancelada ou devolvida estorna o cashback que ela deu (até o que
 *     ainda há de saldo);
 *   · bônus de volta: um por cliente a cada 60 dias.
 */
import { consulta, transacao } from '../banco.js';
import { randomInt } from 'node:crypto';

const cent = (v) => Math.round((Number(v) || 0) * 100) / 100;
const somaDias = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

// o mesmo alfabeto do vale-troca (sem 0/O, 1/I: lido em voz alta no balcão)
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const novoCodigoDeVale = () => Array.from({ length: 8 }, () => LETRAS[randomInt(LETRAS.length)]).join('');

export const PADRAO = { ligado: false, pct: 3, validade: 90, minimo: 0, bonus: 10, bonusValidade: 15 };
export const INTERVALO_DO_BONUS = 60;

/** A configuração com os padrões e os limites (pura). */
export function configDoCashback(c) {
  const x = c && typeof c === 'object' ? c : {};
  const num = (v, min, max, pad) => { const n = Number(v); return Number.isFinite(n) && n >= min && n <= max ? n : pad; };
  return {
    ligado: x.ligado === true,
    pct: num(x.pct, 0.5, 20, PADRAO.pct),
    validade: Math.round(num(x.validade, 7, 365, PADRAO.validade)),
    minimo: num(x.minimo, 0, 100000, PADRAO.minimo),
    bonus: num(x.bonus, 0, 1000, PADRAO.bonus),
    bonusValidade: Math.round(num(x.bonusValidade, 3, 90, PADRAO.bonusValidade)),
  };
}

/** O formulário da tela (puro). Devolve { ok, dados } ou { erro }. */
export function validaCashback(f) {
  const num = (v) => { const s = String(v ?? '').trim(); if (!s) return null; const n = Number(s.replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
  const ligado = f.ligado === '1' || f.ligado === 'on' || f.ligado === true;
  const pct = num(f.pct), validade = num(f.validade), minimo = num(f.minimo) ?? 0, bonus = num(f.bonus) ?? 0, bonusValidade = num(f.bonusValidade) ?? PADRAO.bonusValidade;
  if (!(pct >= 0.5 && pct <= 20)) return { erro: 'O cashback vai de 0,5% a 20% da compra.' };
  if (!(Number.isInteger(validade) && validade >= 7 && validade <= 365)) return { erro: 'A validade vai de 7 a 365 dias.' };
  if (!(minimo >= 0 && minimo <= 100000)) return { erro: 'Compra mínima inválida.' };
  if (!(bonus >= 0 && bonus <= 1000)) return { erro: 'O bônus de volta vai de R$ 0 a R$ 1.000.' };
  if (!(Number.isInteger(bonusValidade) && bonusValidade >= 3 && bonusValidade <= 90)) return { erro: 'O bônus vale de 3 a 90 dias.' };
  return { ok: true, dados: { ligado, pct, validade, minimo, bonus, bonusValidade } };
}

/** Quanto a venda dá de cashback (pura). `pagamentos`: [{ forma, valor }]. */
export function calculaCashback(cfg, { total, pagamentos = [] }) {
  if (!cfg?.ligado) return 0;
  const fora = pagamentos.filter((p) => p.forma === 'vale' || p.forma === 'caderneta').reduce((s, p) => s + (Number(p.valor) || 0), 0);
  const base = cent(Math.min(Number(total) || 0, (Number(total) || 0) - fora));
  if (!(base > 0) || base + 0.004 < cfg.minimo) return 0;
  return cent(base * cfg.pct / 100);
}

export async function cashbackDaCasa(casaId) {
  return configDoCashback((await consulta('SELECT cashback FROM casa WHERE id = $1', [casaId])).rows[0]?.cashback);
}
export async function salvaCashback(casaId, dados) {
  await consulta('UPDATE casa SET cashback = $2 WHERE id = $1', [casaId, JSON.stringify(configDoCashback(dados))]);
}

/**
 * Põe crédito no vale de cashback do cliente (cria na primeira vez). Roda
 * dentro da transação de quem chama (`c`). Saldo vencido não soma: recomeça.
 */
export async function credita(c, casaId, { clienteId, valor, tipo = 'credito', vendaId = null, pessoaId = null, hoje, dias }) {
  valor = cent(valor);
  if (!(valor > 0) || !clienteId) return null;
  const validade = somaDias(hoje, dias);
  let vl = (await c.query(
    `SELECT id, codigo, saldo::float AS saldo, validade::text AS validade FROM vale
      WHERE casa_id = $1 AND cliente_id = $2 AND origem = 'cashback' FOR UPDATE`, [casaId, clienteId])).rows[0];
  if (vl) {
    const vencido = vl.validade && vl.validade < hoje;
    vl = (await c.query(
      `UPDATE vale SET valor = valor + $2, saldo = CASE WHEN $3 THEN $2 ELSE saldo + $2 END,
              validade = CASE WHEN $3 OR validade IS NULL OR validade < $4::date THEN $4::date ELSE validade END
        WHERE id = $1 RETURNING id, codigo, saldo::float AS saldo, validade::text AS validade`, [vl.id, valor, !!vencido, validade])).rows[0];
  } else {
    for (let t = 0; t < 5 && !vl; t++) {
      vl = (await c.query(
        `INSERT INTO vale (casa_id, codigo, cliente_id, valor, saldo, validade, origem) VALUES ($1, $2, $3, $4, $4, $5, 'cashback')
         ON CONFLICT (casa_id, codigo) DO NOTHING RETURNING id, codigo, saldo::float AS saldo, validade::text AS validade`,
        [casaId, novoCodigoDeVale(), clienteId, valor, validade])).rows[0] ?? null;
    }
    if (!vl) throw new Error('cashback: não consegui gerar o código do vale');
  }
  await c.query(`INSERT INTO cashback_movimento (casa_id, cliente_id, vale_id, venda_id, tipo, valor, pessoa_id) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [casaId, clienteId, vl.id, vendaId, tipo, valor, pessoaId]);
  return { ganhou: valor, saldo: vl.saldo, codigo: vl.codigo, validade: vl.validade };
}

/** O cashback da venda, dentro da transação da venda do PDV. */
export async function creditaNaVenda(c, casaId, { clienteId, vendaId, total, pagamentos, hoje, pessoaId = null }) {
  if (!clienteId) return null;
  const cfg = configDoCashback((await c.query('SELECT cashback FROM casa WHERE id = $1', [casaId])).rows[0]?.cashback);
  const valor = calculaCashback(cfg, { total, pagamentos });
  if (!(valor > 0)) return null;
  return credita(c, casaId, { clienteId, valor, vendaId, pessoaId, hoje, dias: cfg.validade });
}

/**
 * Estorna o cashback que a venda deu (`fracao` da venda que voltou: 1 no
 * cancelamento; a parte devolvida na devolução). Só tira o que ainda há de
 * saldo — o que o cliente já usou fica usado. Dentro da transação de quem chama.
 */
export async function estornaDaVenda(c, casaId, vendaId, { fracao = 1, pessoaId = null } = {}) {
  const r = (await c.query(
    `SELECT m.vale_id, m.cliente_id, sum(m.valor) FILTER (WHERE m.tipo = 'credito')::float AS dado,
            COALESCE(sum(m.valor) FILTER (WHERE m.tipo = 'estorno'), 0)::float AS estornado
       FROM cashback_movimento m WHERE m.casa_id = $1 AND m.venda_id = $2 GROUP BY m.vale_id, m.cliente_id`, [casaId, vendaId])).rows[0];
  if (!r?.dado) return 0;
  const saldo = Number((await c.query('SELECT saldo FROM vale WHERE id = $1 FOR UPDATE', [r.vale_id])).rows[0]?.saldo ?? 0);
  const valor = cent(Math.min(cent(r.dado * Math.min(1, Math.max(0, fracao))), r.dado - r.estornado, saldo));
  if (!(valor > 0)) return 0;
  await c.query('UPDATE vale SET saldo = saldo - $2 WHERE id = $1', [r.vale_id, valor]);
  await c.query(`INSERT INTO cashback_movimento (casa_id, cliente_id, vale_id, venda_id, tipo, valor, pessoa_id) VALUES ($1, $2, $3, $4, 'estorno', $5, $6)`,
    [casaId, r.cliente_id, r.vale_id, vendaId, valor, pessoaId]);
  return valor;
}

/** O crédito que o cliente tem para usar hoje (null quando não tem). */
export async function cashbackDoCliente(casaId, clienteId, hoje) {
  const v = (await consulta(
    `SELECT codigo, saldo::float AS saldo, validade::text AS validade FROM vale
      WHERE casa_id = $1 AND cliente_id = $2 AND origem = 'cashback'`, [casaId, clienteId])).rows[0];
  return v && v.saldo > 0 && (!v.validade || v.validade >= hoje) ? v : null;
}

/** Os saldos válidos de todos (para a lista do CRM e o PDV): Map clienteId → { codigo, saldo, validade }. */
export async function saldosDeCashback(casaId, hoje) {
  const r = await consulta(
    `SELECT cliente_id, codigo, saldo::float AS saldo, validade::text AS validade FROM vale
      WHERE casa_id = $1 AND origem = 'cashback' AND saldo > 0 AND (validade IS NULL OR validade >= $2::date)`, [casaId, hoje]);
  return new Map(r.rows.map((x) => [x.cliente_id, { codigo: x.codigo, saldo: x.saldo, validade: x.validade }]));
}

/**
 * Bônus de volta para quem está sumindo: põe o crédito e devolve o saldo e a
 * validade para a mensagem. Um por cliente a cada 60 dias.
 */
export async function bonusDeVolta(casaId, clienteId, hoje, { pessoaId = null } = {}) {
  const cfg = await cashbackDaCasa(casaId);
  if (!cfg.ligado) return { erro: 'Ligue o cashback em CRM → Cashback para dar bônus.' };
  if (!(cfg.bonus > 0)) return { erro: 'Defina o valor do bônus de volta em CRM → Cashback.' };
  return transacao(async (c) => {
    const cli = (await c.query('SELECT id FROM cliente WHERE id = $1 AND casa_id = $2 FOR UPDATE', [clienteId, casaId])).rows[0];
    if (!cli) return { erro: 'Cliente não encontrado.' };
    const ultimo = (await c.query(
      `SELECT criado_em::date::text AS dia FROM cashback_movimento WHERE casa_id = $1 AND cliente_id = $2 AND tipo = 'bonus'
        ORDER BY criado_em DESC LIMIT 1`, [casaId, clienteId])).rows[0];
    if (ultimo && ultimo.dia > somaDias(hoje, -INTERVALO_DO_BONUS)) {
      return { erro: `Esse cliente já ganhou bônus de volta em ${ultimo.dia.split('-').reverse().join('/')}. O próximo pode sair 60 dias depois.`, repetido: true };
    }
    const r = await credita(c, casaId, { clienteId, valor: cfg.bonus, tipo: 'bonus', pessoaId, hoje, dias: cfg.bonusValidade });
    return { ok: true, ...r };
  });
}

/** O extrato do cliente (ficha). */
export async function extratoDoCliente(casaId, clienteId, limite = 20) {
  return (await consulta(
    `SELECT m.tipo, m.valor::float AS valor, m.criado_em, v.numero AS venda
       FROM cashback_movimento m LEFT JOIN venda v ON v.id = m.venda_id
      WHERE m.casa_id = $1 AND m.cliente_id = $2 ORDER BY m.criado_em DESC LIMIT $3`, [casaId, clienteId, limite])).rows;
}

/**
 * Os números da tela (últimos 90 dias): quanto saiu de crédito, quanto voltou
 * em compra, quanto está em aberto e — o que importa — quantos clientes que
 * ganharam bônus de volta compraram de novo em até 30 dias, e quanto.
 */
export async function resumoDoCashback(casaId, hoje) {
  const desde = somaDias(hoje, -90);
  const [mov, uso, aberto, volta] = await Promise.all([
    consulta(`SELECT COALESCE(sum(valor) FILTER (WHERE tipo = 'credito'), 0)::float AS creditado,
                     COALESCE(sum(valor) FILTER (WHERE tipo = 'bonus'), 0)::float AS bonus,
                     count(*) FILTER (WHERE tipo = 'bonus')::int AS bonus_n,
                     count(DISTINCT cliente_id) FILTER (WHERE tipo = 'credito')::int AS clientes
                FROM cashback_movimento WHERE casa_id = $1 AND criado_em >= $2::date`, [casaId, desde]),
    consulta(`SELECT COALESCE(sum(p.valor), 0)::float AS usado, count(DISTINCT p.venda_id)::int AS vendas,
                     COALESCE(sum(v.total), 0)::float AS vendido
                FROM venda_pagamento p JOIN vale vl ON vl.id = p.vale_id AND vl.origem = 'cashback'
                JOIN venda v ON v.id = p.venda_id AND v.status = 'confirmada'
               WHERE p.casa_id = $1 AND p.forma = 'vale' AND v.data >= $2::date`, [casaId, desde]),
    consulta(`SELECT COALESCE(sum(saldo), 0)::float AS saldo, count(*)::int AS clientes,
                     COALESCE(sum(saldo) FILTER (WHERE validade <= $2::date + 7), 0)::float AS vencendo
                FROM vale WHERE casa_id = $1 AND origem = 'cashback' AND saldo > 0 AND (validade IS NULL OR validade >= $2::date)`, [casaId, hoje]),
    consulta(`SELECT count(*)::int AS ganharam, count(*) FILTER (WHERE x.voltou)::int AS voltaram, COALESCE(sum(x.vendido), 0)::float AS vendido
                FROM (SELECT b.cliente_id, b.criado_em,
                             EXISTS (SELECT 1 FROM venda v WHERE v.casa_id = b.casa_id AND v.cliente_id = b.cliente_id AND v.status = 'confirmada'
                                       AND v.criado_em > b.criado_em AND v.criado_em <= b.criado_em + interval '30 days') AS voltou,
                             (SELECT sum(v.total) FROM venda v WHERE v.casa_id = b.casa_id AND v.cliente_id = b.cliente_id AND v.status = 'confirmada'
                                       AND v.criado_em > b.criado_em AND v.criado_em <= b.criado_em + interval '30 days') AS vendido
                        FROM cashback_movimento b WHERE b.casa_id = $1 AND b.tipo = 'bonus' AND b.criado_em >= $2::date) x`, [casaId, desde]),
  ]);
  return { desde, ...mov.rows[0], ...uso.rows[0], aberto: aberto.rows[0], volta: volta.rows[0] };
}

/** Quem tem cashback vencendo nos próximos dias (lembrete no CRM → Hoje). */
export async function cashbackVencendo(casaId, hoje, dias = 7) {
  return (await consulta(
    `SELECT vl.cliente_id AS id, vl.codigo, vl.saldo::float AS saldo, vl.validade::text AS validade, c.nome, c.telefone
       FROM vale vl JOIN cliente c ON c.id = vl.cliente_id
      WHERE vl.casa_id = $1 AND vl.origem = 'cashback' AND vl.saldo >= 1 AND vl.validade BETWEEN $2::date AND $2::date + $3::int
      ORDER BY vl.saldo DESC LIMIT 20`, [casaId, hoje, dias])).rows;
}
