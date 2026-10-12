/**
 * Do que o parser entendeu para linhas no banco.
 *
 * Venda é documento, movimento é dinheiro: uma venda gera de 1 a N contas a
 * receber. Ver ERP-EMPRESA.md.
 */
import { transacao, consulta, semAcentoSql } from './banco.js';
import { parcelas as divideEmParcelas, somaMeses } from './negocio.js';
import { baixaNaVenda, entradaDeEstoque, achaProduto, avisoDeEstoque, EstoqueInsuficiente } from './estoque.js';
import { creditoDoCliente, podeVenderAPrazo } from './credito.js';

/** Venda a prazo acima do limite (ou para quem está muito atrasado): nada é gravado. */
export class CreditoRecusado extends Error {
  constructor(cliente, motivo) { super(motivo); this.cliente = cliente; this.motivo = motivo; }
}
import { cifra, decifra } from './cifra.js';
import { marcaOperacao } from './operacoes.js';
import { paraWhats, bonito, nacional, variacoes } from './telefone.js';

const DIAS_PADRAO_PARA_PAGAR = 30;
const cent = (n) => Math.round(n * 100) / 100;

export const dinheiro = (v) =>
  `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const dataBR = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
/** Valor como a pessoa escreveria na frase: "1200", "99,90". */
export const naFrase = (v) => (Number.isInteger(Number(v)) ? String(Number(v)) : Number(v).toFixed(2).replace('.', ','));

/**
 * Acha por nome ignorando maiúsculas, e só cria se não existir.
 * Sem isso, "pro joão" e "pro João" viram dois clientes diferentes e a dívida
 * fica dividida entre os dois.
 */
export async function achaOuCria(c, tabela, casaId, nome, novos = null) {
  const limpo = String(nome).replace(/\s+/g, ' ').trim();
  const achado = await c.query(
    `SELECT id FROM ${tabela} WHERE casa_id = $1 AND ${semAcentoSql('nome')} = ${semAcentoSql('$2')} ORDER BY criado_em LIMIT 1`,
    [casaId, limpo],
  );
  if (achado.rowCount) return achado.rows[0].id;

  const novo = await c.query(
    `INSERT INTO ${tabela} (casa_id, nome) VALUES ($1, $2)
     ON CONFLICT (casa_id, nome) DO UPDATE SET nome = EXCLUDED.nome RETURNING id, (xmax = 0) AS criado`,
    [casaId, limpo],
  );
  if (novos && novo.rows[0].criado) novos.push({ tabela, id: novo.rows[0].id });
  return novo.rows[0].id;
}

export async function carteiraPadrao(c, casaId) {
  const r = await c.query(
    `SELECT id FROM carteira WHERE casa_id = $1 AND bolso = 'negocio' ORDER BY (papel IS NOT NULL), nome LIMIT 1`,
    [casaId],
  );
  return r.rows[0]?.id ?? null;
}

/** Vencimento a partir do dia informado, ou 30 dias por padrão. */
function vencimento(hoje, dia) {
  if (!dia) {
    const d = new Date(Date.parse(`${hoje}T00:00:00Z`) + DIAS_PADRAO_PARA_PAGAR * 86400000);
    return d.toISOString().slice(0, 10);
  }
  const [a, m] = hoje.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  // "dia 31" num mês de 30: este mês não tem o dia — vale o mês que vem (antes caía hoje)
  if (dia > ultimo) return somaMeses(`${a}-${String(m).padStart(2, '0')}-01`, 1).slice(0, 8) + String(Math.min(dia, new Date(Date.UTC(a, m + 1, 0)).getUTCDate())).padStart(2, '0');
  const noMes = `${a}-${String(m).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
  // dia que já passou neste mês cai no mês que vem
  return noMes >= hoje ? noMes : somaMeses(noMes, 1);
}

/**
 * Dinheiro que entrou e não baixa conta nenhuma (cliente pagou a mais): vira
 * venda recebida, na mesma transação. Sem isto, o dinheiro entrava no bolso
 * e sumia do caixa.
 */
