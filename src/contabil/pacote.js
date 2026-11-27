/**
 * O pacote do mês para o contador: um ZIP com tudo o que ele pede, no formato
 * que ele usa (Excel para ler, CSV para importar no sistema contábil).
 *
 *   LEIA-ME.txt                 o que é cada arquivo, o regime, as pendências
 *   01-resumo                   receita por natureza, despesas, resultado
 *   02-receitas                 cada venda: cliente, CPF/CNPJ, natureza, nota
 *   03-despesas                 cada saída: categoria, fornecedor, CNPJ/CPF
 *   04-livro-caixa              o extrato do mês com saldo (regime de caixa)
 *   05-contas-em-aberto         a receber e a pagar no fim do mês
 *   06-lancamentos-contabeis    partidas dobradas: conta débito, conta crédito (mapa.js)
 *   07-plano-de-contas          o plano usado (referencial ou o do contador)
 *   notas/                      XMLs das notas emitidas (quando há o módulo fiscal)
 *   relatorio-mensal-MEI.html   (MEI) o relatório obrigatório, pronto para imprimir
 *
 * Os números saem de apuracao.js — os MESMOS da tela. Duas contas diferentes
 * para a mesma pergunta é o que faz o contador desconfiar do sistema.
 */
import { consulta } from '../banco.js';
import { zip } from '../fiscal/zip.js';
import { arquivosDasNotas } from '../fiscal/notas.js';
import { extratoDoMes, mesDe } from '../financeiro.js';
import { col, csvDaTabela, xlsxDaTabela } from '../planilha.js';
import { documentoBonito } from '../empresa.js';
import { fechamentoDoMes, NATUREZAS } from './apuracao.js';
import { REGIMES, FONTES } from './regras.js';
import { relatorioMensalMei } from '../html-contador.js';
import { mapaDaCasa, lancamentosContabeis, PLANO_REFERENCIAL, rotuloDaChave } from './mapa.js';
import { arquivosDosSistemas, avisosDaExportacao } from './exportacao.js';
import { arquivosDasEntradas, conferenciaDoMes, textoDaConferencia } from './fiscal-pacote.js';

/** As vendas confirmadas do mês sem nota emitida: { n, total } (para a conferência fiscal). */
export function vendasSemNotaDe(f) {
  const sem = (f?.vendas ?? []).filter((v) => !v.comNota);
  return { n: sem.length, total: Math.round(sem.reduce((s, v) => s + Number(v.total ?? 0), 0) * 100) / 100 };
}

const tipoDoc = { pj: 'Empresa (CNPJ)', pf: 'Pessoa física (CPF)', sem: 'Sem documento' };

