/**
 * "Pergunte à sua empresa" — a parte que RESPONDE, só com o que está no banco.
 *
 * Cada tipo de pergunta (perguntas.js) tem uma consulta fixa. A resposta tem
 * duas partes, sempre nessa ordem: os NÚMEROS (o que o banco diz) e, quando
 * houver, uma LEITURA curta marcada com 📌 (regra fixa sobre os números, nunca
 * opinião solta). Sem dado suficiente, a resposta diz isso — não estima.
 *
 * Tudo filtra por casa, pelo bolso do negócio e ignora o cancelado.
 */
import { consulta, semAcentoSql } from './banco.js';
import { competencia } from './consultas.js';
import { decifra } from './cifra.js';
import { emDias } from './perguntas.js';
import { relFornecedores, contasDoFornecedor } from './relatorios.js';
import { LIVRO_DO_CAIXA } from './caixa.js';
import { RESPOSTAS_GESTAO, perfilPode } from './respostas-gestao.js';
import { acessoDoPerfil } from './perfis.js';

const cent = (v) => Math.round(Number(v) * 100) / 100;
export const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const ddmm = (iso) => `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}`;
const plural = (k, um, varios) => `${k} ${k === 1 ? um : varios}`;
const NEG = "bolso = 'negocio' AND cancelado_em IS NULL";
const RODAPE = '_Com base no que foi lançado até agora._';

export async function saldoAtual(casaId) {
  const r = (await consulta(
    `SELECT ${LIVRO_DO_CAIXA} AS livro, caixa_ajuste AS ajuste, caixa_informado_em::date::text AS em
       FROM casa WHERE id = $1`, [casaId])).rows[0];
  const conhecido = r.ajuste !== null && r.ajuste !== undefined;
  return { conhecido, valor: conhecido ? cent(Number(r.livro) + Number(r.ajuste)) : null, em: r.em };
}

/** Contas em aberto de um lado, com nome de quem e descrição (decifrada). */
async function abertas(casaId, tipo, ate = null, de = null) {
  return (await consulta(
    `SELECT m.data_caixa::text AS data, (m.valor - m.valor_baixado) AS falta, m.descricao_cifrada, m.descricao_chave,
            COALESCE(cl.nome, f.nome) AS quem, m.categoria
       FROM movimento m
       LEFT JOIN cliente cl ON cl.id = m.cliente_id
       LEFT JOIN fornecedor f ON f.id = m.fornecedor_id
      WHERE m.casa_id = $1 AND m.${NEG.replace(/ AND /, ' AND m.')} AND m.tipo = $2 AND m.situacao = 'pendente' AND m.valor > m.valor_baixado
        AND ($3::date IS NULL OR m.data_caixa <= $3) AND ($4::date IS NULL OR m.data_caixa >= $4)
      ORDER BY m.data_caixa, m.valor DESC`, [casaId, tipo, ate, de])).rows
    .map((x) => ({ data: x.data, falta: Number(x.falta), quem: x.quem, oque: x.descricao_cifrada ? decifra(x.descricao_cifrada, x.descricao_chave) : null, categoria: x.categoria }));
}

const soma = (l, k = 'falta') => cent(l.reduce((s, x) => s + Number(x[k]), 0));
const linhaConta = (x, hoje) => `• ${ddmm(x.data)} — ${reais(x.falta)}${x.quem ? ` · ${x.quem}` : ''}${x.oque ? ` · ${x.oque}` : ''}${x.data < hoje ? ' ⚠️ vencida' : ''}`;

/** Clientes com conta vencida: quanto, desde quando, quantas. */
async function vencidosPorCliente(casaId, hoje, { minDias = 0, de = null, ate = null } = {}) {
  return (await consulta(
    `SELECT cl.nome, SUM(m.valor - m.valor_baixado) AS vencido, MIN(m.data_caixa)::text AS desde, COUNT(*) AS contas
       FROM movimento m JOIN cliente cl ON cl.id = m.cliente_id
      WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.tipo = 'entrada'
        AND m.situacao = 'pendente' AND m.valor > m.valor_baixado AND m.data_caixa < $2::date
        AND m.data_caixa <= $2::date - $3::int
        AND ($4::date IS NULL OR m.data_caixa >= $4) AND ($5::date IS NULL OR m.data_caixa <= $5)
      GROUP BY cl.nome ORDER BY SUM(m.valor - m.valor_baixado) DESC`, [casaId, hoje, minDias, de, ate])).rows
    .map((x) => ({ nome: x.nome, vencido: Number(x.vencido), desde: x.desde, contas: Number(x.contas),
      dias: Math.round((Date.parse(`${hoje}T12:00:00Z`) - Date.parse(`${x.desde}T12:00:00Z`)) / 86400000) }));
}

