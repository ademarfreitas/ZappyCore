/**
 * Importação contra o banco: as três promessas que só se provam gravando.
 *
 *   1. importar duas vezes não duplica;
 *   2. atualizar nunca apaga (coluna vazia deixa o que estava);
 *   3. o estoque importado é um saldo COM histórico — o produto e o
 *      estoque_movimento concordam, como se o dono tivesse contado a prateleira.
 *
 * E a regra de casar: a importação tem que achar o mesmo cliente que o
 * WhatsApp acharia, senão o mesmo João vira dois conforme por onde entrou.
 */
import { consulta, fecha } from '../src/banco.js';
import { leCsv, importa } from '../src/importar.js';
import { cadastraNome, registraVenda } from '../src/registro.js';
import { cadastraProduto, contagemDeEstoque } from '../src/estoque.js';
import { dadosDaEmpresa, salvaEmpresa, valida } from '../src/empresa.js';
import { hoje } from '../src/data.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const conta = async (t, casa, extra = '') => Number((await consulta(`SELECT count(*) c FROM ${t} WHERE casa_id=$1 ${extra}`, [casa])).rows[0].c);
let casa;

try {
  casa = (await consulta(
    `INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano)
     VALUES ('Import','Import','ambos',true,false,'pdv') RETURNING id`)).rows[0].id;
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);

  console.log('\nclientes: importar duas vezes não duplica');
  const csv = 'Nome;WhatsApp;CPF ou CNPJ;Observação\nMaria Lima;11 98888-7777;529.982.247-25;paga dia 5\nJoão Pedro;11977776666;;\nPadaria Central;;11.222.333/0001-81;';
  const a = await importa(casa, 'clientes', leCsv(csv, 'clientes').linhas);
  confere('primeira vez: 3 criados', a.criados === 3 && a.atualizados === 0, JSON.stringify(a));
  const b = await importa(casa, 'clientes', leCsv(csv, 'clientes').linhas);
  confere('segunda vez: 0 criados, 3 atualizados', b.criados === 0 && b.atualizados === 3, JSON.stringify(b));
  confere('a base continua com 3', await conta('cliente', casa) === 3);

  console.log('\ncasa pelo mesmo critério do WhatsApp');
  // cadastrado pelo WhatsApp como "joão pedro" (minúsculo, sem acento)...
  await cadastraNome(casa, 'cliente', 'joao pedro');
  confere('"joao pedro" pelo chat é o mesmo "João Pedro" da planilha', await conta('cliente', casa) === 3);
  // ...e a venda pelo WhatsApp cai no cliente importado
  await registraVenda(casa, { valor: 100, cliente: 'Maria Lima', aVista: true, faltando: [] }, hoje());
  confere('venda pelo chat cai no cliente importado', await conta('cliente', casa) === 3);

  console.log('\natualizar nunca apaga');
  const antes = (await consulta(`SELECT telefone, documento FROM cliente WHERE casa_id=$1 AND nome='Maria Lima'`, [casa])).rows[0];
  // planilha SEM as colunas de telefone e documento
  await importa(casa, 'clientes', leCsv('Nome;Observação\nMaria Lima;nova observação', 'clientes').linhas);
  const depois = (await consulta(`SELECT telefone, documento, observacao FROM cliente WHERE casa_id=$1 AND nome='Maria Lima'`, [casa])).rows[0];
  confere('telefone continua lá', depois.telefone === antes.telefone && !!antes.telefone, JSON.stringify({ antes, depois }));
  confere('documento continua lá', depois.documento === antes.documento && !!antes.documento);
  confere('o campo que veio foi atualizado', depois.observacao === 'nova observação');
  confere('telefone gravado no formato do WhatsApp', antes.telefone === '5511988887777', antes.telefone);

  console.log('\nlimite do plano: importa até o limite e avisa');
  const lote = ['Nome', ...Array.from({ length: 6 }, (_, i) => `Cliente Novo ${i + 1}`)].join('\n');
  const lim = await importa(casa, 'clientes', leCsv(lote, 'clientes').linhas, { limite: 5, jaTem: 3 });
  confere('entraram só os 2 que cabiam', lim.criados === 2 && lim.semVaga === 4, JSON.stringify(lim));
  // já existentes continuam sendo atualizados mesmo sem vaga: plano tranca recurso, nunca dado
  const cheio = await importa(casa, 'clientes', leCsv('Nome;Observação\nMaria Lima;com plano cheio', 'clientes').linhas, { limite: 0, jaTem: 99 });
  confere('sem vaga, quem já existe ainda é atualizado', cheio.atualizados === 1 && cheio.criados === 0);

  console.log('\nfornecedores');
  const f = await importa(casa, 'fornecedores', leCsv('Nome;Telefone;CNPJ\nDistribuidora Norte;1133334444;11.222.333/0001-81', 'fornecedores').linhas);
  confere('fornecedor importado', f.criados === 1 && await conta('fornecedor', casa) === 1);
  confere('não vira cliente', await conta('cliente', casa, "AND nome='Distribuidora Norte'") === 0);

  console.log('\nprodutos: planilha nunca mexe no estoque de quem já existe');
  const camisa = await cadastraProduto(casa, { nome: 'camiseta preta', preco: 40, custo: 18 });
  await contagemDeEstoque(casa, { produto: camisa.produto.nome, quantidade: 50 });
  // "Estoque atual" de um modelo ANTIGO: continua aceito como coluna
  const p = await importa(casa, 'produtos',
    leCsv('Nome;Preço de venda;Custo;Estoque atual;Estoque mínimo\nCamisetas pretas;49,90;;30;5\nBoné;39,90;15;12;', 'produtos').linhas);
  // "Camisetas pretas" casa com "camiseta preta" pela CHAVE, como no chat
  confere('plural casa com o produto existente (mesma regra do chat)', p.atualizados === 1 && p.criados === 1, JSON.stringify(p));
  const cam = (await consulta(`SELECT preco, custo, estoque, estoque_minimo FROM produto WHERE casa_id=$1 AND chave LIKE 'camiset%'`, [casa])).rows;
  confere('continua um produto só', cam.length === 1, JSON.stringify(cam));
  confere('preço atualizado, custo vazio NÃO apagou o 18', Number(cam[0].preco) === 49.9 && Number(cam[0].custo) === 18, JSON.stringify(cam[0]));
  // a planilha dizia 30; o produto tinha 50. Reduzir calado apagaria 20 unidades.
  confere('o estoque de quem já existia NÃO mudou (continua 50, não 30)', Number(cam[0].estoque) === 50, String(cam[0].estoque));
  confere('e a importação avisa por quê, com o caminho certo',
    (p.avisos ?? []).some((a) => /já existia com 50/.test(a.motivo) && /chegaram/.test(a.motivo)), JSON.stringify(p.avisos));
  const bone = (await consulta(`SELECT estoque FROM produto WHERE casa_id=$1 AND chave LIKE 'bone%'`, [casa])).rows[0];
  confere('produto NOVO recebe o estoque inicial', Number(bone?.estoque) === 12);
  const concorda = await consulta(
    `SELECT p.nome, p.estoque, u.saldo_depois, u.motivo FROM produto p
       JOIN LATERAL (SELECT saldo_depois, motivo FROM estoque_movimento WHERE produto_id = p.id ORDER BY criado_em DESC, id DESC LIMIT 1) u ON true
      WHERE p.casa_id=$1`, [casa]);
  confere('todo produto tem o saldo igual ao do histórico',
    concorda.rows.length === 2 && concorda.rows.every((x) => Number(x.estoque) === Number(x.saldo_depois)), JSON.stringify(concorda.rows));
  confere('o estoque do novo entrou como "estoque inicial"',
    concorda.rows.some((x) => /Bon/.test(x.nome) && /estoque inicial/.test(x.motivo)));

  console.log('\ntudo ou nada');
  const antesTudo = await conta('cliente', casa);
  let explodiu = false;
  try {
    // o nome de 200 caracteres cabe; forçamos a falha com um tipo inexistente no meio
    await importa(casa, 'clientes', [{ nome: 'Válido Um' }, { nome: null }]);
  } catch { explodiu = true; }
  confere('uma linha que quebra no banco desfaz o lote inteiro', explodiu && await conta('cliente', casa) === antesTudo,
    `explodiu=${explodiu} ${antesTudo}→${await conta('cliente', casa)}`);

  console.log('\nminha empresa');
  await salvaEmpresa(casa, { negocio_nome: 'Loja Import', telefone: valida('telefone', '11 99999-8888').valor, cnpj: valida('cnpj', '11.222.333/0001-81').valor });
  let d = await dadosDaEmpresa(casa);
  confere('grava os campos', d.negocio_nome === 'Loja Import' && d.telefone === '5511999998888' && d.cnpj === '11222333000181', JSON.stringify(d));
  await salvaEmpresa(casa, { email: 'a@b.com' });
  d = await dadosDaEmpresa(casa);
  confere('gravar um campo não mexe nos outros', d.telefone === '5511999998888' && d.email === 'a@b.com');
  await salvaEmpresa(casa, { email: null });
  confere('null apaga', (await dadosDaEmpresa(casa)).email === null);
  await salvaEmpresa(casa, { plano: 'pdv', teto_anual: 1 });
  confere('campo fora da lista é ignorado (não dá para mudar o plano por aqui)',
    (await consulta('SELECT teto_anual FROM casa WHERE id=$1', [casa])).rows[0].teto_anual !== 1);
} finally {
  if (casa) await consulta('DELETE FROM casa WHERE id = $1', [casa]).catch(() => {});
  await fecha();
}

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
