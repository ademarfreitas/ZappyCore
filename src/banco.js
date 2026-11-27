import pg from 'pg';
import { createHash } from 'node:crypto';
import { FUSO } from './data.js';

/**
 * Allowlist de nomes de tabelas que podem ser interpolados em SQL.
 * Tabelas fora desta lista nunca aparecem em queries dinâmicas — se alguma
 * configuração interna for corrompida ou manipulada, o erro é imediato.
 */
const TABELAS_PERMITIDAS = new Set([
  'cliente', 'fornecedor', 'produto',
  'movimento', 'venda', 'estoque_movimento',
  'caixa_operacao', 'operacao',
]);

/** Valida um nome de tabela contra a allowlist antes de interpolar em SQL. */
export function tabelaSegura(nome) {
  if (!TABELAS_PERMITIDAS.has(nome)) throw new Error(`tabela não permitida: ${nome}`);
  return nome;
}

/**
 * Conexão com o Postgres (Neon).
 *
 * Duas URLs de propósito:
 *   DATABASE_URL         — com pooler. O Cloud Run sobe e desce instâncias o
 *                          tempo todo; o pooler aguenta muita conexão curta.
 *   DATABASE_URL_DIRETA  — sem pooler. Só a migração usa: o pooler trabalha em
 *                          modo transação e engasga com DDL.
 */

// Valor em dinheiro volta como string por padrão (numeric). Aqui os valores
// cabem com folga em double, e receber número evita conversão espalhada.
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
// date volta como 'AAAA-MM-DD' em texto, sem passar por fuso — o servidor roda
// em UTC e o usuário está no Brasil; deixar o driver montar Date erraria o dia.
pg.types.setTypeParser(1082, (v) => v);

/**
 * O ESQUEMA do banco. Produção usa o padrão (public). O ambiente de teste
 * (npm run sandbox, npm run teste:sandbox) usa outro esquema no MESMO banco:
 * `?esquema=sandbox` no fim da DATABASE_URL. O search_path fica SÓ com ele —
 * tabela que faltasse no esquema daria erro, nunca cairia no dado de verdade.
 * O parâmetro é tirado da URL antes de ir ao driver (o Postgres não o conhece).
 */
export function conexao(bruta = process.env.DATABASE_URL) {
  if (!bruta) return { url: null, esquema: null };
  // produção (sem o parâmetro): a URL passa intacta, byte a byte
  if (!/[?&]esquema=/.test(bruta)) return { url: bruta, esquema: null };
  const u = new URL(bruta);
  const esquema = u.searchParams.get('esquema');
  u.searchParams.delete('esquema');
  if (esquema !== null && !/^[a-z][a-z0-9_]{1,30}$/.test(esquema)) throw new Error('esquema inválido na DATABASE_URL');
  if (esquema === 'public') throw new Error('esquema=public: use a URL sem o parâmetro');
  return { url: u.toString(), esquema };
}
const opcoesDoEsquema = (esquema) => (esquema ? ` -c search_path=${esquema}` : '');

let piscina = null;

export function pool() {
  if (piscina) return piscina;
  const { url, esquema } = conexao();
  if (!url) throw new Error('DATABASE_URL ausente');
  piscina = new pg.Pool({
    connectionString: url,
    max: 5, // o Cloud Run pode ter várias instâncias; cada uma segura poucas
    idleTimeoutMillis: 10_000,
    // Esperar a vez é melhor que perder o lançamento: várias mensagens da mesma
    // conta fazem fila na trava da casa, cada uma segurando uma conexão.
    connectionTimeoutMillis: 30_000,
    // O fuso da SESSÃO do banco, não do servidor. É o que decide o current_date
    // usado pela view `conta` para dizer o que está vencido. Em UTC, uma conta
    // que vence hoje apareceria como vencida a partir das 21h de Brasília.
    options: `-c timezone=${FUSO}${opcoesDoEsquema(esquema)}`,
  });
  piscina.on('error', (erro) => console.error('erro no pool do banco:', erro.message));
  return piscina;
}

/**
 * Erro de CONEXÃO, não de dado. O pooler do Neon derruba conexão ociosa, e a
 * piscina às vezes entrega uma que o servidor já fechou — a operação morre sem
 * nada de errado ter sido pedido. Apareceu ~1 vez a cada 300 operações na
 * varredura de carga.
 */
const CAIU_A_CONEXAO = /Connection terminated|connection terminated|ECONNRESET|EPIPE|ETIMEDOUT|server closed the connection|Client has encountered a connection error/i;
const ehQuedaDeConexao = (e) =>
  CAIU_A_CONEXAO.test(e?.message ?? '') || ['57P01', '57P02', '57P03', '08006', '08003', '08001'].includes(e?.code);

/** Só leitura pode ser repetida às cegas: rodar duas vezes não muda nada. */
const ehLeitura = (t) => /^\s*(select|with)\b/i.test(String(t ?? ''));

export async function consulta(texto, valores = []) {
  try {
    return await pool().query(texto, valores);
  } catch (erro) {
    // Escrita solta NÃO é repetida: sem transação, não dá para saber se o
    // comando chegou ao banco antes de a conexão cair, e repetir um INSERT
    // nessa dúvida cria lançamento duplicado.
    if (!ehLeitura(texto) || !ehQuedaDeConexao(erro)) throw erro;
    console.warn('conexão caiu numa leitura; repetindo uma vez');
    return pool().query(texto, valores);
  }
}

