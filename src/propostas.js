/**
 * Orçamentos (tabela `proposta`) e faturas: o ciclo do serviço.
 *
 *   rascunho → enviado → aprovado  → vira VENDA (contas a receber, estoque,
 *                      ↘ recusado     Histórico — o mesmo caminho da venda)
 *   (expirado = validade vencida, calculado na leitura, nunca gravado)
 *
 * Nada aqui mexe em dinheiro antes da aprovação: orçamento não gera conta a
 * receber, não baixa estoque e não aparece em relatório nenhum. Na aprovação,
 * a venda nasce numa transação só — ou nasce inteira, ou não nasce.
 *
 * A fatura é a conta a receber com cara de documento: link público com os
 * itens, o vencimento e o Pix. A baixa é o "Receber" de sempre.
 */
import { createHash, randomBytes } from 'node:crypto';
import { consulta, transacao, semAcentoSql } from './banco.js';
import { numeroDito } from './importar.js';
import { parcelas as divideEmParcelas } from './negocio.js';
import { achaProduto, baixaNaVenda, EstoqueInsuficiente } from './estoque.js';
import { marcaOperacao } from './operacoes.js';
import { cadastraNome, carteiraPadrao } from './registro.js';
import { MAX_PARCELAS_VENDA } from './numero.js';
import { creditoDoCliente, podeVenderAPrazo } from './credito.js';
import { proximoNumeroDeVenda } from './numero-venda.js';

export const FORMAS_ORCAMENTO = [
  ['vista', 'À vista'],
  ['prazo', 'A prazo'],
  ['parcelado', 'Parcelado'],
];
export const MAX_ITENS = 30;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cent = (v) => Math.round(Number(v) * 100) / 100;
const n = (v) => Number(v ?? 0);
const dataValida = (t) => /^\d{4}-\d{2}-\d{2}$/.test(String(t ?? '')) && !Number.isNaN(Date.parse(`${t}T12:00:00Z`));
const soma = (iso, d) => new Date(Date.parse(`${iso}T12:00:00Z`) + d * 86400000).toISOString().slice(0, 10);

/** A situação que a tela mostra: o status gravado, mais o "expirado" calculado. */
export function situacaoDa(p, hoje) {
  if (['rascunho', 'enviado'].includes(p.status) && p.validade < hoje) return 'expirado';
  return p.status;
}
export const ROTULO_SITUACAO = {
  rascunho: 'rascunho', enviado: 'aguardando o cliente', aprovado: 'aprovado',
  recusado: 'recusado', cancelado: 'cancelado', expirado: 'expirado',
};

/**
 * O formulário. Os itens chegam como listas paralelas (item_descricao,
 * item_qtd, item_preco); linha toda em branco é ignorada, linha pela metade é
 * erro. Devolve TODOS os erros de uma vez.
 */
