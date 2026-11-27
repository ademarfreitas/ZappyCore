/**
 * Os lançamentos do mês no LAYOUT DE IMPORTAÇÃO do sistema do escritório: o
 * contador baixa e importa, sem ajustar planilha. As partidas vêm de mapa.js
 * (lancamentosContabeis), já no plano de contas que o contador trocou.
 *
 *   dominio    Domínio Sistemas (Thomson Reuters), "Leiaute Domínio Sistemas
 *              com Separador" (Utilitários > Importação > Importação Padrão):
 *              |0000|CNPJ| e, para cada partida, |6000|X|||| (lote "um débito
 *              para um crédito") seguido de
 *              |6100|data|débito|crédito|valor|cód. histórico|histórico|usuário|filial|SCP|
 *              Separador "|", data dd/mm/aaaa, decimal com vírgula. Contas pelo
 *              CÓDIGO REDUZIDO (o número que o Domínio dá a cada conta).
 *   alterdata  Alterdata Contábil, "Importação Personalizada - Texto"
 *              (Lançamentos > Importação Financeira): uma linha por lançamento,
 *              vírgula entre campos, valor com vírgula entre aspas. Colunas A a J:
 *              lanç. automático, débito, crédito, data, valor, cód. histórico,
 *              complemento, C. custo débito, C. custo crédito, documento.
 *   generico   CSV com ";" (Questor com o leiaute NLI do escritório, Contmatic,
 *              Prosoft, SCI e quem mais importa planilha): data, débito, crédito,
 *              valor, histórico, documento, participante e CPF/CNPJ.
 *
 * Os dois primeiros saem em Windows-1252 (latin1), que é o que esses sistemas
 * de Windows leem; o genérico sai em UTF-8 com BOM (o Excel abre certo).
 * Funções puras: sem banco. O teste está em testes/exportacao-contabil.test.mjs.
 */

