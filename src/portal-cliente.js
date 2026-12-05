/**
 * Portal do Cliente (Self-Service)
 *
 * Permite que clientes acessem seu histórico de compras, saldo pendente
 * e paguem contas online via link seguro.
 *
 * Fluxo: dono gera link → cliente acessa /cliente/<token> → vê histórico/saldo → paga online
 * Segurança: token único por cliente, acesso contado, revogável pelo dono.
 */
import { randomBytes } from 'node:crypto';
import { consulta, transacao } from './banco.js';
import { audita } from './auditoria.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;

/** Gera token seguro para acesso ao portal do cliente. */
export function geraTokenPortal() {
 return randomBytes(24).toString('base64url');
}

/** Cria ou reativa um token de portal para um cliente. */
export async function criaTokenPortal(casaId, pessoaId, { pessoaIdDono = null } = {}) {
 if (!pessoaId) return { ok: false, erro: 'pessoa_id é obrigatório.' };

 // Verifica se cliente existe
 const cliente = (await consulta(
 'SELECT id, nome FROM pessoa WHERE id = $1 AND casa_id = $2', [pessoaId, casaId])).rows[0];
 if (!cliente) return { ok: false, erro: 'Cliente não encontrado.' };

 // Upsert: cria novo ou reativa existente
 const token = geraTokenPortal();
 await consulta(
 `INSERT INTO portal_cliente_token (casa_id, pessoa_id, token)
 VALUES ($1, $2, $3)
 ON CONFLICT (casa_id, pessoa_id) DO UPDATE SET
 token = $3, ativo = true, criado_em = now(), ultimo_acesso_em = NULL, acessos = 0`,
 [casaId, pessoaId, token]);

 await audita(casaId, { pessoaId: pessoaIdDono, entidade: 'portal_cliente', acao: 'criou_token', depois: { pessoa_id: pessoaId, nome: cliente.nome } });
 return { ok: true, token, nome: cliente.nome };
}

/** Revoga o token de portal de um cliente. */
export async function revogaTokenPortal(casaId, pessoaId, { pessoaIdDono = null } = {}) {
 await consulta(
 'UPDATE portal_cliente_token SET ativo = false WHERE casa_id = $1 AND pessoa_id = $2',
 [casaId, pessoaId]);
 await audita(casaId, { pessoaId: pessoaIdDono, entidade: 'portal_cliente', acao: 'revogou_token', depois: { pessoa_id: pessoaId } });
 return { ok: true };
}

/** Valida token e retorna dados do cliente + registra acesso. */
export async function validaTokenPortal(token) {
 if (!token || typeof token !== 'string') return { ok: false, erro: 'Token inválido.' };

 const pct = (await consulta(
 `SELECT pct.casa_id, pct.pessoa_id, p.nome, p.telefone, p.email,
 pct.acessos, pct.ultimo_acesso_em
 FROM portal_cliente_token pct
 JOIN pessoa p ON p.id = pct.pessoa_id
 WHERE pct.token = $1 AND pct.ativo`, [token])).rows[0];

 if (!pct) return { ok: false, erro: 'Link expirado ou inválido.' };

 // Registra acesso (não bloqueia se falhar)
 await consulta(
 'UPDATE portal_cliente_token SET acessos = acessos + 1, ultimo_acesso_em = now() WHERE token = $1',
 [token]).catch(() => {});

 return {
 ok: true,
 casa_id: pct.casa_id,
 pessoa_id: pct.pessoa_id,
 nome: pct.nome,
 telefone: pct.telefone,
 email: pct.email,
 };
}

/** Dados completos do portal: resumo, histórico de compras, contas pendentes. */
export async function dadosDoPortal(casaId, pessoaId) {
 // Resumo
 const resumo = (await consulta(
 `SELECT
 COUNT(DISTINCT v.id)::int AS total_compras,
 COALESCE(SUM(v.total), 0)::float AS total_gasto,
 MAX(v.data)::text AS ultima_compra,
 COALESCE(AVG(v.total), 0)::float AS ticket_medio
 FROM venda v
 WHERE v.cliente_id = $1 AND v.casa_id = $2 AND v.status = 'confirmada'`,
 [pessoaId, casaId])).rows[0];

 // Contas pendentes
 const pendentes = (await consulta(
 `SELECT m.id, m.valor::float, m.data_vencimento::text, m.descricao, m.categoria,
 EXTRACT(EPOCH FROM (m.data_vencimento::date - CURRENT_DATE)) / 86400 AS dias_atraso
 FROM movimento m
 WHERE m.pessoa_id = $1 AND m.casa_id = $2
 AND m.tipo = 'entrada' AND m.situacao = 'pendente' AND m.cancelado_em IS NULL
 ORDER BY m.data_vencimento ASC`,
 [pessoaId, casaId])).rows;

 const saldoPendente = pendentes.reduce((s, p) => s + p.valor, 0);
 const atrasados = pendentes.filter((p) => Number(p.dias_atraso) < 0);

 // Histórico de compras (últimas 50)
 const historico = (await consulta(
 `SELECT v.id, v.data::text, v.total::float, v.status,
 COUNT(vi.id)::int AS itens,
 COALESCE(STRING_AGG(DISTINCT p.nome, ', ' ORDER BY p.nome), '') AS produtos
 FROM venda v
 LEFT JOIN venda_item vi ON vi.venda_id = v.id
 LEFT JOIN produto p ON p.id = vi.produto_id
 WHERE v.cliente_id = $1 AND v.casa_id = $2 AND v.status = 'confirmada'
 GROUP BY v.id, v.data, v.total, v.status
 ORDER BY v.data DESC LIMIT 50`,
 [pessoaId, casaId])).rows;

 return {
 resumo: {
 total_compras: resumo.total_compras || 0,
 total_gasto: cent(resumo.total_gasto),
 ultima_compra: resumo.ultima_compra,
 ticket_medio: cent(resumo.ticket_medio),
 },
 saldo_pendente: cent(saldoPendente),
 contas_pendentes: pendentes.map((p) => ({
 ...p,
 valor: cent(p.valor),
 dias_atraso: Math.round(Number(p.dias_atraso)),
 atrasado: Number(p.dias_atraso) < 0,
 })),
 contas_atrasadas: atrasados.length,
 historico: historico.map((h) => ({
 ...h,
 total: cent(h.total),
 data_formatada: h.data ? h.data.split('-').reverse().join('/') : '',
 })),
 };
}

/** Lista todos os tokens ativos da empresa (para o painel do dono). */
export async function listaTokensPortal(casaId) {
 return (await consulta(
 `SELECT pct.pessoa_id, p.nome, p.telefone, pct.token,
 pct.criado_em::text, pct.ultimo_acesso_em::text, pct.acessos, pct.ativo
 FROM portal_cliente_token pct
 JOIN pessoa p ON p.id = pct.pessoa_id
 WHERE pct.casa_id = $1
 ORDER BY pct.criado_em DESC`, [casaId])).rows;
}

/** Texto formatado para WhatsApp com link do portal. */
export function textoDoLinkPortal(nome, url) {
 return `Olá ${nome}! 👋\n\nAcesse seu portal exclusivo para ver seu histórico de compras, saldo e pagar contas online:\n\n${url}\n\nQualquer dúvida, é só responder esta mensagem.`;
}