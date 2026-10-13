/**
 * Conciliação sem banco: a nota de confiança (0 a 100), as regras (do
 * usuário e a da tarifa bancária), o CSV no formato configurável e a taxa
 * contratada por bandeira, modalidade e parcelas. Com banco e servidor:
 * conciliacao2-banco.test.mjs.
 */
import { pontua, regraQueServe, documentosDoTexto, semelhancaDeNome, normaliza, CATEGORIA_TARIFA } from '../src/conciliacao-regras.js';
import { formatoCsv, leCsv, valorCsv } from '../src/conciliacao.js';
import { pctContratado, taxaContratadaDasUnidades } from '../src/pdv/recebiveis.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 400)}`); }
};

console.log('\nnota de confiança');
const linha = { data: '2026-10-10', valor: 350, memo: 'PIX RECEBIDO PADARIA ESTRELA LTDA 11.222.333/0001-81', documento: null };
const cand = { valor: 350, data: '2026-10-10', quem: 'Padaria Estrela', documento: '11222333000181' };
let p = pontua(linha, cand, { unico: true });
confere('valor exato (60) + mesmo dia (25) + CNPJ (15) + único (5): 100, no teto', p.confianca === 100 && p.motivos.includes('valor exato') && p.motivos.some((m) => m.startsWith('CPF/CNPJ')), JSON.stringify(p));
p = pontua(linha, { ...cand, documento: null }, { unico: false });
confere('sem documento, nome todo na linha: 60 + 25 + 12 = 97', p.confianca === 97, JSON.stringify(p));
p = pontua({ ...linha, memo: 'TED 123' }, { valor: 350, data: '2026-10-10', quem: null }, { unico: true });
confere('valor exato, mesmo dia, único, sem nome: 90 (entra no lote)', p.confianca === 90, JSON.stringify(p));
p = pontua({ ...linha, memo: 'TED 123' }, { valor: 350, data: '2026-10-10', quem: null }, { unico: false });
confere('o mesmo com outro candidato igual: 85 (o usuário escolhe)', p.confianca === 85);
p = pontua({ ...linha, memo: 'TED 123' }, { valor: 350, data: '2026-10-13', quem: null }, { unico: true });
confere('3 dias de diferença: 60 + 10 + 5 = 75', p.confianca === 75 && p.motivos.includes('3 dias de diferença'), JSON.stringify(p));
p = pontua({ ...linha, memo: 'TED 123' }, { valor: 350, data: '2026-10-17', quem: null }, { unico: false });
confere('7 dias: 60 + 5 = 65', p.confianca === 65);
confere('valor diferente não é candidato', pontua(linha, { ...cand, valor: 349.99 }) === null);
confere('extrato de saída vale pelo valor absoluto', pontua({ ...linha, valor: -350 }, cand, { unico: true })?.confianca === 100);
p = pontua({ ...linha, memo: 'PIX PADARIA' }, { ...cand, documento: null }, { unico: false });
confere('metade do nome na linha: 60 + 25 + 6 = 91', p.confianca === 91, JSON.stringify(p));
confere('CPF e CNPJ com ou sem pontuação', documentosDoTexto('CPF 529.982.247-25 e 11222333000181 e 123').join() === '52998224725,11222333000181');
confere('nome: palavras vazias (ltda, de) não contam', semelhancaDeNome('pix casa de racoes', 'Casa de Rações Ltda') === 1 && semelhancaDeNome('pix', 'Ltda') === 0);
confere('normaliza: sem acento e pontuação', normaliza('Tarifa  Mensal - PACOTE Serviços!') === 'tarifa mensal pacote servicos');

console.log('\nregras');
const regras = [
  { id: 'r1', contem: 'aluguel', sentido: 'saida', categoria: 'estrutura' },
  { id: 'r2', contem: 'aluguel sala 2', sentido: 'qualquer', categoria: 'outros_neg' },
  { id: 'r3', contem: 'ifood', sentido: 'entrada', categoria: 'venda' },
];
let r = regraQueServe({ valor: -2000, memo: 'PAGTO ALUGUEL LOJA' }, regras);
confere('"contém aluguel" numa saída: categoria da regra, confiança 95', r?.categoria === 'estrutura' && r.regraId === 'r1' && r.confianca === 95, JSON.stringify(r));
r = regraQueServe({ valor: -800, memo: 'Aluguel Sala 2 - out' }, regras);
confere('duas regras servem: ganha a de texto mais longo', r?.regraId === 'r2');
confere('regra de entrada não vale para saída', regraQueServe({ valor: -50, memo: 'IFOOD ESTORNO' }, regras) === null && regraQueServe({ valor: 50, memo: 'IFOOD REPASSE' }, regras)?.categoria === 'venda');
confere('pedaço de palavra não casa ("aluguelx")', regraQueServe({ valor: -10, memo: 'ALUGUELX' }, regras) === null);
r = regraQueServe({ valor: -39.9, memo: 'TARIFA PACOTE SERVICOS' }, []);
confere('tarifa bancária → Juros e tarifas, confiança 90', r?.categoria === CATEGORIA_TARIFA && r.confianca === 90 && r.regraId === null, JSON.stringify(r));
confere('IOF, manutenção de conta e cesta de serviços também são tarifa', ['IOF S/ OPERACAO', 'TAR MANUTENCAO CONTA', 'CESTA DE SERVIÇOS'].every((m) => regraQueServe({ valor: -5, memo: m }, [])?.categoria === CATEGORIA_TARIFA));
confere('tarifa só em saída; "tarifado" num crédito não', regraQueServe({ valor: 5, memo: 'TARIFA ESTORNADA' }, []) === null);
confere('a regra do usuário ganha da tarifa padrão', regraQueServe({ valor: -12, memo: 'TARIFA ALUGUEL MAQUINA' }, regras)?.categoria === 'estrutura');

