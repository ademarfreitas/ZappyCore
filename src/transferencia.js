/**
 * Estoque por loja e transferência entre filiais. Cada loja é uma empresa do
 * grupo (empresas.js: a matriz e as filiais), com o próprio estoque. Aqui:
 *
 *   · o estoque de cada produto em cada loja, lado a lado (o produto é o
 *     mesmo quando tem o mesmo código de barras ou o mesmo nome);
 *   · o que mandar de uma loja para outra: onde falta (abaixo do mínimo, ou
 *     zerado e vendendo) e onde sobra;
 *   · a transferência: sai da origem na hora ("em trânsito") e entra no
 *     destino quando a loja confirma que recebeu; cancelar devolve à origem.
 *     O destino ganha uma tarefa "Receber transferência".
 *
 * Entre CNPJs diferentes a remessa pede nota fiscal de transferência (CFOP
 * 5.152/6.152): o Zappy registra o estoque; a nota sai no módulo fiscal ou
 * com o contador.
 */
import { consulta, transacao } from './banco.js';
import { chaveDoProduto } from './estoque.js';
import { abreTarefa, conclui } from './tarefas.js';
import { aplicaEntradaDeCusto, custoDoMovimento, custo4 } from './custo.js';
import { saldoNoDeposito } from './deposito.js';
import { consomeLotes, entraNoLote } from './lote.js';

const cent = (v) => Math.round((Number(v) || 0) * 100) / 100;
const q3 = (v) => Math.round((Number(v) || 0) * 1000) / 1000;

/** As lojas do grupo desta empresa (a matriz primeiro). */
export async function lojasDoGrupo(casaId) {
  const r = (await consulta('SELECT id, matriz_id FROM casa WHERE id = $1', [casaId])).rows[0];
  if (!r) return [];
  const raiz = r.matriz_id ?? r.id;
  return (await consulta(
    `SELECT id, COALESCE(negocio_nome, nome) AS nome, matriz_id IS NULL AS principal FROM casa
      WHERE id = $1 OR matriz_id = $1 ORDER BY (matriz_id IS NULL) DESC, criada_em`, [raiz])).rows;
}

/** A chave que diz que é o mesmo produto em lojas diferentes. Pura. */
export const chaveEntreLojas = (p) => (p.codigo_barras ? `cb:${p.codigo_barras}` : `nm:${p.chave ?? chaveDoProduto(p.nome)}`);

/**
 * Pura. Junta o estoque das lojas por produto e sugere transferências: a loja
 * que está abaixo do mínimo (ou zerada e vendeu nos últimos 30 dias) recebe
 * de quem tem acima do próprio mínimo — sem deixar a doadora abaixo dele.
 * `linhas`: [{ loja, id, nome, chave, codigo_barras, estoque, minimo, vendeu30 }].
 */