/**
 * Conexão EMPRESTADA não tem quem escute erro: a piscina só escuta as ociosas.
 * Se o banco derruba a conexão enquanto ela está com alguém (queda de rede,
 * transação parada além do prazo), o 'error' sem ouvinte derrubava o PROCESSO
 * inteiro — no Cloud Run, a instância e todas as conversas nela. Com o ouvinte,
 * só a operação daquela conexão falha, e a conexão é descartada.
 */
function vigia(cliente, rotulo) {
  let caiu = null;
  const ouvinte = (erro) => { caiu = erro; console.error(`conexão ${rotulo} caiu:`, erro.code ?? erro.message); };
  cliente.on('error', ouvinte);
  return {
    get caiu() { return caiu; },
    solta() { cliente.removeListener('error', ouvinte); cliente.release(caiu ?? undefined); },
  };
}


/**
 * Roda várias instruções numa transação, com rollback se qualquer uma falhar.
 *
 * Repete UMA vez quando a conexão cai — mas só se a queda foi ANTES de o
 * COMMIT ser pedido. Essa condição é o que torna a repetição segura: sem
 * COMMIT pedido, nada foi confirmado, e refazer não duplica nada. Se a conexão
 * cair DEPOIS do COMMIT, não dá para saber se ele chegou ao banco; repetir ali
 * poderia gravar a mesma venda duas vezes, que é pior que falhar. Nesse caso o
 * erro sobe e quem chamou decide.
 */
export async function transacao(fn, tentativa = 0) {
  const cliente = await pool().connect();
  const v = vigia(cliente, 'da transação');
  let pediuCommit = false;
  let refazer = false;
  try {
    await cliente.query('BEGIN');
    const resultado = await fn(cliente);
    pediuCommit = true;
    await cliente.query('COMMIT');
    return resultado;
  } catch (erro) {
    await cliente.query('ROLLBACK').catch(() => {});
    refazer = !pediuCommit && tentativa === 0 && ehQuedaDeConexao(erro);
    if (!refazer) throw erro;
    console.warn('conexão caiu antes do commit; refazendo a transação uma vez');
  } finally {
    v.solta();   // uma vez só, sempre — inclusive no caminho da repetição
  }
  return transacao(fn, 1);
}

/**
 * Trava por chave que vale entre instâncias do Cloud Run.
 *
 * A fila por telefone do servidor só ordena dentro de UMA instância. Esta trava
 * ordena entre todas: abre uma transação, pega pg_advisory_xact_lock e segura
 * até `fn` terminar. Trava de SESSÃO não serviria — o pooler do Neon trabalha em
 * modo transação e troca a conexão entre comandos; dentro de BEGIN…COMMIT a
 * conexão fica presa, então a trava vale.
 *
 * Conjunto de conexões SEPARADO de propósito: se as travas saíssem das 5
 * conexões do conjunto principal, cinco mensagens de pessoas diferentes
 * segurariam as cinco esperando e ninguém conseguiria gravar nada — travamento.
 * E um teto de tempo: se `fn` travar, o banco derruba a transação e solta.
 */
let piscinaDeTravas = null;
function travas() {
  if (piscinaDeTravas) return piscinaDeTravas;
  piscinaDeTravas = new pg.Pool({
    connectionString: conexao().url,
    max: 20,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 30_000,
  });
  piscinaDeTravas.on('error', (erro) => console.error('erro no pool de travas:', erro.message));
  return piscinaDeTravas;
}

/** A chave vira um número de 64 bits aqui, para a trava caber numa ida só ao banco. */
function numeroDaChave(chave) {
  const h = createHash('sha256').update(String(chave)).digest();
  return h.readBigInt64BE(0).toString();
}

export async function comTrava(chave, fn) {
  const c = await travas().connect();
  const v = vigia(c, 'da trava');
  try {
    // Uma ida só: BEGIN, teto de tempo e a trava. Sem parâmetro (três comandos
    // numa string não aceitam $1), e por isso a chave entra como NÚMERO
    // calculado aqui — nenhum texto de fora chega ao SQL.
    // O teto cobre a leitura de foto (o modelo pode levar mais de um minuto):
    // se estourar, o banco solta a trava e só esta conexão cai — o processo não.
    await c.query(`BEGIN; SET LOCAL idle_in_transaction_session_timeout = '300s'; SELECT pg_advisory_xact_lock(${numeroDaChave(chave)})`);
    return await fn();
  } finally {
    if (!v.caiu) await c.query('COMMIT').catch(() => {});
    v.solta();
  }
}

export async function fecha() {
  if (piscina) {
    await piscina.end();
    piscina = null;
  }
  if (piscinaDeTravas) {
    await piscinaDeTravas.end();
    piscinaDeTravas = null;
  }
}

export const temBanco = () => Boolean(process.env.DATABASE_URL);

/**
 * Nome comparável: minúsculo e sem acento, em SQL. "João", "joao" e "JOÃO"
 * são a mesma pessoa — sem isto viravam três clientes e a dívida se dividia.
 */
export const semAcentoSql = (expr) =>
  `translate(lower(${expr}), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn')`;
