/**
 * Planilhas (CSV e Excel) e imagem, sem banco.
 *
 * O Excel é conferido lendo o arquivo de volta: data tem que ser data, valor
 * tem que ser número com formato de R$, e texto que começa com "=" tem que
 * continuar texto — nunca virar fórmula.
 */
import ExcelJS from 'exceljs';
import { col, csvDaTabela, xlsxDaTabela, cabecalhosDoArquivo } from '../src/planilha.js';
import { tabelaDoRelatorio, csvDoRelatorio } from '../src/html-relatorios.js';
import { tabelaDoFinanceiro } from '../src/html-financeiro.js';
import { leImagem, iconeZappyPng, codificaPng } from '../src/imagem.js';
import { validaLogo } from '../src/empresa.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const abre = async (buf) => { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf); return wb; };

const clientes = {
  linhas: [
    { nome: 'Loja do Bairro', noPeriodo: 2400, fatia: 69.9, comprasPeriodo: 1, compras: 1, ticket: 2400, ultima: '2026-09-06', aberto: 1600, vencido: 0, diasAtraso: 0 },
    { nome: '=HYPERLINK("http://x")', noPeriodo: 1035.5, fatia: 30.1, comprasPeriodo: 2, compras: 3, ticket: 517.75, ultima: '2026-09-14', aberto: 1035.5, vencido: 1035.5, diasAtraso: 12 },
  ],
};

console.log('\nCSV: o mesmo formato de antes');
const csv = csvDoRelatorio('clientes', clientes);
const linhas = csv.split('\r\n');
confere('começa com BOM (acentos certos no Excel)', csv.startsWith('﻿'));
confere('cabeçalho igual ao de sempre', linhas[0] === '﻿Cliente;No período;Fatia %;Compras no período;Compras total;Valor médio;Última compra;A receber;Em atraso;Dias de atraso');
confere('número com vírgula decimal', linhas[2].includes(';1035,5;30,1;'));
confere('fórmula injetada vira texto no CSV', linhas[2].startsWith(`"'=HYPERLINK`));

console.log('\ntodo relatório tem tabela com tipos');
const vazio = { linhas: [], clientes: [], atual: { faturamento: 0, custos: 0, lucroBruto: 0, despesas: 0, resultado: 0 }, custos: [], despesas: [] };
for (const q of ['clientes', 'vendas', 'receber', 'pagar', 'dre', 'abc', 'margem', 'categorias', 'produtos', 'fornecedores', 'inadimplentes', 'estoque']) {
  const t = tabelaDoRelatorio(q, vazio);
  confere(`${q}: colunas com tipo conhecido`, t && t.colunas.length && t.colunas.every((c) => ['t', 'r', 'n', 'q', 'p', 'd'].includes(c.tipo)));
}
const mes = { rotulo: 'setembro de 2026', chave: '2026-09' };
for (const [aba, d] of [['contas', { linhas: [] }], ['pagar', { linhas: [], atrasadasDeAntes: [] }], ['extrato', { linhas: [] }], ['livro', { dias: [] }],
  ['fluxo', { horizonte: 'semanas', projecao: { semanas: [] } }], ['fluxo', { horizonte: 'hoje', posicao: { movimentos: [], venceHoje: [] } }], ['fluxo', { horizonte: 'dias', diario: { linhas: [] } }]]) {
  const t = tabelaDoFinanceiro(aba, d, mes);
  confere(`financeiro ${aba}${d.horizonte ? ` (${d.horizonte})` : ''}: título e mês`, t.titulo.startsWith('Financeiro ·') && t.subtitulo === 'Mês: setembro de 2026');
}

console.log('\nExcel: o arquivo');
const t = tabelaDoRelatorio('clientes', clientes);
t.subtitulo = 'Período: 01/09/2026 a 25/09/2026';
const logo = { bytes: codificaPng(4, 2, new Uint8Array(4 * 2 * 4).fill(200)), tipo: 'png', largura: 4, altura: 2 };
const empresa = { negocio_nome: 'Ademar imports', cnpj: '11222333000181', endereco: 'Rua das Flores, 123', telefone: '5534999998888', email: 'contato@ademar.com.br' };
const buf = await xlsxDaTabela(t, { empresa, logo, geradoEm: new Date('2026-09-25T15:00:00Z') });
confere('é um arquivo zip (xlsx)', buf[0] === 0x50 && buf[1] === 0x4B);
const wb = await abre(buf);
const ws = wb.worksheets[0];
confere('a aba tem o nome do relatório', ws.name === 'Clientes');
const textos = [];
ws.eachRow((r) => r.eachCell((c) => textos.push(String(c.text ?? ''))));
const tudo = textos.join(' | ');
confere('nome da empresa no cabeçalho', tudo.includes('Ademar imports'));
confere('CNPJ formatado e endereço', tudo.includes('11.222.333/0001-81') && tudo.includes('Rua das Flores, 123'));
confere('telefone e e-mail', tudo.includes('contato@ademar.com.br') && /\(34\)/.test(tudo));
confere('marca Zappy Core e data de geração em Brasília', tudo.includes('Zappy Core') && tudo.includes('Gerado em 25/09/2026, 12:00'));
confere('título e período', tudo.includes('Clientes') && tudo.includes('Período: 01/09/2026 a 25/09/2026'));
confere('dois logos: o da empresa e o do Zappy Core', ws.getImages().length === 2, String(ws.getImages().length));

