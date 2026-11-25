/**
 * DEMONSTRAÇÃO ABERTA: uma empresa de exemplo que qualquer visitante do site
 * abre sem cadastro (botão "Ver demonstração" → GET /demo).
 *
 * Como o Zappy não tem teste grátis, é aqui que quem tem interesse vê o
 * sistema de verdade antes de pagar. As regras:
 *
 *   · só liga com DEMO_ABERTA=1 (sem ela, /demo leva à página inicial);
 *   · a empresa tem casa.demo = true e é SOMENTE LEITURA para todo mundo:
 *     nenhum formulário grava (servidor.js → donoOuEntrar), nem assinatura,
 *     nem senha, nem conta;
 *   · todos os telefones dela (dono e clientes) começam com 5500 — DDD 00 não
 *     existe no Brasil — e whatsapp.js nunca manda mensagem para eles: resumo,
 *     agente, campanha e lembrete da demonstração não saem para ninguém;
 *   · os dados são montados pelas funções de verdade (as mesmas frases que o
 *     dono manda no WhatsApp), com 90 dias de movimento em volta de HOJE, e a
 *     montagem é refeita uma vez por dia: a nova fica pronta ao lado da velha, e
 *     só então a velha é apagada — o visitante nunca vê a demonstração vazia.
 */
import { consulta } from './banco.js';
import { salvaCasa } from './casa.js';
import { definePlano } from './assinatura.js';
import { VERSAO_TERMOS } from './juridico.js';
import { interpreta } from './parser.js';
import { registraVenda, registraGasto, registraRecebimento } from './registro.js';
import { criaProduto } from './cadastro.js';
import { entradaDeEstoque, contagemDeEstoque } from './estoque.js';
import { criaOportunidade, moveEtapa } from './crm/funil.js';
import { abreSessao } from './acesso.js';

export const demoAberta = () => process.env.DEMO_ABERTA === '1';

/** Número que não existe: 55 + DDD 00. Nenhuma mensagem sai para ele (whatsapp.js). */
export const ehTelefoneDeDemo = (t) => /^5500\d+$/.test(String(t ?? ''));

export const NEGOCIO_DEMO = 'Empório Vila Nova';
const DIAS = 90;
const dia = 86400000;
const soma = (hoje, n) => new Date(Date.parse(`${hoje}T12:00:00Z`) + n * dia).toISOString().slice(0, 10);
// o dono da demonstração de cada dia tem um número só dele (pessoa.telefone é único)
const telefoneDoDono = (hoje) => `5500${hoje.replace(/-/g, '')}`;
const telefoneDoCliente = (n) => `55009${String(n).padStart(8, '0')}`;

