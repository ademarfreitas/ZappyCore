/**
 * Os relatórios. Só leitura, só dados — quem formata é `relatorios-texto.js`
 * (WhatsApp) e `html-relatorios.js` (site). Os dois leem daqui, então o número
 * do WhatsApp e o do site não têm como divergir.
 *
 * `hoje` vem sempre de fora, nunca `current_date`: o relatório de uma data
 * tem que dar o mesmo resultado rodado em qualquer fuso e em qualquer teste.
 */
import { consulta, semAcentoSql } from './banco.js';
import { periodo as periodoDe, competencia, resultadoPorMes } from './consultas.js';
import { resultadoDoPeriodo } from './resultado.js';
import { ajustesDoPeriodo } from './cmv.js';
import { riscoDoCliente } from './analise.js';
import { decifra } from './cifra.js';

const n = (v) => Number(v ?? 0);
const cent = (v) => Math.round(n(v) * 100) / 100;

export const RELATORIOS = {
  clientes: { titulo: 'Clientes', frase: 'quem compra, quanto e como paga', periodo: true },
  vendas: { titulo: 'Vendas', frase: 'cada venda do período e se já entrou o dinheiro', periodo: true },
  receber: { titulo: 'Contas a receber', frase: 'tudo que ainda vai entrar, por vencimento', periodo: false },
  pagar: { titulo: 'Contas a pagar', frase: 'tudo que ainda vai sair, por vencimento', periodo: false },
  fornecedores: { titulo: 'Fornecedores', frase: 'quanto você deve a cada um e quanto já pagou', periodo: true },
  inadimplentes: { titulo: 'Inadimplentes', frase: 'quem está com conta ou parcela atrasada', periodo: false },
  estoque: { titulo: 'Estoque', frase: 'quanto tem de cada produto e o que precisa repor', periodo: false },
  dre: { titulo: 'Resultado (DRE)', frase: 'quanto entrou, o que custou e o que sobrou — mês a mês', periodo: true, soWeb: true },
  abc: { titulo: 'Curva ABC de clientes', frase: 'os poucos clientes que fazem a maior parte do faturamento', periodo: true, soWeb: true },
  margem: { titulo: 'Margem por produto', frase: 'o que dá mais lucro por unidade e o que só dá trabalho', periodo: true, soWeb: true },
  categorias: { titulo: 'Gastos por categoria', frase: 'para onde vai o dinheiro, e o que subiu desde o mês passado', periodo: true, soWeb: true },
  produtos: { titulo: 'Produtos', frase: 'preço, custo, margem e giro de cada produto e serviço', periodo: true, soWeb: true },
};

export const CATEGORIA = {
  mercadoria: 'Mercadoria', servico_terceiro: 'Serviço de terceiro', pessoal_neg: 'Pessoal',
  estrutura: 'Aluguel, luz e contas', impostos: 'Impostos e taxas', transporte_neg: 'Transporte e frete',
  marketing: 'Divulgação', prolabore: 'Pró-labore', outros_neg: 'Outros',
  taxas_cartao: 'Taxas de cartão', devolucao: 'Devolução de venda', quebra_caixa: 'Diferença de caixa', sobra_caixa: 'Sobra de caixa',
  reembolso: 'Reembolso de devolução',
};

// --------------------------------------------------------------- clientes

export async function relClientes(casaId, hoje, codigo = 'mes') {
  const p = periodoDe(codigo, hoje);
  const [compras, abertos, atrasos] = await Promise.all([
    consulta(
      `SELECT cl.id, cl.nome,
              COALESCE(SUM(v.total) FILTER (WHERE v.data BETWEEN $2 AND $3), 0) AS no_periodo,
              COUNT(v.id)           FILTER (WHERE v.data BETWEEN $2 AND $3)      AS compras_periodo,
              COALESCE(SUM(v.total), 0) AS sempre,
              COUNT(v.id)               AS compras,
              MAX(v.data)::text         AS ultima
         FROM cliente cl
         LEFT JOIN venda v ON v.cliente_id = cl.id AND v.status = 'confirmada'
        WHERE cl.casa_id = $1
        GROUP BY cl.id, cl.nome`,
      [casaId, p.de, p.ate]),
    consulta(
      `SELECT cliente_id,
              SUM(valor - valor_baixado) AS aberto,
              COALESCE(SUM(valor - valor_baixado) FILTER (WHERE data_caixa < $2::date), 0) AS vencido,
              MAX($2::date - data_caixa) FILTER (WHERE data_caixa < $2::date) AS dias
         FROM movimento
        WHERE casa_id = $1 AND tipo = 'entrada' AND situacao = 'pendente'
          AND cancelado_em IS NULL AND valor > valor_baixado AND cliente_id IS NOT NULL
        GROUP BY cliente_id`,
      [casaId, hoje]),
    consulta(
      `SELECT cliente_id, GREATEST(0, baixado_em - data_caixa)::int AS atraso
         FROM movimento
        WHERE casa_id = $1 AND tipo = 'entrada' AND cliente_id IS NOT NULL
          AND situacao = 'baixado' AND baixado_em IS NOT NULL AND data_caixa > data_fato`,
      [casaId]),
  ]);

  const porCliente = new Map(abertos.rows.map((x) => [x.cliente_id, x]));
  const historico = new Map();
  for (const a of atrasos.rows) {
    if (!historico.has(a.cliente_id)) historico.set(a.cliente_id, []);
    historico.get(a.cliente_id).push(a.atraso);
  }

  const linhas = compras.rows.map((c) => {
    const ab = porCliente.get(c.id);
    const vencido = n(ab?.vencido);
    return {
      id: c.id,
      nome: c.nome,
      noPeriodo: n(c.no_periodo),
      comprasPeriodo: Number(c.compras_periodo),
      sempre: n(c.sempre),
      compras: Number(c.compras),
      ticket: Number(c.compras) ? cent(n(c.sempre) / Number(c.compras)) : 0,
      ultima: c.ultima,
      aberto: n(ab?.aberto),
      vencido,
      diasAtraso: ab?.dias === null || ab?.dias === undefined ? 0 : Number(ab.dias),
      risco: riscoDoCliente({ atrasos: historico.get(c.id) ?? [], vencidoAgora: vencido, diasDoMaisVelho: Number(ab?.dias ?? 0) }),
    };
  // todo cliente cadastrado aparece — quem ainda não comprou vai para o fim,
  // em ordem alfabética: cadastrou pelo site, tem que ver na lista na hora
  }).sort((a, b) => b.noPeriodo - a.noPeriodo || b.sempre - a.sempre || b.aberto - a.aberto || a.nome.localeCompare(b.nome, 'pt-BR'));

  const totalPeriodo = linhas.reduce((s, c) => s + c.noPeriodo, 0);
  return {
    periodo: p,
    linhas: linhas.map((c) => ({ ...c, fatia: totalPeriodo > 0 ? Math.round((c.noPeriodo / totalPeriodo) * 1000) / 10 : 0 })),
    total: {
      clientes: linhas.length,
      compraramNoPeriodo: linhas.filter((c) => c.comprasPeriodo > 0).length,
      faturamento: cent(totalPeriodo),
      aberto: cent(linhas.reduce((s, c) => s + c.aberto, 0)),
      vencido: cent(linhas.reduce((s, c) => s + c.vencido, 0)),
    },
  };
}

