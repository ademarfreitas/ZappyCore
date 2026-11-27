/**
 * Diário de operações — "toda alteração financeira importante é rastreável".
 *
 * Cada lançamento vira uma OPERAÇÃO: de onde veio (texto, áudio, foto, web),
 * a mensagem original (cifrada), como o motor a entendeu (objeto estruturado)
 * e o que ela mudou. Com isso:
 *   · auditar: /historico mostra tudo, na ordem;
 *   · desfazer: apaga o que a operação criou e devolve o que ela alterou;
 *   · corrigir: desfaz e aplica de novo com o dado certo, ligando as duas.
 *
 * Como uma operação sabe o que criou: toda linha criada na transação recebe o
 * `operacao_id` (marcaOperacao). O que ela ALTEROU (um recebimento baixando
 * contas, o saldo informado) não dá para achar depois — vai em `efeitos`,
 * com o valor de antes.
 */
import { randomUUID } from 'node:crypto';
import { consulta, transacao, tabelaSegura } from './banco.js';
import { cifra, decifra } from './cifra.js';
import { estornaDaVenda } from './crm/cashback.js';
import { estornaCredito } from './credito-cliente.js';
import { estornaComissaoDaVenda } from './comissoes.js';
import { guardaNumerosApagados } from './numero-venda.js';
import { desfazNosDepositos } from './deposito.js';
import { desfazBaixasDaOperacao } from './baixas.js';
import { ehMesFechado } from './fechamento.js';

export const novaOperacao = () => randomUUID();

/** Operações que "desfazer" e "corrigir" alcançam pelo WhatsApp. */
export const CORRIGIVEIS = new Set(['venda', 'gasto', 'pagamento', 'recebimento', 'nao_pagou', 'fixa']);
const JANELA_HORAS = 24;

/**
 * Dentro da transação do lançamento: tudo que ela criou passa a apontar para a
 * operação. `now()` no Postgres é o instante de início da transação — as
 * linhas criadas nela têm exatamente esse `criado_em`, e nenhuma outra tem.
 */
export async function marcaOperacao(c, casaId, operacaoId) {
  if (!operacaoId) return;
  for (const tabela of ['movimento', 'venda', 'estoque_movimento']) {
    await c.query(
      `UPDATE ${tabelaSegura(tabela)} SET operacao_id = $2 WHERE casa_id = $1 AND criado_em = now() AND operacao_id IS NULL`,
      [casaId, operacaoId]);
  }
}

// o que não vai para o jsonb em claro: texto livre e campos de controle
const FORA = new Set(['descricao', 'recusa', 'aviso', 'faltando', 'operacaoId', 'confirmado']);
export function interpretacaoLimpa(r) {
  return Object.fromEntries(Object.entries(r ?? {}).filter(([k, v]) => !FORA.has(k) && v !== undefined));
}

