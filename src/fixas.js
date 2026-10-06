/**
 * Contas fixas: "aluguel de 1200 todo dia 10", "internet 99,90 todo dia 5".
 *
 * Uma conta fixa (tabela recorrente) GERA as suas ocorrências como contas em
 * aberto, sempre ~100 dias à frente (a projeção de caixa olha 13 semanas).
 * Daí em diante cada ocorrência é uma conta como outra qualquer: aparece em
 * "contas a pagar", entra na projeção, e "paguei 1200 de aluguel" baixa a do
 * mês. Gerar é idempotente (índice único recorrente + data): duas mensagens
 * ou duas instâncias ao mesmo tempo não duplicam o aluguel.
 */
import { consulta, transacao } from './banco.js';
import { cifra, decifra } from './cifra.js';
import { ocorrencias } from './recorrentes.js';
import { achaOuCria, naFrase } from './registro.js';
import { marcaOperacao } from './operacoes.js';

export const HORIZONTE_DIAS = 100;
const cent = (v) => Math.round(Number(v) * 100) / 100;
const emDias = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const dinheiro = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const ddmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

async function carteiraPadrao(c, casaId) {
  const r = await c.query("SELECT id FROM carteira WHERE casa_id = $1 AND bolso = 'negocio' ORDER BY (papel IS NOT NULL), nome LIMIT 1", [casaId]);
  return r.rows[0]?.id ?? null;
}

/** Gera, dentro da transação, as ocorrências de um recorrente até `ate`. */
async function gera(c, rec, de, ate, operacaoId = null) {
  const datas = ocorrencias({ ...rec, inicio: String(rec.inicio).slice(0, 10), fim: rec.fim ? String(rec.fim).slice(0, 10) : null }, de, ate);
  let novas = 0;
  for (const d of datas) {
    const r = await c.query(
      `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria,
                              fornecedor_id, cliente_id, carteira_id, recorrente_id, descricao_cifrada, descricao_chave, operacao_id)
       VALUES ($1, $2, $3, $4, $4, 'pendente', $5, $6, $7, $8, $9, $10, $11, $12, $13)
       ON CONFLICT (recorrente_id, data_caixa) WHERE recorrente_id IS NOT NULL DO NOTHING`,
      [rec.casa_id, rec.tipo, rec.valor, d, rec.bolso, rec.categoria, rec.fornecedor_id, rec.cliente_id,
        rec.carteira_id, rec.id, rec.descricao_cifrada, rec.descricao_chave, operacaoId]);
    novas += r.rowCount;
  }
  return novas;
}

/**
 * "aluguel de 1200 todo dia 10". `jaPagou`: a frase disse que pagou ("paguei
 * 1200 de aluguel todo mês dia 10") — a ocorrência deste mês sai paga hoje.
 */
