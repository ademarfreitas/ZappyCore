/**
 * Os direitos de quem usa (LGPD, art. 18), pelo próprio WhatsApp.
 *
 *   · aceite dos termos — portão: nada é gravado antes dele
 *   · "apagar meus dados" — apaga DE VERDADE, com confirmação digitada
 *   · "exportar meus dados" — um arquivo com tudo (acesso e portabilidade)
 *   · "privacidade" — o canal de contato, com prazo de resposta
 */
import { consulta, transacao } from './banco.js';
import { VERSAO_TERMOS } from './juridico.js';
import { decifra } from './cifra.js';

const final4 = (tel) => String(tel ?? '').replace(/\D/g, '').slice(-4) || '????';
const prazo15 = () => new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);

// ------------------------------------------------------------------ aceite

/** true quando esta pessoa ainda não aceitou a versão atual. */
export async function precisaAceite(telefone) {
  const r = await consulta('SELECT termos_versao FROM pessoa WHERE telefone = $1', [telefone]);
  if (!r.rowCount) return false; // ainda não tem conta: o aceite vem no cadastro
  return r.rows[0].termos_versao !== VERSAO_TERMOS;
}

/** Grava o aceite na pessoa e na casa (a casa guarda o último aceite do titular). */
export async function registraAceite(telefone) {
  await transacao(async (c) => {
    const p = (await c.query(
      `UPDATE pessoa SET termos_versao = $2, termos_em = now() WHERE telefone = $1 RETURNING casa_id, papel`,
      [telefone, VERSAO_TERMOS])).rows[0];
    if (p?.papel === 'titular') {
      await c.query('UPDATE casa SET termos_versao = $2, termos_em = now() WHERE id = $1', [p.casa_id, VERSAO_TERMOS]);
    }
  });
}

// ---------------------------------------------------------------- exclusão

/**
 * Apaga tudo de quem pediu.
 *
 * Titular: a casa inteira (e em cascata tudo que pende dela — lançamentos,
 * clientes, produtos, sessões, links). Membro: só a própria pessoa; a casa é
 * do titular. Some também a conversa e o contador de uso do número.
 *
 * Fica um único registro: que houve um pedido de exclusão, quando, e os 4
 * últimos dígitos — prova de que foi atendido, sem nenhum dado financeiro.
 */
export async function apagaTudo(telefone) {
  return transacao(async (c) => {
    const p = (await c.query('SELECT id, casa_id, papel FROM pessoa WHERE telefone = $1', [telefone])).rows[0];
    let apagou = 'nada';
    if (p?.papel === 'titular') {
      await c.query('DELETE FROM casa WHERE id = $1', [p.casa_id]);
      apagou = 'casa';
    } else if (p) {
      await c.query('DELETE FROM pessoa WHERE id = $1', [p.id]);
      apagou = 'pessoa';
    }
    await c.query('DELETE FROM conversa WHERE telefone = $1', [telefone]);
    await c.query('DELETE FROM uso WHERE telefone = $1', [telefone]);
    await c.query(
      `INSERT INTO solicitacao (telefone_final, tipo, prazo, atendida_em) VALUES ($1, 'exclusao', $2, now())`,
      [final4(telefone), prazo15()]);
    return { apagou };
  });
}

// --------------------------------------------------------------- exportação

