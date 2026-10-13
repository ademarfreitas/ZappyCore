/**
 * Do que o documento É para o que entra no livro.
 *
 * Duas metades:
 *   planoDoRegistro — puro: recebe a leitura (leitura.js) e decide o que
 *     lançar, com que datas e se já está pago. Testado sem banco.
 *   registraLeitura — grava o plano numa transação e devolve o que criou,
 *     para o "Desfazer".
 *
 * A regra que mais pesa: não contar duas vezes. Quem manda a foto do cupom
 * muitas vezes já escreveu "paguei 45 de gasolina"; quem manda a fatura do
 * cartão pode já ter lançado metade das compras. Gasto com o mesmo valor a até
 * 3 dias de distância é tratado como o mesmo gasto.
 */
import { transacao } from './banco.js';
import { registraVenda, registraRecebimento, achaOuCria, dinheiro } from './registro.js';
import { cifra } from './cifra.js';
import { marcaOperacao } from './operacoes.js';
import { guardaNumerosApagados } from './numero-venda.js';

const cent = (n) => Math.round(Number(n) * 100) / 100;

/** Data AAAA-MM-DD de verdade (não 2026-02-31), ou null. */
export function dataValida(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const t = Date.parse(`${s}T00:00:00Z`);
  return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== s ? null : s;
}

/** Valor que dá para gravar: positivo, com centavos, sem absurdo. */
export function valorValido(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 && n < 10_000_000 ? cent(n) : null;
}

const SUFIXOS = /\s*\b(ltda|me|epp|eireli|s\.?\/?a\.?|mei|comercio|com\.?)\.?$/i;

