/**
 * O pacote FISCAL do mês: o que o contador pede todo mês para escriturar as
 * notas e conferir o faturamento do Simples, num ZIP só.
 *
 *   saidas/              XMLs das notas emitidas (autorizadas e cancelamentos)
 *   entradas/            XMLs das notas de compra importadas no Zappy
 *   notas-de-saida.csv   uma linha por nota emitida (o resumo de arquivosDasNotas)
 *   notas-de-entrada.csv uma linha por nota de compra: fornecedor, CNPJ, valor, chave
 *   CONFERENCIA.txt      a conferência que o contador faz na mão:
 *                        · buraco na numeração por modelo e série (NF-e e NFC-e),
 *                          descontadas as faixas inutilizadas;
 *                        · NFC-e em contingência ainda não transmitida;
 *                        · notas rejeitadas ou denegadas no mês;
 *                        · vendas confirmadas sem nota e o valor delas;
 *                        · notas de compra sem o XML guardado.
 *
 * NFS-e não entra na conferência de numeração (cada prefeitura numera de um
 * jeito; a nacional numera a DPS). As funções puras (buracosNaNumeracao,
 * textoDaConferencia) têm teste em testes/fiscal-pacote.test.mjs.
 */
import { gunzipSync, gzipSync } from 'node:zlib';
import { consulta } from '../banco.js';
import { zip } from '../fiscal/zip.js';
import { arquivosDasNotas } from '../fiscal/notas.js';
import { MODELOS } from '../fiscal/regras.js';
import { documentoBonito } from '../empresa.js';