async function tabelas(casaId, chave, hoje) {
  const f = await fechamentoDoMes(casaId, chave);
  const ext = await extratoDoMes(casaId, mesDe(chave, hoje), hoje);
  const abertas = (await consulta(
    `SELECT m.tipo, m.data_caixa::text AS vencimento, (m.valor - m.valor_baixado)::float AS aberto, m.categoria,
            COALESCE(cl.nome, fo.nome) AS quem, COALESCE(cl.documento, fo.documento) AS documento
       FROM movimento m LEFT JOIN cliente cl ON cl.id = m.cliente_id LEFT JOIN fornecedor fo ON fo.id = m.fornecedor_id
      WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.situacao = 'pendente'
        AND m.tipo IN ('entrada', 'saida') AND m.data_fato <= $2::date
      ORDER BY m.tipo, m.data_caixa`, [casaId, f.mes.ate])).rows;

  const resumo = {
    titulo: `Resumo de ${chave}`,
    colunas: [col('Item'), col('Valor', 'r')],
    linhas: [
      ['Vendas do mês (pela data da venda)', f.receitas.bruta ?? f.receitas.total],
      ['(−) Devoluções de venda (pela data da devolução)', f.receitas.devolucoes ?? 0],
      ['Receita bruta do mês (vendas − devoluções)', f.receitas.total],
      ...Object.entries(f.receitas.porNatureza).map(([k, v]) => [`   ${NATUREZAS[k] ?? k}`, v]),
      ['   com nota fiscal emitida', f.receitas.comNotaTotal],
      ['   vendas para empresas (CNPJ)', f.receitas.porCliente.pj],
      ['Despesas do mês (pela data do gasto)', f.totalDespesas],
      ...Object.entries(f.porCategoria).map(([k, v]) => [`   ${k}`, v]),
      ['Resultado (o mesmo do painel; pró-labore à parte)', f.resultado],
      ['Dinheiro que entrou no mês (caixa)', f.caixa.entrou],
      ['Dinheiro que saiu no mês (caixa)', f.caixa.saiu],
      ['Pró-labore pago no mês', f.caixa.prolabore],
      ['A receber em aberto no fim do mês', f.aberto.receber.valor],
      ['A pagar em aberto no fim do mês', f.aberto.pagar.valor],
      ['Folha informada (salários de quem está ativo)', f.folha.total],
    ],
  };
  const receitas = {
    titulo: `Receitas de ${chave}`,
    colunas: [col('Venda', 'n'), col('Data', 'd'), col('Cliente'), col('CPF/CNPJ'), col('Tipo de cliente'), col('Natureza'), col('Forma'), col('Nota fiscal'), col('Valor', 'r', true)],
    linhas: f.vendas.map((v) => [v.numero, v.data, v.cliente ?? 'Balcão', documentoBonito(v.documento) ?? '', tipoDoc[v.tipoCliente],
      Object.keys(v.porNatureza).map((k) => NATUREZAS[k] ?? k).join(' + '), v.forma ?? '', v.comNota ? 'emitida' : 'não', v.total]),
  };
  const despesas = {
    titulo: `Despesas de ${chave}`,
    colunas: [col('Data', 'd'), col('Categoria'), col('Fornecedor'), col('CNPJ/CPF'), col('Situação'), col('Valor', 'r', true)],
    linhas: f.despesas.map((d) => [d.data, d.rotulo, d.fornecedor ?? '', documentoBonito(d.documento) ?? '', d.situacao === 'baixado' ? 'paga' : 'a pagar', d.valor]),
  };
  const livro = {
    titulo: `Livro-caixa de ${chave}`,
    colunas: [col('Data', 'd'), col('Histórico'), col('Categoria'), col('Cliente/Fornecedor'), col('Entrada', 'r', true), col('Saída', 'r', true), col('Saldo', 'r')],
    linhas: [
      ['', 'Saldo de abertura', '', '', null, null, ext.abertura],
      ...ext.linhas.map((l) => [l.quando, l.descricao ?? (l.venda ? `Venda nº ${l.venda}` : l.categoria), l.categoria, l.quem ?? '',
        l.tipo === 'entrada' ? l.pago : null, l.tipo === 'saida' ? l.pago : null, l.saldo]),
    ],
  };
  const abertasT = {
    titulo: `Contas em aberto em ${f.mes.ate}`,
    colunas: [col('Tipo'), col('Vencimento', 'd'), col('Cliente/Fornecedor'), col('CPF/CNPJ'), col('Em aberto', 'r', true)],
    linhas: abertas.map((a) => [a.tipo === 'entrada' ? 'A receber' : 'A pagar', a.vencimento, a.quem ?? '', documentoBonito(a.documento) ?? '', Math.round(a.aberto * 100) / 100]),
  };
  // o mapa de contas (mapa.js): cada lançamento com a conta débito e a crédito,
  // no plano do contador (o que ele trocou) ou no referencial
  const mapa = await mapaDaCasa(casaId);
  const partidas = await lancamentosContabeis(casaId, f.mes.de, f.mes.ate, mapa);
  const lancamentos = {
    titulo: `Lançamentos contábeis de ${chave}`,
    colunas: [col('Data', 'd'), col('Conta débito'), col('Nome da conta débito'), col('Conta crédito'), col('Nome da conta crédito'), col('Valor', 'r', true), col('Histórico'), col('CPF/CNPJ')],
    linhas: partidas.map((l) => [l.data, l.debito, l.nomeDebito, l.credito, l.nomeCredito, l.valor, l.historico, documentoBonito(l.documento) ?? '']),
  };
  const plano = {
    titulo: 'Plano de contas usado',
    colunas: [col('Conta'), col('Nome'), col('Grupo'), col('Categoria do Zappy'), col('Origem')],
    linhas: PLANO_REFERENCIAL.map((p) => [mapa[p.chave].conta, mapa[p.chave].nome, p.grupo, rotuloDaChave(p.chave), mapa[p.chave].mudou ? 'trocada pelo contador' : 'referencial']),
  };
  return { f, partidas, tabelas: [['01-resumo', resumo], ['02-receitas', receitas], ['03-despesas', despesas], ['04-livro-caixa', livro], ['05-contas-em-aberto', abertasT],
    ['06-lancamentos-contabeis', lancamentos], ['07-plano-de-contas', plano]] };
}

