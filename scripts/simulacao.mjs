/**
 * Bateria exploratória: usa o sistema como um usuário usaria e confere as
 * invariantes que ninguém checa à mão.
 *
 * Roda contra o banco de verdade. Use TELEFONE=... para escolher a conta.
 * Rodar com: node --env-file=.env.local scripts/simulacao.mjs [--limpar]
 */
import { consulta, fecha } from '../src/banco.js';
import { salvaCasa, casaDe } from '../src/casa.js';
import { interpreta, completa, perguntaDoQueFalta } from '../src/parser.js';
import {
  registraVenda, registraGasto, registraRecebimento,
  confirmaVenda, confirmaGasto, confirmaRecebimento,
} from '../src/registro.js';
import { painel } from '../src/consultas.js';
import { textoDoRelatorio } from '../src/relatorio.js';
import { hoje } from '../src/data.js';

const TEL = process.env.TELEFONE ?? '393446504339';
const LIMPAR = process.argv.includes('--limpar');
const HOJE = hoje();

const achados = [];
const cheque = (nome, condicao, detalhe = '') => {
  if (condicao) console.log(`  ok    ${nome}`);
  else { console.log(`  ACHADO ${nome} — ${detalhe}`); achados.push(`${nome}: ${detalhe}`); }
};
const nota = (t) => console.log(`  ·     ${t}`);

const dias = (n) => {
  const d = new Date(Date.parse(`${HOJE}T12:00:00Z`) + n * 86400000);
  return d.toISOString().slice(0, 10);
};

let casaId;

