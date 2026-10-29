/**
 * Painel do contador: o escritório de contabilidade vê todas as empresas
 * clientes num lugar só — como está o mês de cada uma, o que falta, quais
 * estão prontas para fechar — fecha as prontas de uma vez e baixa os pacotes
 * de todas num ZIP.
 *
 * Quem é o escritório: um parceiro do tipo contador (parceiros.js), que entra
 * pelo link secreto do painel dele. Ele vê:
 *   · as empresas que trouxe e que deram a permissão (casa.parceiro_ve_contador);
 *   · as empresas que o CONECTARAM pelo código dele em Contador e impostos,
 *     mesmo sem ter chegado por ele (contador_empresa, migração 073). Conectar
 *     não mexe na comissão: quem trouxe continua sendo quem trouxe.
 * Uma empresa tem um escritório conectado de cada vez; trocar ou desconectar
 * derruba os acessos abertos do anterior.
 *
 * O que o escritório faz é o que o link do contador (/c/…) já fazia, só que
 * para muitas empresas: ver, baixar o pacote e fechar o mês. Reabrir continua
 * sendo do dono.
 */
import { consulta, transacao } from '../banco.js';
import { zip } from '../fiscal/zip.js';
import { audita } from '../auditoria.js';
import { REGIMES } from './regras.js';
import { fechamentoDoMes } from './apuracao.js';
import { pacoteDoMes } from './pacote.js';
import { checklistDoMes, mesEstaFechado, fechaMes } from '../fechamento.js';

/** Quantas empresas são lidas ao mesmo tempo (cada uma faz umas dez consultas). */
const AO_MESMO_TEMPO = 4;
/** O ZIP de todas as empresas tem um teto (cada pacote tem planilhas e XMLs). */
export const MAXIMO_NO_ZIP = 80;

export const SITUACOES = {
  pendente: { rotulo: 'Falta resolver', ordem: 0 },
  pronto: { rotulo: 'Pronta para fechar', ordem: 1 },
  aberto: { rotulo: 'Mês em andamento', ordem: 2 },
  fechado: { rotulo: 'Fechado', ordem: 3 },
  erro: { rotulo: 'Não deu para ler', ordem: 4 },
};
export const FILTROS = { todas: 'Todas', pendentes: 'Falta resolver', prontas: 'Prontas para fechar', fechadas: 'Fechadas' };

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;

// ------------------------------------------------------------------ regra pura

/**
 * A situação de uma empresa no mês (pura). Pronta = o mês terminou, o
 * checklist do fechamento está limpo e não há pendência "alta" (venda sem
 * natureza, venda para CNPJ sem nota) — essas mudam o imposto.
 */
export function situacaoDaEmpresa({ fechado, chave, hoje, checklistPendentes = 0, altas = 0, erro = false }) {
  if (erro) return 'erro';
  if (fechado) return 'fechado';
  if (chave >= String(hoje).slice(0, 7)) return 'aberto';
  return checklistPendentes === 0 && altas === 0 ? 'pronto' : 'pendente';
}

/** O mês do painel: o pedido, se válido e não futuro; senão o mês passado (o que o contador fecha). */
export function mesDaCarteira(m, hoje) {
  const atual = String(hoje).slice(0, 7);
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(m ?? '') && m >= '2000-01' && m <= atual) return m;
  const [a, mm] = atual.split('-').map(Number);
  return new Date(Date.UTC(a, mm - 2, 15)).toISOString().slice(0, 7);
}

export function filtraCarteira(linhas, ver) {
  if (ver === 'pendentes') return linhas.filter((l) => l.situacao === 'pendente' || l.situacao === 'erro');
  if (ver === 'prontas') return linhas.filter((l) => l.situacao === 'pronto');
  if (ver === 'fechadas') return linhas.filter((l) => l.situacao === 'fechado');
  return linhas;
}

export function contaCarteira(linhas) {
  const c = { total: linhas.length, pendente: 0, pronto: 0, aberto: 0, fechado: 0, erro: 0, receita: 0 };
  for (const l of linhas) { c[l.situacao]++; c.receita = cent(c.receita + (l.receita ?? 0)); }
  return c;
}

/** O nome de arquivo de uma empresa no ZIP (sem acento, sem barra). */
export const nomeDeArquivo = (t) => String(t ?? 'empresa').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 60) || 'empresa';

const celula = (v) => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return String(v).replace('.', ',');
  const s = String(v);
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** A carteira em CSV (";" e UTF-8 com BOM, como o resto do pacote). */
export function csvDaCarteira(linhas, chave) {
  const cab = ['Empresa', 'CNPJ/CPF', 'Regime', 'Mês', 'Situação', 'Receita do mês', 'Resultado', 'DAS estimado', 'Pendências', 'Itens do checklist', 'O que falta'];
  const corpo = linhas.map((l) => [l.empresa, l.cnpj ?? '', REGIMES[l.regime] ?? l.regime ?? '', chave, SITUACOES[l.situacao]?.rotulo ?? l.situacao,
    l.receita ?? null, l.resultado ?? null, l.das ?? null, l.pendencias ?? 0, l.checklistPendentes ?? 0, (l.falta ?? []).join(' | ')]);
  return `﻿${[cab, ...corpo].map((r) => r.map(celula).join(';')).join('\r\n')}\r\n`;
}