export function validaProposta(campos, hoje, { vendedores = null } = {}) {
  const erros = {};
  const um = (k) => String(campos.get?.(k) ?? campos[k] ?? '').replace(/\s+/g, ' ').trim();
  const lista = (k) => (campos.getAll ? campos.getAll(k) : [].concat(campos[k] ?? [])).map((x) => String(x ?? '').replace(/\s+/g, ' ').trim());
  const cliente = um('cliente').slice(0, 80);
  if (!cliente) erros.cliente = 'Para quem é o orçamento?';

  const desc = lista('item_descricao'), qtds = lista('item_qtd'), precos = lista('item_preco');
  const itens = [];
  const errosItens = [];
  for (let i = 0; i < Math.max(desc.length, qtds.length, precos.length); i++) {
    const d = desc[i] ?? '', q = qtds[i] ?? '', p = precos[i] ?? '';
    if (!d && !p && (!q || q === '1')) continue;
    const quantidade = q ? numeroDito(q) : 1;
    const preco = numeroDito(p);
    const problema = !d ? 'falta a descrição'
      : !(quantidade > 0) ? 'quantidade precisa ser maior que zero'
        : preco === undefined || preco === null || preco < 0 ? 'falta o preço' : null;
    if (problema) { errosItens.push(`Linha ${i + 1}: ${problema}.`); continue; }
    itens.push({ descricao: d.slice(0, 200), quantidade, preco: cent(preco) });
  }
  if (errosItens.length) erros.itens = errosItens.join(' ');
  else if (!itens.length) erros.itens = 'Coloque pelo menos um serviço ou produto.';
  if (itens.length > MAX_ITENS) erros.itens = `No máximo ${MAX_ITENS} itens por orçamento.`;

  const subtotal = cent(itens.reduce((s, x) => s + cent(x.quantidade * x.preco), 0));
  let desconto = 0;
  if (um('desconto')) {
    const d = numeroDito(um('desconto'));
    if (d === undefined || d === null || d < 0) erros.desconto = 'Desconto precisa ser um número. Ex.: 50,00';
    else if (d > subtotal) erros.desconto = 'O desconto não pode passar do total.';
    else desconto = cent(d);
  }
  if (!erros.itens && subtotal - desconto <= 0) erros.itens = 'O total do orçamento precisa ser maior que zero.';
  if (subtotal > 10_000_000) erros.itens = 'Valor alto demais.';

  const validade = um('validade') || soma(hoje, 15);
  if (!dataValida(validade)) erros.validade = 'Data inválida.';
  else if (validade < hoje) erros.validade = 'A validade não pode ser no passado.';
  else if (validade > soma(hoje, 365)) erros.validade = 'Validade de no máximo um ano.';

  const forma = um('forma') || 'vista';
  if (!FORMAS_ORCAMENTO.some(([k]) => k === forma)) erros.forma = 'Escolha a forma de pagamento.';
  let prazo = 0;
  if (um('prazo_dias')) {
    prazo = numeroDito(um('prazo_dias'));
    if (!Number.isInteger(prazo) || prazo < 0 || prazo > 365) erros.prazo_dias = 'Prazo em dias, de 0 a 365.';
  }
  let parcelas = 1;
  if (forma === 'parcelado') {
    parcelas = numeroDito(um('parcelas'));
    if (!Number.isInteger(parcelas) || parcelas < 2 || parcelas > MAX_PARCELAS_VENDA) erros.parcelas = `Escolha de 2 a ${MAX_PARCELAS_VENDA} parcelas.`;
  }
  if (forma === 'prazo' && !prazo) erros.prazo_dias = 'A prazo: em quantos dias depois da aprovação vence?';

  const vendedor = um('vendedor');
  let vendedorId = null;
  if (vendedor) {
    if (vendedores && !vendedores.some((x) => x.id === vendedor)) erros.vendedor = 'Escolha o vendedor na lista.';
    else vendedorId = vendedor;
  }
  const observacao = String(campos.get?.('observacao') ?? campos.observacao ?? '').replace(/\r/g, '').trim().slice(0, 1000) || null;

  if (Object.keys(erros).length) return { ok: false, erros };
  return {
    ok: true,
    dados: { cliente, itens, desconto, subtotal, total: cent(subtotal - desconto), validade, forma, prazo_dias: prazo || 0, parcelas, vendedorId, observacao },
  };
}

/** O cliente pelo nome, como na venda: o que existe; se não existe, cadastra. */
async function clienteDoOrcamento(c, casaId, nome) {
  const ja = (await c.query(
    `SELECT id FROM cliente WHERE casa_id = $1 AND ${semAcentoSql('nome')} = ${semAcentoSql('$2')} ORDER BY criado_em LIMIT 1`,
    [casaId, nome])).rows[0];
  if (ja) return ja.id;
  await cadastraNome(casaId, 'cliente', nome);
  return (await c.query(
    `SELECT id FROM cliente WHERE casa_id = $1 AND ${semAcentoSql('nome')} = ${semAcentoSql('$2')} ORDER BY criado_em LIMIT 1`,
    [casaId, nome])).rows[0].id;
}

