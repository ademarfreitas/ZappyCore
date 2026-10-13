/**
 * A apuração: dos lançamentos do dia a dia aos números que o contador usa.
 *
 * Duas lentes, porque a lei usa as duas:
 *   · COMPETÊNCIA (data da venda) — receita bruta do MEI e do Simples;
 *   · CAIXA (data em que o dinheiro entrou/saiu) — livro-caixa e carnê-leão.
 *
 * A NATUREZA de cada venda (revenda, indústria ou serviço) sai dos itens: o
 * serviço cadastrado é serviço; o produto é revenda ou indústria conforme a
 * empresa; a venda digitada sem item usa o padrão da empresa — e, sem padrão,
 * fica "a classificar", que vira pendência (o contador não pode adivinhar).
 */
import { consulta } from '../banco.js';
import { regimeDa, irMensal, DEDUTIVEL_LIVRO_CAIXA, situacaoMei, parcelaIsentaMei, aliquotaEfetiva, ANEXO_DA_NATUREZA } from './regras.js';
import { CATEGORIA } from '../relatorios.js';
import { resultadoDoPeriodo } from '../resultado.js';

const cent = (v) => Math.round((Number(v) || 0) * 100) / 100;
const soma = (l, f) => cent(l.reduce((s, x) => s + (f(x) || 0), 0));
const docTipo = (doc) => { const d = String(doc ?? '').replace(/\D/g, ''); return d.length === 14 ? 'pj' : d.length === 11 ? 'pf' : 'sem'; };
export const NATUREZAS = { revenda: 'Revenda de mercadorias', industria: 'Venda de produtos fabricados', servico: 'Prestação de serviços', a_classificar: 'A classificar' };

/** A configuração fiscal da empresa (com o regime já deduzido). */
export async function configFiscal(casaId) {
  const c = (await consulta(
    `SELECT negocio_nome, nome, cnpj, mei, negocio_tipo, regime_tributario, produtos_origem, natureza_padrao,
            contador_nome, contador_email, contador_telefone, criada_em::date::text AS criada
       FROM casa WHERE id = $1`, [casaId])).rows[0];
  if (!c) return null;
  const padrao = c.natureza_padrao ?? (c.negocio_tipo === 'servico' ? 'servico' : c.negocio_tipo === 'produto' ? (c.produtos_origem ?? 'revenda') : null);
  return { ...c, regime: regimeDa(c), produtosOrigem: c.produtos_origem ?? 'revenda', naturezaPadrao: padrao };
}

/** As vendas do período (competência), cada uma com a natureza, o tipo de cliente e se tem nota. */
export async function vendasDoPeriodo(casaId, de, ate, cfg) {
  const r = await consulta(
    `SELECT v.id, v.numero, v.data::text AS data, v.total::float AS total, v.forma_pagamento AS forma,
            c.nome AS cliente, c.documento,
            EXISTS (SELECT 1 FROM nota_fiscal n WHERE n.venda_id = v.id AND n.casa_id = v.casa_id AND n.status = 'autorizada' AND n.ambiente = 'producao') AS com_nota,
            COALESCE((SELECT sum(vi.total) FROM venda_item vi JOIN produto p ON p.id = vi.produto_id WHERE vi.venda_id = v.id AND p.tipo = 'servico'), 0)::float AS it_servico,
            COALESCE((SELECT sum(vi.total) FROM venda_item vi JOIN produto p ON p.id = vi.produto_id WHERE vi.venda_id = v.id AND p.tipo = 'produto'), 0)::float AS it_produto,
            COALESCE((SELECT sum(vi.total) FROM venda_item vi WHERE vi.venda_id = v.id AND vi.produto_id IS NULL), 0)::float AS it_avulso
       FROM venda v LEFT JOIN cliente c ON c.id = v.cliente_id
      WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.data BETWEEN $2::date AND $3::date
      ORDER BY v.data, v.numero`, [casaId, de, ate]);
  return r.rows.map((v) => {
    // o total da venda (com desconto) repartido pela proporção dos itens
    const itens = v.it_servico + v.it_produto + v.it_avulso;
    const avulsa = cfg.naturezaPadrao ?? 'a_classificar';
    // lista, não objeto: produto e venda avulsa podem cair na MESMA natureza (revenda) e um sobrescreveria o outro
    const partes = itens > 0
      ? [['servico', v.it_servico / itens], [cfg.produtosOrigem, v.it_produto / itens], [avulsa, v.it_avulso / itens]]
      : [[avulsa, 1]];
    const porNatureza = {};
    for (const [k, p] of partes) if (p > 0) porNatureza[k] = cent((porNatureza[k] ?? 0) + v.total * p);
    return { id: v.id, numero: v.numero, data: v.data, total: cent(v.total), forma: v.forma, cliente: v.cliente, documento: v.documento,
      tipoCliente: docTipo(v.documento), comNota: v.com_nota, porNatureza };
  });
}