// ------------------------------------------------------------ respostas

const R = {};

/** A permissão de cada pergunta básica (além de "relatórios", que toda pergunta já pede). */
export const EXIGE_BASICA = {
  saldo: ['financeiro.ver'], entrou: ['financeiro.ver'], saiu: ['financeiro.ver'], lucro: ['financeiro.ver'], maior_despesa: ['financeiro.ver'],
  a_receber: ['financeiro.ver'], a_pagar: ['financeiro.ver'], a_pagar_fornecedores: ['financeiro.ver'], caixa_futuro: ['financeiro.ver'],
  vencido_total: ['financeiro.ver'], vencimentos: ['financeiro.ver'], sobra_se_pagar: ['financeiro.ver'], taxa_recebimento: ['financeiro.ver'],
  inadimplentes: ['financeiro.ver'], mais_atrasam: ['financeiro.ver'], mais_antigo: ['financeiro.ver'],
  fornecedores: ['fornecedores.ver'], maiores_clientes: ['clientes.ver'],
};

R.saldo = async (casaId) => {
  const s = await saldoAtual(casaId);
  if (!s.conhecido) return 'Ainda não sei quanto você tem em caixa. Me diga uma vez — _meu caixa tem 5.000_ — e daí eu somo o que entra e tiro o que sai.';
  return `*Saldo agora: ${reais(s.valor)}*\n(o que você informou em ${ddmm(s.em)}, mais o que entrou e menos o que saiu desde então)`;
};

R.a_receber = async (casaId, p, hoje) => {
  if (p.cliente) return deUmCliente(casaId, p.cliente, hoje);
  const l = await abertas(casaId, 'entrada');
  if (!l.length) return 'Você não tem nada a receber lançado.';
  const venc = l.filter((x) => x.data < hoje), aVencer = l.filter((x) => x.data >= hoje);
  const porQuem = new Map();
  for (const x of l) porQuem.set(x.quem ?? 'sem cliente', cent((porQuem.get(x.quem ?? 'sem cliente') ?? 0) + x.falta));
  const top = [...porQuem].sort((a, b) => b[1] - a[1]).slice(0, 3);
  return [`*A receber: ${reais(soma(l))}*`,
    `• Vencido: ${reais(soma(venc))}${venc.length ? ` (${plural(venc.length, 'conta', 'contas')})` : ''}`,
    `• A vencer: ${reais(soma(aVencer))}`,
    '', 'Quem mais deve:', ...top.map(([q, v]) => `• ${q}: ${reais(v)}`),
    ...(venc.length && soma(venc) > soma(aVencer) ? ['', '📌 Mais da metade do que você tem para receber já venceu.'] : []),
  ].join('\n');
};

/** "quanto o João me deve?": só as contas dele (nome sem acento; parecido se for um só). */
async function deUmCliente(casaId, nome, hoje) {
  const igual = `${semAcentoSql('cl.nome')} = ${semAcentoSql('$2')}`;
  const achados = (await consulta(
    `SELECT id, nome FROM cliente cl WHERE casa_id = $1 AND ${igual}
     UNION ALL
     SELECT id, nome FROM cliente cl WHERE casa_id = $1 AND NOT (${igual}) AND ${semAcentoSql('cl.nome')} LIKE '%' || ${semAcentoSql('$3')} || '%'
     LIMIT 4`, [casaId, nome, nome.replace(/[\\%_]/g, '\\$&')])).rows;
  const tira = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const c = achados.find((x) => tira(x.nome) === tira(nome)) ?? (achados.length === 1 ? achados[0] : null);
  if (!c) {
    return achados.length ? `Achei mais de um cliente parecido: ${achados.map((x) => x.nome).join(', ')}. Qual deles?`
      : `Não tenho cliente chamado *${nome}*. Para ver quem te deve: _contas a receber_`;
  }
  const l = (await consulta(
    `SELECT data_caixa::text AS data, (valor - valor_baixado) AS falta, parcela_n, parcela_total FROM movimento
      WHERE casa_id = $1 AND cliente_id = $2 AND ${NEG} AND tipo = 'entrada' AND situacao = 'pendente' AND valor > valor_baixado
      ORDER BY data_caixa`, [casaId, c.id])).rows.map((x) => ({ ...x, falta: Number(x.falta) }));
  if (!l.length) return `*${c.nome}* não te deve nada. 👏`;
  const venc = l.filter((x) => x.data < hoje);
  return [`*${c.nome} te deve ${reais(soma(l))}*`,
    ...(venc.length ? [`⚠️ Vencido: ${reais(soma(venc))}`] : []),
    '', ...l.slice(0, 8).map((x) => `• ${ddmm(x.data)} — ${reais(x.falta)}${x.parcela_total ? ` · parcela ${x.parcela_n}/${x.parcela_total}` : ''}${x.data < hoje ? ' ⚠️ vencida' : ''}`),
    ...(l.length > 8 ? [`…e mais ${l.length - 8}.`] : [])].join('\n');
}