/** Tudo da casa, em formato que outro sistema consegue ler (portabilidade). */
export async function exportaTudo(casaId) {
  const q = async (sql) => (await consulta(sql, [casaId])).rows;
  const [casa, pessoas, clientes, fornecedores, produtos, vendas, itens, movimentos, estoque, ops, caixas, caixaOps, pagamentos, vales, devolucoes, devItens, crmClientes, crmEtiquetas, crmNotas, crmOps, crmOpEventos, crmCampanhas, crmEnvios] = await Promise.all([
    q(`SELECT nome, negocio_nome, negocio_tipo, mei, usa_pessoal, caixa_informado, caixa_informado_em,
              termos_versao, termos_em, criada_em FROM casa WHERE id = $1`),
    q('SELECT nome, telefone, papel, termos_versao, termos_em, entrou_em FROM pessoa WHERE casa_id = $1'),
    q('SELECT nome FROM cliente WHERE casa_id = $1 ORDER BY nome'),
    q('SELECT nome FROM fornecedor WHERE casa_id = $1 ORDER BY nome'),
    q(`SELECT nome, tipo, preco, custo, estoque, estoque_minimo, codigo_barras, ativo, criado_em
         FROM produto WHERE casa_id = $1 ORDER BY nome`),
    q(`SELECT v.numero, v.data::text AS data, v.status, v.total, v.custo_total, cl.nome AS cliente
         FROM venda v LEFT JOIN cliente cl ON cl.id = v.cliente_id WHERE v.casa_id = $1 ORDER BY v.numero`),
    q(`SELECT v.numero AS venda, vi.descricao, vi.quantidade, vi.preco_unitario, vi.custo_unitario, vi.total
         FROM venda_item vi JOIN venda v ON v.id = vi.venda_id WHERE vi.casa_id = $1 ORDER BY v.numero`),
    q(`SELECT m.tipo, m.valor, m.valor_baixado, m.data_fato::text AS data, m.data_caixa::text AS vencimento,
              m.situacao, m.bolso, m.categoria, m.parcela_n, m.parcela_total, m.baixado_em::text AS pago_em,
              v.numero AS venda, cl.nome AS cliente, f.nome AS fornecedor,
              m.descricao_cifrada, m.descricao_chave
         FROM movimento m
         LEFT JOIN venda v ON v.id = m.venda_id
         LEFT JOIN cliente cl ON cl.id = m.cliente_id
         LEFT JOIN fornecedor f ON f.id = m.fornecedor_id
        WHERE m.casa_id = $1 AND m.cancelado_em IS NULL
        ORDER BY m.data_fato, m.criado_em`),
    q(`SELECT p.nome AS produto, e.tipo, e.quantidade, e.saldo_depois, e.motivo, e.criado_em
         FROM estoque_movimento e JOIN produto p ON p.id = e.produto_id WHERE e.casa_id = $1 ORDER BY e.criado_em`),
    q(`SELECT criada_em, origem, acao, interpretacao, situacao, desfeita_em, privado_cifrado, privado_chave
         FROM operacao WHERE casa_id = $1 ORDER BY criada_em`),
    // PDV: os turnos do caixa, o que aconteceu neles, como cada venda foi paga, vales e devoluções
    q(`SELECT numero, operador, aberto_em, fechado_em, fundo_troco, contado, esperado, diferenca, observacao
         FROM caixa_sessao WHERE casa_id = $1 ORDER BY aberto_em`),
    q(`SELECT s.numero AS caixa, o.tipo, o.forma, o.valor, o.motivo, o.criado_em
         FROM caixa_operacao o JOIN caixa_sessao s ON s.id = o.sessao_id WHERE o.casa_id = $1 ORDER BY o.criado_em`),
    q(`SELECT v.numero AS venda, p.forma, p.valor, p.recebido, p.troco, p.parcelas, p.bandeira, p.autorizacao, p.taxa, p.liquida_em::text AS liquida_em
         FROM venda_pagamento p JOIN venda v ON v.id = p.venda_id WHERE p.casa_id = $1 ORDER BY v.numero`),
    q(`SELECT vl.codigo, cl.nome AS cliente, vl.valor, vl.saldo, vl.validade::text AS validade, vl.criado_em
         FROM vale vl LEFT JOIN cliente cl ON cl.id = vl.cliente_id WHERE vl.casa_id = $1 ORDER BY vl.criado_em`),
    q(`SELECT d.numero, v.numero AS venda, d.valor, d.reembolso, d.motivo, d.aprovado_por, d.criado_em
         FROM devolucao d LEFT JOIN venda v ON v.id = d.venda_id WHERE d.casa_id = $1 ORDER BY d.numero`),
    q(`SELECT d.numero AS devolucao, i.descricao, i.quantidade, i.valor
         FROM devolucao_item i JOIN devolucao d ON d.id = i.devolucao_id WHERE i.casa_id = $1 ORDER BY d.numero`),
    // CRM: relacionamento, etiquetas, anotações, funil e campanhas
    q(`SELECT nome, aniversario::text AS aniversario, origem, ofertas_aceite_em, ofertas_origem, proximo_contato::text AS proximo_contato, proximo_passo
         FROM cliente WHERE casa_id = $1 AND (aniversario IS NOT NULL OR origem IS NOT NULL OR ofertas_aceite_em IS NOT NULL OR proximo_contato IS NOT NULL) ORDER BY nome`),
    q(`SELECT c.nome AS cliente, e.etiqueta, e.criado_em FROM cliente_etiqueta e JOIN cliente c ON c.id = e.cliente_id WHERE e.casa_id = $1 ORDER BY c.nome, e.etiqueta`),
    q(`SELECT c.nome AS cliente, n.texto, p.nome AS autor, n.criado_em FROM cliente_nota n JOIN cliente c ON c.id = n.cliente_id
         LEFT JOIN pessoa p ON p.id = n.pessoa_id WHERE n.casa_id = $1 ORDER BY n.criado_em`),
    q(`SELECT o.numero, COALESCE(c.nome, o.contato_nome) AS contato, o.contato_tel, o.titulo, o.valor, o.etapa, o.origem, o.proxima_acao,
              o.proxima_data::text AS proxima_data, o.motivo_perda, o.motivo_texto, o.criado_em, o.fechado_em
         FROM oportunidade o LEFT JOIN cliente c ON c.id = o.cliente_id WHERE o.casa_id = $1 ORDER BY o.numero`),
    q(`SELECT o.numero AS oportunidade, e.de, e.para, e.texto, e.criado_em FROM oportunidade_evento e JOIN oportunidade o ON o.id = e.oportunidade_id
        WHERE e.casa_id = $1 ORDER BY e.criado_em`),
    q(`SELECT numero, nome, tipo, filtro, mensagem, criado_em FROM campanha WHERE casa_id = $1 ORDER BY numero`),
    q(`SELECT cp.numero AS campanha, c.nome AS cliente, e.enviado_em FROM campanha_envio e JOIN campanha cp ON cp.id = e.campanha_id
         JOIN cliente c ON c.id = e.cliente_id WHERE e.casa_id = $1 ORDER BY e.enviado_em`),
  ]);
  // a descrição sai legível: o arquivo é da própria pessoa
  const lancamentos = movimentos.map(({ descricao_cifrada: dc, descricao_chave: dk, ...m }) =>
    ({ ...m, descricao: dc ? decifra(dc, dk) : null }));
  return {
    formato: 'exportacao-v1',
    gerado_em: new Date().toISOString(),
    conta: casa[0] ?? null,
    pessoas, clientes, fornecedores, produtos, vendas, itens_de_venda: itens,
    lancamentos, movimentos_de_estoque: estoque,
    pdv: { caixas, operacoes_do_caixa: caixaOps, pagamentos_das_vendas: pagamentos, vales_troca: vales, devolucoes, itens_devolvidos: devItens },
    crm: { relacionamento: crmClientes, etiquetas: crmEtiquetas, anotacoes: crmNotas, oportunidades: crmOps, historico_das_oportunidades: crmOpEventos, campanhas: crmCampanhas, envios_de_campanha: crmEnvios },
    // o diário: o que você mandou e como foi entendido
    historico: ops.map(({ privado_cifrado: pc, privado_chave: pk, ...o }) => {
      let privado = {};
      try { privado = pc ? JSON.parse(decifra(pc, pk) ?? '{}') : {}; } catch { /* chave antiga removida */ }
      return { ...o, mensagem: privado.mensagem ?? null };
    }),
  };
}

// ----------------------------------------------------------------- contato

/**
 * Contato: guarda o número inteiro, porque sem ele não dá para responder.
 * Exportação é atendida na hora (o link sai junto): fica registrada como
 * atendida, e aí o número inteiro não é necessário.
 */
export async function abreSolicitacao(telefone, tipo, texto = null) {
  const atendida = tipo === 'exportacao';
  const r = await consulta(
    `INSERT INTO solicitacao (telefone_final, telefone, tipo, texto, prazo, atendida_em)
     VALUES ($1, $2, $3, $4, $5, CASE WHEN $6 THEN now() END) RETURNING prazo::text`,
    [final4(telefone), tipo === 'contato' ? telefone : null, tipo,
      tipo === 'contato' ? String(texto ?? '').slice(0, 1000) : null, prazo15(), atendida]);
  return r.rows[0].prazo;
}