export function estoqueEntreLojas(linhas, lojas, transito = []) {
  const porChave = new Map();
  for (const l of linhas) {
    const k = chaveEntreLojas(l);
    const p = porChave.get(k) ?? { chave: k, nome: l.nome, codigo: l.codigo_barras ?? null, lojas: {}, transito: 0 };
    p.lojas[l.loja] = { id: l.id, estoque: q3(l.estoque), minimo: l.minimo === null || l.minimo === undefined ? null : q3(l.minimo), vendeu30: q3(l.vendeu30 ?? 0), chegando: 0 };
    porChave.set(k, p);
  }
  // o que está na estrada (enviado e ainda não recebido) é do grupo: conta no total,
  // e aparece como "chegando" na loja de destino. `transito`: [{ nome, chave, codigo_barras, para, quantidade }]
  for (const t of transito) {
    const k = chaveEntreLojas(t);
    const p = porChave.get(k) ?? porChave.set(k, { chave: k, nome: t.nome, codigo: t.codigo_barras ?? null, lojas: {}, transito: 0 }).get(k);
    p.transito = q3(p.transito + Number(t.quantidade));
    if (p.lojas[t.para]) p.lojas[t.para].chegando = q3(p.lojas[t.para].chegando + Number(t.quantidade));
  }
  const produtos = [...porChave.values()].map((p) => ({ ...p, total: q3(Object.values(p.lojas).reduce((s, x) => s + x.estoque, 0) + p.transito) }));
  const sugestoes = [];
  for (const p of produtos) {
    const precisa = lojas.map((lj) => {
      const x = p.lojas[lj.id];
      if (!x) return null;
      const alvo = x.minimo !== null ? x.minimo : (x.vendeu30 > 0 ? Math.ceil(x.vendeu30 / 2) : 0);
      // o que já está a caminho desta loja não se manda de novo
      const vai = x.estoque + (x.chegando ?? 0);
      return vai < alvo ? { loja: lj.id, falta: q3(alvo - vai) } : null;
    }).filter(Boolean);
    // a sobra de cada loja, gasta uma vez só entre as que precisam
    const sobras = new Map(lojas.filter((lj) => p.lojas[lj.id]).map((lj) => {
      const x = p.lojas[lj.id]; const fica = x.minimo !== null ? x.minimo : Math.ceil(x.vendeu30 / 2);
      return [lj.id, { loja: lj.id, sobra: q3(x.estoque - fica), produtoId: x.id }];
    }));
    for (const n of precisa) {
      const doadoras = [...sobras.values()].filter((d) => d.loja !== n.loja && d.sobra >= 1).sort((a, b) => b.sobra - a.sobra);
      let falta = n.falta;
      for (const d of doadoras) {
        if (falta <= 0) break;
        const qtd = Math.floor(Math.min(falta, d.sobra));
        if (qtd < 1) continue;
        sugestoes.push({ produto: p.nome, produtoId: d.produtoId, de: d.loja, para: n.loja, quantidade: qtd });
        d.sobra -= qtd; falta -= qtd;
      }
    }
  }
  return { produtos: produtos.sort((a, b) => a.nome.localeCompare(b.nome)), sugestoes };
}

/** O estoque das lojas do grupo, com as sugestões. */
export async function estoqueDasLojas(casaId) {
  const lojas = await lojasDoGrupo(casaId);
  if (lojas.length < 2) return { lojas, produtos: [], sugestoes: [] };
  const linhas = (await consulta(
    `SELECT p.casa_id AS loja, p.id, p.nome, p.chave, p.codigo_barras, p.estoque::float AS estoque, p.estoque_minimo::float AS minimo,
            COALESCE((SELECT sum(i.quantidade) FROM venda_item i JOIN venda v ON v.id = i.venda_id
                       WHERE i.produto_id = p.id AND v.status = 'confirmada' AND v.data >= current_date - 30), 0)::float AS vendeu30
       FROM produto p WHERE p.casa_id = ANY($1::uuid[]) AND p.ativo AND p.tipo = 'produto'
      ORDER BY p.nome LIMIT 5000`, [lojas.map((l) => l.id)])).rows;
  return { lojas, ...estoqueEntreLojas(linhas, lojas, await emTransitoNoGrupo(lojas.map((l) => l.id))) };
}

/** Os itens das transferências enviadas e ainda não recebidas entre estas lojas. */
export async function emTransitoNoGrupo(lojaIds) {
  return (await consulta(
    `SELECT i.nome, i.codigo_barras, t.destino_id AS para, t.origem_id AS de, i.quantidade::float AS quantidade, (i.quantidade * i.custo)::float AS valor
       FROM estoque_transferencia_item i JOIN estoque_transferencia t ON t.id = i.transferencia_id
      WHERE t.situacao = 'enviada' AND t.origem_id = ANY($1::uuid[])`, [lojaIds])).rows
    .map((x) => ({ ...x, chave: chaveDoProduto(x.nome) }));
}

/** O formulário (puro): itens [{ produtoId, quantidade }] com quantidade positiva. */
export function validaTransferencia(f, lojas, origemId) {
  const destino = lojas.find((l) => l.id === f.destino && l.id !== origemId);
  if (!destino) return { erro: 'Escolha a loja que vai receber.' };
  const ids = [].concat(f.produto ?? []), qs = [].concat(f.quantidade ?? []);
  const somados = new Map();
  ids.forEach((id, k) => {
    const q = Number(String(qs[k] ?? '').replace(',', '.'));
    if (/^[0-9a-f-]{36}$/i.test(id ?? '') && q > 0) somados.set(id, q3((somados.get(id) ?? 0) + q));
  });
  if (!somados.size) return { erro: 'Escolha os produtos e as quantidades.' };
  return { ok: true, destino, itens: [...somados].map(([produtoId, quantidade]) => ({ produtoId, quantidade })), observacao: String(f.observacao ?? '').trim().slice(0, 300) || null };
}

