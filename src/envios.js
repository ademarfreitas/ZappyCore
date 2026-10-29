/**
 * Quantas mensagens o WhatsApp mandou no mês, e para qual empresa.
 *
 * A Meta cobra cada resposta (desde 01/10/2026, R$ 0,035 no Brasil) e dá
 * 1.000 mensagens de serviço grátis por mês por número. Daqui sai o custo real
 * — do número e de cada empresa —, não de estimativa. `servico` = resposta
 * dentro da janela de 24 h (a que tem franquia); `modelo` = mensagem-modelo
 * (código de login), cobrada à parte.
 *
 * Um número só (26/09/2026): a distribuição entre vários números foi
 * desenhada e testada, mas não entrou — ver SETUP-META.md, seção 9.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { consulta, temBanco } from './banco.js';

export const FRANQUIA = 1000;
export const PRECO_MENSAGEM = 0.035; // R$ por mensagem de serviço no Brasil (01/10/2026)
export const PRECO_MARKETING = 0.3217; // R$ por mensagem de marketing no Brasil (01/10/2026)
const ZERO = '00000000-0000-0000-0000-000000000000';
const MES = "date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')::date";

/**
 * Quem está mandando: o envio que o Zappy faz por conta própria (resumo,
 * alerta, proposta, régua) ou a campanha paga com crédito não sai de uma
 * resposta a alguém da empresa — o telefone de quem recebe pode ser o cliente
 * da loja. O contexto diz de qual empresa é e de que tipo, sem passar
 * parâmetro por todas as funções que mandam (whatsapp.js lê daqui).
 */
export const remetente = new AsyncLocalStorage();
export const comRemetente = (casaId, tipo, fn) => remetente.run({ casaId, tipo }, fn);

/** Conta uma mensagem enviada (número, mês, empresa, tipo). Falhar aqui não derruba o envio. */
export async function contaEnvio(numeroId, telefone, tipo, casaId = null) {
  if (!numeroId || !temBanco()) return;
  await consulta(
    `INSERT INTO envio_mes (mes, numero_id, casa_id, tipo, enviadas)
     VALUES (${MES}, $1, COALESCE($5::uuid, (SELECT casa_id FROM pessoa WHERE telefone = $2 LIMIT 1), $4::uuid), $3, 1)
     ON CONFLICT (mes, numero_id, casa_id, tipo) DO UPDATE SET enviadas = envio_mes.enviadas + 1`,
    [numeroId, telefone, tipo, ZERO, casaId]);
}

// ------------------------------------------------------------ teto por empresa

/**
 * O teto do que o Zappy manda POR CONTA PRÓPRIA para cada empresa no mês (R$):
 * resumo diário, alertas, propostas dos agentes e régua de cobrança
 * automática. Passou: o que é proativo fica só no painel até o dia 1º — o dono
 * continua recebendo resposta do que pergunta. Resumo diário (~R$ 1,05/mês) e
 * alertas cabem folgados em todos; o resto do teto é da régua.
 */
export const TETO_PROATIVO = { essencial: 3, empresa: 8, pdv: 10, crm: 15 };

/**
 * Uso justo das RESPOSTAS (o que o dono e a equipe perguntam): no plano sem
 * limite de mensagens, o custo das respostas no mês não passa deste pedaço do
 * preço mensal do plano. Padrão 30% (Empresa+ R$ 199 → R$ 59,70 ≈ 1.700
 * respostas); o console muda em admin_parametro (whatsapp_uso_justo_pct).
 */
export const USO_JUSTO_PCT = 30;

/** Os preços e o uso justo do console (admin_parametro), com os padrões. Lido aqui para não importar admin.js (que importa este). */
export async function precos() {
  const p = { servico: PRECO_MENSAGEM, marketing: PRECO_MARKETING, usoJustoPct: USO_JUSTO_PCT };
  if (!temBanco()) return p;
  const r = (await consulta(`SELECT chave, valor FROM admin_parametro WHERE chave IN ('meta_preco_mensagem', 'meta_preco_marketing', 'whatsapp_uso_justo_pct')`)
    .catch(() => ({ rows: [] }))).rows;
  for (const x of r) {
    const n = Number(x.valor);
    if (!Number.isFinite(n) || n < 0) continue;
    if (x.chave === 'meta_preco_mensagem') p.servico = n;
    if (x.chave === 'meta_preco_marketing') p.marketing = n;
    if (x.chave === 'whatsapp_uso_justo_pct') p.usoJustoPct = n;
  }
  return p;
}

/** As mensagens da empresa no mês, por tipo: { servico, modelo, proativo, marketing }. */
export async function enviadasDaCasa(casaId, mes = null) {
  const z = { servico: 0, modelo: 0, proativo: 0, marketing: 0 };
  if (!temBanco() || !casaId) return z;
  const r = (await consulta(
    `SELECT tipo, SUM(enviadas)::int AS n FROM envio_mes WHERE casa_id = $1 AND mes = COALESCE($2::date, ${MES}) GROUP BY tipo`, [casaId, mes])).rows;
  for (const x of r) z[x.tipo] = x.n;
  return z;
}

/**
 * O custo de WhatsApp da empresa no mês (R$), por tipo. Conta toda mensagem
 * pelo preço cheio — a franquia de 1.000 é do número, dividido entre todas as
 * empresas, e não muda a conta de uma só. Pura.
 */
