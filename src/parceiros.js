/**
 * Programa de parceiros: contadores, consultores e agências que trazem
 * clientes e ganham uma comissão recorrente sobre a mensalidade que o cliente
 * paga.
 *
 * NÃO é a indicação de 30 dias (indicacao.js). Lá uma empresa indica outra e
 * ganha dias de plano; aqui o parceiro é alguém de fora, cadastrado pelo
 * console, que ganha dinheiro (Pix) — e as duas coisas convivem: a empresa
 * que chegou pelo link de um parceiro pode, ela mesma, indicar outras.
 *
 * O nome do programa ainda está sendo escolhido: ele vive SÓ em
 * NOME_PROGRAMA. Toda tela e todo texto leem daqui.
 *
 * O caminho do vínculo: link /p/CODIGO → /comecar → WhatsApp com
 * "Parceiro: CODIGO" na primeira mensagem → a conversa guarda o código e,
 * quando o cadastro grava a empresa, `vinculaParceiro`. O console também
 * vincula à mão (cliente que chegou pelo parceiro sem usar o link).
 *
 * A comissão (padrão 15% por 12 meses, ajustável por parceiro):
 *   · nasce de cada pagamento CONFIRMADO da assinatura, no mesmo ponto em que
 *     o pagamento libera o plano (aplicaCobranca) — dinheiro que não entrou
 *     não dá comissão;
 *   · a janela é de N meses de mensalidade paga, não de N meses de calendário:
 *     o mensal gasta 1 mês por pagamento, o anual gasta 12 (e, se faltavam só
 *     5 meses da janela, a comissão do anual é de 5/12 dele); a diferença de
 *     quem sobe de plano não gasta mês nenhum, mas só conta dentro da janela;
 *   · estorno ou contestação cria uma linha NEGATIVA do mesmo valor: se a
 *     comissão ainda não foi paga, as duas se anulam no "a pagar"; se já foi,
 *     desconta da próxima. E o mês estornado volta para a janela.
 */
import { randomBytes, randomInt, createHash } from 'node:crypto';
import { consulta, transacao } from './banco.js';
import { documentoValido } from './empresa.js';
import { paraWhats } from './telefone.js';
import { CICLOS, PLANOS } from './planos.js';
import { pedeAoEscritorio, revoga } from './escritorio/vinculo.js';

/** O nome de exibição do programa. Trocar aqui troca em todo lugar. */
export const NOME_PROGRAMA = 'Elo Zappy';

export const PERCENTUAL_PADRAO = 15;
export const MESES_PADRAO = 12;
export const TIPOS_DE_PARCEIRO = { contador: 'Contador', consultor: 'Consultor', agencia: 'Agência', outro: 'Outro' };

// sem 0/O, 1/I/L: o código é lido em voz alta e digitado (o mesmo da indicação)
const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const hash = (t) => createHash('sha256').update(String(t)).digest('hex');
const cent = (v) => Math.round(Number(v) * 100) / 100;

// ------------------------------------------------------------------ regra pura

/**
 * Quanto um pagamento rende de comissão (pura). `usados` = meses da janela já
 * gastos com este cliente. Devolve null quando a janela acabou (o 13º
 * pagamento do mensal) ou o pagamento é zero.
 */
export function calculaComissao({ valor, ciclo, diferenca = false, percentual = PERCENTUAL_PADRAO, meses = MESES_PADRAO, usados = 0 }) {
  const restam = Math.max(0, Number(meses) - Number(usados));
  if (!(Number(valor) > 0) || restam <= 0) return null;
  // a diferença de subir de plano entra dentro da janela, sem gastar mês
  if (diferenca) return { base: cent(valor), meses: 0, valor: cent((valor * percentual) / 100) };
  const doCiclo = CICLOS[ciclo]?.meses ?? 1;
  const vale = Math.min(restam, doCiclo);
  const base = cent((valor * vale) / doCiclo);
  return { base, meses: vale, valor: cent((base * percentual) / 100) };
}