/** dd/mm/aaaa de um "aaaa-mm-dd". */
const dataBr = (iso) => { const [a, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}/${a}`; };
/** 1234.5 → "1234,50" (sem separador de milhar: os importadores não aceitam ponto). */
const decimal = (v) => (Math.round(Number(v) * 100) / 100).toFixed(2).replace('.', ',');
/** Só dígitos (CNPJ/CPF). */
const digitos = (s) => String(s ?? '').replace(/\D/g, '');

/**
 * Texto que cabe num arquivo latin1 de campo separado: sem quebra de linha,
 * sem o separador, traços e aspas tipográficas trocados pelos simples e o que
 * não existir em latin1 trocado por "?" (antes de o Buffer o fazer em silêncio).
 */
export function textoLatin1(s, proibidos = '|') {
  let t = String(s ?? '').replace(/[\r\n\t]+/g, ' ').replace(/[–—−]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...');
  for (const c of proibidos) t = t.split(c).join(' ');
  t = [...t].map((c) => (c.codePointAt(0) <= 0xff ? c : '?')).join('');
  return t.replace(/ {2,}/g, ' ').trim();
}

const CRLF = '\r\n';

/** Domínio, leiaute com separador: registros 0000, 6000 e 6100. */
export function arquivoDominio({ cnpj, linhas }) {
  const saida = [`|0000|${digitos(cnpj)}|`];
  for (const l of linhas) {
    saida.push('|6000|X||||');
    saida.push(`|6100|${dataBr(l.data)}|${textoLatin1(l.debito)}|${textoLatin1(l.credito)}|${decimal(l.valor)}||${textoLatin1(l.historico).slice(0, 500)}||||`);
  }
  return Buffer.from(saida.join(CRLF) + CRLF, 'latin1');
}

/** Campo de texto entre aspas (o modelo da Alterdata): aspas internas dobradas. */
const aspas = (s) => `"${textoLatin1(s, '').split('"').join('""')}"`;

/** Alterdata, importação personalizada em texto: colunas A a J. */
export function arquivoAlterdata({ linhas }) {
  const saida = linhas.map((l) => [
    '', // A: código do lançamento automático (não usamos)
    textoLatin1(l.debito, ','), textoLatin1(l.credito, ','), dataBr(l.data),
    `"${decimal(l.valor)}"`,
    '', // F: código do histórico (o texto vai no complemento)
    aspas(String(l.historico ?? '').slice(0, 250)),
    '', '', // H e I: centros de custo
    aspas(digitos(l.documento)),
  ].join(','));
  return Buffer.from(saida.join(CRLF) + (saida.length ? CRLF : ''), 'latin1');
}

const csv = (v) => { const s = String(v ?? ''); return /[;"\r\n]/.test(s) ? `"${s.split('"').join('""')}"` : s; };

/** CSV genérico com ";": serve de base para Questor (leiaute NLI), Contmatic, Prosoft, SCI. */
export function arquivoGenerico({ linhas }) {
  const cab = ['Data', 'Conta débito', 'Conta crédito', 'Valor', 'Histórico', 'Documento', 'Participante', 'CPF/CNPJ'];
  const corpo = linhas.map((l) => [dataBr(l.data), l.debito, l.credito, decimal(l.valor), l.historico, '', l.quem ?? '', digitos(l.documento)].map(csv).join(';'));
  return `﻿${[cab.join(';'), ...corpo].join(CRLF)}${CRLF}`;
}

export const SISTEMAS = Object.freeze({
  dominio: { nome: 'Domínio (Thomson Reuters)', arquivo: 'dominio-lancamentos.txt', tipo: 'text/plain; charset=windows-1252', gera: arquivoDominio, contaNumerica: true,
    comoImportar: 'Utilitários > Importação > Importação Padrão > "Leiaute Domínio Sistemas com Separador"' },
  alterdata: { nome: 'Alterdata Contábil', arquivo: 'alterdata-lancamentos.txt', tipo: 'text/plain; charset=windows-1252', gera: arquivoAlterdata, contaNumerica: false,
    comoImportar: 'Lançamentos > Importação Financeira > layout "Importação Personalizada - Texto"' },
  generico: { nome: 'Questor, Contmatic, Prosoft, SCI e outros (CSV)', arquivo: 'lancamentos-generico.csv', tipo: 'text/csv; charset=utf-8', gera: arquivoGenerico, contaNumerica: false,
    comoImportar: 'importação de planilha do sistema; no Questor, leiaute NLI do escritório apontando para as colunas' },
});
export const sistemaValido = (s) => Object.hasOwn(SISTEMAS, s);

/**
 * O que o contador precisa saber antes de importar: no Domínio a conta é o
 * código reduzido (só número); se o plano ainda é o referencial do Zappy
 * (1.1.1.01), o importador recusa. Devolve a lista de avisos (vazia = pronto).
 */
export function avisosDaExportacao(sistema, linhas) {
  const s = SISTEMAS[sistema];
  if (!s) return ['sistema desconhecido'];
  const avisos = [];
  if (!linhas.length) avisos.push('Nenhum lançamento no mês.');
  if (s.contaNumerica) {
    const ruins = new Set();
    for (const l of linhas) for (const c of [l.debito, l.credito]) if (!/^\d+$/.test(String(c))) ruins.add(c);
    if (ruins.size) avisos.push(`O ${s.nome} importa pelo código reduzido da conta (só números). Troque no plano de contas: ${[...ruins].slice(0, 8).join(', ')}${ruins.size > 8 ? '…' : ''}.`);
  }
  return avisos;
}

/** Os três arquivos para o ZIP do mês: [{ nome, dados }] dentro de sistemas-contabeis/. */
export function arquivosDosSistemas({ cnpj, linhas }) {
  return Object.values(SISTEMAS).map((s) => ({ nome: `sistemas-contabeis/${s.arquivo}`, dados: s.gera({ cnpj, linhas }) }));
}
