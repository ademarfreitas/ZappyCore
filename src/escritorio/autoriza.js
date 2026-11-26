/**
 * A ÚNICA pergunta "este usuário pode isto nesta empresa?" do ambiente do
 * contador. O predicado está escrito uma vez (VALE) e serve para decidir
 * (autoriza) e para listar (empresasVisiveis): não há como a lista mostrar
 * o que a decisão negaria.
 *
 * Vale quando, NO BANCO, agora:
 *   · o usuário está ativo e o escritório dele está ativo (não suspenso);
 *   · há vínculo 'ativo' (nem pendente, nem pausado, nem revogado) entre o
 *     escritório e a empresa, e ele NÃO expirou;
 *   · o escopo pedido está nos escopos do vínculo;
 *   · se o usuário é 'auxiliar', a empresa está atribuída a ele.
 * Nada é guardado em cache: pausar, revogar, expirar, desativar ou suspender
 * valem na requisição seguinte, para a mesma sessão.
 *
 * O resultado é um objeto SELADO (congelado, emitido só aqui, reconhecido por
 * ehSelado()). O gateway dados.js só aceita o selo, nunca um casaId cru: quem
 * não passou por aqui não chega ao dado da empresa.
 *
 * Escopo fora da lista fechada LANÇA erro (é bug de quem chamou, não negação).
 */
import { consulta } from '../banco.js';
import { escopoValido } from './escopos.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const emitidos = new WeakSet();

/** O predicado, escrito uma vez. $1 = usuário. Termina em WHERE: quem usa acrescenta AND. */
const VALE = `
  FROM escritorio_usuario u
  JOIN escritorio e         ON e.id = u.escritorio_id AND e.situacao = 'ativo'
  JOIN escritorio_vinculo v ON v.escritorio_id = e.id AND v.estado = 'ativo' AND v.expira_em > now()
 WHERE u.id = $1 AND u.ativo
   AND (u.perfil <> 'auxiliar' OR EXISTS (SELECT 1 FROM escritorio_atribuicao a WHERE a.usuario_id = u.id AND a.vinculo_id = v.id))`;

/** O auxiliar nunca fecha mês (vale na lista e na decisão): `n` é o número do parâmetro do escopo. */
const SEM_AUXILIAR_EM_FECHAR = (n) => ` AND ($${n} <> 'fechar' OR u.perfil <> 'auxiliar')`;

const confereEscopo = (escopo) => {
  if (!escopoValido(escopo)) throw new Error(`escopo inválido: ${String(escopo)}`);
};

/**
 * O selo, ou null (nega). `contexto`: { ipHash, aparelho } para a trilha.
 * Uma empresa que não existe, de outro escritório, sem vínculo vivo ou sem o
 * escopo dá a MESMA resposta: null (o chamador responde 404).
 */
export async function autoriza(usuarioId, casaId, escopo, contexto = {}) {
  confereEscopo(escopo);
  if (!UUID.test(String(usuarioId ?? '')) || !UUID.test(String(casaId ?? ''))) return null;
  const r = (await consulta(
    `SELECT v.id AS vinculo_id, v.casa_id, e.id AS escritorio_id, u.id AS usuario_id, u.nome AS usuario_nome, u.perfil AS perfil ${VALE}
        AND v.casa_id = $2 AND $3 = ANY(v.escopos)${SEM_AUXILIAR_EM_FECHAR(3)}`, [usuarioId, casaId, escopo])).rows[0];
  if (!r) return null;
  const selo = Object.freeze({
    casaId: r.casa_id, vinculoId: r.vinculo_id, usuarioId: r.usuario_id, usuarioNome: r.usuario_nome, perfil: r.perfil, escritorioId: r.escritorio_id,
    escopo, ipHash: contexto.ipHash ?? null, aparelho: contexto.aparelho ? String(contexto.aparelho).slice(0, 120) : null,
  });
  emitidos.add(selo);
  return selo;
}

/** true só para um selo emitido por autoriza() neste processo (copiar o objeto não vale). */
export const ehSelado = (x) => !!x && typeof x === 'object' && emitidos.has(x);

/**
 * As empresas que o usuário vê para o escopo (mesmo predicado de autoriza).
 * Só ids e dados do vínculo: nome e números da empresa saem pelo gateway.
 */
export async function empresasVisiveis(usuarioId, escopo = 'ver') {
  confereEscopo(escopo);
  if (!UUID.test(String(usuarioId ?? ''))) return [];
  return (await consulta(
    `SELECT v.casa_id AS "casaId", v.id AS "vinculoId", v.escopos, v.expira_em AS "expiraEm" ${VALE}
        AND $2 = ANY(v.escopos)${SEM_AUXILIAR_EM_FECHAR(2)} ORDER BY v.casa_id`, [usuarioId, escopo])).rows;
}

/**
 * Os selos de TODAS as empresas que o usuário vê para o escopo (mesmo predicado
 * de autoriza): é o que a carteira, o CSV, o ZIP em lote e o "fechar prontas"
 * usam, para que cada empresa passe pelo gateway com o seu selo. Ordem estável.
 */
export async function selosVisiveis(usuarioId, escopo = 'ver', contexto = {}) {
  confereEscopo(escopo);
  if (!UUID.test(String(usuarioId ?? ''))) return [];
  const linhas = (await consulta(
    `SELECT v.id AS vinculo_id, v.casa_id, e.id AS escritorio_id, u.id AS usuario_id, u.nome AS usuario_nome, u.perfil AS perfil ${VALE}
        AND $2 = ANY(v.escopos)${SEM_AUXILIAR_EM_FECHAR(2)} ORDER BY v.casa_id`, [usuarioId, escopo])).rows;
  return linhas.map((r) => {
    const selo = Object.freeze({
      casaId: r.casa_id, vinculoId: r.vinculo_id, usuarioId: r.usuario_id, usuarioNome: r.usuario_nome, perfil: r.perfil, escritorioId: r.escritorio_id,
      escopo, ipHash: contexto.ipHash ?? null, aparelho: contexto.aparelho ? String(contexto.aparelho).slice(0, 120) : null,
    });
    emitidos.add(selo);
    return selo;
  });
}
