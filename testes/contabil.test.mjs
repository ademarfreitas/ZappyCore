/**
 * Contador e impostos sem banco: as regras de 2026 conferidas contra os
 * números oficiais, o relatório mensal do MEI no modelo da Res. CGSN
 * 140/2018 e os pedidos pelo WhatsApp.
 */
import { irMensal, irAnual, aliquotaEfetiva, situacaoMei, parcelaIsentaMei, retencaoDividendos, regimeDa, proximaOpcaoIbsCbs, limiteMei } from '../src/contabil/regras.js';
import { somaReceitas } from '../src/contabil/apuracao.js';
import { relatorioMensalMei } from '../src/html-contador.js';
import { interpreta, categoriaDoGasto } from '../src/parser.js';
import { permissaoDaRota, acessoDoPerfil } from '../src/perfis.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};

console.log('\nIRPF 2026 (tabela mensal + redução da Lei 15.270/2025)');
confere('R$ 5.000 com o desconto simplificado: imposto zero (a tabela dá 312,89 e a redução zera)', (() => { const r = irMensal({ rendimentos: 5000, simplificado: true }); return r.pelaTabela === 312.89 && r.imposto === 0; })());
confere('R$ 6.000: redução de 978,62 − 0,133145 × 6.000 = 179,75', irMensal({ rendimentos: 6000, simplificado: true }).reducao === 179.75);
confere('R$ 7.350: a redução acaba (zero)', irMensal({ rendimentos: 7350, simplificado: true }).reducao === 0);
confere('até R$ 2.428,80 de base: isento pela tabela', irMensal({ rendimentos: 2428.80 }).pelaTabela === 0);
confere('R$ 10.000 sem deduções: 27,5% − 908,73 = 1.841,27', irMensal({ rendimentos: 10000 }).imposto === 1841.27);
confere('simplificado substitui (não soma): livro-caixa maior vale ele', irMensal({ rendimentos: 8000, deducoes: 1000, simplificado: true }).base === 7000);
confere('tabela anual 2026: R$ 60.000 → 27,5% − 10.904,66', irAnual(60000) === 5595.34);

console.log('\nSimples Nacional (LC 123, redação da LC 155)');
confere('Anexo I, RBT12 R$ 250 mil: (250.000 × 7,3% − 5.940) ÷ 250.000 = 4,924%', aliquotaEfetiva(250000, 'I') === 0.04924);
confere('Anexo III, RBT12 R$ 500 mil: 9,972%', aliquotaEfetiva(500000, 'III') === 0.09972);
confere('primeira faixa: a nominal', aliquotaEfetiva(100000, 'I') === 0.04 && aliquotaEfetiva(0, 'III') === 0.06);
confere('acima de R$ 4,8 milhões: fora do Simples (null)', aliquotaEfetiva(5000000, 'I') === null);

console.log('\nMEI');
confere('limite cheio R$ 81 mil; ano de abertura proporcional (R$ 6.750 × meses)', limiteMei() === 81000 && limiteMei(4) === 27000);
confere('R$ 70 mil: perto (≥ 80%)', situacaoMei(70000).nivel === 'perto');
confere('R$ 90 mil: excesso até 20%', situacaoMei(90000).nivel === 'excesso_ate_20' && situacaoMei(90000).excesso === 9000);
confere('R$ 100 mil: excesso acima de 20% (retroativo)', situacaoMei(100000).nivel === 'excesso_acima_20');
const ir = parcelaIsentaMei({ receitas: { servico: 60000, revenda: 10000 }, lucroEvidenciado: 45000 });
confere('isento = 32% dos serviços + 8% da revenda; o resto do lucro é tributável', ir.isenta === 20000 && ir.tributavel === 25000);

console.log('\ndividendos (Lei 15.270/2025) e reforma');
confere('até R$ 50 mil no mês: sem retenção', retencaoDividendos(50000) === 0);
confere('acima de R$ 50 mil: 10% sobre o total do mês', retencaoDividendos(60000) === 6000);
confere('opção IBS/CBS "por fora": setembro/2026 vale para jan–jun/2027', proximaOpcaoIbsCbs('2026-09-15')?.ate === '2026-09-30');
confere('depois de setembro: a próxima é março/2027', proximaOpcaoIbsCbs('2026-10-01')?.de === '2027-03-01' && proximaOpcaoIbsCbs('2027-04-01') === null);

console.log('\nregime deduzido');
confere('MEI marcado → mei; CNPJ → simples; CPF → autônomo; escolhido manda', regimeDa({ mei: true }) === 'mei' && regimeDa({ cnpj: '11.222.333/0001-81' }) === 'simples'
  && regimeDa({ cnpj: '529.982.247-25' }) === 'autonomo' && regimeDa({ mei: true, regime_tributario: 'simples' }) === 'simples');

console.log('\nrelatório mensal do MEI (modelo da Res. CGSN 140/2018)');
const vendas = [
  { total: 300, comNota: true, tipoCliente: 'pj', porNatureza: { servico: 300 } },
  { total: 200, comNota: false, tipoCliente: 'pf', porNatureza: { servico: 200 } },
  { total: 150, comNota: false, tipoCliente: 'sem', porNatureza: { revenda: 150 } },
];
const receitas = somaReceitas(vendas);
confere('soma: total, com/sem nota, PJ', receitas.total === 650 && receitas.comNotaTotal === 300 && receitas.porCliente.pj === 300 && receitas.semNota.servico === 200);
const rel = relatorioMensalMei({ empresa: { negocio_nome: 'Salão Teste', cnpj: '11222333000181' }, f: { mes: { chave: '2026-09' }, receitas } });
confere('tem as linhas I a X e o total geral', ['I – Revenda', 'II – Revenda', 'IV – Venda de produtos', 'VII – Receita com prestação', 'VIII – Receita com prestação', 'X – Total geral'].every((t) => rel.includes(t)) && rel.includes('R$ 650,00'));
confere('serviço com nota vai na VIII, sem nota na VII', /VII – Receita[^<]*<\/td><td class="v">R\$ 200,00/.test(rel) && /VIII – Receita[^<]*<\/td><td class="v">R\$ 300,00/.test(rel));
confere('CNPJ formatado, período por extenso, assinatura e anexos', rel.includes('11.222.333/0001-81') && rel.includes('setembro de 2026') && rel.includes('Assinatura do empresário') && rel.includes('Encontram-se anexados'));

console.log('\nWhatsApp e permissões');
confere('"contador", "fechamento do mês", "DASN", "carnê-leão" → contador', ['contador', 'fechamento do mês', 'DASN', 'carnê-leão', 'relatório mensal do MEI'].every((t) => interpreta(t).intencao === 'contador'));
confere('"paguei meu pró-labore 3000" → categoria pró-labore; salário de funcionário continua Pessoal', categoriaDoGasto('paguei meu pró-labore 3000') === 'prolabore' && categoriaDoGasto('paguei salario da funcionaria') === 'pessoal_neg');
confere('/contador e /contador/* exigem "exportar"', permissaoDaRota('GET', '/contador') === 'exportar' && permissaoDaRota('POST', '/contador/link') === 'exportar');
confere('o vendedor não vê a aba; o proprietário vê', !acessoDoPerfil({ cargo: 'vendedor' }).abas.includes('contador') && acessoDoPerfil({ titular: true }).abas.includes('contador'));

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
