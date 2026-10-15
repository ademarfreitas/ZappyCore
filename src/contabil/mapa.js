/**
 * Mapa de contas contábil: cada categoria do Zappy já cai numa conta
 * contábil, e o arquivo do contador sai com a conta DÉBITO e a conta CRÉDITO
 * de cada lançamento — pronto para importar no sistema contábil, sem o
 * contador reclassificar linha a linha. É a ideia dos "posting groups" do
 * Dynamics: quem lança escolhe a categoria (que entende); a conta sai sozinha.
 *
 * O PLANO REFERENCIAL é simples, de propósito, para a pequena empresa do
 * Simples Nacional: o ativo e o passivo de curto prazo que o Zappy movimenta
 * (caixa, clientes, fornecedores, contas a pagar) e o resultado na ordem da
 * DRE (receita, deduções, custos, despesas, financeiro). Cada escritório tem o
 * seu plano: o contador troca o código e o nome de qualquer conta (tabela
 * mapa_contabil, migração 070) e daí em diante o arquivo sai com o plano dele.
 * Só o que foi trocado fica no banco; o resto é o padrão daqui.
 *
 * AS PARTIDAS (o que é débito e o que é crédito):
 *   · venda/receita à vista      D Caixa e bancos        C Receita
 *   · venda a prazo (no dia)     D Clientes              C Receita
 *     e quando o cliente paga    D Caixa e bancos        C Clientes
 *   · gasto à vista              D Despesa/custo         C Caixa e bancos
 *   · gasto a prazo (no dia)     D Despesa/custo         C Fornecedores (com fornecedor) ou Contas a pagar
 *     e quando é pago            D Fornecedores/Contas a pagar  C Caixa e bancos
 * "No dia" é a data do fato (competência); o pagamento, a data do dinheiro.
 * Transferência entre contas e o bolso pessoal não entram (não são da empresa
 * ou não mudam o resultado).
 *
 * Os pagamentos saem do livro de pagamentos (movimento_baixa): conta paga em
 * duas vezes, em meses diferentes, dá dois lançamentos de baixa, cada um no
 * seu mês. (O histórico de antes do livro tem uma linha só, na data do último
 * pagamento — ver a migração 058.)
 */
import { consulta } from '../banco.js';
import { CATEGORIA } from '../relatorios.js';
import { decifra } from '../cifra.js';

/** O plano referencial: código → nome e grupo. A ordem é a do balancete. */
export const PLANO_REFERENCIAL = [
  { chave: 'caixa', conta: '1.1.1.01', nome: 'Caixa e bancos', grupo: 'Ativo circulante' },
  { chave: 'clientes', conta: '1.1.2.01', nome: 'Clientes a receber', grupo: 'Ativo circulante' },
  { chave: 'fornecedores', conta: '2.1.1.01', nome: 'Fornecedores a pagar', grupo: 'Passivo circulante' },
  { chave: 'contas_pagar', conta: '2.1.2.01', nome: 'Contas a pagar', grupo: 'Passivo circulante' },
  { chave: 'venda', conta: '3.1.1.01', nome: 'Receita de vendas e serviços', grupo: 'Receita' },
  { chave: 'outras_receitas', conta: '3.1.1.09', nome: 'Outras receitas', grupo: 'Receita' },
  { chave: 'devolucao', conta: '3.1.2.01', nome: 'Devoluções de vendas', grupo: 'Deduções da receita' },
  { chave: 'impostos', conta: '3.1.2.02', nome: 'Impostos sobre vendas (DAS) e taxas', grupo: 'Deduções da receita' },
  { chave: 'mercadoria', conta: '3.2.1.01', nome: 'Custo das mercadorias e insumos', grupo: 'Custos' },
  { chave: 'servico_terceiro', conta: '3.2.1.02', nome: 'Serviços de terceiros', grupo: 'Custos' },
  { chave: 'comissoes', conta: '3.2.1.03', nome: 'Comissões sobre vendas', grupo: 'Custos' },
  { chave: 'taxas_cartao', conta: '3.2.1.04', nome: 'Taxas de cartão', grupo: 'Custos' },
  { chave: 'transporte_neg', conta: '3.2.1.05', nome: 'Fretes e transporte', grupo: 'Custos' },
  { chave: 'pessoal_neg', conta: '3.3.1.01', nome: 'Salários e encargos', grupo: 'Despesas operacionais' },
  { chave: 'prolabore', conta: '3.3.1.02', nome: 'Pró-labore', grupo: 'Despesas operacionais' },
  { chave: 'estrutura', conta: '3.3.2.01', nome: 'Aluguel, energia e ocupação', grupo: 'Despesas operacionais' },
  { chave: 'marketing', conta: '3.3.2.02', nome: 'Propaganda e marketing', grupo: 'Despesas operacionais' },
  { chave: 'quebra_caixa', conta: '3.3.2.03', nome: 'Diferenças de caixa', grupo: 'Despesas operacionais' },
  { chave: 'outros_neg', conta: '3.3.2.99', nome: 'Outras despesas', grupo: 'Despesas operacionais' },
  { chave: 'juros_tarifas', conta: '3.4.1.01', nome: 'Juros e tarifas bancárias', grupo: 'Resultado financeiro' },
];
const PADRAO = new Map(PLANO_REFERENCIAL.map((x) => [x.chave, x]));
/** As contrapartidas (balanço) — o resto são contas de resultado, uma por categoria. */
export const CONTRAPARTIDAS = ['caixa', 'clientes', 'fornecedores', 'contas_pagar'];
const ROTULO_DA_CHAVE = {
  caixa: 'Dinheiro (caixa e bancos)', clientes: 'Clientes (venda a prazo)', fornecedores: 'Fornecedores (compra a prazo)',
  contas_pagar: 'Contas a pagar sem fornecedor', venda: 'Vendas', outras_receitas: 'Outras entradas', comissoes: 'Comissões de venda',
  juros_tarifas: 'Juros e tarifas bancárias',
};
export const rotuloDaChave = (k) => ROTULO_DA_CHAVE[k] ?? CATEGORIA[k] ?? k;