/**
 * As devoluções do período (pela data da devolução), com a natureza dos
 * itens que voltaram. A devolução deduz a receita bruta do mês em que
 * acontece (base do DAS do Simples e do teto do MEI), em qualquer forma de
 * reembolso: a venda já contou o valor inteiro na receita.
 */
export async function devolucoesFiscaisDoPeriodo(casaId, de, ate, cfg) {
  const r = await consulta(
    `SELECT d.id, d.numero, d.data::text AS data, d.valor::float AS total,
            COALESCE(sum(di.valor) FILTER (WHERE p.tipo = 'servico'), 0)::float AS it_servico,
            COALESCE(sum(di.valor) FILTER (WHERE p.tipo = 'produto'), 0)::float AS it_produto,
            COALESCE(sum(di.valor) FILTER (WHERE p.id IS NULL), 0)::float AS it_avulso
       FROM devolucao d JOIN devolucao_item di ON di.devolucao_id = d.id LEFT JOIN produto p ON p.id = di.produto_id
      WHERE d.casa_id = $1 AND d.data BETWEEN $2::date AND $3::date
      GROUP BY d.id ORDER BY d.data, d.numero`, [casaId, de, ate]);
  const avulsa = cfg.naturezaPadrao ?? 'a_classificar';
  return r.rows.map((d) => {
    const itens = d.it_servico + d.it_produto + d.it_avulso;
    const partes = itens > 0
      ? [['servico', d.it_servico / itens], [cfg.produtosOrigem, d.it_produto / itens], [avulsa, d.it_avulso / itens]]
      : [[avulsa, 1]];
    const porNatureza = {};
    for (const [k, p] of partes) if (p > 0) porNatureza[k] = cent((porNatureza[k] ?? 0) + d.total * p);
    return { id: d.id, numero: d.numero, data: d.data, total: cent(d.total), porNatureza };
  });
}

/**
 * Receita somada: por natureza, com e sem nota, por tipo de cliente. Com as
 * devoluções do período, `total` e `porNatureza` saem LÍQUIDOS (receita
 * bruta − devoluções: é a base do DAS e do teto do MEI); `bruta` e
 * `devolucoes` mostram a conta.
 */
export function somaReceitas(vendas, devolucoes = []) {
  const porNatureza = {};
  const comNota = {};
  const semNota = {};
  for (const v of vendas) {
    for (const [k, val] of Object.entries(v.porNatureza)) {
      porNatureza[k] = cent((porNatureza[k] ?? 0) + val);
      const alvo = v.comNota ? comNota : semNota;
      alvo[k] = cent((alvo[k] ?? 0) + val);
    }
  }
  for (const d of devolucoes) {
    for (const [k, val] of Object.entries(d.porNatureza)) porNatureza[k] = cent((porNatureza[k] ?? 0) - val);
  }
  const bruta = soma(vendas, (v) => v.total);
  const devolvido = soma(devolucoes, (d) => d.total);
  return {
    total: cent(bruta - devolvido),
    bruta, devolucoes: devolvido,
    vendas: vendas.length,
    porNatureza, comNota, semNota,
    porCliente: { pj: soma(vendas.filter((v) => v.tipoCliente === 'pj'), (v) => v.total), pf: soma(vendas.filter((v) => v.tipoCliente === 'pf'), (v) => v.total), sem: soma(vendas.filter((v) => v.tipoCliente === 'sem'), (v) => v.total) },
    comNotaTotal: soma(vendas.filter((v) => v.comNota), (v) => v.total),
  };
}

