/**
 * A venda do PDV: carrinho com itens (desconto por item e no total), e o
 * pagamento em uma ou mais formas — dinheiro (com troco), Pix, débito,
 * crédito (parcelas na maquininha), caderneta (a conta do cliente) e
 * vale-troca.
 *
 * É a MESMA venda do resto do sistema: baixa o estoque, grava o custo, entra
 * no caixa (ou no a receber), aparece no painel, no Histórico (de onde dá para
 * desfazer) e no pacote do contador. O que o PDV acrescenta:
 *   · cada forma vai para a SUA conta — dinheiro na gaveta, Pix no banco,
 *     cartão como recebível da maquininha (com a taxa e o dia do depósito,
 *     baixa sozinho quando cai), vale abate o crédito do cliente;
 *   · desconto acima do limite precisa do gerente (PIN);
 *   · o id de envio — a venda que chega duas vezes é gravada uma vez só.
 */
import { consulta, transacao } from '../banco.js';
import { baixaNaVenda, EstoqueInsuficiente } from '../estoque.js';
import { achaOuCria, candidatosDeCliente } from '../registro.js';
import { marcaOperacao, gravaOperacao, desfazOperacao, novaOperacao } from '../operacoes.js';
import { configPdv, contasPdv, recebiveisDoCartao, aprovacao } from './config.js';
import { cobrancaParaVenda } from './maquininha.js';
import { creditoDoCliente, podeVenderAPrazo } from '../credito.js';
import { promocoesDaVenda } from './promocoes.js';
import { creditaNaVenda } from '../crm/cashback.js';
import { lancaUsoDoCredito } from '../credito-cliente.js';
import { proximoNumeroDeVenda } from '../numero-venda.js';

const cent = (v) => Math.round((Number(v) || 0) * 100) / 100;
export const FORMAS_PDV = ['dinheiro', 'pix', 'debito', 'credito', 'caderneta', 'vale'];
export const BANDEIRAS = { visa: 'Visa', master: 'Mastercard', elo: 'Elo', amex: 'American Express', hiper: 'Hipercard', outra: 'Outra' };
const somaDias = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/**
 * Confere o pedido antes de tocar no banco. Pura: o teste chama direto.
 * Regras: a soma das formas fecha com o total; só o dinheiro pode receber a
 * mais (a diferença é o troco); caderneta exige cliente; crédito, 1 a 24x;
 * vale exige o código.
 */
