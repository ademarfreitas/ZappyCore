/**
 * AI Copilot — Ferramentas de Ação (escrita com confirmação)
 *
 * Extende o analista com ferramentas que EXECUTAM ações no sistema,
 * não apenas leem dados. Cada ação requer confirmação explícita do dono.
 *
 * Fluxo: analista propõe → dono confirma ("sim" / ajusta) → ferramenta executa
 * Segurança: filtradas por perfil (só dono/gerente), auditadas via audita(),
 * limite diário configurável.
 *
 * Ações disponíveis:
 * - criar_cobranca: cria conta a receber para cliente inadimplente
 * - ajustar_preco: atualiza preço de produto
 * - enviar_campanha: cria campanha de re-engajamento
 * - aprovar_desconto: registra aprovação de desconto fora da alçada
 * - criar_orcamento: gera orçamento/proposta para cliente
 */
import { consulta, transacao } from '../banco.js';
import { audita } from '../auditoria.js';
import { validaCampanha, criaCampanha } from '../crm/campanhas.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;

/** Limite diário de ações automáticas por empresa (configurável). */
const LIMITE_ACOES_DIARIO = 20;

/** Verifica se a empresa ainda tem quota de ações hoje. */
async function verificaLimiteAcoes(casaId) {
 const hoje = new Date().toISOString().slice(0, 10);
 const r = (await consulta(
 `SELECT COUNT(*)::int AS n FROM auditoria
 WHERE casa_id = $1 AND acao LIKE 'copilot_%' AND criado_em::date = $2`, [casaId, hoje])).rows[0];
 return { ok: (r.n || 0) < LIMITE_ACOES_DIARIO, usadas: r.n || 0, limite: LIMITE_ACOES_DIARIO };
}

/**
 * Cria cobrança (conta a receber) para cliente inadimplente.
 * @param {string} casaId
 * @param {object} params - { cliente_id, valor, vencimento, descricao }
 * @param {object} ctx - { pessoaId, acesso }
 */
export async function acaoCriarCobranca(casaId, params, ctx = {}) {
 if (!params.cliente_id || !params.valor || params.valor <= 0) return { ok: false, erro: 'cliente_id e valor são obrigatórios.' };
 if (!params.vencimento || !/^\d{4}-\d{2}-\d{2}$/.test(params.vencimento)) return { ok: false, erro: 'vencimento inválido (YYYY-MM-DD).' };

 const limite = await verificaLimiteAcoes(casaId);
 if (!limite.ok) return { ok: false, erro: `Limite diário de ações atingido (${limite.limite}).` };

 // Verifica se cliente existe e pertence à casa
 const cliente = (await consulta(
 'SELECT id, COALESCE(nome, (SELECT nome FROM pessoa WHERE id = pessoa_id)) AS nome FROM cliente WHERE id = $1 AND casa_id = $2',
 [params.cliente_id, casaId])).rows[0];
 if (!cliente) return { ok: false, erro: 'Cliente não encontrado.' };

 const id = (await consulta(
 `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, descricao, pessoa_id)
 VALUES ($1, 'entrada', $2, $3, $3, 'pendente', 'negocio', 'venda', $4, $5) RETURNING id`,
 [casaId, params.valor, params.vencimento, params.descricao || `Cobrança: ${cliente.nome}`, params.cliente_id]
 )).rows[0].id;

 await audita(casaId, { pessoaId: ctx.pessoaId, entidade: 'copilot', acao: 'copilot_criar_cobranca', depois: { movimento_id: id, cliente_id: params.cliente_id, valor: params.valor, vencimento: params.vencimento } });
 return { ok: true, movimento_id: id, mensagem: `Cobrança de R$ ${cent(params.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} criada para ${cliente.nome}, vencimento em ${params.vencimento.split('-').reverse().join('/')}.` };
}

/**
 * Ajusta preço de um produto.
 * @param {string} casaId
 * @param {object} params - { produto_id, novo_preco }
 */
export async function acaoAjustarPreco(casaId, params, ctx = {}) {
 if (!params.produto_id || !params.novo_preco || params.novo_preco <= 0) return { ok: false, erro: 'produto_id e novo_preco são obrigatórios.' };

 const limite = await verificaLimiteAcoes(casaId);
 if (!limite.ok) return { ok: false, erro: `Limite diário de ações atingido (${limite.limite}).` };

 const produto = (await consulta(
 'SELECT id, nome, preco::float FROM produto WHERE id = $1 AND casa_id = $2', [params.produto_id, casaId])).rows[0];
 if (!produto) return { ok: false, erro: 'Produto não encontrado.' };

 const precoAnterior = produto.preco;
 await consulta('UPDATE produto SET preco = $3 WHERE id = $1 AND casa_id = $2', [params.produto_id, casaId, params.novo_preco]);

 await audita(casaId, { pessoaId: ctx.pessoaId, entidade: 'copilot', acao: 'copilot_ajustar_preco', antes: { produto_id: params.produto_id, preco: precoAnterior }, depois: { novo_preco: params.novo_preco } });
 return { ok: true, mensagem: `Preço de "${produto.nome}" ajustado de R$ ${precoAnterior.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} para R$ ${cent(params.novo_preco).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}.` };
}

/**
 * Cria campanha de re-engajamento para clientes em risco de churn.
 * @param {string} casaId
 * @param {object} params - { titulo, mensagem, filtro_segmento }
 */