// ----------------------------------------------------------------- vendas

const FORMA_VENDA = { dinheiro: 'dinheiro', pix: 'Pix', debito: 'débito', credito: 'crédito', caderneta: 'caderneta',
  vale: 'vale-troca', prazo: 'a prazo', parcelado: 'parcelado', misto: 'dividido', vista: 'à vista' };

/**
 * Como a venda foi paga. Vale o que o caixa (PDV) ou a venda guardou; só sem
 * isso, o jeito que o dinheiro entrou. "Tem cliente" não quer dizer "a prazo":
 * o Pix de um cliente cadastrado é à vista, e o cartão no balcão sem cliente
 * não é dinheiro na mão.
 */
export function formaDaVenda({ pagamentos = [], formaPagamento = null, parcelas = 0, aVista = null }) {
  if (new Set(pagamentos.map((p) => p.forma)).size > 1) return 'dividido';
  const f = pagamentos[0]?.forma ?? formaPagamento;
  const vezes = Math.max(Number(pagamentos[0]?.parcelas) || 1, parcelas);
  if (f === 'credito' && vezes > 1) return `crédito ${vezes}x`;
  if ((f === 'parcelado' || f === 'prazo' || f === 'caderneta') && vezes > 1) return `${vezes}x`;
  if (FORMA_VENDA[f]) return FORMA_VENDA[f];
  if (parcelas > 1) return `${parcelas}x`;
  return aVista === false ? 'a prazo' : 'à vista';
}