async function entradaAVista(c, casaId, { clienteId, valor, hoje, descricao }) {
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))', [casaId]);
  const numero = (await c.query('SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM venda WHERE casa_id = $1', [casaId])).rows[0].n;
  const { rows: [venda] } = await c.query(
    `INSERT INTO venda (casa_id, numero, cliente_id, data, status, total, custo_total)
     VALUES ($1, $2, $3, $4, 'confirmada', $5, 0) RETURNING id`, [casaId, numero, clienteId, hoje, valor]);
  await c.query(
    `INSERT INTO venda_item (venda_id, casa_id, descricao, quantidade, preco_unitario) VALUES ($1, $2, $3, 1, $4)`,
    [venda.id, casaId, descricao, valor]);
  const carteira = await carteiraPadrao(c, casaId);
  await c.query(
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria,
                            cliente_id, carteira_id, venda_id, valor_baixado, baixado_em)
     VALUES ($1, 'entrada', $2, $3, $3, 'baixado', 'negocio', 'venda', $4, $5, $6, $2, $3)`,
    [casaId, valor, hoje, clienteId, carteira, venda.id]);
  return numero;
}

/**
 * Estoque que não cobre a venda: nada é gravado, e quem chamou recebe
 * `{ semEstoque, produto, estoque, quantidade }` para dizer o porquê.
 */
export async function registraVenda(casaId, r, hoje) {
  try {
    return await registraVendaNaTransacao(casaId, r, hoje);
  } catch (e) {
    if (e instanceof EstoqueInsuficiente) return { semEstoque: true, produto: e.produto, estoque: e.estoque, quantidade: e.quantidade };
    if (e instanceof CreditoRecusado) return { semCredito: true, cliente: e.cliente, motivo: e.motivo };
    throw e;
  }
}

/** Texto do "não registrei" por falta de estoque — o mesmo no chat e no site. */
export function textoSemEstoque(x, { chat = true } = {}) {
  const n = (v) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
  const nome = x.produto.nome.toLowerCase();
  const tem = x.estoque > 0 ? `só tem ${n(x.estoque)}` : 'não tem nenhum';
  if (!chat) return `Não dá para vender ${n(x.quantidade)}: ${tem} de ${nome} no estoque. Registre a entrada da mercadoria (ou a contagem) antes de vender.`;
  return `Não registrei a venda: ${tem} de ${nome} no estoque, e a venda é de ${n(x.quantidade)}.\n\n`
    + `Se chegou mercadoria, mande _chegaram 20 ${nome}_ e venda de novo. Se o número do estoque está errado, mande _contei 15 ${nome}_.`;
}

async function registraVendaNaTransacao(casaId, r, hoje) {
  return transacao(async (c) => {
    const novos = r.novos ?? [];
    // "vendi 500 pro José" com José Silva e José Santos na base: sem perguntar,
    // `achaOuCria` criaria um TERCEIRO cliente chamado "José" e a dívida da
    // pessoa passaria a viver em dois lugares. Nome novo de verdade continua
    // sendo criado na hora — só nome que já é começo de outros vira pergunta.
    if (r.cliente && !r.clienteId) {
      const candidatos = await candidatosDeCliente(casaId, r.cliente, c);
      if (candidatos.length > 1) return { ambiguo: true, cliente: r.cliente, candidatos };
    }
    const clienteId = r.clienteId ?? (r.cliente ? await achaOuCria(c, 'cliente', casaId, r.cliente, novos) : null);
    const nomeCliente = clienteId ? (await c.query('SELECT nome FROM cliente WHERE id = $1', [clienteId])).rows[0].nome : null;
    const carteira = await carteiraPadrao(c, casaId);

    // Duas vendas ao mesmo tempo liam o mesmo MAX(numero) e a segunda batia na
    // UNIQUE (casa_id, numero) — a venda do usuário sumia sem aviso. A trava
    // segura só esta casa e só até o fim da transação.
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))', [casaId]);
    const numero = (await c.query(
      'SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM venda WHERE casa_id = $1', [casaId],
    )).rows[0].n;

    const total = cent(r.valor);
    const { rows: [venda] } = await c.query(
      `INSERT INTO venda (casa_id, numero, cliente_id, data, status, total, custo_total, vendedor_id, forma_pagamento)
       VALUES ($1, $2, $3, $4, 'confirmada', $5, 0, $6, $7) RETURNING id`,
      [casaId, numero, clienteId, hoje, total, r.vendedorId ?? null, r.meio ?? null],
    );

    // Vários itens do catálogo ("vendi corte masculino e corte feminino"):
    // um item por linha, com o preço do cadastro. O total da venda manda — se
    // a pessoa disse outro valor, a diferença vira desconto (ou os preços
    // sobem na proporção), e a soma dos itens sempre fecha com o total.
    let estoque = null;
    if (r.itens?.length > 1 && !r.aReceber && !r.atraso) {
      const soma = cent(r.itens.reduce((s, i) => s + cent(i.quantidade * i.preco), 0));
      const fator = soma > 0 && total > soma ? total / soma : 1;
      let resta = cent(soma * fator - total), custoTotal = 0;
      for (const [k, it] of r.itens.entries()) {
        const preco = cent(it.preco * fator);
        const bruto = cent(it.quantidade * preco);
        const desconto = k === r.itens.length - 1 ? cent(resta) : cent(soma ? (soma * fator - total) * (bruto / (soma * fator)) : 0);
        resta = cent(resta - desconto);
        const { rows: [linha] } = await c.query(
          `INSERT INTO venda_item (venda_id, casa_id, descricao, quantidade, preco_unitario, desconto)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`, [venda.id, casaId, it.produto, it.quantidade, preco, desconto]);
        const e = await baixaNaVenda(c, casaId, { produto: it.produto, quantidade: it.quantidade, vendaId: venda.id });
        if (e) {
          await c.query('UPDATE venda_item SET produto_id = $2, custo_unitario = $3 WHERE id = $1', [linha.id, e.produto.id, e.produto.custo]);
          custoTotal += e.produto.custo * it.quantidade;
          // o aviso de estoque que vai na resposta: o do item que ficou baixo, se houver
          if (!e.servico && (!estoque || e.baixo || e.negativo)) estoque = e;
        }
      }
      if (total < soma) await c.query('UPDATE venda SET desconto = $2 WHERE id = $1', [venda.id, cent(soma - total)]);
      await c.query('UPDATE venda SET custo_total = $2 WHERE id = $1', [venda.id, cent(custoTotal)]);
    } else {
      // A linha tem que fechar com o total: 3 itens por 10 dava 3,33 × 3 = 9,99.
      // O preço arredonda para cima e a sobra vira desconto da linha — junto com
      // o desconto dito ("vendi 100 menos 10 de desconto").
      const qtd = r.quantidade ?? 1;
      const descontoDito = r.desconto > 0 ? cent(r.desconto) : 0;
      const bruto = cent(total + descontoDito);
      let preco = r.quantidade ? cent(r.precoUnitario ?? bruto / qtd) : bruto;
      if (r.quantidade && r.precoUnitario == null && cent(qtd * preco) < bruto) preco = Math.ceil((bruto / qtd) * 100 - 1e-6) / 100;
      const descontoLinha = Math.max(0, cent(cent(qtd * preco) - total));
      const { rows: [item] } = await c.query(
        `INSERT INTO venda_item (venda_id, casa_id, descricao, quantidade, preco_unitario, desconto)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [
          venda.id, casaId,
          r.aReceber || r.atraso ? `Conta a receber${r.referencia ? `: ${r.referencia}` : ''}` : (r.produto ?? 'Venda'),
          qtd, preco, descontoLinha,
        ],
      );
      if (descontoDito) await c.query('UPDATE venda SET desconto = $2 WHERE id = $1', [venda.id, descontoDito]);

      // Produto cadastrado: baixa o estoque e grava o custo do cadastro no item.
      // É isso que faz "o que vale mais a pena vender" ter margem de verdade.
      estoque = await baixaNaVenda(c, casaId, { produto: r.produto, quantidade: r.quantidade, vendaId: venda.id });
      if (estoque) {
        await c.query('UPDATE venda_item SET produto_id = $2, custo_unitario = $3 WHERE id = $1',
          [item.id, estoque.produto.id, estoque.produto.custo]);
        await c.query('UPDATE venda SET custo_total = $2 WHERE id = $1',
          [venda.id, cent(estoque.produto.custo * r.quantidade)]);
      }
    }

    // Sem cliente é venda à vista; com cliente vira conta a receber — a não ser
    // que venha dito que já foi paga (Pix recebido, nota sem vencimento).
    const aVista = !clienteId || r.aVista === true;
    // a prazo: confere o limite de crédito e os atrasos do cliente (credito.js)
    // conta atrasada que já existia ("o João não pagou 500") não é crédito novo: só se anota
    if (!aVista && !r.atraso) {
      const ok = podeVenderAPrazo(await creditoDoCliente(casaId, clienteId, hoje), total);
      if (!ok.ok) throw new CreditoRecusado(nomeCliente, ok.motivo);
    }
    const quantas = aVista ? 1 : (r.parcelas ?? 1);
    // conta a receber com "não sei" vence hoje: supor 30 dias seria inventar
    // "não sei" a data: conta a receber avulsa vence hoje; venda fiado, em 30
    // dias — e nos dois casos a resposta DIZ o que foi suposto
    const primeiro = aVista ? hoje : (r.vencimentoEm ?? (r.semData ? (r.aReceber ? hoje : vencimento(hoje, null)) : vencimento(hoje, r.diaVencimento)));
    const partes = divideEmParcelas(total, quantas, primeiro);

    for (const p of partes) {
      await c.query(
        `INSERT INTO movimento
           (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria,
            cliente_id, carteira_id, venda_id, valor_baixado, parcela_n, parcela_total, baixado_em)
         VALUES ($1,'entrada',$2,$3,$4,$5,'negocio','venda',$6,$7,$8,$9,$10,$11,$12)`,
        [
          casaId, p.valor, hoje, p.vencimento,
          aVista ? 'baixado' : 'pendente',
          clienteId, carteira, venda.id,
          aVista ? p.valor : 0,
          quantas > 1 ? p.n : null,
          quantas > 1 ? quantas : null,
          aVista ? hoje : null,
        ],
      );
    }

    await marcaOperacao(c, casaId, r.operacaoId);
    return { numero, total, aVista, partes, cliente: nomeCliente ?? r.cliente, estoque, doCadastro: r.doCadastro ?? false, itens: r.itens?.length > 1 ? r.itens : null, precoUnitario: r.precoUnitario ?? null, quantidade: r.quantidade ?? null,
      aReceber: !!r.aReceber, semData: !!r.semData, referencia: r.referencia ?? null, novos };
  });
}

