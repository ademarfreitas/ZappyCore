/**
 * Régua de cobrança: o Zappy lembra os clientes da empresa das contas a
 * receber, pelo WhatsApp, em dias marcados em relação ao vencimento.
 *
 * Até aqui a cobrança era só manual: a tela montava a mensagem e o dono
 * apertava enviar (servidor.js → cobrarWeb). Quem tem 40 clientes no fiado
 * esquece de cobrar metade — e conta que ninguém lembra é a que atrasa mais.
 *
 * Regras:
 *   · desligada por padrão; liga quem tem a permissão "empresa";
 *   · etapas padrão D-3 (lembrete), no dia, D+3 e D+7 (dias em relação ao
 *     vencimento); cada (conta, etapa) sai UMA vez — regua_envio tem UNIQUE
 *     (movimento_id, etapa), e a linha é gravada ANTES do envio;
 *   · as contas do mesmo cliente que caem no mesmo dia vão numa mensagem só
 *     (o "grupo"), como na cobrança manual;
 *   · conta paga ou cancelada sai da régua sozinha: só entra o que está
 *     pendente na hora de montar e de enviar;
 *   · parcela da maquininha (auto_liquida) não é dívida do cliente, é a
 *     operadora pagando a loja: fica de fora;
 *   · cliente que respondeu SAIR (descadastrado_em) fica de fora — de tudo:
 *     régua e campanhas do CRM;
 *   · horário comercial (segunda a sábado, das 9h às 19h de Brasília);
 *   · conta somente leitura (sem plano pago) não cobra ninguém.
 *
 * Dois modos:
 *   · "aprovar" (padrão): a régua monta a lista e o dono aprova em
 *     /cobranca/regua — pelo Zappy ou abrindo no WhatsApp dele (wa.me);
 *   · "automatico": sai sozinho, pelo número do Zappy.
 *
 * Por que a mensagem-modelo: o cliente da empresa nunca escreveu para o número
 * do Zappy, então está fora da janela de 24 h da Meta, e fora dela só passa
 * mensagem-modelo aprovada (WHATSAPP_MODELO_COBRANCA). Sem o modelo, mandar
 * texto livre seria cobrança que "saiu" e nunca chegou; por isso, sem ele, o
 * modo automático cai para a lista de aprovação, com o botão do wa.me.
 * Texto do modelo sugerido em COBRANCA.md.
 */
import { randomUUID } from 'node:crypto';
import { consulta, transacao } from '../banco.js';
import { oQueEDaConta } from '../consultas.js';
import { textoCobranca, prazoDaCobranca, reais } from '../negocio.js';
import { chavePix, ROTULO_CHAVE } from '../pix.js';
import { paraWhats, nacional, variacoes } from '../telefone.js';
import { planoDaCasa } from '../assinatura.js';
import { pode, podeLancar } from '../planos.js';
import { proativo } from '../envios.js';

export const ETAPAS_PADRAO = [-3, 0, 3, 7];
/** Todas as que o dono pode marcar na tela. */
export const ETAPAS_POSSIVEIS = [-5, -3, -1, 0, 1, 3, 5, 7, 10, 15, 30];
/**
 * Folga: a etapa que não saiu no dia (servidor fora, domingo) ainda sai até
 * 2 dias depois. Mais que isso e a mensagem vira outra coisa: "vence em 3
 * dias" chegando depois do vencimento.
 */
export const FOLGA = 2;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const diaMs = 86400000;
const dias = (a, b) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / diaMs);

export function nomeDaEtapa(e) {
  if (e < 0) return `${-e} ${e === -1 ? 'dia' : 'dias'} antes`;
  if (e === 0) return 'no dia';
  return `${e} ${e === 1 ? 'dia' : 'dias'} depois`;
}

/** A configuração guardada em casa.regua_cobranca, com os padrões. Pura. */
export function configDaRegua(bruto) {
  const b = bruto && typeof bruto === 'object' ? bruto : {};
  const etapas = Array.isArray(b.etapas)
    ? [...new Set(b.etapas.map(Number).filter((e) => ETAPAS_POSSIVEIS.includes(e)))].sort((x, y) => x - y)
    : ETAPAS_PADRAO;
  return {
    ligada: b.ligada === true,
    modo: b.modo === 'automatico' ? 'automatico' : 'aprovar',
    etapas: etapas.length ? etapas : ETAPAS_PADRAO,
  };
}

