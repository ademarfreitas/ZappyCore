/**
 * Conciliação bancária por arquivo OFX (PROPOSTA-ESTRATEGICA, 3.6 — primeiro
 * passo, sem custo de agregador). O extrato entra uma vez por transação
 * (FITID), e cada linha recebe uma SUGESTÃO: o lançamento com o mesmo valor e
 * sentido, em data próxima (±3 dias), ainda não conciliado. Confirmar:
 *   · lançamento em aberto → dá baixa na data do extrato;
 *   · lançamento já pago   → só marca como conciliado;
 *   · sem par              → cria o lançamento (categoria escolhida) já pago.
 * O extrato também entra por CSV, no formato que a empresa configura (o do
 * banco ou o de recebíveis da operadora da maquininha). A nota de confiança
 * e as regras do usuário estão em conciliacao-regras.js.
 */
import { createHash } from 'node:crypto';
import { consulta, transacao } from './banco.js';
import { audita } from './auditoria.js';
import { registraBaixa } from './baixas.js';
import { sugestoesDoExtrato, confirmaRepasse } from './pdv/repasse.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;

/** Lê o OFX (SGML 1.x ou XML 2.x). Pura. Devolve { conta, transacoes: [{ fitid, data, valor, memo }] }. */
export function leOfx(texto) {
  const t = String(texto ?? '');
  const tag = (bloco, nome) => {
    const m = bloco.match(new RegExp(`<${nome}>([^<\\r\\n]*)`, 'i'));
    return m ? m[1].trim() : null;
  };
  const conta = [tag(t, 'BANKID'), tag(t, 'ACCTID')].filter(Boolean).join('-') || 'conta';
  const blocos = t.split(/<STMTTRN>/i).slice(1).map((b) => b.split(/<\/STMTTRN>/i)[0]);
  const transacoes = blocos.map((b) => {
    const d = tag(b, 'DTPOSTED') ?? '';
    const valor = Number(String(tag(b, 'TRNAMT') ?? '').replace(',', '.'));
    return {
      fitid: tag(b, 'FITID') ?? `${d}-${valor}-${(tag(b, 'MEMO') ?? '').slice(0, 20)}`,
      data: /^\d{8}/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : null,
      valor: Number.isFinite(valor) ? cent(valor) : null,
      memo: (tag(b, 'MEMO') ?? tag(b, 'NAME') ?? '').slice(0, 300),
    };
  }).filter((x) => x.data && x.valor !== null && x.valor !== 0);
  return { conta: conta.slice(0, 60), transacoes };
}

/**
 * O formato do CSV (do banco ou da operadora da maquininha), conferido. Pura.
 * Colunas pelo número (1, 2, 3…) ou pelo nome do cabeçalho. `saida` opcional:
 * para o extrato que traz entrada e saída em colunas separadas.
 * Devolve { formato } ou { erro }.
 */
export function formatoCsv(f = {}) {
  const col = (v) => {
    const t = String(v ?? '').trim();
    if (!t) return null;
    return /^\d{1,2}$/.test(t) ? Number(t) : t.slice(0, 40);
  };
  const formato = {
    separador: [';', ',', '\t', 'tab'].includes(f.separador) ? (f.separador === 'tab' ? '\t' : f.separador) : ';',
    data: col(f.data), valor: col(f.valor), descricao: col(f.descricao), documento: col(f.documento), saida: col(f.saida),
    formatoData: f.formatoData === 'ymd' ? 'ymd' : 'dmy',
    decimal: f.decimal === '.' ? '.' : ',',
    cabecalho: f.cabecalho !== false && f.cabecalho !== '0',
    conta: String(f.conta ?? '').trim().slice(0, 50) || 'CSV',
  };
  if (!formato.data || !formato.valor) return { erro: 'Diga em que coluna estão a data e o valor.' };
  if (!formato.cabecalho && [formato.data, formato.valor, formato.descricao, formato.documento, formato.saida].some((c) => typeof c === 'string')) {
    return { erro: 'Sem linha de cabeçalho, as colunas vão pelo número (1, 2, 3…).' };
  }
  return { formato };
}