export async function registraGasto(casaId, r, hoje) {
  return transacao(async (c) => {
    const novos = [];
    const fornecedorId = r.fornecedor
      ? await achaOuCria(c, 'fornecedor', casaId, r.fornecedor, novos) : null;
    const carteira = await carteiraPadrao(c, casaId);
    const total = cent(r.valor);
    const quantas = r.parcelas ?? 1;
    // conta a pagar: vence na data dita; "não sei" vence hoje (e a resposta diz isso)
    const primeiro = r.vencimentoEm ?? (r.diaVencimento ? vencimento(hoje, r.diaVencimento) : hoje);
    const partes = divideEmParcelas(total, quantas, primeiro);
    const aVista = !r.aPagar && quantas === 1 && !r.diaVencimento && !r.vencimentoEm;
    // "paguei 1200 de aluguel dia 10": pago no dia 10 (dito na frase), não hoje
    const quando = aVista && r.dataPagamento && r.dataPagamento <= hoje ? r.dataPagamento : hoje;
    // o que foi o gasto ("aluguel", "material") vai cifrado — ver cifra.js
    const desc = cifra(r.descricao);

    for (const p of partes) {
      await c.query(
        `INSERT INTO movimento
           (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria,
            fornecedor_id, carteira_id, valor_baixado, parcela_n, parcela_total, baixado_em,
            descricao_cifrada, descricao_chave)
         VALUES ($1,'saida',$2,$3,$4,$5,'negocio',$11,$6,$7,$8,$9,$10,$12,$13,$14)`,
        [
          casaId, p.valor, aVista ? quando : hoje, aVista ? quando : p.vencimento,
          aVista ? 'baixado' : 'pendente',
          fornecedorId, carteira,
          aVista ? p.valor : 0,
          quantas > 1 ? p.n : null,
          quantas > 1 ? quantas : null,
          r.categoria ?? 'outros_neg',
          aVista ? quando : null,
          desc?.dado ?? null,
          desc?.versao ?? null,
        ],
      );
    }
    // "comprei 50 camisetas a 20 cada": se camiseta já é produto, entra no
    // estoque na mesma transação. Se não é, a confirmação ensina a cadastrar —
    // criar produto a partir de qualquer compra encheria o estoque de café.
    let estoque = null, produtoNovo = null;
    if (r.produto && r.quantidade) {
      const existe = await achaProduto(casaId, r.produto, c);
      if (existe && existe.tipo === 'produto') {
        estoque = await entradaDeEstoque(casaId,
          { produto: r.produto, quantidade: r.quantidade, custoUnitario: r.precoUnitario, motivo: 'compra' }, c);
      }
      // Estoque é de PRODUTO cadastrado. Compra de algo que não é produto
      // ("5 pacotes de café", "2 pneus" para uso) é só gasto — a sugestão de
      // "controlar o estoque" era ruído. Quem quer controlar, cadastra.
    }
    await marcaOperacao(c, casaId, r.operacaoId);
    const deveAoFornecedor = fornecedorId ? await emAbertoCom(c, casaId, fornecedorId) : null;
    return { total, aVista, partes, descricao: r.descricao, fornecedor: r.fornecedor, estoque, produtoNovo,
      quantidade: r.quantidade ?? null, aPagar: !aVista, semData: !!r.semData, deveAoFornecedor, novos };
  });
}

/** Quanto ainda está em aberto com um fornecedor. */
async function emAbertoCom(c, casaId, fornecedorId) {
  const r = await c.query(
    `SELECT COALESCE(SUM(valor - valor_baixado), 0) AS aberto FROM movimento
      WHERE casa_id = $1 AND fornecedor_id = $2 AND tipo = 'saida' AND situacao = 'pendente'
        AND cancelado_em IS NULL AND valor > valor_baixado`, [casaId, fornecedorId]);
  return Number(r.rows[0].aberto);
}

const semAcentoMin = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/^(a |o )?(conta|boleto|fatura|parcela)s?( de| da| do)?\s+/, '').replace(/\s+/g, ' ').trim();

/**
 * "paguei 500 pra Distribuidora" / "paguei 180 de luz": se há conta a pagar
 * em aberto que é esta, é o PAGAMENTO dela — baixa em vez de lançar gasto
 * novo (senão a mesma saída contaria duas vezes). Devolve null quando não há
 * conta que seja claramente esta: aí é gasto novo.
 *
 * Com fornecedor: baixa a conta de valor exato, ou da mais antiga para a mais
 * nova. `soValorExato`: a frase disse o que foi ("paguei 300 de frete pra X")
 * — só baixa se houver uma conta desse valor.
 * Sem fornecedor: só a conta com a mesma descrição ("conta de luz" ↔ "luz");
 * sem descrição, a de mesmo valor e mesma categoria (não "outros").
 */