/** Sorteio com semente: a demonstração sai igual todo dia (só as datas andam). */
function sorteio(semente) {
  let s = semente >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

const virgula = (n) => n.toFixed(2).replace('.', ',');

// [nome, preço, custo, estoque inicial, mínimo, categoria, código de barras, plural para a frase]
const PRODUTOS = [
  ['Café especial', 24.9, 13.8, 120, 15, 'Mercearia', '7894900011517', 'cafés especiais'],
  ['Queijo minas', 32.9, 19.5, 80, 10, 'Frios', '7894900011524', 'queijos minas'],
  ['Pão de queijo', 29.9, 14.9, 100, 12, 'Congelados', '7894900011531', 'pães de queijo'],
  ['Doce de leite', 18.9, 9.2, 90, 10, 'Mercearia', '7894900011548', 'doces de leite'],
  ['Azeite', 42.9, 26.4, 60, 8, 'Mercearia', '7894900011555', 'azeites'],
  ['Vinho tinto', 59.9, 31, 48, 6, 'Bebidas', '7894900011562', 'vinhos tintos'],
  ['Mel silvestre', 27.9, 14, 50, 6, 'Mercearia', '7894900011579', 'méis silvestres'],
  ['Cesta de café', 149.9, 78, 30, 4, 'Presentes', '7894900011586', 'cestas de café'],
];

// clientes com ritmo de compra: [nome, o que leva (índice do produto, quantidade), a cada N dias, última compra (dias atrás)]
const FIEIS = [
  ['Marta Alves', [0, 2], 7, 2],
  ['Rogério Pinto', [5, 2], 14, 45],      // sumiu: o CRM mostra para reconquistar
  ['Juliana Costa', [2, 3], 10, 4],
  ['Sérgio Mota', [1, 1], 7, 38],         // sumiu também
  ['Helena Duarte', [6, 2], 15, 6],
  ['Paulo Henrique', [4, 1], 20, 12],
];

// clientes empresa, que compram a prazo: [nome, valor, a cada N dias]
const EMPRESAS = [
  ['Hotel Serra Azul', 640, 15],
  ['Contabilidade Prisma', 450, 30],
  ['Restaurante Bom Prato', 380, 10],
];

async function venda(casaId, frase, data) {
  const r = interpreta(frase, data);
  if (r.faltando.length) throw new Error(`demonstração: frase incompleta (${r.faltando.join(', ')}): ${frase}`);
  const v = await registraVenda(casaId, r, data);
  if (v?.semEstoque || v?.ambiguo) throw new Error(`demonstração: venda recusada: ${frase}`);
}
async function gasto(casaId, frase, data) {
  const r = interpreta(frase, data);
  if (r.intencao !== 'gasto' || r.faltando.length) throw new Error(`demonstração: gasto não entendido: ${frase}`);
  await registraGasto(casaId, r, data);
}

/**
 * Monta uma empresa de demonstração com os dados em volta de `hoje`.
 * Devolve o id. Não apaga a anterior (quem chama apaga depois de pronta).
 */
export async function semeiaDemo(hoje) {
  const tel = telefoneDoDono(hoje);
  // sobra de uma montagem que caiu no meio, no mesmo dia: começa do zero
  await consulta(`DELETE FROM casa WHERE demo AND id IN (SELECT casa_id FROM pessoa WHERE telefone = $1)`, [tel]);
  const casaId = await salvaCasa(tel, {
    titular: 'Clara Nogueira', negocioNome: NEGOCIO_DEMO, negocioTipo: 'produto', mei: false, usaPessoal: false,
    termosVersao: VERSAO_TERMOS, termosEm: new Date().toISOString(),
  });
  await consulta(`UPDATE casa SET demo = true, demo_dia = $2, demo_pronta_em = NULL,
      telefone = '3432100000', email = 'contato@emporio.exemplo', endereco = 'Rua das Acácias, 210 - Vila Nova',
      pix_cidade = 'Uberlândia' WHERE id = $1`, [casaId, hoje]);
  // o plano mais completo, vencendo bem depois do dia de hoje (amanhã tem outra)
  await definePlano(casaId, 'crm', { ciclo: 'mensal', ate: soma(hoje, 30), origem: 'console' });

  for (const [nome, preco, custo, estoque, minimo, categoria, cb] of PRODUTOS) {
    // o estoque inicial cobre os 90 dias de venda e termina perto do que está na tabela
    await criaProduto(casaId, { nome, preco, custo, estoque: estoque + (nome === 'Cesta de café' ? 10 : 350), estoque_minimo: minimo, codigo_barras: cb });
    await consulta('UPDATE produto SET categoria = $3 WHERE casa_id = $1 AND nome = $2', [casaId, nome, categoria]);
  }

  const acaso = sorteio(20261125);
  const formas = ['no pix', 'no pix', 'no cartão', 'no dinheiro', 'no débito'];
  const fila = [];   // [dias atrás, frase]

  // balcão: de 6 a 9 vendas por dia, mais no fim de semana
  for (let d = DIAS; d >= 0; d--) {
    const data = soma(hoje, -d);
    const fimDeSemana = [0, 6].includes(new Date(`${data}T12:00:00Z`).getUTCDay());
    const n = 6 + Math.floor(acaso() * 4) + (fimDeSemana ? 3 : 0);
    for (let i = 0; i < n; i++) {
      const [, preco, , , , , , plural] = PRODUTOS[Math.floor(acaso() * (PRODUTOS.length - 1))];
      const q = 1 + Math.floor(acaso() * 3);
      fila.push([d, `vendi ${q} ${plural} ${formas[Math.floor(acaso() * formas.length)]} a ${virgula(preco)} cada`]);
    }
  }
  // clientes fiéis, no ritmo de cada um
  for (const [nome, [p, q], cada, ultima] of FIEIS) {
    const [, preco, , , , , , plural] = PRODUTOS[p];
    for (let d = ultima; d <= DIAS; d += cada) fila.push([d, `vendi ${q} ${plural} pra ${nome} no pix a ${virgula(preco)} cada`]);
  }
  // empresas a prazo
  for (const [nome, valor, cada] of EMPRESAS) {
    for (let d = 3; d <= DIAS; d += cada) fila.push([d, `vendi ${valor} pro ${nome} pra pagar dia ${Number(soma(hoje, -d + 20).slice(8, 10))}`]);
  }
  // clientes de vez em quando (o balcão conhece pelo nome)
  const OCASIONAIS = ['Ana Beatriz', 'Carlos Eduardo', 'Débora Lima', 'Eduardo Souza', 'Fabiana Reis', 'Gustavo Martins', 'Isabela Rocha',
    'Leonardo Prado', 'Mariana Castro', 'Natália Freitas', 'Otávio Ramos', 'Priscila Moura', 'Ricardo Alves', 'Tatiane Borges'];
  for (let d = DIAS; d >= 0; d -= 2) {
    const nome = OCASIONAIS[Math.floor(acaso() * OCASIONAIS.length)];
    const [, preco, , , , , , plural] = PRODUTOS[Math.floor(acaso() * (PRODUTOS.length - 1))];
    fila.push([d, `vendi ${1 + Math.floor(acaso() * 3)} ${plural} pra ${nome} ${formas[Math.floor(acaso() * formas.length)]} a ${virgula(preco)} cada`]);
  }
  // fim de ano chegando: cestas para presente
  for (const d of [9, 6, 4, 2, 1]) fila.push([d, `vendi 2 cestas de café no cartão a ${virgula(149.9)} cada`]);

  fila.sort((a, b) => b[0] - a[0]);
  for (const [d, frase] of fila) await venda(casaId, frase, soma(hoje, -d));

  // chegou café do fornecedor; e o inventário achou o mel abaixo do mínimo (alerta de reposição)
  await entradaDeEstoque(casaId, { produto: 'Café especial', quantidade: 60, custoUnitario: 13.8, motivo: 'compra do fornecedor' });
  await contagemDeEstoque(casaId, { produto: 'Mel silvestre', quantidade: 3, motivo: 'contagem do inventário' });

  // as despesas do mês, nos três meses
  for (const m of [0, 1, 2]) {
    const base = 30 * m;
    const lista = [
      [base + 25, 'paguei 2500 de aluguel'], [base + 20, 'paguei 2200 de salário'], [base + 18, 'paguei 410 de luz'],
      [base + 15, 'paguei 129 de internet'], [base + 12, 'paguei 2600 de mercadoria para Laticínios Serra'],
      [base + 8, 'paguei 350 de marketing'], [base + 5, 'paguei 1400 de mercadoria para Café Montanha'],
    ];
    for (const [d, frase] of lista) if (d <= DIAS) await gasto(casaId, frase, soma(hoje, -d));
  }
  // contas a pagar que vêm aí
  await gasto(casaId, `a pagar 2500 de aluguel dia ${Number(soma(hoje, 5).slice(8, 10))}`, hoje);
  await gasto(casaId, `a pagar 3800 de mercadoria para Laticínios Serra dia ${Number(soma(hoje, 9).slice(8, 10))}`, hoje);

  // quem pagou e quem atrasou
  await registraRecebimento(casaId, { cliente: 'Contabilidade Prisma', valor: 900 }, hoje);
  await registraRecebimento(casaId, { cliente: 'Hotel Serra Azul', valor: 1920 }, hoje);
  await consulta(`UPDATE movimento SET data_caixa = $3 WHERE casa_id = $1 AND tipo = 'entrada' AND situacao = 'pendente'
      AND cliente_id = (SELECT id FROM cliente WHERE casa_id = $1 AND nome = $2) AND data_caixa < $4`,
    [casaId, 'Restaurante Bom Prato', soma(hoje, -12), hoje]);

  // relacionamento: telefones que não existem, aniversário, quem aceitou ofertas, etiquetas
  let n = 1;
  for (const nome of [...FIEIS.map((f) => f[0]), ...EMPRESAS.map((e) => e[0]), ...OCASIONAIS]) {
    await consulta('UPDATE cliente SET telefone = $3 WHERE casa_id = $1 AND nome = $2', [casaId, nome, telefoneDoCliente(n++)]);
  }
  await consulta(`UPDATE cliente SET aniversario = $2, origem = 'instagram' WHERE casa_id = $1 AND nome = 'Marta Alves'`, [casaId,`1985-${soma(hoje, 2).slice(5)}`]);
  await consulta(`UPDATE cliente SET ofertas_aceite_em = now(), ofertas_origem = 'balcão' WHERE casa_id = $1 AND nome = ANY($2)`,
    [casaId, ['Marta Alves', 'Rogério Pinto', 'Juliana Costa', 'Sérgio Mota', 'Helena Duarte']]);
  for (const [nome, etiqueta] of [['Marta Alves', 'café'], ['Rogério Pinto', 'vinhos'], ['Helena Duarte', 'presentes'], ['Hotel Serra Azul', 'atacado']]) {
    await consulta(`INSERT INTO cliente_etiqueta (casa_id, cliente_id, etiqueta) SELECT $1, id, $3 FROM cliente WHERE casa_id = $1 AND nome = $2`, [casaId, nome, etiqueta]);
  }

  // o funil de vendas: cestas de Natal para empresas
  const titular = (await consulta(`SELECT id FROM pessoa WHERE casa_id = $1 AND papel = 'titular'`, [casaId])).rows[0].id;
  const hotel = (await consulta(`SELECT id FROM cliente WHERE casa_id = $1 AND nome = 'Hotel Serra Azul'`, [casaId])).rows[0].id;
  await criaOportunidade(casaId, { titulo: '40 cestas de Natal para os funcionários', contatoNome: 'Fernanda Lopes (RH Transportes Rota)', contatoTel: telefoneDoCliente(90),
    valor: 5996, etapa: 'qualificado', origem: 'indicacao', proximaAcao: 'mandar o orçamento com 2 opções de cesta', proximaData: hoje, responsavelId: titular }, { pessoaId: titular });
  await criaOportunidade(casaId, { titulo: 'Café da manhã do hotel em dezembro', clienteId: hotel, valor: 2400, etapa: 'negociacao',
    origem: 'balcao', proximaAcao: 'fechar o desconto por quantidade', proximaData: soma(hoje, 2), responsavelId: titular }, { pessoaId: titular });
  const perdida = await criaOportunidade(casaId, { titulo: 'Vinhos para casamento', contatoNome: 'Bruno Teixeira', contatoTel: null, valor: 1800, etapa: 'contato',
    origem: 'google', proximaAcao: null, proximaData: null, responsavelId: titular }, { pessoaId: titular });
  await moveEtapa(casaId, perdida.id, 'perdido', { motivo: 'preco', motivoTexto: 'achou caro', pessoaId: titular });
  const ganha = await criaOportunidade(casaId, { titulo: 'Cestas de aniversário dos clientes', clienteId: (await consulta(`SELECT id FROM cliente WHERE casa_id = $1 AND nome = 'Contabilidade Prisma'`, [casaId])).rows[0].id,
    valor: 1350, etapa: 'negociacao', origem: 'whatsapp', proximaAcao: null, proximaData: null, responsavelId: titular }, { pessoaId: titular });
  await moveEtapa(casaId, ganha.id, 'ganho', { pessoaId: titular });

  await consulta('UPDATE casa SET demo_pronta_em = now() WHERE id = $1', [casaId]);
  return casaId;
}

let montando = null;

/**
 * Garante a demonstração de hoje. Se a de hoje não existe, monta (uma vez por
 * processo; entre instâncias, quem achar uma montagem recente em andamento
 * espera). Devolve a demonstração pronta mais nova — a de ontem, enquanto a de
 * hoje é montada —, ou null se ainda não há nenhuma.
 */
export async function demoPronta(hoje) {
  const r = await consulta(`SELECT c.id, c.demo_dia::text AS dia, c.demo_pronta_em, c.criada_em > now() - interval '15 minutes' AS recente
      FROM casa c WHERE c.demo ORDER BY c.demo_dia DESC, c.demo_pronta_em DESC NULLS LAST`);
  const pronta = r.rows.find((x) => x.demo_pronta_em);
  const deHoje = r.rows.find((x) => x.dia === hoje);
  const emAndamento = deHoje && !deHoje.demo_pronta_em && deHoje.recente;
  if ((!deHoje || (!deHoje.demo_pronta_em && !emAndamento)) && !montando) {
    montando = semeiaDemo(hoje)
      .then(async (id) => {
        // pronta a nova, sai a velha (em cascata: lançamentos, clientes, sessões)
        await consulta('DELETE FROM casa WHERE demo AND id <> $1', [id]);
        await consulta(`DELETE FROM conversa WHERE telefone LIKE '5500%'`).catch(() => {});
      })
      .catch((e) => console.error('demonstração: montagem falhou:', e?.message ?? e))
      .finally(() => { montando = null; });
  }
  return pronta ? pronta.id : null;
}

/** Abre uma sessão de visitante na demonstração. */
export async function entraNaDemo(casaId, aparelho) {
  const p = (await consulta(`SELECT p.id FROM pessoa p JOIN casa c ON c.id = p.casa_id
      WHERE p.casa_id = $1 AND c.demo AND p.papel = 'titular'`, [casaId])).rows[0];
  if (!p) return null;
  // origem 'senha': a sessão de link recém-aberta deixaria trocar a senha sem a atual
  return abreSessao(casaId, p.id, aparelho, 'senha');
}

/** Espera a montagem em andamento (testes e o script do sandbox). */
export const esperaMontagem = () => montando ?? Promise.resolve();