/** "Oi! Quero testar o Zappy Core. Parceiro: AB12CD" → "AB12CD" */
export function codigoDeParceiroDoTexto(texto) {
  const m = String(texto ?? '').match(/parceir[oa]\s*:?\s*([A-Za-z0-9]{4,12})\b/i);
  return m ? m[1].toUpperCase() : null;
}

/** Confere o formulário do console. Devolve { dados } ou { erros: {campo: texto} }. */
export function validaParceiro(e) {
  const t = (k, max) => String(e?.[k] ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const erros = {};
  const nome = t('nome', 120);
  if (nome.length < 2) erros.nome = 'Escreva o nome.';
  const documento = t('documento', 20).replace(/\D/g, '');
  if (!documentoValido(documento)) erros.documento = 'CPF ou CNPJ inválido.';
  const tipo = TIPOS_DE_PARCEIRO[e?.tipo] ? e.tipo : null;
  if (!tipo) erros.tipo = 'Escolha o tipo.';
  const email = t('email', 120) || null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) erros.email = 'E-mail inválido.';
  const telBruto = t('telefone', 20);
  const telefone = telBruto ? paraWhats(telBruto) : null;
  if (telBruto && !telefone) erros.telefone = 'Telefone com DDD.';
  const chavePix = t('chave_pix', 140) || null;
  if (!chavePix) erros.chave_pix = 'Sem a chave Pix não dá para pagar a comissão.';
  const pct = e?.percentual === undefined || e?.percentual === '' ? PERCENTUAL_PADRAO : Number(String(e.percentual).replace(',', '.'));
  if (!Number.isFinite(pct) || pct < 0 || pct > 50) erros.percentual = 'Entre 0 e 50%.';
  const meses = e?.meses === undefined || e?.meses === '' ? MESES_PADRAO : Number(e.meses);
  if (!Number.isInteger(meses) || meses < 1 || meses > 120) erros.meses = 'De 1 a 120 meses.';
  if (Object.keys(erros).length) return { erros };
  return { dados: { nome, documento, tipo, email, telefone, chavePix, percentual: cent(pct), meses, observacao: t('observacao', 500) || null } };
}

// ------------------------------------------------------------------ cadastro

const novoCodigo = () => Array.from({ length: 6 }, () => LETRAS[randomInt(LETRAS.length)]).join('');

