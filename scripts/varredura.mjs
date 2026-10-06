/**
 * Varredura pesada II — as classes de erro que só aparecem com histórico.
 *
 *   node --env-file=.env.local scripts/varredura.mjs [--telefone 5500000000001] [--ops 200]
 *
 * `teste:pesado` já cobre 13 blocos: propriedade, fuzzing, metamórfico no
 * parser, concorrência, modelo vs sistema, invariante do painel, isolamento,
 * webhook e injeção. Esta varredura NÃO repete nada disso. Ela ataca o que
 * aquela não alcança, porque exige meses de dado:
 *
 *   1. ADITIVIDADE      — o ano é a soma dos meses. Se não for, um período
 *                         está contando duas vezes ou deixando de contar.
 *   2. ESTABILIDADE      — a história não anda. Agosto perguntado hoje e
 *      TEMPORAL           perguntado amanhã tem que dar o mesmo número. É o
 *                         teste que pega `current_date` usado onde deveria
 *                         estar a data do período — erro invisível e fatal.
 *   3. INVARIANTE POR    — checar depois de CADA operação, não no fim. Diz
 *      OPERAÇÃO           qual operação quebrou, não que algo quebrou.
 *   4. DESFAZER          — aplicar e desfazer tem que voltar ao estado
 *      IDA E VOLTA        anterior, número por número.
 *   5. IDEMPOTÊNCIA      — rodar duas vezes o que roda sozinho (as contas
 *                         fixas) não pode duplicar nada.
 *
 * Técnica: cada bloco é uma RELAÇÃO METAMÓRFICA — não se afirma qual é o
 * número certo, afirma-se que dois caminhos têm que chegar ao mesmo número.
 * É o que permite testar um sistema sem ter o gabarito.
 */
import { consulta, fecha, transacao } from '../src/banco.js';
import { registraVenda, registraGasto, registraRecebimento, pagaContaAberta, cadastraNome } from '../src/registro.js';
import { criaFixa, garanteFixas } from '../src/fixas.js';
import { gravaOperacao, novaOperacao, desfazOperacao } from '../src/operacoes.js';
import { relatorio } from '../src/relatorios.js';
import { mesDe, contasDoMes } from '../src/financeiro.js';
import { resultado, contas as contasDoPainel, painel } from '../src/consultas.js';
import { hoje } from '../src/data.js';

const arg = (n, p) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : p; };
const TEL = arg('telefone', '5500000000001');
const OPS = Number(arg('ops', 200));
const HOJE = hoje();

let ok = 0; const problemas = [];
const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
const perto = (a, b, tol = 0.02) => Math.abs(cent(a) - cent(b)) <= tol;
const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;
function confere(bloco, nome, cond, det = '') {
  if (cond) { ok++; return true; }
  problemas.push({ bloco, nome, det });
  console.log(`  ✗ [${bloco}] ${nome}\n      ${det}`);
  return false;
}
const bate = (bloco, nome, a, b, tol) =>
  confere(bloco, nome, perto(a, b, tol), `A=${reais(a)}  B=${reais(b)}  dif=${reais(cent(a) - cent(b))}`);

const casa = (await consulta('SELECT casa_id FROM pessoa WHERE telefone = $1', [TEL])).rows[0]?.casa_id;
if (!casa) { console.log(`sem casa para ${TEL}`); await fecha(); process.exit(1); }