const CAB = 10;
confere('cabeçalho da tabela na linha 10', ws.getRow(CAB).getCell(1).value === 'Cliente' && ws.getRow(CAB).getCell(10).value === 'Dias de atraso');
const l1 = ws.getRow(CAB + 1);
confere('valor é número, com formato de R$', l1.getCell(2).value === 2400 && /R\$/.test(l1.getCell(2).numFmt));
confere('percentual é número com %', l1.getCell(3).value === 69.9 && l1.getCell(3).numFmt.includes('%'));
confere('data é data de verdade (dd/mm/aaaa)', l1.getCell(7).value instanceof Date && l1.getCell(7).numFmt === 'dd/mm/yyyy'
  && l1.getCell(7).value.toISOString().startsWith('2026-09-06'));
const l2 = ws.getRow(CAB + 2);
confere('texto com "=" continua texto, não fórmula', l2.getCell(1).value === '=HYPERLINK("http://x")' && !l2.getCell(1).formula);
confere('atraso aparece em destaque', l2.getCell(10).font?.bold === true);
const tot = ws.getRow(CAB + 3);
confere('linha de total com fórmula e resultado', tot.getCell(1).value === 'Total' && /SUBTOTAL\(9,B11:B12\)/.test(tot.getCell(2).formula ?? '') && tot.getCell(2).result === 3435.5);
confere('coluna que não soma fica sem total (valor médio)', !tot.getCell(6).value);
confere('filtro no cabeçalho', ws.autoFilter && String(ws.autoFilter.from?.row ?? ws.autoFilter).includes('10'));
confere('cabeçalho congelado', ws.views[0]?.state === 'frozen' && ws.views[0]?.ySplit === CAB);

const semLogo = await abre(await xlsxDaTabela(t, { empresa: null, logo: null }));
confere('sem logo da empresa: só o do Zappy Core', semLogo.worksheets[0].getImages().length === 1);
const nada = await abre(await xlsxDaTabela({ titulo: 'Vendas', colunas: [col('Venda', 'n'), col('Valor', 'r', true)], linhas: [] }, {}));
confere('relatório vazio diz que não há nada', JSON.stringify(nada.worksheets[0].getSheetValues()).includes('Nada neste período'));
const esquisito = await abre(await xlsxDaTabela({ titulo: 'A/B: [teste]*?', colunas: [col('X')], linhas: [['1']] }, {}));
confere('nome de aba sem caractere proibido', !/[\\/?*[\]:]/.test(esquisito.worksheets[0].name));
confere('cabeçalho HTTP do Excel', cabecalhosDoArquivo('a.xlsx', 'xlsx')['content-type'].includes('spreadsheetml'));

console.log('\nmodelo de importação em Excel');
const { modeloXlsx, csvDoXlsx, textoDaPlanilha } = await import('../src/planilha.js');
const { leCsv } = await import('../src/importar.js');
const mod = await abre(await modeloXlsx('clientes', { empresa, logo }));
const aba = mod.worksheets[0];
confere('duas abas: a de preencher e "Como preencher"', mod.worksheets.map((w) => w.name).join('|') === 'Clientes|Como preencher');
confere('cabeçalho da empresa e título do modelo', JSON.stringify(aba.getSheetValues()).includes('Ademar imports') && aba.getCell('A7').value === 'Modelo de importação · Clientes');
confere('uma coluna por campo, com endereço, cidade e estado', aba.getRow(10).values.slice(1).join('|') === 'Nome *|WhatsApp|CPF ou CNPJ|Endereço|Cidade|Estado|Observação', aba.getRow(10).values.slice(1).join('|'));
confere('WhatsApp e CPF formatados como texto (o Excel não come dígito)', aba.getCell('B12').numFmt === '@' && aba.getCell('C12').numFmt === '@');
confere('Estado com lista de siglas', aba.getCell('F12').dataValidation?.type === 'list' && /MG/.test(aba.getCell('F12').dataValidation.formulae[0]));
confere('cada título explica a coluna (nota ao passar o mouse)', !!aba.getCell('B10').note);
confere('dois logos no modelo: o da empresa e o do Zappy Core', aba.getImages().length === 2);
const prod = await abre(await modeloXlsx('produtos', {}));
confere('produtos: preço em R$ e número só positivo', /R\$/.test(prod.worksheets[0].getCell('B12').numFmt) && prod.worksheets[0].getCell('D12').dataValidation?.type === 'decimal');