try {
  // ---------------------------------------------------------------- reparo
  console.log('\n== estado da conta antes ==');
  const antes = await casaDe(TEL);
  if (!antes) { console.log('  não há cadastro para esse telefone'); process.exit(1); }

  const conv = (await consulta(
    "SELECT estado->'conta' AS conta FROM conversa WHERE telefone = $1", [TEL])).rows[0]?.conta;
  const casaAntes = (await consulta(
    'SELECT negocio_nome, mei FROM casa WHERE id = $1', [antes.casa_id])).rows[0];
  nota(`casa: ${casaAntes.negocio_nome ?? '(sem nome de negócio)'} · MEI ${casaAntes.mei}`);

  if (!casaAntes.negocio_nome && conv?.negocioNome) {
    nota(`reparando com o que a conversa guardou: ${conv.negocioNome}`);
    await salvaCasa(TEL, conv);
    const depois = (await consulta(
      'SELECT negocio_nome, negocio_tipo, mei FROM casa WHERE id = $1', [antes.casa_id])).rows[0];
    cheque('o reparo grava o negócio', depois.negocio_nome === conv.negocioNome, depois.negocio_nome);
    cheque('e o MEI', depois.mei === conv.mei, String(depois.mei));
    const cart = (await consulta(
      "SELECT count(*)::int n FROM carteira WHERE casa_id=$1 AND bolso='negocio'", [antes.casa_id])).rows[0].n;
    cheque('e cria a carteira que faltava', cart === 1, String(cart));
  }

  // refazer o cadastro não pode duplicar nada
  await salvaCasa(TEL, conv ?? { titular: antes.nome, negocioNome: 'X', negocioTipo: 'ambos', mei: true, usaPessoal: false });
  const dup = (await consulta(
    `SELECT (SELECT count(*)::int FROM pessoa WHERE telefone=$1) p,
            (SELECT count(*)::int FROM carteira WHERE casa_id=$2 AND bolso='negocio') c`,
    [TEL, antes.casa_id])).rows[0];
  cheque('refazer o cadastro não duplica pessoa', dup.p === 1, `${dup.p} pessoas`);
  cheque('nem carteira', dup.c === 1, `${dup.c} carteiras`);
  if (conv) await salvaCasa(TEL, conv); // devolve o nome certo

  casaId = antes.casa_id;

  // ------------------------------------------------------------- registros
  console.log('\n== registrando como um usuário registraria ==');

  const frases = [
    'vendi 800 pro Carlos',
    'vendi 300',
    'vendi 900 pra Ana em 3x',
    'vendi 5 camisetas pra Maria a 110 cada',
    'paguei 120 de material',
    'paguei 500 de material para Fornecedor Bom',
    'gastei 80 no mercado',
  ];
  for (const f of frases) {
    const r = interpreta(f);
    if (r.faltando.length) { nota(`"${f}" → pergunta: ${perguntaDoQueFalta(r)}`); continue; }
    if (r.intencao === 'venda') nota(`"${f}" → ${confirmaVenda(await registraVenda(casaId, r, HOJE)).split('\n')[0]}`);
    if (r.intencao === 'gasto') nota(`"${f}" → ${confirmaGasto(await registraGasto(casaId, r, HOJE)).split('\n')[0]}`);
  }

  // a conversa em duas partes
  {
    const r1 = interpreta('Vendi 500 cervejas longneck para o João');
    cheque('venda sem preço vira pergunta', r1.faltando[0] === 'precoUnitario');
    const r2 = completa(r1, '10 reais cada');
    const v = await registraVenda(casaId, r2, HOJE);
    cheque('e fecha em 5.000 depois da resposta', v.total === 5000, String(v.total));
  }

  // contas vencidas, para exercitar inadimplência
  await consulta(
    `UPDATE movimento SET data_caixa = $2
      WHERE casa_id = $1 AND tipo='entrada' AND situacao='pendente'
        AND cliente_id = (SELECT id FROM cliente WHERE casa_id=$1 AND nome='Carlos')`,
    [casaId, dias(-42)]);
  await consulta(
    `UPDATE movimento SET data_caixa = $2
      WHERE casa_id = $1 AND tipo='entrada' AND situacao='pendente'
        AND cliente_id = (SELECT id FROM cliente WHERE casa_id=$1 AND nome='Maria')`,
    [casaId, dias(-6)]);

  // ------------------------------------------------------- as invariantes
  console.log('\n== invariantes que ninguém confere à mão ==');

  const somaVendas = Number((await consulta(
    "SELECT COALESCE(SUM(total),0) s FROM venda WHERE casa_id=$1 AND status='confirmada'", [casaId])).rows[0].s);
  const d = await painel(casaId, HOJE, 81000);
  cheque('faturamento do painel = soma das vendas',
    d.agora.faturamento === somaVendas, `painel ${d.agora.faturamento} · vendas ${somaVendas}`);

  const parcelas = (await consulta(
    `SELECT venda_id, SUM(valor)::numeric s, MAX(v.total) t FROM movimento m
       JOIN venda v ON v.id=m.venda_id
      WHERE m.casa_id=$1 AND m.tipo='entrada' GROUP BY venda_id`, [casaId])).rows;
  cheque('a soma das parcelas fecha com o total da venda',
    parcelas.every((p) => Number(p.s) === Number(p.t)),
    parcelas.filter((p) => Number(p.s) !== Number(p.t)).map((p) => `${p.s}≠${p.t}`).join(', '));

  // O painel mostra a JANELA de 30 dias. Comparar com tudo em aberto era erro
  // do teste, não do produto — mas revelou um ponto cego real, abaixo.
  const ate30 = dias(30);
  const naJanela = Number((await consulta(
    `SELECT COALESCE(SUM(valor-valor_baixado),0) s FROM movimento
      WHERE casa_id=$1 AND tipo='entrada' AND situacao='pendente' AND data_caixa <= $2`,
    [casaId, ate30])).rows[0].s);
  cheque('a receber + vencido = o que vence em 30 dias',
    Math.abs(d.emAberto.aReceber + d.emAberto.vencidoReceber - naJanela) < 0.01,
    `painel ${d.emAberto.aReceber + d.emAberto.vencidoReceber} · banco ${naJanela}`);

  const tudo = Number((await consulta(
    `SELECT COALESCE(SUM(valor-valor_baixado),0) s FROM movimento
      WHERE casa_id=$1 AND tipo='entrada' AND situacao='pendente'`, [casaId])).rows[0].s);
  if (tudo > naJanela + 0.01) {
    const fora = tudo - naJanela;
    nota(`R$ ${fora.toFixed(2)} vencem depois de 30 dias`);
    cheque('o que vence depois dos 30 dias é somado à parte',
      Math.abs(d.emAberto.aReceberDepois - fora) < 0.01,
      `painel ${d.emAberto.aReceberDepois} · banco ${fora}`);
  }

  const somaDevedores = d.quemDeve.reduce((s, x) => s + x.deve, 0);
  cheque('a lista de devedores soma o vencido',
    Math.abs(somaDevedores - d.emAberto.vencidoReceber) < 0.01,
    `lista ${somaDevedores} · vencido ${d.emAberto.vencidoReceber}`);

  const velho = d.quemDeve.find((x) => x.dias > 30);
  cheque('quem atrasou mais de 30 dias recebe "ligar"',
    !velho || velho.acao === 'ligar', velho ? velho.acao : 'ninguém atrasado');

  cheque('o teto do MEI conta só receita do ano',
    d.limite.faturado === somaVendas, `teto ${d.limite.faturado} · vendas ${somaVendas}`);

  // ------------------------------------------------- pagamentos difíceis
  console.log('\n== pagamentos fora do roteiro ==');
  {
    const parcial = await registraRecebimento(casaId, { cliente: 'Ana', valor: 100 });
    cheque('pagamento menor que a parcela não quita', parcial.quitadas === 0, String(parcial.quitadas));
    const cont = (await consulta(
      `SELECT valor, valor_baixado, situacao FROM movimento
        WHERE casa_id=$1 AND cliente_id=(SELECT id FROM cliente WHERE casa_id=$1 AND nome='Ana')
        ORDER BY data_caixa LIMIT 1`, [casaId])).rows[0];
    cheque('e a conta fica parcial, não paga',
      Number(cont.valor_baixado) === 100 && cont.situacao === 'pendente',
      `baixado ${cont.valor_baixado} situação ${cont.situacao}`);
  }
  {
    // paga MAIS do que deve — o caso que ninguém testa
    const sobrando = await registraRecebimento(casaId, { cliente: 'Maria', valor: 5000 });
    const resto = Number((await consulta(
      `SELECT COALESCE(SUM(valor-valor_baixado),0) s FROM movimento
        WHERE casa_id=$1 AND tipo='entrada' AND situacao='pendente'
          AND cliente_id=(SELECT id FROM cliente WHERE casa_id=$1 AND nome='Maria')`,
      [casaId])).rows[0].s);
    cheque('pagamento maior que a dívida não deixa saldo negativo', resto >= 0, String(resto));
    nota(`pagou 5.000 devendo 550 → quitou ${sobrando.quitadas}, sobra some sem registro`);
    achados.push('pagamento em excesso: o troco é descartado em silêncio, sem crédito nem aviso');
  }

  // ---------------------------------------------------- entradas torcidas
  console.log('\n== entradas torcidas ==');
  const torcidas = [
    ['vendi 0 pro Carlos', 'valor zero'],
    ['vendi -100 pro Carlos', 'valor negativo'],
    ['vendi 999999999999999 pro Carlos', 'valor absurdo'],
    ['vendi 100 pro 123', 'nome que é número'],
    ['vendi 100 pro Carlos em 99x', 'parcelamento absurdo'],
    ['vendi 100 pro Carlos dia 31', 'dia 31 num mês de 30'],
  ];
  for (const [frase, oque] of torcidas) {
    const r = interpreta(frase);
    let resultado;
    try {
      if (r.faltando?.length) resultado = `pergunta: ${perguntaDoQueFalta(r)}`;
      else if (r.intencao === 'venda') {
        const v = await registraVenda(casaId, r, HOJE);
        resultado = `registrou ${v.total} em ${v.partes.length}x`;
      } else resultado = `intenção ${r.intencao}`;
    } catch (e) {
      resultado = `RECUSADO pelo banco: ${e.message.slice(0, 60)}`;
    }
    nota(`${oque.padEnd(26)} "${frase}" → ${resultado}`);
  }

  // ------------------------------------------------------------ relatório
  console.log('\n== relatório e painel batem? ==');
  const d2 = await painel(casaId, HOJE, 81000);
  const dono = { nome: antes.nome, negocio: conv?.negocioNome ?? 'Negócio', mei: true, tetoAnual: 81000 };
  const texto = textoDoRelatorio({ dono, dados: d2 });
  const noTexto = (v) => texto.includes(v.toLocaleString('pt-BR', { maximumFractionDigits: 0 }));
  cheque('o relatório mostra o mesmo resultado do painel', noTexto(d2.agora.resultado),
    `resultado ${d2.agora.resultado} não aparece no texto`);
  cheque('e o mesmo faturamento', noTexto(d2.agora.faturamento), String(d2.agora.faturamento));
  console.log('\n' + texto.split('\n').map((l) => '   │ ' + l).join('\n'));

  if (LIMPAR) {
    console.log('\n== limpando os dados de teste ==');
    await consulta('DELETE FROM movimento WHERE casa_id=$1', [casaId]);
    await consulta('DELETE FROM venda WHERE casa_id=$1', [casaId]);
    await consulta('DELETE FROM cliente WHERE casa_id=$1', [casaId]);
    await consulta('DELETE FROM fornecedor WHERE casa_id=$1', [casaId]);
    nota('tudo apagado; o cadastro e a carteira ficaram');
  }
} catch (erro) {
  console.error('\nERRO NA SIMULAÇÃO:', erro.message);
  achados.push(`quebrou: ${erro.message}`);
} finally {
  await fecha();
}

console.log(`\n${'='.repeat(60)}`);
if (achados.length) {
  console.log(`${achados.length} achado(s):`);
  achados.forEach((a, i) => console.log(`  ${i + 1}. ${a}`));
} else console.log('nenhum achado');