function leiaMe(f, empresa, notas, avisosDominio = []) {
  const linhas = [
    `PACOTE DO CONTADOR — ${f.mes.chave}`,
    `Empresa: ${empresa?.negocio_nome ?? ''}${empresa?.cnpj ? ` · ${documentoBonito(empresa.cnpj)}` : ''}`,
    `Regime informado: ${REGIMES[f.cfg.regime]}${f.cfg.regime_tributario ? '' : ' (deduzido do cadastro — confirmar)'}`,
    `Gerado pelo Zappy Core em ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`,
    '',
    'CONTEÚDO (cada tabela em .xlsx para ler e .csv para importar — separador ";", UTF-8)',
    '  01-resumo            receita por natureza, despesas por categoria, resultado, caixa',
    '  02-receitas          cada venda: cliente, CPF/CNPJ, natureza (revenda/indústria/serviço), nota',
    '  03-despesas          cada saída: categoria, fornecedor e CNPJ/CPF',
    '  04-livro-caixa       extrato do mês com saldo (regime de caixa)',
    '  05-contas-em-aberto  a receber e a pagar no fim do mês',
    '  06-lancamentos-contabeis  cada lançamento com conta débito e conta crédito, pronto para importar',
    '  07-plano-de-contas   o plano usado nos lançamentos (o referencial, ou o que você trocou no link)',
    notas ? `  notas/               XMLs de ${notas} nota(s) fiscal(is) do mês (produção)` : '  (sem notas fiscais emitidas pelo sistema neste mês)',
    '  notas/entradas/      XMLs das notas de compra do mês; notas/notas-de-entrada.csv é a lista',
    '  notas/CONFERENCIA.txt  numeração com falha, contingência, denegadas, vendas sem nota',
    '  sistemas-contabeis/  os lançamentos (06) prontos para importar: Domínio (leiaute com separador),',
    '                       Alterdata (importação personalizada em texto) e CSV genérico (Questor, Contmatic, Prosoft, SCI)',
    ...avisosDominio.map((a) => `                       atenção: ${a}`),
    f.cfg.regime === 'mei' ? '  relatorio-mensal-MEI.html  Relatório Mensal das Receitas Brutas (Res. CGSN 140/2018) — imprimir e guardar' : '',
    '',
    'COMO LER',
    '  · Receita bruta = vendas confirmadas pela DATA DA VENDA (competência).',
    '  · Natureza: serviço cadastrado = serviço; produto = revenda ou fabricação (conforme a empresa);',
    '    venda sem item = natureza padrão informada pela empresa.',
    '  · Despesas pela data do gasto; o livro-caixa pela data em que o dinheiro saiu/entrou.',
    '',
    f.pendencias.length ? 'PENDÊNCIAS QUE O SISTEMA ENCONTROU' : 'PENDÊNCIAS: nenhuma encontrada pelo sistema.',
    ...f.pendencias.map((p) => `  · ${p.titulo} — ${p.texto}`),
    '',
    'Números organizados a partir dos lançamentos da empresa. Estimativas de imposto são referência;',
    `a apuração oficial é do contador. Regras: ${Object.values(FONTES).join('; ')}.`,
  ];
  return `${linhas.filter((l) => l !== '').join('\r\n').replace(/\r\n(PENDÊNCIAS|COMO LER|CONTEÚDO)/g, '\r\n\r\n$1')}\r\n`;
}

/** O ZIP do mês. */
export async function pacoteDoMes(casaId, chave, hoje) {
  const empresa = (await consulta('SELECT negocio_nome, cnpj, endereco, telefone, email FROM casa WHERE id = $1', [casaId])).rows[0];
  const { f, partidas, tabelas: ts } = await tabelas(casaId, chave, hoje);
  const arquivos = [];
  for (const [nome, t] of ts) {
    arquivos.push({ nome: `${nome}.csv`, dados: csvDaTabela(t) });
    arquivos.push({ nome: `${nome}.xlsx`, dados: await xlsxDaTabela(t, { empresa }) });
  }
  const notas = await arquivosDasNotas(casaId, chave).catch(() => ({ arquivos: [], quantas: 0 }));
  for (const a of notas.arquivos) arquivos.push({ nome: `notas/${a.nome}`, dados: a.dados });
  // as notas de compra do mês e a conferência fiscal (fiscal-pacote.js): o mesmo do pacote fiscal
  const entradas = await arquivosDasEntradas(casaId, chave).catch(() => ({ arquivos: [], quantas: 0 }));
  for (const a of entradas.arquivos) arquivos.push({ nome: `notas/${a.nome}`, dados: a.dados });
  const conf = await conferenciaDoMes(casaId, chave, { vendasSemNota: vendasSemNotaDe(f) }).catch(() => null);
  if (conf) arquivos.push({ nome: 'notas/CONFERENCIA.txt', dados: `﻿${textoDaConferencia(conf, empresa)}` });
  // os mesmos lançamentos no layout de importação de cada sistema contábil (exportacao.js)
  arquivos.push(...arquivosDosSistemas({ cnpj: empresa?.cnpj, linhas: partidas }));
  if (f.cfg.regime === 'mei') arquivos.push({ nome: 'relatorio-mensal-MEI.html', dados: relatorioMensalMei({ empresa, f }) });
  arquivos.push({ nome: 'LEIA-ME.txt', dados: `﻿${leiaMe(f, empresa, notas.quantas, avisosDaExportacao('dominio', partidas))}` });
  return { zip: zip(arquivos), arquivos: arquivos.map((a) => a.nome), f };
}
