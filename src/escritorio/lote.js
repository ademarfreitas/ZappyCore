/**
 * As ações do escritório sobre VÁRIAS empresas de uma vez: a carteira do mês, o
 * CSV, o ZIP com os pacotes (teto de 80) e "fechar as prontas". Nenhuma lê dado
 * de empresa diretamente: cada empresa passa pelo gateway (dados.js) com o SEU
 * selo, emitido por autoriza.js para o mesmo predicado de empresasVisiveis —
 * empresa que o usuário não vê não entra em lista nenhuma, em ZIP nenhum.
 * A trilha grava uma linha por empresa (carteira, pacote_lote, fechar_mes).
 */
import { zip } from '../fiscal/zip.js';
import { autoriza, empresasVisiveis, selosVisiveis } from './autoriza.js';
import * as D from './dados.js';
import { MAXIMO_NO_ZIP, nomeDeArquivo, csvDaCarteira, ordenaCarteira } from './carteira.js';

/** Quantas empresas são lidas ao mesmo tempo (cada uma faz umas dez consultas). */
const AO_MESMO_TEMPO = 4;

async function emLotes(itens, n, fn) {
  const out = new Array(itens.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, itens.length) }, async () => {
    while (i < itens.length) { const k = i++; out[k] = await fn(itens[k]); }
  }));
  return out;
}

/**
 * A carteira do mês do usuário: uma linha por empresa que ele vê (escopo ver),
 * com os escopos de cada uma (para a tela mostrar só os botões que valem).
 * Das que pedem atenção para as fechadas.
 */
export async function carteiraDoUsuario(usuarioId, chave, hoje, contexto = {}) {
  const [selos, visiveis] = await Promise.all([selosVisiveis(usuarioId, 'ver', contexto), empresasVisiveis(usuarioId, 'ver')]);
  const escopos = new Map(visiveis.map((v) => [v.casaId, v.escopos]));
  const linhas = await emLotes(selos, AO_MESMO_TEMPO, async (sel) => ({ ...(await D.linhaDaCarteira(sel, chave, hoje)), escopos: escopos.get(sel.casaId) ?? [] }));
  return ordenaCarteira(linhas);
}

/** O CSV da carteira (fórmulas neutralizadas). */
export async function csvDoUsuario(usuarioId, chave, hoje, contexto = {}) {
  return csvDaCarteira(await carteiraDoUsuario(usuarioId, chave, hoje, contexto), chave);
}

/**
 * Os pacotes do mês das empresas com o escopo pacote, num ZIP: a carteira em CSV
 * na frente e um ZIP por empresa. Teto de 80; as que sobram e as que falharam
 * ficam no LEIA-ME. Uma empresa que falha não derruba as outras.
 */
export async function pacotesDoUsuario(usuarioId, chave, hoje, contexto = {}) {
  const [doPacote, doVer] = await Promise.all([selosVisiveis(usuarioId, 'pacote', contexto), selosVisiveis(usuarioId, 'ver', contexto)]);
  const verPorCasa = new Map(doVer.map((s) => [s.casaId, s]));
  // só empresas que o usuário também vê entram na carteira (CSV); as outras seguem só no pacote
  const comLinha = await emLotes(doPacote, AO_MESMO_TEMPO, async (sel) => {
    const ver = verPorCasa.get(sel.casaId);
    return { sel, linha: ver ? await D.linhaDaCarteira(ver, chave, hoje) : { id: sel.casaId, empresa: 'empresa', situacao: 'aberto', falta: [] } };
  });
  const ordem = ordenaCarteira(comLinha.map((x) => x.linha));
  const selPorCasa = new Map(comLinha.map((x) => [x.sel.casaId, x.sel]));
  const arquivos = [{ nome: `00-carteira-${chave}.csv`, dados: csvDaCarteira(ordem, chave) }];
  const usados = new Set();
  const falharam = [];
  for (const l of ordem.slice(0, MAXIMO_NO_ZIP)) {
    let nome = `${nomeDeArquivo(l.empresa)}-${chave}`;
    for (let i = 2; usados.has(nome); i++) nome = `${nomeDeArquivo(l.empresa)}-${i}-${chave}`;
    usados.add(nome);
    try {
      arquivos.push({ nome: `${nome}.zip`, dados: await D.pacoteDoLote(selPorCasa.get(l.id), chave, hoje) });
    } catch (err) {
      if (err instanceof D.TrilhaIndisponivel) throw err;
      console.error(`pacote em lote (escritório):`, err.message);
      falharam.push(l.empresa);
    }
  }
  const sobra = ordem.length - Math.min(ordem.length, MAXIMO_NO_ZIP);
  if (falharam.length || sobra) {
    arquivos.push({ nome: 'LEIA-ME.txt', dados: `﻿${[
      falharam.length ? `Não deu para gerar o pacote de: ${falharam.join(', ')}. Baixe estas uma a uma no painel.` : '',
      sobra ? `O ZIP leva até ${MAXIMO_NO_ZIP} empresas; ${sobra} ficaram de fora. Baixe estas uma a uma no painel.` : '',
    ].filter(Boolean).join('\r\n')}\r\n` });
  }
  return { zip: zip(arquivos), empresas: ordem.length, falharam, sobra };
}

/**
 * Fecha o mês das empresas PRONTAS (conferidas de novo aqui, não na tela) em que
 * o usuário tem o escopo fechar (e ver). As outras ficam como estão.
 * { ok, fechadas, puladas } ou { erro }.
 */
export async function fechaProntasDoUsuario(usuarioId, chave, hoje, contexto = {}) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(chave ?? '')) || chave >= String(hoje).slice(0, 7)) return { erro: 'Só dá para fechar um mês que já terminou.' };
  const selosFechar = await selosVisiveis(usuarioId, 'fechar', contexto);
  const fechadas = [];
  let puladas = 0;
  for (const sf of selosFechar) {
    const ver = await autoriza(usuarioId, sf.casaId, 'ver', contexto);
    const linha = ver ? await D.linhaDaCarteira(ver, chave, hoje) : null;
    if (linha?.situacao === 'pronto') {
      const r = await D.fecha(sf, chave, hoje);
      if (r.ok) { fechadas.push(linha.empresa); continue; }
    }
    puladas++;
  }
  return { ok: true, fechadas, puladas };
}