/** O formulário da tela (URLSearchParams) → a configuração. Pura. */
export function configDoFormulario(f) {
  const etapas = f.getAll('etapa').map(Number).filter((e) => ETAPAS_POSSIVEIS.includes(e));
  return configDaRegua({ ligada: f.get('ligada') === '1', modo: f.get('modo'), etapas: etapas.length ? etapas : ETAPAS_PADRAO });
}

export async function salvaConfig(casaId, cfg) {
  await consulta('UPDATE casa SET regua_cobranca = $2 WHERE id = $1', [casaId, JSON.stringify(configDaRegua(cfg))]);
}

export async function configDaCasa(casaId) {
  return configDaRegua((await consulta('SELECT regua_cobranca FROM casa WHERE id = $1', [casaId])).rows[0]?.regua_cobranca);
}

/**
 * A etapa que vale hoje para uma conta, ou null. `atraso` = hoje − vencimento
 * (negativo antes de vencer); `feitas` = etapas que já saíram (ou foram
 * descartadas) para essa conta. Vale a etapa mais recente dentro da folga que
 * ainda não saiu — duas etapas atrasadas viram uma mensagem, não duas. Pura.
 */
export function etapaDeHoje(atraso, etapas, feitas = []) {
  const ja = new Set(feitas.map(Number));
  const cabe = etapas.filter((e) => e <= atraso && atraso - e <= FOLGA && !ja.has(e));
  if (!cabe.length) return null;
  const e = Math.max(...cabe);
  // já saiu uma etapa MAIS NOVA que esta (o dono aprovou antes): não volta atrás
  return [...ja].some((x) => x > e) ? null : e;
}

/** Segunda a sábado, das 9h às 19h em Brasília. `agora` = Date. Pura. */
export function horaComercial(agora = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', weekday: 'short', hour: 'numeric', hour12: false })
    .formatToParts(agora).map((x) => [x.type, x.value]));
  const h = Number(p.hour) % 24;
  return p.weekday !== 'Sun' && h >= 9 && h < 19;
}

/** "CNPJ 11222333000181" — a chave como o cliente cola no app do banco. Pura. */
export function pixDaEmpresa(pixChave) {
  const c = chavePix(pixChave);
  return c ? `${ROTULO_CHAVE[c.tipo]} ${c.chave}` : null;
}

/**
 * O texto da cobrança da régua, o mesmo da cobrança manual (textoCobranca),
 * com o Pix da empresa. Quando sai pelo número do Zappy, o fecho muda: a
 * resposta cai no Zappy e não com o dono, então não pede o comprovante, e diz
 * como parar de receber. Pura.
 */
export function textoDaRegua({ cliente, negocio, itens, pix = null, peloZappy = false }) {
  const fecho = peloZappy
    ? `Se já pagou, pode desconsiderar esta mensagem.\n\nAgradecemos,\n${negocio}\n\n_Para não receber mais cobranças por este número, responda SAIR._`
    : null;
  return textoCobranca({ cliente, valor: itens[0]?.valor, vencimento: itens[0]?.vencimento, diasAtraso: itens[0]?.diasAtraso, negocio, itens, pix, fecho });
}

/**
 * Os parâmetros da mensagem-modelo (Meta): {{1}} primeiro nome, {{2}} empresa,
 * {{3}} valor, {{4}} prazo, {{5}} como pagar. Parâmetro vazio a Meta recusa,
 * por isso o {{5}} sempre tem texto. Pura.
 */
export function parametrosDoModelo({ cliente, negocio, itens, pix = null }) {
  const total = itens.reduce((s, x) => s + Number(x.valor), 0);
  const primeira = itens[0];
  const prazo = itens.length > 1
    ? `${itens.length} contas, a mais antiga ${prazoDaCobranca(primeira.vencimento, primeira.diasAtraso, primeira.diasAteVencer)}`
    : prazoDaCobranca(primeira.vencimento, primeira.diasAtraso, primeira.diasAteVencer);
  return [
    String(cliente).split(' ')[0] || 'tudo bem',
    negocio,
    reais(Math.round(total * 100) / 100),
    prazo,
    pix ? `Para pagar por Pix, a chave é ${pix}.` : 'Qualquer dúvida, é só responder.',
  ];
}

// ------------------------------------------------------------------ banco

