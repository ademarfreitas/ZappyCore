/**
 * A assinatura paga do Zappy Core: contratar, trocar de plano, cancelar e o
 * aviso de pagamento.
 *
 * Quem manda no acesso continua sendo casa.plano/plano_ate (planos.js) — a
 * assinatura só chama `definePlano` quando o DINHEIRO entra. Assim o resto do
 * sistema não sabe que existe cobrança: trocar de provedor ou dar um plano
 * pelo console não mexe em nada daqui.
 *
 * Regras:
 *   · a cobrança é paga na página do provedor (Pix, boleto ou cartão): nenhum
 *     dado de pagamento passa pelo Zappy;
 *   · cada pagamento confirmado anda UM ciclo a partir do maior entre o
 *     vencimento pago e o que já estava valendo — dias ganhos (indicação) não
 *     se perdem, e o mesmo aviso repetido não anda duas vezes (aplicado_em);
 *   · o aviso do provedor é só um "olhe de novo": a cobrança é lida de volta
 *     no provedor antes de liberar qualquer coisa;
 *   · trocar de plano = encerrar a assinatura no provedor e abrir outra com o
 *     MESMO próximo vencimento (a API de atualização não troca o valor). Subir
 *     de plano vale na hora; descer vale no próximo pagamento;
 *   · cancelar encerra as cobranças futuras; o que já foi pago vale até o fim.
 */
import { consulta, transacao, comTrava } from '../banco.js';
import { PLANOS, CICLOS, ORDEM, vencimentoDoCiclo } from '../planos.js';
import { definePlano } from '../assinatura.js';
import { documentoValido } from '../empresa.js';
import { nacional } from '../telefone.js';
import * as asaas from './asaas.js';
import { recompensaDoPrimeiroPagamento, DIAS_DA_INDICACAO } from '../indicacao.js';
import { comissaoDoPagamento, estornaComissao } from '../parceiros.js';
import { ehPacote, aplicaPacote } from '../creditos.js';

const dia = 86400000;
export const somaDias = (iso, n) => new Date(Date.parse(`${String(iso).slice(0, 10)}T12:00:00Z`) + n * dia).toISOString().slice(0, 10);
const maior = (a, b) => (!a ? b : !b ? a : (a > b ? a : b));
const iso = (d) => (d ? String(d).slice(0, 10) : null);

export const STATUS_DA_ASSINATURA = {
  aguardando: 'Aguardando o primeiro pagamento',
  ativa: 'Ativa',
  atrasada: 'Pagamento atrasado',
  cancelada: 'Cancelada',
};
export const STATUS_DO_PAGAMENTO = {
  PENDING: 'Em aberto', OVERDUE: 'Vencida', CONFIRMED: 'Paga', RECEIVED: 'Paga', RECEIVED_IN_CASH: 'Paga',
  REFUNDED: 'Estornada', REFUND_REQUESTED: 'Estorno pedido', CHARGEBACK_REQUESTED: 'Contestada', CHARGEBACK_DISPUTE: 'Contestada',
  AWAITING_CHARGEBACK_REVERSAL: 'Contestada', DUNNING_REQUESTED: 'Em negativação', AWAITING_RISK_ANALYSIS: 'Em análise',
  DELETED: 'Removida',
};
export const FORMAS = { PIX: 'Pix', BOLETO: 'Boleto', CREDIT_CARD: 'Cartão', UNDEFINED: 'A escolher' };

/** O preço de um plano num ciclo. */
export const precoDe = (plano, ciclo) => PLANOS[plano]?.[CICLOS[ciclo]?.campo] ?? null;

/**
 * Quanto custa subir de plano até o fim do período já pago (pura): a diferença
 * de preço por dia, no ciclo do período, vezes os dias que faltam. Nunca negativo.
 */