/** Uma linha de CSV em campos (com aspas, "" dentro de aspas). Pura. */
function camposCsv(linha, sep) {
  const out = [];
  let atual = '', aspas = false;
  for (let i = 0; i < linha.length; i++) {
    const ch = linha[i];
    if (aspas) {
      if (ch === '"' && linha[i + 1] === '"') { atual += '"'; i++; }
      else if (ch === '"') aspas = false;
      else atual += ch;
    } else if (ch === '"') aspas = true;
    else if (ch === sep) { out.push(atual); atual = ''; }
    else atual += ch;
  }
  out.push(atual);
  return out.map((x) => x.trim());
}

/** "1.234,56", "-12,30", "R$ 10,00 D", "(5,00)" → número. Pura. */
export function valorCsv(t, decimal = ',') {
  let s = String(t ?? '').trim().toUpperCase();
  if (!s) return null;
  let sinal = 1;
  if (/^\(.*\)$/.test(s)) { sinal = -1; s = s.slice(1, -1); }
  // "10,00 D" / "10,00D" (débito) e "10,00 C" (crédito), como alguns bancos exportam
  if (/[\d\s]D$/.test(s)) { sinal = -1; s = s.slice(0, -1); } else if (/[\d\s]C$/.test(s)) s = s.slice(0, -1);
  s = s.replace(/R\$|\s/g, '');
  if (s.startsWith('-')) { sinal *= -1; s = s.slice(1); } else if (s.startsWith('+')) s = s.slice(1);
  s = decimal === ',' ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return cent(sinal * Number(s));
}

/**
 * Lê o CSV no formato da empresa. Pura. Devolve { conta, transacoes, erros }
 * no mesmo jeito do OFX; o FITID é um resumo da linha (data, valor, descrição
 * e quantas vezes ela já apareceu no arquivo), para a mesma linha não entrar
 * duas vezes quando o arquivo é importado de novo.
 */
export function leCsv(texto, formato) {
  const linhas = String(texto ?? '').replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  const sep = formato.separador;
  let cab = null;
  if (formato.cabecalho && linhas.length) cab = camposCsv(linhas.shift(), sep).map((x) => x.toLowerCase());
  const idx = (c) => {
    if (c === null || c === undefined) return -1;
    if (typeof c === 'number') return c - 1;
    return cab ? cab.indexOf(c.toLowerCase()) : -1;
  };
  const i = { data: idx(formato.data), valor: idx(formato.valor), descricao: idx(formato.descricao), documento: idx(formato.documento), saida: idx(formato.saida) };
  if (i.data < 0 || i.valor < 0) return { conta: formato.conta, transacoes: [], erros: ['Não achei as colunas de data e valor nesse arquivo. Confira o formato.'] };
  const vistos = new Map();
  const transacoes = [], erros = [];
  linhas.forEach((l, n) => {
    const c = camposCsv(l, sep);
    const d = c[i.data] ?? '';
    const m = formato.formatoData === 'ymd' ? d.match(/^(\d{4})[-/](\d{2})[-/](\d{2})/) : d.match(/^(\d{2})[-/.](\d{2})[-/.](\d{4})/);
    const data = m ? (formato.formatoData === 'ymd' ? `${m[1]}-${m[2]}-${m[3]}` : `${m[3]}-${m[2]}-${m[1]}`) : null;
    let valor = valorCsv(c[i.valor], formato.decimal);
    if (i.saida >= 0) {
      const sai = valorCsv(c[i.saida], formato.decimal);
      if (sai) valor = cent((valor ?? 0) - Math.abs(sai));
    }
    if (!data || valor === null || valor === 0) {
      if (d || c[i.valor]) erros.push(`linha ${n + (formato.cabecalho ? 2 : 1)}`);
      return;
    }
    const memo = (i.descricao >= 0 ? c[i.descricao] ?? '' : '').slice(0, 300);
    const doc = i.documento >= 0 ? String(c[i.documento] ?? '').replace(/\D/g, '') : '';
    const chave = `${data}|${valor}|${memo}`;
    const vez = (vistos.get(chave) ?? 0) + 1;
    vistos.set(chave, vez);
    const fitid = `csv:${createHash('sha256').update(`${chave}|${vez}`).digest('hex').slice(0, 40)}`;
    transacoes.push({ fitid, data, valor, memo, documento: doc.length === 11 || doc.length === 14 ? doc : null });
  });
  return { conta: formato.conta, transacoes, erros };
}

/** O formato de CSV que a empresa usou da última vez (ou null). */
export async function formatoDaCasa(casaId) {
  return (await consulta('SELECT config FROM formato_extrato WHERE casa_id = $1', [casaId])).rows[0]?.config ?? null;
}