export async function pagaContaAberta(casaId, r, hoje, { soValorExato = false } = {}) {
  return transacao(async (c) => {
    let f = null;
    let abertas;
    const colunas = 'id, valor, valor_baixado, situacao, baixado_em::text, data_caixa::text, categoria, descricao_cifrada, descricao_chave';
    const igual = (x) => Math.abs(Number(x.valor) - Number(x.valor_baixado) - r.valor) < 0.005;
    if (r.fornecedor) {
      f = (await c.query(
        `SELECT id, nome FROM fornecedor WHERE casa_id = $1 AND ${semAcentoSql('nome')} = ${semAcentoSql('$2')} ORDER BY criado_em LIMIT 1`,
        [casaId, r.fornecedor])).rows[0];
      if (!f) return null;
      // dois "paguei" ao mesmo tempo não podem baixar a mesma conta duas vezes
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))', [f.id]);
      abertas = (await c.query(
        `SELECT ${colunas} FROM movimento
          WHERE casa_id = $1 AND fornecedor_id = $2 AND tipo = 'saida' AND situacao = 'pendente'
            AND cancelado_em IS NULL AND valor > valor_baixado
          ORDER BY data_caixa, criado_em`, [casaId, f.id])).rows;
      if (!abertas.length) return null;
      const exata = abertas.find(igual);
      if (exata) abertas = [exata];
      else if (soValorExato) return null;
    } else {
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 1))', [casaId]);
      const todas = (await c.query(
        `SELECT ${colunas} FROM movimento
          WHERE casa_id = $1 AND fornecedor_id IS NULL AND tipo = 'saida' AND bolso = 'negocio'
            AND situacao = 'pendente' AND cancelado_em IS NULL AND valor > valor_baixado
          ORDER BY data_caixa, criado_em`, [casaId])).rows;
      const alvo = semAcentoMin(r.descricao);
      const mesmaCoisa = (x) => {
        const d = semAcentoMin(x.descricao_cifrada ? decifra(x.descricao_cifrada, x.descricao_chave) : '');
        return !!alvo && !!d && (d === alvo || d.includes(alvo) || alvo.includes(d));
      };
      // valor diferente só vale para conta que já venceu ou vence em 15 dias, e
      // de valor parecido (±30%): "paguei 400 pro contador" não é a conta fixa
      // de R$ 300 do mês que vem — é outro gasto
      const limite = new Date(Date.parse(`${hoje}T12:00:00Z`) + 15 * 86400000).toISOString().slice(0, 10);
      const parecida = (x) => {
        const falta = Number(x.valor) - Number(x.valor_baixado);
        return String(x.data_caixa ?? '') <= limite && Math.abs(falta - r.valor) <= 0.3 * falta;
      };
      const porDescricao = todas.filter(mesmaCoisa);
      // disse o que foi ("de internet") e não bate com nenhuma: é outra despesa
      const escolhida = porDescricao.find(igual) ?? porDescricao.find(parecida)
        ?? (alvo ? null : todas.find((x) => igual(x) && x.categoria === r.categoria && r.categoria !== 'outros_neg'));
      if (!escolhida) return null;
      abertas = [escolhida];
    }

    let sobra = cent(r.valor);
    let quitadas = 0;
    const antes = [];
    for (const conta of abertas) {
      if (sobra <= 0) break;
      antes.push({ id: conta.id, valor_baixado: Number(conta.valor_baixado), situacao: conta.situacao, baixado_em: conta.baixado_em });
      const falta = cent(Number(conta.valor) - Number(conta.valor_baixado));
      const paga = Math.min(falta, sobra);
      const total = cent(Number(conta.valor_baixado) + paga);
      await c.query(
        `UPDATE movimento SET valor_baixado = $2,
            situacao = CASE WHEN $2 >= valor THEN 'baixado' ELSE 'pendente' END,
            baixado_em = $3::date
          WHERE id = $1`, [conta.id, total, hoje]);
      if (total >= Number(conta.valor)) quitadas++;
      sobra = cent(sobra - paga);
    }
    // pagou mais do que devia: o que passou saiu do caixa — vira gasto pago,
    // senão o saldo ficaria errado
    if (sobra > 0) {
      const carteira = await carteiraPadrao(c, casaId);
      await c.query(
        `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria,
                                fornecedor_id, carteira_id, valor_baixado, baixado_em)
         VALUES ($1, 'saida', $2, $3, $3, 'baixado', 'negocio', $4, $5, $6, $2, $3)`,
        [casaId, sobra, hoje, r.categoria ?? 'outros_neg', f?.id ?? null, carteira]);
    }
    await marcaOperacao(c, casaId, r.operacaoId);
    const primeira = abertas[0];
    const conta = primeira.descricao_cifrada ? decifra(primeira.descricao_cifrada, primeira.descricao_chave) : null;
    const aindaDeve = f ? await emAbertoCom(c, casaId, f.id)
      : cent(abertas.reduce((s2, x) => s2 + Number(x.valor), 0) - abertas.reduce((s2, x) => s2 + Number(x.valor_baixado), 0) - (cent(r.valor) - sobra));
    return { pago: cent(r.valor), quitadas, fornecedor: f?.nome ?? null, conta, aindaDeve: Math.max(0, aindaDeve), excedente: sobra > 0 ? sobra : 0, antes };
  });
}

/**
 * "cadastrar fornecedor X" / "novo cliente Y". Não cria dois com o mesmo nome
 * (maiúscula não conta). Devolve se é novo e quanto já está em aberto.
 */
/**
 * Quem pode ser "José" quando existem José Silva e José Santos.
 *
 * Duas passadas, nesta ordem, e a ordem é o que importa:
 *   1. nome EXATO (sem acento, sem caixa). Se existe um "José" cadastrado
 *      assim, é ele — quem escreveu o nome inteiro não está em dúvida.
 *   2. só então, nome como primeira palavra de outros ("José" → "José Silva").
 *
 * Sem a primeira passada, quem tem um cliente chamado exatamente "José" nunca
 * mais conseguiria lançar nada para ele sem escolher numa lista.
 *
 * Devolve sempre a lista. Quem chama decide: zero é "não achei", um é o
 * cliente, e mais de um é pergunta — nunca escolha no escuro.
 */