/** As colunas da conta que a mensagem usa (o mesmo que paraCobrar lê). */
const COLUNAS_DA_CONTA = `
  m.id AS movimento_id, m.cliente_id, cl.nome AS cliente, cl.telefone,
  (m.valor - m.valor_baixado)::float AS aberto, m.data_caixa::text AS vencimento,
  m.parcela_n, m.parcela_total, m.descricao_cifrada, m.descricao_chave,
  v.numero AS venda, v.data::text AS data_venda,
  (SELECT string_agg(CASE WHEN vi.descricao = 'Venda' THEN NULL
                          ELSE trim(to_char(vi.quantidade, 'FM999999990.###')) || ' ' || vi.descricao END, ', ')
     FROM venda_item vi WHERE vi.venda_id = m.venda_id) AS itens`;
/** A conta que ainda se cobra: em aberto, de cliente, fora da maquininha e de quem não pediu para sair. */
const CONTA_EM_ABERTO = `m.tipo = 'entrada' AND m.bolso = 'negocio' AND m.situacao = 'pendente' AND m.cancelado_em IS NULL
  AND m.valor > m.valor_baixado AND m.auto_liquida IS NOT TRUE AND cl.descadastrado_em IS NULL`;

const item = (x, hoje) => {
  const atraso = dias(hoje, x.vencimento);
  return {
    movimentoId: x.movimento_id, valor: Math.round(Number(x.aberto) * 100) / 100, vencimento: x.vencimento,
    diasAtraso: Math.max(0, atraso), diasAteVencer: Math.max(0, -atraso), oQueE: oQueEDaConta(x),
  };
};

/** A empresa como a régua precisa: nome, Pix e configuração. */
async function empresa(casaId) {
  const c = (await consulta('SELECT COALESCE(negocio_nome, nome) AS negocio, pix_chave, regua_cobranca FROM casa WHERE id = $1', [casaId])).rows[0];
  return c ? { negocio: c.negocio, pix: pixDaEmpresa(c.pix_chave), cfg: configDaRegua(c.regua_cobranca) } : null;
}

/**
 * Monta a régua de hoje de uma empresa: grava uma linha por (conta, etapa) e
 * devolve os grupos (um por cliente). `auto` = sai já pelo Zappy (a linha nasce
 * "enviado" e é apagada se o envio falhar, como em lembretes.js); senão nasce
 * "aguardando" e vai para a lista do dono.
 */
export async function montaRegua(casaId, hoje, { modelo = null } = {}) {
  const emp = await empresa(casaId);
  if (!emp?.cfg.ligada) return { grupos: [], emp };
  const { etapas, modo } = emp.cfg;
  const auto = modo === 'automatico' && !!modelo;
  const r = await consulta(
    `SELECT ${COLUNAS_DA_CONTA},
            COALESCE((SELECT array_agg(e.etapa) FROM regua_envio e WHERE e.movimento_id = m.id), '{}') AS feitas
       FROM movimento m
       JOIN cliente cl ON cl.id = m.cliente_id AND cl.casa_id = m.casa_id
       LEFT JOIN venda v ON v.id = m.venda_id
      WHERE m.casa_id = $1 AND ${CONTA_EM_ABERTO} AND cl.telefone IS NOT NULL
        AND m.data_caixa BETWEEN $2::date - $4::int AND $2::date - $3::int
      ORDER BY m.data_caixa, m.criado_em`,
    [casaId, hoje, Math.min(...etapas), Math.max(...etapas) + FOLGA]);

  const porCliente = new Map();
  for (const x of r.rows) {
    const telefone = paraWhats(x.telefone);
    if (!telefone) continue;
    const etapa = etapaDeHoje(dias(hoje, x.vencimento), etapas, x.feitas);
    if (etapa === null) continue;
    const g = porCliente.get(x.cliente_id) ?? { clienteId: x.cliente_id, cliente: x.cliente, telefone, contas: [] };
    g.contas.push({ ...item(x, hoje), etapa });
    porCliente.set(x.cliente_id, g);
  }

  const grupos = [];
  for (const g of porCliente.values()) {
    const grupo = randomUUID();
    const gravadas = await transacao(async (c) => {
      const ok = [];
      for (const k of g.contas) {
        const n = (await c.query(
          `INSERT INTO regua_envio (casa_id, movimento_id, cliente_id, grupo, etapa, telefone, status, canal, enviado_em)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (movimento_id, etapa) DO NOTHING RETURNING movimento_id`,
          [casaId, k.movimentoId, g.clienteId, grupo, k.etapa, g.telefone, auto ? 'enviado' : 'aguardando',
            auto ? 'automatico' : null, auto ? new Date() : null])).rowCount;
        if (n) ok.push(k);
      }
      // a lista do dono mostra só a cobrança mais nova de cada cliente: a
      // anterior que ele não aprovou fica velha (o valor e o prazo mudaram)
      if (ok.length) {
        await c.query(`UPDATE regua_envio SET status = 'descartado' WHERE casa_id = $1 AND cliente_id = $2 AND status = 'aguardando' AND grupo <> $3`,
          [casaId, g.clienteId, grupo]);
      }
      return ok;
    });
    if (gravadas.length) grupos.push({ grupo, clienteId: g.clienteId, cliente: g.cliente, telefone: g.telefone, itens: gravadas, auto });
  }
  return { grupos, emp };
}