console.log('\nCSV');
confere('formato: data e valor obrigatórios', !!formatoCsv({ valor: '2' }).erro && !!formatoCsv({ data: 'Data', valor: 'Valor', cabecalho: false }).erro);
const fmt = formatoCsv({ separador: ';', data: 'Data', valor: 'Valor', descricao: 'Histórico', documento: 'CPF/CNPJ', conta: 'Banco X' }).formato;
const csv = '﻿Data;Histórico;CPF/CNPJ;Valor\n01/10/2026;"PIX RECEBIDO; JOAO";529.982.247-25;1.234,56\n02/10/2026;TARIFA;;-12,30\n02/10/2026;TARIFA;;-12,30\nlixo;;;\n';
let l = leCsv(csv, fmt);
confere('lê 3 linhas: aspas com ; dentro, milhar, negativo, CPF; a ruim é contada', l.transacoes.length === 3 && l.transacoes[0].valor === 1234.56 && l.transacoes[0].memo === 'PIX RECEBIDO; JOAO'
  && l.transacoes[0].documento === '52998224725' && l.transacoes[1].valor === -12.3 && l.erros.length === 1, JSON.stringify(l));
confere('linhas iguais no arquivo ganham FITIDs diferentes, e o mesmo arquivo dá os mesmos FITIDs', l.transacoes[1].fitid !== l.transacoes[2].fitid && leCsv(csv, fmt).transacoes[2].fitid === l.transacoes[2].fitid);
const fmt2 = formatoCsv({ separador: ',', data: '1', valor: '3', saida: '4', descricao: '2', formatoData: 'ymd', decimal: '.', cabecalho: false }).formato;
l = leCsv('2026-10-05,Venda cartao,"1,500.25",\n2026-10-06,Fornecedor,,320.10\n', fmt2);
confere('colunas pelo número, sem cabeçalho, data ISO, ponto decimal, saída em coluna separada', l.transacoes.length === 2 && l.transacoes[0].valor === 1500.25 && l.transacoes[1].valor === -320.1 && l.transacoes[1].data === '2026-10-06', JSON.stringify(l));
confere('valores: "10,00 D" é débito; (5,00) é negativo; "R$ 7,50 C" é crédito', valorCsv('10,00 D') === -10 && valorCsv('(5,00)') === -5 && valorCsv('R$ 7,50 C') === 7.5 && valorCsv('abc') === null);
confere('coluna que não existe no cabeçalho: erro claro', leCsv('A;B\n1;2', formatoCsv({ data: 'Data', valor: 'Valor' }).formato).erros[0].startsWith('Não achei'));

console.log('\ntaxa contratada');
const tabela = [
  { bandeira: '*', modalidade: 'debito', parcelas_de: 1, parcelas_ate: 1, pct: 1.5 },
  { bandeira: '*', modalidade: 'credito', parcelas_de: 1, parcelas_ate: 1, pct: 2.8 },
  { bandeira: 'elo', modalidade: 'credito', parcelas_de: 1, parcelas_ate: 1, pct: 2.5 },
  { bandeira: '*', modalidade: 'credito', parcelas_de: 2, parcelas_ate: 6, pct: 4.2 },
];
confere('bandeira exata ganha do "qualquer"', pctContratado(tabela, { bandeira: 'elo', modalidade: 'credito', parcelas: 1 }) === 2.5 && pctContratado(tabela, { bandeira: 'visa', modalidade: 'credito', parcelas: 1 }) === 2.8);
confere('faixa de parcelas: 3x cai em 2–6; 10x não tem', pctContratado(tabela, { bandeira: 'visa', modalidade: 'credito', parcelas: 3 }) === 4.2 && pctContratado(tabela, { bandeira: 'visa', modalidade: 'credito', parcelas: 10 }) === null);
confere('débito ignora parcelas', pctContratado(tabela, { bandeira: 'master', modalidade: 'debito', parcelas: 5 }) === 1.5);
const unidades = [{ venda: 'v1', bruto: 100, taxa: 2 }, { venda: 'v2', bruto: 150, taxa: 5.24 }, { venda: 'v3', bruto: 60, taxa: 3 }, { venda: 'solto', bruto: 10, taxa: 0.3 }];
const pags = new Map([
  ['v1', [{ forma: 'debito', valor: 100, taxa: 2, parcelas: 1, bandeira: 'visa' }]],
  ['v2', [{ forma: 'credito', valor: 150, taxa: 5.24, parcelas: 1, bandeira: 'elo' }]],
  // sem linha para 10x: vale a taxa prevista na venda (5%)
  ['v3', [{ forma: 'credito', valor: 60, taxa: 3, parcelas: 10, bandeira: 'visa' }]],
]);
// 100 × 1,5% + 150 × 2,5% + 60 × 5% + 0,30 (lançamento solto: a prevista) = 1,50 + 3,75 + 3,00 + 0,30
confere('taxa contratada das vendas do depósito: R$ 8,55', taxaContratadaDasUnidades(unidades, pags, tabela) === 8.55, taxaContratadaDasUnidades(unidades, pags, tabela));
const mista = new Map([['v1', [{ forma: 'debito', valor: 40, taxa: 0.8, parcelas: 1, bandeira: 'visa' }, { forma: 'credito', valor: 60, taxa: 2.1, parcelas: 1, bandeira: 'elo' }]]]);
confere('venda com dois cartões: média pesada pelo valor (40 × 1,5% + 60 × 2,5% = R$ 2,10)', taxaContratadaDasUnidades([{ venda: 'v1', bruto: 100, taxa: 2.9 }], mista, tabela) === 2.1);

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