R.vencido_total = async (casaId, p, hoje) => {
  const l = await vencidosPorCliente(casaId, hoje);
  if (!l.length) return 'Ninguém está com conta vencida. 👏';
  return `*Vencido: ${reais(soma(l, 'vencido'))}*, de ${plural(l.length, 'cliente', 'clientes')}.\nPara ver quem: _quem está me devendo?_`;
};

R.inadimplentes = async (casaId, p, hoje) => {
  const l = await vencidosPorCliente(casaId, hoje, { minDias: p.minDias ?? 0, de: p.periodo?.de, ate: p.periodo?.ate });
  const filtro = p.minDias ? ` há mais de ${p.minDias} dias` : p.periodo ? ` (vencimento ${p.periodo.rotulo})` : '';
  if (!l.length) return `Ninguém inadimplente${filtro}. 👏`;
  return [`*Inadimplentes${filtro}: ${plural(l.length, 'cliente', 'clientes')}, ${reais(soma(l, 'vencido'))}*`,
    ...l.slice(0, 10).map((x) => `• ${x.nome}: ${reais(x.vencido)} · ${plural(x.dias, 'dia', 'dias')}${x.contas > 1 ? ` · ${x.contas} contas` : ''}`),
    ...(l.length > 10 ? [`…e mais ${l.length - 10}. A lista inteira: _relatório inadimplentes_`] : []),
  ].join('\n');
};

R.mais_antigo = async (casaId, p, hoje) => {
  const l = (await vencidosPorCliente(casaId, hoje)).sort((a, b) => b.dias - a.dias);
  if (!l.length) return 'Ninguém está com conta vencida.';
  const x = l[0];
  return `*${x.nome}* está devendo há mais tempo: ${reais(x.vencido)}, vencido desde ${ddmm(x.desde)} (${plural(x.dias, 'dia', 'dias')}).`;
};

R.mais_atrasam = async (casaId, p, hoje) => {
  const r = (await consulta(
    `SELECT cl.nome, COUNT(*) AS pagas,
            COUNT(*) FILTER (WHERE m.baixado_em > m.data_caixa) AS atrasadas,
            AVG(GREATEST(0, m.baixado_em - m.data_caixa)) AS media
       FROM movimento m JOIN cliente cl ON cl.id = m.cliente_id
      WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.tipo = 'entrada'
        AND m.situacao = 'baixado' AND m.baixado_em IS NOT NULL AND m.data_caixa > m.data_fato
      GROUP BY cl.nome HAVING COUNT(*) >= 2`, [casaId])).rows
    .map((x) => ({ nome: x.nome, pagas: Number(x.pagas), atrasadas: Number(x.atrasadas), media: Math.round(Number(x.media)) }));
  const agora = await vencidosPorCliente(casaId, hoje);
  const piores = r.filter((x) => x.atrasadas > 0).sort((a, b) => b.media - a.media || b.atrasadas - a.atrasadas).slice(0, 5);
  if (!piores.length && !agora.length) {
    return r.length ? 'Pelo histórico, seus clientes pagam em dia. 👏' : 'Ainda não tenho histórico suficiente: preciso de pelo menos 2 pagamentos a prazo de um mesmo cliente.';
  }
  const linhas = ['*Quem mais atrasa (pelo histórico de pagamentos):*'];
  for (const x of piores) linhas.push(`• ${x.nome}: atrasou ${x.atrasadas} de ${x.pagas}, em média ${plural(x.media, 'dia', 'dias')}`);
  if (!piores.length) linhas.push('• ninguém atrasou nos pagamentos já feitos');
  if (agora.length) linhas.push('', '*Atrasados agora:*', ...agora.slice(0, 5).map((x) => `• ${x.nome}: ${reais(x.vencido)} · ${plural(x.dias, 'dia', 'dias')}`));
  return linhas.join('\n');
};

