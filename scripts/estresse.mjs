/**
 * Gera um negócio de verdade, com volume, numa casa DESCARTÁVEL.
 *
 *   node --env-file=.env.local scripts/estresse.mjs [--meses 14] [--limpar]
 *
 * Por que existe: o sistema nunca foi visto acima de ~30 movimentos. Erro de
 * número, consulta sem limite e tela sem paginação só aparecem com massa. Bug
 * achado aqui é de graça; achado depois do mercado custa cliente.
 *
 * Duas regras:
 *   1. Usa as funções de registro DE VERDADE (`registro.js`, `fixas.js`). Se
 *      inserisse na mão, testaria o banco e não o sistema.
 *   2. É determinístico (gerador com semente). Bug que aparece tem que voltar
 *      a aparecer na próxima execução, senão não dá para consertar.
 *
 * A casa fica marcada com o telefone 5500000000001 e some com --limpar.
 */
import { consulta, fecha } from '../src/banco.js';
import { VERSAO_TERMOS } from '../src/juridico.js';
import { registraVenda, registraGasto, registraRecebimento, cadastraNome, pagaContaAberta } from '../src/registro.js';
import { criaFixa, garanteFixas } from '../src/fixas.js';
import { cadastraProduto, entradaDeEstoque } from '../src/estoque.js';
import { informaCaixa } from '../src/consultas.js';
import { hoje } from '../src/data.js';

const TEL = '5500000000001';
const HOJE = hoje();
const opcao = (n, padrao) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 ? Number(process.argv[i + 1]) : padrao;
};
const MESES = opcao('meses', 14);

// ---------------------------------------------------------- sorteio com semente
// xorshift32: curto, determinístico e bom o bastante para gerar caso de teste.
let semente = 20260923;
const rnd = () => {
  semente ^= semente << 13; semente ^= semente >>> 17; semente ^= semente << 5;
  return ((semente >>> 0) % 1e6) / 1e6;
};
const entre = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const um = (lista) => lista[Math.floor(rnd() * lista.length)];
const chance = (p) => rnd() < p;
const dia = (k) => new Date(Date.parse(`${HOJE}T12:00:00Z`) + k * 86400000).toISOString().slice(0, 10);

// ------------------------------------------------------------------- nomes
const PRIMEIROS = ['Ana', 'João', 'Maria', 'José', 'Carlos', 'Lucia', 'Pedro', 'Sandra', 'Paulo', 'Fernanda',
  'Márcio', 'Juliana', 'Roberto', 'Camila', 'Antônio', 'Patrícia', 'Rafael', 'Beatriz', 'Thiago', 'Larissa',
  'Bruno', 'Vanessa', 'Eduardo', 'Renata', 'Felipe', 'Cristina', 'Gustavo', 'Aline', 'Rodrigo', 'Débora'];
const SOBRENOMES = ['Silva', 'Santos', 'Oliveira', 'Souza', 'Lima', 'Pereira', 'Costa', 'Ferreira', 'Almeida',
  'Gomes', 'Ribeiro', 'Martins', 'Carvalho', 'Rocha', 'Dias', 'Nunes', 'Moreira', 'Araújo'];
const EMPRESAS = ['Mercado', 'Padaria', 'Salão', 'Restaurante', 'Papelaria', 'Loja', 'Oficina', 'Farmácia',
  'Lanchonete', 'Açougue', 'Bar', 'Pizzaria', 'Sorveteria', 'Barbearia'];
const LUGARES = ['do Bairro', 'Central', 'São Jorge', 'da Praça', 'do Vale', 'Bom Prato', 'da Esquina',
  'Nova Era', 'do Centro', 'Primavera', 'Aurora', 'Vista Alegre'];

const PRODUTOS = [
  ['camiseta preta', 49.9, 22], ['camiseta branca', 49.9, 22], ['calça jeans', 129.9, 58],
  ['boné', 39.9, 15], ['meia', 12.9, 4.5], ['tênis', 249.9, 130], ['jaqueta', 189.9, 92],
  ['short', 69.9, 28], ['vestido', 149.9, 65], ['blusa de frio', 119.9, 52],
  ['cinto', 45, 18], ['carteira', 79.9, 32], ['mochila', 159.9, 70], ['óculos', 89.9, 30],
  ['relógio', 199.9, 85], ['chinelo', 34.9, 12], ['bermuda', 79.9, 33], ['camisa social', 139.9, 61],
  ['saia', 99.9, 42], ['casaco', 219.9, 98],
];
const FORNECEDORES = ['Distribuidora Silva', 'Atacado Central', 'Malhas do Sul', 'Confecções Lima',
  'Importadora Andrade', 'Têxtil Bandeirantes', 'Acessórios Prime', 'Calçados Norte'];