/** Envia: tira do estoque da origem (em trânsito) e avisa o destino. */
export async function enviaTransferencia(origemId, { destino, itens, observacao }, { pessoaId = null } = {}) {
  const r = await transacao(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 55))', [origemId]);
    // confere tudo antes de gravar qualquer coisa (o erro devolvido não desfaz o que já foi gravado)
    const produtos = [];
    for (const it of itens) {
      const p = (await c.query(`SELECT id, nome, codigo_barras, estoque::float AS estoque, custo::float AS custo, tipo, controla_lote FROM produto WHERE id = $1 AND casa_id = $2 AND ativo FOR UPDATE`, [it.produtoId, origemId])).rows[0];
      if (!p || p.tipo !== 'produto') return { erro: 'Produto não encontrado nesta loja.' };
      // a remessa sai do depósito principal da loja (com depósitos extras, o saldo dele)
      const tem = await saldoNoDeposito(c, origemId, p.id, null, p.estoque);
      if (tem + 0.0005 < it.quantidade) return { erro: `${p.nome}: tem ${String(tem).replace('.', ',')} aqui, a transferência pede ${String(it.quantidade).replace('.', ',')}.` };
      produtos.push(p);
    }
    const numero = (await c.query('SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM estoque_transferencia WHERE origem_id = $1', [origemId])).rows[0].n;
    const t = (await c.query(`INSERT INTO estoque_transferencia (numero, origem_id, destino_id, observacao, enviada_por) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [numero, origemId, destino.id, observacao, pessoaId])).rows[0];
    let pecas = 0;
    for (const [k, it] of itens.entries()) {
      const p = produtos[k];
      const saldo = (await c.query('UPDATE produto SET estoque = estoque - $2, atualizado_em = now() WHERE id = $1 RETURNING estoque', [p.id, it.quantidade])).rows[0].estoque;
      const mov = (await c.query(`INSERT INTO estoque_movimento (casa_id, produto_id, tipo, quantidade, saldo_depois, motivo) VALUES ($1, $2, 'saida', $3, $4, $5) RETURNING id`,
        [origemId, p.id, -it.quantidade, saldo, `transferência nº ${numero} para ${destino.nome}`.slice(0, 80)])).rows[0];
      // o lote vai junto (sai o que vence primeiro) e entra lá com a mesma validade
      const lotes = p.controla_lote ? (await consomeLotes(c, { casaId: origemId, produtoId: p.id, quantidade: it.quantidade, movimentoId: mov.id })).usados : null;
      await c.query(`INSERT INTO estoque_transferencia_item (transferencia_id, produto_id, nome, codigo_barras, quantidade, custo, lotes) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        // sai pelo custo médio da origem (4 casas), e é com ele que entra no custo médio do destino
        [t.id, p.id, p.nome, p.codigo_barras, it.quantidade, custo4(p.custo), lotes?.length ? JSON.stringify(lotes) : null]);
      pecas = q3(pecas + it.quantidade);
    }
    return { ok: true, id: t.id, numero, pecas };
  });
  if (r.ok) {
    const origem = (await consulta('SELECT COALESCE(negocio_nome, nome) AS n FROM casa WHERE id = $1', [origemId])).rows[0]?.n ?? 'outra loja';
    await abreTarefa(destino.id, { titulo: `Receber transferência nº ${r.numero} de ${origem} (${String(r.pecas).replace('.', ',')} peças)`,
      detalhe: 'Confira a mercadoria e confirme o recebimento: o estoque desta loja só sobe depois disso.', link: '/estoque/lojas', origem: 'transferencia', chave: `transf:${r.id}`, nivel: 'azul' }).catch(() => {});
  }
  return r;
}