R.taxa_recebimento = async (casaId, p, hoje) => {
  const r = (await consulta(
    `SELECT COUNT(*) AS total,
            COUNT(*) FILTER (WHERE situacao = 'baixado' AND baixado_em <= data_caixa) AS em_dia,
            COUNT(*) FILTER (WHERE situacao = 'baixado') AS pagas
       FROM movimento
      WHERE casa_id = $1 AND ${NEG} AND tipo = 'entrada' AND data_caixa > data_fato
        AND data_caixa BETWEEN $2::date - 90 AND $2::date - 1`, [casaId, hoje])).rows[0];
  const total = Number(r.total);
  if (total < 5) return total === 0
    ? 'Ainda não dá para calcular: nenhuma conta a prazo venceu nos últimos 90 dias (preciso de pelo menos 5).'
    : `Ainda não dá para calcular: só ${plural(total, 'conta a prazo venceu', 'contas a prazo venceram')} nos últimos 90 dias (preciso de 5).`;
  const pct = (v) => `${Math.round((Number(v) / total) * 100)}%`;
  return [`*Nos últimos 90 dias, de ${total} contas a prazo que venceram:*`,
    `• pagas em dia: ${pct(r.em_dia)}`, `• pagas com atraso: ${pct(Number(r.pagas) - Number(r.em_dia))}`, `• ainda em aberto: ${pct(total - Number(r.pagas))}`].join('\n');
};

R.vencimentos = async (casaId, p, hoje) => {
  const { de, ate, rotulo } = p.periodo;
  const lados = p.lado === 'ambos' ? ['saida', 'entrada'] : [p.lado];
  const partes = [];
  for (const lado of lados) {
    const l = await abertas(casaId, lado, ate, de);
    const titulo = lado === 'saida' ? 'A pagar' : 'A receber';
    if (!l.length) { partes.push(`*${titulo} ${rotulo}:* nada.`); continue; }
    partes.push(`*${titulo} ${rotulo}: ${reais(soma(l))}*`, ...l.slice(0, 8).map((x) => linhaConta(x, hoje)),
      ...(l.length > 8 ? [`…e mais ${l.length - 8}.`] : []));
  }
  return partes.join('\n');
};

R.a_pagar_fornecedores = async (casaId, p, hoje) => {
  // num período ("nesta semana"): o que vence, de quem, quando e o total
  if (p.periodo) {
    const { de, ate, rotulo } = p.periodo;
    const l = await abertas(casaId, 'saida', ate, de > hoje ? de : null);
    const noPeriodo = l.filter((x) => x.data >= de), atrasadas = l.filter((x) => x.data < de);
    if (!noPeriodo.length && !atrasadas.length) return `Nada a pagar a fornecedor ${rotulo}. 👏`;
    const porQuem = new Map();
    for (const x of noPeriodo) {
      const k = x.quem ?? 'Sem fornecedor';
      const g = porQuem.get(k) ?? { total: 0, datas: [] };
      g.total = cent(g.total + x.falta); g.datas.push(ddmm(x.data));
      porQuem.set(k, g);
    }
    const linhas = [`*A pagar ${rotulo}: ${reais(soma(noPeriodo))}*${porQuem.size ? `, a ${plural(porQuem.size, 'fornecedor', 'fornecedores')}` : ''}`,
      ...[...porQuem].sort((a, b) => b[1].total - a[1].total).slice(0, 12)
        .map(([q, g]) => `• ${q}: ${reais(g.total)} · vence ${[...new Set(g.datas)].join(', ')}`)];
    if (atrasadas.length) linhas.push('', `⚠️ E ${plural(atrasadas.length, 'conta vencida', 'contas vencidas')} de antes, ainda em aberto: ${reais(soma(atrasadas))}`);
    return linhas.join('\n');
  }
  const r = await relFornecedores(casaId, hoje, 'mes');
  const devendo = r.linhas.filter((l) => l.aberto > 0);
  if (!devendo.length && !r.semFornecedor.aberto) {
    return r.linhas.length
      ? `Você não deve nada a nenhum dos seus ${plural(r.linhas.length, 'fornecedor', 'fornecedores')}. 👏`
      : 'Você ainda não tem fornecedor com conta lançada. Ex.: _comprei 2000 de mercadoria da Distribuidora Silva pra pagar dia 30_';
  }
  return [`*Você deve ${reais(r.total.aberto + r.semFornecedor.aberto)}*${devendo.length ? `, a ${plural(devendo.length, 'fornecedor', 'fornecedores')}` : ''}`,
    ...devendo.slice(0, 10).map((l) => `• ${l.nome}: ${reais(l.aberto)}${l.vencido > 0 ? ` (${reais(l.vencido)} vencido ⚠️)` : ` · vence ${ddmm(l.primeiro)}`}`),
    ...(devendo.length > 10 ? [`…e mais ${devendo.length - 10}. A lista inteira: _fornecedores_`] : []),
    ...(r.semFornecedor.aberto > 0 ? [`• Contas sem fornecedor: ${reais(r.semFornecedor.aberto)} (${plural(r.semFornecedor.contas, 'conta', 'contas')})`] : []),
    ...(r.total.vencido > 0 ? ['', `📌 ${reais(r.total.vencido)} já venceu.`] : []),
  ].join('\n');
};