/** As saídas do negócio do período (competência), com fornecedor e documento. */
export async function despesasDoPeriodo(casaId, de, ate) {
  const r = await consulta(
    `SELECT m.id, m.data_fato::text AS data, m.valor::float AS valor, m.categoria, m.situacao, f.nome AS fornecedor, f.documento
       FROM movimento m LEFT JOIN fornecedor f ON f.id = m.fornecedor_id
      WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.tipo = 'saida' AND m.cancelado_em IS NULL
        AND m.data_fato BETWEEN $2::date AND $3::date
      ORDER BY m.data_fato`, [casaId, de, ate]);
  return r.rows.map((x) => ({ ...x, valor: cent(x.valor), rotulo: CATEGORIA[x.categoria] ?? x.categoria }));
}

/** O que entrou e saiu DE VERDADE no período (caixa), com o tipo do cliente — base do carnê-leão. */
export async function caixaDoPeriodo(casaId, de, ate) {
  const r = await consulta(
    // pelo livro de pagamentos: cada pagamento no mês em que aconteceu (parcial incluído)
    `SELECT m.tipo, m.categoria, b.valor::float AS pago, b.data::text AS dia, m.venda_id IS NOT NULL AS de_venda, cl.documento
       FROM movimento_baixa b JOIN movimento m ON m.id = b.movimento_id LEFT JOIN cliente cl ON cl.id = m.cliente_id
      WHERE b.casa_id = $1 AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.tipo IN ('entrada', 'saida')
        AND b.data BETWEEN $2::date AND $3::date`, [casaId, de, ate]);
  const ent = r.rows.filter((x) => x.tipo === 'entrada');
  const sai = r.rows.filter((x) => x.tipo === 'saida');
  const porCategoria = {};
  for (const x of sai) porCategoria[x.categoria] = cent((porCategoria[x.categoria] ?? 0) + x.pago);
  return {
    entrou: soma(ent, (x) => x.pago),
    entrouDePf: soma(ent.filter((x) => docTipo(x.documento) !== 'pj'), (x) => x.pago),
    entrouDePj: soma(ent.filter((x) => docTipo(x.documento) === 'pj'), (x) => x.pago),
    entradasSemVenda: soma(ent.filter((x) => !x.de_venda), (x) => x.pago),
    saiu: soma(sai, (x) => x.pago),
    porCategoria,
    dedutivel: soma(sai.filter((x) => DEDUTIVEL_LIVRO_CAIXA.has(x.categoria)), (x) => x.pago),
    prolabore: soma(sai.filter((x) => x.categoria === 'prolabore'), (x) => x.pago),
  };
}

/** Contas em aberto no fim do período (o balancete do dono): quem deve e o que deve. */
export async function emAbertoAte(casaId, ate) {
  const r = await consulta(
    `SELECT m.tipo, sum(m.valor - m.valor_baixado)::float AS aberto, count(*)::int AS quantas,
            sum(m.valor - m.valor_baixado) FILTER (WHERE m.data_caixa < $2::date - 30)::float AS velho
       FROM movimento m
      WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.situacao = 'pendente'
        AND m.data_fato <= $2::date AND m.tipo IN ('entrada', 'saida')
      GROUP BY m.tipo`, [casaId, ate]);
  const de = (t) => r.rows.find((x) => x.tipo === t) ?? { aberto: 0, quantas: 0, velho: 0 };
  return { receber: { valor: cent(de('entrada').aberto), quantas: de('entrada').quantas, velho: cent(de('entrada').velho) },
    pagar: { valor: cent(de('saida').aberto), quantas: de('saida').quantas, velho: cent(de('saida').velho) } };
}

/** A folha informada na Minha Equipe (salários de quem está ativo). */
export async function folha(casaId) {
  const r = (await consulta(`SELECT count(*)::int AS pessoas, COALESCE(sum(salario), 0)::float AS total
      FROM funcionario WHERE casa_id = $1 AND ativo AND cargo <> 'proprietario' AND salario > 0`, [casaId])).rows[0];
  return { pessoas: r.pessoas, total: cent(r.total) };
}

/**
 * As pendências: o que o contador vai perguntar. Cada uma diz o que é, quanto
 * pesa e onde resolver — resolver antes de mandar poupa a ida e volta.
 */