// categorias do escopo 'negocio' — as do escopo 'pessoal' (transporte, outros)
// batem na FK movimento_categoria_escopo_fkey
const GASTOS = [
  ['mercadoria', 800, 4000], ['estrutura', 200, 900], ['transporte_neg', 60, 400],
  ['marketing', 100, 600], ['impostos', 70, 350], ['outros_neg', 40, 250],
  ['servico_terceiro', 150, 1200],
];

const conta = { clientes: 0, fornecedores: 0, vendas: 0, gastos: 0, recebimentos: 0, pagamentos: 0, fixas: 0 };
const erros = [];
const tenta = async (rotulo, f) => {
  try { return await f(); } catch (e) { erros.push(`${rotulo}: ${e.message}`); return null; }
};

// ------------------------------------------------------------------- a casa
let casaId = (await consulta('SELECT casa_id FROM pessoa WHERE telefone = $1', [TEL])).rows[0]?.casa_id;

if (process.argv.includes('--limpar')) {
  if (casaId) {
    await consulta('DELETE FROM casa WHERE id = $1', [casaId]);
    console.log('casa de estresse apagada');
  } else console.log('não havia casa de estresse');
  await fecha();
  process.exit(0);
}

if (casaId) {
  console.log('já existe uma casa de estresse. Apague antes: --limpar');
  await fecha();
  process.exit(1);
}

casaId = (await consulta(
  `INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, termos_versao, termos_em)
   VALUES ('Estresse','Loja Estresse','ambos',true,false,'pdv',$1,now()) RETURNING id`, [VERSAO_TERMOS])).rows[0].id;
await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casaId]);
await consulta(
  `INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, termos_em)
   VALUES ($1,'Dona Estresse',$2,'titular',$3,now())`, [casaId, TEL, VERSAO_TERMOS]);
console.log(`casa criada: ${casaId}\ngerando ${MESES} meses...\n`);

// ------------------------------------------------------------- cadastros base
// Armadilhas de propósito: homônimo, acento e caixa diferente. Se o sistema
// tratar "José Silva" e "jose silva" como dois clientes, a dívida racha em duas.
const clientes = [];
for (let i = 0; i < 110; i++) {
  clientes.push(chance(0.45)
    ? `${um(EMPRESAS)} ${um(LUGARES)}`
    : `${um(PRIMEIROS)} ${um(SOBRENOMES)}`);
}
clientes.push('José Silva', 'Jose Silva', 'JOSÉ SILVA');      // o mesmo, escrito de três jeitos
clientes.push('Ana Costa', 'Ana Costa Souza');                 // parecidos, mas diferentes
const unicos = [...new Set(clientes)];

for (const nome of FORNECEDORES) {
  await tenta('fornecedor', () => cadastraNome(casaId, 'fornecedor', nome));
  conta.fornecedores++;
}
for (const nome of unicos.slice(0, 40)) {
  // parte com telefone, parte sem — a carteira de cobrança tem que lidar com os dois
  await tenta('cliente', () => cadastraNome(casaId, 'cliente', nome, chance(0.6) ? `11${entre(90000, 99999)}${entre(1000, 9999)}` : null));
  conta.clientes++;
}

// produtos, com custo (para a margem ter o que calcular). Pela função de
// verdade: `produto.chave` é derivada do nome e inserir na mão a deixa nula.
for (const [nome, preco, custo] of PRODUTOS) {
  await tenta('produto', () => cadastraProduto(casaId, { nome, preco, custo, minimo: entre(3, 15) }));
  await tenta('entrada-estoque', () => entradaDeEstoque(casaId, { produto: nome, quantidade: entre(20, 120), custoUnitario: custo }));
}

// contas fixas: aluguel, internet, contador — o que todo negócio tem
const inicio = dia(-MESES * 30);
for (const [desc, valor, diaVenc] of [['aluguel', 2200, 10], ['internet', 180, 15], ['contador', 320, 5], ['energia', 450, 20]]) {
  await tenta('fixa', () => criaFixa(casaId, { descricao: desc, valor, dia: diaVenc, tipo: 'saida', categoria: 'estrutura', faltando: [] }, inicio));
  conta.fixas++;
}
await informaCaixa(casaId, 12000);

