/**
 * Tira da conta do dono os dados de demonstração criados em 20/09/2026 pelo
 * script de semeadura (Salão da Rita, Carlos Ribeiro, as 12 vendas...).
 *
 * Só apaga o que nasceu na janela em que a semeadura rodou — qualquer coisa
 * lançada de verdade antes ou depois fica. O cadastro, o aceite e o nome do
 * negócio ficam.
 *
 *   node --env-file=.env.local scripts/limpa-teste.mjs <final-do-telefone>            -> só MOSTRA
 *   node --env-file=.env.local scripts/limpa-teste.mjs <final-do-telefone> --apagar   -> apaga
 */
import { consulta, transacao, fecha } from '../src/banco.js';

const FINAL = process.argv[2];
const APAGAR = process.argv.includes('--apagar');
// a semeadura inteira rodou dentro deste minuto (conferido no banco)
const DE = '2026-09-20T17:55:00Z';
const ATE = '2026-09-20T17:58:00Z';

if (!FINAL || !/^\d{4,}$/.test(FINAL)) {
  console.log('Passe o final do telefone. Ex.: node --env-file=.env.local scripts/limpa-teste.mjs 3446504339');
  process.exit(1);
}
const conta = (await consulta('SELECT casa_id FROM pessoa WHERE telefone LIKE $1', [`%${FINAL}`])).rows;
if (conta.length !== 1) { console.log(`Achei ${conta.length} contas com esse final. Parei.`); await fecha(); process.exit(1); }
const casa = conta[0].casa_id;

const alvo = {
  movimentos: `SELECT id FROM movimento WHERE casa_id = $1 AND criado_em BETWEEN $2 AND $3`,
  vendas: `SELECT DISTINCT v.id FROM venda v JOIN movimento m ON m.venda_id = v.id
            WHERE v.casa_id = $1 AND m.criado_em BETWEEN $2 AND $3`,
  clientes: `SELECT id FROM cliente WHERE casa_id = $1 AND criado_em BETWEEN $2 AND $3`,
  fornecedores: `SELECT id FROM fornecedor WHERE casa_id = $1 AND criado_em BETWEEN $2 AND $3`,
};
const ids = {};
for (const [k, sql] of Object.entries(alvo)) ids[k] = (await consulta(sql, [casa, DE, ATE])).rows.map((r) => r.id);

const fica = (await consulta(
  `SELECT (SELECT count(*) FROM movimento WHERE casa_id = $1 AND NOT (criado_em BETWEEN $2 AND $3)) AS movimentos,
          (SELECT count(*) FROM produto WHERE casa_id = $1) AS produtos`, [casa, DE, ATE])).rows[0];

console.log('Dados da demonstração de 20/09 nesta conta:');
for (const [k, v] of Object.entries(ids)) console.log(`  ${k.padEnd(13)} ${v.length}`);
console.log(`Ficam: ${fica.movimentos} lançamentos de fora da demonstração e ${fica.produtos} produto(s). Cadastro e aceite ficam.`);

if (!APAGAR) {
  console.log('\nNada foi apagado. Para apagar, rode de novo com --apagar no fim.');
  await fecha();
  process.exit(0);
}

await transacao(async (c) => {
  // itens e parcelas saem junto com a venda (ON DELETE CASCADE)
  await c.query('DELETE FROM movimento WHERE id = ANY($1)', [ids.movimentos]);
  await c.query('DELETE FROM venda WHERE id = ANY($1)', [ids.vendas]);
  await c.query('DELETE FROM cliente WHERE id = ANY($1) AND NOT EXISTS (SELECT 1 FROM venda v WHERE v.cliente_id = cliente.id)', [ids.clientes]);
  await c.query('DELETE FROM fornecedor WHERE id = ANY($1)', [ids.fornecedores]);
  // o saldo de caixa informado era relativo aos lançamentos de teste: zera o ajuste
  await c.query('UPDATE casa SET caixa_informado = NULL, caixa_ajuste = NULL, caixa_informado_em = NULL WHERE id = $1 AND caixa_informado_em < $2', [casa, ATE]);
});
console.log('\nApagado. O painel e os relatórios agora mostram só o que você lançar.');
await fecha();
