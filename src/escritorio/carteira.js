/**
 * A carteira do escritório: as regras PURAS (sem banco e sem dado de empresa)
 * de situação, filtro, contagem, nome de arquivo e CSV. Quem lê o dado de
 * cada empresa é dados.js; aqui só se arruma o que ele devolveu.
 *
 * O CSV neutraliza fórmula: texto que começa com = + - @ (ou tab/CR) ganha um
 * apóstrofo na frente, porque o nome de uma empresa é digitado por ela e o
 * escritório abre o arquivo no Excel (achado M3 da revisão de segurança).
 */
import { REGIMES } from '../contabil/regras.js';
import { celulaCsv } from '../planilha.js';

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

/** Das que pedem atenção para as fechadas, e pelo nome. */
export const ordenaCarteira = (linhas) => [...linhas].sort((a, b) => SITUACOES[a.situacao].ordem - SITUACOES[b.situacao].ordem || String(a.empresa).localeCompare(String(b.empresa), 'pt-BR'));

/** O nome de arquivo de uma empresa no ZIP (sem acento, sem barra). */
export const nomeDeArquivo = (t) => String(t ?? 'empresa').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 60) || 'empresa';

/** A carteira em CSV (";" e UTF-8 com BOM, como o resto do pacote), com as fórmulas neutralizadas. */
export function csvDaCarteira(linhas, chave) {
  const cab = ['Empresa', 'CNPJ/CPF', 'Regime', 'Mês', 'Situação', 'Receita do mês', 'Resultado', 'DAS estimado', 'Pendências', 'Itens do checklist', 'O que falta',
    'Limite do regime', 'Pedidos de documento em aberto'];
  const corpo = linhas.map((l) => [l.empresa, l.cnpj ?? '', REGIMES[l.regime] ?? l.regime ?? '', chave, SITUACOES[l.situacao]?.rotulo ?? l.situacao,
    l.receita ?? null, l.resultado ?? null, l.das ?? null, l.pendencias ?? 0, l.checklistPendentes ?? 0, (l.falta ?? []).join(' | '),
    l.alerta?.texto ?? '', (l.pedidosAbertos ?? 0) + (l.pedidosRespondidos ?? 0)]);
  return `﻿${[cab, ...corpo].map((r) => r.map(celulaCsv).join(';')).join('\r\n')}\r\n`;
}