/** Manda um grupo pela mensagem-modelo. Devolve true se a Meta aceitou. */
async function mandaPeloZappy(envia, modelo, g, emp) {
  try {
    return !!(await envia.modelo(g.telefone, modelo, parametrosDoModelo({ cliente: g.cliente, negocio: emp.negocio, itens: g.itens, pix: emp.pix })));
  } catch { return false; }
}

/**
 * A régua do dia de todas as empresas que ligaram. `envia` = { modelo(para,
 * nome, params) }; `avisa(casaId, texto)` manda ao dono o aviso de que há
 * cobranças para aprovar (uma vez por dia). Devolve as contagens.
 */
export async function rodaRegua(hoje, envia, { agora = new Date(), modelo = process.env.WHATSAPP_MODELO_COBRANCA || null, avisa = null, appUrl = '' } = {}) {
  if (!horaComercial(agora)) return { fora: true, enviadas: 0, aguardando: 0, falharam: 0 };
  const casas = (await consulta(`SELECT id FROM casa WHERE (regua_cobranca->>'ligada')::boolean IS TRUE`)).rows;
  let enviadas = 0, aguardando = 0, falharam = 0;
  for (const { id } of casas) {
    const plano = await planoDaCasa(id, hoje);
    if (!podeLancar(plano) || !pode(plano, 'inadimplencia')) continue;
    const { grupos, emp } = await montaRegua(id, hoje, { modelo });
    // o envio automático é proativo: conta no teto de WhatsApp da empresa (envios.js)
    const env = proativo(id, envia, plano);
    let novasNaLista = 0;
    for (const g of grupos) {
      if (!g.auto) { novasNaLista++; continue; }
      if (await mandaPeloZappy(env, modelo, g, emp)) enviadas++;
      else if (env.bloqueado) {
        // passou do teto do mês: vai para a lista do dono (ele pode mandar pelo WhatsApp dele, sem custo)
        await consulta(`UPDATE regua_envio SET status = 'aguardando', canal = NULL, enviado_em = NULL WHERE grupo = $1`, [g.grupo]);
        novasNaLista++;
      } else {
        // não saiu: apaga para tentar de novo na próxima rodada (a etapa não "gastou")
        falharam++;
        await consulta('DELETE FROM regua_envio WHERE grupo = $1', [g.grupo]);
      }
    }
    aguardando += novasNaLista;
    if (novasNaLista && avisa) {
      const novo = (await consulta('INSERT INTO regua_aviso (casa_id, dia) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING casa_id', [id, hoje])).rowCount;
      if (novo) {
        const n = (await listaParaAprovar(id, hoje)).length;
        if (n) await avisa(id, `Cobrança automática: ${n} ${n === 1 ? 'cliente está' : 'clientes estão'} com a mensagem pronta para você aprovar.\n\n${appUrl}/cobranca/regua`).catch(() => {});
      }
    }
  }
  return { enviadas, aguardando, falharam };
}

/**
 * A lista do dono: os grupos "aguardando" com alguma conta ainda em aberto,
 * cada um com o texto pronto (para conferir antes de aprovar).
 */