const CODIGO = /^[0-9A-Za-z.-]{1,30}$/;

/** O mapa da empresa: o padrão com o que o contador trocou por cima. chave → { conta, nome, mudou } */
export async function mapaDaCasa(casaId) {
  const trocas = (await consulta('SELECT chave, conta, nome, atualizado_por, atualizado_em FROM mapa_contabil WHERE casa_id = $1', [casaId])).rows;
  const t = new Map(trocas.map((x) => [x.chave, x]));
  const mapa = {};
  for (const p of PLANO_REFERENCIAL) {
    const x = t.get(p.chave);
    mapa[p.chave] = x ? { conta: x.conta, nome: x.nome, grupo: p.grupo, mudou: true, por: x.atualizado_por, em: x.atualizado_em } : { conta: p.conta, nome: p.nome, grupo: p.grupo, mudou: false };
  }
  return mapa;
}

/**
 * Salva o que veio do formulário (`conta_<chave>` e `nome_<chave>`). Igual ao
 * padrão volta a ser padrão (apaga a troca). Devolve { erros } ou { ok, mudou }.
 */
export async function salvaMapa(casaId, campos, quem) {
  const get = (k) => String((campos.get ? campos.get(k) : campos[k]) ?? '').replace(/\s+/g, ' ').trim();
  const erros = {}; const trocas = [];
  for (const p of PLANO_REFERENCIAL) {
    const conta = get(`conta_${p.chave}`) || p.conta;
    const nome = (get(`nome_${p.chave}`) || p.nome).slice(0, 120);
    if (!CODIGO.test(conta)) { erros[p.chave] = 'Código da conta: só números, letras, ponto e traço (até 30).'; continue; }
    trocas.push({ chave: p.chave, conta, nome, padrao: conta === p.conta && nome === p.nome });
  }
  if (Object.keys(erros).length) return { erros };
  let mudou = 0;
  for (const x of trocas) {
    if (x.padrao) {
      mudou += (await consulta('DELETE FROM mapa_contabil WHERE casa_id = $1 AND chave = $2', [casaId, x.chave])).rowCount;
    } else {
      const r = await consulta(
        `INSERT INTO mapa_contabil (casa_id, chave, conta, nome, atualizado_por) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (casa_id, chave) DO UPDATE SET conta = EXCLUDED.conta, nome = EXCLUDED.nome, atualizado_por = EXCLUDED.atualizado_por, atualizado_em = now()
           WHERE mapa_contabil.conta <> EXCLUDED.conta OR mapa_contabil.nome <> EXCLUDED.nome`,
        [casaId, x.chave, x.conta, x.nome, String(quem ?? '').slice(0, 60) || null]);
      mudou += r.rowCount;
    }
  }
  return { ok: true, mudou };
}

/** A conta de resultado da categoria (categoria nova ou desconhecida cai em "outras"). */
function contaDaCategoria(mapa, tipo, categoria) {
  if (mapa[categoria] && !CONTRAPARTIDAS.includes(categoria)) return mapa[categoria];
  return tipo === 'entrada' ? mapa.outras_receitas : mapa.outros_neg;
}