export function custoDasEnviadas(e, p = { servico: PRECO_MENSAGEM, marketing: PRECO_MARKETING }) {
  const c = (v) => Math.round(v * 100) / 100;
  const respostas = c((e.servico + e.modelo) * p.servico);
  const proativo = c(e.proativo * p.servico);
  const marketing = c(e.marketing * p.marketing);
  return { respostas, proativo, marketing, total: c(respostas + proativo + marketing) };
}

/** O teto proativo do plano (R$). Somente leitura e plano desconhecido: zero. Pura. */
export const tetoDoPlano = (plano) => (plano?.leitura ? 0 : TETO_PROATIVO[plano?.codigo] ?? 0);

/**
 * Cabe mandar mais `n` mensagens proativas este mês? { ok, usado, teto }
 * (R$). Pura sobre as enviadas.
 */
export function cabeNoTeto(e, plano, n = 1, p = { servico: PRECO_MENSAGEM }) {
  const teto = tetoDoPlano(plano);
  const usado = Math.round(e.proativo * p.servico * 100) / 100;
  return { ok: usado + n * p.servico <= teto + 1e-9, usado, teto };
}

/**
 * O envio proativo de uma empresa: embrulha { texto, modelo } (os de
 * whatsapp.js) para conferir o teto ANTES de cada mensagem e contar como
 * 'proativo' da empresa. Acima do teto não manda e devolve false; `w.bloqueado`
 * fica true para quem chamou guardar no painel em vez de tentar de novo.
 */
export function proativo(casaId, envia, plano) {
  const w = { bloqueado: false };
  const confere = async () => {
    const [e, p] = await Promise.all([enviadasDaCasa(casaId), precos()]);
    if (cabeNoTeto(e, plano, 1, p).ok) return true;
    w.bloqueado = true;
    return false;
  };
  const embrulha = (fn) => (fn ? async (...a) => ((await confere()) ? comRemetente(casaId, 'proativo', () => fn(...a)) : false) : undefined);
  w.texto = embrulha(envia?.texto);
  w.modelo = embrulha(envia?.modelo);
  return w;
}

/**
 * O uso justo das respostas no mês: { acima, custo, teto } (R$). Plano com
 * limite de mensagens (Essencial) já tem a trava dele: aqui é sempre "não".
 */
export async function usoJusto(casaId, plano, precoMensal) {
  if (!Number.isFinite(plano?.limites?.whatsapp ?? Infinity) || !precoMensal) return { acima: false };
  const [e, p] = await Promise.all([enviadasDaCasa(casaId), precos()]);
  const custo = Math.round((e.servico + e.modelo) * p.servico * 100) / 100;
  const teto = Math.round(precoMensal * (p.usoJustoPct / 100) * 100) / 100;
  return { acima: p.usoJustoPct > 0 && custo >= teto, custo, teto };
}

/** O mês do número: mensagens de serviço, modelos, quanto sobra da franquia e o custo até agora. */
export async function usoDoMes(mes = null) {
  if (!temBanco()) return { servico: 0, modelo: 0, proativo: 0, marketing: 0, sobra: FRANQUIA, custo: 0 };
  const r = (await consulta(
    `SELECT COALESCE(SUM(enviadas) FILTER (WHERE tipo = 'servico'), 0) AS servico,
            COALESCE(SUM(enviadas) FILTER (WHERE tipo = 'modelo'), 0) AS modelo,
            COALESCE(SUM(enviadas) FILTER (WHERE tipo = 'proativo'), 0) AS proativo,
            COALESCE(SUM(enviadas) FILTER (WHERE tipo = 'marketing'), 0) AS marketing
       FROM envio_mes WHERE mes = COALESCE($1::date, ${MES})`, [mes])).rows[0];
  const servico = Number(r.servico), modelo = Number(r.modelo), proativo = Number(r.proativo), marketing = Number(r.marketing);
  // o proativo conta inteiro (parte sai como modelo, sempre cobrado); o marketing tem preço próprio
  return {
    servico, modelo, proativo, marketing, sobra: Math.max(0, FRANQUIA - servico),
    custo: Math.round(((Math.max(0, servico - FRANQUIA) + modelo + proativo) * PRECO_MENSAGEM + marketing * PRECO_MARKETING) * 100) / 100,
  };
}

/** Mensagens de cada empresa no mês — a base do custo de WhatsApp por cliente. */
export async function envioPorEmpresa(mes = null) {
  if (!temBanco()) return [];
  return (await consulta(
    `SELECT e.casa_id, c.negocio_nome AS empresa,
            SUM(e.enviadas) FILTER (WHERE e.tipo = 'servico') AS servico,
            SUM(e.enviadas) FILTER (WHERE e.tipo = 'modelo') AS modelo,
            SUM(e.enviadas) FILTER (WHERE e.tipo = 'proativo') AS proativo,
            SUM(e.enviadas) FILTER (WHERE e.tipo = 'marketing') AS marketing
       FROM envio_mes e LEFT JOIN casa c ON c.id = e.casa_id
      WHERE e.mes = COALESCE($1::date, ${MES})
      GROUP BY 1, 2 ORDER BY 3 DESC NULLS LAST`, [mes])).rows
    .map((x) => ({ casaId: x.casa_id === ZERO ? null : x.casa_id, empresa: x.empresa ?? '(cadastrando)',
      servico: Number(x.servico ?? 0), modelo: Number(x.modelo ?? 0), proativo: Number(x.proativo ?? 0), marketing: Number(x.marketing ?? 0) }));
}