async function emLotes(itens, n, fn) {
  const out = new Array(itens.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, itens.length) }, async () => {
    while (i < itens.length) { const k = i++; out[k] = await fn(itens[k]); }
  }));
  return out;
}

// ------------------------------------------------------------------ o lado da empresa

const codigoLimpo = (c) => String(c ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

/** O escritório de um código (parceiro contador ativo), ou null. */
export async function escritorioPorCodigo(codigo) {
  const c = codigoLimpo(codigo);
  if (!/^[A-Z0-9]{4,12}$/.test(c)) return null;
  return (await consulta(`SELECT id, nome, codigo, email, telefone FROM parceiro WHERE codigo = $1 AND ativo AND tipo = 'contador'`, [c])).rows[0] ?? null;
}

/** O escritório conectado à empresa (pelo código), ou null. */
export async function escritorioDaEmpresa(casaId) {
  return (await consulta(
    `SELECT p.id, p.nome, p.codigo, p.email, p.telefone, ce.conectado_em
       FROM contador_empresa ce JOIN parceiro p ON p.id = ce.parceiro_id
      WHERE ce.casa_id = $1 AND ce.revogado_em IS NULL`, [casaId])).rows[0] ?? null;
}

/** A empresa conecta o escritório pelo código. Troca o anterior, se havia. */
export async function conectaEscritorio(casaId, codigo, { pessoaId = null } = {}) {
  const esc = await escritorioPorCodigo(codigo);
  if (!esc) return { erro: 'Não achei um escritório de contabilidade com esse código. Confira com o seu contador.' };
  const r = await transacao(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 733))', [casaId]);
    const atual = (await c.query('SELECT id, parceiro_id FROM contador_empresa WHERE casa_id = $1 AND revogado_em IS NULL', [casaId])).rows[0];
    if (atual?.parceiro_id === esc.id) return { ja: true };
    if (atual) {
      await c.query('UPDATE contador_empresa SET revogado_em = now(), revogado_por = $2 WHERE id = $1', [atual.id, pessoaId]);
      await c.query('UPDATE acesso_contador SET revogado_em = now() WHERE casa_id = $1 AND parceiro_id = $2 AND revogado_em IS NULL', [casaId, atual.parceiro_id]);
    }
    await c.query('INSERT INTO contador_empresa (parceiro_id, casa_id, conectado_por) VALUES ($1, $2, $3)', [esc.id, casaId, pessoaId]);
    return { trocou: !!atual };
  });
  if (!r.ja) await audita(casaId, { pessoaId, entidade: 'contador', entidadeId: esc.id, acao: 'conectar', depois: { escritorio: esc.nome, codigo: esc.codigo } });
  return { ok: true, escritorio: esc, ...r };
}

/** A empresa desconecta o escritório: ele some do painel e os acessos abertos caem. */
export async function desconectaEscritorio(casaId, { pessoaId = null } = {}) {
  const r = (await consulta(
    `UPDATE contador_empresa ce SET revogado_em = now(), revogado_por = $2 FROM parceiro p
      WHERE ce.casa_id = $1 AND ce.revogado_em IS NULL AND p.id = ce.parceiro_id RETURNING ce.parceiro_id, p.nome`, [casaId, pessoaId])).rows[0];
  if (!r) return { ok: false };
  // quem trouxe e tem a permissão (parceiro_ve_contador) continua com o acesso dele
  await consulta(
    `UPDATE acesso_contador a SET revogado_em = now() WHERE a.casa_id = $1 AND a.parceiro_id = $2 AND a.revogado_em IS NULL
        AND NOT EXISTS (SELECT 1 FROM casa c WHERE c.id = $1 AND c.parceiro_id = $2 AND c.parceiro_ve_contador)`, [casaId, r.parceiro_id]);
  await audita(casaId, { pessoaId, entidade: 'contador', entidadeId: r.parceiro_id, acao: 'desconectar', antes: { escritorio: r.nome } });
  return { ok: true };
}

// ------------------------------------------------------------------ o lado do escritório

const VISIVEIS = `
  SELECT c.id, COALESCE(c.negocio_nome, c.nome) AS empresa, c.cnpj,
         CASE WHEN ce.id IS NOT NULL THEN 'conectou' ELSE 'trouxe' END AS origem
    FROM casa c
    JOIN parceiro p ON p.id = $1 AND p.tipo = 'contador' AND p.ativo
    LEFT JOIN contador_empresa ce ON ce.casa_id = c.id AND ce.parceiro_id = p.id AND ce.revogado_em IS NULL
   WHERE (ce.id IS NOT NULL OR (c.parceiro_id = p.id AND c.parceiro_ve_contador))`;

/** As empresas que o escritório vê. */
export async function empresasDoEscritorio(parceiroId) {
  return (await consulta(`${VISIVEIS} ORDER BY 2`, [parceiroId])).rows;
}