const cent = (v) => Math.round((Number(v) || 0) * 100) / 100;

/**
 * Os lançamentos contábeis do período, em partidas dobradas (ver o topo).
 * Cada linha: { data, debito, nomeDebito, credito, nomeCredito, valor, historico, documento, quem, origem }.
 */
export async function lancamentosContabeis(casaId, de, ate, mapa = null) {
  mapa ??= await mapaDaCasa(casaId);
  // os pagamentos vêm do livro de pagamentos (movimento_baixa, migração 058):
  // uma linha por pagamento, cada uma na data em que o dinheiro mexeu
  const r = (await consulta(
    `SELECT m.id, m.tipo, m.categoria, m.valor::float AS valor,
            m.data_fato::text AS fato, m.descricao_cifrada, m.descricao_chave, m.fornecedor_id, v.numero AS venda,
            COALESCE(cl.nome, fo.nome) AS quem, COALESCE(cl.documento, fo.documento) AS documento,
            COALESCE((SELECT json_agg(json_build_object('valor', b.valor::float, 'data', b.data::text) ORDER BY b.data, b.criado_em)
                        FROM movimento_baixa b WHERE b.movimento_id = m.id), '[]'::json) AS baixas
       FROM movimento m
       LEFT JOIN cliente cl ON cl.id = m.cliente_id LEFT JOIN fornecedor fo ON fo.id = m.fornecedor_id
       LEFT JOIN venda v ON v.id = m.venda_id
      WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.tipo IN ('entrada', 'saida')
        AND (m.data_fato BETWEEN $2::date AND $3::date
             OR EXISTS (SELECT 1 FROM movimento_baixa b WHERE b.movimento_id = m.id AND b.data BETWEEN $2::date AND $3::date))
      ORDER BY m.data_fato, m.criado_em`, [casaId, de, ate])).rows;
  const linhas = [];
  const dentro = (d) => d && d >= de && d <= ate;
  for (const m of r) {
    const resultado = contaDaCategoria(mapa, m.tipo, m.categoria);
    const ponte = m.tipo === 'entrada' ? mapa.clientes : m.fornecedor_id ? mapa.fornecedores : mapa.contas_pagar;
    let texto = null;
    try { texto = m.descricao_cifrada ? decifra(m.descricao_cifrada, m.descricao_chave) : null; } catch { texto = null; }
    const base = m.venda ? `Venda nº ${m.venda}` : texto || rotuloDaChave(m.categoria);
    const historico = (h) => [h, m.quem].filter(Boolean).join(' — ').slice(0, 200);
    const linha = (data, d, c, valor, h, origem) => linhas.push({
      data, debito: d.conta, nomeDebito: d.nome, credito: c.conta, nomeCredito: c.nome, valor: cent(valor),
      historico: historico(h), documento: m.documento ?? '', quem: m.quem ?? '', origem,
    });
    // à vista: pago por inteiro no mesmo dia do fato — uma partida só, direto no caixa
    const baixas = m.baixas ?? [];
    const aVista = baixas.length > 0 && baixas.every((b) => b.data === m.fato) && cent(baixas.reduce((s, b) => s + b.valor, 0)) >= cent(m.valor);
    if (aVista) {
      if (!dentro(m.fato)) continue;
      if (m.tipo === 'entrada') linha(m.fato, mapa.caixa, resultado, m.valor, base, 'à vista');
      else linha(m.fato, resultado, mapa.caixa, m.valor, base, 'à vista');
      continue;
    }
    // a prazo: o fato (competência) contra a conta-ponte…
    if (dentro(m.fato)) {
      if (m.tipo === 'entrada') linha(m.fato, ponte, resultado, m.valor, base, 'a prazo');
      else linha(m.fato, resultado, ponte, m.valor, base, 'a prazo');
    }
    // …e cada pagamento, na data do dinheiro, baixando a ponte
    for (const b of baixas) {
      if (!dentro(b.data)) continue;
      if (m.tipo === 'entrada') linha(b.data, mapa.caixa, ponte, b.valor, `Recebimento: ${base}`, 'baixa');
      else linha(b.data, ponte, mapa.caixa, b.valor, `Pagamento: ${base}`, 'baixa');
    }
  }
  return linhas.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
}

/** O total por conta (débitos − créditos) — a conferência: a soma de tudo é zero. */
export function saldosPorConta(linhas) {
  const s = new Map();
  for (const l of linhas) {
    s.set(l.debito, cent((s.get(l.debito) ?? 0) + l.valor));
    s.set(l.credito, cent((s.get(l.credito) ?? 0) - l.valor));
  }
  return s;
}