async function gravaItens(c, casaId, propostaId, itens) {
  await c.query('DELETE FROM proposta_item WHERE proposta_id = $1 AND casa_id = $2', [propostaId, casaId]);
  let ordem = 0;
  for (const it of itens) {
    // item do catálogo (pelo nome, como na venda): liga ao produto e leva a unidade
    const p = await achaProduto(casaId, it.descricao, c);
    const unidade = p ? (await c.query('SELECT unidade FROM servico_detalhe WHERE produto_id = $1', [p.id])).rows[0]?.unidade ?? null : null;
    await c.query(
      `INSERT INTO proposta_item (proposta_id, casa_id, ordem, produto_id, descricao, unidade, quantidade, preco_unitario)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [propostaId, casaId, ordem++, p?.id ?? null, p?.nome ?? it.descricao, unidade, it.quantidade, it.preco]);
  }
}

/** "+ Novo orçamento". Devolve `{ id, numero }`. */
export async function criaProposta(casaId, d, { pessoaId = null } = {}) {
  return transacao(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 24))', [casaId]);
    const numero = (await c.query('SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM proposta WHERE casa_id = $1', [casaId])).rows[0].n;
    const clienteId = await clienteDoOrcamento(c, casaId, d.cliente);
    const p = (await c.query(
      `INSERT INTO proposta (casa_id, numero, cliente_id, vendedor_id, criado_por, validade, forma, parcelas, prazo_dias, desconto, total, observacao)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
      [casaId, numero, clienteId, d.vendedorId, pessoaId, d.validade, d.forma, d.parcelas, d.prazo_dias, d.desconto, d.total, d.observacao])).rows[0];
    await gravaItens(c, casaId, p.id, d.itens);
    return { id: p.id, numero };
  });
}

/** Editar: só enquanto não foi respondido. */
export async function atualizaProposta(casaId, id, d) {
  return transacao(async (c) => {
    const p = (await c.query('SELECT status FROM proposta WHERE id = $1 AND casa_id = $2 FOR UPDATE', [id, casaId])).rows[0];
    if (!p) return { erro: 'Não achei esse orçamento.' };
    if (!['rascunho', 'enviado'].includes(p.status)) return { erro: 'Orçamento já respondido não se edita. Faça um novo.' };
    const clienteId = await clienteDoOrcamento(c, casaId, d.cliente);
    await c.query(
      `UPDATE proposta SET cliente_id = $3, vendedor_id = $4, validade = $5, forma = $6, parcelas = $7, prazo_dias = $8,
              desconto = $9, total = $10, observacao = $11 WHERE id = $1 AND casa_id = $2`,
      [id, casaId, clienteId, d.vendedorId, d.validade, d.forma, d.parcelas, d.prazo_dias, d.desconto, d.total, d.observacao]);
    await gravaItens(c, casaId, id, d.itens);
    return { id };
  });
}

/** A lista. `vendedorId`: só os dele (o perfil Vendedor vê só os próprios). */
export async function listaPropostas(casaId, hoje, { vendedorId = null } = {}) {
  const r = await consulta(
    `SELECT p.id, p.numero, p.status, p.validade::text AS validade, p.total, p.criado_em::date::text AS criado,
            p.enviado_em, p.respondido_em::date::text AS respondido, cl.nome AS cliente, fu.nome AS vendedor, v.numero AS venda
       FROM proposta p JOIN cliente cl ON cl.id = p.cliente_id
       LEFT JOIN funcionario fu ON fu.id = p.vendedor_id
       LEFT JOIN venda v ON v.id = p.venda_id
      WHERE p.casa_id = $1 AND ($2::uuid IS NULL OR p.vendedor_id = $2::uuid)
      ORDER BY p.numero DESC LIMIT 300`, [casaId, vendedorId]);
  const linhas = r.rows.map((x) => ({
    id: x.id, numero: x.numero, cliente: x.cliente, vendedor: x.vendedor, total: n(x.total),
    validade: x.validade, criado: x.criado, respondido: x.respondido, venda: x.venda,
    situacao: situacaoDa(x, hoje),
  }));
  const conta = (s) => linhas.filter((l) => l.situacao === s);
  const decididos = conta('aprovado').length + conta('recusado').length;
  return {
    linhas,
    total: {
      abertos: conta('enviado').length + conta('rascunho').length,
      valorAberto: cent([...conta('enviado'), ...conta('rascunho')].reduce((s, l) => s + l.total, 0)),
      aprovados: conta('aprovado').length,
      valorAprovado: cent(conta('aprovado').reduce((s, l) => s + l.total, 0)),
      // conversão: dos que o cliente respondeu, quantos aprovou
      conversao: decididos ? Math.round((conta('aprovado').length / decididos) * 100) : null,
      expirados: conta('expirado').length,
    },
  };
}

