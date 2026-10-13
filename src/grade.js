/**
 * Grade de produto (tamanho e cor): um MODELO ("Camiseta Básica") com os
 * eixos (Tamanho: P, M, G · Cor: Preta, Branca) vira uma variação por
 * combinação. Cada variação é um produto como outro qualquer — o próprio
 * estoque, código de barras, preço — então o PDV, a venda pelo WhatsApp, a
 * nota fiscal, o estoque mínimo e os relatórios funcionam sem mudar nada. A
 * grade junta tudo: a matriz de estoque (tamanho × cor), a entrada de
 * mercadoria de uma vez, o preço de todas, e o que mais vende.
 */
import { consulta, transacao } from './banco.js';
import { chaveDoProduto, exibicao } from './estoque.js';
import { geraCodigosInternos } from './pdv/etiquetas.js';
import { aplicaEntradaDeCusto, custoDoMovimento, custo4 } from './custo.js';

const cent = (v) => Math.round((Number(v) || 0) * 100) / 100;
const num = (v) => { const s = String(v ?? '').trim(); if (!s) return null; const n = Number(s.replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
export const MAX_COMBINACOES = 200;

/** "P, M, G" ou "P/M/G" → ['P', 'M', 'G'] (sem repetir, na ordem digitada). Pura. */
export function valoresDoEixo(texto) {
  const vistos = new Set();
  return String(texto ?? '').split(/[,;/\n]+/).map((x) => x.trim().replace(/\s+/g, ' ').slice(0, 20)).filter((x) => {
    const k = x.toLowerCase();
    if (!x || vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
}

/** O formulário (puro). Devolve { ok, dados } ou { erros }. */
export function validaGrade(f) {
  const erros = {};
  const nome = exibicao(String(f.nome ?? '').trim()).slice(0, 80);
  if (!nome) erros.nome = 'Dê o nome do modelo (ex.: Camiseta Básica).';
  const eixos = [];
  for (const [k, padrao] of [['eixo1', 'Tamanho'], ['eixo2', 'Cor']]) {
    const valores = valoresDoEixo(f[`${k}_valores`]);
    if (!valores.length) continue;
    eixos.push({ nome: String(f[`${k}_nome`] ?? '').trim().slice(0, 20) || padrao, valores });
  }
  if (!eixos.length) erros.eixo1_valores = 'Digite os tamanhos (ou as cores), separados por vírgula.';
  if (eixos.length === 2 && eixos[0].nome.toLowerCase() === eixos[1].nome.toLowerCase()) erros.eixo2_nome = 'Os dois eixos têm o mesmo nome.';
  const total = eixos.reduce((p, e) => p * e.valores.length, eixos.length ? 1 : 0);
  if (total > MAX_COMBINACOES) erros.eixo1_valores = `Isso dá ${total} combinações; o máximo é ${MAX_COMBINACOES}.`;
  const preco = num(f.preco), custo = num(f.custo) ?? 0, minimo = num(f.minimo);
  if (preco === null || !(preco >= 0)) erros.preco = 'Digite o preço de venda.';
  if (!(custo >= 0)) erros.custo = 'Custo inválido.';
  if (minimo !== null && !(minimo >= 0)) erros.minimo = 'Estoque mínimo inválido.';
  if (Object.keys(erros).length) return { erros };
  return { ok: true, dados: { nome, categoria: String(f.categoria ?? '').trim().slice(0, 60) || null, eixos, preco, custo, minimo, codigos: f.codigos === '1' || f.codigos === 'on' } };
}

/** As combinações dos eixos, na ordem (o primeiro eixo por fora). Pura. */
export function combinacoes(eixos) {
  let out = [{}];
  for (const e of eixos) out = out.flatMap((a) => e.valores.map((v) => ({ ...a, [e.nome]: v })));
  return eixos.length ? out : [];
}
/** O nome da variação: "Camiseta Básica M Preta". Pura. */
export const nomeDaVariacao = (nome, eixos, atributos) => [nome, ...eixos.map((e) => atributos[e.nome]).filter(Boolean)].join(' ');

const soLetras = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
/**
 * O SKU da variação, legível no balcão e na etiqueta: as 3 primeiras letras
 * das duas primeiras palavras do modelo + cada valor ("Camiseta Básica" M
 * Preta → CAMBAS-M-PRETA). Pura; quem grava garante que não repete.
 */
export function skuDaVariacao(nome, eixos, atributos) {
  const base = String(nome ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => soLetras(w).slice(0, 3)).join('') || 'GRD';
  return [base, ...eixos.map((e) => soLetras(atributos?.[e.nome]).slice(0, 6)).filter(Boolean)].join('-').slice(0, 40);
}

/** Um SKU livre na empresa: o sugerido, ou com -2, -3… Dentro de uma transação. */
async function skuLivre(c, casaId, sku, menosId = null) {
  for (let n = 1; n < 50; n++) {
    const tenta = n === 1 ? sku : `${sku}-${n}`;
    const usado = (await c.query('SELECT 1 FROM produto WHERE casa_id = $1 AND sku = $2 AND id IS DISTINCT FROM $3', [casaId, tenta, menosId])).rowCount;
    if (!usado) return tenta;
  }
  return null;
}

/** Cria as variações que faltam (a grade nova, ou um tamanho/cor novo). Dentro de uma transação. */
async function criaVariacoes(c, casaId, grade, { preco, custo, minimo }) {
  const criados = [];
  for (const atributos of combinacoes(grade.eixos)) {
    const nome = nomeDaVariacao(grade.nome, grade.eixos, atributos);
    const chave = chaveDoProduto(nome);
    const ja = (await c.query('SELECT id, grade_id, sku FROM produto WHERE casa_id = $1 AND chave = $2 AND ativo LIMIT 1', [casaId, chave])).rows[0];
    if (ja?.grade_id === grade.id) continue;
    // cada variação com o próprio SKU (o que o produto já tinha fica)
    const sku = ja?.sku ?? await skuLivre(c, casaId, skuDaVariacao(grade.nome, grade.eixos, atributos), ja?.id ?? null);
    if (ja) {
      // um produto solto com o mesmo nome entra na grade (com o estoque que já tem)
      await c.query('UPDATE produto SET grade_id = $2, atributos = $3, categoria = COALESCE(categoria, $4), sku = $5, atualizado_em = now() WHERE id = $1', [ja.id, grade.id, JSON.stringify(atributos), grade.categoria, sku]);
      criados.push(ja.id);
      continue;
    }
    const r = await c.query(
      `INSERT INTO produto (casa_id, nome, chave, tipo, preco, custo, estoque_minimo, categoria, grade_id, atributos, sku)
       VALUES ($1, $2, $3, 'produto', $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
      [casaId, nome, chave, cent(preco), cent(custo), minimo, grade.categoria, grade.id, JSON.stringify(atributos), sku]);
    criados.push(r.rows[0].id);
  }
  return criados;
}

export async function criaGrade(casaId, d) {
  const r = await transacao(async (c) => {
    if ((await c.query('SELECT 1 FROM produto_grade WHERE casa_id = $1 AND lower(nome) = lower($2)', [casaId, d.nome])).rowCount) return { erro: `Já existe a grade "${d.nome}".` };
    const g = (await c.query(`INSERT INTO produto_grade (casa_id, nome, categoria, eixos) VALUES ($1, $2, $3, $4) RETURNING id`,
      [casaId, d.nome, d.categoria, JSON.stringify(d.eixos)])).rows[0];
    const ids = await criaVariacoes(c, casaId, { id: g.id, nome: d.nome, categoria: d.categoria, eixos: d.eixos }, d);
    return { ok: true, id: g.id, ids };
  });
  if (r.ok && d.codigos) await geraCodigosInternos(casaId, r.ids);
  return r;
}

/** Um tamanho ou cor novo num eixo: cria as variações que faltam. */
export async function adicionaValor(casaId, gradeId, eixoNome, texto) {
  const novos = valoresDoEixo(texto);
  if (!novos.length) return { erro: 'Digite o tamanho ou a cor nova.' };
  const r = await transacao(async (c) => {
    const g = (await c.query('SELECT id, nome, categoria, eixos FROM produto_grade WHERE id = $1 AND casa_id = $2 FOR UPDATE', [gradeId, casaId])).rows[0];
    if (!g) return { erro: 'Grade não encontrada.' };
    const eixo = g.eixos.find((e) => e.nome === eixoNome);
    if (!eixo) return { erro: 'Eixo não encontrado.' };
    const somar = novos.filter((v) => !eixo.valores.some((x) => x.toLowerCase() === v.toLowerCase()));
    if (!somar.length) return { erro: 'Esse valor já está na grade.' };
    eixo.valores.push(...somar);
    if (combinacoes(g.eixos).length > MAX_COMBINACOES) return { erro: `A grade passaria de ${MAX_COMBINACOES} combinações.` };
    await c.query('UPDATE produto_grade SET eixos = $2 WHERE id = $1', [gradeId, JSON.stringify(g.eixos)]);
    // a variação nova nasce com o preço e o custo das outras
    const base = (await c.query(`SELECT preco::float AS preco, custo::float AS custo, estoque_minimo::float AS minimo FROM produto WHERE grade_id = $1 AND ativo ORDER BY criado_em LIMIT 1`, [gradeId])).rows[0] ?? { preco: 0, custo: 0, minimo: null };
    const ids = await criaVariacoes(c, casaId, g, base);
    return { ok: true, criadas: ids.length, ids, codigos: (await c.query(`SELECT count(*)::int n FROM produto WHERE grade_id = $1 AND codigo_barras IS NOT NULL`, [gradeId])).rows[0].n > 0 };
  });
  if (r.ok && r.codigos) await geraCodigosInternos(casaId, r.ids);
  return r;
}

/** As grades da empresa, com o estoque e o que vendeu (90 dias). */
export async function gradesDaCasa(casaId) {
  return (await consulta(
    `SELECT g.id, g.nome, g.categoria, g.eixos, count(p.id)::int AS variacoes,
            COALESCE(sum(p.estoque), 0)::float AS estoque, COALESCE(sum(p.estoque * p.custo), 0)::float AS valor,
            count(p.id) FILTER (WHERE p.estoque <= 0)::int AS zeradas,
            COALESCE((SELECT sum(i.quantidade) FROM venda_item i JOIN venda v ON v.id = i.venda_id AND v.status = 'confirmada' AND v.data >= current_date - 90
                       JOIN produto x ON x.id = i.produto_id WHERE x.grade_id = g.id), 0)::float AS vendidos
       FROM produto_grade g LEFT JOIN produto p ON p.grade_id = g.id AND p.ativo
      WHERE g.casa_id = $1 GROUP BY g.id ORDER BY g.nome`, [casaId])).rows;
}

/**
 * A grade com a matriz: linhas = valores do 1º eixo, colunas = do 2º (ou uma
 * coluna só). Cada célula: a variação com estoque, preço, código e vendidos.
 */
export async function gradeComMatriz(casaId, gradeId) {
  const g = (await consulta('SELECT id, nome, categoria, eixos FROM produto_grade WHERE id = $1 AND casa_id = $2', [gradeId, casaId])).rows[0];
  if (!g) return null;
  const vs = (await consulta(
    `SELECT p.id, p.nome, p.atributos, p.estoque::float AS estoque, p.estoque_minimo::float AS minimo, p.preco::float AS preco, p.custo::float AS custo,
            p.codigo_barras AS codigo, p.sku, COALESCE(s.q, 0)::float AS vendidos
       FROM produto p LEFT JOIN LATERAL (SELECT sum(i.quantidade) AS q FROM venda_item i JOIN venda v ON v.id = i.venda_id
                                          WHERE i.produto_id = p.id AND v.status = 'confirmada' AND v.data >= current_date - 90) s ON true
      WHERE p.grade_id = $1 AND p.casa_id = $2 AND p.ativo`, [gradeId, casaId])).rows;
  const [e1, e2] = g.eixos;
  const acha = (a, b) => vs.find((v) => v.atributos?.[e1.nome] === a && (!e2 || v.atributos?.[e2.nome] === b)) ?? null;
  const linhas = e1.valores.map((a) => ({ valor: a, celulas: (e2 ? e2.valores : [null]).map((b) => acha(a, b)) }));
  const somaLinha = (l) => l.celulas.reduce((s, x) => s + (x?.estoque ?? 0), 0);
  const total = vs.reduce((s, v) => s + v.estoque, 0), vendidos = vs.reduce((s, v) => s + v.vendidos, 0);
  // o que mais vende de cada eixo (para repor certo)
  const porValor = (eixo) => eixo.valores.map((x) => ({ valor: x, vendidos: vs.filter((v) => v.atributos?.[eixo.nome] === x).reduce((s, v) => s + v.vendidos, 0) }))
    .sort((a, b) => b.vendidos - a.vendidos);
  const precos = [...new Set(vs.map((v) => v.preco))];
  return { ...g, variacoes: vs, linhas, colunas: e2 ? e2.valores : null, totais: linhas.map(somaLinha), total, vendidos,
    maisVendidos: g.eixos.map((e) => ({ eixo: e.nome, ranking: porValor(e) })), precoUnico: precos.length === 1 ? precos[0] : null,
    custoUnico: [...new Set(vs.map((v) => v.custo))].length === 1 ? vs[0]?.custo ?? 0 : null };
}

/** Entrada de mercadoria na grade de uma vez: { produtoId: quantidade }. */
export async function entradaNaGrade(casaId, gradeId, quantidades, { custo = null, pessoaId = null } = {}) {
  const itens = Object.entries(quantidades ?? {}).map(([id, q]) => [id, num(q)]).filter(([id, q]) => /^[0-9a-f-]{36}$/i.test(id) && q > 0);
  if (!itens.length) return { erro: 'Digite a quantidade que chegou em pelo menos uma variação.' };
  if (itens.some(([, q]) => q > 1e6)) return { erro: 'Quantidade grande demais.' };
  const c2 = num(custo);
  if (c2 !== null && !(c2 >= 0)) return { erro: 'Custo inválido.' };
  return transacao(async (c) => {
    const daGrade = (await c.query('SELECT id FROM produto WHERE casa_id = $1 AND grade_id = $2 AND id = ANY($3::uuid[]) FOR UPDATE', [casaId, gradeId, itens.map(([id]) => id)])).rowCount;
    if (daGrade !== itens.length) return { erro: 'Variação não encontrada nesta grade.' };
    let pecas = 0;
    for (const [id, q] of itens) {
      // o custo da entrada passa por um lugar só (custo.js); a variação já foi conferida acima
      const r = await aplicaEntradaDeCusto(c, { casaId, produtoId: id, quantidade: q, custoUnitario: c2 });
      if (!r) return { erro: 'Variação não encontrada nesta grade.' };
      await c.query(`INSERT INTO estoque_movimento (casa_id, produto_id, tipo, quantidade, saldo_depois, motivo, custo_unitario, custo_anterior, custo_medio)
        VALUES ($1, $2, 'entrada', $3, $4, 'entrada na grade', $5, $6, $7)`,
        [casaId, id, q, r.estoque, ...custoDoMovimento(r)]);
      pecas += q;
    }
    return { ok: true, pecas, variacoes: itens.length };
  });
}

/** Preço (e custo) de todas as variações. */
export async function precoDaGrade(casaId, gradeId, { preco, custo }) {
  const p = num(preco), c2 = num(custo);
  if (p === null || !(p >= 0)) return { erro: 'Digite o preço.' };
  if (c2 !== null && !(c2 >= 0)) return { erro: 'Custo inválido.' };
  const r = await consulta(`UPDATE produto SET preco = $3, custo = COALESCE($4, custo), atualizado_em = now() WHERE grade_id = $1 AND casa_id = $2 AND ativo`, [gradeId, casaId, cent(p), c2 === null ? null : custo4(c2)]);
  return r.rowCount ? { ok: true, variacoes: r.rowCount } : { erro: 'Grade não encontrada.' };
}

/** Códigos de barras internos (e SKU) para as variações que ainda não têm. */
export async function codigosDaGrade(casaId, gradeId) {
  // grade criada antes do SKU automático: as variações ganham o SKU agora
  await transacao(async (c) => {
    const g = (await c.query('SELECT nome, eixos FROM produto_grade WHERE id = $1 AND casa_id = $2', [gradeId, casaId])).rows[0];
    if (!g) return;
    for (const v of (await c.query('SELECT id, atributos FROM produto WHERE grade_id = $1 AND casa_id = $2 AND ativo AND sku IS NULL FOR UPDATE', [gradeId, casaId])).rows) {
      await c.query('UPDATE produto SET sku = $2 WHERE id = $1', [v.id, await skuLivre(c, casaId, skuDaVariacao(g.nome, g.eixos, v.atributos ?? {}), v.id)]);
    }
  });
  const ids = (await consulta('SELECT id FROM produto WHERE grade_id = $1 AND casa_id = $2 AND ativo AND codigo_barras IS NULL', [gradeId, casaId])).rows.map((x) => x.id);
  return geraCodigosInternos(casaId, ids);
}

/**
 * Uma variação com o que é só dela: SKU, código de barras e preço próprio
 * (a GG mais cara, por exemplo). Campo vazio = fica como está.
 */
export async function editaVariacao(casaId, gradeId, produtoId, { sku = null, codigo = null, preco = null }) {
  const s = String(sku ?? '').trim().toUpperCase().replace(/\s+/g, '-').slice(0, 40);
  const cb = String(codigo ?? '').replace(/\D/g, '');
  const p = String(preco ?? '').trim() ? num(preco) : null;
  if (s && !/^[A-Z0-9][A-Z0-9._/-]*$/.test(s)) return { erro: 'SKU: use letras, números e hífen.' };
  if (String(codigo ?? '').trim() && !/^[0-9]{8,14}$/.test(cb)) return { erro: 'Código de barras: de 8 a 14 números.' };
  if (p !== null && !(p >= 0)) return { erro: 'Preço inválido.' };
  return transacao(async (c) => {
    const v = (await c.query('SELECT id, nome FROM produto WHERE id = $1 AND casa_id = $2 AND grade_id = $3 FOR UPDATE', [produtoId, casaId, gradeId])).rows[0];
    if (!v) return { erro: 'Variação não encontrada nesta grade.' };
    if (s && (await c.query('SELECT 1 FROM produto WHERE casa_id = $1 AND sku = $2 AND id <> $3', [casaId, s, v.id])).rowCount) return { erro: `O SKU ${s} já é de outro produto.` };
    if (cb && (await c.query('SELECT 1 FROM produto WHERE casa_id = $1 AND codigo_barras = $2 AND id <> $3', [casaId, cb, v.id])).rowCount) return { erro: `O código ${cb} já é de outro produto.` };
    await c.query(`UPDATE produto SET sku = COALESCE($2, sku), codigo_barras = COALESCE($3, codigo_barras), preco = COALESCE($4, preco), atualizado_em = now() WHERE id = $1`,
      [v.id, s || null, cb || null, p === null ? null : cent(p)]);
    return { ok: true, nome: v.nome };
  });
}
