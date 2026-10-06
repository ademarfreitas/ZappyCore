/**
 * Os consertos do teste exploratório contra o banco de verdade, numa casa
 * descartável: conta fixa (gera, não duplica, paga, cancela, desfaz),
 * dinheiro que entra a mais, nomes sem acento, cliente fantasma, lucro com
 * parcelas, "paguei … dia 10".
 */
import { consulta, fecha } from '../src/banco.js';
import { registraVenda, registraGasto, registraRecebimento, pagaContaAberta } from '../src/registro.js';
import { criaFixa, garanteFixas, listaFixas, encerraFixa, esqueceGeracao } from '../src/fixas.js';
import { novaOperacao, gravaOperacao, desfazOperacao, precisaConfirmar } from '../src/operacoes.js';
import { resultado } from '../src/consultas.js';
import { respondePergunta } from '../src/perguntas-dados.js';
import { qualPergunta } from '../src/perguntas.js';
import { interpreta } from '../src/parser.js';
import { hoje } from '../src/data.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const HOJE = hoje();
const dias = (k) => new Date(Date.parse(`${HOJE}T12:00:00Z`) + k * 86400000).toISOString().slice(0, 10);
let casa;
const n = async (sql, p = [casa]) => Number((await consulta(sql, p)).rows[0].n);
const P = (t) => interpreta(t, HOJE);

async function lanca(fn, r, acao, efeitosDe = () => ({})) {
  const id = novaOperacao();
  const x = await fn(casa, { ...r, operacaoId: id }, HOJE);
  await gravaOperacao({ id, casaId: casa, origem: 'texto', acao, interpretacao: r, efeitos: efeitosDe(x) });
  return { id, x };
}