/** `filtro.vendedorId`: só as vendas dele (o perfil Vendedor vê só as próprias). */
export async function relVendas(casaId, hoje, codigo = 'mes', { vendedorId = null } = {}) {
  const p = periodoDe(codigo, hoje);
  const [vendas, produtos] = await Promise.all([
    consulta(
      `SELECT v.id, v.numero, v.data::text AS data, v.total, v.custo_total, cl.nome AS cliente, fu.nome AS vendedor,
              (SELECT string_agg(
                        CASE WHEN vi.descricao = 'Venda' THEN NULL
                             ELSE trim(to_char(vi.quantidade, 'FM999999990.###')) || ' ' || vi.descricao END,
                        ', ')
                 FROM venda_item vi WHERE vi.venda_id = v.id) AS itens,
              (SELECT COUNT(*) FROM movimento m WHERE m.venda_id = v.id AND m.tipo = 'entrada') AS parcelas,
              (SELECT COALESCE(SUM(m.valor_baixado), 0) FROM movimento m
                WHERE m.venda_id = v.id AND m.tipo = 'entrada') AS recebido,
              -- entrou tudo no dia da venda (ou antes): foi à vista, tenha cliente ou não
              (SELECT bool_and(m.situacao = 'baixado' AND m.baixado_em <= v.data) FROM movimento m
                WHERE m.venda_id = v.id AND m.tipo = 'entrada' AND m.cancelado_em IS NULL) AS a_vista,
              -- o que a operadora do cartão ainda vai depositar (baixa sozinho no dia)
              (SELECT COALESCE(SUM(m.valor - m.valor_baixado), 0) FROM movimento m
                WHERE m.venda_id = v.id AND m.tipo = 'entrada' AND m.auto_liquida AND m.situacao = 'pendente' AND m.cancelado_em IS NULL) AS no_cartao,
              v.forma_pagamento,
              (SELECT COALESCE(SUM(d.valor), 0) FROM devolucao d WHERE d.venda_id = v.id) AS devolvido,
              (SELECT json_agg(json_build_object('forma', p.forma, 'parcelas', p.parcelas, 'valor', p.valor))
                 FROM venda_pagamento p WHERE p.venda_id = v.id) AS pagamentos
         FROM venda v LEFT JOIN cliente cl ON cl.id = v.cliente_id
         LEFT JOIN funcionario fu ON fu.id = v.vendedor_id
        WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.data BETWEEN $2 AND $3
          AND ($4::uuid IS NULL OR v.vendedor_id = $4::uuid)
        ORDER BY v.data DESC, v.numero DESC`,
      [casaId, p.de, p.ate, vendedorId]),
    consulta(
      `SELECT vi.descricao AS nome, SUM(vi.quantidade) AS quantidade, SUM(vi.total) AS total
         FROM venda_item vi JOIN venda v ON v.id = vi.venda_id
        WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.data BETWEEN $2 AND $3
          AND lower(vi.descricao) <> 'venda'
          -- conta a receber e recebimento a mais não são produto vendido
          AND lower(vi.descricao) NOT LIKE 'conta a receber%' AND vi.descricao <> 'Recebido além do que devia'
          AND ($4::uuid IS NULL OR v.vendedor_id = $4::uuid)
        GROUP BY vi.descricao ORDER BY SUM(vi.total) DESC LIMIT 10`,
      [casaId, p.de, p.ate, vendedorId]),
  ]);

  const linhas = vendas.rows.map((v) => {
    const pagamentos = v.pagamentos ?? [];
    // vale-troca quita a venda sem dinheiro novo: a devolução que gerou o vale também não tirou dinheiro do caixa
    const vale = cent(pagamentos.filter((p) => p.forma === 'vale').reduce((s, p) => s + n(p.valor), 0));
    const total = n(v.total), recebido = cent(n(v.recebido) + vale), parcelas = Number(v.parcelas), devolvido = cent(n(v.devolvido));
    // o que voltou na devolução não é mais devido (abatido da caderneta, virou vale ou foi reembolsado)
    const falta = cent(Math.max(0, total - devolvido - recebido));
    return {
      id: v.id, numero: v.numero, data: v.data, cliente: v.cliente, vendedor: v.vendedor ?? null, itens: v.itens, total, recebido, falta,
      forma: formaDaVenda({ pagamentos, formaPagamento: v.forma_pagamento, parcelas, aVista: v.a_vista }),
      devolvido,
      situacao: devolvido >= total - 0.004 ? 'devolvida' : falta === 0 ? 'recebida'
        // cartão: a venda está paga, só falta a operadora depositar
        : falta > 0 && n(v.no_cartao) >= falta - 0.005 ? 'no cartão'
          : recebido > 0 ? 'parcial' : 'em aberto',
    };
  });
  const faturamento = cent(linhas.reduce((s, v) => s + v.total, 0));
  const recebido = cent(linhas.reduce((s, v) => s + Math.min(v.recebido, v.total), 0));
  // por vendedor: a base da comissão. "Sem vendedor" também aparece, para a
  // soma das linhas fechar com o faturamento.
  const vend = new Map();
  for (const v of linhas) {
    const k = v.vendedor ?? '';
    const x = vend.get(k) ?? { nome: v.vendedor, vendas: 0, total: 0 };
    x.vendas++; x.total = cent(x.total + v.total);
    vend.set(k, x);
  }
  const porVendedor = [...vend.values()]
    .map((x) => ({ ...x, fatia: faturamento ? Math.round((x.total / faturamento) * 1000) / 10 : 0, ticket: cent(x.total / x.vendas) }))
    .sort((a2, b2) => (a2.nome === null) - (b2.nome === null) || b2.total - a2.total);
  return {
    periodo: p,
    linhas,
    porVendedor,
    produtos: produtos.rows.map((x) => ({ nome: x.nome, quantidade: n(x.quantidade), total: n(x.total) })),
    total: {
      vendas: linhas.length,
      faturamento,
      ticket: linhas.length ? cent(faturamento / linhas.length) : 0,
      recebido,
      // faturamento = já entrou + falta entrar + devolvido
      aReceber: cent(linhas.reduce((s, v) => s + v.falta, 0)),
      devolvido: cent(linhas.reduce((s, v) => s + v.devolvido, 0)),
    },
  };
}

// --------------------------------------------------- a receber / a pagar

/** Faixa de vencimento de uma conta em aberto, pelo número de dias até vencer. */
export function faixaDe(diasAteVencer) {
  if (diasAteVencer < 0) return 'vencida';
  if (diasAteVencer === 0) return 'hoje';
  if (diasAteVencer <= 7) return '7dias';
  if (diasAteVencer <= 30) return '30dias';
  return 'depois';
}
export const FAIXAS = [
  ['vencida', 'Vencidas'], ['hoje', 'Vencem hoje'], ['7dias', 'Próximos 7 dias'],
  ['30dias', 'De 8 a 30 dias'], ['depois', 'Depois de 30 dias'],
];