export async function listaParaAprovar(casaId, hoje) {
  const emp = await empresa(casaId);
  const r = await consulta(
    `SELECT e.grupo, e.etapa, e.criado_em, ${COLUNAS_DA_CONTA}
       FROM regua_envio e
       JOIN movimento m ON m.id = e.movimento_id
       JOIN cliente cl ON cl.id = m.cliente_id
       LEFT JOIN venda v ON v.id = m.venda_id
      WHERE e.casa_id = $1 AND e.status = 'aguardando' AND ${CONTA_EM_ABERTO}
      ORDER BY e.criado_em, m.data_caixa`, [casaId]);
  const grupos = new Map();
  for (const x of r.rows) {
    const g = grupos.get(x.grupo) ?? { grupo: x.grupo, clienteId: x.cliente_id, cliente: x.cliente, telefone: paraWhats(x.telefone), etapa: x.etapa, criadoEm: x.criado_em, itens: [] };
    g.itens.push(item(x, hoje));
    g.etapa = Math.max(g.etapa, x.etapa);
    grupos.set(x.grupo, g);
  }
  return [...grupos.values()].map((g) => ({
    ...g,
    total: Math.round(g.itens.reduce((s, x) => s + x.valor, 0) * 100) / 100,
    texto: textoDaRegua({ cliente: g.cliente, negocio: emp.negocio, itens: g.itens, pix: emp.pix, peloZappy: true }),
  }));
}

/**
 * O dono decidiu um grupo da lista: `canal` = 'aprovado' (sai pelo Zappy,
 * precisa do modelo), 'link' (abre no WhatsApp dele: devolve o wa.me com o
 * texto de sempre) ou null (descartar). A linha é reservada antes do envio
 * (UPDATE … WHERE status = 'aguardando'): dois cliques não mandam duas vezes.
 */
export async function decideGrupo(casaId, grupo, canal, hoje, { envia = null, modelo = process.env.WHATSAPP_MODELO_COBRANCA || null } = {}) {
  if (!UUID.test(String(grupo))) return { erro: 'Cobrança não encontrada.' };
  const g = (await listaParaAprovar(casaId, hoje)).find((x) => x.grupo === grupo);
  if (!g) {
    // nada em aberto: a conta foi paga (ou alguém já decidiu) — limpa o que sobrou
    await consulta(`UPDATE regua_envio SET status = 'descartado' WHERE casa_id = $1 AND grupo = $2 AND status = 'aguardando'`, [casaId, grupo]);
    return { erro: 'Essa cobrança não está mais na lista: a conta foi paga ou ela já foi decidida.' };
  }
  if (canal === null) {
    await consulta(`UPDATE regua_envio SET status = 'descartado' WHERE casa_id = $1 AND grupo = $2 AND status = 'aguardando'`, [casaId, grupo]);
    return { ok: true, descartado: true, g };
  }
  if (canal === 'aprovado' && !modelo) return { erro: 'O envio pelo Zappy ainda não está ligado. Use "Abrir no meu WhatsApp".' };
  if (canal === 'link' && !g.telefone) return { erro: 'O cliente está sem telefone válido.' };
  // só as contas ainda em aberto vão; as pagas no meio do caminho são descartadas
  const abertas = g.itens.map((x) => x.movimentoId);
  await consulta(`UPDATE regua_envio SET status = 'descartado' WHERE casa_id = $1 AND grupo = $2 AND status = 'aguardando' AND NOT (movimento_id = ANY($3::uuid[]))`, [casaId, grupo, abertas]);
  const reservadas = (await consulta(
    `UPDATE regua_envio SET status = 'enviado', canal = $3, enviado_em = now() WHERE casa_id = $1 AND grupo = $2 AND status = 'aguardando' RETURNING id`,
    [casaId, grupo, canal])).rowCount;
  if (!reservadas) return { erro: 'Essa cobrança já foi decidida.' };
  if (canal === 'link') {
    const emp = await empresa(casaId);
    const texto = textoDaRegua({ cliente: g.cliente, negocio: emp.negocio, itens: g.itens, pix: emp.pix, peloZappy: false });
    return { ok: true, g, link: `https://wa.me/${g.telefone}?text=${encodeURIComponent(texto)}` };
  }
  const emp = await empresa(casaId);
  // aprovada pelo dono, mas a mensagem sai pelo número do Zappy: conta no teto do mês (envios.js)
  const env = proativo(casaId, envia, await planoDaCasa(casaId, hoje));
  if (await mandaPeloZappy(env, modelo, g, emp)) return { ok: true, g };
  await consulta(`UPDATE regua_envio SET status = 'aguardando', canal = NULL, enviado_em = NULL WHERE casa_id = $1 AND grupo = $2`, [casaId, grupo]);
  if (env.bloqueado) return { erro: 'As mensagens pelo número do Zappy deste mês acabaram. Use "Abrir no meu WhatsApp": sai pelo seu número, sem custo.', teto: true };
  return { erro: 'O WhatsApp não aceitou a mensagem agora. Tente de novo daqui a pouco.' };
}