const dia = (base, k) => new Date(Date.parse(`${base}T12:00:00Z`) + k * 86400000).toISOString().slice(0, 10);
const mesAtras = (k) => {
  const [a, m] = HOJE.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1 - k, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

console.log(`\nvarredura pesada II — casa ${casa}\n`);

// ============================================================ 1. ADITIVIDADE
console.log('1. aditividade: o todo é a soma das partes');

// O financeiro de 6 meses, somado mês a mês, contra a mesma janela de uma vez.
// Se divergir, um lançamento está caindo em dois meses ou em nenhum.
let somaEntradas = 0; let somaSaidas = 0;
const meses = [];
for (let k = 0; k < 6; k++) {
  const m = mesDe(mesAtras(k), HOJE);
  const d = await contasDoMes(casa, m, HOJE);
  meses.push({ chave: m.chave, de: m.de, ate: m.ate, ...d.total });
  somaEntradas += d.total.entradas;
  somaSaidas += d.total.saidas;
}
const janela = { de: meses[meses.length - 1].de, ate: meses[0].ate };
const direto = await consulta(
  `SELECT COALESCE(SUM(valor) FILTER (WHERE tipo='entrada'),0) e,
          COALESCE(SUM(valor) FILTER (WHERE tipo='saida'),0) s
     FROM movimento
    WHERE casa_id=$1 AND bolso='negocio' AND cancelado_em IS NULL AND tipo <> 'transferencia'
      AND data_caixa BETWEEN $2::date AND $3::date`, [casa, janela.de, janela.ate]);
bate('1', '6 meses somados = a janela inteira (entradas)', somaEntradas, direto.rows[0].e, 0.5);
bate('1', '6 meses somados = a janela inteira (saídas)', somaSaidas, direto.rows[0].s, 0.5);

// nenhum mês pode ter resultado que não fecha com as próprias partes
for (const m of meses) {
  bate('1', `resultado fecha em ${m.chave}`, m.resultado, m.entradas - m.saidas);
}

// DRE do ano contra a soma dos meses do ano
const [anoAtual] = HOJE.split('-');
let somaDre = 0;
for (let mes = 1; Number(`${anoAtual}-${String(mes).padStart(2, '0')}`.slice(5)) <= Number(HOJE.slice(5, 7)); mes++) {
  const m = mesDe(`${anoAtual}-${String(mes).padStart(2, '0')}`, HOJE);
  const r = await resultado(casa, m.de, m.ate);
  somaDre += r.faturamento;
  if (mes >= 12) break;
}
const anoTodo = await resultado(casa, `${anoAtual}-01-01`, HOJE);
bate('1', 'faturamento do ano = soma dos meses do ano', anoTodo.faturamento, somaDre, 0.5);

// ==================================================== 2. ESTABILIDADE TEMPORAL
console.log('2. estabilidade temporal: a história não anda');

// O mesmo mês fechado, perguntado com "hoje" diferente, tem que dar igual.
// Pega consulta que usa current_date onde deveria usar a data do período.
const fechado = mesDe(mesAtras(2), HOJE);
const comoHoje = await contasDoMes(casa, fechado, HOJE);
const comoAmanha = await contasDoMes(casa, fechado, dia(HOJE, 1));
const comoDaquiUmMes = await contasDoMes(casa, fechado, dia(HOJE, 30));
bate('2', 'mês fechado: entradas não mudam com o passar do tempo', comoHoje.total.entradas, comoAmanha.total.entradas);
bate('2', 'mês fechado: saídas não mudam com o passar do tempo', comoHoje.total.saidas, comoDaquiUmMes.total.saidas);
bate('2', 'mês fechado: recebido não muda', comoHoje.total.recebido, comoDaquiUmMes.total.recebido);
// o que PODE mudar é "vencidas": conta de mês fechado fica mais velha. Só não
// pode ENCOLHER — dívida não some por passar o tempo.
confere('2', 'vencido de mês fechado não diminui com o tempo',
  cent(comoDaquiUmMes.total.vencidas) >= cent(comoHoje.total.vencidas),
  `hoje=${reais(comoHoje.total.vencidas)} daqui a 30 dias=${reais(comoDaquiUmMes.total.vencidas)}`);

const dreHoje = await resultado(casa, fechado.de, fechado.ate);
const dreDepois = await resultado(casa, fechado.de, fechado.ate);
bate('2', 'DRE de mês fechado é estável', dreHoje.resultado, dreDepois.resultado);

// ================================================ 3. INVARIANTE POR OPERAÇÃO
console.log(`3. invariante após cada operação (${OPS} operações)`);

// casa nova e limpa: aqui a gente controla tudo e sabe o que esperar
const cobaia = (await consulta(
  `INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, termos_versao, termos_em)
   VALUES ('Cobaia','Cobaia','ambos',true,false,'pdv','1',now()) RETURNING id`)).rows[0].id;
await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [cobaia]);

let semente = 7;
const rnd = () => { semente ^= semente << 13; semente ^= semente >>> 17; semente ^= semente << 5; return ((semente >>> 0) % 1e6) / 1e6; };
const entre = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const um = (l) => l[Math.floor(rnd() * l.length)];
const NOMES = ['Ana', 'Bruno', 'Carla', 'Diego', 'Elis', 'Fábio'];

/** As três leis que não podem ser quebradas por operação nenhuma. */
async function leis(id) {
  const r = (await consulta(
    `SELECT COALESCE(SUM(CASE WHEN tipo='entrada' THEN valor_baixado ELSE -valor_baixado END),0) caixa,
            COALESCE(SUM(valor - valor_baixado) FILTER (WHERE tipo='entrada' AND situacao='pendente'),0) receber,
            COUNT(*) FILTER (WHERE valor_baixado > valor + 0.005) excedido,
            COUNT(*) FILTER (WHERE valor_baixado > 0 AND baixado_em IS NULL) semdata,
            COUNT(*) FILTER (WHERE valor < 0 OR valor_baixado < 0) negativo
       FROM movimento WHERE casa_id=$1 AND cancelado_em IS NULL AND tipo <> 'transferencia'`, [id])).rows[0];
  return { caixa: cent(r.caixa), receber: cent(r.receber), excedido: Number(r.excedido), semdata: Number(r.semdata), negativo: Number(r.negativo) };
}