R.a_pagar = async (casaId, p, hoje) => {
  if (p.fornecedor) {
    let f = await contasDoFornecedor(casaId, p.fornecedor, hoje);
    if (!f.achado && !f.parecidos.length && /^fornecedora?\s+/i.test(p.fornecedor)) {
      f = await contasDoFornecedor(casaId, p.fornecedor.replace(/^fornecedora?\s+/i, ''), hoje);
    }
    if (!f.achado) {
      return f.parecidos.length
        ? `Achei mais de um fornecedor parecido: ${f.parecidos.join(', ')}. Qual deles?`
        : `Não tenho fornecedor chamado *${p.fornecedor}*. Para ver todos: _fornecedores_`;
    }
    if (!f.contas.length) return `Você não deve nada para *${f.achado.nome}*. 👏`;
    return [`*Você deve ${reais(f.aberto)} para ${f.achado.nome}*`,
      ...(f.vencido > 0 ? [`⚠️ Vencido: ${reais(f.vencido)}`] : []),
      '', ...f.contas.slice(0, 8).map((c) => `• ${ddmm(c.vencimento)} — ${reais(c.aberto)}${c.parcela ? ` · parcela ${c.parcela}` : ''}${c.descricao ? ` · ${c.descricao}` : ''}${c.vencida ? ' ⚠️ vencida' : ''}`),
      ...(f.contas.length > 8 ? [`…e mais ${f.contas.length - 8}.`] : []),
      '', `Para pagar: _paguei ${String(f.contas[0].aberto).replace('.', ',')} pra ${f.achado.nome}_`].join('\n');
  }
  if (!p.periodo) {
    const l = await abertas(casaId, 'saida');
    if (!l.length) return 'Você não tem nenhuma conta a pagar lançada.';
    const venc = l.filter((x) => x.data < hoje);
    return [`*A pagar: ${reais(soma(l))}*`, `• Vencido: ${reais(soma(venc))}`, `• Nos próximos 7 dias: ${reais(soma(l.filter((x) => x.data >= hoje && x.data <= emDias(hoje, 7))))}`,
      `• Depois: ${reais(soma(l.filter((x) => x.data > emDias(hoje, 7))))}`, '', 'As próximas:', ...l.filter((x) => x.data >= hoje).slice(0, 5).map((x) => linhaConta(x, hoje)),
      ...(venc.length ? ['', `📌 ${plural(venc.length, 'conta já venceu', 'contas já venceram')} e ainda está em aberto.`] : [])].join('\n');
  }
  const { de, ate, rotulo } = p.periodo;
  const noPeriodo = await abertas(casaId, 'saida', ate, de);
  const atrasadas = de > hoje ? [] : await abertas(casaId, 'saida', emDias(de, -1));
  if (!noPeriodo.length && !atrasadas.length) return `Nada a pagar ${rotulo}.`;
  const linhas = [`*A pagar ${rotulo}: ${reais(soma(noPeriodo))}*`, ...noPeriodo.slice(0, 8).map((x) => linhaConta(x, hoje))];
  if (atrasadas.length) linhas.push('', `E ${plural(atrasadas.length, 'conta vencida', 'contas vencidas')} de antes, ainda em aberto: ${reais(soma(atrasadas))}`);
  return linhas.join('\n');
};

async function totais(casaId, de, ate) {
  const r = (await consulta(
    `SELECT COALESCE(SUM(valor) FILTER (WHERE tipo = 'entrada'), 0) AS entrou,
            COALESCE(SUM(valor) FILTER (WHERE tipo = 'saida'), 0) AS saiu,
            COUNT(*) FILTER (WHERE tipo = 'entrada') AS n_entradas,
            COUNT(*) FILTER (WHERE tipo = 'saida') AS n_saidas
       FROM movimento
      WHERE casa_id = $1 AND ${NEG} AND tipo <> 'transferencia' AND situacao = 'baixado'
        AND baixado_em BETWEEN $2 AND $3`, [casaId, de, ate])).rows[0];
  return { entrou: Number(r.entrou), saiu: Number(r.saiu), nEntradas: Number(r.n_entradas), nSaidas: Number(r.n_saidas) };
}