/** Importa o CSV e lembra o formato para a próxima vez. */
export async function importaCsv(casaId, texto, f) {
  const { formato, erro } = formatoCsv(f);
  if (erro) return { erro };
  const lido = leCsv(texto, formato);
  if (!lido.transacoes.length) return { erro: lido.erros[0]?.startsWith('Não achei') ? lido.erros[0] : 'Nenhuma linha com data e valor nesse arquivo. Confira o formato (separador, colunas, data e decimal).' };
  await consulta(`INSERT INTO formato_extrato (casa_id, config) VALUES ($1, $2) ON CONFLICT (casa_id) DO UPDATE SET config = EXCLUDED.config, atualizado_em = now()`,
    [casaId, JSON.stringify({ ...formato, separador: formato.separador === '\t' ? 'tab' : formato.separador })]);
  const r = await importaExtrato(casaId, { ...lido, origem: 'csv' });
  return { ...r, ignoradas: lido.erros.length };
}

/** Grava as transações novas (as repetidas, pelo FITID, são ignoradas). */
export async function importaExtrato(casaId, ofx) {
  const { conta, transacoes, origem = 'ofx' } = typeof ofx === 'string' ? leOfx(ofx) : ofx;
  let novas = 0;
  for (const x of transacoes) {
    const r = await consulta(`INSERT INTO extrato_bancario (casa_id, conta, fitid, data, valor, memo, documento, origem) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      ON CONFLICT (casa_id, conta, fitid) DO NOTHING`, [casaId, conta, x.fitid.slice(0, 120), x.data, x.valor, x.memo || null, x.documento ?? null, origem]);
    novas += r.rowCount;
  }
  return { conta, lidas: transacoes.length, novas, repetidas: transacoes.length - novas };
}

/** As linhas pendentes, cada uma com a melhor sugestão de par. */
export async function pendentesComSugestao(casaId, { limite = 200 } = {}) {
  const linhas = (await consulta(
    `SELECT e.id, e.conta, e.data::text AS data, e.valor::float AS valor, e.memo,
            (SELECT json_build_object('id', m.id, 'data', (CASE WHEN m.situacao = 'baixado' THEN COALESCE(m.baixado_em, m.data_caixa) ELSE m.data_caixa END)::text, 'situacao', m.situacao, 'categoria', c.rotulo,
                                      'quem', COALESCE(cl.nome, fo.nome))
               FROM movimento m JOIN categoria c ON c.id = m.categoria
               LEFT JOIN cliente cl ON cl.id = m.cliente_id LEFT JOIN fornecedor fo ON fo.id = m.fornecedor_id
              WHERE m.casa_id = e.casa_id AND m.cancelado_em IS NULL AND m.bolso = 'negocio'
                AND m.tipo = CASE WHEN e.valor > 0 THEN 'entrada' ELSE 'saida' END
                AND (CASE WHEN m.situacao = 'pendente' THEN m.valor - COALESCE(m.valor_baixado, 0) ELSE m.valor END) = abs(e.valor)
                AND abs((CASE WHEN m.situacao = 'baixado' THEN COALESCE(m.baixado_em, m.data_caixa) ELSE m.data_caixa END) - e.data) <= 3
                AND NOT EXISTS (SELECT 1 FROM extrato_bancario x WHERE x.movimento_id = m.id)
              ORDER BY (m.situacao = 'pendente') DESC, abs((CASE WHEN m.situacao = 'baixado' THEN COALESCE(m.baixado_em, m.data_caixa) ELSE m.data_caixa END) - e.data) LIMIT 1) AS sugestao
       FROM extrato_bancario e WHERE e.casa_id = $1 AND e.situacao = 'pendente'
      ORDER BY e.data DESC LIMIT $2`, [casaId, limite])).rows;
  const resumo = (await consulta(`SELECT situacao, count(*)::int n FROM extrato_bancario WHERE casa_id = $1 GROUP BY 1`, [casaId])).rows;
  return { linhas, resumo: Object.fromEntries(resumo.map((r) => [r.situacao, r.n])) };
}

