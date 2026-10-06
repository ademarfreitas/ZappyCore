/**
 * Primeiros passos: a lista do painel da conta nova. Cada item é conferido no
 * banco (feito é feito de verdade, não um "marquei que fiz"), e a lista some
 * sozinha quando tudo está feito, quando a pessoa fecha, ou quando a conta já
 * passou da fase de começo (DIAS_DA_LISTA).
 *
 * A lista é do negócio e do plano: a loja (produto) prepara o catálogo pela
 * nota do fornecedor, o código de barras, a maquininha e o caixa; quem presta
 * serviço, o catálogo de serviços e o primeiro orçamento. Item de recurso que o
 * plano não tem não aparece (a lista não vende — ensina). Cada passo bem feito
 * aqui é um chamado a menos no suporte.
 */
import { consulta } from './banco.js';
import { pode } from './planos.js';

export const DIAS_DA_LISTA = 45;
const MAXIMO = 8;
/** Os passos que toda empresa vê; os do segmento completam até MAXIMO. */
const ESSENCIAIS = new Set(['venda', 'produto', 'servico', 'pix', 'empresa']);

/** A lista, a partir do que já existe no banco (r), do tipo de negócio e do plano. Pura. */
export function listaDePassos(r, plano = null) {
  const tipo = r.negocio_tipo ?? 'ambos';
  const vende = tipo !== 'servico';
  const presta = tipo !== 'produto';
  const tem = (rec) => !plano || pode(plano, rec);
  const itens = [];
  const poe = (cond, i) => { if (cond) itens.push(i); };

  // 1) o "aha": a primeira venda — no caixa, para a loja com PDV
  poe(true, vende && tem('pdv')
    ? { chave: 'venda', feito: r.caixa, titulo: 'Abra o caixa e faça a primeira venda no PDV',
      como: 'Fundo de troco, passe o produto e F9 para pagar. Alt+1…6 escolhem a forma.', link: '/pdv', rotulo: 'Abrir o PDV' }
    : { chave: 'venda', feito: r.venda, titulo: 'Registre sua primeira venda',
      como: 'Mande no WhatsApp: <i>vendi 2 bolos pra Ana, 60 reais no Pix</i> — ou use o botão Vender.', link: '/vendas', rotulo: 'Vender' });
  // 2) o catálogo
  poe(vende, tem('estoque')
    ? { chave: 'produto', feito: r.produto, titulo: 'Traga seus produtos',
      como: 'Pela nota do fornecedor (o XML): produto, custo, estoque e código de barras de uma vez. Ou importe de uma planilha.', link: '/estoque/nota', rotulo: 'Entrada pela nota' }
    : { chave: 'produto', feito: r.produto, titulo: 'Cadastre seus produtos',
      como: 'Com preço, a venda sai só com o nome. Dá para importar de planilha.', link: '/produtos', rotulo: 'Catálogo' });
  poe(presta, { chave: 'servico', feito: r.servico, titulo: 'Cadastre seus serviços',
    como: 'Nome e preço de cada serviço: o orçamento e a venda saem em dois toques.', link: tem('servicos') ? '/servicos' : '/produtos', rotulo: 'Serviços' });
  // 3) o balcão: leitor e maquininha
  poe(vende && tem('pdv'), { chave: 'codigo', feito: r.codigo, titulo: 'Ligue o leitor de código de barras',
    como: 'Produto de fábrica já tem código. Sem código? Gere um interno e imprima as etiquetas.', link: '/empresa/codigos', rotulo: 'Código de barras' });
  poe(vende && tem('pdv'), { chave: 'maquininha', feito: r.maquininha, titulo: 'Configure a maquininha de cartão',
    como: 'Diga qual maquininha você usa e as taxas — ou integre o Mercado Pago Point para cobrar direto do caixa.', link: '/empresa/recebimentos', rotulo: 'Recebimentos' });
  // 4) quem presta serviço vende por orçamento
  poe(presta && tem('orcamentos'), { chave: 'orcamento', feito: r.orcamento, titulo: 'Mande seu primeiro orçamento',
    como: 'O cliente aprova pelo link, com um clique, e vira venda.', link: '/orcamentos/novo', rotulo: 'Novo orçamento' });
  // 5) receber
  poe(true, { chave: 'pix', feito: r.pix, titulo: 'Coloque sua chave Pix',
    como: 'A cobrança e a fatura já saem com o QR Code para o cliente pagar.', link: '/empresa', rotulo: 'Minha empresa' });
  // 6) a nota fiscal
  poe(tem('fiscal'), { chave: 'fiscal', feito: r.fiscal, titulo: 'Configure a nota fiscal',
    como: 'Regime e certificado digital A1: a nota sai da venda — ou sozinha, a cada venda.', link: '/fiscal', rotulo: 'Notas Fiscais' });
  poe(true, { chave: 'empresa', feito: r.empresa, titulo: 'Complete os dados da empresa',
    como: 'CNPJ (ou CPF) e um contato: vão no orçamento, na fatura e na nota.', link: '/empresa', rotulo: 'Minha empresa' });
  poe(true, { chave: 'cliente', feito: r.cliente, titulo: 'Cadastre seus clientes',
    como: 'A venda com nome já cadastra. Ou importe sua lista de uma planilha.', link: '/clientes', rotulo: 'Clientes' });
  poe(true, { chave: 'logo', feito: r.logo, titulo: 'Envie sua logo',
    como: 'Aparece no orçamento, na fatura e nas planilhas.', link: '/empresa#form-logo', rotulo: 'Enviar logo' });

  // curta: os essenciais sempre; os do segmento, na ordem, até MAXIMO (o fim — cliente, logo — espera)
  let vagas = MAXIMO - itens.filter((i) => ESSENCIAIS.has(i.chave)).length;
  const lista = itens.filter((i) => ESSENCIAIS.has(i.chave) || vagas-- > 0);
  const feitos = lista.filter((i) => i.feito).length;
  return { itens: lista, feitos, total: lista.length };
}