/** Um orçamento inteiro: cabeçalho, itens, cliente e (se aprovado) as faturas. */
export async function propostaDaCasa(casaId, id) {
  if (!UUID.test(String(id ?? ''))) return null;
  const p = (await consulta(
    `SELECT p.*, p.validade::text AS validade, p.criado_em::date::text AS criado,
            cl.nome AS cliente, cl.telefone AS cliente_telefone, fu.nome AS vendedor, v.numero AS venda_numero
       FROM proposta p JOIN cliente cl ON cl.id = p.cliente_id
       LEFT JOIN funcionario fu ON fu.id = p.vendedor_id
       LEFT JOIN venda v ON v.id = p.venda_id
      WHERE p.id = $1 AND p.casa_id = $2`, [id, casaId])).rows[0];
  if (!p) return null;
  const itens = (await consulta(
    `SELECT descricao, unidade, quantidade, preco_unitario, total, produto_id FROM proposta_item
      WHERE proposta_id = $1 AND casa_id = $2 ORDER BY ordem`, [id, casaId])).rows
    .map((x) => ({ descricao: x.descricao, unidade: x.unidade, quantidade: n(x.quantidade), preco: n(x.preco_unitario), total: n(x.total), produtoId: x.produto_id }));
  const faturas = p.venda_id ? await faturasDaVenda(casaId, p.venda_id) : [];
  return {
    id: p.id, numero: p.numero, status: p.status, validade: p.validade, criado: p.criado,
    clienteId: p.cliente_id, cliente: p.cliente, clienteTelefone: p.cliente_telefone,
    vendedorId: p.vendedor_id, vendedor: p.vendedor,
    forma: p.forma, parcelas: p.parcelas, prazoDias: p.prazo_dias,
    desconto: n(p.desconto), total: n(p.total), subtotal: cent(n(p.total) + n(p.desconto)), observacao: p.observacao,
    enviadoEm: p.enviado_em, respondidoEm: p.respondido_em, respostaNome: p.resposta_nome, motivo: p.motivo,
    vendaId: p.venda_id, vendaNumero: p.venda_numero,
    itens, faturas,
  };
}

/** Os dados no formato do formulário (para editar). */
export function valoresDaProposta(p) {
  const br = (v) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return {
    cliente: p.cliente, validade: p.validade, forma: p.forma, parcelas: String(p.parcelas), prazo_dias: p.prazoDias ? String(p.prazoDias) : '',
    desconto: p.desconto ? br(p.desconto) : '', observacao: p.observacao ?? '', vendedor: p.vendedorId ?? '',
    itens: p.itens.map((i) => ({ descricao: i.descricao, qtd: String(i.quantidade).replace('.', ','), preco: br(i.preco) })),
  };
}

/** Como o pagamento fica, em uma frase ("em 3x, a 1ª em 30 dias"). */
export function textoDaForma(p) {
  const quando = (d) => (d ? `em ${d} ${d === 1 ? 'dia' : 'dias'}` : 'na aprovação');
  if (p.forma === 'parcelado') return `em ${p.parcelas}x, a 1ª ${quando(p.prazoDias ?? p.prazo_dias)}`;
  if (p.forma === 'prazo') return `a prazo, ${quando(p.prazoDias ?? p.prazo_dias)}`;
  return 'à vista, na aprovação';
}

// ------------------------------------------------------------ links públicos

const hashDo = (token) => createHash('sha256').update(String(token)).digest('hex');

/** Um link novo para o documento. O banco guarda só o hash do código. */
export async function geraLink(casaId, tipo, alvoId, dias) {
  const token = randomBytes(24).toString('base64url');
  await consulta(
    `INSERT INTO documento_publico (token_hash, casa_id, tipo, alvo_id, expira_em)
     VALUES ($1, $2, $3, $4, now() + make_interval(days => $5))`, [hashDo(token), casaId, tipo, alvoId, dias]);
  return token;
}