export function validaVendaPdv(p) {
  const erros = [];
  const itens = Array.isArray(p?.itens) ? p.itens : [];
  if (!itens.length) erros.push('O carrinho está vazio.');
  if (itens.length > 300) erros.push('Itens demais numa venda só.');
  const limpos = itens.map((i) => ({
    produtoId: /^[0-9a-f-]{36}$/i.test(i?.produtoId ?? '') ? i.produtoId : null,
    descricao: String(i?.descricao ?? '').trim().slice(0, 120),
    quantidade: Math.round(Number(i?.quantidade) * 1000) / 1000,
    preco: cent(i?.preco),
    desconto: cent(i?.desconto ?? 0),
    precoTabela: i?.precoTabela === undefined || i?.precoTabela === null ? null : cent(i.precoTabela),
    // promoção automática: posta pelo SERVIDOR (vendePdv recalcula), nunca a do navegador
    promo: cent(i?.promo ?? 0),
    promocaoId: /^[0-9a-f-]{36}$/i.test(i?.promocaoId ?? '') && cent(i?.promo ?? 0) > 0 ? i.promocaoId : null,
  }));
  if (limpos.some((i) => !(i.quantidade > 0) || i.quantidade > 100000)) erros.push('Quantidade inválida em algum item.');
  if (limpos.some((i) => !(i.preco >= 0) || i.preco > 10000000)) erros.push('Preço inválido em algum item.');
  if (limpos.some((i) => !i.produtoId && !i.descricao)) erros.push('Item avulso precisa de descrição.');
  if (limpos.some((i) => !(i.desconto >= 0) || !(i.promo >= 0) || cent(i.desconto + i.promo) > cent(i.quantidade * i.preco))) erros.push('Desconto de item maior que o item.');
  // cada linha arredondada antes de somar: é assim que a nota e o cupom somam
  // (0,333 kg × 29,90 = 9,96 na linha). Somar sem arredondar e arredondar no
  // fim deixava o total 1 centavo diferente da soma das linhas.
  const bruto = cent(limpos.reduce((s, i) => s + cent(i.quantidade * i.preco), 0));
  const promo = cent(limpos.reduce((s, i) => s + i.promo, 0));
  const descItens = cent(limpos.reduce((s, i) => s + i.desconto + i.promo, 0));
  const descontoTotal = cent(p?.desconto ?? 0);
  if (!(descontoTotal >= 0) || descontoTotal > cent(bruto - descItens)) erros.push('O desconto não pode passar do valor da venda.');
  const desconto = cent(descItens + descontoTotal);
  const total = cent(bruto - desconto);
  if (!(total > 0) && !erros.length) erros.push('A venda precisa ter valor.');
  // preço mexido para baixo da tabela também é desconto (conta para o limite);
  // a promoção automática NÃO conta: o dono já decidiu esse desconto
  const abaixoDaTabela = cent(limpos.reduce((s, i) => s + (i.precoTabela !== null && i.preco < i.precoTabela ? (i.precoTabela - i.preco) * i.quantidade : 0), 0));
  const referencia = cent(bruto - promo + abaixoDaTabela);
  const pctDesconto = referencia > 0 ? Math.round(((desconto - promo + abaixoDaTabela) / referencia) * 10000) / 100 : 0;

  const pags = (Array.isArray(p?.pagamentos) ? p.pagamentos : []).map((x) => ({
    forma: x?.forma, valor: cent(x?.valor), recebido: x?.recebido === undefined || x?.recebido === null || x?.recebido === '' ? null : cent(x.recebido),
    parcelas: x?.forma === 'credito' ? Math.max(1, Math.min(24, Math.trunc(Number(x?.parcelas) || 1))) : null,
    bandeira: ['debito', 'credito'].includes(x?.forma) && BANDEIRAS[x?.bandeira] ? x.bandeira : null,
    autorizacao: ['debito', 'credito', 'pix'].includes(x?.forma) && /^[A-Za-z0-9-]{1,40}$/.test(String(x?.autorizacao ?? '')) ? String(x.autorizacao) : null,
    vale: x?.forma === 'vale' ? String(x?.vale ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) : null,
    // pago pela maquininha/Pix integrados: o id da cobrança aprovada (o servidor confere)
    cobranca: ['debito', 'credito', 'pix'].includes(x?.forma) && /^[0-9a-f-]{36}$/i.test(x?.cobranca ?? '') ? x.cobranca : null,
  }));
  if (!pags.length) erros.push('Escolha a forma de pagamento.');
  if (pags.some((x) => !FORMAS_PDV.includes(x.forma))) erros.push('Forma de pagamento desconhecida.');
  if (pags.some((x) => !(x.valor > 0))) erros.push('Valor de pagamento inválido.');
  if (pags.some((x) => x.forma === 'vale' && x.vale?.length !== 8)) erros.push('Digite o código do vale-troca (8 letras e números).');
  const pago = cent(pags.reduce((s, x) => s + x.valor, 0));
  if (pags.length && Math.abs(pago - total) > 0.009) erros.push(`As formas de pagamento somam R$ ${pago.toFixed(2).replace('.', ',')}, e a venda é de R$ ${total.toFixed(2).replace('.', ',')}.`);
  for (const x of pags) {
    x.troco = 0;
    if (x.forma === 'dinheiro' && x.recebido !== null) {
      if (x.recebido + 0.009 < x.valor) erros.push('O dinheiro recebido é menor que o valor em dinheiro.');
      else x.troco = cent(x.recebido - x.valor);
    }
  }
  const temCaderneta = pags.some((x) => x.forma === 'caderneta');
  const clienteId = /^[0-9a-f-]{36}$/i.test(p?.cliente?.id ?? '') ? p.cliente.id : null;
  const clienteNome = String(p?.cliente?.nome ?? '').trim().slice(0, 80) || null;
  if (temCaderneta && !clienteId && !clienteNome) erros.push('Para anotar na caderneta, escolha o cliente.');
  const vencimento = /^\d{4}-\d{2}-\d{2}$/.test(p?.vencimento ?? '') ? p.vencimento : null;
  const propostaId = /^[0-9a-f-]{36}$/i.test(p?.propostaId ?? '') ? p.propostaId : null;
  return erros.length ? { ok: false, erros }
    : { ok: true, itens: limpos, bruto, desconto, descontoTotal, promo, total, pctDesconto, pagamentos: pags, troco: cent(pags.reduce((s, x) => s + x.troco, 0)), clienteId, clienteNome, vencimento, propostaId };
}

/** O catálogo para a tela (produtos e serviços ativos, com o que mais sai primeiro). */
export async function catalogoPdv(casaId) {
  const r = await consulta(
    `SELECT p.id, p.nome, p.tipo, p.preco::float AS preco, p.estoque::float AS estoque, p.codigo_barras AS cb, p.sku, p.categoria,
            COALESCE((SELECT sum(vi.quantidade) FROM venda_item vi JOIN venda v ON v.id = vi.venda_id
                       WHERE vi.produto_id = p.id AND v.data >= current_date - 60 AND v.status = 'confirmada'), 0)::float AS giro
       FROM produto p WHERE p.casa_id = $1 AND p.ativo ORDER BY giro DESC, p.nome LIMIT 3000`, [casaId]);
  return r.rows;
}