R.entrou = async (casaId, p) => {
  const t = await totais(casaId, p.periodo.de, p.periodo.ate);
  if (!t.nEntradas) return `Não entrou nada ${p.periodo.rotulo} — pelo menos nada lançado como recebido.`;
  return `*Entrou ${p.periodo.rotulo}: ${reais(t.entrou)}*\n${plural(t.nEntradas, 'recebimento', 'recebimentos')}. (Dinheiro que de fato caiu: vendas à vista e contas recebidas.)`;
};

R.saiu = async (casaId, p) => {
  const { de, ate, rotulo } = p.periodo;
  const cats = (await consulta(
    `SELECT c.rotulo, SUM(m.valor) AS total FROM movimento m JOIN categoria c ON c.id = m.categoria
      WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.tipo = 'saida' AND m.situacao = 'baixado'
        AND m.baixado_em BETWEEN $2 AND $3
      GROUP BY c.rotulo ORDER BY 2 DESC`, [casaId, de, ate])).rows.map((x) => ({ rotulo: x.rotulo, total: Number(x.total) }));
  if (!cats.length) return `Não saiu nada ${rotulo} — pelo menos nada lançado como pago.`;
  if (p.com) {
    const tira = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const alvo = tira(p.com);
    const c = cats.find((x) => tira(x.rotulo).includes(alvo));
    if (c) return `*Com ${c.rotulo.toLowerCase()} ${rotulo}: ${reais(c.total)}*`;
    // não é categoria: procura no que foi escrito ("gasolina", "aluguel") e
    // no fornecedor. A descrição é cifrada — a busca decifra aqui, no servidor.
    const itens = (await consulta(
      `SELECT m.valor, m.descricao_cifrada, m.descricao_chave, f.nome AS fornecedor
         FROM movimento m LEFT JOIN fornecedor f ON f.id = m.fornecedor_id
        WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.tipo = 'saida' AND m.situacao = 'baixado'
          AND m.baixado_em BETWEEN $2 AND $3`, [casaId, de, ate])).rows
      .filter((x) => tira(x.descricao_cifrada ? decifra(x.descricao_cifrada, x.descricao_chave) : '').includes(alvo) || tira(x.fornecedor).includes(alvo));
    if (itens.length) return `*Com ${p.com} ${rotulo}: ${reais(soma(itens, 'valor'))}* (${plural(itens.length, 'lançamento pago', 'lançamentos pagos')})`;
    return `Não achei gasto pago com "${p.com}" ${rotulo}. No total saiu ${reais(soma(cats, 'total'))}.`;
  }
  return [`*Saiu ${rotulo}: ${reais(soma(cats, 'total'))}*`, ...cats.slice(0, 5).map((x) => `• ${x.rotulo}: ${reais(x.total)}`)].join('\n');
};

R.vendas = async (casaId, p) => {
  const r = (await consulta(
    `SELECT COUNT(*) AS n, COALESCE(SUM(total), 0) AS total FROM venda
      WHERE casa_id = $1 AND status = 'confirmada' AND data BETWEEN $2 AND $3`, [casaId, p.periodo.de, p.periodo.ate])).rows[0];
  if (!Number(r.n)) return `Nenhuma venda lançada ${p.periodo.rotulo}.`;
  return `*Vendas ${p.periodo.rotulo}: ${reais(r.total)}*\n${plural(Number(r.n), 'venda', 'vendas')}, média de ${reais(Number(r.total) / Number(r.n))}. (Conta a venda no dia em que foi feita, recebida ou não.)`;
};

R.lucro = async (casaId, p) => {
  const { de, ate, rotulo } = p.periodo;
  const v = Number((await consulta(
    `SELECT COALESCE(SUM(total), 0) AS s FROM venda WHERE casa_id = $1 AND status = 'confirmada' AND data BETWEEN $2 AND $3`, [casaId, de, ate])).rows[0].s);
  const g = Number((await consulta(
    `SELECT COALESCE(SUM(m.valor), 0) AS s FROM movimento m WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.tipo = 'saida' AND ${competencia()} BETWEEN $2 AND $3`, [casaId, de, ate])).rows[0].s);
  if (!v && !g) return `Não tenho vendas nem gastos lançados ${rotulo}.`;
  const res = cent(v - g);
  return [`*Resultado aproximado ${rotulo}: ${reais(res)}*`, `• Vendas: ${reais(v)}`, `• Gastos: ${reais(g)}`,
    '', `📌 ${res >= 0 ? 'Vendeu mais do que gastou' : 'Gastou mais do que vendeu'}${v ? ` — margem de ${Math.round((res / v) * 100)}%` : ''}.`,
    '_Aproximado: vendas pelo dia da venda, gastos pelo dia do gasto (parcelado, pelo mês de cada parcela), recebidos ou não. Não inclui impostos que você não lançou._'].join('\n');
};