/** O documento do link, se o link existe e não expirou. */
export async function abreLink(token, tipo) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(String(token ?? ''))) return null;
  const r = (await consulta(
    `UPDATE documento_publico SET visto_em = COALESCE(visto_em, now())
      WHERE token_hash = $1 AND tipo = $2 AND expira_em > now()
      RETURNING casa_id, alvo_id`, [hashDo(token), tipo])).rows[0];
  return r ? { casaId: r.casa_id, alvoId: r.alvo_id } : null;
}

/** "Enviar": marca como enviado e devolve o link novo. */
export async function enviaProposta(casaId, id, hoje) {
  const p = (await consulta('SELECT status, validade::text AS validade FROM proposta WHERE id = $1 AND casa_id = $2', [id, casaId])).rows[0];
  if (!p) return { erro: 'Não achei esse orçamento.' };
  if (['recusado', 'cancelado'].includes(p.status)) return { erro: 'Esse orçamento foi encerrado. Faça um novo.' };
  if (p.status === 'rascunho') await consulta("UPDATE proposta SET status = 'enviado', enviado_em = now() WHERE id = $1", [id]);
  // o link vale até 30 dias depois da validade (o cliente ainda consulta o que aprovou)
  const dias = Math.max(1, Math.round((Date.parse(`${p.validade}T12:00:00Z`) - Date.parse(`${hoje}T12:00:00Z`)) / 86400000) + 30);
  return { token: await geraLink(casaId, 'orcamento', id, Math.min(dias, 400)) };
}

// ------------------------------------------------------------ aprovação

/**
 * Aprovado: nasce a venda. Numa transação só — venda com os itens, estoque
 * baixado (só produto; serviço não tem estoque), as contas a receber e o
 * orçamento marcado. É o mesmo desenho da venda do chat, e desfaz pelo mesmo
 * Histórico (a operação marca tudo o que foi criado).
 *
 * `quem`: { nome, ip } quando é o cliente pelo link; o dono também pode
 * aprovar pelo site ("o cliente aprovou por telefone").
 */