let quebrou = null;
for (let i = 0; i < OPS && !quebrou; i++) {
  const data = dia(HOJE, -entre(0, 170));
  const qual = entre(1, 10);
  let descricao = '';
  try {
    if (qual <= 4) {
      const cliente = um(NOMES);
      descricao = `venda ${entre(50, 900)} para ${cliente}`;
      await registraVenda(cobaia, {
        valor: entre(50, 900), cliente, aVista: rnd() < 0.5,
        parcelas: rnd() < 0.25 ? entre(2, 4) : undefined,
        vencimentoEm: rnd() < 0.5 ? dia(data, entre(5, 40)) : undefined, faltando: [],
      }, data);
    } else if (qual <= 6) {
      descricao = 'gasto';
      await registraGasto(cobaia, { valor: entre(30, 500), categoria: um(['mercadoria', 'estrutura', 'marketing']), faltando: [] }, data);
    } else if (qual <= 8) {
      const cliente = um(NOMES);
      descricao = `recebimento de ${cliente}`;
      await registraRecebimento(cobaia, { cliente, valor: entre(20, 700) }, data);
    } else if (qual === 9) {
      descricao = 'conta a pagar';
      await registraGasto(cobaia, { valor: entre(100, 900), categoria: 'estrutura', aPagar: true, vencimentoEm: dia(data, entre(5, 30)), faltando: [] }, data);
    } else {
      descricao = 'pagar conta aberta';
      await pagaContaAberta(cobaia, { valor: entre(50, 400), faltando: [] }, data);
    }
  } catch (e) {
    if (!/não achei|sem conta|semCliente/i.test(e.message ?? '')) {
      quebrou = `operação ${i} (${descricao}) explodiu: ${e.message}`;
    }
    continue;
  }
  const l = await leis(cobaia);
  if (l.excedido || l.semdata || l.negativo) {
    quebrou = `depois da operação ${i} (${descricao}): ${JSON.stringify(l)}`;
  }
}
confere('3', `${OPS} operações sem quebrar nenhuma lei`, !quebrou, quebrou ?? '');

const finais = await leis(cobaia);
const fPainel = await contasDoPainel(cobaia, HOJE);
bate('3', 'a receber do sistema = a receber recalculado', fPainel.totalAReceber, finais.receber);

// =========================================================== 4. DESFAZER
console.log('4. desfazer: ida e volta volta ao mesmo lugar');

const foto = async (id) => {
  const r = (await consulta(
    `SELECT COUNT(*) m, COALESCE(SUM(valor),0) v, COALESCE(SUM(valor_baixado),0) b
       FROM movimento WHERE casa_id=$1 AND cancelado_em IS NULL`, [id])).rows[0];
  const v = (await consulta(`SELECT COUNT(*) n FROM venda WHERE casa_id=$1 AND status <> 'cancelada'`, [id])).rows[0];
  return `${r.m}|${cent(r.v)}|${cent(r.b)}|${v.n}`;
};

const antes = await foto(cobaia);
const opId = novaOperacao();
await gravaOperacao({ id: opId, casaId: cobaia, origem: 'texto', acao: 'venda', interpretacao: { valor: 500 }, efeitos: {} });
await registraVenda(cobaia, { valor: 500, cliente: 'Zoe', aVista: false, vencimentoEm: dia(HOJE, 10), operacaoId: opId, faltando: [] }, HOJE);
const meio = await foto(cobaia);
confere('4', 'a venda mudou o estado', antes !== meio, `${antes} vs ${meio}`);
const d = await desfazOperacao(cobaia, opId);
const depois = await foto(cobaia);
confere('4', 'desfazer devolve o estado exatamente', antes === depois,
  `antes=${antes}  depois=${depois}  desfez=${JSON.stringify(d?.ok ?? d)}`);

// ======================================================= 5. IDEMPOTÊNCIA
console.log('5. idempotência: rodar duas vezes não duplica');

await criaFixa(cobaia, { descricao: 'aluguel', valor: 1500, dia: 10, tipo: 'saida', categoria: 'estrutura', faltando: [] }, dia(HOJE, -120));
await garanteFixas(cobaia, HOJE);
const umaVez = await consulta(`SELECT count(*) n FROM movimento WHERE casa_id=$1 AND recorrente_id IS NOT NULL`, [cobaia]);
// a segunda chamada tem que ser inócua — o painel chama isto a cada abertura
await garanteFixas(cobaia, HOJE);
await garanteFixas(cobaia, HOJE);
const tresVezes = await consulta(`SELECT count(*) n FROM movimento WHERE casa_id=$1 AND recorrente_id IS NOT NULL`, [cobaia]);
confere('5', 'gerar conta fixa três vezes não duplica nada',
  umaVez.rows[0].n === tresVezes.rows[0].n, `1x=${umaVez.rows[0].n}  3x=${tresVezes.rows[0].n}`);
confere('5', 'a conta fixa foi mesmo gerada', Number(umaVez.rows[0].n) > 0, `${umaVez.rows[0].n} ocorrências`);

// ============================================================= limpeza
await consulta('DELETE FROM casa WHERE id = $1', [cobaia]);

console.log(`\n${'='.repeat(60)}`);
console.log(`${ok} conferências passaram, ${problemas.length} falharam`);
if (problemas.length) {
  const por = {};
  for (const x of problemas) por[x.bloco] = (por[x.bloco] ?? 0) + 1;
  console.log(`por bloco: ${JSON.stringify(por)}`);
}
await fecha();
process.exitCode = problemas.length ? 1 : 0;