async function contasEmAberto(casaId, hoje, tipo) {
  const r = await consulta(
    `SELECT m.id, m.cliente_id, m.data_caixa::text AS vencimento, m.valor, m.valor_baixado,
            (m.valor - m.valor_baixado) AS aberto, m.parcela_n, m.parcela_total, m.categoria,
            m.descricao_cifrada, m.descricao_chave, m.auto_liquida,
            v.numero AS venda, cl.nome AS cliente, f.nome AS fornecedor,
            (m.data_caixa - $3::date) AS dias
       FROM movimento m
       LEFT JOIN venda v      ON v.id = m.venda_id
       LEFT JOIN cliente cl   ON cl.id = m.cliente_id
       LEFT JOIN fornecedor f ON f.id = m.fornecedor_id
      WHERE m.casa_id = $1 AND m.tipo = $2 AND m.bolso = 'negocio'
        AND m.situacao = 'pendente' AND m.cancelado_em IS NULL AND m.valor > m.valor_baixado
      ORDER BY m.data_caixa, v.numero NULLS LAST, m.parcela_n NULLS FIRST`,
    [casaId, tipo, hoje]);

  const linhas = r.rows.map((x) => {
    const dias = Number(x.dias);
    return {
      id: x.id, clienteId: x.cliente_id,
      vencimento: x.vencimento,
      valor: n(x.valor), pago: n(x.valor_baixado), aberto: n(x.aberto),
      parcela: x.parcela_total ? `${x.parcela_n}/${x.parcela_total}` : null,
      venda: x.venda, fornecedor: x.fornecedor,
      // parcela do cartão: quem deve é a operadora (o depósito cai sozinho no dia)
      cliente: x.cliente ?? (x.auto_liquida ? 'Maquininha (cartão)' : null),
      categoria: CATEGORIA[x.categoria] ?? x.categoria,
      descricao: x.descricao_cifrada ? decifra(x.descricao_cifrada, x.descricao_chave) : null,
      diasAteVencer: dias, diasAtraso: Math.max(0, -dias),
      faixa: faixaDe(dias),
    };
  });
  const porFaixa = Object.fromEntries(FAIXAS.map(([k]) => [k, 0]));
  for (const l of linhas) porFaixa[l.faixa] = cent(porFaixa[l.faixa] + l.aberto);
  return {
    linhas,
    porFaixa,
    total: { contas: linhas.length, aberto: cent(linhas.reduce((s, l) => s + l.aberto, 0)), vencido: porFaixa.vencida },
  };
}

export const relReceber = (casaId, hoje) => contasEmAberto(casaId, hoje, 'entrada');
export const relPagar = (casaId, hoje) => contasEmAberto(casaId, hoje, 'saida');

// ------------------------------------------------------------ fornecedores

/**
 * Quanto você deve a cada fornecedor, e quanto comprou e pagou no período.
 * Fornecedor cadastrado sem lançamento aparece também (com zero): cadastrar
 * primeiro e lançar depois é o caminho que a pessoa escolheu.
 */
export async function relFornecedores(casaId, hoje, codigo = 'mes') {
  const periodo = periodoDe(codigo, hoje);
  const aberta = "m.situacao = 'pendente' AND m.valor > m.valor_baixado";
  const r = await consulta(
    `SELECT f.id, f.nome, f.cidade, f.uf,
            COALESCE(SUM(m.valor - m.valor_baixado) FILTER (WHERE ${aberta}), 0) AS aberto,
            COALESCE(SUM(m.valor - m.valor_baixado) FILTER (WHERE ${aberta} AND m.data_caixa < $2::date), 0) AS vencido,
            COUNT(m.id) FILTER (WHERE ${aberta}) AS contas,
            MIN(m.data_caixa) FILTER (WHERE ${aberta})::text AS primeiro,
            COALESCE(SUM(m.valor) FILTER (WHERE m.data_fato BETWEEN $3::date AND $4::date), 0) AS comprado,
            -- pago no período: cada pagamento na data dele (livro movimento_baixa)
            COALESCE(SUM((SELECT SUM(b.valor) FROM movimento_baixa b
                           WHERE b.movimento_id = m.id AND b.data BETWEEN $3::date AND $4::date)), 0) AS pago,
            MAX(m.data_fato)::text AS ultimo
       FROM fornecedor f
       LEFT JOIN movimento m ON m.fornecedor_id = f.id AND m.casa_id = f.casa_id
             AND m.tipo = 'saida' AND m.bolso = 'negocio' AND m.cancelado_em IS NULL
      WHERE f.casa_id = $1
      GROUP BY f.id, f.nome, f.cidade, f.uf
      ORDER BY 5 DESC, f.nome`,
    [casaId, hoje, periodo.de, periodo.ate]);
  const semFornecedor = (await consulta(
    `SELECT COALESCE(SUM(valor - valor_baixado), 0) AS aberto, COUNT(*) AS contas FROM movimento
      WHERE casa_id = $1 AND tipo = 'saida' AND bolso = 'negocio' AND cancelado_em IS NULL
        AND fornecedor_id IS NULL AND situacao = 'pendente' AND valor > valor_baixado`, [casaId])).rows[0];
  const linhas = r.rows.map((x) => ({
    id: x.id, nome: x.nome, cidade: x.cidade ?? null, uf: x.uf ?? null,
    aberto: cent(x.aberto), vencido: cent(x.vencido), contas: Number(x.contas),
    primeiro: x.primeiro, comprado: cent(x.comprado), pago: cent(x.pago), ultimo: x.ultimo,
  }));
  const soma = (k) => cent(linhas.reduce((s, l) => s + l[k], 0));
  return {
    periodo,
    linhas,
    semFornecedor: { aberto: cent(semFornecedor.aberto), contas: Number(semFornecedor.contas) },
    total: { fornecedores: linhas.length, devendo: linhas.filter((l) => l.aberto > 0).length,
      aberto: soma('aberto'), vencido: soma('vencido'), comprado: soma('comprado'), pago: soma('pago') },
  };
}

