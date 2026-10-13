/**
 * Importação e dados da empresa, sem banco.
 *
 * O que se cobra aqui é o que faz a importação não virar desastre: arquivo do
 * Excel brasileiro (Windows-1252, ponto e vírgula, vírgula decimal), colar do
 * Excel (TAB), a linha de exemplo do modelo deixada como veio, campo com
 * formato ruim que não derruba a linha, e arquivo errado recusado inteiro.
 */
import { leCsv, modeloCsv, qualPlanilha, textoDoArquivo, resumoDaImportacao, MODELOS } from '../src/importar.js';
import { valida, documentoValido, documentoBonito, proximoCampo, quantosFaltam, textoDaEmpresa, CAMPOS } from '../src/empresa.js';
import { interpreta } from '../src/parser.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};

console.log('\no modelo que se baixa');
for (const q of Object.keys(MODELOS)) {
  const m = modeloCsv(q);
  confere(`modelo de ${q} abre no Excel (BOM + ponto e vírgula)`, m.startsWith('﻿') && m.split('\r\n')[0].includes(';'));
  const lido = leCsv(m, q);
  confere(`modelo de ${q} é lido pelo próprio importador`, !lido.erro, lido.erro);
  // quem baixa e importa sem mexer não pode ganhar um "Maria Souza" de exemplo
  confere(`a linha de exemplo de ${q} é ignorada, com aviso`,
    lido.linhas.length === 0 && lido.avisos.some((a) => /exemplo/.test(a.motivo)));
}
confere('os exemplos de documento do modelo são válidos',
  documentoValido(MODELOS.clientes.colunas.find((c) => c.campo === 'documento').exemplo)
  && documentoValido(MODELOS.fornecedores.colunas.find((c) => c.campo === 'documento').exemplo));
confere('exemplo EDITADO vira cadastro normal',
  leCsv(modeloCsv('clientes').replace('prefere Pix', 'cliente antigo'), 'clientes').linhas.length === 1);

console.log('\nler do jeito que o Excel salva');
// dados DIFERENTES do exemplo do modelo, senão a linha é (corretamente) ignorada
const excel = 'Nome;WhatsApp;CPF ou CNPJ;Observação\r\nMaria Lima;11 98888-7777;529.982.247-25;paga no dia 5\r\n"Silva; Ana";;;';
const r1 = leCsv(excel, 'clientes');
confere('ponto e vírgula', r1.linhas.length === 2, JSON.stringify(r1).slice(0, 150));
confere('aspas protegem o separador dentro do nome', r1.linhas[1]?.nome === 'Silva; Ana');
confere('documento vira só dígitos', r1.linhas[0]?.documento === '52998224725');
const virgula = leCsv('NOME,PRECO DE VENDA,CUSTO,ESTOQUE ATUAL\nCamiseta,"49,90",22,30', 'produtos');
confere('vírgula como separador, cabeçalho em maiúscula e sem acento',
  virgula.linhas[0]?.preco === 49.9 && virgula.linhas[0]?.estoque === 30, JSON.stringify(virgula.linhas));
const colado = leCsv('Nome\tPreço de venda\tCusto\nBoné\t39,90\t15', 'produtos');
confere('colado do Excel (TAB) funciona', colado.linhas[0]?.nome === 'Boné' && colado.linhas[0]?.preco === 39.9);
const cbs = leCsv('Nome;Preço de venda;EAN\nCamiseta;49,90;7891000315507\nBoné;39,90;7891000315508\nMeia;9,90;', 'produtos');
confere('código de barras: o certo entra; o de dígito errado fica em branco com aviso; vazio é vazio',
  cbs.linhas[0]?.codigo_barras === '7891000315507' && cbs.linhas[1]?.codigo_barras === null && cbs.linhas[1]?.nome === 'Boné'
  && cbs.linhas[2]?.codigo_barras === null && cbs.avisos?.some((a) => /dígito verificador/.test(a.motivo)), JSON.stringify(cbs));
confere('"R$ 1.234,56" vira 1234.56',
  leCsv('Nome;Preço de venda\nTênis;R$ 1.234,56', 'produtos').linhas[0]?.preco === 1234.56);
confere('quebra de linha dentro de aspas não parte a linha',
  leCsv('Nome;Observação\n"Maria";"linha 1\nlinha 2"', 'clientes').linhas.length === 1);

console.log('\ncodificação');
const w1252 = new Uint8Array([0x4E, 0x6F, 0x6D, 0x65, 0x0A, 0x4A, 0x6F, 0xE3, 0x6F]);   // "Nome\nJoão" em Windows-1252
confere('Windows-1252 (o CSV comum do Excel) lê "João" certo', textoDoArquivo(w1252) === 'Nome\nJoão', JSON.stringify(textoDoArquivo(w1252)));
const utf8 = new TextEncoder().encode('﻿Nome\nJoão');
confere('UTF-8 com BOM lê certo e tira o BOM', textoDoArquivo(utf8) === 'Nome\nJoão');