/** Quem pode ser o vendedor da venda (a equipe ativa que vende). Vendedor ≠ operador do caixa. */
export async function vendedoresPdv(casaId) {
  return (await consulta(
    `SELECT id, nome, cargo FROM funcionario WHERE casa_id = $1 AND ativo AND cargo IN ('vendedor', 'gerente', 'proprietario') ORDER BY nome LIMIT 200`, [casaId])).rows;
}

/** Os clientes para a caderneta e o "CPF na nota" (com o que cada um já deve e o vale que tem). */
export async function clientesPdv(casaId) {
  return (await consulta(
    `SELECT c.id, c.nome, c.telefone, c.documento,
            COALESCE((SELECT sum(m.valor - m.valor_baixado) FROM movimento m WHERE m.cliente_id = c.id AND m.casa_id = c.casa_id
                       AND m.tipo = 'entrada' AND m.situacao = 'pendente' AND m.cancelado_em IS NULL), 0)::float AS deve,
            COALESCE((SELECT sum(saldo) FROM vale v WHERE v.cliente_id = c.id AND v.casa_id = c.casa_id AND v.saldo > 0
                       AND (v.validade IS NULL OR v.validade >= current_date)), 0)::float AS vale,
            (SELECT v.codigo FROM vale v WHERE v.cliente_id = c.id AND v.casa_id = c.casa_id AND v.origem = 'cashback' AND v.saldo > 0
                       AND (v.validade IS NULL OR v.validade >= current_date)) AS cashback
       FROM cliente c WHERE c.casa_id = $1 ORDER BY c.nome LIMIT 3000`, [casaId])).rows;
}

/** O saldo de um vale-troca pelo código. */
export async function valePorCodigo(casaId, codigo, hoje) {
  const v = (await consulta(
    `SELECT v.id, v.codigo, v.saldo::float AS saldo, v.validade::text AS validade, c.nome AS cliente
       FROM vale v LEFT JOIN cliente c ON c.id = v.cliente_id WHERE v.casa_id = $1 AND v.codigo = $2`, [casaId, String(codigo ?? '').toUpperCase()])).rows[0];
  if (!v) return { erro: 'Vale não encontrado.' };
  if (v.validade && v.validade < hoje) return { erro: `Vale vencido em ${v.validade.split('-').reverse().join('/')}.` };
  if (!(v.saldo > 0)) return { erro: 'Vale sem saldo.' };
  return { ok: true, ...v };
}

/**
 * A venda que chega da fila do aparelho (feita sem internet): `{ sessao, dia }`
 * — o caixa em que ela foi feita (aberto ou já fechado) e o dia, pela hora do
 * aparelho. Hora no futuro ou de mais de 30 dias atrás não vale: fica hoje.
 * null quando não é venda offline ou o caixa não é desta empresa.
 */
export async function vendaOffline(casaId, corpo, agora = new Date()) {
  if (corpo?.offline !== true || !/^[0-9a-f-]{36}$/i.test(corpo?.sessao ?? '')) return null;
  const sessao = (await consulta('SELECT id, fechado_em FROM caixa_sessao WHERE id = $1 AND casa_id = $2', [corpo.sessao, casaId])).rows[0];
  if (!sessao) return null;
  const quando = Date.parse(corpo.feitaEm ?? '');
  const valeHora = Number.isFinite(quando) && quando <= agora.getTime() + 5 * 60000 && quando >= agora.getTime() - 30 * 86400000;
  const dia = new Date(valeHora ? quando : agora.getTime()).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  return { sessao, dia };
}

/**
 * Registra a venda. `p` vem do PDV; `ctx` = { sessaoId, pessoaId, vendedorId, acesso, hoje, offline }.
 * `offline`: a venda já aconteceu sem internet. Ela entra mesmo com o estoque
 * ficando negativo e no caixa original já fechado — recusar não desfaz a venda,
 * só a esconde. Desconto acima do limite e caderneta acima do limite continuam
 * pedindo o gerente: a fila do aparelho guarda a venda até ele resolver.
 */