/** As contas em aberto de um fornecedor (pelo nome, sem diferenciar maiúscula). */
export async function contasDoFornecedor(casaId, nome, hoje) {
  const f = (await consulta(
    `SELECT id, nome FROM fornecedor WHERE casa_id = $1 AND ${semAcentoSql('nome')} = ${semAcentoSql('$2')}
     UNION ALL
     SELECT id, nome FROM fornecedor WHERE casa_id = $1 AND NOT (${semAcentoSql('nome')} = ${semAcentoSql('$2')}) AND ${semAcentoSql('nome')} LIKE '%' || ${semAcentoSql('$3')} || '%'
     LIMIT 3`, [casaId, String(nome ?? '').trim(), String(nome ?? '').trim().replace(/[\\%_]/g, '\\$&')])).rows;
  // nome exato primeiro; parecido só vale se for um só
  const igual = (a, b) => a.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() === b.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const achado = f.length && igual(f[0].nome, String(nome).trim()) ? f[0] : (f.length === 1 ? f[0] : null);
  if (!achado) return { achado: null, parecidos: f.map((x) => x.nome) };
  const contas = (await consulta(
    `SELECT data_caixa::text AS vencimento, (valor - valor_baixado) AS aberto, parcela_n, parcela_total,
            descricao_cifrada, descricao_chave, categoria
       FROM movimento
      WHERE casa_id = $1 AND fornecedor_id = $2 AND tipo = 'saida' AND bolso = 'negocio' AND cancelado_em IS NULL
        AND situacao = 'pendente' AND valor > valor_baixado
      ORDER BY data_caixa`, [casaId, achado.id])).rows.map((x) => ({
    vencimento: x.vencimento, aberto: cent(x.aberto),
    parcela: x.parcela_total ? `${x.parcela_n}/${x.parcela_total}` : null,
    descricao: x.descricao_cifrada ? decifra(x.descricao_cifrada, x.descricao_chave) : null,
    categoria: CATEGORIA[x.categoria] ?? x.categoria,
    vencida: x.vencimento < hoje,
  }));
  return { achado, contas, aberto: cent(contas.reduce((s, c) => s + c.aberto, 0)), vencido: cent(contas.filter((c) => c.vencida).reduce((s, c) => s + c.aberto, 0)) };
}

// ----------------------------------------------------------- inadimplentes

/**
 * Por cliente, com cada conta ou parcela atrasada, e a idade da dívida nas
 * faixas que banco e contador usam (1–30, 31–60, 61–90, mais de 90 dias).
 * Quanto mais velha a dívida, menor a chance de receber.
 */
export const IDADES = [['ate30', '1 a 30 dias'], ['ate60', '31 a 60'], ['ate90', '61 a 90'], ['mais90', 'mais de 90']];
const idadeDe = (d) => (d <= 30 ? 'ate30' : d <= 60 ? 'ate60' : d <= 90 ? 'ate90' : 'mais90');

export async function relInadimplentes(casaId, hoje) {
  const receber = await relReceber(casaId, hoje);
  const vencidas = receber.linhas.filter((l) => l.faixa === 'vencida');
  const clientes = new Map();
  const idades = Object.fromEntries(IDADES.map(([k]) => [k, 0]));
  for (const l of vencidas) {
    const nome = l.cliente ?? 'Sem cliente';
    if (!clientes.has(nome)) clientes.set(nome, { nome, total: 0, maisVelha: 0, contas: [] });
    const c = clientes.get(nome);
    c.total = cent(c.total + l.aberto);
    c.maisVelha = Math.max(c.maisVelha, l.diasAtraso);
    c.contas.push(l);
    idades[idadeDe(l.diasAtraso)] = cent(idades[idadeDe(l.diasAtraso)] + l.aberto);
  }
  const lista = [...clientes.values()].sort((a, b) => b.total - a.total || b.maisVelha - a.maisVelha);
  return {
    clientes: lista,
    idades,
    total: {
      clientes: lista.length,
      contas: vencidas.length,
      vencido: cent(vencidas.reduce((s, l) => s + l.aberto, 0)),
      // quanto do que está na rua já venceu
      fatiaDoAReceber: receber.total.aberto > 0 ? Math.round((receber.porFaixa.vencida / receber.total.aberto) * 100) : 0,
    },
  };
}

// ----------------------------------------------------------------- estoque