export async function acaoEnviarCampanha(casaId, params, ctx = {}) {
 if (!params.titulo || !params.mensagem) return { ok: false, erro: 'titulo e mensagem são obrigatórios.' };

 const limite = await verificaLimiteAcoes(casaId);
 if (!limite.ok) return { ok: false, erro: `Limite diário de ações atingido (${limite.limite}).` };

 const f = {
 titulo: params.titulo,
 mensagem: params.mensagem,
 segmento: params.filtro_segmento || 'sumindo',
 canal: 'whatsapp',
 };
 const v = validaCampanha(f);
 if (!v.ok) return { ok: false, erro: v.erros?.join('; ') || 'Dados inválidos.' };

 const resultado = await criaCampanha(casaId, f, { pessoaId: ctx.pessoaId });
 if (!resultado.ok) return resultado;

 await audita(casaId, { pessoaId: ctx.pessoaId, entidade: 'copilot', acao: 'copilot_enviar_campanha', depois: { campanha_id: resultado.id, titulo: params.titulo, segmento: f.segmento } });
 return { ok: true, campanha_id: resultado.id, mensagem: `Campanha "${params.titulo}" criada para segmento "${f.segmento}".` };
}

/**
 * Registra aprovação de desconto fora da alçada.
 * @param {string} casaId
 * @param {object} params - { venda_id, desconto_pct, motivo }
 */
export async function acaoAprovarDesconto(casaId, params, ctx = {}) {
 if (!params.venda_id || !params.desconto_pct) return { ok: false, erro: 'venda_id e desconto_pct são obrigatórios.' };

 const limite = await verificaLimiteAcoes(casaId);
 if (!limite.ok) return { ok: false, erro: `Limite diário de ações atingido (${limite.limite}).` };

 await audita(casaId, { pessoaId: ctx.pessoaId, entidade: 'copilot', acao: 'copilot_aprovar_desconto', depois: { venda_id: params.venda_id, desconto_pct: params.desconto_pct, motivo: params.motivo || null } });
 return { ok: true, mensagem: `Desconto de ${params.desconto_pct}% aprovado para venda ${params.venda_id}.` };
}

/**
 * Catálogo de ações disponíveis para o copilot.
 * Cada ação tem: nome, descrição, parâmetros, função executora, perfil mínimo.
 */
export const CATALOGO_ACOES = {
 criar_cobranca: {
 nome: 'Criar cobrança',
 descricao: 'Cria uma conta a receber para um cliente inadimplente.',
 parametros: [
 { nome: 'cliente_id', tipo: 'uuid', obrigatorio: true, descricao: 'ID do cliente' },
 { nome: 'valor', tipo: 'number', obrigatorio: true, descricao: 'Valor em reais' },
 { nome: 'vencimento', tipo: 'date', obrigatorio: true, descricao: 'Data de vencimento (YYYY-MM-DD)' },
 { nome: 'descricao', tipo: 'string', obrigatorio: false, descricao: 'Descrição da cobrança' },
 ],
 executar: acaoCriarCobranca,
 perfil_minimo: 'gerente',
 },
 ajustar_preco: {
 nome: 'Ajustar preço',
 descricao: 'Atualiza o preço de venda de um produto.',
 parametros: [
 { nome: 'produto_id', tipo: 'uuid', obrigatorio: true, descricao: 'ID do produto' },
 { nome: 'novo_preco', tipo: 'number', obrigatorio: true, descricao: 'Novo preço em reais' },
 ],
 executar: acaoAjustarPreco,
 perfil_minimo: 'gerente',
 },
 enviar_campanha: {
 nome: 'Enviar campanha',
 descricao: 'Cria uma campanha de WhatsApp para um segmento de clientes.',
 parametros: [
 { nome: 'titulo', tipo: 'string', obrigatorio: true, descricao: 'Título da campanha' },
 { nome: 'mensagem', tipo: 'string', obrigatorio: true, descricao: 'Mensagem a enviar' },
 { nome: 'filtro_segmento', tipo: 'string', obrigatorio: false, descricao: 'Segmento: sumindo, perdido, fiel, ativo' },
 ],
 executar: acaoEnviarCampanha,
 perfil_minimo: 'dono',
 },
 aprovar_desconto: {
 nome: 'Aprovar desconto',
 descricao: 'Registra aprovação de desconto fora da alçada normal.',
 parametros: [
 { nome: 'venda_id', tipo: 'uuid', obrigatorio: true, descricao: 'ID da venda' },
 { nome: 'desconto_pct', tipo: 'number', obrigatorio: true, descricao: 'Percentual de desconto' },
 { nome: 'motivo', tipo: 'string', obrigatorio: false, descricao: 'Motivo da aprovação' },
 ],
 executar: acaoAprovarDesconto,
 perfil_minimo: 'gerente',
 },
};

/** Lista ações disponíveis para um dado perfil de acesso. */
export function acoesDisponiveis(acesso) {
 const nivel = acesso?.titular ? 'dono' : acesso?.gerente ? 'gerente' : 'funcionario';
 const ordem = { dono: 3, gerente: 2, funcionario: 1 };
 return Object.entries(CATALOGO_ACOES)
 .filter(([, a]) => (ordem[a.perfil_minimo] ?? 0) <= (ordem[nivel] ?? 0))
 .map(([chave, a]) => ({ chave, nome: a.nome, descricao: a.descricao, parametros: a.parametros }));
}