R.maior_despesa = async (casaId, p) => {
  const r = (await consulta(
    `SELECT m.valor, m.data_fato::text AS data, m.descricao_cifrada, m.descricao_chave, f.nome AS fornecedor, c.rotulo
       FROM movimento m JOIN categoria c ON c.id = m.categoria LEFT JOIN fornecedor f ON f.id = m.fornecedor_id
      WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.tipo = 'saida' AND ${competencia()} BETWEEN $2 AND $3
      ORDER BY m.valor DESC LIMIT 3`, [casaId, p.periodo.de, p.periodo.ate])).rows;
  if (!r.length) return `Nenhum gasto lançado ${p.periodo.rotulo}.`;
  const desc = (x) => [x.descricao_cifrada ? decifra(x.descricao_cifrada, x.descricao_chave) : null, x.fornecedor, x.rotulo].filter(Boolean).join(' · ');
  return [`*Maior gasto ${p.periodo.rotulo}: ${reais(r[0].valor)}* (${desc(r[0])}, ${ddmm(r[0].data)})`,
    ...(r.length > 1 ? ['Depois:', ...r.slice(1).map((x) => `• ${reais(x.valor)} — ${desc(x)}, ${ddmm(x.data)}`)] : [])].join('\n');
};

R.fornecedores = async (casaId, p) => {
  const r = (await consulta(
    `SELECT f.nome, SUM(m.valor) AS total FROM movimento m JOIN fornecedor f ON f.id = m.fornecedor_id
      WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.tipo = 'saida' AND m.data_fato BETWEEN $2 AND $3
      GROUP BY f.nome ORDER BY 2 DESC`, [casaId, p.periodo.de, p.periodo.ate])).rows;
  if (!r.length) return `Nenhum gasto com fornecedor identificado ${p.periodo.rotulo}. (Para aparecer aqui, diga o nome: _paguei 300 pro Atacadão_.)`;
  return [`*Com fornecedores ${p.periodo.rotulo}: ${reais(soma(r, 'total'))}*`, ...r.slice(0, 6).map((x) => `• ${x.nome}: ${reais(x.total)}`)].join('\n');
};

R.maiores_clientes = async (casaId, p) => {
  const r = (await consulta(
    `SELECT cl.nome, SUM(v.total) AS total, COUNT(*) AS n FROM venda v JOIN cliente cl ON cl.id = v.cliente_id
      WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.data BETWEEN $2 AND $3
      GROUP BY cl.nome ORDER BY 2 DESC`, [casaId, p.periodo.de, p.periodo.ate])).rows;
  if (!r.length) return `Nenhuma venda com cliente identificado ${p.periodo.rotulo}.`;
  const total = soma(r, 'total');
  const linhas = [`*Maiores clientes ${p.periodo.rotulo}:*`, ...r.slice(0, 5).map((x) => `• ${x.nome}: ${reais(x.total)} (${Math.round((Number(x.total) / total) * 100)}%)`)];
  if (r.length >= 3 && Number(r[0].total) / total > 0.4) linhas.push('', `📌 ${r[0].nome} sozinho é mais de 40% das vendas com cliente — se ele parar, pesa.`);
  return linhas.join('\n');
};