export function diferencaDaTroca({ de, para, ciclo, hoje, ate }) {
  const dias = Math.max(0, Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${hoje}T12:00:00Z`)) / dia));
  const porDia = (p) => (precoDe(p, ciclo) ?? 0) / (ciclo === 'anual' ? 365 : 30);
  return Math.max(0, Math.round((porDia(para) - porDia(de)) * dias * 100) / 100);
}

export async function assinaturaDaCasa(casaId) {
  const r = await consulta(
    `SELECT casa_id, provedor, ambiente, cliente_ext, assinatura_ext, plano, ciclo, valor::float AS valor, status,
            proximo_vencimento::text, link_pagamento, criada_em, atualizada_em, cancelada_em
       FROM assinatura WHERE casa_id = $1`, [casaId]);
  return r.rows[0] ?? null;
}

export async function pagamentosDaCasa(casaId, limite = 24) {
  return (await consulta(
    `SELECT id, plano, ciclo, valor::float AS valor, forma, status, vencimento::text, pago_em::text, link, aplicado_em, diferenca
       FROM pagamento WHERE casa_id = $1 ORDER BY vencimento DESC NULLS LAST, criado_em DESC LIMIT $2`, [casaId, limite])).rows;
}

/** O que falta na empresa para abrir a cobrança (o provedor exige CPF ou CNPJ). */
export async function dadosParaCobrar(casaId) {
  const c = (await consulta(
    `SELECT c.negocio_nome, c.nome, c.cnpj, c.email, c.telefone,
            (SELECT p.telefone FROM pessoa p WHERE p.casa_id = c.id AND p.papel = 'titular' ORDER BY p.entrou_em NULLS LAST LIMIT 1) AS tel_titular,
            (SELECT p.nome FROM pessoa p WHERE p.casa_id = c.id AND p.papel = 'titular' ORDER BY p.entrou_em NULLS LAST LIMIT 1) AS titular
       FROM casa c WHERE c.id = $1`, [casaId])).rows[0];
  if (!c) return null;
  return {
    nome: c.negocio_nome || c.nome || c.titular || 'Cliente Zappy Core',
    documento: documentoValido(c.cnpj) ? String(c.cnpj).replace(/\D/g, '') : null,
    email: c.email || null,
    celular: nacional(c.telefone) ?? nacional(c.tel_titular) ?? null,
  };
}

/**
 * Contratar (ou trocar). Devolve { link } da cobrança a pagar, { ok } quando a
 * troca não gera cobrança agora, ou { falta: 'documento' } / { erro }.
 */
export async function contrata(casaId, { plano, ciclo, hoje, documento = null }) {
  if (!PLANOS[plano]) return { erro: 'Plano desconhecido.' };
  if (!CICLOS[ciclo]) return { erro: 'Escolha mensal ou anual.' };
  if (!asaas.cobrancaLigada()) return { erro: 'O pagamento online ainda não está ligado. Fale com a gente pelo WhatsApp.' };
  if (documento) {
    const d = String(documento).replace(/\D/g, '');
    if (!documentoValido(d)) return { falta: 'documento', erro: 'CPF ou CNPJ inválido. Confira os números.' };
    await consulta('UPDATE casa SET cnpj = $2 WHERE id = $1', [casaId, d]);
  }
  return comTrava(`assinatura:${casaId}`, async () => {
    const dados = await dadosParaCobrar(casaId);
    if (!dados) return { erro: 'Empresa não encontrada.' };
    if (!dados.documento) return { falta: 'documento' };
    const atual = await assinaturaDaCasa(casaId);
    const viva = atual && atual.status !== 'cancelada' && atual.assinatura_ext ? atual : null;
    if (viva && viva.plano === plano && viva.ciclo === ciclo) {
      return viva.status === 'aguardando' && viva.link_pagamento ? { link: viva.link_pagamento } : { ok: true, igual: true };
    }
    const valor = precoDe(plano, ciclo);
    try {
      // o cliente no provedor: um por empresa, reaproveitado
      let clienteExt = atual?.cliente_ext && atual.ambiente === asaas.ambiente() ? atual.cliente_ext : null;
      if (!clienteExt) {
        const c = await asaas.criaCliente({
          name: dados.nome.slice(0, 100), cpfCnpj: dados.documento, email: dados.email ?? undefined,
          mobilePhone: dados.celular ?? undefined, externalReference: casaId, notificationDisabled: false,
        });
        clienteExt = c.id;
      }
      // trocando: o novo começa no próximo vencimento do velho (quem já pagou não paga de novo)
      const pagaHoje = !viva || viva.status !== 'ativa' || !viva.proximo_vencimento || viva.proximo_vencimento <= hoje;
      const primeiroVencimento = pagaHoje ? hoje : viva.proximo_vencimento;
      if (viva) await asaas.removeAssinatura(viva.assinatura_ext).catch((e) => { if (e.status !== 404) throw e; });
      const s = await asaas.criaAssinatura({
        customer: clienteExt, billingType: 'UNDEFINED', value: valor, nextDueDate: primeiroVencimento,
        cycle: asaas.CICLO_DO_PROVEDOR[ciclo], description: `Zappy Core · ${PLANOS[plano].nome} (${CICLOS[ciclo].nome.toLowerCase()})`,
        externalReference: casaId,
      });
      const cobrancas = await asaas.cobrancasDaAssinatura(s.id).catch(() => []);
      const primeira = cobrancas.find((p) => p.status === 'PENDING' || p.status === 'OVERDUE') ?? cobrancas[0] ?? null;
      const status = pagaHoje ? 'aguardando' : 'ativa';
      await transacao(async (c) => {
        await c.query(
          `INSERT INTO assinatura (casa_id, ambiente, cliente_ext, assinatura_ext, plano, ciclo, valor, status, proximo_vencimento, link_pagamento)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT (casa_id) DO UPDATE SET ambiente = $2, cliente_ext = $3, assinatura_ext = $4, plano = $5, ciclo = $6, valor = $7,
             status = $8, proximo_vencimento = $9, link_pagamento = $10, atualizada_em = now(), cancelada_em = NULL`,
          [casaId, asaas.ambiente(), clienteExt, s.id, plano, ciclo, valor, status, iso(s.nextDueDate) ?? primeiroVencimento, primeira?.invoiceUrl ?? null]);
        if (primeira) await gravaPagamento(c, casaId, primeira, { plano, ciclo });
      });
      // subir de plano no meio do período: paga a DIFERENÇA proporcional dos dias
      // que faltam e o plano novo vale quando ela for paga (aplicaCobranca). Sem
      // isso, "sobe e desce" a cada ciclo dava o plano maior pelo preço do menor.
      if (viva && !pagaHoje) {
        const casa = (await consulta('SELECT plano, plano_ate::text, plano_ciclo FROM casa WHERE id = $1', [casaId])).rows[0];
        if (casa && PLANOS[casa.plano] && ORDEM.indexOf(plano) > ORDEM.indexOf(casa.plano)) {
          const ate = casa.plano_ate ?? viva.proximo_vencimento;
          const cicloDoPeriodo = CICLOS[casa.plano_ciclo] ? casa.plano_ciclo : viva.ciclo;
          const valorDif = diferencaDaTroca({ de: casa.plano, para: plano, ciclo: cicloDoPeriodo, hoje, ate });
          if (valorDif < asaas.COBRANCA_MINIMA) {
            // poucos dias: o provedor não cobra tão pouco — vale na hora
            await definePlano(casaId, plano, { ate, ciclo: cicloDoPeriodo, origem: 'troca' });
            return { ok: true, desde: primeiroVencimento };
          }
          const dif = await asaas.criaCobranca({
            customer: clienteExt, billingType: 'UNDEFINED', value: valorDif, dueDate: hoje, externalReference: casaId,
            description: `Zappy Core · diferença para o ${PLANOS[plano].nome} até ${ate.split('-').reverse().join('/')}`,
          });
          await transacao(async (c) => {
            await gravaPagamento(c, casaId, dif, { plano, ciclo: cicloDoPeriodo });
            await c.query('UPDATE pagamento SET diferenca = true WHERE id = $1', [dif.id]);
          });
          return { link: dif.invoiceUrl, diferenca: valorDif };
        }
      }
      return pagaHoje && primeira?.invoiceUrl ? { link: primeira.invoiceUrl } : { ok: true, desde: primeiroVencimento };
    } catch (e) {
      if (e instanceof asaas.FalhaDaCobranca) return { erro: `Não consegui abrir a cobrança: ${e.message}.` };
      throw e;
    }
  });
}

async function gravaPagamento(c, casaId, p, { plano, ciclo }) {
  await c.query(
    `INSERT INTO pagamento (id, casa_id, assinatura_ext, plano, ciclo, valor, valor_liquido, forma, status, vencimento, pago_em, link)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     ON CONFLICT (id) DO UPDATE SET valor = $6, valor_liquido = $7, forma = $8, status = $9, vencimento = $10, pago_em = $11,
       link = COALESCE($12, pagamento.link), atualizado_em = now()`,
    [p.id, casaId, p.subscription ?? null, plano, ciclo, p.value ?? 0, p.netValue ?? null, p.billingType ?? null, p.status,
      iso(p.dueDate), iso(p.clientPaymentDate ?? p.paymentDate ?? p.confirmedDate), p.invoiceUrl ?? null]);
}

/**
 * O Pix da cobrança em aberto da assinatura (a vencida primeiro), para o aviso
 * do atraso: { id, valor, vencimento, link, copiaECola }. O copia e cola é
 * lido no provedor uma vez e guardado no pagamento — a tela não espera o Asaas
 * a cada visita. Sem cobrança em aberto (ou o provedor fora do ar), devolve o
 * que tiver: o link da fatura sempre serve.
 */
export async function pixEmAberto(casaId) {
  const p = (await consulta(
    `SELECT p.id, p.valor::float AS valor, p.vencimento::text, p.link, p.pix_copia_cola
       FROM pagamento p JOIN assinatura a ON a.casa_id = p.casa_id AND a.status <> 'cancelada'
      WHERE p.casa_id = $1 AND p.status IN ('OVERDUE', 'PENDING') AND p.aplicado_em IS NULL
      ORDER BY (p.status = 'OVERDUE') DESC, p.vencimento NULLS LAST LIMIT 1`, [casaId])).rows[0];
  if (!p) return null;
  let copia = p.pix_copia_cola;
  if (!copia && asaas.cobrancaLigada()) {
    const q = await asaas.pixDaCobranca(p.id).catch(() => null);
    copia = typeof q?.payload === 'string' && q.payload.length <= 600 ? q.payload : null;
    if (copia) await consulta('UPDATE pagamento SET pix_copia_cola = $2 WHERE id = $1', [p.id, copia]);
  }
  return { id: p.id, valor: p.valor, vencimento: p.vencimento, link: p.link, copiaECola: copia };
}

/** Cancelar: as próximas cobranças somem; o que foi pago vale até o fim do período. */
export async function cancela(casaId) {
  return comTrava(`assinatura:${casaId}`, async () => {
    const a = await assinaturaDaCasa(casaId);
    if (!a || a.status === 'cancelada') return { ok: true, jaEstava: true };
    try {
      if (a.assinatura_ext) await asaas.removeAssinatura(a.assinatura_ext).catch((e) => { if (e.status !== 404) throw e; });
    } catch (e) {
      if (e instanceof asaas.FalhaDaCobranca) return { erro: `Não consegui cancelar agora: ${e.message}. Tente de novo em instantes.` };
      throw e;
    }
    await consulta(`UPDATE assinatura SET status = 'cancelada', cancelada_em = now(), atualizada_em = now(), link_pagamento = NULL WHERE casa_id = $1`, [casaId]);
    const ate = (await consulta('SELECT plano_ate::text FROM casa WHERE id = $1', [casaId])).rows[0]?.plano_ate ?? null;
    return { ok: true, ate };
  });
}

/**
 * Uma cobrança lida no provedor → o que ela muda aqui. Paga e ainda não
 * aplicada: o plano anda um ciclo. Serve ao aviso e ao "atualizar".
 */
export async function aplicaCobranca(p, { hoje }) {
  // de quem é: pela assinatura (a de hoje ou uma antiga, pelo pagamento já gravado)
  let a = p.subscription ? (await consulta('SELECT casa_id, plano, ciclo, assinatura_ext, status FROM assinatura WHERE assinatura_ext = $1', [p.subscription])).rows[0] : null;
  let casaId = a?.casa_id ?? (await consulta('SELECT casa_id FROM pagamento WHERE id = $1', [p.id])).rows[0]?.casa_id ?? null;
  if (!casaId && /^[0-9a-f-]{36}$/i.test(p.externalReference ?? '')) {
    casaId = (await consulta('SELECT id FROM casa WHERE id = $1', [p.externalReference])).rows[0]?.id ?? null;
  }
  if (!casaId) return { nossa: false };
  return comTrava(`assinatura:${casaId}`, async () => {
    const anterior = (await consulta('SELECT plano, ciclo, aplicado_em, diferenca, estornado_em FROM pagamento WHERE id = $1', [p.id])).rows[0];
    a = a ?? { plano: anterior?.plano, ciclo: anterior?.ciclo };
    if (!PLANOS[a.plano] || !CICLOS[a.ciclo]) return { nossa: true, mudou: false };
    let aplicou = false;
    await transacao(async (c) => {
      await gravaPagamento(c, casaId, p, { plano: anterior?.plano ?? a.plano, ciclo: anterior?.ciclo ?? a.ciclo });
      if (asaas.PAGA.has(p.status) && !anterior?.aplicado_em) {
        await c.query('UPDATE pagamento SET aplicado_em = now() WHERE id = $1', [p.id]);
        aplicou = true;
      }
      if (a.assinatura_ext && a.status !== 'cancelada') {
        const novo = asaas.PAGA.has(p.status) ? 'ativa' : p.status === 'OVERDUE' ? 'atrasada' : null;
        if (novo) {
          await c.query(`UPDATE assinatura SET status = $2, atualizada_em = now(),
                           link_pagamento = CASE WHEN $2 = 'ativa' THEN NULL ELSE COALESCE($3, link_pagamento) END
                          WHERE casa_id = $1`, [casaId, novo, p.invoiceUrl ?? null]);
        }
      }
    });
    // programa de parceiros (parceiros.js): o pagamento que liberou plano rende
    // a comissão do parceiro que trouxe a empresa. Falha aqui não segura o plano.
    if (aplicou) await comissaoDoPagamento(p.id).catch((e) => console.error('comissão do parceiro:', e.message));
    // estorno ou contestação de um pagamento que liberou plano: o plano acaba hoje
    // (a conta fica somente leitura, nada é apagado; o console pode devolver)
    if (asaas.TIRA_O_PLANO.has(p.status) && anterior?.aplicado_em && !anterior.estornado_em) {
      await consulta('UPDATE pagamento SET estornado_em = now() WHERE id = $1', [p.id]);
      // e a comissão do parceiro volta (linha negativa: desconta do que ele tem a receber)
      await estornaComissao(p.id, hoje).catch((e) => console.error('estorno da comissão:', e.message));
      const casa = (await consulta('SELECT plano, plano_ate::text, plano_ciclo FROM casa WHERE id = $1', [casaId])).rows[0];
      const ontem = somaDias(hoje, -1);
      if (casa && PLANOS[casa.plano] && (!casa.plano_ate || casa.plano_ate > ontem)) {
        await definePlano(casaId, casa.plano, { ate: ontem, ciclo: casa.plano_ciclo, origem: 'estorno' });
      }
      return { nossa: true, casaId, mudou: true, estorno: true };
    }
    if (!aplicou) return { nossa: true, casaId, mudou: false };
    // a diferença de quem subiu de plano: o plano novo vale até onde já estava pago (não anda o ciclo)
    if (anterior?.diferenca) {
      const casa = (await consulta('SELECT plano, plano_ate::text, plano_ciclo FROM casa WHERE id = $1', [casaId])).rows[0];
      const viva = await assinaturaDaCasa(casaId);
      const aindaQuer = viva && viva.status !== 'cancelada' && ORDEM.indexOf(viva.plano) >= ORDEM.indexOf(anterior.plano);
      if (casa && aindaQuer && (!casa.plano_ate || casa.plano_ate >= hoje) && ORDEM.indexOf(anterior.plano) > ORDEM.indexOf(casa.plano)) {
        await definePlano(casaId, anterior.plano, { ate: casa.plano_ate, ciclo: casa.plano_ciclo, origem: 'diferenca' });
        return { nossa: true, casaId, mudou: true, plano: anterior.plano, ate: casa.plano_ate, diferenca: true };
      }
      return { nossa: true, casaId, mudou: false, diferenca: true };
    }
    // o plano anda um ciclo a partir do maior entre o vencimento pago e o que já valia
    const casa = (await consulta('SELECT plano_ate::text FROM casa WHERE id = $1', [casaId])).rows[0];
    const ate = vencimentoDoCiclo(maior(iso(casa?.plano_ate), iso(p.dueDate) ?? hoje), a.ciclo);
    await definePlano(casaId, a.plano, { ate, ciclo: a.ciclo, origem: 'pagamento' });
    // a próxima cobrança é a do provedor (ele anda pelo vencimento, não pelo plano)
    if (a.assinatura_ext && a.status !== 'cancelada') {
      const s = await asaas.assinatura(a.assinatura_ext).catch(() => null);
      const proximo = iso(s?.nextDueDate) ?? vencimentoDoCiclo(iso(p.dueDate) ?? hoje, a.ciclo);
      await consulta('UPDATE assinatura SET proximo_vencimento = $2, atualizada_em = now() WHERE casa_id = $1', [casaId, proximo]);
    }
    // indicação: o primeiro pagamento da indicada dá dias a quem indicou
    const primeiro = Number((await consulta('SELECT count(*) FROM pagamento WHERE casa_id = $1 AND aplicado_em IS NOT NULL', [casaId])).rows[0].count) === 1;
    let indicadora = null;
    if (primeiro) indicadora = await recompensaDoPrimeiroPagamento(casaId, p.id).catch((e) => { console.error('indicação:', e.message); return null; });
    // e os dias que ESTA empresa ganhou indicando, se estavam esperando um plano
    await aplicaCreditos(casaId).catch((e) => console.error('créditos da indicação:', e.message));
    if (indicadora) await aplicaCreditos(indicadora).catch((e) => console.error('créditos da indicação:', e.message));
    return { nossa: true, casaId, mudou: true, ate, plano: a.plano, ciclo: a.ciclo, primeiro, indicadora };
  });
}

/**
 * Os dias ganhos por indicação viram plano: com assinatura ativa, o plano e o
 * próximo vencimento no provedor andam juntos; com plano dado pelo console,
 * só o plano; sem plano nenhum, esperam o primeiro pagamento.
 */
export async function aplicaCreditos(casaId) {
  const pend = (await consulta(`SELECT indicada_id, dias FROM indicacao_recompensa WHERE indicadora_id = $1 AND status = 'pendente'`, [casaId])).rows;
  if (!pend.length) return { aplicados: 0 };
  const casa = (await consulta('SELECT plano, plano_ate::text, plano_ciclo, teste_ate::text FROM casa WHERE id = $1', [casaId])).rows[0];
  if (!casa || !PLANOS[casa.plano] || !casa.plano_ate) return { aplicados: 0, esperando: pend.length };
  const dias = pend.reduce((s, x) => s + x.dias, 0);
  const a = await assinaturaDaCasa(casaId);
  if (a?.assinatura_ext && a.status === 'ativa' && a.proximo_vencimento) {
    // o provedor primeiro: se não mudar lá, não muda aqui (senão cobraria antes do que o plano diz)
    await asaas.atualizaAssinatura(a.assinatura_ext, { nextDueDate: somaDias(a.proximo_vencimento, dias), updatePendingPayments: true });
    await consulta('UPDATE assinatura SET proximo_vencimento = $2, atualizada_em = now() WHERE casa_id = $1', [casaId, somaDias(a.proximo_vencimento, dias)]);
  }
  await definePlano(casaId, casa.plano, { ate: somaDias(casa.plano_ate, dias), ciclo: casa.plano_ciclo, origem: 'indicacao' });
  await consulta(`UPDATE indicacao_recompensa SET status = 'aplicada', aplicada_em = now() WHERE indicadora_id = $1 AND status = 'pendente' AND indicada_id = ANY($2::uuid[])`,
    [casaId, pend.map((x) => x.indicada_id)]);
  return { aplicados: pend.length, dias };
}

/** "Já paguei": lê as cobranças da assinatura no provedor e aplica o que estiver pago. */
export async function sincroniza(casaId, { hoje }) {
  const a = await assinaturaDaCasa(casaId);
  if (!a?.assinatura_ext) return { mudou: false };
  const cobrancas = await asaas.cobrancasDaAssinatura(a.assinatura_ext);
  let mudou = false;
  for (const p of cobrancas.slice().reverse()) {
    const r = await aplicaCobranca({ ...p, subscription: p.subscription ?? a.assinatura_ext }, { hoje });
    mudou = mudou || !!r.mudou;
  }
  return { mudou };
}

/**
 * O aviso do provedor. `id` do evento guarda a idempotência (o mesmo aviso
 * chega mais de uma vez); a cobrança é LIDA de novo no provedor — o corpo do
 * aviso diz só onde olhar. Erro no processamento libera o id para o reenvio.
 */
export async function processaAviso(corpo, { hoje }) {
  const id = String(corpo?.id ?? '').slice(0, 120);
  const evento = String(corpo?.event ?? '').slice(0, 60);
  if (!id || !evento) return { ignorado: 'sem id' };
  const novo = (await consulta('INSERT INTO evento_cobranca (id, evento) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING RETURNING id', [id, evento])).rowCount;
  if (!novo) return { repetido: true };
  try {
    if (evento.startsWith('PAYMENT_') && corpo.payment?.id) {
      const p = await asaas.cobranca(corpo.payment.id);
      // pacote de créditos de campanha (creditos.js): não mexe no plano
      if (ehPacote(p)) return await aplicaPacote(p);
      return await aplicaCobranca(p, { hoje });
    }
    if ((evento === 'SUBSCRIPTION_DELETED' || evento === 'SUBSCRIPTION_INACTIVATED') && corpo.subscription?.id) {
      await consulta(`UPDATE assinatura SET status = 'cancelada', cancelada_em = COALESCE(cancelada_em, now()), atualizada_em = now(), link_pagamento = NULL
                       WHERE assinatura_ext = $1 AND status <> 'cancelada'`, [corpo.subscription.id]);
      return { cancelada: true };
    }
    return { ignorado: evento };
  } catch (e) {
    await consulta('DELETE FROM evento_cobranca WHERE id = $1', [id]).catch(() => {});
    throw e;
  }
}

/** Resumo para o WhatsApp ("assinatura"). */
export function textoDaAssinatura(a, base = '') {
  const link = `${base}/assinatura`;
  if (!a || a.status === 'cancelada') return `Você ainda não tem assinatura ativa. Para contratar, abra: ${link}`;
  const nome = PLANOS[a.plano]?.nome ?? a.plano;
  const venc = a.proximo_vencimento ? `${a.proximo_vencimento.slice(8, 10)}/${a.proximo_vencimento.slice(5, 7)}/${a.proximo_vencimento.slice(0, 4)}` : null;
  if (a.status === 'aguardando') return `Sua assinatura do *${nome}* está esperando o primeiro pagamento.\nPague por aqui: ${a.link_pagamento ?? link}`;
  if (a.status === 'atrasada') return `O pagamento do *${nome}* está atrasado.\nPague por aqui: ${a.link_pagamento ?? link}`;
  return `Assinatura *${nome}* (${CICLOS[a.ciclo].nome.toLowerCase()}) ativa.${venc ? ` Próxima cobrança: ${venc}.` : ''}\nGerenciar: ${link}`;
}

export { DIAS_DA_INDICACAO };