/** "SUPERMERCADO BOM PRECO LTDA" → "Supermercado Bom Preco". */
export function nomeDaParte(s) {
  let t = String(s ?? '').replace(/[^\p{L}\p{N}&'. -]/gu, ' ').replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 3; i++) t = t.replace(SUFIXOS, '').trim();
  if (!t || /^\d+$/.test(t)) return null;
  if (t === t.toUpperCase()) {
    t = t.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
      .replace(/\b(De|Da|Do|Das|Dos|E)\b/g, (x) => x.toLowerCase());
  }
  return t.slice(0, 60);
}

const curta = (s) => (s ? String(s).replace(/\s+/g, ' ').trim().slice(0, 60) : null);

/**
 * O que lançar. Nunca lança o que não leu direito: sem valor, não há registro.
 *
 * Devolve { tipo: 'nada' | 'gastos' | 'venda' | 'recebimento', ... }.
 */
export function planoDoRegistro(l, hoje) {
  const nat = l?.natureza;
  if (nat === 'nao_financeiro') return { tipo: 'nada', motivo: 'nao_financeiro' };
  if (nat === 'ilegivel' || !nat) return { tipo: 'nada', motivo: 'ilegivel' };

  // data no futuro em cupom é erro de leitura; fica hoje
  const dataDoc = (() => { const d = dataValida(l.data); return d && d <= hoje ? d : hoje; })();
  const parte = nomeDaParte(l.outraParte);
  const categoria = l.categoria ?? 'outros_neg';

  if (nat === 'fatura_cartao') {
    const venc = dataValida(l.vencimento) ?? hoje;
    const lancamentos = [];
    let estornos = 0, pagamentos = 0, invalidos = 0;
    for (const it of l.itens ?? []) {
      const valor = valorValido(it.valor);
      if (it.tipo === 'estorno') { if (valor) estornos = cent(estornos + valor); continue; }
      if (it.tipo === 'pagamento') { pagamentos++; continue; }
      if (!valor) { invalidos++; continue; }
      const d = dataValida(it.data);
      lancamentos.push({
        valor,
        dataFato: d && d <= venc ? d : dataDoc,
        dataCaixa: venc,
        pago: venc < hoje,
        fornecedor: null,
        descricao: curta(`${it.descricao ?? 'Cartão'}${it.parcela ? ` (${it.parcela})` : ''}`),
        categoria: it.tipo === 'encargo' ? 'impostos' : (it.categoria ?? 'outros_neg'),
        podeRepetir: false,
      });
    }
    if (!lancamentos.length) return { tipo: 'nada', motivo: 'fatura_vazia' };
    return {
      tipo: 'gastos', natureza: nat, lancamentos, emissor: parte, vencimento: venc,
      totalLido: valorValido(l.valorTotal), estornos, pagamentos, invalidos,
    };
  }

  const valor = valorValido(l.valorTotal);
  if (!valor) return { tipo: 'nada', motivo: 'ilegivel' };

  if (nat === 'compra' || nat === 'pix_enviado') {
    return {
      tipo: 'gastos', natureza: nat,
      lancamentos: [{ valor, dataFato: dataDoc, dataCaixa: dataDoc, pago: true, fornecedor: parte, descricao: curta(l.descricao), categoria, podeRepetir: true }],
    };
  }
  if (nat === 'boleto') {
    const venc = dataValida(l.vencimento) ?? hoje;
    return {
      tipo: 'gastos', natureza: nat,
      lancamentos: [{ valor, dataFato: dataDoc, dataCaixa: venc, pago: false, fornecedor: parte, descricao: curta(l.descricao), categoria, podeRepetir: true }],
    };
  }
  if (nat === 'venda') {
    const venc = dataValida(l.vencimento);
    return { tipo: 'venda', valor, cliente: parte, data: dataDoc, vencimento: venc && venc >= dataDoc ? venc : null };
  }
  if (nat === 'pix_recebido') return { tipo: 'recebimento', valor, cliente: parte, data: dataDoc };
  return { tipo: 'nada', motivo: 'ilegivel' };
}

// ------------------------------------------------------------ gravação

/**
 * O gasto já lançado que corresponde a este (mesmo valor, até 3 dias), ou null.
 * `usados`: o que já casou com outra linha ou acabou de ser criado — duas
 * compras iguais de café na fatura são duas, e só uma delas pode casar com o
 * café que a pessoa escreveu à mão.
 */
async function gastoIgual(c, casaId, g, usados) {
  const r = await c.query(
    `SELECT id FROM movimento
      WHERE casa_id = $1 AND tipo = 'saida' AND cancelado_em IS NULL AND valor = $2::numeric
        AND NOT (id = ANY($5::uuid[]))
        AND (data_fato BETWEEN $3::date - 3 AND $3::date + 3
             OR (situacao = 'pendente' AND data_caixa = $4::date))
      ORDER BY abs(data_fato - $3::date) LIMIT 1`, [casaId, g.valor, g.dataFato, g.dataCaixa, usados]);
  return r.rows[0]?.id ?? null;
}

async function carteiraPadrao(c, casaId) {
  const r = await c.query(`SELECT id FROM carteira WHERE casa_id = $1 AND bolso = 'negocio' ORDER BY (papel IS NOT NULL), nome LIMIT 1`, [casaId]);
  return r.rows[0]?.id ?? null;
}

/**
 * Grava. `forcar`: a pessoa confirmou que é outro gasto, mesmo parecendo repetido.
 *
 * Devolve { criados: {movimentos, vendas}, repetidos, ... } — `repetidoUnico`
 * quando o documento inteiro parece já lançado e nada foi gravado.
 */
export async function registraLeitura(casaId, plano, hoje, { forcar = false, operacaoId = null } = {}) {
  if (plano.tipo === 'venda') {
    const venda = await registraVenda(casaId, {
      valor: plano.valor, cliente: plano.cliente, vencimentoEm: plano.vencimento,
      aVista: !plano.vencimento, parcelas: 1, produto: 'Venda (nota)', operacaoId,
    }, plano.data);
    return { ...plano, venda, criados: { movimentos: [], vendas: [venda.numero] } };
  }
  if (plano.tipo === 'recebimento') {
    const r = plano.cliente ? await registraRecebimento(casaId, { valor: plano.valor, cliente: plano.cliente }, hoje) : { semCliente: true };
    if (!r.semCliente && !r.semConta) return { ...plano, recebimento: r, criados: { movimentos: [], vendas: [] }, semDesfazer: true };
    // ninguém devia: é uma venda recebida na hora
    const venda = await registraVenda(casaId, { valor: plano.valor, cliente: plano.cliente, aVista: true, parcelas: 1, produto: 'Recebimento (Pix)', operacaoId }, plano.data);
    return { ...plano, venda, comoVenda: true, criados: { movimentos: [], vendas: [venda.numero] } };
  }

  return transacao(async (c) => {
    const carteira = await carteiraPadrao(c, casaId);
    const fornecedores = new Map();
    const criados = [];
    let repetidos = 0, somaRepetidos = 0;
    const usados = [];
    for (const g of plano.lancamentos) {
      const igual = forcar ? null : await gastoIgual(c, casaId, g, usados);
      if (igual) {
        usados.push(igual);
        repetidos++; somaRepetidos = cent(somaRepetidos + g.valor);
        continue;
      }
      let fornecedorId = null;
      if (g.fornecedor) {
        if (!fornecedores.has(g.fornecedor)) fornecedores.set(g.fornecedor, await achaOuCria(c, 'fornecedor', casaId, g.fornecedor));
        fornecedorId = fornecedores.get(g.fornecedor);
      }
      const desc = cifra(g.descricao);
      const { rows: [m] } = await c.query(
        `INSERT INTO movimento
           (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria,
            fornecedor_id, carteira_id, valor_baixado, baixado_em, descricao_cifrada, descricao_chave)
         VALUES ($1,'saida',$2,$3,$4,$5,'negocio',$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
        [casaId, g.valor, g.dataFato, g.dataCaixa, g.pago ? 'baixado' : 'pendente', g.categoria,
          fornecedorId, carteira, g.pago ? g.valor : 0, g.pago ? g.dataCaixa : null,
          desc?.dado ?? null, desc?.versao ?? null],
      );
      criados.push(m.id);
      usados.push(m.id);
    }
    await marcaOperacao(c, casaId, operacaoId);
    const unico = plano.lancamentos.length === 1;
    return {
      ...plano, hoje,
      repetidoUnico: unico && repetidos === 1,
      repetidos, somaRepetidos,
      total: cent(plano.lancamentos.reduce((s, g) => s + g.valor, 0) - somaRepetidos),
      criados: { movimentos: criados, vendas: [] },
    };
  });
}

/**
 * Desfaz o que uma leitura criou — só o que ela criou, só da mesma casa e só
 * nas últimas 24 horas. Apaga de verdade: foi a pessoa que pediu, segundos
 * depois, e um lançamento errado que fica "cancelado" ainda aparece em algum
 * total que esqueceu de filtrar.
 */
export async function desfazLeitura(casaId, criados) {
  return transacao(async (c) => {
    let n = 0;
    if (criados.movimentos?.length) {
      n += (await c.query(
        `DELETE FROM movimento WHERE casa_id = $1 AND id = ANY($2::uuid[]) AND criado_em > now() - interval '24 hours'`,
        [casaId, criados.movimentos])).rowCount;
    }
    if (criados.vendas?.length) {
      const vs = (await c.query(
        `SELECT id FROM venda WHERE casa_id = $1 AND numero = ANY($2::int[]) AND criado_em > now() - interval '24 hours'`,
        [casaId, criados.vendas])).rows.map((r) => r.id);
      if (vs.length) {
        await c.query('DELETE FROM movimento WHERE casa_id = $1 AND venda_id = ANY($2::uuid[])', [casaId, vs]);
        await c.query('DELETE FROM venda_item WHERE casa_id = $1 AND venda_id = ANY($2::uuid[])', [casaId, vs]);
        await guardaNumerosApagados(c, casaId, vs);
        n += (await c.query('DELETE FROM venda WHERE casa_id = $1 AND id = ANY($2::uuid[])', [casaId, vs])).rowCount;
      }
    }
    return n;
  });
}

// ------------------------------------------------------------ respostas

const dataBR = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const NOME = { compra: 'compra', pix_enviado: 'pagamento', boleto: 'boleto' };

export function textoDaLeitura(x) {
  if (x.tipo === 'venda') {
    const v = x.venda;
    return `📄 Li uma nota de *venda*: #${v.numero} de *${dinheiro(v.total)}*${x.cliente ? ` para ${x.cliente}` : ''}.\n` +
      (v.aVista ? 'Recebida na hora.' : `Para receber até ${dataBR(v.partes[0].vencimento)}.`);
  }
  if (x.tipo === 'recebimento') {
    if (x.comoVenda) return `📄 Li um *Pix recebido* de ${dinheiro(x.valor)}${x.cliente ? ` de ${x.cliente}` : ''}. Anotei como venda recebida na hora.`;
    const r = x.recebimento;
    return `📄 Li um *Pix recebido*: ${dinheiro(r.recebido)} de ${r.cliente}.\n` +
      (r.aindaDeve > 0 ? `Ainda falta ${dinheiro(r.aindaDeve)}.` : 'Conta quitada.') +
      (r.excedente > 0 ? `\nSobraram ${dinheiro(r.excedente)} além do que devia: ficaram de crédito para ${r.cliente}${r.credito ? ` (código ${r.credito.codigo})` : ''}.` : '');
  }
  if (x.natureza === 'fatura_cartao') {
    const n = x.criados.movimentos.length;
    const p = [`💳 Li a *fatura*${x.emissor ? ` ${x.emissor}` : ''} com vencimento em ${dataBR(x.vencimento)}.`];
    p.push(n ? `Anotei *${n}* ${n === 1 ? 'gasto' : 'gastos'}, total *${dinheiro(x.total)}*${x.vencimento < x.hoje ? ' (fatura já vencida: marquei como paga)' : ', em contas a pagar'}.` :'Nada novo para anotar.');
    if (x.repetidos) p.push(`${x.repetidos} já estavam lançados (${dinheiro(x.somaRepetidos)}) — não repeti.`);
    if (x.estornos) p.push(`Estornos de ${dinheiro(x.estornos)} ficaram de fora.`);
    const somaLida = x.lancamentos.reduce((s, g) => s + g.valor, 0) - x.estornos;
    if (x.totalLido && Math.abs(somaLida - x.totalLido) > Math.max(1, x.totalLido * 0.01)) {
      p.push(`⚠️ A soma dos itens (${dinheiro(somaLida)}) não bate com o total da fatura (${dinheiro(x.totalLido)}). Confira no relatório de contas a pagar.`);
    }
    return p.join('\n');
  }
  const g = x.lancamentos[0];
  const oque = g.descricao ? ` de ${g.descricao}` : '';
  const quem = g.fornecedor ? ` (${g.fornecedor})` : '';
  if (x.natureza === 'boleto') return `📄 Li um *boleto*${oque}${quem}: *${dinheiro(g.valor)}*, vence em ${dataBR(g.dataCaixa)}.\nFicou em contas a pagar.`;
  return `📄 Li ${x.natureza === 'pix_enviado' ? 'um *comprovante*' : 'uma *nota de compra*'}${quem}: gasto${oque} de *${dinheiro(g.valor)}* em ${dataBR(g.dataFato)}.`;
}

export function textoRepetido(x) {
  const g = x.lancamentos[0];
  return `Parece que esse ${NOME[x.natureza] ?? 'gasto'} de *${dinheiro(g.valor)}* (${dataBR(g.dataFato)}) já está anotado — não lancei de novo.\nSe for outro, toque em *Lançar mesmo assim*.`;
}

export const MOTIVO = {
  nao_financeiro: 'Recebi a imagem, mas não parece nota, boleto, comprovante nem fatura. Se for, tente uma foto mais de perto e com luz.',
  ilegivel: 'Não consegui ler o valor com segurança. Tente uma foto mais de perto, reta e com luz — ou escreva: _paguei 120 de material_',
  fatura_vazia: 'Li a fatura, mas não achei compras nela. Se tiver mais páginas, mande o PDF inteiro.',
};