export async function relEstoque(casaId, hoje) {
  const r = await consulta(
    `SELECT p.nome, p.estoque, p.estoque_minimo, p.custo, p.preco, p.grade_id, g.nome AS grade,
            COALESCE((SELECT -SUM(e.quantidade) FROM estoque_movimento e
                       WHERE e.produto_id = p.id AND e.tipo = 'saida'
                         AND e.criado_em >= ($2::date - 30)), 0) AS saiu30,
            (SELECT max(e.criado_em)::date::text FROM estoque_movimento e WHERE e.produto_id = p.id) AS mexido
       FROM produto p LEFT JOIN produto_grade g ON g.id = p.grade_id
      WHERE p.casa_id = $1 AND p.ativo AND p.tipo = 'produto'
      ORDER BY p.nome`,
    [casaId, hoje]);

  const linhas = r.rows.map((x) => {
    const estoque = n(x.estoque), minimo = x.estoque_minimo === null ? null : n(x.estoque_minimo);
    const saiu30 = n(x.saiu30);
    const situacao = estoque < 0 ? 'negativo' : estoque === 0 ? 'zerado'
      : minimo !== null && estoque <= minimo ? 'baixo' : 'ok';
    return {
      nome: x.nome, estoque, minimo, custo: n(x.custo), preco: n(x.preco),
      valorEmEstoque: cent(Math.max(0, estoque) * n(x.custo)),
      margem: n(x.preco) > 0 && n(x.custo) > 0 ? Math.round(((n(x.preco) - n(x.custo)) / n(x.preco)) * 100) : null,
      saiu30,
      // no ritmo dos últimos 30 dias, para quantos dias dá
      diasDeEstoque: saiu30 > 0 && estoque > 0 ? Math.floor(estoque / (saiu30 / 30)) : null,
      mexido: x.mexido,
      situacao,
      gradeId: x.grade_id ?? null,
      grade: x.grade ?? null,
    };
  });
  const ordem = { negativo: 0, zerado: 1, baixo: 2, ok: 3 };
  linhas.sort((a, b) => ordem[a.situacao] - ordem[b.situacao] || a.nome.localeCompare(b.nome, 'pt-BR'));
  // produto com grade: a soma do modelo (e a tela abre por variação)
  const grades = new Map();
  for (const l of linhas.filter((x) => x.gradeId)) {
    const g = grades.get(l.gradeId) ?? grades.set(l.gradeId, { id: l.gradeId, nome: l.grade, variacoes: 0, estoque: 0, valorEmEstoque: 0, saiu30: 0, repor: 0 }).get(l.gradeId);
    g.variacoes++; g.estoque = Math.round((g.estoque + l.estoque) * 1000) / 1000; g.valorEmEstoque = cent(g.valorEmEstoque + l.valorEmEstoque);
    g.saiu30 = Math.round((g.saiu30 + l.saiu30) * 1000) / 1000; if (l.situacao !== 'ok') g.repor++;
  }
  return {
    linhas,
    grades: [...grades.values()],
    total: {
      produtos: linhas.length,
      valor: cent(linhas.reduce((s, l) => s + l.valorEmEstoque, 0)),
      repor: linhas.filter((l) => l.situacao !== 'ok').length,
      semCusto: linhas.filter((l) => l.custo === 0 && l.estoque > 0).length,
    },
  };
}

// ------------------------------------------------------------ resultado (DRE)

/**
 * O DRE que um dono de MEI entende: faturamento, o que custou a mercadoria
 * vendida, as contas do negócio por categoria, e o que sobrou. Mais a fila
 * dos últimos 6 meses, para ver a direção.
 */
export async function relDre(casaId, hoje, codigo = 'mes') {
  const p = periodoDe(codigo, hoje);
  // a mesma regra do painel, da tendência e da DRE gerencial (resultado.js)
  const [atual, anterior, seis] = await Promise.all([
    resultadoDoPeriodo(casaId, p.de, p.ate),
    resultadoDoPeriodo(casaId, p.anterior.de, p.anterior.ate),
    resultadoPorMes(casaId, p.ate, 6),
  ]);
  // a compra de mercadoria do período, que virou estoque (cmv.js): a tela explica por que ela não é custo
  const aj = (await ajustesDoPeriodo([casaId], p.de, p.ate)).porCasa[casaId];
  const enxuto = (r) => ({
    // faturamento = vendas do período (bruto); a devolução sai em seguida e dá a receita líquida
    faturamento: cent(r.faturamento + r.devolucoes), devolucoes: r.devolucoes, receitaLiquida: r.faturamento, cmv: r.cmv,
    custos: r.custos, despesas: r.despesas, lucroBruto: r.lucroBruto, resultado: r.resultado,
    distribuicao: r.distribuicao, sobra: r.sobra, margemBruta: r.margemBruta, margem: r.margem,
  });
  const linhas = atual.categorias.filter((l) => l.total !== 0);
  return {
    periodo: p,
    atual: { ...enxuto(atual), compraParaEstoque: aj?.controlaEstoque ? aj.compraMercadoria : 0 },
    anterior: enxuto(anterior),
    custos: linhas.filter((l) => l.tipo === 'custo'),
    despesas: linhas.filter((l) => l.tipo === 'despesa'),
    meses: seis,
    total: enxuto(atual),
  };
}

// --------------------------------------------------- curva ABC de clientes

/**
 * Regra de Pareto aplicada à carteira: A são os clientes que fazem os
 * primeiros 80% do faturamento, B até 95%, C o resto. Serve para saber quem
 * não pode ser perdido — e o quanto o negócio depende de poucos.
 */