/** Caixa daqui a N dias: saldo + o que vence para receber − o que vence para pagar. */
R.caixa_futuro = async (casaId, p, hoje) => {
  const dias = Math.min(p.dias ?? 30, 365);
  const ate = emDias(hoje, dias);
  const s = await saldoAtual(casaId);
  const receber = await abertas(casaId, 'entrada', ate, hoje);
  const vencidoReceber = await abertas(casaId, 'entrada', emDias(hoje, -1));
  const pagar = await abertas(casaId, 'saida', ate);
  const entra = soma(receber), sai = soma(pagar);
  const linhas = [`*Caixa nos próximos ${dias} dias*`];
  if (s.conhecido) linhas.push(`• Saldo hoje: ${reais(s.valor)}`);
  linhas.push(`• Vai entrar (a receber que vence até ${ddmm(ate)}): ${reais(entra)}`, `• Vai sair (a pagar até ${ddmm(ate)}, inclusive vencidas): ${reais(sai)}`);
  if (s.conhecido) {
    const fim = cent(s.valor + entra - sai);
    linhas.push(`*Em ${ddmm(ate)}: ${reais(fim)}*`);
    if (fim < 0) linhas.push('', `📌 Pelo que está lançado, falta ${reais(-fim)} até ${ddmm(ate)}. Veja a semana do aperto no _painel_.`);
  } else {
    linhas.push(`*Diferença: ${reais(entra - sai)}*`, '', 'Não sei seu saldo de hoje, então não digo quanto sobra. Mande _meu caixa tem X_.');
  }
  // dia a dia: o dia mais apertado (o menor saldo) dentro do horizonte
  if (s.conhecido && (p.apertado || dias > 7)) {
    const porDia = new Map();
    for (const x of receber) porDia.set(x.data, cent((porDia.get(x.data) ?? 0) + x.falta));
    for (const x of pagar) { const d = x.data < hoje ? hoje : x.data; porDia.set(d, cent((porDia.get(d) ?? 0) - x.falta)); }
    let saldo = s.valor, pior = null;
    for (const d of [...porDia.keys()].sort()) {
      saldo = cent(saldo + porDia.get(d));
      if (!pior || saldo < pior.saldo) pior = { dia: d, saldo };
    }
    if (pior && (p.apertado || pior.saldo < 0)) {
      linhas.push('', pior.saldo < 0 ? `📌 Dia mais apertado: *${ddmm(pior.dia)}*, com ${reais(pior.saldo)} (fica no vermelho).`
        : `📌 Dia mais apertado: *${ddmm(pior.dia)}*, com ${reais(pior.saldo)}.`);
    } else if (p.apertado) linhas.push('', '📌 Nenhum dia aperta: o saldo não cai abaixo do de hoje.');
  }
  if (vencidoReceber.length) linhas.push(`(Fora da conta: ${reais(soma(vencidoReceber))} já vencidos a receber — não conto com dinheiro atrasado.)`);
  linhas.push(RODAPE);
  return linhas.join('\n');
};

R.sobra_se_pagar = async (casaId, p, hoje) => {
  const { ate, rotulo } = p.periodo;
  const s = await saldoAtual(casaId);
  const pagar = await abertas(casaId, 'saida', ate);
  const receber = await abertas(casaId, 'entrada', ate, hoje);
  if (!s.conhecido) {
    return `As contas a pagar até ${ddmm(ate)} somam *${reais(soma(pagar))}* (inclusive vencidas).\nPara dizer quanto sobra, preciso do seu saldo: _meu caixa tem X_.`;
  }
  const soPagando = cent(s.valor - soma(pagar));
  return [`*Pagando todas as contas até ${ddmm(ate)} (${rotulo}):*`,
    `• Saldo hoje: ${reais(s.valor)}`, `• Contas a pagar: ${reais(soma(pagar))} (${plural(pagar.length, 'conta', 'contas')})`,
    `*Sobra: ${reais(soPagando)}*`,
    `Contando também o que vence para receber até lá (${reais(soma(receber))}): ${reais(soPagando + soma(receber))}.`,
    ...(soPagando < 0 ? ['', `📌 Só com o saldo de hoje não dá: faltam ${reais(-soPagando)}.`] : []), RODAPE].join('\n');
};

/**
 * A resposta. `ctx` = { plano, acesso } de quem pergunta (sem ele: dono com
 * tudo, como antes). As de gestão conferem o perfil aqui; o recurso do plano,
 * quem chamou confere antes (RECURSO_DA_PERGUNTA), para mostrar o "trancado".
 */
export async function respondePergunta(casaId, p, hoje, ctx = {}) {
  const f = R[p?.tipo];
  if (f) {
    // caixa, contas e resultado são do Financeiro: "relatórios" sozinho não basta
    // (antes, o cargo com relatórios e sem financeiro via o caixa pelo WhatsApp)
    const exige = EXIGE_BASICA[p.tipo] ?? [];
    if (ctx.acesso && !exige.every((x) => ctx.acesso.pode(x))) return `O seu perfil (${ctx.acesso.rotulo}) não dá acesso a essa informação. Quem cuida dos perfis é o dono, em Equipe › Perfis.`;
    return f(casaId, p, hoje);
  }
  const g = RESPOSTAS_GESTAO[p?.tipo];
  if (!g) return null;
  const quem = { casaId, hoje, plano: ctx.plano ?? null, acesso: ctx.acesso ?? acessoDoPerfil({ titular: true }) };
  if (!perfilPode(p.tipo, quem.acesso)) return `O seu perfil (${quem.acesso.rotulo}) não dá acesso a essa informação. Quem cuida dos perfis é o dono, em Equipe › Perfis.`;
  return g(quem, p);
}