/** Grava a linha do diário. Chamada depois do lançamento gravado. */
export async function gravaOperacao({ id, casaId, pessoaId = null, origem = 'texto', acao, interpretacao = {}, mensagem = null, efeitos = {}, corrigeId = null }) {
  const privado = (mensagem || interpretacao?.descricao)
    ? cifra(JSON.stringify({ mensagem: mensagem ?? null, descricao: interpretacao?.descricao ?? null }), 4000)
    : null;
  // o lançamento já está gravado: falha no diário não pode virar "não consegui registrar"
  try {
  await consulta(
    `INSERT INTO operacao (id, casa_id, pessoa_id, origem, acao, interpretacao, privado_cifrado, privado_chave, efeitos, corrige_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [id, casaId, pessoaId, origem, acao, JSON.stringify(interpretacaoLimpa(interpretacao)),
      privado?.dado ?? null, privado?.versao ?? null, JSON.stringify(efeitos), corrigeId]);
  } catch (erro) {
    console.error('diário não gravou:', erro?.code ?? erro?.message);
    return null;
  }
  return id;
}

/** Mensagem original e descrição, decifradas (ou null se a chave não existe mais). */
export function privadoDe(op) {
  if (!op?.privado_cifrado) return { mensagem: null, descricao: null };
  try { return JSON.parse(decifra(op.privado_cifrado, op.privado_chave) ?? 'null') ?? { mensagem: null, descricao: null }; }
  catch { return { mensagem: null, descricao: null }; }
}

/** A última operação aplicada, das últimas 24 horas (as de `acoes`, se dado). */
/** `pessoaId`: só os lançamentos dela — "desfazer" é sempre o MEU último. */
export async function ultimaOperacao(casaId, acoes = null, pessoaId = null) {
  const r = await consulta(
    `SELECT * FROM operacao
      WHERE casa_id = $1 AND situacao = 'aplicada' AND criada_em > now() - make_interval(hours => $2)
        AND ($3::text[] IS NULL OR acao = ANY($3::text[]))
        AND ($4::uuid IS NULL OR pessoa_id = $4::uuid)
      ORDER BY criada_em DESC LIMIT 1`,
    [casaId, JANELA_HORAS, acoes ? [...acoes] : null, pessoaId]);
  return r.rows[0] ?? null;
}

export async function operacao(casaId, id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id ?? ''))) return null;
  return (await consulta('SELECT * FROM operacao WHERE casa_id = $1 AND id = $2', [casaId, id])).rows[0] ?? null;
}

export async function listaOperacoes(casaId, limite = 60) {
  return (await consulta(
    'SELECT * FROM operacao WHERE casa_id = $1 ORDER BY criada_em DESC LIMIT $2', [casaId, limite])).rows;
}

/**
 * Desfaz. Devolve { ok: true, op } ou { ok: false, motivo }:
 *   nao_achei · ja_desfeita · depende (outra operação usou o que esta criou,
 *   ex.: pagamento de uma venda) · contagem (contagem de estoque se corrige
 *   com outra contagem).
 */
export async function desfazOperacao(casaId, id, { doPdv = false } = {}) {
  return transacao(async (c) => {
    const op = (await c.query('SELECT * FROM operacao WHERE casa_id = $1 AND id = $2 FOR UPDATE', [casaId, id])).rows[0];
    if (!op) return { ok: false, motivo: 'nao_achei' };
    if (op.situacao === 'desfeita') return { ok: false, motivo: 'ja_desfeita', op };

    const criados = (await c.query('SELECT id::text FROM movimento WHERE casa_id = $1 AND operacao_id = $2', [casaId, id])).rows.map((x) => x.id);
    if (criados.length) {
      // alguém baixou uma conta que esta operação criou? desfazer apagaria o pagamento junto
      const dep = await c.query(
        `SELECT 1 FROM operacao o, jsonb_array_elements(COALESCE(o.efeitos->'antes', '[]'::jsonb)) a
          WHERE o.casa_id = $1 AND o.situacao = 'aplicada' AND o.id <> $2 AND a->>'id' = ANY($3::text[]) LIMIT 1`,
        [casaId, id, criados]);
      if (dep.rowCount) return { ok: false, motivo: 'depende', op };
    }

    // venda com devolução, nota fiscal válida ou de caixa já fechado não se desfaz pelo Histórico:
    // o estoque voltaria duas vezes, o reembolso sumiria do caixa e a nota ficaria sem venda
    const travas = (await c.query(
      `SELECT v.caixa_sessao_id IS NOT NULL AS pdv,
              EXISTS (SELECT 1 FROM devolucao d WHERE d.venda_id = v.id) AS devolvida,
              EXISTS (SELECT 1 FROM nota_fiscal n WHERE n.venda_id = v.id AND n.status IN ('autorizada', 'processando')) AS nota,
              EXISTS (SELECT 1 FROM caixa_sessao s WHERE s.id = v.caixa_sessao_id AND s.fechado_em IS NOT NULL) AS caixa_fechado
         FROM venda v WHERE v.casa_id = $1 AND v.operacao_id = $2`, [casaId, id])).rows;
    for (const k of ['devolvida', 'nota', 'caixa_fechado']) if (travas.some((x) => x[k])) return { ok: false, motivo: k, op };
    // venda do balcão se cancela no PDV (PIN do gerente, estorno da maquininha, registro no caixa)
    if (!doPdv && travas.some((x) => x.pdv)) return { ok: false, motivo: 'pdv', op };
    // outra operação mexeu DEPOIS nas mesmas contas (ex.: dois recebimentos da mesma conta):
    // voltar o retrato de antes apagaria o pagamento dela junto
    const ids = (op.efeitos?.antes ?? []).map((a) => String(a.id));
    if (ids.length) {
      const depois = await c.query(
        `SELECT 1 FROM operacao o, jsonb_array_elements(COALESCE(o.efeitos->'antes', '[]'::jsonb)) a
          WHERE o.casa_id = $1 AND o.situacao = 'aplicada' AND o.id <> $2 AND o.criada_em > $3 AND a->>'id' = ANY($4::text[]) LIMIT 1`,
        [casaId, id, op.criada_em, ids]);
      if (depois.rowCount) return { ok: false, motivo: 'depende', op };
    }

    // recebimento da caderneta feito no caixa do PDV: sai do caixa junto (senão o
    // esperado da gaveta ficava alto e o fechamento acusava falta). Caixa já
    // fechado não se mexe: o relatório Z está gravado.
    if (op.efeitos?.caixaOperacao) {
      const cx = (await c.query(
        `SELECT s.fechado_em FROM caixa_operacao o JOIN caixa_sessao s ON s.id = o.sessao_id WHERE o.id = $1 AND o.casa_id = $2 FOR UPDATE OF s`,
        [op.efeitos.caixaOperacao, casaId])).rows[0];
      if (cx?.fechado_em) return { ok: false, motivo: 'caixa_fechado', op };
      await c.query('DELETE FROM caixa_operacao WHERE id = $1 AND casa_id = $2', [op.efeitos.caixaOperacao, casaId]);
    }
    // recebimento a mais que virou crédito do cliente: o crédito sai junto — se
    // ele já usou parte numa compra, não dá para desfazer só o recebimento
    if (op.efeitos?.credito && !(await estornaCredito(c, casaId, op.efeitos.credito))) return { ok: false, motivo: 'depende', op };

    const estoque = (await c.query(
      `SELECT id, produto_id, tipo, quantidade, deposito_id, criado_em, custo_anterior::float AS custo_anterior, custo_medio::float AS custo_medio
         FROM estoque_movimento WHERE casa_id = $1 AND operacao_id = $2`, [casaId, id])).rows;
    if (estoque.some((e) => e.tipo === 'contagem')) return { ok: false, motivo: 'contagem', op };
    // Desfazer uma entrada ("chegaram 20") depois de já ter vendido parte dela
    // deixaria o estoque negativo. Confere TODOS antes de mexer em qualquer um.
    for (const e of estoque) {
      const tem = Number((await c.query('SELECT estoque FROM produto WHERE id = $1 AND casa_id = $2 FOR UPDATE', [e.produto_id, casaId])).rows[0]?.estoque ?? 0);
      if (tem - Number(e.quantidade) < -0.0005) return { ok: false, motivo: 'estoque_negativo', op };
    }
    for (const e of estoque) {
      await c.query('UPDATE produto SET estoque = estoque - $3::numeric, atualizado_em = now() WHERE id = $1 AND casa_id = $2',
        [e.produto_id, casaId, e.quantidade]);
      // a entrada desfeita leva junto o custo médio que ela criou: volta o de antes —
      // se nenhuma entrada DEPOIS dela mexeu no custo (aí o custo de hoje já não é o dela)
      if (e.custo_anterior !== null && e.custo_medio !== null && Math.abs(e.custo_medio - e.custo_anterior) > 0.00005) {
        const depois = (await c.query(
          // a data vem do próprio banco (a do JavaScript perde os microssegundos e a linha se acharia "depois" dela mesma)
          `SELECT 1 FROM estoque_movimento WHERE produto_id = $1 AND id <> $2
              AND (criado_em, id) > (SELECT criado_em, id FROM estoque_movimento WHERE id = $2)
              AND custo_medio IS DISTINCT FROM custo_anterior LIMIT 1`,
          [e.produto_id, e.id])).rowCount;
        if (!depois) {
          await c.query('UPDATE produto SET custo = $3 WHERE id = $1 AND casa_id = $2 AND abs(custo - $4) < 0.00005',
            [e.produto_id, casaId, e.custo_anterior, e.custo_medio]);
        }
      }
    }
    // o depósito do caixa e os lotes que a venda consumiu voltam junto (deposito.js, lote.js)
    await desfazNosDepositos(c, casaId, estoque);
    await c.query('DELETE FROM estoque_movimento WHERE casa_id = $1 AND operacao_id = $2', [casaId, id]);

    const vendas = (await c.query('SELECT id FROM venda WHERE casa_id = $1 AND operacao_id = $2', [casaId, id])).rows.map((x) => x.id);
    await c.query('DELETE FROM movimento WHERE casa_id = $1 AND (operacao_id = $2 OR venda_id = ANY($3::uuid[]))', [casaId, id, vendas]);
    if (vendas.length) {
      // venda do PDV paga com vale-troca: o crédito volta para o vale
      await c.query(
        `UPDATE vale v SET saldo = v.saldo + p.valor FROM venda_pagamento p
          WHERE p.vale_id = v.id AND p.forma = 'vale' AND p.casa_id = $1 AND p.venda_id = ANY($2::uuid[])`, [casaId, vendas]);
      // o cashback que a venda deu sai do saldo do cliente (o que ele já usou fica usado)
      for (const vid of vendas) await estornaDaVenda(c, casaId, vid);
      // estorna a comissão lançada se a venda tinha vendedor e a comissão já foi lançada como conta a pagar
      await estornaComissaoDaVenda(c, casaId, vendas);
      // venda que nasceu de orçamento aprovado: o orçamento volta a esperar resposta
      await c.query(
        `UPDATE proposta SET status = 'enviado', venda_id = NULL, respondido_em = NULL, resposta_nome = NULL, resposta_ip = NULL
          WHERE casa_id = $1 AND venda_id = ANY($2::uuid[])`, [casaId, vendas]);
      // a oportunidade ganha com esta venda volta para "orçamento" (o funil não guarda venda que não existe)
      await c.query(
        `UPDATE oportunidade SET etapa = 'orcamento', fechado_em = NULL, venda_id = NULL, etapa_desde = now()
          WHERE casa_id = $1 AND venda_id = ANY($2::uuid[]) AND etapa = 'ganho'`, [casaId, vendas]);
      await c.query('DELETE FROM venda_item WHERE casa_id = $1 AND venda_id = ANY($2::uuid[])', [casaId, vendas]);
      await guardaNumerosApagados(c, casaId, vendas);
      await c.query('DELETE FROM venda WHERE casa_id = $1 AND id = ANY($2::uuid[])', [casaId, vendas]);
    }

    // os pagamentos que ela fez saem do livro (baixas.js); o 1º de dois pagamentos fica
    await desfazBaixasDaOperacao(c, casaId, id);
    // o que a operação alterou volta ao que era (operação de antes do livro: o
    // gatilho da 058 tira do livro o que o valor_baixado perdeu)
    for (const a of op.efeitos?.antes ?? []) {
      await c.query(
        'UPDATE movimento SET valor_baixado = $3, situacao = $4, baixado_em = $5 WHERE id = $1 AND casa_id = $2',
        [a.id, casaId, a.valor_baixado, a.situacao, a.baixado_em]);
    }
    const fixa = op.efeitos?.recorrenteId;
    if (fixa) {
      await c.query("DELETE FROM movimento WHERE casa_id = $1 AND recorrente_id = $2 AND valor_baixado = 0", [casaId, fixa]);
      await c.query('DELETE FROM recorrente WHERE casa_id = $1 AND id = $2', [casaId, fixa]);
    }
    // cliente ou fornecedor que ESTA operação criou e ficou sem nada: sai junto
    // ("vendi 800 pro Teste" + "era pro Pedro" deixava o cliente Teste vazio)
    for (const x of op.efeitos?.novos ?? []) {
      if (x.tabela === 'cliente') {
        await c.query(`DELETE FROM cliente k WHERE k.casa_id = $1 AND k.id = $2
          AND NOT EXISTS (SELECT 1 FROM movimento m WHERE m.cliente_id = k.id)
          AND NOT EXISTS (SELECT 1 FROM venda v WHERE v.cliente_id = k.id)
          AND NOT EXISTS (SELECT 1 FROM recorrente r WHERE r.cliente_id = k.id)`, [casaId, x.id]);
      } else if (x.tabela === 'fornecedor') {
        await c.query(`DELETE FROM fornecedor k WHERE k.casa_id = $1 AND k.id = $2
          AND NOT EXISTS (SELECT 1 FROM movimento m WHERE m.fornecedor_id = k.id)
          AND NOT EXISTS (SELECT 1 FROM produto p WHERE p.fornecedor_id = k.id)
          AND NOT EXISTS (SELECT 1 FROM recorrente r WHERE r.fornecedor_id = k.id)`, [casaId, x.id]);
      }
    }
    const cx = op.efeitos?.caixaAntes;
    if (cx) {
      await c.query('UPDATE casa SET caixa_informado = $2, caixa_informado_em = $3, caixa_ajuste = $4 WHERE id = $1',
        [casaId, cx.informado, cx.em, cx.ajuste]);
    }

    await c.query("UPDATE operacao SET situacao = 'desfeita', desfeita_em = now() WHERE id = $1", [id]);
    return { ok: true, op, apagados: criados.length + vendas.length };
  }).catch((e) => {
    // mês fechado (059): o gatilho recusou e a transação voltou inteira — vira
    // um motivo como os outros, e todo canal mostra a mesma frase
    if (ehMesFechado(e)) return { ok: false, motivo: 'mes_fechado' };
    throw e;
  });
}

/** O saldo informado antes de uma mudança — para o desfazer do "meu caixa tem X". */
export async function caixaAntes(casaId) {
  const r = (await consulta(
    'SELECT caixa_informado AS informado, caixa_informado_em AS em, caixa_ajuste AS ajuste FROM casa WHERE id = $1', [casaId])).rows[0];
  return r ?? null;
}

// ------------------------------------------------------------ texto

const dinheiro = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Uma linha que diz o que a operação foi: "venda de R$ 500,00 para João". */
export function resumoDaOperacao(op) {
  const i = op?.interpretacao ?? {};
  const v = i.valor != null ? dinheiro(i.valor) : '';
  switch (op?.acao) {
    case 'venda': if (i.aReceber) return `conta a receber de ${v}${i.cliente ? ` de ${i.cliente}` : ''}`;
      return `venda de ${v}${i.cliente ? ` para ${i.cliente}` : ''}${i.itens?.length > 1 ? ` (${i.itens.map((x) => `${x.quantidade} ${x.produto}`).join(', ')})` : i.quantidade && i.produto ? ` (${i.quantidade} ${i.produto})` : ''}`;
    case 'gasto': return `${i.aPagar || i.diaVencimento || i.vencimentoEm || i.parcelas ? 'conta a pagar' : 'gasto'} de ${v}${i.fornecedor ? ` com ${i.fornecedor}` : ''}`;
    case 'pagamento': return `pagamento de ${v}${i.fornecedor ? ` para ${i.fornecedor}` : i.descricao ? ` (${i.descricao})` : ''}`;
    case 'recebimento': return `recebimento de ${v}${i.cliente ? ` de ${i.cliente}` : ''}`;
    case 'nao_pagou': return `conta em atraso de ${v}${i.cliente ? ` de ${i.cliente}` : ''}`;
    case 'caixa': return `saldo do caixa informado: ${v}`;
    case 'fixa': return `conta fixa de ${v} todo dia ${i.dia}${i.fornecedor ? ` com ${i.fornecedor}` : ''}`;
    case 'entrada_estoque': return `entrada de ${i.quantidade} ${i.produto ?? ''} no estoque`.trim();
    case 'contagem': return `contagem de estoque: ${i.quantidade} ${i.produto ?? ''}`.trim();
    case 'leitura': return `documento lido (${i.natureza ?? 'foto'})${i.total != null ? `: ${dinheiro(i.total)}` : ''}`;
    default: return op?.acao ?? 'operação';
  }
}

export const MOTIVO_NAO_DESFEZ = {
  nao_achei: 'Não achei esse lançamento.',
  ja_desfeita: 'Esse lançamento já tinha sido desfeito.',
  depende: 'Esse lançamento já tem pagamento registrado em cima dele. Desfaça o pagamento primeiro.',
  contagem: 'Contagem de estoque não se desfaz — mande a contagem certa: _contei 12 camisetas_.',
  estoque_negativo: 'Não dá para desfazer essa entrada: parte da mercadoria já foi vendida, e o estoque ficaria negativo. Se a quantidade estava errada, mande a contagem certa: _contei 12 camisetas_.',
  devolvida: 'Essa venda já teve devolução. Para desfazer o resto, faça a devolução dos itens que faltam.',
  nota: 'Essa venda tem nota fiscal. Cancele a nota primeiro (Notas Fiscais) e depois desfaça a venda.',
  caixa_fechado: 'O caixa dessa venda já foi fechado. Para desfazer, use a devolução no PDV.',
  pdv: 'Venda do balcão se cancela no PDV, em "Vendas do caixa" (ou pela devolução, se o caixa já fechou).',
  mes_fechado: 'Esse lançamento mexe num mês que já foi fechado. Para desfazer, o dono reabre o mês em Contador e impostos.',
};

// ------------------------------------------------------------ confirmação

/** A partir daqui, qualquer lançamento pede confirmação (configurável). */
const CONFIRMAR_ACIMA = Number(process.env.CONFIRMAR_ACIMA ?? 20000);

/**
 * Pura: o valor foge do padrão? "5000" onde a pessoa costuma lançar 300 é o
 * zero a mais digitado ou falado. Precisa de 5 lançamentos parecidos para ter
 * padrão; valor abaixo de R$ 1.000 nunca incomoda.
 */
export function foraDoPadrao(valor, historico, acima = CONFIRMAR_ACIMA) {
  if (valor >= acima) return `É um valor alto (acima de ${dinheiro(acima)}).`;
  if (valor < 1000 || historico.length < 5) return null;
  const ord = [...historico].sort((a, b) => a - b);
  const mediana = ord[Math.floor(ord.length / 2)];
  if (valor >= 10 * mediana) return `É mais de 10 vezes o que você costuma lançar (em geral, ${dinheiro(mediana)}).`;
  return null;
}

/**
 * O "habitual" é por LANÇAMENTO (o que a pessoa disse), não por linha do
 * banco: uma venda em 12x virava doze "lançamentos" de R$ 58 e derrubava a
 * mediana — daí tudo acima de R$ 1.000 pedia confirmação sem motivo.
 */
export async function precisaConfirmar(casaId, r) {
  const acoes = r.intencao === 'gasto' ? ['gasto', 'pagamento'] : ['venda', 'recebimento', 'nao_pagou'];
  const h = (await consulta(
    `SELECT (interpretacao->>'valor')::numeric AS valor FROM operacao
      WHERE casa_id = $1 AND acao = ANY($2::text[]) AND situacao = 'aplicada'
        AND interpretacao ? 'valor' AND (interpretacao->>'valor') ~ '^[0-9.]+$'
      ORDER BY criada_em DESC LIMIT 30`, [casaId, acoes])).rows.map((x) => Number(x.valor)).filter((v) => v > 0);
  return foraDoPadrao(r.valor, h);
}