export function pendencias({ cfg, receitas, vendas, despesas, caixa, aberto }) {
  const p = [];
  const aClassificar = receitas.porNatureza.a_classificar ?? 0;
  if (aClassificar > 0) {
    p.push({ nivel: 'alto', chave: 'natureza', titulo: 'Vendas sem saber se é produto ou serviço',
      texto: `R$ ${fmt(aClassificar)} em vendas digitadas sem item. Diga abaixo o que você mais vende — ou cadastre os itens.`, link: '#config' });
  }
  const outros = despesas.filter((d) => d.categoria === 'outros_neg');
  if (outros.length) {
    p.push({ nivel: 'medio', chave: 'outros', titulo: `${outros.length} ${outros.length === 1 ? 'gasto' : 'gastos'} em "Outros"`,
      texto: `R$ ${fmt(soma(outros, (d) => d.valor))} sem categoria. O contador precisa saber o que é para classificar.`, link: '/financeiro' });
  }
  const semFornecedor = despesas.filter((d) => !d.fornecedor && d.valor >= 500 && d.categoria !== 'prolabore' && d.categoria !== 'pessoal_neg');
  if (semFornecedor.length) {
    p.push({ nivel: 'medio', chave: 'fornecedor', titulo: `${semFornecedor.length} ${semFornecedor.length === 1 ? 'gasto grande' : 'gastos grandes'} sem fornecedor`,
      texto: `Acima de R$ 500 sem dizer de quem foi (R$ ${fmt(soma(semFornecedor, (d) => d.valor))}). Separe a nota ou o recibo — é o comprovante da despesa.`, link: '/financeiro' });
  }
  const pjSemNota = vendas.filter((v) => v.tipoCliente === 'pj' && !v.comNota);
  if (pjSemNota.length) {
    p.push({ nivel: cfg.regime === 'mei' || cfg.regime === 'simples' ? 'alto' : 'medio', chave: 'nota_pj',
      titulo: `${pjSemNota.length} ${pjSemNota.length === 1 ? 'venda' : 'vendas'} para empresa sem nota fiscal`,
      texto: `R$ ${fmt(soma(pjSemNota, (v) => v.total))}. Venda para CNPJ exige nota — inclusive do MEI.`, link: '/fiscal' });
  }
  if (caixa.entradasSemVenda > 0) {
    p.push({ nivel: 'medio', chave: 'entradas', titulo: 'Dinheiro que entrou sem ser venda',
      texto: `R$ ${fmt(caixa.entradasSemVenda)}. Se foi venda, registre como venda; se foi empréstimo ou dinheiro seu, avise o contador — não é receita.`, link: '/financeiro/extrato' });
  }
  if (aberto.receber.velho > 0 || aberto.pagar.velho > 0) {
    p.push({ nivel: 'baixo', chave: 'velhas', titulo: 'Contas vencidas há mais de 30 dias',
      texto: `A receber: R$ ${fmt(aberto.receber.velho)} · a pagar: R$ ${fmt(aberto.pagar.velho)}. Se já foram pagas, dê baixa — senão o caixa do contador não fecha.`, link: '/financeiro/receber' });
  }
  if ((cfg.regime === 'simples' || cfg.regime === 'presumido' || cfg.regime === 'real') && caixa.prolabore === 0) {
    p.push({ nivel: 'baixo', chave: 'prolabore', titulo: 'Nenhum pró-labore no mês',
      texto: 'Sócio que trabalha na empresa normalmente tem pró-labore (com INSS). Se você retira dinheiro, registre: "paguei meu pró-labore 2000".', link: null });
  }
  return p;
}
const fmt = (v) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ------------------------------------------------------------------ o mês

const mesDe = (chave) => {
  const [a, m] = chave.split('-').map(Number);
  return { chave, de: `${chave}-01`, ate: `${chave}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}` };
};

/** O fechamento do mês: tudo o que a tela, o pacote e o link mostram. */
export async function fechamentoDoMes(casaId, chave) {
  const cfg = await configFiscal(casaId);
  const m = mesDe(chave);
  const [vendas, devolucoes, despesas, caixa, aberto, fl, res] = await Promise.all([
    vendasDoPeriodo(casaId, m.de, m.ate, cfg), devolucoesFiscaisDoPeriodo(casaId, m.de, m.ate, cfg),
    despesasDoPeriodo(casaId, m.de, m.ate), caixaDoPeriodo(casaId, m.de, m.ate), emAbertoAte(casaId, m.ate), folha(casaId),
    resultadoDoPeriodo(casaId, m.de, m.ate)]);
  const receitas = somaReceitas(vendas, devolucoes);
  const porCategoria = {};
  for (const d of despesas) porCategoria[d.rotulo] = cent((porCategoria[d.rotulo] ?? 0) + d.valor);
  const totalDespesas = soma(despesas, (d) => d.valor);
  const extra = {};
  if (cfg.regime === 'simples') extra.simples = await simplesDoMes(casaId, chave, cfg, receitas);
  if (cfg.regime === 'autonomo') extra.carneLeao = carneLeao(caixa);
  return {
    cfg, mes: m, vendas, devolucoes, despesas, caixa, aberto, folha: fl, receitas, porCategoria,
    // o resultado é o mesmo do painel e das DREs (resultado.js): transferência
    // fora, estorno de fornecedor reduzindo o gasto e pró-labore abaixo dele
    totalDespesas, resultado: res.resultado, prolaboreDoMes: res.distribuicao, sobra: res.sobra,
    pendencias: pendencias({ cfg, receitas, vendas, despesas, caixa, aberto }),
    ...extra,
  };
}