/** As transferências que envolvem a loja (as em trânsito primeiro). */
export async function transferenciasDaLoja(casaId, limite = 30) {
  return (await consulta(
    `SELECT t.id, t.numero, t.situacao, t.criada_em, t.fechada_em, t.observacao, t.origem_id, t.destino_id,
            COALESCE(o.negocio_nome, o.nome) AS origem, COALESCE(d.negocio_nome, d.nome) AS destino,
            (SELECT count(*) FROM estoque_transferencia_item i WHERE i.transferencia_id = t.id)::int AS itens,
            (SELECT sum(i.quantidade) FROM estoque_transferencia_item i WHERE i.transferencia_id = t.id)::float AS pecas,
            (SELECT sum(i.quantidade * i.custo) FROM estoque_transferencia_item i WHERE i.transferencia_id = t.id)::float AS valor
       FROM estoque_transferencia t JOIN casa o ON o.id = t.origem_id JOIN casa d ON d.id = t.destino_id
      WHERE t.origem_id = $1 OR t.destino_id = $1
      ORDER BY (t.situacao = 'enviada') DESC, t.criada_em DESC LIMIT $2`, [casaId, limite])).rows
    .map((t) => ({ ...t, chegando: t.destino_id === casaId, saindo: t.origem_id === casaId }));
}

/** Uma transferência com os itens (a guia). Só para as duas lojas. */
export async function transferencia(casaId, id) {
  const t = (await transferenciasDaLoja(casaId, 500)).find((x) => x.id === id);
  if (!t) return null;
  const itens = (await consulta(`SELECT nome, codigo_barras, quantidade::float AS quantidade, custo::float AS custo FROM estoque_transferencia_item WHERE transferencia_id = $1 ORDER BY nome`, [id])).rows;
  return { ...t, itens };
}

/**
 * O destino confirma que recebeu: o estoque entra. O produto é o de mesmo
 * código de barras, ou de mesmo nome; se a loja não tem, é criado igual ao
 * da origem (preço, custo, categoria, dados fiscais).
 */