/** O escritório pode ver esta empresa? */
export async function escritorioVe(parceiroId, casaId) {
  return (await consulta(`${VISIVEIS} AND c.id = $2`, [parceiroId, casaId])).rowCount > 0;
}

/** Uma empresa no mês: a situação e os números da linha do painel. */
async function linhaDaEmpresa(e, chave, hoje) {
  try {
    const [f, checklist, fechado] = await Promise.all([fechamentoDoMes(e.id, chave), checklistDoMes(e.id, chave), mesEstaFechado(e.id, chave)]);
    const altas = f.pendencias.filter((p) => p.nivel === 'alto').length;
    const falta = [...checklist.itens.filter((i) => i.n > 0).map((i) => `${i.rotulo} (${i.n})`), ...f.pendencias.map((p) => p.titulo)];
    return {
      ...e, regime: f.cfg.regime, receita: cent(f.receitas.total), resultado: cent(f.resultado),
      das: f.simples ? cent(f.simples.dasEstimado) : null, pendencias: f.pendencias.length, altas,
      checklistPendentes: checklist.pendentes, falta, fechado,
      situacao: situacaoDaEmpresa({ fechado, chave, hoje, checklistPendentes: checklist.pendentes, altas }),
    };
  } catch (err) {
    console.error(`painel do contador (${e.id}):`, err.message);
    return { ...e, situacao: 'erro', falta: [], pendencias: 0, checklistPendentes: 0 };
  }
}

/** O painel do mês: todas as empresas, das que pedem atenção para as fechadas. */
export async function carteiraDoMes(parceiroId, chave, hoje) {
  const empresas = await empresasDoEscritorio(parceiroId);
  const linhas = await emLotes(empresas, AO_MESMO_TEMPO, (e) => linhaDaEmpresa(e, chave, hoje));
  return linhas.sort((a, b) => SITUACOES[a.situacao].ordem - SITUACOES[b.situacao].ordem || a.empresa.localeCompare(b.empresa, 'pt-BR'));
}

/**
 * Fecha o mês de todas as empresas prontas (de novo conferidas aqui, não na
 * tela). As outras ficam como estão. Devolve { fechadas, puladas }.
 */
export async function fechaProntas(parceiroId, chave, hoje) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(chave ?? '')) || chave >= hoje.slice(0, 7)) return { erro: 'Só dá para fechar um mês que já terminou.' };
  const linhas = await carteiraDoMes(parceiroId, chave, hoje);
  const fechadas = [];
  for (const l of linhas.filter((x) => x.situacao === 'pronto')) {
    const r = await fechaMes(l.id, chave, hoje, { porContador: true, canal: 'contador' });
    if (r.ok) fechadas.push(l.empresa);
  }
  return { ok: true, fechadas, puladas: linhas.length - fechadas.length };
}

/** O pacote de uma empresa (só se o escritório a vê). */
export async function pacoteDaEmpresa(parceiroId, casaId, chave, hoje) {
  if (!await escritorioVe(parceiroId, casaId)) return null;
  const e = (await consulta('SELECT COALESCE(negocio_nome, nome) AS empresa FROM casa WHERE id = $1', [casaId])).rows[0];
  return { ...(await pacoteDoMes(casaId, chave, hoje)), empresa: e?.empresa ?? 'empresa' };
}

/**
 * Os pacotes de todas as empresas num ZIP só: um ZIP por empresa dentro, e a
 * carteira em CSV na frente. Uma empresa que falha não derruba as outras.
 */
export async function pacotesDoMes(parceiroId, chave, hoje) {
  const linhas = await carteiraDoMes(parceiroId, chave, hoje);
  const arquivos = [{ nome: `00-carteira-${chave}.csv`, dados: csvDaCarteira(linhas, chave) }];
  const usados = new Set();
  const falharam = [];
  for (const l of linhas.slice(0, MAXIMO_NO_ZIP)) {
    let nome = `${nomeDeArquivo(l.empresa)}-${chave}`;
    for (let i = 2; usados.has(nome); i++) nome = `${nomeDeArquivo(l.empresa)}-${i}-${chave}`;
    usados.add(nome);
    try {
      arquivos.push({ nome: `${nome}.zip`, dados: (await pacoteDoMes(l.id, chave, hoje)).zip });
    } catch (err) {
      console.error(`pacote em lote (${l.id}):`, err.message);
      falharam.push(l.empresa);
    }
  }
  const sobra = linhas.length - Math.min(linhas.length, MAXIMO_NO_ZIP);
  if (falharam.length || sobra) {
    arquivos.push({ nome: 'LEIA-ME.txt', dados: `﻿${[
      falharam.length ? `Não deu para gerar o pacote de: ${falharam.join(', ')}. Baixe estas uma a uma no painel.` : '',
      sobra ? `O ZIP leva até ${MAXIMO_NO_ZIP} empresas; ${sobra} ficaram de fora. Baixe estas uma a uma no painel.` : '',
    ].filter(Boolean).join('\r\n')}\r\n` });
  }
  return { zip: zip(arquivos), empresas: linhas.length, falharam, sobra };
}