export async function relAbc(casaId, hoje, codigo = 'mes') {
  const p = periodoDe(codigo, hoje);
  const r = await consulta(
    `SELECT COALESCE(cl.nome, 'Balcão (sem cliente)') AS nome, cl.id IS NULL AS balcao,
            SUM(v.total) AS total, COUNT(*) AS compras, MAX(v.data)::text AS ultima
       FROM venda v LEFT JOIN cliente cl ON cl.id = v.cliente_id
      WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.data BETWEEN $2 AND $3
      GROUP BY 1, 2 ORDER BY 3 DESC`, [casaId, p.de, p.ate]);
  const total = cent(r.rows.reduce((s, x) => s + n(x.total), 0));
  let acumulado = 0;
  const linhas = r.rows.map((x) => {
    const valor = cent(x.total);
    // a classe vem do acumulado ANTES da linha (como na IA, consultas-catalogo.js):
    // quem cruza os 80% é A. Com o acumulado depois, um cliente que sozinho passa
    // de 80% virava B e o relatório dizia "0 clientes fazem 80%".
    const antes = total > 0 ? (acumulado / total) * 100 : 0;
    acumulado = cent(acumulado + valor);
    const fatia = total > 0 ? Math.round((valor / total) * 1000) / 10 : 0;
    const ate = total > 0 ? (acumulado / total) * 100 : 0;
    return {
      nome: x.nome, balcao: x.balcao, total: valor, compras: Number(x.compras), ultima: x.ultima,
      fatia, acumulado: Math.round(ate * 10) / 10,
      classe: antes < 79.9999 ? 'A' : antes < 94.9999 ? 'B' : 'C',
      ticket: Number(x.compras) ? cent(valor / Number(x.compras)) : 0,
    };
  });
  const daClasse = (c) => linhas.filter((l) => l.classe === c);
  return {
    periodo: p,
    linhas,
    total: {
      faturamento: total,
      clientes: linhas.length,
      a: daClasse('A').length, b: daClasse('B').length, c: daClasse('C').length,
      // a venda sem cliente (balcão) entra na curva, mas não é "um cliente"
      balcaoNaA: daClasse('A').some((l) => l.balcao),
      fatiaDoMaior: linhas[0]?.fatia ?? 0,
      maior: linhas[0]?.nome ?? null,
    },
  };
}

// ---------------------------------------------------- margem por produto

/**
 * Quanto cada produto DEU, não quanto ele vale: quantidade vendida, receita,
 * custo do que saiu, lucro e margem. Serve para decidir preço e o que
 * empurrar. Produto sem custo cadastrado aparece marcado — margem sem custo é
 * ilusão.
 */
export async function relMargem(casaId, hoje, codigo = 'mes') {
  const p = periodoDe(codigo, hoje);
  const r = await consulta(
    `SELECT vi.descricao AS nome, pr.id AS produto_id, pr.custo AS custo_cadastro, pr.preco AS preco_cadastro,
            pr.estoque, SUM(vi.quantidade) AS quantidade,
            SUM(vi.total) AS receita,
            SUM(COALESCE(vi.custo_unitario, pr.custo, 0) * vi.quantidade) AS custo,
            COUNT(DISTINCT v.id) AS vendas
       FROM venda_item vi
       JOIN venda v ON v.id = vi.venda_id
       LEFT JOIN produto pr ON pr.id = vi.produto_id
      WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.data BETWEEN $2 AND $3
        AND lower(vi.descricao) <> 'venda' AND lower(vi.descricao) NOT LIKE 'conta a receber%'
        AND vi.descricao <> 'Recebido além do que devia'
      GROUP BY 1, 2, 3, 4, 5 ORDER BY 7 DESC`, [casaId, p.de, p.ate]);
  const linhas = r.rows.map((x) => {
    const receita = cent(x.receita), custo = cent(x.custo);
    const lucro = cent(receita - custo);
    return {
      nome: x.nome,
      cadastrado: !!x.produto_id,
      quantidade: n(x.quantidade),
      vendas: Number(x.vendas),
      receita,
      custo,
      lucro,
      margem: receita > 0 ? Math.round((lucro / receita) * 1000) / 10 : null,
      semCusto: custo === 0,
      estoque: x.estoque === null || x.estoque === undefined ? null : n(x.estoque),
      precoMedio: n(x.quantidade) ? cent(receita / n(x.quantidade)) : null,
    };
  });
  const receita = cent(linhas.reduce((s, l) => s + l.receita, 0));
  const lucro = cent(linhas.reduce((s, l) => s + l.lucro, 0));
  return {
    periodo: p,
    linhas,
    total: {
      itens: linhas.length, receita, custo: cent(receita - lucro), lucro,
      margem: receita > 0 ? Math.round((lucro / receita) * 1000) / 10 : null,
      semCusto: linhas.filter((l) => l.semCusto).length,
    },
  };
}

// ------------------------------------------------- gastos por categoria