/** As últimas cobranças que saíram (para a tela). */
export async function historicoDaRegua(casaId, limite = 30) {
  return (await consulta(
    `SELECT e.grupo, min(cl.nome) AS cliente, max(e.etapa) AS etapa, min(e.canal) AS canal, max(e.enviado_em) AS enviado_em,
            count(*)::int AS contas, bool_or(cl.descadastrado_em IS NOT NULL) AS saiu
       FROM regua_envio e JOIN cliente cl ON cl.id = e.cliente_id
      WHERE e.casa_id = $1 AND e.status = 'enviado'
      GROUP BY e.grupo ORDER BY max(e.enviado_em) DESC LIMIT $2`, [casaId, limite])).rows;
}

/** Quantos clientes da empresa pediram para sair (para a tela). */
export async function descadastrados(casaId) {
  return (await consulta(
    `SELECT id, nome, descadastrado_em, descadastro_origem FROM cliente WHERE casa_id = $1 AND descadastrado_em IS NOT NULL ORDER BY descadastrado_em DESC LIMIT 100`,
    [casaId])).rows;
}

// ------------------------------------------------------------------ SAIR

/** "SAIR", "sair.", "Sair!" — e só isso: "quero sair da conta" é outro pedido (titular.js). Pura. */
export function ehSair(texto) {
  const t = String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[.!*_\s]+/g, ' ').trim();
  return t === 'sair';
}

/** As formas do mesmo número (com e sem o 9, com o 55) que a régua pode ter gravado. Pura. */
export function formasDoNumero(de) {
  const so = String(de ?? '').replace(/\D/g, '');
  const n = nacional(so);
  return [...new Set([so, ...(n ? variacoes(n).map((v) => `55${v}`) : [])])];
}

/**
 * O cliente respondeu SAIR para o número do Zappy: para de receber cobrança
 * e campanha de toda empresa que o cobrou por aqui. Devolve o nome das
 * empresas (vazio = esse número nunca recebeu cobrança do Zappy, e o SAIR é
 * de outra conversa).
 */
export async function descadastraPorTelefone(de) {
  const formas = formasDoNumero(de);
  // a cobrança e a campanha paga com crédito (creditos.js) saem pelo número do Zappy
  const r = (await consulta(
    `SELECT e.cliente_id, e.casa_id FROM regua_envio e
      WHERE e.telefone = ANY($1) AND e.canal IN ('automatico', 'aprovado')
     UNION
     SELECT c.cliente_id, c.casa_id FROM campanha_envio c
      WHERE c.telefone = ANY($1) AND c.canal = 'zappy'`, [formas])).rows;
  if (!r.length) return [];
  const ids = r.map((x) => x.cliente_id);
  await consulta(`UPDATE cliente SET descadastrado_em = now(), descadastro_origem = 'whatsapp' WHERE id = ANY($1::uuid[]) AND descadastrado_em IS NULL`, [ids]);
  await consulta(`UPDATE regua_envio SET status = 'descartado' WHERE cliente_id = ANY($1::uuid[]) AND status = 'aguardando'`, [ids]);
  return (await consulta('SELECT DISTINCT COALESCE(negocio_nome, nome) AS n FROM casa WHERE id = ANY($1::uuid[]) ORDER BY 1', [r.map((x) => x.casa_id)])).rows.map((x) => x.n);
}

/** A resposta ao SAIR. Pura. */
export function textoDoDescadastro(empresas) {
  const quem = empresas.length === 1 ? `da *${empresas[0]}*` : `de ${empresas.map((e) => `*${e}*`).join(', ')}`;
  return `Pronto. Você não vai mais receber cobranças nem ofertas ${quem} por este número.\n\n` +
    'Se tiver alguma conta em aberto, ela continua valendo: é só falar direto com a loja.';
}
