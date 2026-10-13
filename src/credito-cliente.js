/**
 * Crédito do cliente: o que ele pagou A MAIS fica guardado para a próxima compra.
 *
 * "Recebi 150 da Ana" quando ela devia 100: antes, os 50 viravam uma venda
 * nova — o faturamento subia 150, apareciam duas vendas e a Ana perdia o
 * dinheiro dela. Agora:
 *
 *   - os 50 entram no caixa (o dinheiro entrou mesmo) como "adiantamento de
 *     cliente" — fora do faturamento, da DRE e do teto do MEI;
 *   - viram um vale de origem 'credito' no nome da Ana (um só por cliente,
 *     que vai somando), usado no PDV como o vale-troca;
 *   - quando ela usa o crédito numa venda, AÍ é faturamento: a venda lança a
 *     receita e tira o mesmo valor do adiantamento (o caixa não muda).
 */
import { randomInt } from 'node:crypto';

const cent = (v) => Math.round((Number(v) || 0) * 100) / 100;
// sem 0/O e 1/I: o cliente dita o código no balcão (o mesmo alfabeto do vale-troca)
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const novoCodigo = () => Array.from({ length: 8 }, () => LETRAS[randomInt(LETRAS.length)]).join('');

/**
 * Guarda `valor` de crédito para o cliente, na transação `c`, e lança o
 * dinheiro na `carteira`. Devolve { valeId, codigo, valor, saldo }.
 */
export async function creditaExcedente(c, casaId, { clienteId, valor, hoje, carteira }) {
  const v = cent(valor);
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 13))', [clienteId]);
  let vale = (await c.query(
    `UPDATE vale SET valor = valor + $3, saldo = saldo + $3
      WHERE id = (SELECT id FROM vale WHERE casa_id = $1 AND cliente_id = $2 AND origem = 'credito' ORDER BY criado_em LIMIT 1)
      RETURNING id, codigo, saldo::float AS saldo`, [casaId, clienteId, v])).rows[0];
  for (let t = 0; t < 5 && !vale; t++) {
    vale = (await c.query(
      `INSERT INTO vale (casa_id, codigo, cliente_id, valor, saldo, origem) VALUES ($1, $2, $3, $4, $4, 'credito')
       ON CONFLICT (casa_id, codigo) DO NOTHING RETURNING id, codigo, saldo::float AS saldo`, [casaId, novoCodigo(), clienteId, v])).rows[0];
  }
  if (!vale) throw new Error('não gerou o código do crédito');
  // cliente_id fica de fora: não é conta a receber nem pagamento de conta (não entra em "quem me deve" nem no atraso)
  await c.query(
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, carteira_id, valor_baixado, baixado_em)
     VALUES ($1, 'entrada', $2, $3, $3, 'baixado', 'negocio', 'adiantamento_cliente', $4, $2, $3)`, [casaId, v, hoje, carteira]);
  return { valeId: vale.id, codigo: vale.codigo, valor: v, saldo: vale.saldo };
}

/**
 * Desfaz um crédito (o "desfazer" do recebimento). Se o cliente já usou parte,
 * não dá: devolve false.
 */
export async function estornaCredito(c, casaId, { valeId, valor }) {
  const v = cent(valor);
  const vale = (await c.query('SELECT valor::float AS valor, saldo::float AS saldo FROM vale WHERE id = $1 AND casa_id = $2 FOR UPDATE', [valeId, casaId])).rows[0];
  if (!vale) return true;
  if (vale.saldo + 0.004 < v) return false;
  if (vale.valor - v < 0.005) await c.query('DELETE FROM vale WHERE id = $1', [valeId]);
  else await c.query('UPDATE vale SET valor = valor - $2, saldo = saldo - $2 WHERE id = $1', [valeId, v]);
  return true;
}

/**
 * A venda paga com crédito do cliente: a receita entra agora e sai do
 * adiantamento o mesmo valor — o dinheiro já estava no caixa desde o dia em
 * que ele pagou a mais.
 */
export async function lancaUsoDoCredito(c, casaId, { vendaId, valor, hoje, carteira }) {
  const v = cent(valor);
  await c.query(
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, carteira_id, venda_id, valor_baixado, baixado_em)
     VALUES ($1, 'entrada', $2, $3, $3, 'baixado', 'negocio', 'venda', $4, $5, $2, $3),
            ($1, 'saida', $2, $3, $3, 'baixado', 'negocio', 'adiantamento_cliente', $4, $5, $2, $3)`, [casaId, v, hoje, carteira, vendaId]);
}