/** Carnê-leão do mês (autônomo sem CNPJ): o que veio de pessoa física, menos o livro-caixa. */
export function carneLeao(caixa) {
  const est = irMensal({ rendimentos: caixa.entrouDePf, deducoes: caixa.dedutivel, simplificado: true });
  return { rendimentosPf: caixa.entrouDePf, rendimentosPj: caixa.entrouDePj, livroCaixa: caixa.dedutivel, ...est,
    usouSimplificado: caixa.dedutivel < 607.20 };
}

/** Simples: a receita do mês por anexo, o RBT12 e a alíquota efetiva estimada. */
export async function simplesDoMes(casaId, chave, cfg, receitas) {
  const [a, m] = chave.split('-').map(Number);
  const ini = new Date(Date.UTC(a, m - 13, 1)).toISOString().slice(0, 10);
  const fim = new Date(Date.UTC(a, m - 1, 0)).toISOString().slice(0, 10);
  const r = (await consulta(
    // meses de ATIVIDADE (da primeira venda até o fim da janela), não meses COM venda:
    // empresa antiga que ficou meses parada não tem o RBT12 inflado (LC 123, art. 18 §2
    // é só para o ano em que a empresa começou)
    `SELECT COALESCE(sum(total) FILTER (WHERE data BETWEEN $2::date AND $3::date), 0)::float AS t,
            LEAST(12, GREATEST(0, (extract(year FROM age(date_trunc('month', $3::date) + interval '1 month', date_trunc('month', min(data)))) * 12
              + extract(month FROM age(date_trunc('month', $3::date) + interval '1 month', date_trunc('month', min(data)))))::int)) AS meses
       FROM venda WHERE casa_id = $1 AND status = 'confirmada' AND data <= $3::date`, [casaId, ini, fim])).rows[0];
  r.meses = r.meses ?? 0;
  // a receita bruta dos 12 meses também é líquida das devoluções (cada uma no mês em que aconteceu)
  r.t -= Number((await consulta(
    `SELECT COALESCE(sum(valor), 0)::float AS d FROM devolucao WHERE casa_id = $1 AND data BETWEEN $2::date AND $3::date`, [casaId, ini, fim])).rows[0].d);
  // menos de 12 meses de história: RBT12 proporcional (média dos meses × 12)
  const rbt12 = r.meses >= 12 || r.meses === 0 ? cent(r.t) : cent((r.t / r.meses) * 12);
  const anexos = {};
  for (const [nat, v] of Object.entries(receitas.porNatureza)) {
    const anexo = ANEXO_DA_NATUREZA[nat] ?? 'III';
    anexos[anexo] = cent((anexos[anexo] ?? 0) + v);
  }
  const linhas = Object.entries(anexos).map(([anexo, receita]) => {
    const aliq = aliquotaEfetiva(rbt12 || receitas.total * 12, anexo);
    return { anexo, receita, aliquota: aliq, das: aliq === null ? null : cent(receita * aliq) };
  });
  return { rbt12, proporcional: r.meses > 0 && r.meses < 12, linhas, dasEstimado: soma(linhas, (l) => l.das ?? 0) };
}