export async function criaFixa(casaId, r, hoje) {
  return transacao(async (c) => {
    const novos = [];
    const fornecedorId = r.tipo !== 'entrada' && r.fornecedor ? await achaOuCria(c, 'fornecedor', casaId, r.fornecedor, novos) : null;
    const clienteId = r.tipo === 'entrada' && r.cliente ? await achaOuCria(c, 'cliente', casaId, r.cliente, novos) : null;
    const desc = cifra(r.descricao);
    const { rows: [rec] } = await c.query(
      `INSERT INTO recorrente (casa_id, rotulo, tipo, valor, periodicidade, dia, bolso, categoria, carteira_id, inicio,
                               descricao_cifrada, descricao_chave, fornecedor_id, cliente_id, operacao_id)
       VALUES ($1, $2, $3, $4, 'mensal', $5, 'negocio', $6, $7, $8, $9, $10, $11, $12, $13) RETURNING *`,
      // rotulo é texto em claro: vai genérico — o "aluguel" fica só cifrado
      [casaId, r.tipo === 'entrada' ? 'Recebimento fixo' : 'Conta fixa', r.tipo ?? 'saida', cent(r.valor), r.dia,
        r.categoria ?? (r.tipo === 'entrada' ? 'venda' : 'outros_neg'), await carteiraPadrao(c, casaId), hoje,
        desc?.dado ?? null, desc?.versao ?? null, fornecedorId, clienteId, r.operacaoId ?? null]);
    await gera(c, rec, hoje, emDias(hoje, HORIZONTE_DIAS), r.operacaoId ?? null);

    let pagaHoje = null;
    if (r.jaPagou) {
      // a deste mês: se ainda vai vencer, sai paga; se já venceu (dia 10, hoje
      // 22), a de hoje é o pagamento que a pessoa acabou de contar
      const mes = (await c.query(
        `SELECT id FROM movimento WHERE recorrente_id = $1 AND to_char(data_caixa, 'YYYY-MM') = $2 LIMIT 1`,
        [rec.id, hoje.slice(0, 7)])).rows[0];
      if (mes) {
        await c.query("UPDATE movimento SET situacao = 'baixado', valor_baixado = valor, baixado_em = $2 WHERE id = $1", [mes.id, hoje]);
      } else {
        await c.query(
          `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, fornecedor_id, cliente_id,
                                  carteira_id, recorrente_id, descricao_cifrada, descricao_chave, valor_baixado, baixado_em)
           VALUES ($1, $2, $3, $4, $4, 'baixado', 'negocio', $5, $6, $7, $8, $9, $10, $11, $3, $4)`,
          [casaId, rec.tipo, rec.valor, hoje, rec.categoria, fornecedorId, clienteId, rec.carteira_id, rec.id, rec.descricao_cifrada, rec.descricao_chave]);
      }
      pagaHoje = hoje;
    }
    await marcaOperacao(c, casaId, r.operacaoId);
    const proximas = (await c.query(
      "SELECT data_caixa::text AS d FROM movimento WHERE recorrente_id = $1 AND situacao = 'pendente' ORDER BY data_caixa LIMIT 3",
      [rec.id])).rows.map((x) => x.d);
    return { id: rec.id, valor: cent(rec.valor), dia: rec.dia, tipo: rec.tipo, descricao: r.descricao ?? null,
      fornecedor: r.fornecedor ?? null, cliente: r.cliente ?? null, proximas, pagaHoje, novos };
  });
}

/**
 * Mantém as ocorrências ~100 dias à frente. Chamada ao abrir painel,
 * relatório ou pergunta, e a cada mensagem — no máximo uma vez por dia por
 * conta neste processo.
 */
const jaGerou = new Map();
export async function garanteFixas(casaId, hoje) {
  if (jaGerou.get(casaId) === hoje) return 0;
  const recs = (await consulta(
    'SELECT * FROM recorrente WHERE casa_id = $1 AND (fim IS NULL OR fim >= $2::date)', [casaId, hoje])).rows;
  let novas = 0;
  if (recs.length) {
    novas = await transacao(async (c) => {
      let n = 0;
      for (const rec of recs) n += await gera(c, rec, hoje, emDias(hoje, HORIZONTE_DIAS));
      return n;
    });
  }
  jaGerou.set(casaId, hoje);
  return novas;
}
export const esqueceGeracao = (casaId) => jaGerou.delete(casaId);

const semAcento = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** As contas fixas ativas, com a próxima ocorrência em aberto. */
export async function listaFixas(casaId, hoje) {
  const r = (await consulta(
    `SELECT r.id, r.tipo, r.valor, r.dia, r.rotulo, r.descricao_cifrada, r.descricao_chave, f.nome AS fornecedor, cl.nome AS cliente,
            (SELECT MIN(m.data_caixa)::text FROM movimento m WHERE m.recorrente_id = r.id AND m.situacao = 'pendente') AS proxima
       FROM recorrente r LEFT JOIN fornecedor f ON f.id = r.fornecedor_id LEFT JOIN cliente cl ON cl.id = r.cliente_id
      WHERE r.casa_id = $1 AND (r.fim IS NULL OR r.fim > $2::date) ORDER BY r.dia`, [casaId, hoje])).rows;
  return r.map((x) => ({ ...x, valor: Number(x.valor), descricao: x.descricao_cifrada ? decifra(x.descricao_cifrada, x.descricao_chave) : x.rotulo }));
}