/** Para onde foi o dinheiro, e o que subiu desde o mês passado. */
export async function relCategorias(casaId, hoje, codigo = 'mes') {
  const p = periodoDe(codigo, hoje);
  const consultaPeriodo = (de, ate) => consulta(
    `SELECT c.id, c.rotulo, COALESCE(SUM(m.valor), 0) AS total, COUNT(*) AS lancamentos
       FROM movimento m JOIN categoria c ON c.id = m.categoria
      WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.tipo = 'saida'
        AND ${competencia()} BETWEEN $2 AND $3
      GROUP BY c.id, c.rotulo`, [casaId, de, ate]);
  const [agora, antes, fornecedores] = await Promise.all([
    consultaPeriodo(p.de, p.ate),
    consultaPeriodo(p.anterior.de, p.anterior.ate),
    consulta(
      `SELECT f.nome, SUM(m.valor) AS total FROM movimento m JOIN fornecedor f ON f.id = m.fornecedor_id
        WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.tipo = 'saida'
          AND ${competencia()} BETWEEN $2 AND $3
        GROUP BY f.nome ORDER BY 2 DESC LIMIT 8`, [casaId, p.de, p.ate]),
  ]);
  const doMesPassado = new Map(antes.rows.map((x) => [x.id, cent(x.total)]));
  const total = cent(agora.rows.reduce((s, x) => s + n(x.total), 0));
  const linhas = agora.rows.map((x) => {
    const valor = cent(x.total);
    const passado = doMesPassado.get(x.id) ?? 0;
    return {
      id: x.id, rotulo: x.rotulo, total: valor, lancamentos: Number(x.lancamentos),
      fatia: total > 0 ? Math.round((valor / total) * 1000) / 10 : 0,
      passado,
      variacao: passado > 0 ? Math.round(((valor - passado) / passado) * 1000) / 10 : null,
      subiu: passado > 0 && valor > passado * 1.2,
    };
  }).sort((a, b) => b.total - a.total);
  return {
    periodo: p,
    linhas,
    fornecedores: fornecedores.rows.map((x) => ({ nome: x.nome, total: cent(x.total) })),
    total: {
      gasto: total,
      passado: cent([...doMesPassado.values()].reduce((s, v) => s + v, 0)),
      categorias: linhas.length,
      subiram: linhas.filter((l) => l.subiu).length,
    },
  };
}

// ------------------------------------------------------------- produtos

/** A lista de produtos e serviços, com preço, custo, margem e giro. */
export async function relProdutos(casaId, hoje, codigo = 'mes') {
  const p = periodoDe(codigo, hoje);
  const r = await consulta(
    `SELECT pr.id, pr.nome, pr.tipo, pr.preco, pr.custo, pr.estoque, pr.estoque_minimo, pr.margem,
            COALESCE(SUM(vi.quantidade) FILTER (WHERE v.data BETWEEN $2 AND $3), 0) AS vendidos,
            COALESCE(SUM(vi.total) FILTER (WHERE v.data BETWEEN $2 AND $3), 0) AS receita,
            MAX(v.data) FILTER (WHERE v.status = 'confirmada')::text AS ultima
       FROM produto pr
       LEFT JOIN venda_item vi ON vi.produto_id = pr.id
       LEFT JOIN venda v ON v.id = vi.venda_id AND v.status = 'confirmada'
      WHERE pr.casa_id = $1 AND pr.ativo AND pr.tipo = 'produto'  -- serviço mora na aba Serviços
      GROUP BY pr.id ORDER BY 9 DESC, pr.nome`, [casaId, p.de, p.ate]);
  const linhas = r.rows.map((x) => ({
    nome: x.nome,
    tipo: x.tipo,
    preco: cent(x.preco),
    custo: cent(x.custo),
    margem: x.margem === null || x.margem === undefined ? null : Math.round(n(x.margem) * 10) / 10,
    lucroUnidade: cent(n(x.preco) - n(x.custo)),
    estoque: x.tipo === 'produto' ? n(x.estoque) : null,
    minimo: x.estoque_minimo === null ? null : n(x.estoque_minimo),
    abaixoDoMinimo: x.tipo === 'produto' && x.estoque_minimo !== null && n(x.estoque) <= n(x.estoque_minimo),
    vendidos: n(x.vendidos),
    receita: cent(x.receita),
    ultima: x.ultima,
    parado: x.tipo === 'produto' && n(x.vendidos) === 0,
    valorParado: x.tipo === 'produto' ? cent(n(x.estoque) * n(x.custo)) : 0,
  }));
  return {
    periodo: p,
    linhas,
    total: {
      produtos: linhas.filter((l) => l.tipo === 'produto').length,
      servicos: linhas.filter((l) => l.tipo === 'servico').length,
      receita: cent(linhas.reduce((s, l) => s + l.receita, 0)),
      valorParado: cent(linhas.reduce((s, l) => s + l.valorParado, 0)),
      parados: linhas.filter((l) => l.parado && l.estoque > 0).length,
      repor: linhas.filter((l) => l.abaixoDoMinimo).length,
      semCusto: linhas.filter((l) => l.tipo === 'produto' && l.custo === 0).length,
    },
  };
}

/** Um ponto de entrada para os seis. */
export async function relatorio(qual, casaId, hoje, codigo = 'mes', filtro = {}) {
  switch (qual) {
    case 'clientes': return relClientes(casaId, hoje, codigo);
    case 'vendas': return relVendas(casaId, hoje, codigo, filtro);
    case 'receber': return relReceber(casaId, hoje);
    case 'pagar': return relPagar(casaId, hoje);
    case 'fornecedores': return relFornecedores(casaId, hoje, codigo);
    case 'dre': return relDre(casaId, hoje, codigo);
    case 'abc': return relAbc(casaId, hoje, codigo);
    case 'margem': return relMargem(casaId, hoje, codigo);
    case 'categorias': return relCategorias(casaId, hoje, codigo);
    case 'produtos': return relProdutos(casaId, hoje, codigo);
    case 'inadimplentes': return relInadimplentes(casaId, hoje);
    case 'estoque': return relEstoque(casaId, hoje);
    default: return null;
  }
}