export async function candidatosDeCliente(casaId, nome, c = null) {
  const q = c ? (s, p) => c.query(s, p) : consulta;
  const limpo = String(nome ?? '').replace(/\s+/g, ' ').trim();
  if (!limpo) return [];

  const exato = await q(
    `SELECT id, nome FROM cliente WHERE casa_id = $1 AND ${semAcentoSql('nome')} = ${semAcentoSql('$2')}
      ORDER BY criado_em`, [casaId, limpo]);
  if (exato.rowCount) return exato.rows;

  // "José" casa com "José Silva", mas não com "Josefa" — o espaço depois do
  // nome é o que separa uma palavra inteira de um pedaço de palavra.
  const comeco = await q(
    `SELECT id, nome FROM cliente WHERE casa_id = $1
        AND ${semAcentoSql('nome')} LIKE ${semAcentoSql('$2')} || ' %'
      ORDER BY criado_em`, [casaId, limpo]);
  return comeco.rows;
}

/**
 * O cliente que JÁ usa este WhatsApp (outro que não `exceto`), ou null.
 *
 * Um WhatsApp é de um cliente só: é por ele que a cobrança abre na conversa, e
 * dois clientes no mesmo número mandariam a cobrança de um para o outro.
 * Compara todas as formas em que o número pode estar guardado — com e sem 55,
 * com e sem o nono dígito — porque cadastro antigo guardava sem o país.
 */
export async function clienteComTelefone(casaId, telefone, exceto = null, c = null) {
  const tel = paraWhats(telefone);
  if (!tel) return null;
  const nac = nacional(`+${tel}`);
  const formas = [...new Set([tel, ...(nac ? variacoes(nac).flatMap((v) => [v, `55${v}`]) : [])])];
  const sql = `SELECT id, nome FROM cliente WHERE casa_id = $1 AND telefone = ANY($2::text[])
                AND ($3::uuid IS NULL OR id <> $3::uuid) ORDER BY criado_em LIMIT 1`;
  const r = c ? await c.query(sql, [casaId, formas, exceto]) : await consulta(sql, [casaId, formas, exceto]);
  return r.rows[0] ?? null;
}

export async function cadastraNome(casaId, tabela, nome, telefone = null) {
  if (!['fornecedor', 'cliente'].includes(tabela)) throw new Error('tabela inválida');
  const limpo = String(nome).replace(/\s+/g, ' ').trim();
  // guardado normalizado: é daqui que a cobrança monta o link do WhatsApp
  const tel = tabela === 'cliente' ? paraWhats(telefone) : null;
  return transacao(async (c) => {
    const ja = (await c.query(`SELECT id, nome FROM ${tabela} WHERE casa_id = $1 AND ${semAcentoSql('nome')} = ${semAcentoSql('$2')} ORDER BY criado_em LIMIT 1`, [casaId, limpo])).rows[0];
    const id = ja?.id ?? await achaOuCria(c, tabela, casaId, limpo);
    // telefone novo sobrescreve o antigo; frase sem telefone não apaga o que já havia.
    // Número que já é de OUTRO cliente não é gravado: o cadastro entra, o número não.
    const dono = tel ? await clienteComTelefone(casaId, tel, id, c) : null;
    if (tel && !dono) await c.query('UPDATE cliente SET telefone = $2 WHERE id = $1', [id, tel]);
    const lado = tabela === 'fornecedor' ? 'saida' : 'entrada';
    const aberto = Number((await c.query(
      `SELECT COALESCE(SUM(valor - valor_baixado), 0) AS a FROM movimento
        WHERE casa_id = $1 AND ${tabela}_id = $2 AND tipo = $3 AND situacao = 'pendente' AND cancelado_em IS NULL`,
      [casaId, id, lado])).rows[0].a);
    return { novo: !ja, nome: ja?.nome ?? limpo, aberto, tabela, telefone: dono ? null : tel, telefoneDe: dono?.nome ?? null, telefonePedido: dono ? tel : null };
  });
}

/**
 * Baixa o recebimento na conta mais antiga em aberto daquele cliente.
 * Sobrando valor, vai descendo para as seguintes.
 */
export async function registraRecebimento(casaId, r, hoje = null) {
  return transacao(async (c) => {
    // "recebi 300 do José" com dois Josés: perguntar. Baixar num dos dois no
    // escuro deixa TODOS os totais certos e a dívida na pessoa errada — o erro
    // mais caro do sistema, porque nenhum relatório o denuncia.
    const candidatos = await candidatosDeCliente(casaId, r.cliente ?? '', c);
    if (candidatos.length > 1) return { ambiguo: true, cliente: r.cliente, candidatos };
    const cliente = candidatos[0];
    if (!cliente) return { semCliente: true, cliente: r.cliente };

    // Dois "recebi 300" ao mesmo tempo liam as mesmas contas em aberto e os
    // dois respondiam "quitada" — o segundo pagamento sumia calado. Serializado
    // por cliente, o segundo lê o que o primeiro já baixou e avisa que sobrou.
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))', [cliente.id]);

    const abertas = (await c.query(
      `SELECT id, valor, valor_baixado, situacao, baixado_em::text FROM movimento
        WHERE casa_id = $1 AND cliente_id = $2 AND tipo = 'entrada'
          AND situacao = 'pendente' AND cancelado_em IS NULL
        ORDER BY data_caixa`,
      [casaId, cliente.id],
    )).rows;

    let sobra = cent(r.valor);
    let quitadas = 0;
    // o que cada conta era antes: é o que o "desfazer" devolve (operacoes.js)
    const antes = [];
    for (const conta of abertas) {
      if (sobra <= 0) break;
      antes.push({ id: conta.id, valor_baixado: Number(conta.valor_baixado), situacao: conta.situacao, baixado_em: conta.baixado_em });
      const falta = cent(Number(conta.valor) - Number(conta.valor_baixado));
      const paga = Math.min(falta, sobra);
      const total = cent(Number(conta.valor_baixado) + paga);
      // baixado_em é a data do ÚLTIMO pagamento, mesmo quando é parcial:
      // sem isso, dinheiro que entrou em partes sumia do extrato e do livro caixa
      await c.query(
        `UPDATE movimento SET valor_baixado = $2,
            situacao = CASE WHEN $2 >= valor THEN 'baixado' ELSE 'pendente' END,
            baixado_em = COALESCE($3::date, current_date)
          WHERE id = $1`,
        [conta.id, total, hoje],
      );
      if (total >= Number(conta.valor)) quitadas++;
      sobra = cent(sobra - paga);
    }

    // Pagou mais do que devia (ou não devia nada): o dinheiro entrou mesmo
    // assim. Só quando havia conta — sem conta, o servidor pergunta antes.
    if (sobra > 0 && abertas.length) {
      await entradaAVista(c, casaId, { clienteId: cliente.id, valor: sobra, hoje: hoje ?? new Date().toISOString().slice(0, 10), descricao: 'Recebido além do que devia' });
      await marcaOperacao(c, casaId, r.operacaoId);
    }

    const resto = (await c.query(
      `SELECT COALESCE(SUM(valor - valor_baixado), 0) AS falta FROM movimento
        WHERE casa_id = $1 AND cliente_id = $2 AND tipo = 'entrada'
          AND situacao = 'pendente' AND cancelado_em IS NULL`,
      [casaId, cliente.id],
    )).rows[0];

    return {
      recebido: cent(r.valor),
      quitadas,
      semConta: abertas.length === 0,
      aindaDeve: Number(resto.falta),
      // pagou mais do que devia: o troco não vira crédito, então tem que ser dito
      excedente: sobra > 0 ? sobra : 0,
      // o nome como está cadastrado ("Ana"), não como foi digitado ("ana")
      cliente: cliente.nome ?? r.cliente,
      antes,
    };
  });
}

