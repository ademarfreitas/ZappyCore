/**
 * O erro que nenhum outro teste alcança: baixar na conta do cliente ERRADO.
 *
 *   node --env-file=.env.local scripts/ambiguidade.mjs [--telefone 5500000000001]
 *
 * Por que isto existe separado de tudo o mais:
 *
 * A auditoria confere agregados, e agregado não denuncia este erro. Se o dono
 * escreve "recebi 300 do José" e o sistema baixa a conta do José ERRADO, o
 * caixa continua certo, o total a receber continua certo, o DRE fecha. O
 * dinheiro entrou mesmo — só entrou na conta de outra pessoa. Nenhum número
 * fica errado; a dívida de um cliente é que some e a de outro persiste.
 *
 * É silencioso, e é o tipo de erro que destrói a confiança no sistema inteiro
 * quando o cliente certo aparece cobrando o recibo.
 *
 * A base de estresse tem armadilhas plantadas para isto:
 *   · "José Silva", "Jose Silva" e "JOSÉ SILVA"  — a MESMA pessoa, três grafias
 *   · "Ana Costa" e "Ana Costa Souza"            — pessoas DIFERENTES, parecidas
 *
 * As duas regras têm que valer ao mesmo tempo, e elas puxam para lados
 * opostos: juntar demais mistura duas pessoas; separar demais racha a dívida
 * de uma em duas. É essa tensão que o teste mede.
 */
import { consulta, fecha, semAcentoSql } from '../src/banco.js';
import { interpreta } from '../src/parser.js';
import { registraVenda, registraRecebimento, cadastraNome, candidatosDeCliente } from '../src/registro.js';
import { hoje } from '../src/data.js';

const arg = (n, p) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : p; };
const TEL = arg('telefone', '5500000000001');
const HOJE = hoje();

let ok = 0; const problemas = [];
const confere = (nome, cond, det = '') => {
  if (cond) { ok++; console.log(`  ok   ${nome}`); return true; }
  problemas.push({ nome, det });
  console.log(`  ✗    ${nome}\n         ${det}`);
  return false;
};
const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;

const casa = (await consulta('SELECT casa_id FROM pessoa WHERE telefone = $1', [TEL])).rows[0]?.casa_id;
if (!casa) { console.log(`sem casa para ${TEL}`); await fecha(); process.exit(1); }

console.log(`\nambiguidade de nome — casa ${casa}\n`);

// ------------------------------------------------- quantos clientes existem
const todos = (await consulta('SELECT id, nome FROM cliente WHERE casa_id = $1 ORDER BY nome', [casa])).rows;
console.log(`${todos.length} clientes na base\n`);

// ============================================ 1. a mesma pessoa, três grafias
console.log('1. mesma pessoa escrita de jeitos diferentes');

// Se "José Silva", "Jose Silva" e "JOSÉ SILVA" viraram três linhas, a dívida
// dele está dividida em três e nenhuma tela mostra o total certo.
const jose = (await consulta(
  `SELECT id, nome FROM cliente WHERE casa_id = $1 AND ${semAcentoSql('nome')} = ${semAcentoSql("'jose silva'")}`,
  [casa])).rows;
confere('"José Silva" em três grafias é UM cliente só',
  jose.length === 1, `virou ${jose.length} clientes: ${jose.map((x) => x.nome).join(' | ')}`);

// ============================================== 2. pessoas diferentes, juntas
console.log('2. pessoas diferentes que se parecem');

// garante o par: o gerador só cadastra os 40 primeiros nomes, e estes dois
// são armadilha plantada — se faltarem, a armadilha não testa nada
for (const n of ['Ana Costa', 'Ana Costa Souza']) await cadastraNome(casa, 'cliente', n);
const anas = (await consulta(
  `SELECT id, nome FROM cliente WHERE casa_id = $1 AND nome ILIKE 'Ana Costa%' ORDER BY nome`, [casa])).rows;
confere('"Ana Costa" e "Ana Costa Souza" continuam separadas',
  anas.length === 2, `achei ${anas.length}: ${anas.map((x) => x.nome).join(' | ')}`);
confere('e "Ana Costa" exata não vira escolha (nome exato vence prefixo)',
  (await candidatosDeCliente(casa, 'Ana Costa')).length === 1);

// ======================================= 3. o recebimento baixa a conta certa
console.log('3. "recebi X do FULANO" baixa a conta de quem?');

const saldoDe = async (id) => cent((await consulta(
  `SELECT COALESCE(SUM(valor - valor_baixado),0) v FROM movimento
    WHERE casa_id=$1 AND cliente_id=$2 AND tipo='entrada' AND situacao='pendente' AND cancelado_em IS NULL`,
  [casa, id])).rows[0].v);

if (anas.length === 2) {
  const [curta, longa] = anas;   // 'Ana Costa' vem antes de 'Ana Costa Souza'
  // dívida limpa para as duas, para a medição não depender do histórico
  await registraVenda(casa, { valor: 400, cliente: curta.nome, aVista: false, vencimentoEm: HOJE, faltando: [] }, HOJE);
  await registraVenda(casa, { valor: 700, cliente: longa.nome, aVista: false, vencimentoEm: HOJE, faltando: [] }, HOJE);

  const antesCurta = await saldoDe(curta.id);
  const antesLonga = await saldoDe(longa.id);

  // O nome COMPLETO da mais longa não pode cair na mais curta.
  const r = interpreta(`recebi 700 de ${longa.nome}`, HOJE);
  confere('o parser entende "recebi 700 de Ana Costa Souza"',
    r.intencao === 'recebimento' && r.cliente?.toLowerCase().includes('souza'),
    `intenção=${r.intencao} cliente=${r.cliente}`);
  await registraRecebimento(casa, { cliente: r.cliente ?? longa.nome, valor: 700 }, HOJE);

  const depoisCurta = await saldoDe(curta.id);
  const depoisLonga = await saldoDe(longa.id);
  confere('o dinheiro baixou na Ana Costa SOUZA',
    depoisLonga < antesLonga, `antes=${reais(antesLonga)} depois=${reais(depoisLonga)}`);
  confere('e NÃO encostou na Ana Costa',
    depoisCurta === antesCurta,
    `a conta da outra mudou de ${reais(antesCurta)} para ${reais(depoisCurta)} — baixou no cliente errado`);
}