// ---------------------------------------------------------------- o movimento
const aReceberEmAberto = [];
for (let d = MESES * 30; d >= 0; d--) {
  const data = dia(-d);
  const diaSemana = new Date(Date.parse(`${data}T12:00:00Z`)).getUTCDay();
  if (diaSemana === 0) continue;                       // domingo fechado
  // Volume diário moderado de propósito: para achar erro de lógica, VARIEDADE
  // vale mais que quantidade, e cada venda é uma transação inteira no Neon.
  const movimento = diaSemana === 6 ? entre(2, 4) : entre(1, 3);   // sábado vende mais

  for (let v = 0; v < movimento; v++) {
    const cliente = chance(0.72) ? um(unicos) : null;   // parte é balcão, sem nome
    const [produto, preco] = um(PRODUTOS);
    const quantidade = entre(1, 4);
    const valor = Math.round(preco * quantidade * 100) / 100;
    const aVista = !cliente || chance(0.55);
    const parcelas = !aVista && chance(0.3) ? entre(2, 6) : 1;
    const venda = await tenta('venda', () => registraVenda(casaId, {
      valor, cliente, produto, quantidade, aVista,
      parcelas: parcelas > 1 ? parcelas : undefined,
      vencimentoEm: aVista ? undefined : dia(-d + entre(7, 45)),
      faltando: [],
    }, data));
    conta.vendas++;
    if (venda && cliente && !aVista) aReceberEmAberto.push({ cliente, data });
  }

  // gastos: alguns pagos na hora, outros a prazo com fornecedor
  if (chance(0.55)) {
    const [categoria, min, max] = um(GASTOS);
    const valor = entre(min, max);
    // sem vencimento = pago na hora; com vencimento = conta a pagar. É a mesma
    // regra que o parser aplica, e é assim que registraGasto decide.
    const aPrazo = chance(0.4);
    await tenta('gasto', () => registraGasto(casaId, {
      valor, categoria,
      fornecedor: categoria === 'mercadoria' ? um(FORNECEDORES) : undefined,
      vencimentoEm: aPrazo ? dia(-d + entre(15, 40)) : undefined,
      aPagar: aPrazo || undefined,
      faltando: [],
    }, data));
    conta.gastos++;
  }

  // recebimentos: o cliente volta e paga — às vezes tudo, às vezes um pedaço
  if (aReceberEmAberto.length > 3 && chance(0.7)) {
    const alvo = aReceberEmAberto.splice(entre(0, aReceberEmAberto.length - 1), 1)[0];
    const r = await tenta('recebimento', () => registraRecebimento(casaId, {
      cliente: alvo.cliente,
      valor: chance(0.75) ? entre(50, 600) : entre(20, 80),   // pagamento parcial de propósito
    }, data));
    if (r) conta.recebimentos++;
  }

  // pagar conta de fornecedor em aberto
  if (chance(0.25)) {
    await tenta('pagamento', () => pagaContaAberta(casaId, {
      fornecedor: um(FORNECEDORES), valor: entre(200, 2500), faltando: [],
    }, data));
    conta.pagamentos++;
  }

  if (d % 60 === 0) process.stdout.write(`  ${data}  ${conta.vendas} vendas\n`);
}

await garanteFixas(casaId, HOJE).catch(() => {});

// ------------------------------------------------------------------- o que saiu
const n = async (t) => Number((await consulta(`SELECT count(*) c FROM ${t} WHERE casa_id = $1`, [casaId])).rows[0].c);
console.log('\n--- gerado ---');
for (const t of ['cliente', 'fornecedor', 'produto', 'venda', 'venda_item', 'movimento']) {
  console.log(`  ${t.padEnd(12)} ${await n(t)}`);
}
console.log(`\nchamadas: ${JSON.stringify(conta)}`);
if (erros.length) {
  console.log(`\n⚠️  ${erros.length} chamadas falharam. As 10 primeiras:`);
  for (const e of erros.slice(0, 10)) console.log(`   ${e}`);
  const tipos = {};
  for (const e of erros) { const k = e.split(':')[0]; tipos[k] = (tipos[k] ?? 0) + 1; }
  console.log(`   por tipo: ${JSON.stringify(tipos)}`);
} else {
  console.log('\nnenhuma chamada falhou');
}
console.log(`\ncasa: ${casaId}`);
await fecha();