/**
 * Baixa de UM título específico — o "Receber" da linha, no site.
 *
 * No chat, "recebi 300 do João" desce pelas contas dele da mais antiga para a
 * mais nova, porque a frase não diz qual. No site a pessoa CLICA na conta que
 * foi paga: não há o que adivinhar, e baixar outra seria desobedecer.
 *
 * Mais que o saldo do título não entra: o excedente de um título não é
 * pagamento de outro sem alguém dizer isso. Volta `{ excede, saldo }` e a tela
 * explica. `antes` tem o mesmo formato do registraRecebimento — é o que faz o
 * "desfazer" do Histórico funcionar igual para o que veio do site.
 */
export async function recebeTitulo(casaId, movimentoId, valor, dia, operacaoId = null) {
  return transacao(async (c) => {
    const t = (await c.query(
      `SELECT m.id, m.valor, m.valor_baixado, m.situacao, m.baixado_em::text, m.cliente_id, cl.nome AS cliente
         FROM movimento m LEFT JOIN cliente cl ON cl.id = m.cliente_id
        WHERE m.id = $1 AND m.casa_id = $2 AND m.tipo = 'entrada' AND m.cancelado_em IS NULL
        FOR UPDATE OF m`, [movimentoId, casaId])).rows[0];
    if (!t) return { naoAchei: true };
    const saldo = cent(Number(t.valor) - Number(t.valor_baixado));
    if (t.situacao !== 'pendente' || saldo <= 0) return { jaPago: true, cliente: t.cliente };
    const v = cent(valor);
    if (!(v > 0)) return { invalido: true };
    if (v > saldo + 0.005) return { excede: true, saldo, cliente: t.cliente };

    const antes = [{ id: t.id, valor_baixado: Number(t.valor_baixado), situacao: t.situacao, baixado_em: t.baixado_em }];
    const total = cent(Number(t.valor_baixado) + v);
    await c.query(
      `UPDATE movimento SET valor_baixado = $2,
          situacao = CASE WHEN $2 >= valor THEN 'baixado' ELSE 'pendente' END,
          baixado_em = $3::date
        WHERE id = $1`, [t.id, total, dia]);
    const falta = t.cliente_id ? Number((await c.query(
      `SELECT COALESCE(SUM(valor - valor_baixado), 0) AS f FROM movimento
        WHERE casa_id = $1 AND cliente_id = $2 AND tipo = 'entrada' AND situacao = 'pendente' AND cancelado_em IS NULL`,
      [casaId, t.cliente_id])).rows[0].f) : 0;
    return {
      recebido: v, quitadas: total >= Number(t.valor) ? 1 : 0, quitou: total >= Number(t.valor),
      restaNoTitulo: cent(Number(t.valor) - total), aindaDeve: falta, excedente: 0,
      cliente: t.cliente, antes, operacaoId,
    };
  });
}

/**
 * O "Pagar" do site: baixa de UMA conta a pagar, a que a pessoa clicou.
 *
 * O espelho do recebeTitulo: pagamento parcial deixa o resto em aberto, com o
 * mesmo vencimento; pagar mais que o saldo é recusado. Devolve `antes` no
 * mesmo formato, e o Histórico desfaz do mesmo jeito.
 */
export async function pagaTitulo(casaId, movimentoId, valor, dia, operacaoId = null) {
  return transacao(async (c) => {
    const t = (await c.query(
      `SELECT m.id, m.valor, m.valor_baixado, m.situacao, m.baixado_em::text, m.fornecedor_id, f.nome AS fornecedor
         FROM movimento m LEFT JOIN fornecedor f ON f.id = m.fornecedor_id
        WHERE m.id = $1 AND m.casa_id = $2 AND m.tipo = 'saida' AND m.cancelado_em IS NULL
        FOR UPDATE OF m`, [movimentoId, casaId])).rows[0];
    if (!t) return { naoAchei: true };
    const saldo = cent(Number(t.valor) - Number(t.valor_baixado));
    if (t.situacao !== 'pendente' || saldo <= 0) return { jaPago: true };
    const v = cent(valor);
    if (!(v > 0)) return { invalido: true };
    if (v > saldo + 0.005) return { excede: true, saldo };

    const antes = [{ id: t.id, valor_baixado: Number(t.valor_baixado), situacao: t.situacao, baixado_em: t.baixado_em }];
    const total = cent(Number(t.valor_baixado) + v);
    await c.query(
      `UPDATE movimento SET valor_baixado = $2,
          situacao = CASE WHEN $2 >= valor THEN 'baixado' ELSE 'pendente' END,
          baixado_em = $3::date
        WHERE id = $1`, [t.id, total, dia]);
    return {
      pago: v, quitou: total >= Number(t.valor), restaNoTitulo: cent(Number(t.valor) - total),
      fornecedor: t.fornecedor, antes, operacaoId,
    };
  });
}

/**
 * "João não pagou os R$ 1.500 que venciam dia 10".
 *
 * Se o João já tem essa conta em aberto, não duplica — só devolve a situação.
 * Se não tem, registra a conta a receber já vencida: "venciam dia 10" dito no
 * dia 22 é o dia 10 DESTE mês; dito no dia 5, é o do mês passado. (A regra de
 * vencimento da venda empurra dia passado para o mês que vem — aqui é o oposto.)
 */
