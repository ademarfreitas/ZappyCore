/**
 * Enche a conta com um mês de movimento realista, para ver o painel com dado.
 * Usa as funções de registro de verdade — nada é inserido "na mão".
 *
 * node --env-file=.env.local scripts/semear.mjs [--limpar]
 */
import { consulta, fecha } from '../src/banco.js';
import { casaDe } from '../src/casa.js';
import { interpreta, completa } from '../src/parser.js';
import { registraVenda, registraGasto, registraRecebimento } from '../src/registro.js';
import { hoje } from '../src/data.js';

const TEL = process.env.TELEFONE ?? '393446504339';
const HOJE = hoje();
const [ANO, MES] = HOJE.split('-').map(Number);
const dia = (d) => `${ANO}-${String(MES).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const atras = (n) =>
  new Date(Date.parse(`${HOJE}T12:00:00Z`) - n * 86400000).toISOString().slice(0, 10);

const quem = await casaDe(TEL);
if (!quem) { console.log('sem cadastro para esse telefone'); process.exit(1); }
const casaId = quem.casa_id;

if (process.argv.includes('--limpar')) {
  for (const t of ['movimento', 'venda_item', 'venda', 'cliente', 'fornecedor']) {
    await consulta(
      t === 'venda_item'
        ? 'DELETE FROM venda_item WHERE casa_id=$1'
        : `DELETE FROM ${t} WHERE casa_id=$1`, [casaId]).catch(() => {});
  }
  console.log('conta limpa');
}

const vendas = [
  ['vendi 1200 pro Carlos Ribeiro', dia(3)],
  ['vendi 480', dia(4)],
  ['vendi 350', dia(5)],
  ['vendi 2400 pra Loja do Bairro em 3x', dia(6)],
  ['vendi 15 camisetas pra Maria Souza a 89 cada', dia(9)],
  ['vendi 620 pro Restaurante Bom Prato', dia(11)],
  ['vendi 180', dia(12)],
  ['vendi 890 pro Carlos Ribeiro', dia(14)],
  ['vendi 40 canecas pra Papelaria Central a 22 cada', dia(16)],
  ['vendi 1500 pra Mercado São Jorge em 2x', dia(17)],
  ['vendi 270', dia(18)],
  ['vendi 760 pro Salão da Rita', dia(19)],
];

const gastos = [
  ['paguei 1800 de aluguel', dia(5)],
  ['paguei 3200 de mercadoria para Distribuidora Norte', dia(6)],
  ['paguei 240 de internet', dia(8)],
  ['gastei 180 no combustível', dia(12)],
  ['paguei 420 de marketing', dia(15)],
  ['paguei 1900 de mercadoria para Distribuidora Norte', dia(16)],
  ['gastei 95 no material de escritório', dia(18)],
];

console.log('\nvendas');
for (const [frase, data] of vendas) {
  let r = interpreta(frase);
  if (r.faltando.length) r = completa(r, '0');
  const v = await registraVenda(casaId, r, data);
  console.log(`  ${data}  #${String(v.numero).padStart(2)}  R$ ${String(v.total).padStart(7)}  ${v.cliente ?? '(à vista)'}`);
}

console.log('\ngastos');
for (const [frase, data] of gastos) {
  const r = interpreta(frase);
  const g = await registraGasto(casaId, r, data);
  console.log(`  ${data}  R$ ${String(g.total).padStart(7)}  ${g.descricao}`);
}

// Alguns clientes pagaram; outros não — é o que faz a inadimplência existir.
console.log('\nrecebimentos');
for (const [cliente, valor] of [
  ['Maria Souza', 1335], ['Restaurante Bom Prato', 620],
  ['Papelaria Central', 880], ['Loja do Bairro', 800],
]) {
  const x = await registraRecebimento(casaId, { cliente, valor });
  console.log(`  ${cliente.padEnd(24)} R$ ${String(valor).padStart(6)}  → ${x.quitadas} conta(s) quitada(s)`);
}

// Duas contas atrasadas de verdade, para o alerta ter o que mostrar.
await consulta(
  `UPDATE movimento SET data_caixa=$2 WHERE casa_id=$1 AND tipo='entrada' AND situacao='pendente'
     AND cliente_id=(SELECT id FROM cliente WHERE casa_id=$1 AND nome='Carlos Ribeiro')`,
  [casaId, atras(38)]);
await consulta(
  `UPDATE movimento SET data_caixa=$2 WHERE casa_id=$1 AND tipo='entrada' AND situacao='pendente'
     AND cliente_id=(SELECT id FROM cliente WHERE casa_id=$1 AND nome='Salão da Rita')`,
  [casaId, atras(9)]);
// e uma conta a pagar vencendo esta semana
await consulta(
  `INSERT INTO movimento (casa_id,tipo,valor,data_fato,data_caixa,situacao,bolso,categoria,carteira_id)
   SELECT $1,'saida',1800,$2,$3,'pendente','negocio','estrutura',
          (SELECT id FROM carteira WHERE casa_id=$1 AND bolso='negocio' LIMIT 1)`,
  [casaId, HOJE, new Date(Date.parse(`${HOJE}T12:00:00Z`) + 4 * 86400000).toISOString().slice(0, 10)]);

const r = await consulta(
  `SELECT (SELECT count(*)::int FROM venda WHERE casa_id=$1) v,
          (SELECT count(*)::int FROM movimento WHERE casa_id=$1) m,
          (SELECT count(*)::int FROM cliente WHERE casa_id=$1) c`, [casaId]);
console.log(`\n${r.rows[0].v} vendas · ${r.rows[0].m} movimentos · ${r.rows[0].c} clientes`);

await fecha();