// ================================== 4. nome que é prefixo de vários clientes
console.log('4. primeiro nome que serve para vários');

// Quantos clientes começam com o mesmo primeiro nome? Se o dono escreve só
// "recebi 200 da Maria" e existem quatro Marias, o sistema tem que ESCOLHER —
// e escolher calado é pior que perguntar.
// relê a base: o bloco 2 cadastrou nomes, e contar sobre um retrato velho
// acusaria a busca de achar "demais" quando ela achou o que existe
const agora = (await consulta('SELECT id, nome FROM cliente WHERE casa_id = $1 ORDER BY nome', [casa])).rows;
const porPrimeiro = {};
for (const c of agora) {
  const p = c.nome.split(' ')[0].toLowerCase();
  (porPrimeiro[p] ??= []).push(c.nome);
}
const repetidos = Object.entries(porPrimeiro).filter(([, l]) => l.length > 1);
console.log(`     ${repetidos.length} primeiros nomes servem para mais de um cliente`);
for (const [p, l] of repetidos.slice(0, 5)) console.log(`       "${p}" → ${l.length}: ${l.slice(0, 4).join(', ')}`);

// Prova nos três primeiros nomes mais disputados da base, não em um só: o
// comportamento tem que valer para gente ("Aline") e para empresa ("Açougue").
for (const [primeiro, lista] of repetidos.slice(0, 3)) {
  const candidatos = await candidatosDeCliente(casa, primeiro);
  confere(`"${primeiro}" é reconhecido como ambíguo (${lista.length} na base)`,
    candidatos.length === lista.length,
    `a busca achou ${candidatos.length} de ${lista.length}: ${candidatos.map((x) => x.nome).join(' | ')}`);

  // O que não pode acontecer de jeito nenhum: baixar num dos vários no escuro.
  const r = interpreta(`recebi 100 do ${primeiro}`, HOJE);
  const antes = {};
  for (const c of candidatos) antes[c.id] = await saldoDe(c.id);
  const resultado = await registraRecebimento(casa, { cliente: r.cliente ?? primeiro, valor: 100 }, HOJE);
  confere(`"recebi 100 do ${primeiro}" devolve a escolha, não um palpite`,
    resultado?.ambiguo === true, JSON.stringify(resultado)?.slice(0, 140));
  let mexeu = null;
  for (const c of candidatos) if ((await saldoDe(c.id)) !== antes[c.id]) mexeu = c.nome;
  confere(`e nenhuma das ${candidatos.length} contas foi tocada`, mexeu === null,
    `baixou em "${mexeu}" sem perguntar`);

  // e a escolha, quando feita, cai no cliente certo
  const escolhido = candidatos[candidatos.length - 1];
  const depoisDaEscolha = await registraRecebimento(casa, { cliente: escolhido.nome, valor: 100 }, HOJE);
  confere(`escolhendo "${escolhido.nome}", o sistema aceita`,
    !depoisDaEscolha?.ambiguo, JSON.stringify(depoisDaEscolha)?.slice(0, 100));
}

// A venda também: nome ambíguo não pode virar cliente novo.
if (repetidos.length) {
  const [primeiro, lista] = repetidos[0];
  const antesDeTudo = (await consulta('SELECT count(*) c FROM cliente WHERE casa_id=$1', [casa])).rows[0].c;
  const v = await registraVenda(casa, { valor: 250, cliente: primeiro, aVista: true, faltando: [] }, HOJE);
  confere(`vender para "${primeiro}" pede escolha em vez de criar cliente novo`,
    v?.ambiguo === true, JSON.stringify(v)?.slice(0, 140));
  const depoisDeTudo = (await consulta('SELECT count(*) c FROM cliente WHERE casa_id=$1', [casa])).rows[0].c;
  confere(`e a base continua com ${antesDeTudo} clientes (não criou "${primeiro}" solto)`,
    antesDeTudo === depoisDeTudo, `${antesDeTudo} → ${depoisDeTudo}`);
}

// ============================ 5. recebimento de quem não existe não inventa
console.log('5. cliente que não existe');

const fantasma = await registraRecebimento(casa, { cliente: 'Ninguém Que Exista Aqui', valor: 500 }, HOJE);
confere('recebimento de cliente inexistente não grava nada',
  fantasma?.semCliente === true, JSON.stringify(fantasma)?.slice(0, 120));
const criado = (await consulta(
  `SELECT count(*) c FROM cliente WHERE casa_id=$1 AND nome ILIKE 'Ninguém%'`, [casa])).rows[0].c;
confere('e não cria o cliente pelas costas', Number(criado) === 0, `${criado} criados`);

console.log(`\n${'='.repeat(60)}`);
console.log(`${ok} conferências passaram, ${problemas.length} falharam`);
await fecha();
process.exitCode = problemas.length ? 1 : 0;
