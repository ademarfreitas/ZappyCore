/**
 * Nome ambíguo: perguntar em vez de chutar.
 *
 * O erro que isto evita é o mais caro do sistema porque é o único que NENHUM
 * relatório denuncia: se "recebi 300 do José" baixa a conta do José errado, o
 * caixa fica certo, o total a receber fica certo, o DRE fecha. O dinheiro
 * entrou mesmo — só entrou na conta de outra pessoa. Só aparece quando o
 * cliente certo liga cobrando o recibo.
 *
 * Duas regras que puxam para lados OPOSTOS, e as duas têm que valer:
 *   · juntar demais mistura duas pessoas numa só;
 *   · separar demais racha a dívida de uma pessoa em duas.
 */
import { consulta, fecha } from '../src/banco.js';
import { candidatosDeCliente, registraVenda, registraRecebimento, cadastraNome } from '../src/registro.js';
import { completa, perguntaDoQueFalta } from '../src/parser.js';
import { hoje } from '../src/data.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const HOJE = hoje();
let casa;

try {
  casa = (await consulta(
    `INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano)
     VALUES ('Ambig','Ambig','ambos',true,false,'pdv') RETURNING id`)).rows[0].id;
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);
  for (const nome of ['José Silva', 'José Santos', 'Josefa Lima', 'Ana Costa', 'Ana Costa Souza', 'Maria']) {
    await cadastraNome(casa, 'cliente', nome);
  }

  console.log('\nquem pode ser esse nome');
  const jose = await candidatosDeCliente(casa, 'José');
  confere('"José" traz os dois Josés', jose.length === 2, jose.map((x) => x.nome).join(' | '));
  confere('e NÃO traz a Josefa', !jose.some((x) => /Josefa/.test(x.nome)), jose.map((x) => x.nome).join(' | '));

  // Nome exato ganha de prefixo: quem tem uma cliente chamada exatamente
  // "Maria" precisa conseguir lançar para ela sem escolher em lista.
  await cadastraNome(casa, 'cliente', 'Maria Souza');
  const maria = await candidatosDeCliente(casa, 'Maria');
  confere('"Maria" exata vence o prefixo "Maria Souza"',
    maria.length === 1 && maria[0].nome === 'Maria', maria.map((x) => x.nome).join(' | '));

  const semAcentoBusca = await candidatosDeCliente(casa, 'jose');
  confere('acento e caixa não atrapalham', semAcentoBusca.length === 2, semAcentoBusca.map((x) => x.nome).join(' | '));
  confere('nome que não existe traz vazio', (await candidatosDeCliente(casa, 'Ninguém')).length === 0);
  confere('nome completo traz um só', (await candidatosDeCliente(casa, 'José Silva')).length === 1);

  console.log('\nvenda: nome ambíguo não cria cliente novo');
  const v = await registraVenda(casa, { valor: 500, cliente: 'José', aVista: true, faltando: [] }, HOJE);
  confere('a venda para "José" devolve ambíguo', v.ambiguo === true, JSON.stringify(v).slice(0, 120));
  confere('e traz os dois para escolher', v.candidatos?.length === 2);
  const quantosJose = Number((await consulta(
    `SELECT count(*) c FROM cliente WHERE casa_id=$1 AND nome = 'José'`, [casa])).rows[0].c);
  confere('NÃO criou um terceiro cliente chamado "José"', quantosJose === 0, `${quantosJose} criados`);
  const semVenda = Number((await consulta(`SELECT count(*) c FROM venda WHERE casa_id=$1`, [casa])).rows[0].c);
  confere('e não gravou a venda pela metade', semVenda === 0, `${semVenda} vendas`);

  console.log('\nvenda: nome novo de verdade continua sendo criado na hora');
  // a virtude do produto é lançar sem cadastrar antes — isso não pode quebrar
  const nova = await registraVenda(casa, { valor: 300, cliente: 'Pedro Alves', aVista: true, faltando: [] }, HOJE);
  confere('cliente novo entra sem perguntar nada', !nova.ambiguo && nova.numero > 0, JSON.stringify(nova).slice(0, 100));

  console.log('\nescolhido o cliente, a venda grava nele');
  const escolhido = completa({ ...v, intencao: 'venda', valor: 500, aVista: true, faltando: ['qual_cliente'], candidatos: v.candidatos }, '2');
  confere('a resposta "2" resolve', escolhido.faltando.length === 0 && escolhido.clienteId === v.candidatos[1].id);
  const gravada = await registraVenda(casa, { ...escolhido, faltando: [] }, HOJE);
  confere('a venda grava no cliente escolhido', !gravada.ambiguo && gravada.cliente === v.candidatos[1].nome,
    `${gravada.cliente} vs ${v.candidatos[1].nome}`);
  const aindaZero = Number((await consulta(`SELECT count(*) c FROM cliente WHERE casa_id=$1 AND nome='José'`, [casa])).rows[0].c);
  confere('e continua sem criar "José" solto', aindaZero === 0);

  console.log('\nrecebimento: não baixa no escuro');
  await registraVenda(casa, { valor: 400, cliente: 'José Silva', aVista: false, vencimentoEm: HOJE, faltando: [] }, HOJE);
  await registraVenda(casa, { valor: 900, cliente: 'José Santos', aVista: false, vencimentoEm: HOJE, faltando: [] }, HOJE);
  const saldo = async (nome) => Number((await consulta(
    `SELECT COALESCE(SUM(m.valor - m.valor_baixado),0) v FROM movimento m JOIN cliente c ON c.id=m.cliente_id
      WHERE m.casa_id=$1 AND c.nome=$2 AND m.tipo='entrada' AND m.situacao='pendente'`, [casa, nome])).rows[0].v);
  const antesS = await saldo('José Silva');
  const antesT = await saldo('José Santos');

  const rec = await registraRecebimento(casa, { cliente: 'José', valor: 400 }, HOJE);
  confere('"recebi 400 do José" devolve ambíguo', rec.ambiguo === true, JSON.stringify(rec).slice(0, 120));
  confere('nenhuma das duas contas foi tocada',
    (await saldo('José Silva')) === antesS && (await saldo('José Santos')) === antesT,
    `Silva ${antesS}→${await saldo('José Silva')} · Santos ${antesT}→${await saldo('José Santos')}`);

  // escolhido o certo, baixa só nele
  const esc2 = completa({ intencao: 'recebimento', valor: 400, cliente: 'José', faltando: ['qual_cliente'], candidatos: rec.candidatos }, 'José Santos');
  await registraRecebimento(casa, { cliente: esc2.cliente, valor: 400 }, HOJE);
  confere('baixou no José Santos', (await saldo('José Santos')) < antesT);
  confere('e não encostou no José Silva', (await saldo('José Silva')) === antesS,
    `${antesS} → ${await saldo('José Silva')}`);

  console.log('\na pergunta que vai para o WhatsApp');
  const texto = perguntaDoQueFalta({ faltando: ['qual_cliente'], candidatos: rec.candidatos });
  confere('lista todos os candidatos numerados',
    /1\. José/.test(texto) && /2\. José/.test(texto), texto);
  confere('explica como responder', /número|nome completo/i.test(texto));
  confere('sem undefined', !/undefined|NaN/.test(texto));
} finally {
  if (casa) await consulta('DELETE FROM casa WHERE id = $1', [casa]).catch(() => {});
  await fecha();
}

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