/** O resumo do mês no WhatsApp ("contador", "fechamento do mês"). */
export function textoDoFechamento(f, link) {
  const r = (v) => `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const [a, m] = f.mes.chave.split('-');
  const linhas = [`*Fechamento de ${m}/${a}* 🧾`, '',
    f.receitas.devolucoes
      ? `Receita: *${r(f.receitas.total)}* (vendas ${r(f.receitas.bruta)} − devoluções ${r(f.receitas.devolucoes)})`
      : `Receita bruta: *${r(f.receitas.total)}* (${f.receitas.vendas} ${f.receitas.vendas === 1 ? 'venda' : 'vendas'})`,
    `Despesas: ${r(f.totalDespesas)}`,
    `Resultado: ${r(f.resultado)}`];
  if (f.cfg.regime === 'mei') linhas.push('', `MEI: DAS até o dia 20. O relatório mensal das receitas já está pronto para imprimir.`);
  if (f.simples) linhas.push('', `DAS estimado do mês: ${r(f.simples.dasEstimado)} (o contador confirma no PGDAS-D).`);
  if (f.carneLeao) linhas.push('', `Carnê-leão estimado: ${r(f.carneLeao.imposto)} (recebido de pessoas físicas: ${r(f.carneLeao.rendimentosPf)}).`);
  linhas.push('', f.pendencias.length
    ? `⚠️ ${f.pendencias.length} ${f.pendencias.length === 1 ? 'ponto' : 'pontos'} para acertar antes de mandar ao contador:\n${f.pendencias.slice(0, 3).map((p) => `• ${p.titulo}`).join('\n')}`
    : '✅ Nada pendente: o pacote do contador está pronto.');
  linhas.push('', `Abrir, baixar o pacote e criar o link do contador: ${link}`);
  return linhas.join('\n');
}

// ------------------------------------------------------------------ o ano

/** O ano: receita mês a mês, o limite do MEI, a parcela isenta do IR do dono. */
export async function resumoDoAno(casaId, ano) {
  const cfg = await configFiscal(casaId);
  const de = `${ano}-01-01`, ate = `${ano}-12-31`;
  const [vendas, devolucoes, despesas, caixa] = await Promise.all([vendasDoPeriodo(casaId, de, ate, cfg), devolucoesFiscaisDoPeriodo(casaId, de, ate, cfg),
    despesasDoPeriodo(casaId, de, ate), caixaDoPeriodo(casaId, de, ate)]);
  // líquida das devoluções: é ela que conta para o teto do MEI e para a DASN
  const receitas = somaReceitas(vendas, devolucoes);
  const meses = Array.from({ length: 12 }, (_, i) => {
    const chave = `${ano}-${String(i + 1).padStart(2, '0')}`;
    const vm = vendas.filter((v) => v.data.startsWith(chave));
    return { chave, ...somaReceitas(vm, devolucoes.filter((d) => d.data.startsWith(chave))) };
  });
  const operacionais = despesas.filter((d) => d.categoria !== 'prolabore');
  const lucroEvidenciado = cent(receitas.total - soma(operacionais, (d) => d.valor));
  const prolabore = soma(despesas.filter((d) => d.categoria === 'prolabore'), (d) => d.valor);
  // limite proporcional só no ano em que o MEI foi ABERTO — e a data de abertura
  // é a do CNPJ, não a do cadastro aqui (quase todo MEI chega já aberto). Sem ela,
  // limite cheio; a tela avisa da regra do ano de abertura.
  const mesesAtivos = 12;
  const out = { cfg, ano, receitas, meses, despesas: soma(despesas, (d) => d.valor), prolabore, lucroEvidenciado, caixa };
  if (cfg.regime === 'mei') {
    out.mei = situacaoMei(receitas.total, mesesAtivos);
    out.mei.mesesAtivos = mesesAtivos;
    const r = receitas.porNatureza;
    out.dasn = {
      comercioIndustria: cent((r.revenda ?? 0) + (r.industria ?? 0)),
      servicos: cent(r.servico ?? 0),
      aClassificar: cent(r.a_classificar ?? 0),
      total: receitas.total,
      empregado: (await folha(casaId)).pessoas > 0,
    };
    out.ir = parcelaIsentaMei({ receitas: { revenda: r.revenda ?? 0, industria: r.industria ?? 0, servico: (r.servico ?? 0) + (r.a_classificar ?? 0) }, lucroEvidenciado });
  }
  if (cfg.regime === 'autonomo') {
    out.carneLeao = await Promise.all(meses.map(async (mm) => {
      const x = mesDe(mm.chave);
      return { chave: mm.chave, ...carneLeao(await caixaDoPeriodo(casaId, x.de, x.ate)) };
    }));
  }
  return out;
}