export async function aprovaProposta(casaId, id, hoje, { nome = null, ip = null, operacaoId = null, peloDono = false } = {}) {
  try {
    return await transacao(async (c) => {
      const p = (await c.query(
        `SELECT *, validade::text AS validade FROM proposta WHERE id = $1 AND casa_id = $2 FOR UPDATE`, [id, casaId])).rows[0];
      if (!p) return { erro: 'Não achei esse orçamento.' };
      if (p.status === 'aprovado') return { erro: 'Esse orçamento já foi aprovado.', jaAprovado: true };
      if (!['rascunho', 'enviado'].includes(p.status)) return { erro: `Esse orçamento está ${ROTULO_SITUACAO[p.status]}.` };
      if (!peloDono && p.validade < hoje) return { erro: 'Esse orçamento passou da validade. Peça um novo a quem enviou.' };
      const itens = (await c.query(
        `SELECT i.*, pr.nome AS produto_nome, pr.tipo AS produto_tipo, pr.custo AS produto_custo
           FROM proposta_item i LEFT JOIN produto pr ON pr.id = i.produto_id
          WHERE i.proposta_id = $1 AND i.casa_id = $2 ORDER BY i.ordem`, [id, casaId])).rows;
      if (!itens.length) return { erro: 'Orçamento sem itens.' };
      // a aprovação vira conta a receber: o limite de crédito e os atrasos do
      // cliente valem aqui como na venda a prazo (antes, o link pulava a trava)
      if (p.cliente_id) {
        const ok = podeVenderAPrazo(await creditoDoCliente(casaId, p.cliente_id, hoje, c), n(p.total));
        if (!ok.ok) {
          return peloDono
            ? { erro: `Não aprovei: o cliente ${ok.motivo} Aumente o limite na ficha do cliente ou receba antes.`, semCredito: true }
            : { erro: 'Não foi possível aprovar este orçamento pelo link. Fale com quem enviou.', semCredito: true };
        }
      }

      // a mesma trava e a mesma numeração da venda do chat
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))', [casaId]);
      const numero = await proximoNumeroDeVenda(c, casaId);
      const total = n(p.total);
      const venda = (await c.query(
        `INSERT INTO venda (casa_id, numero, cliente_id, data, status, total, custo_total, vendedor_id, desconto, proposta_id)
         VALUES ($1, $2, $3, $4, 'confirmada', $5, 0, $6, $7, $8) RETURNING id`,
        [casaId, numero, p.cliente_id, hoje, total, p.vendedor_id, n(p.desconto), id])).rows[0];

      // o desconto do orçamento se distribui pelos itens, na proporção de cada um:
      // assim a soma dos itens fecha com o total da venda (margem e ABC leem os itens)
      const bruto = itens.reduce((s, i) => s + n(i.total), 0);
      let resta = n(p.desconto), custoTotal = 0;
      for (const [k, i] of itens.entries()) {
        const d = k === itens.length - 1 ? cent(resta) : cent(bruto ? n(p.desconto) * (n(i.total) / bruto) : 0);
        resta = cent(resta - d);
        // o custo do item é o custo médio no momento da aprovação (o da baixa do estoque): é o CMV
        let custo = i.produto_id ? n(i.produto_custo) : 0;
        if (i.produto_id && i.produto_tipo === 'produto') {
          const e = await baixaNaVenda(c, casaId, { produtoId: i.produto_id, quantidade: n(i.quantidade), vendaId: venda.id });
          if (e && !e.servico) custo = n(e.produto.custo);
        }
        custoTotal += custo * n(i.quantidade);
        await c.query(
          `INSERT INTO venda_item (venda_id, casa_id, produto_id, descricao, quantidade, preco_unitario, custo_unitario, desconto)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [venda.id, casaId, i.produto_id, i.descricao, i.quantidade, i.preco_unitario, custo, d]);
      }
      await c.query('UPDATE venda SET custo_total = $2 WHERE id = $1', [venda.id, cent(custoTotal)]);

      // contas a receber: nada entra no caixa na aprovação — entra quando pagar
      const carteira = await carteiraPadrao(c, casaId);
      const primeiro = soma(hoje, p.prazo_dias ?? 0);
      const quantas = p.forma === 'parcelado' ? p.parcelas : 1;
      const partes = divideEmParcelas(total, quantas, primeiro);
      const faturas = [];
      for (const x of partes) {
        faturas.push((await c.query(
          `INSERT INTO movimento
             (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria,
              cliente_id, carteira_id, venda_id, valor_baixado, parcela_n, parcela_total)
           VALUES ($1, 'entrada', $2, $3, $4, 'pendente', 'negocio', 'venda', $5, $6, $7, 0, $8, $9) RETURNING id`,
          [casaId, x.valor, hoje, x.vencimento, p.cliente_id, carteira, venda.id,
            quantas > 1 ? x.n : null, quantas > 1 ? quantas : null])).rows[0].id);
      }
      await marcaOperacao(c, casaId, operacaoId);
      await c.query(
        `UPDATE proposta SET status = 'aprovado', venda_id = $3, respondido_em = now(), resposta_nome = $4, resposta_ip = $5
          WHERE id = $1 AND casa_id = $2`,
        [id, casaId, venda.id, nome ? String(nome).slice(0, 120) : null, ip ? String(ip).slice(0, 60) : null]);
      const cli = (await c.query('SELECT nome FROM cliente WHERE id = $1', [p.cliente_id])).rows[0]?.nome ?? null;
      return { ok: true, vendaNumero: numero, vendaId: venda.id, total, faturas, cliente: cli, numero: p.numero };
    });
  } catch (e) {
    if (e instanceof EstoqueInsuficiente) {
      return { erro: `Falta estoque de ${e.produto.nome}: tem ${e.estoque}, o orçamento pede ${e.quantidade}. Registre a entrada da mercadoria antes de aprovar.`, semEstoque: true };
    }
    throw e;
  }
}

/** O cliente recusou (pelo link) — com o motivo, se quiser dar. */
export async function recusaProposta(casaId, id, hoje, { nome = null, motivo = null, ip = null } = {}) {
  const r = await consulta(
    `UPDATE proposta SET status = 'recusado', respondido_em = now(), resposta_nome = $3, motivo = $4, resposta_ip = $5
      WHERE id = $1 AND casa_id = $2 AND status IN ('rascunho', 'enviado') AND validade >= $6::date RETURNING numero`,
    [id, casaId, nome ? String(nome).slice(0, 120) : null, motivo ? String(motivo).slice(0, 500) : null, ip ? String(ip).slice(0, 60) : null, hoje]);
  return r.rowCount ? { ok: true } : { erro: 'Esse orçamento não pode mais ser recusado.' };
}

/** O dono encerra um orçamento que não vai para frente. */
export async function cancelaProposta(casaId, id) {
  const r = await consulta(
    `UPDATE proposta SET status = 'cancelado' WHERE id = $1 AND casa_id = $2 AND status IN ('rascunho', 'enviado') RETURNING numero`, [id, casaId]);
  return r.rowCount ? { ok: true } : { erro: 'Só orçamento ainda sem resposta pode ser cancelado.' };
}

// ------------------------------------------------------------ faturas

/** As contas a receber de uma venda (as parcelas), para a fatura. */
export async function faturasDaVenda(casaId, vendaId) {
  return (await consulta(
    `SELECT id, valor, valor_baixado, data_caixa::text AS vencimento, parcela_n, parcela_total, situacao
       FROM movimento WHERE casa_id = $1 AND venda_id = $2 AND tipo = 'entrada' AND cancelado_em IS NULL
      ORDER BY data_caixa, parcela_n NULLS FIRST`, [casaId, vendaId])).rows
    .map((x) => ({ id: x.id, valor: n(x.valor), pago: n(x.valor_baixado), aberto: cent(n(x.valor) - n(x.valor_baixado)),
      vencimento: x.vencimento, parcela: x.parcela_n ? `${x.parcela_n}/${x.parcela_total}` : null }));
}

/** Uma fatura (conta a receber) com o que o cliente precisa ver para pagar. */
export async function faturaDaCasa(casaId, movimentoId) {
  if (!UUID.test(String(movimentoId ?? ''))) return null;
  const m = (await consulta(
    `SELECT m.id, m.valor, m.valor_baixado, m.data_caixa::text AS vencimento, m.parcela_n, m.parcela_total,
            m.situacao, m.venda_id, m.baixado_em::text AS pago_em, cl.nome AS cliente, cl.telefone AS cliente_telefone,
            v.numero AS venda_numero, v.data::text AS venda_data, v.desconto AS venda_desconto, p.numero AS proposta_numero
       FROM movimento m
       LEFT JOIN cliente cl ON cl.id = m.cliente_id
       LEFT JOIN venda v ON v.id = m.venda_id
       LEFT JOIN proposta p ON p.id = v.proposta_id
      WHERE m.id = $1 AND m.casa_id = $2 AND m.tipo = 'entrada' AND m.bolso = 'negocio' AND m.cancelado_em IS NULL`,
    [movimentoId, casaId])).rows[0];
  if (!m) return null;
  const itens = m.venda_id ? (await consulta(
    `SELECT descricao, quantidade, preco_unitario, total FROM venda_item WHERE venda_id = $1 AND casa_id = $2 ORDER BY descricao`,
    [m.venda_id, casaId])).rows.map((x) => ({ descricao: x.descricao, quantidade: n(x.quantidade), preco: n(x.preco_unitario), total: n(x.total) })) : [];
  return {
    id: m.id, valor: n(m.valor), pago: n(m.valor_baixado), aberto: cent(n(m.valor) - n(m.valor_baixado)),
    vencimento: m.vencimento, parcela: m.parcela_n ? `${m.parcela_n}/${m.parcela_total}` : null,
    quitada: n(m.valor_baixado) >= n(m.valor) - 0.004, pagoEm: m.pago_em,
    cliente: m.cliente, clienteTelefone: m.cliente_telefone,
    vendaNumero: m.venda_numero, vendaData: m.venda_data, propostaNumero: m.proposta_numero, itens,
  };
}

/** "Enviar fatura": um link novo, válido por 180 dias. */
export async function linkDaFatura(casaId, movimentoId) {
  return geraLink(casaId, 'fatura', movimentoId, 180);
}