console.log('\nlinha ruim não derruba o arquivo; arquivo ruim é recusado inteiro');
const misto = leCsv('Nome;WhatsApp;CPF ou CNPJ\nAna;abc;123\n;11999998888;\nBia;11988887777;', 'clientes');
confere('telefone ruim: a linha entra, o campo fica em branco', misto.linhas.find((l) => l.nome === 'Ana')?.telefone === null);
confere('documento ruim: idem', misto.linhas.find((l) => l.nome === 'Ana')?.documento === null);
confere('e cada um vira aviso com o número da linha', misto.avisos.filter((a) => a.linha === 2).length === 2);
confere('linha sem nome é recusada', misto.recusadas.some((x) => x.linha === 3 && /nome/.test(x.motivo)));
confere('arquivo sem coluna Nome é recusado', /Nome/.test(leCsv('a;b\n1;2', 'clientes').erro ?? ''));
const lixo = leCsv('Nome;Preço de venda\nA;xx\nB;yy\nC;zz\nD;1', 'produtos');
confere('mais da metade ilegível: recusa tudo', !!lixo.erro && !lixo.linhas, JSON.stringify(lixo).slice(0, 120));
confere('número negativo é recusado', /negativo/.test(leCsv('Nome;Custo\nA;-5\nB;3', 'produtos').recusadas?.[0]?.motivo ?? ''));
const repetido = leCsv('Nome;Observação\nZé;velho\nZé;novo', 'clientes');
confere('nome repetido no arquivo: vale a última linha, com aviso',
  repetido.linhas.length === 1 && repetido.linhas[0].observacao === 'novo' && repetido.avisos.some((a) => /repetido/.test(a.motivo)));
// o mesmo nome com WhatsApps (ou CPFs) diferentes são duas pessoas: as duas linhas ficam (casar.js)
const homonimos = leCsv('Nome;WhatsApp;CPF ou CNPJ\nZé;11999998888;\nZé;11977776666;\nAna;;529.982.247-25\nAna;;390.533.447-05', 'clientes');
confere('mesmo nome com outro telefone ou outro CPF: não junta as linhas', homonimos.linhas.length === 4 && !homonimos.avisos.some((a) => /repetido/.test(a.motivo)), JSON.stringify(homonimos.avisos));
const mesmoDoc = leCsv('Nome;CPF ou CNPJ\nAna Lima;529.982.247-25\nAna L.;52998224725', 'clientes');
confere('mesmo CPF com nomes diferentes: é a mesma pessoa, vale a última', mesmoDoc.linhas.length === 1 && mesmoDoc.linhas[0].nome === 'Ana L.');
confere('arquivo vazio', leCsv('', 'clientes').erro === 'arquivo vazio');
confere('tipo desconhecido', !!leCsv('Nome\nA', 'vendas').erro);

console.log('\nque planilha é esta (WhatsApp)');
confere('pela mensagem', qualPlanilha({ legenda: 'segue a lista de clientes' }) === 'clientes');
confere('pelo nome do arquivo', qualPlanilha({ arquivo: 'meus_fornecedores.csv' }) === 'fornecedores');
confere('pelas colunas de produto', qualPlanilha({ texto: 'Nome;Preço de venda;Custo' }) === 'produtos');
// cliente e fornecedor têm as mesmas colunas: adivinhar seria pôr fornecedor na cobrança
confere('cliente x fornecedor sem pista: não adivinha', qualPlanilha({ texto: 'Nome;Telefone' }) === null);

console.log('\no resumo');
const res = resumoDaImportacao('clientes', { criados: 3, atualizados: 2, semVaga: 1, nomes: { criados: ['A', 'B', 'C'] } },
  [{ linha: 4, motivo: 'sem nome' }], [{ linha: 5, motivo: 'telefone ruim' }]);
confere('diz quantos entraram e quantos atualizou', /3\* novos/.test(res) && /2\* atualizados/.test(res));
confere('avisa o limite do plano', /limite/.test(res));
confere('mostra recusa e aviso com a linha', /linha 4/.test(res) && /linha 5/.test(res));

console.log('\ndados da empresa');
confere('CNPJ válido', documentoValido('11.222.333/0001-81'));
confere('CNPJ com dígito errado é recusado', !documentoValido('12.345.678/0001-90'));
confere('CPF do MEI é aceito', documentoValido('529.982.247-25'));
confere('números repetidos não passam', !documentoValido('11111111111') && !documentoValido('00000000000000'));
confere('CNPJ formatado na tela', documentoBonito('11222333000181') === '11.222.333/0001-81');
confere('telefone normalizado para o WhatsApp', valida('telefone', '11 99999-8888').valor === '5511999998888');
confere('e-mail ruim é recusado com exemplo', !valida('email', 'nao-e-email').ok && /Exemplo/.test(valida('email', 'x').erro));
confere('campo vazio apaga (vira null)', valida('endereco', '   ').ok && valida('endereco', '').valor === null);
confere('próximo campo a perguntar', proximoCampo({ negocio_nome: 'X' })?.campo === 'telefone');
confere('pular respeita o que foi pulado', proximoCampo({ negocio_nome: 'X' }, ['telefone'])?.campo === 'email');
confere('tudo preenchido: nada a perguntar',
  proximoCampo(Object.fromEntries(CAMPOS.map((c) => [c.campo, 'x']))) === null && quantosFaltam({}) === CAMPOS.length);
const t = textoDaEmpresa({ negocio_nome: 'Loja X', cnpj: '11222333000181' }, 'https://x');
confere('o resumo mostra formatado e o que falta', /11\.222\.333\/0001-81/.test(t) && /não informado/.test(t) && /completar empresa/.test(t));

console.log('\nno WhatsApp');
const P = (f) => interpreta(f, '2026-09-25');
confere('"minha empresa" mostra', P('minha empresa').intencao === 'empresa' && P('minha empresa').completar === false);
confere('"completar empresa" pergunta', P('completar empresa').completar === true);
confere('"apagar meus dados" continua sendo o direito do titular', P('apagar meus dados').intencao === 'apagar_dados');

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