const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const csv = (v) => { const s = String(v ?? ''); return /[;"\r\n]/.test(s) ? `"${s.split('"').join('""')}"` : s; };
const reais = (v) => (Math.round(Number(v ?? 0) * 100) / 100).toFixed(2).replace('.', ',');
const fimDoMes = (chave) => { const [a, m] = chave.split('-').map(Number); return `${chave}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}`; };

/**
 * As faixas de números que faltam entre o menor e o maior número usado no mês
 * (por modelo e série), tirando as faixas inutilizadas. Puro.
 *   numeros: inteiros usados (autorizadas, canceladas, rejeitadas, denegadas)
 *   inutilizadas: [{ de, ate }]
 * → [{ de, ate }] em ordem; vazio = sequência inteira.
 */
export function buracosNaNumeracao(numeros, inutilizadas = []) {
  const usados = [...new Set(numeros.map(Number).filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b);
  if (usados.length < 2) return [];
  const coberto = (n) => inutilizadas.some((f) => n >= Number(f.de) && n <= Number(f.ate));
  const buracos = [];
  for (let i = 1; i < usados.length; i++) {
    let de = null;
    for (let n = usados[i - 1] + 1; n < usados[i]; n++) {
      if (coberto(n)) { if (de !== null) { buracos.push({ de, ate: n - 1 }); de = null; } continue; }
      if (de === null) de = n;
    }
    if (de !== null) buracos.push({ de, ate: usados[i] - 1 });
    if (buracos.length > 200) break; // série muito bagunçada: o contador vê as primeiras
  }
  return buracos;
}

const faixa = (b) => (b.de === b.ate ? `nº ${b.de}` : `nº ${b.de} a ${b.ate} (${b.ate - b.de + 1} números)`);

/** Os números que a conferência precisa, do banco. */
export async function conferenciaDoMes(casaId, chave, { vendasSemNota = null } = {}) {
  if (!MES.test(chave)) throw new Error('mês inválido');
  const de = `${chave}-01`, ate = fimDoMes(chave);
  const [notas, inut, conting, compras] = await Promise.all([
    consulta(
      `SELECT modelo, COALESCE(serie, '') AS serie, numero, status FROM nota_fiscal
        WHERE casa_id = $1 AND ambiente = 'producao' AND modelo IN ('nfe', 'nfce') AND numero ~ '^[0-9]{1,9}$'
          AND status IN ('autorizada', 'cancelada', 'rejeitada', 'denegada')
          AND (COALESCE(emitida_em, criado_em) AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $2::date AND $3::date`, [casaId, de, ate]),
    consulta(
      `SELECT modelo, serie::text AS serie, numero_inicial AS de, numero_final AS ate FROM nota_inutilizacao
        WHERE casa_id = $1 AND ambiente = 'producao' AND sucesso`, [casaId]),
    consulta(
      `SELECT count(*)::int AS n FROM nota_fiscal
        WHERE casa_id = $1 AND ambiente = 'producao' AND status = 'processando' AND xml_contingencia IS NOT NULL
          AND (COALESCE(emitida_em, criado_em) AT TIME ZONE 'America/Sao_Paulo')::date <= $2::date`, [casaId, ate]),
    consulta(`SELECT count(*)::int AS n, count(*) FILTER (WHERE xml IS NULL)::int AS sem_xml FROM nota_compra WHERE casa_id = $1 AND emissao BETWEEN $2::date AND $3::date`, [casaId, de, ate])
      .catch(() => consulta(`SELECT count(*)::int AS n, count(*)::int AS sem_xml FROM nota_compra WHERE casa_id = $1 AND emissao BETWEEN $2::date AND $3::date`, [casaId, de, ate])),
  ]);
  const series = new Map();
  for (const n of notas.rows) {
    const k = `${n.modelo}|${n.serie}`;
    if (!series.has(k)) series.set(k, { modelo: n.modelo, serie: n.serie, numeros: [], rejeitadas: 0, denegadas: 0, canceladas: 0, autorizadas: 0 });
    const s = series.get(k);
    s.numeros.push(Number(n.numero));
    if (n.status === 'rejeitada') s.rejeitadas++;
    else if (n.status === 'denegada') s.denegadas++;
    else if (n.status === 'cancelada') s.canceladas++;
    else s.autorizadas++;
  }
  const porSerie = [...series.values()].map((s) => {
    const faixas = inut.rows.filter((i) => i.modelo === s.modelo && String(Number(i.serie)) === String(Number(s.serie || 0)));
    const nums = s.numeros.sort((a, b) => a - b);
    return { ...s, de: nums[0], ate: nums[nums.length - 1], buracos: buracosNaNumeracao(nums, faixas), numeros: undefined };
  }).sort((a, b) => (a.modelo + a.serie < b.modelo + b.serie ? -1 : 1));
  return {
    chave, porSerie, contingenciaPendente: conting.rows[0].n,
    compras: compras.rows[0].n, comprasSemXml: compras.rows[0].sem_xml,
    vendasSemNota,
  };
}

/** O texto do CONFERENCIA.txt (puro). Cada item diz o que olhar e onde resolver. */
export function textoDaConferencia(c, empresa = null) {
  const l = [
    `CONFERÊNCIA FISCAL — ${c.chave}`,
    empresa ? `Empresa: ${empresa.negocio_nome ?? ''}${empresa.cnpj ? ` · ${documentoBonito(empresa.cnpj)}` : ''}` : '',
    '',
  ];
  const alertas = [];
  if (!c.porSerie.length) l.push('Notas de saída (NF-e/NFC-e): nenhuma emitida pelo Zappy neste mês.');
  for (const s of c.porSerie) {
    l.push(`${MODELOS[s.modelo]?.nome ?? s.modelo} série ${s.serie || '0'}: nº ${s.de} a ${s.ate} — ${s.autorizadas} autorizada(s), ${s.canceladas} cancelada(s)${s.rejeitadas ? `, ${s.rejeitadas} rejeitada(s)` : ''}${s.denegadas ? `, ${s.denegadas} denegada(s)` : ''}`);
    if (s.buracos.length) {
      alertas.push(`Numeração com falha na ${MODELOS[s.modelo]?.nome ?? s.modelo} série ${s.serie || '0'}: ${s.buracos.slice(0, 20).map(faixa).join('; ')}${s.buracos.length > 20 ? '; …' : ''}. Se esses números não vão ser usados, a empresa precisa inutilizá-los (Notas fiscais > Inutilizar).`);
    }
    if (s.denegadas) alertas.push(`${s.denegadas} nota(s) denegada(s) na ${MODELOS[s.modelo]?.nome} série ${s.serie || '0'}: o número não pode ser reaproveitado e a situação do destinatário/emitente precisa ser vista.`);
  }
  if (c.contingenciaPendente) alertas.push(`${c.contingenciaPendente} NFC-e emitida(s) em contingência ainda sem transmissão à SEFAZ. O prazo é de 24 horas depois da emissão.`);
  if (c.vendasSemNota && c.vendasSemNota.n) alertas.push(`${c.vendasSemNota.n} venda(s) confirmada(s) sem nota fiscal, somando R$ ${reais(c.vendasSemNota.total)}. Confira se a receita sem nota entra na apuração (ela entra no faturamento do Simples/MEI do mesmo jeito).`);
  if (c.comprasSemXml) alertas.push(`${c.comprasSemXml} nota(s) de compra do mês sem o XML guardado (importadas antes de o Zappy passar a guardar). Peça o XML à empresa ou ao fornecedor.`);
  l.push(`Notas de entrada (compras) importadas: ${c.compras}.`);
  l.push('');
  l.push(alertas.length ? 'O QUE OLHAR' : 'Nada fora do lugar na conferência automática.');
  for (const a of alertas) l.push(`  · ${a}`);
  l.push('');
  l.push('A conferência cobre as notas emitidas e importadas pelo Zappy. Notas que a empresa emitiu em outro sistema ou');
  l.push('recebeu sem importar não aparecem aqui: compare com o relatório da SEFAZ/prefeitura.');
  return `${l.filter((x, i) => x !== '' || l[i - 1] !== '').join('\r\n')}\r\n`;
}

/** As notas de entrada do mês (pela data de emissão): arquivos XML e a planilha. */
export async function arquivosDasEntradas(casaId, chave) {
  if (!MES.test(chave)) throw new Error('mês inválido');
  const sel = (comXml) => consulta(
    `SELECT n.chave, n.numero, n.serie, n.emissao::text AS emissao, n.valor::float AS valor, n.itens, ${comXml ? 'n.xml' : 'NULL::bytea AS xml'},
            f.nome AS fornecedor, f.documento
       FROM nota_compra n LEFT JOIN fornecedor f ON f.id = n.fornecedor_id
      WHERE n.casa_id = $1 AND n.emissao BETWEEN $2::date AND $3::date ORDER BY n.emissao, n.numero`, [casaId, `${chave}-01`, fimDoMes(chave)]);
  // antes da migração 079 a coluna xml não existe: a planilha sai do mesmo jeito
  const r = await sel(true).catch(() => sel(false));
  const arquivos = [];
  const linhas = [['Emissão', 'Número', 'Série', 'Fornecedor', 'CNPJ/CPF', 'Itens', 'Valor', 'Chave', 'XML'].join(';')];
  for (const n of r.rows) {
    let ok = false;
    if (n.xml) { try { arquivos.push({ nome: `entradas/${n.chave}.xml`, dados: gunzipSync(n.xml) }); ok = true; } catch { ok = false; } }
    linhas.push([n.emissao.split('-').reverse().join('/'), n.numero ?? '', n.serie ?? '', n.fornecedor ?? '', documentoBonito(n.documento) ?? '', n.itens, reais(n.valor), n.chave, ok ? 'sim' : 'não guardado'].map(csv).join(';'));
  }
  arquivos.push({ nome: 'notas-de-entrada.csv', dados: `﻿${linhas.join('\r\n')}\r\n` });
  return { arquivos, quantas: r.rowCount };
}

/** Guarda o XML da nota de compra (gzip) depois da entrada. Sem a coluna (antes da 079), não faz nada. */
export async function guardaXmlDaCompra(casaId, chave, xml) {
  if (!xml || !/^[0-9]{44}$/.test(String(chave ?? ''))) return false;
  try {
    const r = await consulta('UPDATE nota_compra SET xml = $3 WHERE casa_id = $1 AND chave = $2 AND xml IS NULL', [casaId, chave, gzipSync(Buffer.from(xml, 'utf8'))]);
    return r.rowCount > 0;
  } catch (e) {
    if (e?.code === '42703') return false; // coluna ainda não existe
    throw e;
  }
}

/** O ZIP fiscal do mês. `vendasSemNota` vem da apuração ({ n, total }) para não recalcular. */
export async function pacoteFiscal(casaId, chave, { vendasSemNota = null } = {}) {
  const empresa = (await consulta('SELECT negocio_nome, cnpj FROM casa WHERE id = $1', [casaId])).rows[0] ?? null;
  const [saidas, entradas, conf] = await Promise.all([
    arquivosDasNotas(casaId, chave),
    arquivosDasEntradas(casaId, chave),
    conferenciaDoMes(casaId, chave, { vendasSemNota }),
  ]);
  const arquivos = [
    ...saidas.arquivos.map((a) => (a.nome.startsWith('resumo-') ? { nome: 'notas-de-saida.csv', dados: a.dados } : { nome: `saidas/${a.nome}`, dados: a.dados })),
    ...entradas.arquivos,
    { nome: 'CONFERENCIA.txt', dados: `﻿${textoDaConferencia(conf, empresa)}` },
  ];
  return { zip: zip(arquivos), conferencia: conf, saidas: saidas.quantas, entradas: entradas.quantas };
}