export async function registraAtraso(casaId, r, hoje) {
  const situacao = async () => {
    const cli = (await consulta(`SELECT id, nome FROM cliente WHERE casa_id = $1 AND ${semAcentoSql('nome')} = ${semAcentoSql('$2')} ORDER BY criado_em LIMIT 1`, [casaId, r.cliente])).rows[0];
    if (!cli) return null;
    const a = (await consulta(
      `SELECT COALESCE(SUM(valor - valor_baixado), 0) AS aberto,
              COALESCE(SUM(valor - valor_baixado) FILTER (WHERE data_caixa < $3::date), 0) AS vencido,
              MIN(data_caixa) FILTER (WHERE data_caixa < $3::date)::text AS mais_velha,
              array_agg(round(valor - valor_baixado, 2)) AS contas
         FROM movimento
        WHERE casa_id = $1 AND cliente_id = $2 AND tipo = 'entrada' AND situacao = 'pendente'
          AND cancelado_em IS NULL AND valor > valor_baixado`, [casaId, cli.id, hoje])).rows[0];
    return { nome: cli.nome, aberto: Number(a.aberto), vencido: Number(a.vencido), maisVelha: a.mais_velha,
      contas: (a.contas ?? []).filter((x) => x !== null).map(Number) };
  };

  let antes = await situacao();
  const jaTem = antes && r.valor && antes.contas.some((v) => Math.abs(v - r.valor) < 0.005);
  let registrou = false;
  let venc = null;
  let criados = [];
  if (r.valor && !jaTem) {
    const [a, m, d] = hoje.split('-').map(Number);
    if (r.vencimentoEm) {
      venc = r.vencimentoEm;                  // data dita: "15/08"
    } else if (r.semData || !r.diaVencimento) {
      venc = hoje;                            // "não sei": vence hoje, e a resposta diz isso
    } else {
      const dia = r.diaVencimento;
      // o dia informado, neste mês se já passou, senão no mês anterior
      let ano = a, mes = m;
      if (dia > d) { mes -= 1; if (mes === 0) { mes = 12; ano -= 1; } }
      const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
      venc = `${ano}-${String(mes).padStart(2, '0')}-${String(Math.min(dia, ultimo)).padStart(2, '0')}`;
    }
    const novos = [];
    // A data do registro é HOJE e o vencimento é o dia dito. Gravar com a data do
    // vencimento jogava a venda no mês passado ("venciam dia 20" dito em 05/10
    // virava venda de 20/09) e mudava o faturamento de um mês já fechado.
    const x = await registraVenda(casaId, { valor: r.valor, cliente: r.cliente, vencimentoEm: venc, parcelas: 1, atraso: true, referencia: r.referencia ?? null, operacaoId: r.operacaoId, novos }, hoje);
    // não gravou (cliente ambíguo, crédito travado, sem estoque): não dizer "anotei"
    if (x?.ambiguo || x?.semCredito || x?.semEstoque) return { ...x, cliente: r.cliente, registrou: false, valor: r.valor ?? null };
    criados = novos;
    registrou = true;
    antes = await situacao();
  }
  const diasAtraso = (iso) => Math.max(0, Math.round((Date.parse(`${hoje}T12:00:00Z`) - Date.parse(`${iso}T12:00:00Z`)) / 86400000));
  return {
    cliente: antes?.nome ?? r.cliente,
    registrou,
    valor: r.valor ?? null,
    vencimento: venc ?? antes?.maisVelha ?? null,
    diasAtraso: (venc ?? antes?.maisVelha) ? diasAtraso(venc ?? antes.maisVelha) : 0,
    aberto: antes?.aberto ?? 0,
    vencido: antes?.vencido ?? 0,
    semNada: !antes || antes.aberto === 0,
    referencia: r.referencia ?? null,
    semData: registrou && !r.vencimentoEm && !r.diaVencimento,
    novos: criados,
  };
}

// ------------------------------------------------------------ confirmações

const dataLonga = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** No formato do documento de planos: quem, quanto, desde quando, total em aberto. */
export function confirmaAtraso(x, completo = true) {
  if (x.semNada && !x.registrou) {
    return `Não tenho nada em aberto de ${x.cliente}. Se ele deve, me diga quanto: _${x.cliente} não pagou 500 que venciam dia 10_`;
  }
  if (!completo) {
    return `Anotei: ${x.cliente} deve ${dinheiro(x.valor ?? x.aberto)}${x.vencimento ? `, venceu em ${dataLonga(x.vencimento)}` : ''}.`;
  }
  const p = [x.diasAtraso > 0 ? `*${x.cliente} está inadimplente.*` : `*${x.cliente} tem conta em aberto.*`];
  if (!x.registrou && x.valor) p.push('_Essa conta já estava anotada — não registrei de novo._');
  if (x.valor) p.push(`Valor: ${dinheiro(x.valor)}${x.referencia ? ` (${x.referencia})` : ""}`);
  if (x.vencimento) p.push(`Vencimento: ${dataLonga(x.vencimento)}`);
  if (x.diasAtraso > 0) p.push(`Dias em atraso: ${x.diasAtraso}`);
  if (x.semData) p.push("_Sem a data de vencimento, anotei como vencendo hoje. Se souber a data, mande: errei, venceu 15/08_");
  p.push(`Total em aberto de ${x.cliente}: *${dinheiro(x.aberto)}*`);
  return p.join('\n');
}