export async function recebeTransferencia(destinoId, id, { pessoaId = null } = {}) {
  const r = await transacao(async (c) => {
    const t = (await c.query(`SELECT t.*, COALESCE(o.negocio_nome, o.nome) AS origem FROM estoque_transferencia t JOIN casa o ON o.id = t.origem_id
                               WHERE t.id = $1 AND t.destino_id = $2 FOR UPDATE OF t`, [id, destinoId])).rows[0];
    if (!t) return { erro: 'Transferência não encontrada para esta loja.' };
    if (t.situacao !== 'enviada') return { erro: `Essa transferência já está ${t.situacao}.` };
    const itens = (await c.query('SELECT * FROM estoque_transferencia_item WHERE transferencia_id = $1', [id])).rows;
    let criados = 0;
    for (const it of itens) {
      let p = it.codigo_barras ? (await c.query('SELECT id FROM produto WHERE casa_id = $1 AND codigo_barras = $2 AND ativo LIMIT 1', [destinoId, it.codigo_barras])).rows[0] : null;
      p ??= (await c.query('SELECT id FROM produto WHERE casa_id = $1 AND chave = $2 AND ativo LIMIT 1', [destinoId, chaveDoProduto(it.nome)])).rows[0];
      if (!p) {
        const o = it.produto_id ? (await c.query('SELECT * FROM produto WHERE id = $1', [it.produto_id])).rows[0] : null;
        p = (await c.query(
          `INSERT INTO produto (casa_id, nome, chave, tipo, preco, custo, estoque_minimo, categoria, codigo_barras, ncm, cest, origem, unidade, gtin, atributos)
           VALUES ($1, $2, $3, 'produto', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
          [destinoId, it.nome, chaveDoProduto(it.nome), o?.preco ?? 0, it.custo, o?.estoque_minimo ?? null, o?.categoria ?? null, it.codigo_barras,
            o?.ncm ?? null, o?.cest ?? null, o?.origem ?? null, o?.unidade ?? null, o?.gtin ?? null, o?.atributos ? JSON.stringify(o.atributos) : null])).rows[0];
        criados++;
      }
      // a entrada leva o custo da origem para o custo do destino (custo.js: um lugar só)
      const e = await aplicaEntradaDeCusto(c, { casaId: destinoId, produtoId: p.id, quantidade: Number(it.quantidade), custoUnitario: Number(it.custo) > 0 ? Number(it.custo) : null });
      const mov = (await c.query(`INSERT INTO estoque_movimento (casa_id, produto_id, tipo, quantidade, saldo_depois, motivo, custo_unitario, custo_anterior, custo_medio)
        VALUES ($1, $2, 'entrada', $3, $4, $5, $6, $7, $8) RETURNING id`,
        [destinoId, p.id, it.quantidade, e.estoque, `transferência nº ${t.numero} de ${t.origem}`.slice(0, 80), ...custoDoMovimento(e)])).rows[0];
      if (Array.isArray(it.lotes) && it.lotes.length) {
        await c.query('UPDATE produto SET controla_lote = true WHERE id = $1 AND NOT controla_lote', [p.id]);
        for (const l of it.lotes) await entraNoLote(c, { casaId: destinoId, produtoId: p.id, lote: l.lote, validade: l.validade, quantidade: l.quantidade, movimentoId: mov.id });
      }
      await c.query('UPDATE estoque_transferencia_item SET produto_destino_id = $2 WHERE id = $1', [it.id, p.id]);
    }
    await c.query(`UPDATE estoque_transferencia SET situacao = 'recebida', recebida_por = $2, fechada_em = now() WHERE id = $1`, [id, pessoaId]);
    return { ok: true, numero: t.numero, itens: itens.length, criados };
  });
  if (r.ok) await fechaTarefa(destinoId, id, pessoaId);
  return r;
}

/** Cancela (só a origem, só em trânsito): o estoque volta para a origem. */
export async function cancelaTransferencia(origemId, id, { pessoaId = null } = {}) {
  const r = await transacao(async (c) => {
    const t = (await c.query('SELECT * FROM estoque_transferencia WHERE id = $1 AND origem_id = $2 FOR UPDATE', [id, origemId])).rows[0];
    if (!t) return { erro: 'Transferência não encontrada nesta loja.' };
    if (t.situacao !== 'enviada') return { erro: `Essa transferência já está ${t.situacao}.` };
    for (const it of (await c.query('SELECT * FROM estoque_transferencia_item WHERE transferencia_id = $1', [id])).rows) {
      if (!it.produto_id) continue;
      const saldo = (await c.query('UPDATE produto SET estoque = estoque + $2, atualizado_em = now() WHERE id = $1 AND casa_id = $3 RETURNING estoque', [it.produto_id, it.quantidade, origemId])).rows[0]?.estoque;
      if (saldo === undefined) continue;
      const mov = (await c.query(`INSERT INTO estoque_movimento (casa_id, produto_id, tipo, quantidade, saldo_depois, motivo) VALUES ($1, $2, 'ajuste', $3, $4, $5) RETURNING id`,
        [origemId, it.produto_id, it.quantidade, saldo, `transferência nº ${t.numero} cancelada`])).rows[0];
      for (const l of Array.isArray(it.lotes) ? it.lotes : []) await entraNoLote(c, { casaId: origemId, produtoId: it.produto_id, lote: l.lote, validade: l.validade, quantidade: l.quantidade, movimentoId: mov.id });
    }
    await c.query(`UPDATE estoque_transferencia SET situacao = 'cancelada', fechada_em = now() WHERE id = $1`, [id]);
    return { ok: true, numero: t.numero, destino: t.destino_id };
  });
  if (r.ok) await fechaTarefa(r.destino, id, pessoaId, 'descartada');
  return r;
}

async function fechaTarefa(casaId, transferenciaId, pessoaId, situacao = 'feita') {
  const t = (await consulta(`SELECT id FROM tarefa WHERE casa_id = $1 AND chave = $2 AND situacao = 'aberta'`, [casaId, `transf:${transferenciaId}`])).rows[0];
  if (t) await conclui(casaId, { id: t.id }, { pessoaId, situacao }).catch(() => {});
}
