/**
 * Uma regra só para o resultado do mês (resultado.js) — AUDITORIA-2026-10-07,
 * alto 8: painel, tendência, DRE e DRE gerencial davam 850 / 450 / 1150 no
 * mesmo mês, porque cada um tratava pró-labore, transferência entre contas e
 * estorno de fornecedor do seu jeito.
 *
 * O mês do teste (conta à mão):
 *   venda 1.000 · mercadoria 200 · estrutura 150 · estorno do fornecedor da
 *   estrutura 50 (entrada) · pró-labore 300 · transferência entre contas 400
 *   (lançada como saída na categoria "Transferência entre contas").
 *
 *   resultado operacional = 1.000 − 200 − (150 − 50) = 700
 *   pró-labore (distribuição) = 300 → sobra no negócio = 400
 *   a transferência não entra.
 *
 * Como era: no painel o estorno (entrada em "estrutura") AUMENTAVA o gasto; as
 * barrinhas tiravam a saída da transferência como despesa; a DRE gerencial
 * punha o pró-labore em despesa fixa. Agora os quatro (e o fechamento do
 * contador) chamam a mesma função.
 */
const { consulta, fecha } = await import('../src/banco.js');
const { painel } = await import('../src/consultas.js');
const { relDre } = await import('../src/relatorios.js');
const { dreGerencial } = await import('../src/gerencial.js');
const { fechamentoDoMes } = await import('../src/contabil/apuracao.js');
const { montaResultado, aplicaCmv, defineFonteDoCmv, cmvDoPeriodo } = await import('../src/resultado.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 400)}`); }
};
const HOJE = '2026-10-12';
const casas = [];
try {
  const casa = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate)
    VALUES ('Resultado','Resultado Ltda','produto',false,false,'crm','2099-12-31') RETURNING id`)).rows[0].id;
  casas.push(casa);
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);
  const mov = (tipo, valor, categoria, dia = '2026-10-05') => consulta(
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, valor_baixado, baixado_em)
     VALUES ($1,$2,$3,$4,$4,'baixado','negocio',$5,$3,$4)`, [casa, tipo, valor, dia, categoria]);
  await mov('entrada', 1000, 'venda');
  await mov('saida', 200, 'mercadoria');
  await mov('saida', 150, 'estrutura');
  await mov('entrada', 50, 'estrutura');          // estorno do fornecedor
  await mov('saida', 300, 'prolabore');
  await mov('saida', 400, 'transferencia_neg');   // dinheiro mudando de conta
  await mov('entrada', 999, 'venda', '2026-09-20'); // outro mês: não entra

  console.log('\nos quatro números do mesmo mês');
  const p = await painel(casa, HOJE);
  const tend = p.tendencia.find((t) => t.competencia === '2026-10');
  const dre = await relDre(casa, HOJE);
  const ger = (await dreGerencial(casa, HOJE)).atual;
  const cont = await fechamentoDoMes(casa, '2026-10');
  const nums = { painel: p.agora.resultado, tendencia: tend?.total, dre: dre.atual.resultado, gerencial: ger.resultado, contador: cont.resultado };
  confere('painel: resultado 700', nums.painel === 700, JSON.stringify(p.agora));
  confere('tendência (barrinha de outubro): 700', nums.tendencia === 700, JSON.stringify(p.tendencia));
  confere('DRE: resultado 700', nums.dre === 700, JSON.stringify(dre.atual));
  confere('DRE gerencial: resultado 700', nums.gerencial === 700, JSON.stringify(ger));
  confere('fechamento do contador: resultado 700', nums.contador === 700, nums.contador);
  confere('os cinco batem', new Set(Object.values(nums)).size === 1, JSON.stringify(nums));

  console.log('\nas três regras');
  confere('estorno do fornecedor reduz a despesa: estrutura 100', dre.despesas.find((d) => d.id === 'estrutura')?.total === 100, JSON.stringify(dre.despesas));
  confere('transferência fica fora (nenhuma linha dela)', !dre.despesas.some((d) => d.id === 'transferencia_neg') && !ger.grupos.despesa_fixa.categorias.some((c) => c.id === 'transferencia_neg'));
  confere('pró-labore abaixo do resultado: distribuição 300, sobra 400', dre.atual.distribuicao === 300 && dre.atual.sobra === 400 && ger.distribuicao === 300 && ger.sobra === 400 && p.agora.sobra === 400);
  confere('pró-labore não é despesa fixa na gerencial (fixas = 100)', ger.despesasFixas === 100, ger.despesasFixas);
  confere('gerencial fecha: EBITDA − financeiro = resultado', ger.ebitda - ger.financeiro === ger.resultado);
  confere('setembro é outro mês: barrinha 999', p.tendencia.find((t) => t.competencia === '2026-09')?.total === 999);

  console.log('\nponto de encaixe do CMV');
  confere('sem fonte de CMV: null (compra de mercadoria é o custo)', (await cmvDoPeriodo(casa, '2026-10-01', '2026-10-31')) === null);
  defineFonteDoCmv(async (id, de, ate) => (String(id) === String(casa) && de === '2026-10-01' && ate === '2026-10-31' ? 80 : null));
  const p2 = await painel(casa, HOJE);
  const ger2 = (await dreGerencial(casa, HOJE)).atual;
  confere('com CMV 80 no lugar da compra de 200: resultado 820 no painel', p2.agora.resultado === 820, p2.agora.resultado);
  confere('… e 820 na gerencial e na barrinha', ger2.resultado === 820 && p2.tendencia.find((t) => t.competencia === '2026-10')?.total === 820);
  confere('… com a linha "Custo da mercadoria vendida"', ger2.grupos.custo_variavel.categorias.some((c) => c.id === 'cmv' && c.total === 80) && !ger2.grupos.custo_variavel.categorias.some((c) => c.id === 'mercadoria'));
  defineFonteDoCmv(null);
  const linhas = [{ casa_id: 'x', categoria: 'mercadoria', tipo_dre: 'custo', grupo: 'custo_variavel', tipo: 'saida', total: 10 }];
  confere('aplicaCmv pura: sem CMV não mexe', aplicaCmv(linhas, { x: null }) === linhas);
  confere('montaResultado pura: saída em receita (estorno de venda) reduz a receita',
    montaResultado([{ categoria: 'venda', tipo_dre: 'receita', grupo: 'receita', tipo: 'entrada', total: 100 }, { categoria: 'venda', tipo_dre: 'receita', grupo: 'receita', tipo: 'saida', total: 30 }]).faturamento === 70);
} catch (e) {
  falhou++;
  console.log('  ERRO', e.stack);
} finally {
  for (const c of casas) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam`);
process.exit(falhou ? 1 : 0);
