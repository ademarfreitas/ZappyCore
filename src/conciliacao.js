/**
 * Conciliação bancária por arquivo OFX (PROPOSTA-ESTRATEGICA, 3.6 — primeiro
 * passo, sem custo de agregador). O extrato entra uma vez por transação
 * (FITID), e cada linha recebe uma SUGESTÃO: o lançamento com o mesmo valor e
 * sentido, em data próxima (±3 dias), ainda não conciliado. Confirmar:
 *   · lançamento em aberto → dá baixa na data do extrato;
 *   · lançamento já pago   → só marca como conciliado;
 *   · sem par              → cria o lançamento (categoria escolhida) já pago.
 */
import { consulta, transacao } from './banco.js';
import { audita } from './auditoria.js';
import { registraBaixa } from './baixas.js';
import { sugestoesDoExtrato, confirmaRepasse } from './pdv/repasse.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;

/** Lê o OFX (SGML 1.x ou XML 2.x). Pura. Devolve { conta, transacoes: [{ fitid, data, valor, memo }] }. */
export function leOfx(texto) {
  const t = String(texto ?? '');
  const tag = (bloco, nome) => {
    const m = bloco.match(new RegExp(`<${nome}>([^<\\r\\n]*)`, 'i'));
    return m ? m[1].trim() : null;
  };
  const conta = [tag(t, 'BANKID'), tag(t, 'ACCTID')].filter(Boolean).join('-') || 'conta';
  const blocos = t.split(/<STMTTRN>/i).slice(1).map((b) => b.split(/<\/STMTTRN>/i)[0]);
  const transacoes = blocos.map((b) => {
    const d = tag(b, 'DTPOSTED') ?? '';
    const valor = Number(String(tag(b, 'TRNAMT') ?? '').replace(',', '.'));
    return {
      fitid: tag(b, 'FITID') ?? `${d}-${valor}-${(tag(b, 'MEMO') ?? '').slice(0, 20)}`,
      data: /^\d{8}/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : null,
      valor: Number.isFinite(valor) ? cent(valor) : null,
      memo: (tag(b, 'MEMO') ?? tag(b, 'NAME') ?? '').slice(0, 300),
    };
  }).filter((x) => x.data && x.valor !== null && x.valor !== 0);
  return { conta: conta.slice(0, 60), transacoes };
}

/** Grava as transações novas (as repetidas, pelo FITID, são ignoradas). */
export async function importaExtrato(casaId, ofx) {
  const { conta, transacoes } = typeof ofx === 'string' ? leOfx(ofx) : ofx;
  let novas = 0;
  for (const x of transacoes) {
    const r = await consulta(`INSERT INTO extrato_bancario (casa_id, conta, fitid, data, valor, memo) VALUES ($1,$2,$3,$4,$5,$6)
      ON CONFLICT (casa_id, conta, fitid) DO NOTHING`, [casaId, conta, x.fitid.slice(0, 120), x.data, x.valor, x.memo || null]);
    novas += r.rowCount;
  }
  return { conta, lidas: transacoes.length, novas, repetidas: transacoes.length - novas };
}

/** As linhas pendentes, cada uma com a melhor sugestão de par. */
export async function pendentesComSugestao(casaId, { limite = 200 } = {}) {
  const linhas = (await consulta(
    `SELECT e.id, e.conta, e.data::text AS data, e.valor::float AS valor, e.memo,
            (SELECT json_build_object('id', m.id, 'data', (CASE WHEN m.situacao = 'baixado' THEN COALESCE(m.baixado_em, m.data_caixa) ELSE m.data_caixa END)::text, 'situacao', m.situacao, 'categoria', c.rotulo,
                                      'quem', COALESCE(cl.nome, fo.nome))
               FROM movimento m JOIN categoria c ON c.id = m.categoria
               LEFT JOIN cliente cl ON cl.id = m.cliente_id LEFT JOIN fornecedor fo ON fo.id = m.fornecedor_id
              WHERE m.casa_id = e.casa_id AND m.cancelado_em IS NULL AND m.bolso = 'negocio'
                AND m.tipo = CASE WHEN e.valor > 0 THEN 'entrada' ELSE 'saida' END
                AND (CASE WHEN m.situacao = 'pendente' THEN m.valor - COALESCE(m.valor_baixado, 0) ELSE m.valor END) = abs(e.valor)
                AND abs((CASE WHEN m.situacao = 'baixado' THEN COALESCE(m.baixado_em, m.data_caixa) ELSE m.data_caixa END) - e.data) <= 3
                AND NOT EXISTS (SELECT 1 FROM extrato_bancario x WHERE x.movimento_id = m.id)
              ORDER BY (m.situacao = 'pendente') DESC, abs((CASE WHEN m.situacao = 'baixado' THEN COALESCE(m.baixado_em, m.data_caixa) ELSE m.data_caixa END) - e.data) LIMIT 1) AS sugestao
       FROM extrato_bancario e WHERE e.casa_id = $1 AND e.situacao = 'pendente'
      ORDER BY e.data DESC LIMIT $2`, [casaId, limite])).rows;
  const resumo = (await consulta(`SELECT situacao, count(*)::int n FROM extrato_bancario WHERE casa_id = $1 GROUP BY 1`, [casaId])).rows;
  return { linhas, resumo: Object.fromEntries(resumo.map((r) => [r.situacao, r.n])) };
}