aba.getRow(12).values = ['Carla Mendes', '34 99876-5432', '52998224725', 'Av. Brasil, 500', 'uberlandia', '', 'paga no Pix'];
aba.getRow(15).values = ['Diego Lima', 34988887777, '', '', 'Campinas', 'São Paulo', ''];
aba.getRow(16).values = ['Eva Rocha', '11 9', '', '', 'Bom Jesus', '', ''];
const lidaX = await csvDoXlsx(Buffer.from(await mod.xlsx.writeBuffer()));
confere('lendo de volta: reconhece que é o modelo de clientes', lidaX.qual === 'clientes');
const lx = leCsv(lidaX.texto, 'clientes');
const porNome = Object.fromEntries(lx.linhas.map((x) => [x.nome, x]));
confere('linha preenchida entra com cidade oficial e estado deduzido', porNome['Carla Mendes']?.cidade === 'Uberlândia' && porNome['Carla Mendes']?.uf === 'MG');
confere('telefone digitado como número não perde dígito', porNome['Diego Lima']?.telefone === '34988887777' && porNome['Diego Lima']?.uf === 'SP');
confere('a linha de exemplo que ficou é ignorada', lx.avisos.some((a) => /linha de exemplo/.test(a.motivo)) && !porNome['Maria Souza']);
confere('linhas em branco no meio não atrapalham', lx.linhas.length === 3);
const mapeada = [...lx.avisos].map((a) => ({ ...a, linha: lidaX.mapa[a.linha - 1] }));
confere('o aviso aponta a linha do Excel (16), não a do texto', mapeada.some((a) => a.linha === 16 && /telefone/.test(a.motivo)), JSON.stringify(mapeada));
const feita = new ExcelJS.Workbook(); const f1 = feita.addWorksheet('Plan1');
f1.addRow(['Nome', 'Preço de venda', 'Custo']); f1.addRow(['Boné', 59.9, 22]); f1.addRow(['Meia', '12,50', '5']);
const lidaF = await csvDoXlsx(Buffer.from(await feita.xlsx.writeBuffer()));
const lf = leCsv(lidaF.texto, 'produtos');
confere('planilha feita pela pessoa (títulos na linha 1) também é lida', lf.linhas.length === 2 && lf.linhas[0].preco === 59.9 && lf.linhas[1].preco === 12.5, JSON.stringify(lf.linhas));
confere('CSV continua passando pelo mesmo caminho', (await textoDaPlanilha(Buffer.from('Nome;WhatsApp\nAna;11 98888-7777'))).texto.startsWith('Nome;'));
confere('.xls antigo recebe explicação', /Excel antigo/.test((await textoDaPlanilha(Buffer.from([0xD0, 0xCF, 0x11, 0xE0, 0, 0, 0, 0]))).erro ?? ''));
confere('arquivo sem coluna Nome é recusado com explicação', /coluna "Nome"/.test((await csvDoXlsx(Buffer.from(await (() => { const w = new ExcelJS.Workbook(); w.addWorksheet('x').addRow(['a', 'b']); return w.xlsx.writeBuffer(); })()))).erro ?? ''));

console.log('\nimagem');
const icone = iconeZappyPng(64);
confere('ícone do Zappy Core é PNG 64 × 64', JSON.stringify(leImagem(icone)) === JSON.stringify({ tipo: 'png', largura: 64, altura: 64 }));
confere('lê medidas do PNG', leImagem(logo.bytes)?.largura === 4 && leImagem(logo.bytes)?.altura === 2);
const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAACAAMBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64');
confere('lê medidas do JPEG', leImagem(jpeg)?.tipo === 'jpeg' && leImagem(jpeg)?.largura === 3 && leImagem(jpeg)?.altura === 2, JSON.stringify(leImagem(jpeg)));
confere('texto não é imagem', leImagem(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')) === null);

console.log('\nlogo enviado');
const url = (b, tipo = 'png') => `data:image/${tipo};base64,${b.toString('base64')}`;
confere('PNG válido passa', validaLogo(url(icone)).tipo === 'png');
confere('JPEG válido passa', validaLogo(url(jpeg, 'jpeg')).tipo === 'jpeg');
confere('SVG rotulado de PNG é recusado', !!validaLogo(url(Buffer.from('<svg><script>alert(1)</script></svg>'))).erro);
confere('SVG declarado é recusado', !!validaLogo(`data:image/svg+xml;base64,${Buffer.from('<svg/>').toString('base64')}`).erro);
confere('grande demais é recusado', /grande demais/.test(validaLogo(url(Buffer.concat([icone, Buffer.alloc(600 * 1024)]))).erro ?? ''));
confere('vazio é recusado', !!validaLogo('').erro);

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