export async function vendePdv(casaId, p, ctx) {
  // o preço de tabela vem do CADASTRO, nunca do navegador: é ele que mede o desconto
  // (sem isso, mexer na requisição dava desconto acima do limite sem o PIN)
  const ids = (Array.isArray(p?.itens) ? p.itens : []).map((i) => i?.produtoId).filter((x) => /^[0-9a-f-]{36}$/i.test(x ?? ''));
  if (ids.length) {
    const linhas = (await consulta('SELECT id, preco::float AS preco, categoria FROM produto WHERE casa_id = $1 AND id = ANY($2::uuid[])', [casaId, ids])).rows;
    const tabela = new Map(linhas.map((x) => [x.id, x.preco]));
    const categoria = new Map(linhas.map((x) => [x.id, x.categoria]));
    p = { ...p, itens: p.itens.map((i) => (tabela.has(String(i?.produtoId).toLowerCase()) ? { ...i, precoTabela: tabela.get(String(i.produtoId).toLowerCase()), categoria: categoria.get(String(i.produtoId).toLowerCase()) } : { ...i, categoria: null })) };
  } else if (Array.isArray(p?.itens)) p = { ...p, itens: p.itens.map((i) => ({ ...i, categoria: null })) };
  if (Array.isArray(p?.itens)) {
    // promoções: recalculadas aqui, com as do banco (pdv/promocoes.js → promocoesDaVenda)
    const promos = await promocoesDaVenda(casaId, p.itens, ctx.hoje ?? new Date().toISOString().slice(0, 10));
    // a promoção não passa do que sobra do item depois do desconto à mão (a tela faz igual)
    const teto = (i) => Math.max(0, cent(Number(i?.quantidade) * Number(i?.preco) - (Number(i?.desconto) || 0)));
    p = { ...p, itens: p.itens.map((i, k) => { const d = Math.min(promos[k].desconto, teto(i)); return { ...i, promo: d, promocaoId: d > 0 ? promos[k].promocaoId : null }; }) };
  }
  const v = validaVendaPdv(p);
  if (!v.ok) return { erro: v.erros[0], erros: v.erros };
  const envio = /^[0-9a-f-]{36}$/i.test(p?.envio ?? '') ? p.envio : null;
  const cfg = await configPdv(casaId);

  // a mesma venda chegando de novo: devolve a que já existe (antes de pedir aprovação de novo)
  if (envio) {
    const ja = (await consulta('SELECT id, numero, total::float AS total FROM venda WHERE casa_id = $1 AND pdv_envio = $2', [casaId, envio])).rows[0];
    if (ja) return { ok: true, repetida: true, vendaId: ja.id, numero: ja.numero, total: ja.total, troco: v.troco };
  }
  // desconto acima do limite: só com o gerente
  let aprovadoPor = null;
  if (v.pctDesconto > cfg.descontoMax + 0.001) {
    const a = await aprovacao(casaId, ctx.acesso, { acao: 'desconto', pin: p?.aprovacao?.pin, detalhe: `${String(v.pctDesconto).replace('.', ',')}% nesta venda` });
    if (a.erro) return { erro: a.erro };
    if (a.precisa) return { precisaAprovacao: true, motivo: a.motivo, errado: !!a.errado, erro: a.errado ? 'PIN do gerente errado.' : null };
    aprovadoPor = a.por;
  }

  // caderneta: o limite de crédito e os atrasos do cliente (credito.js)
  const naCaderneta = cent(v.pagamentos.filter((x) => x.forma === 'caderneta').reduce((s, x) => s + x.valor, 0));
  if (naCaderneta > 0 && v.clienteId) {
    const ok = podeVenderAPrazo(await creditoDoCliente(casaId, v.clienteId, ctx.hoje ?? new Date().toISOString().slice(0, 10)), naCaderneta);
    if (!ok.ok) return { erro: `Caderneta recusada: este cliente ${ok.motivo}` };
  }

  const opId = novaOperacao();
  let resultado;
  try {
    resultado = await transacao(async (c) => {
      if (envio) {
        const ja = (await c.query('SELECT id, numero, total::float AS total FROM venda WHERE casa_id = $1 AND pdv_envio = $2', [casaId, envio])).rows[0];
        if (ja) return { ok: true, repetida: true, vendaId: ja.id, numero: ja.numero, total: ja.total, troco: v.troco };
      }
      // FOR SHARE: vendas ao mesmo tempo não se travam entre si, mas o fechamento
      // (FOR UPDATE) espera todas terminarem — e a que chega depois vê o caixa fechado
      const sessao = (await c.query('SELECT id, deposito_id FROM caixa_sessao WHERE id = $1 AND casa_id = $2 AND (fechado_em IS NULL OR $3) FOR SHARE', [ctx.sessaoId, casaId, !!ctx.offline])).rows[0];
      if (!sessao) return { erro: 'O caixa está fechado. Abra o caixa para vender.' };

      // cliente: o escolhido na lista, ou um nome novo (cadastrado na hora)
      let clienteId = null;
      const novos = [];
      if (v.clienteId) {
        clienteId = (await c.query('SELECT id FROM cliente WHERE id = $1 AND casa_id = $2', [v.clienteId, casaId])).rows[0]?.id ?? null;
        if (!clienteId) return { erro: 'Cliente não encontrado.' };
      } else if (v.clienteNome) {
        const cands = await candidatosDeCliente(casaId, v.clienteNome, c);
        if (cands.length > 1) return { erro: `Há mais de um cliente com esse nome: ${cands.map((x) => x.nome).join(', ')}. Escolha na lista.` };
        clienteId = await achaOuCria(c, 'cliente', casaId, v.clienteNome, novos);
        // nome DIGITADO que é de um cliente que já existe: o limite de crédito vale
        // igual (antes só era conferido quando o cliente era escolhido na lista)
        if (naCaderneta > 0 && clienteId) {
          const ok = podeVenderAPrazo(await creditoDoCliente(casaId, clienteId, ctx.hoje ?? new Date().toISOString().slice(0, 10), c), naCaderneta);
          if (!ok.ok) return { erro: `Caderneta recusada: este cliente ${ok.motivo}` };
        }
      }

      // maquininha/Pix integrados: a cobrança tem de estar aprovada, com o mesmo valor, e livre.
      // Bandeira, autorização e parcelas passam a ser as que a maquininha devolveu.
      const usadas = new Set();
      for (const x of v.pagamentos.filter((y) => y.cobranca)) {
        if (usadas.has(x.cobranca)) return { erro: 'A mesma cobrança da maquininha apareceu duas vezes.' };
        usadas.add(x.cobranca);
        const cb = await cobrancaParaVenda(c, casaId, x.cobranca, { forma: x.forma, valor: x.valor });
        if (cb.erro) return { erro: cb.erro };
        x.bandeira = cb.bandeira ?? x.bandeira;
        x.autorizacao = cb.autorizacao ?? x.autorizacao;
        if (x.forma === 'credito') x.parcelas = cb.parcelas;
      }

      // vales: confere e trava o saldo antes de gravar a venda
      const vales = {};
      for (const x of v.pagamentos.filter((y) => y.forma === 'vale')) {
        const vl = (await c.query(`SELECT id, saldo::float AS saldo, validade::text AS validade, origem, cliente_id FROM vale WHERE casa_id = $1 AND codigo = $2 FOR UPDATE`, [casaId, x.vale])).rows[0];
        if (!vl) return { erro: `Vale ${x.vale} não encontrado.` };
        // cashback é do cliente: só vale numa venda para ele (vale-troca de devolução continua ao portador)
        if (vl.origem === 'cashback' && vl.cliente_id && vl.cliente_id !== clienteId) return { erro: 'Esse cashback é de outro cliente: escolha o cliente dono dele na venda.' };
        if (vl.origem === 'credito' && vl.cliente_id && vl.cliente_id !== clienteId) return { erro: 'Esse crédito é de outro cliente: escolha o cliente dono dele na venda.' };
        if (vl.validade && vl.validade < ctx.hoje) return { erro: `O vale ${x.vale} venceu.` };
        if (vl.saldo + 0.009 < x.valor + (vales[vl.id]?.usado ?? 0)) return { erro: `O vale ${x.vale} tem só R$ ${vl.saldo.toFixed(2).replace('.', ',')}.` };
        vales[vl.id] = { usado: cent((vales[vl.id]?.usado ?? 0) + x.valor), origem: vl.origem };
        x.valeId = vl.id;
      }

      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))', [casaId]);
      const numero = await proximoNumeroDeVenda(c, casaId);
      const forma = v.pagamentos.length === 1 ? v.pagamentos[0].forma : 'misto';
      // o vendedor escolhido na tela (comissão e ranking), se for da equipe ativa; senão, quem opera o caixa
      const escolhido = /^[0-9a-f-]{36}$/i.test(p?.vendedorId ?? '')
        ? (await c.query(`SELECT id FROM funcionario WHERE id = $1 AND casa_id = $2 AND ativo`, [p.vendedorId, casaId])).rows[0]?.id ?? null : null;
      const vendedorId = escolhido ?? ctx.vendedorId ?? null;
      const venda = (await c.query(
        `INSERT INTO venda (casa_id, numero, cliente_id, data, status, total, custo_total, vendedor_id, forma_pagamento, desconto, caixa_sessao_id, pdv_envio, proposta_id, desconto_aprovado_por)
         VALUES ($1, $2, $3, $4, 'confirmada', $5, 0, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
        [casaId, numero, clienteId, ctx.hoje, v.total, vendedorId, forma, v.desconto, ctx.sessaoId, envio, v.propostaId, aprovadoPor])).rows[0];

      // itens: o desconto do total se reparte na proporção de cada um (margem e ABC leem os itens)
      const liquidoSemTotal = cent(v.bruto - (v.desconto - v.descontoTotal));
      let resta = v.descontoTotal, custoTotal = 0;
      const avisos = [];
      for (const [k, it] of v.itens.entries()) {
        const liquidoItem = cent(it.quantidade * it.preco - it.desconto - it.promo);
        const dTotal = k === v.itens.length - 1 ? cent(resta) : cent(liquidoSemTotal ? v.descontoTotal * (liquidoItem / liquidoSemTotal) : 0);
        resta = cent(resta - dTotal);
        const prod = it.produtoId ? (await c.query('SELECT id, nome, tipo, custo::float AS custo FROM produto WHERE id = $1 AND casa_id = $2', [it.produtoId, casaId])).rows[0] : null;
        // o custo do item é o custo médio NO MOMENTO da venda (o da baixa, com a linha travada): é o CMV
        let custo = prod ? Number(prod.custo) || 0 : 0;
        if (prod?.tipo === 'produto') {
          // pelo id (não pelo nome) e do depósito do caixa
          const e = await baixaNaVenda(c, casaId, { produtoId: prod.id, quantidade: it.quantidade, vendaId: venda.id, depositoId: sessao.deposito_id ?? null, hoje: ctx.hoje, permiteNegativo: !!ctx.offline });
          if (e && !e.servico) custo = Number(e.produto.custo) || 0;
          if (e && (e.baixo || e.negativo)) avisos.push({ produto: prod.nome, restante: e.restante });
        }
        custoTotal += custo * it.quantidade;
        await c.query(
          `INSERT INTO venda_item (venda_id, casa_id, produto_id, descricao, quantidade, preco_unitario, custo_unitario, desconto, promocao_id, desconto_promocao)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [venda.id, casaId, prod?.id ?? null, prod?.nome ?? it.descricao, it.quantidade, it.preco, custo, cent(it.desconto + it.promo + dTotal), it.promocaoId, it.promo]);
      }
      await c.query('UPDATE venda SET custo_total = $2 WHERE id = $1', [venda.id, cent(custoTotal)]);

      // cada forma de pagamento na sua conta
      const contas = await contasPdv(c, casaId);
      // o recebível do cartão é dívida da OPERADORA, não do cliente: sem cliente_id ele não
      // entra em "quem me deve", no limite de crédito nem dá para "receber" na caderneta
      const entrada = (valor, { situacao = 'baixado', dia = ctx.hoje, carteira, auto = false }) => c.query(
        `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, cliente_id, carteira_id, venda_id, valor_baixado, baixado_em, auto_liquida)
         VALUES ($1, 'entrada', $2, $3, $4, $5, 'negocio', 'venda', $6, $7, $8, $9, $10, $11)`,
        [casaId, valor, ctx.hoje, dia, situacao, auto ? null : clienteId, carteira, venda.id, situacao === 'baixado' ? valor : 0, situacao === 'baixado' ? dia : null, auto]);
      let taxas = 0;
      for (const x of v.pagamentos) {
        let taxa = 0, liquidaEm = null;
        if (x.forma === 'dinheiro') await entrada(x.valor, { carteira: contas.gaveta });
        else if (x.forma === 'pix') await entrada(x.valor, { carteira: contas.banco });
        else if (x.forma === 'vale') {
          // vale-troca não é dinheiro novo: a devolução que o gerou também não tirou dinheiro do caixa
          await c.query('UPDATE vale SET saldo = saldo - $2 WHERE id = $1', [x.valeId, x.valor]);
          // crédito de quem pagou a mais (credito-cliente.js): o dinheiro já estava no caixa, a receita entra agora
          if (vales[x.valeId]?.origem === 'credito') await lancaUsoDoCredito(c, casaId, { vendaId: venda.id, valor: x.valor, hoje: ctx.hoje, carteira: contas.gaveta });
        } else if (x.forma === 'caderneta') {
          await entrada(x.valor, { situacao: 'pendente', dia: v.vencimento ?? somaDias(ctx.hoje, 30), carteira: contas.gaveta });
        } else {
          // cartão: a operadora deposita depois, menos a taxa — o recebível e a taxa baixam sozinhos no dia
          const rc = recebiveisDoCartao(cfg, x, ctx.hoje);
          taxa = rc.taxa; liquidaEm = rc.parcelas[0].dia;
          for (const parc of rc.parcelas) {
            await entrada(parc.bruto, { situacao: 'pendente', dia: parc.dia, carteira: contas.maquininha, auto: true });
            if (parc.taxa > 0) {
              await c.query(
                `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, carteira_id, venda_id, valor_baixado, auto_liquida)
                 VALUES ($1, 'saida', $2, $3, $4, 'pendente', 'negocio', 'taxas_cartao', $5, $6, 0, true)`,
                [casaId, parc.taxa, ctx.hoje, parc.dia, contas.maquininha, venda.id]);
            }
          }
          taxas = cent(taxas + taxa);
        }
        await c.query(
          `INSERT INTO venda_pagamento (casa_id, venda_id, forma, valor, recebido, troco, parcelas, bandeira, autorizacao, taxa, liquida_em, vale_id, cobranca_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
          [casaId, venda.id, x.forma, x.valor, x.forma === 'dinheiro' ? (x.recebido ?? x.valor) : null, x.troco, x.parcelas, x.bandeira, x.autorizacao, taxa, liquidaEm, x.valeId ?? null, x.cobranca ?? null]);
        if (x.cobranca) await c.query('UPDATE pdv_cobranca SET venda_id = $3, usada_em = now(), atualizado_em = now() WHERE id = $1 AND casa_id = $2 AND venda_id IS NULL AND usada_em IS NULL', [x.cobranca, casaId, venda.id]);
      }
      // veio de um orçamento: ele fica aprovado, ligado a esta venda
      if (v.propostaId) {
        await c.query(`UPDATE proposta SET status = 'aprovado', venda_id = $3, respondido_em = now(), resposta_nome = 'no balcão (PDV)'
                        WHERE id = $1 AND casa_id = $2 AND status IN ('rascunho', 'enviado')`, [v.propostaId, casaId, venda.id]);
      }
      if (aprovadoPor) {
        await c.query(`INSERT INTO caixa_operacao (casa_id, sessao_id, tipo, valor, motivo, pessoa_id, referencia) VALUES ($1, $2, 'aprovacao', $3, $4, $5, $6)`,
          [casaId, ctx.sessaoId, v.desconto, `Desconto de ${String(v.pctDesconto).replace('.', ',')}% na venda nº ${numero}`, ctx.pessoaId ?? null, venda.id]);
      }
      // cashback (plano com CRM e ligado na empresa): crédito para a próxima compra
      const cashback = ctx.crm ? await creditaNaVenda(c, casaId, { clienteId, vendaId: venda.id, total: v.total, pagamentos: v.pagamentos, hoje: ctx.hoje, pessoaId: ctx.pessoaId ?? null }) : null;
      await marcaOperacao(c, casaId, opId);
      return { ok: true, vendaId: venda.id, numero, total: v.total, troco: v.troco, taxas, avisos, novos, clienteId, cashback };
    });
  } catch (e) {
    if (e instanceof EstoqueInsuficiente) return { erro: `Falta estoque de ${e.produto.nome}: tem ${e.estoque}, a venda pede ${e.quantidade}.`, semEstoque: true };
    throw e;
  }
  if (resultado.ok && !resultado.repetida) {
    await gravaOperacao({ id: opId, casaId, pessoaId: ctx.pessoaId ?? null, origem: 'web', acao: 'venda',
      interpretacao: { valor: v.total, itens: v.itens.length, pdv: true, formas: v.pagamentos.map((x) => x.forma) }, efeitos: { novos: resultado.novos ?? [] } });
  }
  return resultado;
}

/**
 * Cancela uma venda do turno: o mesmo "desfazer" do Histórico (estoque volta,
 * o dinheiro sai, a caderneta some, o recebível do cartão e a taxa também, o
 * vale volta a ter saldo) e fica registrado no caixa. Com NFC-e autorizada,
 * não: a nota se cancela primeiro (prazo da SEFAZ).
 */
export async function cancelaVendaPdv(casaId, vendaId, { pessoaId = null, motivo = null, aprovadoPor = null } = {}) {
  const v = (await consulta(
    `SELECT v.id, v.numero, v.total::float AS total, v.operacao_id, v.caixa_sessao_id, s.fechado_em
       FROM venda v LEFT JOIN caixa_sessao s ON s.id = v.caixa_sessao_id
      WHERE v.id = $1 AND v.casa_id = $2 AND v.status = 'confirmada'`, [vendaId, casaId])).rows[0];
  if (!v || !v.caixa_sessao_id) return { erro: 'Venda não encontrada no PDV.' };
  if (v.fechado_em) return { erro: 'O caixa dessa venda já foi fechado. Para desfazer, use a devolução (ou o Histórico).' };
  const nota = (await consulta(`SELECT 1 FROM nota_fiscal WHERE venda_id = $1 AND casa_id = $2 AND status IN ('autorizada', 'processando')`, [vendaId, casaId])).rowCount;
  if (nota) return { erro: 'Essa venda tem nota fiscal. Cancele a nota primeiro (Notas Fiscais) e depois a venda.' };
  if ((await consulta('SELECT 1 FROM devolucao WHERE venda_id = $1', [vendaId])).rowCount) return { erro: 'Essa venda já teve devolução. Use a devolução para o resto.' };
  if (!v.operacao_id) return { erro: 'Não consegui achar o registro dessa venda para desfazer.' };
  const r = await desfazOperacao(casaId, v.operacao_id, { doPdv: true });
  if (!r.ok) return { erro: r.motivo === 'depende' ? 'Já houve pagamento da caderneta dessa venda. Desfaça o pagamento antes.' : 'Não deu para cancelar essa venda.' };
  await consulta('INSERT INTO caixa_operacao (casa_id, sessao_id, tipo, valor, motivo, pessoa_id) VALUES ($1, $2, $3, $4, $5, $6)',
    [casaId, v.caixa_sessao_id, 'cancelamento', v.total, `Venda nº ${v.numero}${motivo ? ` — ${String(motivo).slice(0, 120)}` : ''}${aprovadoPor ? ` · aprovado: ${aprovadoPor}` : ''}`, pessoaId]);
  return { ok: true, numero: v.numero, total: v.total };
}

/** As vendas do turno (para reimprimir, mandar o recibo, cancelar ou devolver). */
export async function vendasDoCaixa(casaId, sessaoId, limite = 50) {
  return (await consulta(
    `SELECT v.id, v.numero, v.total::float AS total, v.forma_pagamento AS forma, v.criado_em, c.nome AS cliente,
            EXISTS (SELECT 1 FROM nota_fiscal n WHERE n.venda_id = v.id AND n.status = 'autorizada') AS com_nota,
            EXISTS (SELECT 1 FROM devolucao d WHERE d.venda_id = v.id) AS devolvida
       FROM venda v LEFT JOIN cliente c ON c.id = v.cliente_id
      WHERE v.casa_id = $1 AND v.caixa_sessao_id = $2 AND v.status = 'confirmada' ORDER BY v.numero DESC LIMIT $3`, [casaId, sessaoId, limite])).rows;
}

/** A venda para o recibo: itens, pagamentos, troco. */
export async function vendaParaRecibo(casaId, vendaId) {
  const v = (await consulta(
    `SELECT v.id, v.numero, v.total::float AS total, v.desconto::float AS desconto, v.criado_em, v.data::text AS data,
            c.nome AS cliente, c.telefone AS cliente_tel, c.documento AS cliente_doc, s.operador, s.numero AS caixa
       FROM venda v LEFT JOIN cliente c ON c.id = v.cliente_id LEFT JOIN caixa_sessao s ON s.id = v.caixa_sessao_id
      WHERE v.id = $1 AND v.casa_id = $2`, [vendaId, casaId])).rows[0];
  if (!v) return null;
  const [itens, pags] = await Promise.all([
    consulta('SELECT descricao, quantidade::float AS quantidade, preco_unitario::float AS preco, desconto::float AS desconto FROM venda_item WHERE venda_id = $1 ORDER BY ctid', [vendaId]),
    consulta(`SELECT p.forma, p.valor::float AS valor, p.recebido::float AS recebido, p.troco::float AS troco, p.parcelas, p.bandeira, p.autorizacao, vl.codigo AS vale
                FROM venda_pagamento p LEFT JOIN vale vl ON vl.id = p.vale_id WHERE p.venda_id = $1 ORDER BY p.criado_em`, [vendaId]),
  ]);
  // o cashback que esta venda deu (e o saldo do cliente agora)
  const cb = (await consulta(
    `SELECT sum(m.valor) FILTER (WHERE m.tipo = 'credito')::float AS ganhou, vl.codigo, vl.saldo::float AS saldo, vl.validade::text AS validade
       FROM cashback_movimento m JOIN vale vl ON vl.id = m.vale_id WHERE m.casa_id = $1 AND m.venda_id = $2 GROUP BY vl.id`, [casaId, vendaId])).rows[0];
  return { ...v, itens: itens.rows, pagamentos: pags.rows, cashback: cb?.ganhou > 0 ? cb : null };
}

/** Um orçamento para o carrinho do PDV (pelo número ORC-0007 ou 7). */
export async function orcamentoParaPdv(casaId, numero) {
  const n = Number(String(numero ?? '').replace(/\D/g, ''));
  if (!n) return { erro: 'Digite o número do orçamento.' };
  const p = (await consulta(`SELECT id, numero, status, cliente_id, desconto::float AS desconto FROM proposta WHERE casa_id = $1 AND numero = $2`, [casaId, n])).rows[0];
  if (!p) return { erro: `Orçamento ${n} não encontrado.` };
  if (!['rascunho', 'enviado'].includes(p.status)) return { erro: `Esse orçamento já está ${p.status}.` };
  const itens = (await consulta(
    `SELECT i.produto_id AS id, i.descricao AS nome, i.quantidade::float AS q, i.preco_unitario::float AS p, pr.tipo
       FROM proposta_item i LEFT JOIN produto pr ON pr.id = i.produto_id WHERE i.proposta_id = $1 AND i.casa_id = $2 ORDER BY i.ordem`, [p.id, casaId])).rows;
  const cli = p.cliente_id ? (await consulta('SELECT id, nome, telefone FROM cliente WHERE id = $1', [p.cliente_id])).rows[0] : null;
  return { ok: true, propostaId: p.id, numero: p.numero, desconto: p.desconto, itens, cliente: cli };
}