export function confirmaVenda(x) {
  if (x.aReceber) {
    const p = [`Anotei: conta a receber de *${dinheiro(x.total)}* de ${x.cliente}${x.referencia ? ` (${x.referencia})` : ''}.`];
    p.push(x.partes.length > 1
      ? `${x.partes.length}x de ${dinheiro(x.partes[0].valor)}, a primeira em ${dataBR(x.partes[0].vencimento)}.`
      : `Vence em ${dataBR(x.partes[0].vencimento)}.`);
    if (x.semData) p.push('_Sem a data, anotei vencendo hoje. Se souber, mande: errei, vence 15/10_');
    p.push(`Quando ${x.cliente} pagar, mande: _recebi ${naFrase(x.total)} de ${x.cliente}_`);
    return p.join('\n');
  }
  const p = [`Anotei: venda #${x.numero} de *${dinheiro(x.total)}*`];
  if (x.cliente) p[0] += ` para ${x.cliente}`;
  if (x.aVista) p.push('Recebido na hora.');
  else if (x.partes.length > 1) {
    p.push(`${x.partes.length}x de ${dinheiro(x.partes[0].valor)}, a primeira em ${dataBR(x.partes[0].vencimento)}.`);
  } else {
    p.push(`Para receber até ${dataBR(x.partes[0].vencimento)}.`);
  }
  if (x.semData && !x.aVista) p.push('_Sem a data, coloquei para daqui a 30 dias. Se souber, mande: errei, vence 15/10_');
  if (x.itens?.length > 1) {
    p.push(x.itens.map((i) => `• ${String(i.quantidade).replace('.', ',')} × ${i.produto} — ${dinheiro(i.preco)}`).join('\n'));
    const soma = x.itens.reduce((s, i) => s + i.quantidade * i.preco, 0);
    if (Math.abs(soma - x.total) > 0.005) p.push(x.total < soma ? `(desconto de ${dinheiro(soma - x.total)} sobre os preços do cadastro)` : '(o total que você disse, acima dos preços do cadastro)');
    else if (x.doCadastro) p.push('(preços do cadastro)');
  } else if (x.doCadastro && x.precoUnitario) p.push(`(${x.quantidade} × ${dinheiro(x.precoUnitario)}, preço do cadastro)`);
  const e = avisoDeEstoque(x.estoque);
  if (e) p.push(e);
  return p.join('\n');
}

export function confirmaGasto(x) {
  const oque = x.descricao ? ` (${x.descricao})` : '';
  const quem = x.fornecedor ? ` para ${x.fornecedor}` : '';
  const p = [x.aVista
    ? `Anotei: gasto de *${dinheiro(x.total)}*${x.descricao ? ` com ${x.descricao}` : ''}${quem}. Pago.`
    : `Anotei: conta a pagar de *${dinheiro(x.total)}*${oque}${quem}.`];
  if (!x.aVista) {
    p.push(x.partes.length > 1
      ? `${x.partes.length}x de ${dinheiro(x.partes[0].valor)}, a primeira em ${dataBR(x.partes[0].vencimento)}.`
      : `Vence em ${dataBR(x.partes[0].vencimento)}.`);
    if (x.semData) p.push('_Sem a data, anotei vencendo hoje. Se souber, mande: errei, vence 15/10_');
    if (x.fornecedor && x.deveAoFornecedor > 0) p.push(`Total que você deve a ${x.fornecedor}: *${dinheiro(x.deveAoFornecedor)}*`);
    p.push(`Quando pagar, mande: _paguei ${naFrase(x.partes[0].valor)}${x.fornecedor ? ` pra ${x.fornecedor}` : x.descricao ? ` de ${x.descricao}` : ''}_`);
  }
  if (x.estoque?.produto) {
    const n = Number(x.estoque.produto.estoque).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
    p.push(`Entrou no estoque: agora são ${n} de ${x.estoque.produto.nome.toLowerCase()}.`);
  }
  return p.join('\n');
}

/** Pagamento de conta a pagar que já estava anotada. */
export function confirmaPagamento(x) {
  const quem = x.fornecedor ? ` para ${x.fornecedor}` : x.conta ? ` — ${x.conta}` : '';
  const p = [`Pago: *${dinheiro(x.pago)}*${quem}.`];
  if (x.quitadas === 0) p.push('Pagamento parcial anotado na conta.');
  else if (x.antes.length > 1) p.push(`${x.quitadas} ${x.quitadas === 1 ? 'conta quitada' : 'contas quitadas'}.`);
  else p.push('Conta quitada.');
  if (x.fornecedor) p.push(x.aindaDeve > 0 ? `Você ainda deve ${dinheiro(x.aindaDeve)} para ${x.fornecedor}.` : `Não deve mais nada para ${x.fornecedor}.`);
  else if (x.aindaDeve > 0) p.push(`Falta pagar ${dinheiro(x.aindaDeve)} dessa conta.`);
  if (x.excedente > 0) p.push(`Os ${dinheiro(x.excedente)} que passaram do que você devia entraram como gasto pago.`);
  return p.join('\n');
}

/** "cadastrar fornecedor X" */
export function confirmaCadastro(x) {
  const forn = x.tabela === 'fornecedor';
  const repetido = x.telefoneDe
    ? `\n⚠️ O WhatsApp ${bonito(x.telefonePedido)} já é do cliente *${x.telefoneDe}*. Cada número fica com um cliente só, então não guardei em ${x.nome}.`
    : '';
  if (!x.novo) {
    return `*${x.nome}* já está cadastrado.${x.aberto > 0 ? ` ${forn ? 'Você deve' : 'Tem a receber'}: ${dinheiro(x.aberto)}.` : ''}${repetido}`;
  }
  if (forn) {
    return `Cadastrei o fornecedor *${x.nome}*.\nAgora é só lançar:\n• _comprei 2000 de mercadoria da ${x.nome} pra pagar dia 30_\n• _paguei 500 pra ${x.nome}_\nPara ver quanto deve: _quanto devo pra ${x.nome}?_ · todos: _fornecedores_`;
  }
  // Com telefone, a cobrança abre direto na conversa certa. Sem ele, o dono
  // ainda cobra pelo painel, mas escolhendo o contato na mão — vale avisar.
  const tel = x.telefone
    ? `\nWhatsApp: ${bonito(x.telefone)} — a cobrança dele já abre na conversa certa.`
    : `\n_Dica: com o telefone eu abro a cobrança direto na conversa — mande "cadastrar cliente ${x.nome} telefone 11 99999-8888"._`;
  return `Cadastrei o cliente *${x.nome}*.${repetido || tel}\nAgora é só lançar: _vendi 500 para ${x.nome}_ · _vou receber 300 de ${x.nome} dia 10_`;
}

export function confirmaRecebimento(x) {
  if (x.semCliente) return `Não achei ninguém chamado ${x.cliente} nas suas vendas.`;
  if (x.semConta) return `${x.cliente} não tem nada em aberto comigo. Quer que eu registre como venda?`;
  const p = [`Recebido: *${dinheiro(x.recebido)}* de ${x.cliente}.`];
  p.push(x.aindaDeve > 0
    ? `Ainda falta ${dinheiro(x.aindaDeve)}.`
    : 'Conta quitada.');
  if (x.excedente > 0) {
    p.push(`Os ${dinheiro(x.excedente)} a mais entraram no caixa como venda recebida de ${x.cliente}. Se era outra coisa, mande _desfazer_.`);
  }
  return p.join('\n');
}