/** Confirma a linha: com o lançamento sugerido/escolhido, ou criando um (com a categoria). */
export async function concilia(casaId, extratoId, { movimentoId = null, categoria = null, ignorar = false, pessoaId = null } = {}) {
  return transacao(async (c) => {
    const e = (await c.query(`SELECT * FROM extrato_bancario WHERE id = $1 AND casa_id = $2 AND situacao = 'pendente' FOR UPDATE`, [extratoId, casaId])).rows[0];
    if (!e) return { erro: 'Linha não encontrada ou já conciliada.' };
    if (ignorar) {
      await c.query(`UPDATE extrato_bancario SET situacao = 'ignorado' WHERE id = $1`, [extratoId]);
      return { ok: true, ignorado: true };
    }
    let movId = movimentoId;
    if (movId) {
      const m = (await c.query(`SELECT id, situacao, valor::float AS valor, COALESCE(valor_baixado, 0)::float AS baixado, tipo FROM movimento WHERE id = $1 AND casa_id = $2 AND cancelado_em IS NULL FOR UPDATE`, [movId, casaId])).rows[0];
      if (!m) return { erro: 'Lançamento não encontrado.' };
      if (m.tipo !== (Number(e.valor) > 0 ? 'entrada' : 'saida')) return { erro: 'O sentido não bate (entrada × saída).' };
      // o valor tem de bater: o que falta pagar (em aberto) ou o valor pago (já baixado)
      const esperado = cent(m.situacao === 'pendente' ? m.valor - m.baixado : m.valor);
      if (cent(Math.abs(Number(e.valor))) !== esperado) {
        return { erro: `O valor não bate: o extrato tem R$ ${Math.abs(Number(e.valor)).toFixed(2).replace('.', ',')} e o lançamento, R$ ${esperado.toFixed(2).replace('.', ',')}. Escolha outro lançamento ou crie um novo.` };
      }
      if ((await c.query('SELECT 1 FROM extrato_bancario WHERE movimento_id = $1 AND id <> $2', [movId, extratoId])).rowCount) {
        return { erro: 'Este lançamento já foi conciliado com outra linha do extrato.' };
      }
      if (m.situacao === 'pendente') {
        // o que faltava entra no livro de pagamentos na data do extrato (baixas.js)
        await registraBaixa(c, { casaId, movimentoId: movId, valor: cent(m.valor - m.baixado), data: e.data, meio: 'extrato' });
      }
    } else {
      if (!categoria) return { erro: 'Escolha a categoria para criar o lançamento.' };
      const v = Math.abs(Number(e.valor));
      movId = (await c.query(
        `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, valor_baixado, baixado_em)
         VALUES ($1,$2,$3,$4,$4,'baixado','negocio',$5,$3,$4) RETURNING id`, [casaId, Number(e.valor) > 0 ? 'entrada' : 'saida', v, e.data, categoria])).rows[0].id;
    }
    await c.query(`UPDATE extrato_bancario SET situacao = 'conciliado', movimento_id = $2 WHERE id = $1`, [extratoId, movId]);
    return { ok: true, movimentoId: movId };
  }).then(async (r) => {
    if (r.ok && !r.ignorado) await audita(casaId, { pessoaId, entidade: 'conciliacao', entidadeId: extratoId, acao: 'conciliou', depois: { movimento: r.movimentoId } });
    return r;
  });
}

/** Concilia de uma vez todas as linhas com sugestão de valor e data exatos. */
export async function conciliaAutomatico(casaId, { pessoaId = null } = {}) {
  const { linhas } = await pendentesComSugestao(casaId, { limite: 1000 });
  let feitas = 0;
  for (const l of linhas) {
    if (l.sugestao && l.sugestao.data === l.data) {
      const r = await concilia(casaId, l.id, { movimentoId: l.sugestao.id, pessoaId });
      if (r.ok) feitas++;
    }
  }
  // depósitos da maquininha que fecham com as vendas de um dia (diferença de até R$ 0,05)
  const resto = (await pendentesComSugestao(casaId, { limite: 1000 })).linhas;
  const cartao = await sugestoesDoExtrato(casaId, resto);
  for (const l of resto) {
    const s = cartao.get(l.id);
    if (!s || s.modo === 'combinacao' || Math.abs(s.diferenca) > 0.05) continue;
    const r = await confirmaRepasse(casaId, { dia: l.data, depositado: l.valor, chaves: s.chaves, extratoId: l.id, pessoaId });
    if (r.ok) feitas++;
  }
  return { feitas };
}