/**
 * "cancelar conta fixa do aluguel": encerra hoje e apaga as ocorrências
 * futuras que ninguém pagou. As pagas ficam (é histórico).
 */
export async function encerraFixa(casaId, texto, hoje) {
  const alvo = semAcento(texto);
  const fixas = await listaFixas(casaId, hoje);
  const achadas = alvo ? fixas.filter((f) => {
    const d = semAcento(f.descricao);
    return (d && (d.includes(alvo) || alvo.includes(d))) || (f.fornecedor && semAcento(f.fornecedor).includes(alvo)) || (f.cliente && semAcento(f.cliente).includes(alvo));
  }) : [];
  if (achadas.length !== 1) return { achadas: achadas.length ? achadas : fixas, nenhuma: !achadas.length, varias: achadas.length > 1 };
  const f = achadas[0];
  const apagadas = await transacao(async (c) => {
    await c.query('UPDATE recorrente SET fim = $2 WHERE id = $1 AND casa_id = $3', [f.id, hoje, casaId]);
    const d = await c.query(
      "DELETE FROM movimento WHERE recorrente_id = $1 AND casa_id = $2 AND situacao = 'pendente' AND valor_baixado = 0 AND data_caixa > $3",
      [f.id, casaId, hoje]);
    return d.rowCount;
  });
  esqueceGeracao(casaId);
  return { encerrada: f, apagadas };
}

// ------------------------------------------------------------ texto

export function textoDaFixa(x) {
  const oque = x.descricao ? ` (${x.descricao})` : '';
  const quem = x.fornecedor ? ` para ${x.fornecedor}` : x.cliente ? ` de ${x.cliente}` : '';
  const p = [`Anotei a conta fixa${x.tipo === 'entrada' ? ' a receber' : ''}: *${dinheiro(x.valor)}* todo dia ${x.dia}${oque}${quem}.`];
  if (x.pagaHoje) p.push('A deste mês já está paga.');
  if (x.proximas.length) p.push(`Próximas: ${x.proximas.map(ddmm).join(', ')}. Todo mês eu lanço a próxima sozinho.`);
  p.push(x.tipo === 'entrada'
    ? `Quando receber: _recebi ${naFrase(x.valor)}${x.cliente ? ` de ${x.cliente}` : ''}_`
    : `Quando pagar: _paguei ${naFrase(x.valor)}${x.fornecedor ? ` pra ${x.fornecedor}` : x.descricao ? ` de ${x.descricao}` : ''}_`);
  p.push('Para ver todas: _contas fixas_ · para parar: _cancelar conta fixa ' + (x.descricao ?? x.fornecedor ?? x.cliente ?? 'nome') + '_');
  return p.join('\n');
}

export function textoDasFixas(fixas) {
  if (!fixas.length) return 'Você não tem conta fixa. Para criar: _aluguel de 1200 todo dia 10_';
  const saidas = fixas.filter((f) => f.tipo !== 'entrada'), entradas = fixas.filter((f) => f.tipo === 'entrada');
  const linha = (f) => `• ${f.descricao ?? 'Conta fixa'}${f.fornecedor ? ` — ${f.fornecedor}` : f.cliente ? ` — ${f.cliente}` : ''}: *${dinheiro(f.valor)}* todo dia ${f.dia}${f.proxima ? ` · próxima ${ddmm(f.proxima)}` : ''}`;
  const p = ['*Contas fixas*'];
  if (saidas.length) p.push(`Saem por mês: *${dinheiro(saidas.reduce((s, f) => s + f.valor, 0))}*`, ...saidas.map(linha));
  if (entradas.length) p.push('', `Entram por mês: *${dinheiro(entradas.reduce((s, f) => s + f.valor, 0))}*`, ...entradas.map(linha));
  p.push('', 'Para parar uma: _cancelar conta fixa aluguel_');
  return p.join('\n');
}
