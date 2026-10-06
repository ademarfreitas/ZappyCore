/**
 * Foto e PDF de ponta a ponta no banco (sem chamar modelo nenhum): o que cada
 * documento grava, o que conta como repetido e o "Desfazer".
 */
import { consulta, fecha } from '../src/banco.js';
import { registraGasto } from '../src/registro.js';
import { planoDoRegistro, registraLeitura, desfazLeitura } from '../src/registro-leitura.js';
import { usoDoMes, contaUso, tokensDe } from '../src/uso-ia.js';
import { decifra } from '../src/cifra.js';
import { hoje } from '../src/data.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const HOJE = hoje();
const dias = (n) => new Date(Date.parse(`${HOJE}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const base = { outraParte: null, valorTotal: null, data: null, vencimento: null, descricao: null, categoria: null, itens: [] };
let casa;
const conta = async (sql, p = [casa]) => Number((await consulta(sql, p)).rows[0].n);

try {
  casa = (await consulta(
    `INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal)
     VALUES ('Leitura','Teste Leitura','ambos',true,false) RETURNING id`)).rows[0].id;
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);

  console.log('\ncupom');
  const cupom = planoDoRegistro({ ...base, natureza: 'compra', outraParte: 'POSTO SHELL LTDA', valorTotal: 187.4, data: dias(-1), descricao: 'gasolina', categoria: 'transporte_neg' }, HOJE);
  const x1 = await registraLeitura(casa, cupom, HOJE);
  const m1 = (await consulta(
    `SELECT m.valor, m.situacao, m.data_fato::text, m.categoria, f.nome AS fornecedor, m.descricao_cifrada, m.descricao_chave
       FROM movimento m LEFT JOIN fornecedor f ON f.id = m.fornecedor_id WHERE m.id = $1`, [x1.criados.movimentos[0]])).rows[0];
  confere('grava 1 gasto pago, na data do cupom', m1 && Number(m1.valor) === 187.4 && m1.situacao === 'baixado' && m1.data_fato === dias(-1), JSON.stringify(m1));
  confere('fornecedor com nome limpo e categoria do documento', m1.fornecedor === 'Posto Shell' && m1.categoria === 'transporte_neg');
  if (m1.descricao_chave) confere('descrição cifrada, como no lançamento escrito', decifra(m1.descricao_cifrada, m1.descricao_chave) === 'gasolina');

  console.log('\nrepetido');
  const x2 = await registraLeitura(casa, cupom, HOJE);
  confere('a mesma foto de novo não grava', x2.repetidoUnico && x2.criados.movimentos.length === 0);
  await registraGasto(casa, { valor: 45, descricao: 'almoço', parcelas: 1 }, HOJE);
  const almoco = planoDoRegistro({ ...base, natureza: 'compra', valorTotal: 45, data: dias(-2) }, HOJE);
  confere('cupom de algo já escrito à mão (2 dias de diferença) é repetido', (await registraLeitura(casa, almoco, HOJE)).repetidoUnico);
  const longe = planoDoRegistro({ ...base, natureza: 'compra', valorTotal: 45, data: dias(-10) }, HOJE);
  confere('mesmo valor 10 dias antes é outro gasto', !(await registraLeitura(casa, longe, HOJE)).repetidoUnico);
  const forca = await registraLeitura(casa, almoco, HOJE, { forcar: true });
  confere('"lançar mesmo assim" grava', forca.criados.movimentos.length === 1);

  console.log('\nboleto');
  const boleto = planoDoRegistro({ ...base, natureza: 'boleto', outraParte: 'ENEL', valorTotal: 312.9, vencimento: dias(14), descricao: 'luz', categoria: 'estrutura' }, HOJE);
  const xb = await registraLeitura(casa, boleto, HOJE);
  const mb = (await consulta('SELECT situacao, data_caixa::text, valor_baixado FROM movimento WHERE id=$1', [xb.criados.movimentos[0]])).rows[0];
  confere('boleto fica em contas a pagar, no vencimento', mb.situacao === 'pendente' && mb.data_caixa === dias(14) && Number(mb.valor_baixado) === 0);
  confere('o mesmo boleto de novo é repetido', (await registraLeitura(casa, boleto, HOJE)).repetidoUnico);

  console.log('\nfatura');
  await registraGasto(casa, { valor: 89.9, descricao: 'internet', parcelas: 1 }, HOJE);
  const itens = [
    { data: dias(-20), descricao: 'Kalunga', valor: 120, tipo: 'compra', parcela: null, categoria: 'estrutura' },
    { data: dias(-18), descricao: 'Café', valor: 12, tipo: 'compra', parcela: null, categoria: 'outros_neg' },
    { data: dias(-18), descricao: 'Café', valor: 12, tipo: 'compra', parcela: null, categoria: 'outros_neg' },
    { data: dias(-1), descricao: 'Vivo Fibra', valor: 89.9, tipo: 'compra', parcela: null, categoria: 'estrutura' },
    { data: dias(-5), descricao: 'Estorno', valor: 30, tipo: 'estorno', parcela: null, categoria: 'outros_neg' },
    { data: dias(-3), descricao: 'IOF', valor: 2.1, tipo: 'encargo', parcela: null, categoria: 'outros_neg' },
  ];
  const fatura = planoDoRegistro({ ...base, natureza: 'fatura_cartao', outraParte: 'NUBANK', valorTotal: 206.0, vencimento: dias(10), data: dias(-2), itens }, HOJE);
  const antes = await conta('SELECT count(*) n FROM movimento WHERE casa_id=$1');
  const xf = await registraLeitura(casa, fatura, HOJE);
  confere('4 novos: o que já estava escrito (internet) não repete', xf.criados.movimentos.length === 4 && xf.repetidos === 1, JSON.stringify({ c: xf.criados.movimentos.length, r: xf.repetidos }));
  confere('dois cafés iguais na fatura são dois gastos', await conta(`SELECT count(*) n FROM movimento WHERE id = ANY($1::uuid[]) AND valor = 12`, [xf.criados.movimentos]) === 2);
  confere('tudo vence no dia da fatura, em aberto', await conta(`SELECT count(*) n FROM movimento WHERE id = ANY($1::uuid[]) AND data_caixa = $2 AND situacao='pendente'`, [xf.criados.movimentos, dias(10)]) === 4);
  confere('fatura não cria fornecedor por item', await conta(`SELECT count(*) n FROM movimento WHERE id = ANY($1::uuid[]) AND fornecedor_id IS NOT NULL`, [xf.criados.movimentos]) === 0);
  confere('a mesma fatura de novo não grava nada', (await registraLeitura(casa, fatura, HOJE)).criados.movimentos.length === 0);

  console.log('\ndesfazer');
  confere('desfaz exatamente o que a leitura criou', await desfazLeitura(casa, xf.criados) === 4);
  confere('o livro volta ao que era', await conta('SELECT count(*) n FROM movimento WHERE casa_id=$1') === antes);
  confere('desfazer de novo não apaga mais nada', await desfazLeitura(casa, xf.criados) === 0);
  const outra = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal) VALUES ('Outra','Outra','ambos',true,false) RETURNING id`)).rows[0].id;
  try {
    confere('não desfaz lançamento de outra conta', await desfazLeitura(outra, x1.criados) === 0
      && await conta('SELECT count(*) n FROM movimento WHERE id=$1', [x1.criados.movimentos[0]]) === 1);
  } finally { await consulta('DELETE FROM casa WHERE id=$1', [outra]); }
  await consulta(`UPDATE movimento SET criado_em = now() - interval '2 days' WHERE id = $1`, [x1.criados.movimentos[0]]);
  confere('passou de 24 horas, não desfaz', await desfazLeitura(casa, x1.criados) === 0);

  console.log('\nvenda e Pix recebido');
  const nota = planoDoRegistro({ ...base, natureza: 'venda', outraParte: 'LOJA BELA VISTA LTDA', valorTotal: 1200, data: HOJE, vencimento: dias(30) }, HOJE);
  const xv = await registraLeitura(casa, nota, HOJE);
  const rv = (await consulta(`SELECT count(*) FILTER (WHERE situacao='pendente') p, count(*) n FROM movimento m JOIN venda v ON v.id=m.venda_id WHERE v.casa_id=$1 AND v.numero=$2`, [casa, xv.venda.numero])).rows[0];
  confere('nota de venda com vencimento vira conta a receber', Number(rv.p) === 1 && Number(rv.n) === 1);
  const pix = planoDoRegistro({ ...base, natureza: 'pix_recebido', outraParte: 'Loja Bela Vista', valorTotal: 500, data: HOJE }, HOJE);
  const xp = await registraLeitura(casa, pix, HOJE);
  confere('Pix recebido de quem deve baixa na conta', xp.recebimento && xp.recebimento.aindaDeve === 700, JSON.stringify(xp.recebimento));
  const pix2 = planoDoRegistro({ ...base, natureza: 'pix_recebido', outraParte: 'Ana Nova', valorTotal: 80, data: HOJE }, HOJE);
  const xp2 = await registraLeitura(casa, pix2, HOJE);
  const pv = (await consulta(`SELECT count(*) FILTER (WHERE situacao='baixado') b FROM movimento m JOIN venda v ON v.id=m.venda_id WHERE v.casa_id=$1 AND v.numero=$2`, [casa, xp2.venda.numero])).rows[0];
  confere('Pix de quem não devia vira venda já recebida (não conta a receber)', xp2.comoVenda && Number(pv.b) === 1);
  confere('desfazer a venda apaga venda, item e conta', await desfazLeitura(casa, xp2.criados) === 1
    && await conta('SELECT count(*) n FROM venda WHERE casa_id=$1 AND numero=$2', [casa, xp2.venda.numero]) === 0);

  console.log('\ncota do mês');
  await contaUso(casa, HOJE, { fotos: 1, entrada: 2000, saida: 300 });
  await contaUso(casa, HOJE, { fotos: 1, audios: 2, segundos: 12.6 });
  const u = await usoDoMes(casa, HOJE);
  confere('conta fotos e áudios do mês', u.fotos === 2 && u.audios === 2, JSON.stringify(u));
  confere('tokens somados para o custo real', await conta('SELECT tokens_entrada n FROM uso_ia WHERE casa_id=$1') === 2000);
  confere('tokens com fallback somam as tentativas', tokensDe({ input_tokens: 5, output_tokens: 1, iterations: [{ input_tokens: 100, output_tokens: 10 }, { input_tokens: 120, output_tokens: 40 }] }).entrada === 220);
  await consulta('DELETE FROM casa WHERE id=$1', [casa]);
  confere('apagar a conta apaga o uso junto', await conta('SELECT count(*) n FROM uso_ia WHERE casa_id=$1') === 0);
  casa = null;
} catch (e) {
  confere('a suíte quebrou', false, `${e.message}\n${e.stack?.split('\n').slice(1, 3).join('\n')}`);
} finally {
  if (casa) await consulta('DELETE FROM casa WHERE id=$1', [casa]);
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