try {
  casa = (await consulta(
    `INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal)
     VALUES ('Consertos','Teste Consertos','ambos',true,false) RETURNING id`)).rows[0].id;
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);

  console.log('\nconta fixa');
  const dia = Number(dias(3).slice(8, 10));      // vence daqui a 3 dias: a deste mês ainda está por vir
  const f = await lanca(criaFixa, { ...P(`aluguel de 1200 todo dia ${dia}`), tipo: 'saida' }, 'fixa', (x) => ({ recorrenteId: x.id, novos: x.novos }));
  const ocorr = await n("SELECT count(*)::int n FROM movimento WHERE casa_id=$1 AND recorrente_id IS NOT NULL AND situacao='pendente'");
  confere('gera as próximas ~3 ocorrências em aberto', ocorr >= 3 && ocorr <= 4, String(ocorr));
  confere('a primeira é a deste mês', f.x.proximas[0] === dias(3), J(f.x.proximas));
  const rot = (await consulta('SELECT rotulo, descricao_cifrada IS NOT NULL AS cifrada FROM recorrente WHERE casa_id=$1', [casa])).rows[0];
  confere('a descrição fica cifrada, o rótulo é genérico', rot.cifrada && rot.rotulo === 'Conta fixa', JSON.stringify(rot));
  esqueceGeracao(casa);
  const novas = await garanteFixas(casa, HOJE);
  confere('gerar de novo não duplica', novas === 0 && await n("SELECT count(*)::int n FROM movimento WHERE casa_id=$1 AND recorrente_id IS NOT NULL") === ocorr, String(novas));
  const pr = await consulta(`SELECT (SELECT count(*) FROM movimento WHERE casa_id=$1 AND tipo='saida' AND situacao='pendente' AND data_caixa BETWEEN $2 AND $3)::int n`, [casa, HOJE, dias(95)]);
  confere('a projeção (contas a pagar dos próximos 95 dias) vê os aluguéis', Number(pr.rows[0].n) >= 3);
  const pg = await lanca((c, r, h) => pagaContaAberta(c, r, h), P('paguei 1200 de aluguel'), 'pagamento', (x) => ({ antes: x.antes }));
  confere('"paguei 1200 de aluguel" baixa a ocorrência mais próxima', pg.x && pg.x.quitadas === 1 && /aluguel/.test(pg.x.conta ?? ''), JSON.stringify(pg.x));
  const baixada = (await consulta("SELECT data_caixa::text d FROM movimento WHERE casa_id=$1 AND recorrente_id IS NOT NULL AND situacao='baixado'", [casa])).rows;
  confere('foi a deste mês', baixada.length === 1 && baixada[0].d === dias(3), JSON.stringify(baixada));
  const lista = await listaFixas(casa, HOJE);
  confere('"contas fixas" lista a do aluguel', lista.length === 1 && lista[0].descricao === 'aluguel' && lista[0].valor === 1200);
  const d1 = await desfazOperacao(casa, f.id);
  confere('desfazer a criação com uma ocorrência já paga: recusa', !d1.ok && d1.motivo === 'depende', JSON.stringify(d1.motivo));
  const enc = await encerraFixa(casa, 'aluguel', HOJE);
  confere('cancelar: para e tira as futuras não pagas', enc.encerrada && enc.apagadas >= 2 && await n("SELECT count(*)::int n FROM movimento WHERE casa_id=$1 AND recorrente_id IS NOT NULL AND situacao='pendente'") === 0, JSON.stringify(enc));
  confere('a paga fica (é histórico)', await n("SELECT count(*)::int n FROM movimento WHERE casa_id=$1 AND recorrente_id IS NOT NULL AND situacao='baixado'") === 1);
  esqueceGeracao(casa);
  confere('encerrada não gera mais', await garanteFixas(casa, HOJE) === 0);

  const g = await lanca(criaFixa, { ...P('internet 99,90 todo dia 5'), tipo: 'saida' }, 'fixa', (x) => ({ recorrenteId: x.id, novos: x.novos }));
  const d2 = await desfazOperacao(casa, g.id);
  confere('desfazer uma fixa sem pagamento apaga ela e as ocorrências', d2.ok && await n("SELECT count(*)::int n FROM recorrente WHERE casa_id=$1 AND fim IS NULL") === 0);
  const jp = await lanca(criaFixa, { ...P(`paguei 300 de contador todo mês dia ${dia}`), tipo: 'saida' }, 'fixa', (x) => ({ recorrenteId: x.id }));
  confere('"paguei … todo mês": a deste mês já sai paga', jp.x.pagaHoje === HOJE && await n("SELECT count(*)::int n FROM movimento WHERE casa_id=$1 AND recorrente_id=$2 AND situacao='baixado'", [casa, jp.x.id]) === 1);

  const longe = Number(dias(20).slice(8, 10));
  await criaFixa(casa, { ...P(`contador 300 todo dia ${longe}`), tipo: 'saida' }, HOJE);
  const outro = await pagaContaAberta(casa, P('paguei 400 pro contador'), HOJE, { soValorExato: true });
  confere('"paguei 400 pro contador" com a fixa de 300 daqui a 20 dias: é outro gasto', outro === null, JSON.stringify(outro));
  const mesmo = await pagaContaAberta(casa, P('paguei 300 de contador'), HOJE, { soValorExato: true });
  confere('"paguei 300 de contador" (mesmo valor) baixa a fixa', mesmo && mesmo.quitadas === 1);

  console.log('\ndinheiro que entra a mais não some');
  await registraVenda(casa, { valor: 300, cliente: 'João', aVista: false, diaVencimento: null, vencimentoEm: dias(10), faltando: [] }, HOJE);
  const antesCaixa = await n("SELECT COALESCE(SUM(valor_baixado),0)::float n FROM movimento WHERE casa_id=$1 AND tipo='entrada'");
  const rc = await lanca((c, r, h) => registraRecebimento(c, r, h), P('caiu 900 do joao'), 'recebimento', (x) => ({ antes: x.antes }));
  const depoisCaixa = await n("SELECT COALESCE(SUM(valor_baixado),0)::float n FROM movimento WHERE casa_id=$1 AND tipo='entrada'");
  confere('"joao" sem acento acha o João', !rc.x.semCliente && rc.x.quitadas === 1, JSON.stringify(rc.x));
  confere('os 900 entram no caixa (300 da conta + 600 a mais)', Math.abs(depoisCaixa - antesCaixa - 900) < 0.01, `${antesCaixa} → ${depoisCaixa}`);
  const dr = await desfazOperacao(casa, rc.id);
  confere('desfazer tira os 600 a mais e volta a conta', dr.ok && Math.abs(await n("SELECT COALESCE(SUM(valor_baixado),0)::float n FROM movimento WHERE casa_id=$1 AND tipo='entrada'") - antesCaixa) < 0.01);

  console.log('\nnome sem acento e cliente fantasma');
  await registraVenda(casa, { valor: 100, cliente: 'JOAO', aVista: true, faltando: [] }, HOJE);
  confere('"JOAO" é o mesmo João', await n("SELECT count(*)::int n FROM cliente WHERE casa_id=$1") === 1);
  const t = await lanca(registraVenda, { valor: 800, cliente: 'Cliente Fantasma', aVista: true, faltando: [] }, 'venda', (x) => ({ novos: x.novos }));
  confere('a venda diz que criou o cliente', t.x.novos.length === 1);
  await desfazOperacao(casa, t.id);
  confere('desfazer apaga o cliente que ficou vazio', await n("SELECT count(*)::int n FROM cliente WHERE casa_id=$1 AND nome='Cliente Fantasma'") === 0);
  const t2 = await lanca(registraVenda, { valor: 50, cliente: 'João', aVista: true, faltando: [] }, 'venda', (x) => ({ novos: x.novos }));
  await desfazOperacao(casa, t2.id);
  confere('mas não apaga cliente que já existia', await n("SELECT count(*)::int n FROM cliente WHERE casa_id=$1 AND nome='João'") === 1);

  console.log('\nlucro: gasto parcelado conta no mês de cada parcela');
  const inicio = `${HOJE.slice(0, 7)}-01`, fim = `${HOJE.slice(0, 7)}-28`;
  const antesRes = await resultado(casa, inicio, fim);
  await registraGasto(casa, { ...P('vou pagar 1000 de IPTU em 10x dia 1'), faltando: [] }, HOJE);
  const depoisRes = await resultado(casa, inicio, fim);
  confere('IPTU em 10x: no máximo uma parcela (R$ 100) neste mês, não R$ 1.000', depoisRes.despesas - antesRes.despesas <= 100.01, `${antesRes.despesas} → ${depoisRes.despesas}`);

  console.log('\n"paguei … dia N" é pago no dia N');
  const diaPassado = Number(HOJE.slice(8, 10)) > 1 ? 1 : null;
  if (diaPassado) {
    const x = await registraGasto(casa, P('paguei 400 de material dia 1'), HOJE);
    const m = (await consulta("SELECT situacao, baixado_em::text b FROM movimento WHERE casa_id=$1 AND valor=400 AND tipo='saida'", [casa])).rows[0];
    confere('pago, com a data dita', x.aVista && m.situacao === 'baixado' && m.b === `${HOJE.slice(0, 8)}01`, JSON.stringify(m));
  }

  console.log('\n"quanto o João me deve?"');
  await registraVenda(casa, { valor: 250, cliente: 'Maria', aVista: false, vencimentoEm: dias(5), faltando: [] }, HOJE);
  const resp = await respondePergunta(casa, qualPergunta('quanto a maria me deve?', HOJE), HOJE);
  confere('responde só da Maria', /Maria te deve R\$ 250,00/.test(resp), resp);
  const nada = await respondePergunta(casa, qualPergunta('quanto o João me deve?', HOJE), HOJE);
  // o recebimento foi desfeito acima: a conta de 300 voltou a ficar aberta
  confere('João: só a conta dele que voltou a abrir', /João te deve R\$ 300,00/.test(nada), nada);

  console.log('\nconfirmação usa o habitual por lançamento');
  for (let i = 0; i < 6; i++) await gravaOperacao({ id: novaOperacao(), casaId: casa, acao: 'venda', interpretacao: { valor: 500 } });
  await gravaOperacao({ id: novaOperacao(), casaId: casa, acao: 'venda', interpretacao: { valor: 700, parcelas: 12 } });
  confere('R$ 1.500 não pede confirmação (habitual ~500)', await precisaConfirmar(casa, { intencao: 'venda', valor: 1500 }) === null);

  await consulta('DELETE FROM casa WHERE id=$1', [casa]);
  confere('apagar a conta apaga as contas fixas', await n('SELECT count(*)::int n FROM recorrente WHERE casa_id=$1') === 0);
  casa = null;
} catch (e) {
  confere('a suíte quebrou', false, `${e.message}\n${e.stack?.split('\n').slice(1, 4).join('\n')}`);
} finally {
  if (casa) await consulta('DELETE FROM casa WHERE id=$1', [casa]);
  await fecha();
}
function J(x) { return JSON.stringify(x); }
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