export async function cadastraParceiro(e) {
  const v = validaParceiro(e);
  if (v.erros) return v;
  const d = v.dados;
  for (let i = 0; i < 8; i++) {
    try {
      const r = await consulta(
        `INSERT INTO parceiro (nome, documento, tipo, email, telefone, chave_pix, codigo, percentual, meses, observacao)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
        [d.nome, d.documento, d.tipo, d.email, d.telefone, d.chavePix, novoCodigo(), d.percentual, d.meses, d.observacao]);
      if (d.tipo === 'contador') await criaEscritorioDoParceiro(r.rows[0]);
      return { parceiro: r.rows[0] };
    } catch (err) {
      if (err.code !== '23505') throw err;
      if (/documento/.test(err.constraint ?? '')) return { erros: { documento: 'Já existe um parceiro com esse CPF/CNPJ.' } };
      // código repetido: sorteia outro
    }
  }
  throw new Error('não consegui gerar um código de parceiro');
}

/**
 * O parceiro contador cadastrado no console também é um escritório do ambiente
 * do contador (mesmo código, mesmo documento), como a migração 076 fez com os
 * que já existiam: assim a empresa o acha pelo código e ele entra em /escritorio.
 * Não cria usuário nem vínculo: quem decide o que ele vê é o titular de cada empresa.
 */
async function criaEscritorioDoParceiro(p) {
  await consulta(
    `INSERT INTO escritorio (nome, documento, telefone, email_contato, codigo, situacao, origem, parceiro_id)
     VALUES ($1, $2, $3, $4, $5, 'ativo', 'console', $6) ON CONFLICT DO NOTHING`,
    [p.nome, p.documento, p.telefone ? String(p.telefone).slice(0, 20) : null, p.email ? String(p.email).slice(0, 120) : null, p.codigo, p.id]);
}

/** Muda os dados; o código e o documento não mudam (o link já foi espalhado). */
export async function atualizaParceiro(id, e) {
  const atual = await parceiroPorId(id);
  if (!atual) return { erros: { nome: 'Parceiro não encontrado.' } };
  const v = validaParceiro({ ...e, documento: atual.documento });
  if (v.erros) return v;
  const d = v.dados;
  await consulta(
    `UPDATE parceiro SET nome = $2, tipo = $3, email = $4, telefone = $5, chave_pix = $6, percentual = $7, meses = $8,
            observacao = $9, ativo = $10 WHERE id = $1`,
    [id, d.nome, d.tipo, d.email, d.telefone, d.chavePix, d.percentual, d.meses, d.observacao, e.ativo !== 'nao']);
  // desativar o parceiro suspende o escritório dele (nenhum acesso, nenhum link /c/); reativar devolve
  await consulta(`UPDATE escritorio SET situacao = CASE WHEN $2 THEN 'ativo' ELSE 'suspenso' END WHERE parceiro_id = $1`, [id, e.ativo !== 'nao']);
  return { ok: true };
}

export const parceiroPorId = async (id) => (await consulta('SELECT * FROM parceiro WHERE id = $1', [id])).rows[0] ?? null;

/** Um link novo do painel: o anterior para de valer. O código aparece UMA vez. */
export async function novoLinkDoPainel(id) {
  const token = randomBytes(32).toString('base64url');
  const r = await consulta('UPDATE parceiro SET painel_hash = $2 WHERE id = $1 RETURNING id', [id, hash(token)]);
  return r.rowCount ? token : null;
}

/** O parceiro dono do link do painel (ativo), ou null. */
export async function parceiroDoPainel(token) {
  if (!/^[A-Za-z0-9_-]{30,64}$/.test(String(token ?? ''))) return null;
  return (await consulta('SELECT * FROM parceiro WHERE painel_hash = $1 AND ativo', [hash(token)])).rows[0] ?? null;
}

export async function listaParceiros() {
  return (await consulta(
    `SELECT p.id, p.nome, p.tipo, p.codigo, p.ativo, p.percentual::float AS percentual, p.meses, p.criado_em,
            (SELECT count(*) FROM casa c WHERE c.parceiro_id = p.id)::int AS clientes,
            (SELECT COALESCE(sum(valor), 0) FROM parceiro_comissao k WHERE k.parceiro_id = p.id AND k.status = 'a_pagar')::float AS a_pagar,
            (SELECT COALESCE(sum(valor), 0) FROM parceiro_comissao k WHERE k.parceiro_id = p.id AND k.status = 'paga')::float AS paga
       FROM parceiro p ORDER BY p.ativo DESC, p.nome`)).rows;
}

/**
 * As comissões do ESCRITÓRIO (para a tela /escritorio/comissoes): via o parceiro
 * ligado a ele (autocadastro não tem parceiro). O código de indicação do
 * parceiro é OUTRO código, diferente do código do escritório usado para vínculo.
 */
export async function comissoesDoEscritorio(escritorioId) {
  const p = (await consulta(
    `SELECT p.id, p.nome, p.codigo, p.percentual::float AS percentual, p.meses, p.ativo
       FROM parceiro p JOIN escritorio e ON e.parceiro_id = p.id WHERE e.id = $1`, [escritorioId])).rows[0] ?? null;
  if (!p) return { parceiro: null };
  const linhas = (await consulta(
    `SELECT k.empresa, k.tipo, k.base::float AS base, k.percentual::float AS percentual, k.valor::float AS valor, k.meses::float AS meses,
            k.competencia::text AS competencia, k.status, k.paga_em
       FROM parceiro_comissao k WHERE k.parceiro_id = $1 ORDER BY k.competencia DESC, k.criado_em DESC LIMIT 100`, [p.id])).rows;
  const totais = (await consulta(
    `SELECT COALESCE(sum(valor) FILTER (WHERE status = 'a_pagar'), 0)::float AS a_pagar,
            COALESCE(sum(valor) FILTER (WHERE status = 'paga'), 0)::float AS paga
       FROM parceiro_comissao WHERE parceiro_id = $1`, [p.id])).rows[0];
  return { parceiro: p, linhas, aPagar: cent(totais.a_pagar), paga: cent(totais.paga) };
}

// ------------------------------------------------------------------ vínculo

/**
 * No cadastro: liga a empresa nova ao parceiro do código. Empresa que já tem
 * parceiro não troca (o primeiro que trouxe é o dono da comissão), e parceiro
 * desativado não ganha cliente novo.
 */
export async function vinculaParceiro(casaId, codigo) {
  if (!codigo || !/^[A-Z0-9]{4,12}$/.test(codigo)) return false;
  const r = await consulta(
    `UPDATE casa SET parceiro_id = p.id, parceiro_desde = now()
       FROM parceiro p
      WHERE casa.id = $1 AND casa.parceiro_id IS NULL AND p.codigo = $2 AND p.ativo
      RETURNING p.id`, [casaId, codigo]);
  return r.rowCount > 0;
}

/** Pelo console: o mesmo vínculo, com o parceiro escolhido na lista. */
export async function vinculaPeloConsole(casaId, parceiroId) {
  const r = await consulta(
    `UPDATE casa SET parceiro_id = $2, parceiro_desde = now() WHERE id = $1 AND parceiro_id IS NULL
        AND EXISTS (SELECT 1 FROM parceiro WHERE id = $2) RETURNING id`, [casaId, parceiroId]);
  return r.rowCount > 0;
}

// ------------------------------------------------------------------ comissão

/**
 * Um pagamento confirmado da assinatura → a comissão dele, se a empresa tem
 * parceiro e a janela ainda não acabou. Idempotente (uma linha por pagamento).
 */
export async function comissaoDoPagamento(pagamentoId) {
  return transacao(async (c) => {
    const p = (await c.query(
      `SELECT g.id, g.casa_id, g.valor::float AS valor, g.ciclo, g.diferenca, COALESCE(g.pago_em, g.vencimento, current_date)::text AS dia,
              c.parceiro_id, c.negocio_nome, c.nome AS casa_nome, pa.percentual::float AS percentual, pa.meses
         FROM pagamento g JOIN casa c ON c.id = g.casa_id JOIN parceiro pa ON pa.id = c.parceiro_id
        WHERE g.id = $1 AND g.aplicado_em IS NOT NULL AND g.estornado_em IS NULL`, [pagamentoId])).rows[0];
    if (!p) return null;
    // uma por vez por cliente: dois avisos ao mesmo tempo não gastam a mesma vaga da janela
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`parceiro:${p.casa_id}`]);
    if ((await c.query(`SELECT 1 FROM parceiro_comissao WHERE pagamento_id = $1 AND tipo = 'comissao'`, [p.id])).rowCount) return null;
    // a janela: meses já gastos com este cliente, fora os pagamentos estornados
    const usados = Number((await c.query(
      `SELECT COALESCE(sum(k.meses), 0) AS m FROM parceiro_comissao k
        WHERE k.parceiro_id = $1 AND k.casa_id = $2 AND k.tipo = 'comissao'
          AND NOT EXISTS (SELECT 1 FROM parceiro_comissao e WHERE e.pagamento_id = k.pagamento_id AND e.tipo = 'estorno')`,
      [p.parceiro_id, p.casa_id])).rows[0].m);
    const k = calculaComissao({ valor: p.valor, ciclo: p.ciclo, diferenca: p.diferenca, percentual: p.percentual, meses: p.meses, usados });
    if (!k) return { fora: true, usados };
    const r = await c.query(
      `INSERT INTO parceiro_comissao (parceiro_id, casa_id, empresa, pagamento_id, tipo, base, percentual, valor, meses, competencia)
       VALUES ($1, $2, $3, $4, 'comissao', $5, $6, $7, $8, $9) ON CONFLICT (pagamento_id, tipo) DO NOTHING RETURNING id, valor::float AS valor`,
      [p.parceiro_id, p.casa_id, p.negocio_nome ?? p.casa_nome, p.id, k.base, p.percentual, k.valor, k.meses, p.dia]);
    return r.rows[0] ?? null;
  });
}

/**
 * Pagamento estornado ou contestado → a comissão dele volta, numa linha
 * negativa. Idempotente; pagamento sem comissão não gera nada.
 */
export async function estornaComissao(pagamentoId, hoje = null) {
  const r = await consulta(
    `INSERT INTO parceiro_comissao (parceiro_id, casa_id, empresa, pagamento_id, tipo, base, percentual, valor, meses, competencia)
     SELECT parceiro_id, casa_id, empresa, pagamento_id, 'estorno', -base, percentual, -valor, 0, COALESCE($2::date, current_date)
       FROM parceiro_comissao WHERE pagamento_id = $1 AND tipo = 'comissao' AND valor > 0
     ON CONFLICT (pagamento_id, tipo) DO NOTHING RETURNING valor::float AS valor`, [pagamentoId, hoje]);
  return r.rows[0] ?? null;
}

/**
 * O console paga: tudo o que está a pagar do parceiro vira pago (o líquido,
 * já com os estornos descontados). Devolve o valor pago. Saldo negativo (só
 * estornos) não se "paga": fica esperando a próxima comissão.
 */
export async function marcaComoPaga(parceiroId, quem) {
  return transacao(async (c) => {
    await c.query('SELECT id FROM parceiro WHERE id = $1 FOR UPDATE', [parceiroId]);
    const total = Number((await c.query(`SELECT COALESCE(sum(valor), 0) AS t FROM parceiro_comissao WHERE parceiro_id = $1 AND status = 'a_pagar'`, [parceiroId])).rows[0].t);
    if (total <= 0) return { pago: 0, nada: true, saldo: cent(total) };
    const r = await c.query(
      `UPDATE parceiro_comissao SET status = 'paga', paga_em = now(), paga_por = $2 WHERE parceiro_id = $1 AND status = 'a_pagar'`,
      [parceiroId, String(quem ?? '').slice(0, 120) || null]);
    return { pago: cent(total), linhas: r.rowCount };
  });
}

// ------------------------------------------------------------------ painel

const SITUACAO = {
  aguardando: 'Esperando o 1º pagamento', ativa: 'Pagando', atrasada: 'Pagamento atrasado', cancelada: 'Cancelou',
};

/** Tudo o que o painel do parceiro (e a ficha no console) mostra. */
export async function painelDoParceiro(parceiroId, hoje) {
  const parceiro = await parceiroPorId(parceiroId);
  if (!parceiro) return null;
  const mes = String(hoje).slice(0, 7);
  const clientes = (await consulta(
    `SELECT c.id, COALESCE(c.negocio_nome, c.nome) AS empresa, c.plano, c.plano_ate::text, c.parceiro_desde, c.parceiro_ve_contador,
            a.status AS assinatura,
            (SELECT COALESCE(sum(k.meses), 0) FROM parceiro_comissao k WHERE k.casa_id = c.id AND k.parceiro_id = $1 AND k.tipo = 'comissao'
                AND NOT EXISTS (SELECT 1 FROM parceiro_comissao e WHERE e.pagamento_id = k.pagamento_id AND e.tipo = 'estorno'))::float AS meses_usados,
            (SELECT COALESCE(sum(k.valor), 0) FROM parceiro_comissao k WHERE k.casa_id = c.id AND k.parceiro_id = $1)::float AS rendeu
       FROM casa c LEFT JOIN assinatura a ON a.casa_id = c.id
      WHERE c.parceiro_id = $1 ORDER BY c.parceiro_desde DESC NULLS LAST`, [parceiroId])).rows.map((c) => {
    const vale = PLANOS[c.plano] && (!c.plano_ate || c.plano_ate >= hoje);
    return {
      ...c,
      planoNome: vale ? PLANOS[c.plano].nome : null,
      situacao: c.assinatura ? SITUACAO[c.assinatura] ?? c.assinatura : vale ? 'Com plano' : 'Ainda não assinou',
      janelaAcabou: c.meses_usados >= parceiro.meses,
    };
  });
  const linhas = (await consulta(
    `SELECT id, empresa, tipo, base::float AS base, percentual::float AS percentual, valor::float AS valor, meses::float AS meses,
            competencia::text, status, paga_em FROM parceiro_comissao WHERE parceiro_id = $1 ORDER BY competencia DESC, criado_em DESC LIMIT 200`,
    [parceiroId])).rows;
  const totais = (await consulta(
    `SELECT COALESCE(sum(valor) FILTER (WHERE status = 'a_pagar'), 0)::float AS a_pagar,
            COALESCE(sum(valor) FILTER (WHERE status = 'paga'), 0)::float AS paga,
            COALESCE(sum(valor) FILTER (WHERE to_char(competencia, 'YYYY-MM') = $2), 0)::float AS do_mes
       FROM parceiro_comissao WHERE parceiro_id = $1`, [parceiroId, mes])).rows[0];
  return {
    parceiro, clientes, linhas, mes,
    doMes: cent(totais.do_mes), aPagar: cent(totais.a_pagar), paga: cent(totais.paga),
    pagantes: clientes.filter((c) => c.assinatura === 'ativa').length,
  };
}

// ------------------------------------------------------------------ contador

/**
 * A empresa deixa (ou não) o parceiro contador ver o Contador e impostos. Deixar
 * NÃO abre nada: vira um pedido PENDENTE ao escritório do parceiro (o escritório
 * aceita em /escritorio) com o escopo padrão (ver e pacote); tirar revoga o que
 * houver (acesso, pedido e links /c/). Quem decide é o titular, em /contador/escritorio.
 */
export async function permiteContador(casaId, sim, { pessoaId = null } = {}) {
  await consulta('UPDATE casa SET parceiro_ve_contador = $2 WHERE id = $1', [casaId, !!sim]);
  const esc = (await consulta(
    `SELECT e.id, e.codigo FROM casa c JOIN escritorio e ON e.parceiro_id = c.parceiro_id WHERE c.id = $1`, [casaId])).rows[0];
  if (!esc) return;
  if (sim) { await pedeAoEscritorio(casaId, esc.codigo, { pessoaId }); return; }
  const vivos = (await consulta(`SELECT id FROM escritorio_vinculo WHERE casa_id = $1 AND escritorio_id = $2 AND estado IN ('pendente', 'ativo', 'pausado')`, [casaId, esc.id])).rows;
  for (const { id } of vivos) await revoga(casaId, id, { pessoaId });
}

/**
 * O link /c/ de 1 dia que o parceiro contador abria por empresa. Hoje só existe
 * com VÍNCULO ATIVO (autorizado pelo titular, dentro do prazo, com o escopo ver)
 * entre o escritório do parceiro e a empresa; o painel novo é /escritorio, que
 * não usa link. Fica por compatibilidade e a rota /parceiro/…/contador/<id> já não o emite.
 */
export async function abreAcessoDeContador(parceiro, casaId) {
  if (parceiro?.tipo !== 'contador' || !parceiro.ativo) return null;
  const ok = (await consulta(
    `SELECT 1 FROM escritorio e JOIN escritorio_vinculo v ON v.escritorio_id = e.id
      WHERE e.parceiro_id = $1 AND e.situacao = 'ativo' AND v.casa_id = $2 AND v.estado = 'ativo' AND v.expira_em > now() AND 'ver' = ANY(v.escopos)`,
    [parceiro.id, casaId])).rowCount;
  if (!ok) return null;
  const token = randomBytes(32).toString('base64url');
  await consulta(`INSERT INTO acesso_contador (casa_id, token_hash, expira_em, parceiro_id) VALUES ($1, $2, now() + interval '1 day', $3)`,
    [casaId, hash(token), parceiro.id]);
  return token;
}

/** Para a página da empresa: quem é o parceiro dela e se ele vê o contador. */
export async function parceiroDaEmpresa(casaId) {
  return (await consulta(
    `SELECT p.nome, p.tipo, p.email, p.telefone, c.parceiro_desde, c.parceiro_ve_contador
       FROM casa c JOIN parceiro p ON p.id = c.parceiro_id WHERE c.id = $1`, [casaId])).rows[0] ?? null;
}