/** Confirma a linha: com o lançamento sugerido/escolhido, ou criando um (com a categoria). */
export async function concilia(casaId, extratoId, { movimentoId = null, categoria = null, ignorar = false, pessoaId = null } = {}) {
  return transacao(async (c) => {
    const e = (await c.query(`SELECT * FROM extrato_bancario WHERE id = $1 AND casa_id = $2 AND situacao = 'pendente' FOR UPDATE`, [extratoId, casaId])).rows[0];
    if (!e) return { erro: 'Linha não encontrada ou já conciliada.' };
    if (ignorar) {
      await c.query(`UPDATE extrato_bancario SET situacao = 'ignorado' WHERE id = $1`, [extratoId]);
      return { ok: true, ignorado: true };
    }
    let movId = movimentoId;
    if (movId) {
      const m = (await c.query(`SELECT id, situacao, valor::float AS valor, COALESCE(valor_baixado, 0)::float AS baixado, tipo FROM movimento WHERE id = $1 AND casa_id = $2 AND cancelado_em IS NULL FOR UPDATE`, [movId, casaId])).rows[0];
      if (!m) return { erro: 'Lançamento não encontrado.' };
      if (m.tipo !== (Number(e.valor) > 0 ? 'entrada' : 'saida')) return { erro: 'O sentido não bate (entrada × saída).' };
      // o valor tem de bater: o que falta pagar (em aberto) ou o valor pago (já baixado)
      const esperado = cent(m.situacao === 'pendente' ? m.valor - m.baixado : m.valor);
      if (cent(Math.abs(Number(e.valor))) !== esperado) {
        return { erro: `O valor não bate: o extrato tem R$ ${Math.abs(Number(e.valor)).toFixed(2).replace('.', ',')} e o lançamento, R$ ${esperado.toFixed(2).replace('.', ',')}. Escolha outro lançamento ou crie um novo.` };
      }
      if ((await c.query('SELECT 1 FROM extrato_bancario WHERE movimento_id = $1 AND id <> $2', [movId, extratoId])).rowCount) {
        return { erro: 'Este lançamento já foi conciliado com outra linha do extrato.' };
      }
      if (m.situacao === 'pendente') {
        // o que faltava entra no livro de pagamentos na data do extrato (baixas.js)
        await registraBaixa(c, { casaId, movimentoId: movId, valor: cent(m.valor - m.baixado), data: e.data, meio: 'extrato' });
      }
    } else {
      if (!categoria) return { erro: 'Escolha a categoria para criar o lançamento.' };
      const v = Math.abs(Number(e.valor));
      // nasce em aberto e o pagamento entra pelo livro (baixas.js), na data do extrato
      movId = (await c.query(
        `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, valor_baixado)
         VALUES ($1,$2,$3,$4,$4,'pendente','negocio',$5,0) RETURNING id`, [casaId, Number(e.valor) > 0 ? 'entrada' : 'saida', v, e.data, categoria])).rows[0].id;
      await registraBaixa(c, { casaId, movimentoId: movId, valor: v, data: e.data, meio: 'extrato' });
    }
    await c.query(`UPDATE extrato_bancario SET situacao = 'conciliado', movimento_id = $2 WHERE id = $1`, [extratoId, movId]);
    return { ok: true, movimentoId: movId };
  }).then(async (r) => {
    if (r.ok && !r.ignorado) await audita(casaId, { pessoaId, entidade: 'conciliacao', entidadeId: extratoId, acao: 'conciliou', depois: { movimento: r.movimentoId } });
    return r;
  });
}

/** Concilia de uma vez todas as linhas com sugestão de valor e data exatos. */
export async function conciliaAutomatico(casaId, { pessoaId = null } = {}) {
  const { linhas } = await pendentesComSugestao(casaId, { limite: 1000 });
  let feitas = 0;
  for (const l of linhas) {
    if (l.sugestao && l.sugestao.data === l.data) {
      const r = await concilia(casaId, l.id, { movimentoId: l.sugestao.id, pessoaId });
      if (r.ok) feitas++;
    }
  }
  // depósitos da maquininha que fecham com as vendas de um dia (diferença de até R$ 0,05)
  const resto = (await pendentesComSugestao(casaId, { limite: 1000 })).linhas;
  const cartao = await sugestoesDoExtrato(casaId, resto);
  for (const l of resto) {
    const s = cartao.get(l.id);
    if (!s || s.modo === 'combinacao' || Math.abs(s.diferenca) > 0.05) continue;
    const r = await confirmaRepasse(casaId, { dia: l.data, depositado: l.valor, chaves: s.chaves, extratoId: l.id, pessoaId });
    if (r.ok) feitas++;
  }
  return { feitas };
}