export async function primeirosPassos(casaId, plano = null) {
  const r = (await consulta(
    `SELECT c.passos_ocultos_em, c.criada_em < now() - make_interval(days => $2) AS antiga, c.negocio_tipo,
            c.pix_chave IS NOT NULL AS pix,
            (c.cnpj IS NOT NULL AND (c.telefone IS NOT NULL OR c.email IS NOT NULL)) AS empresa,
            c.logo IS NOT NULL AS logo,
            c.pdv_config ? 'maquininha' OR c.pdv_config ? 'taxas' AS maquininha,
            EXISTS (SELECT 1 FROM venda v WHERE v.casa_id = c.id) AS venda,
            EXISTS (SELECT 1 FROM caixa_sessao s WHERE s.casa_id = c.id) AS caixa,
            EXISTS (SELECT 1 FROM cliente k WHERE k.casa_id = c.id) AS cliente,
            EXISTS (SELECT 1 FROM produto p WHERE p.casa_id = c.id AND p.tipo IS DISTINCT FROM 'servico') AS produto,
            EXISTS (SELECT 1 FROM produto p WHERE p.casa_id = c.id AND p.tipo = 'servico') AS servico,
            EXISTS (SELECT 1 FROM produto p WHERE p.casa_id = c.id AND (p.codigo_barras IS NOT NULL OR p.gtin IS NOT NULL)) AS codigo,
            EXISTS (SELECT 1 FROM orcamento o WHERE o.casa_id = c.id) AS orcamento,
            EXISTS (SELECT 1 FROM fiscal_config f WHERE f.casa_id = c.id AND f.certificado_em IS NOT NULL) AS fiscal
       FROM casa c WHERE c.id = $1`, [casaId, DIAS_DA_LISTA])).rows[0];
  if (!r || r.passos_ocultos_em || r.antiga) return null;
  const l = listaDePassos(r, plano);
  return l.feitos === l.total ? null : l;
}

export async function ocultaPassos(casaId) {
  await consulta('UPDATE casa SET passos_ocultos_em = now() WHERE id = $1 AND passos_ocultos_em IS NULL', [casaId]);
}
