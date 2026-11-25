/**
 * O ciclo de vida do VÍNCULO entre uma empresa e um escritório (a tabela
 * escritorio_vinculo, migrações 077 e 078). É a única parte do ambiente do
 * contador, além de autoriza.js e trilha.js, que escreve `casa_id` em SQL — e
 * só mexe no vínculo, no convite e na identidade (nome e CNPJ) de quem pede:
 * nenhum dado financeiro, fiscal ou contábil da empresa passa por aqui.
 *
 *   O ACESSO só existe com o vínculo 'ativo' (autoriza.js). O dono da empresa
 *   (o titular) é quem consente:
 *
 *   · o escritório PEDE pelo CNPJ (pedeAcessoPorCnpj) → pendente, sem dado nenhum,
 *     até o titular aprovar (aprovaPedido), podendo reduzir o escopo;
 *   · a empresa CONVIDA (convidaEscritorio): link de uso único, só o hash no banco,
 *     que o escritório aceita logado (aceitaConvite) → ativo;
 *   · a empresa digita o CÓDIGO do escritório (pedeAoEscritorio) → pendente até o
 *     escritório aceitar (aceitaVinculo): digitar o código não abre nada na hora;
 *   · pausar, retomar e revogar valem na requisição seguinte (nada fica em cache);
 *     revogar e trocar de escritório fecham também os links /c/ do escritório.
 *
 * Funções "da empresa" recebem o casaId da SESSÃO do titular (nunca da URL) e
 * confirmam que o vínculo é dela; funções "do escritório" recebem o usuário da
 * sessão (ou o selo de autoriza.js) e confirmam que o vínculo é do escritório
 * dele. Id de outra empresa ou de outro escritório dá { naoAchou: true } — o
 * mesmo que id inexistente — e a rota responde 404.
 */
import { createHash, randomBytes } from 'node:crypto';
import { consulta, transacao } from '../banco.js';
import { audita } from '../auditoria.js';
import { documentoValido } from '../empresa.js';
import { emailValido } from '../senha.js';
import { normalizaEscopos, ESCOPOS_PADRAO } from './escopos.js';
import { registraTrilha } from './trilha.js';

export const DIAS_DO_PEDIDO = 15;
export const DIAS_DO_CONVITE = 7;
export const PRAZOS_EM_MESES = [3, 6, 12];
export const PRAZO_PADRAO = 12;
export const PEDIDOS_POR_DIA_E_USUARIO = 10;
export const PEDIDOS_POR_DIA_E_ESCRITORIO = 30;
export const MAXIMO_DE_CNPJS_POR_ENVIO = 20;
export const NEGADOS_PARA_BLOQUEAR = 3;
export const DIAS_DE_BLOQUEIO = 30;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hash = (t) => createHash('sha256').update(String(t)).digest('hex');
export const prazoValido = (n) => (PRAZOS_EM_MESES.includes(Number(n)) ? Number(n) : PRAZO_PADRAO);
const PODEM_ACEITAR = ['admin', 'contador'];
const pode = (u) => PODEM_ACEITAR.includes(u?.perfil);
const trava = (c, casaId) => c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 733))', [casaId]);

/** Escopos escolhidos num formulário: só os válidos; sem nenhum, o padrão. */
export const escoposDoForm = (lista) => { const e = normalizaEscopos(lista); return e.length ? normalizaEscopos([...e, 'ver']) : [...ESCOPOS_PADRAO]; };

// ------------------------------------------------------------------ o que é de todo mundo

/** Pedidos e acessos que passaram do prazo viram 'expirado' (de uma empresa, ou de todas). */
export async function expiraVencidos(casaId = null) {
  await consulta(
    `UPDATE escritorio_vinculo SET estado = 'revogado', revogado_em = now(), motivo = 'expirado'
      WHERE estado IN ('pendente', 'ativo', 'pausado') AND expira_em IS NOT NULL AND expira_em <= now() AND ($1::uuid IS NULL OR casa_id = $1)`, [casaId]);
}

/** Derruba os links /c/ (e a conexão antiga por código) que esse escritório tinha com a empresa. */
async function fechaLinksDoEscritorio(c, casaId, escritorioId) {
  await c.query(
    `UPDATE acesso_contador a SET revogado_em = now() FROM escritorio e
      WHERE e.id = $2 AND a.casa_id = $1 AND a.parceiro_id IS NOT NULL AND a.parceiro_id = e.parceiro_id AND a.revogado_em IS NULL`, [casaId, escritorioId]);
  await c.query(
    `UPDATE contador_empresa ce SET revogado_em = now() FROM escritorio e
      WHERE e.id = $2 AND ce.casa_id = $1 AND ce.parceiro_id = e.parceiro_id AND ce.revogado_em IS NULL`, [casaId, escritorioId]);
}

/**
 * Faz o vínculo valer. Um escritório com acesso por empresa: o que estiver ativo
 * ou pausado com OUTRO escritório é revogado ('substituido') e os links dele
 * caem; pedido ou acesso anterior do MESMO par também sai do caminho.
 * Devolve { id, trocados: [{ escritorioId }] }. Roda dentro de uma transação.
 */
async function ativaVinculo(c, p) {
  await trava(c, p.casaId);
  const trocados = (await c.query(
    `UPDATE escritorio_vinculo SET estado = 'revogado', revogado_em = now(), motivo = 'substituido'
      WHERE casa_id = $1 AND estado IN ('ativo', 'pausado') AND id IS DISTINCT FROM $2::uuid RETURNING id, escritorio_id`, [p.casaId, p.vinculoId ?? null])).rows;
  await c.query(
    `UPDATE escritorio_vinculo SET estado = 'revogado', revogado_em = now(), motivo = 'substituido'
      WHERE casa_id = $1 AND escritorio_id = $2 AND estado <> 'revogado' AND id IS DISTINCT FROM $3::uuid`, [p.casaId, p.escritorioId, p.vinculoId ?? null]);
  for (const t of trocados) await fechaLinksDoEscritorio(c, p.casaId, t.escritorio_id);
  let id = p.vinculoId;
  if (id) {
    await c.query(
      `UPDATE escritorio_vinculo SET estado = 'ativo', escopos = $2, aprovado_em = now(), aprovado_por = COALESCE($3::uuid, aprovado_por),
              expira_em = now() + make_interval(months => $4::int), aceito_por_usuario = $5::uuid, aceito_em = CASE WHEN $5::uuid IS NULL THEN aceito_em ELSE now() END,
              prazo_meses = $4::int
        WHERE id = $1`, [id, p.escopos, p.aprovadoPor ?? null, p.prazoMeses, p.aceitoPorUsuario ?? null]);
  } else {
    id = (await c.query(
      `INSERT INTO escritorio_vinculo (escritorio_id, casa_id, estado, iniciado_por, escopos, aprovado_por, aprovado_em, expira_em, prazo_meses, aceito_por_usuario, aceito_em)
       VALUES ($1, $2, 'ativo', $3, $4, $5, now(), now() + make_interval(months => $6::int), $6::int, $7::uuid, CASE WHEN $7::uuid IS NULL THEN NULL ELSE now() END) RETURNING id`,
      [p.escritorioId, p.casaId, p.iniciadoPor, p.escopos, p.aprovadoPor ?? null, p.prazoMeses, p.aceitoPorUsuario ?? null])).rows[0].id;
  }
  return { id, trocados: trocados.map((t) => ({ escritorioId: t.escritorio_id, vinculoId: t.id })) };
}

const auditaTrocas = (casaId, trocados, pessoaId) => Promise.all(trocados.map((t) =>
  audita(casaId, { pessoaId, entidade: 'escritorio_vinculo', entidadeId: t.vinculoId, acao: 'revogar', canal: pessoaId ? 'site' : 'contador', depois: { motivo: 'substituido' } })));

// ================================================================== lado da EMPRESA (o titular)

/** O escritório de um código (ativo), com o que o titular precisa para conferir: nome, CNPJ, CRC, conferido. */
export async function procuraEscritorioPorCodigo(codigo) {
  const c = String(codigo ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-Z0-9]{4,12}$/.test(c)) return null;
  return (await consulta(
    `SELECT id, nome, documento, crc_uf, crc_numero, codigo, (verificado_em IS NOT NULL) AS conferido FROM escritorio WHERE codigo = $1 AND situacao = 'ativo'`, [c])).rows[0] ?? null;
}

/**
 * Tudo o que a tela do titular mostra: o escritório com acesso (ativo ou
 * pausado), os pedidos pendentes (do escritório para aprovar; da empresa
 * esperando o aceite) e o histórico recente. Só vínculos DESTA empresa.
 */
export async function vinculosDaEmpresa(casaId) {
  await expiraVencidos(casaId);
  const linhas = (await consulta(
    `SELECT v.id, v.estado, v.iniciado_por, v.escopos, v.prazo_meses, v.pedido_em, v.aprovado_em, v.expira_em, v.pausado_em, v.revogado_em, v.motivo,
            v.aceito_em, e.nome, e.documento, e.crc_uf, e.crc_numero, (e.verificado_em IS NOT NULL) AS conferido, e.situacao AS situacao_do_escritorio,
            pu.nome AS pedido_por, au.nome AS aceito_por, ap.nome AS aprovado_por_nome
       FROM escritorio_vinculo v JOIN escritorio e ON e.id = v.escritorio_id
       LEFT JOIN escritorio_usuario pu ON pu.id = v.pedido_por_usuario
       LEFT JOIN escritorio_usuario au ON au.id = v.aceito_por_usuario
       LEFT JOIN pessoa ap ON ap.id = v.aprovado_por
      WHERE v.casa_id = $1 ORDER BY v.criado_em DESC LIMIT 40`, [casaId])).rows;
  return {
    atual: linhas.find((l) => l.estado === 'ativo' || l.estado === 'pausado') ?? null,
    pedidosDoEscritorio: linhas.filter((l) => l.estado === 'pendente' && l.iniciado_por === 'escritorio'),
    aguardandoOEscritorio: linhas.filter((l) => l.estado === 'pendente' && l.iniciado_por !== 'escritorio'),
    historico: linhas.filter((l) => l.estado === 'revogado').slice(0, 8),
  };
}

/** Quantos pedidos esperam o titular (para o aviso). */
export async function pedidosParaAprovar(casaId) {
  await expiraVencidos(casaId);
  return (await consulta(`SELECT count(*)::int AS n FROM escritorio_vinculo WHERE casa_id = $1 AND estado = 'pendente' AND iniciado_por = 'escritorio'`, [casaId])).rows[0].n;
}

/**
 * Convida um escritório: o link vale 7 dias, é de uso único e só o hash fica no
 * banco. Convite novo invalida o anterior da empresa. O token aparece UMA vez.
 * { token, email } — quem chama monta o link e o mailto.
 */
export async function convidaEscritorio(casaId, { pessoaId = null, email = null, escopos, prazoMeses } = {}) {
  const e = String(email ?? '').trim().toLowerCase().slice(0, 120);
  const ok = e && emailValido(e) ? e : null;
  const lista = escoposDoForm(escopos);
  const prazo = prazoValido(prazoMeses);
  const token = randomBytes(32).toString('base64url');
  await transacao(async (c) => {
    await c.query(`DELETE FROM escritorio_convite WHERE casa_id = $1 AND finalidade = 'vinculo' AND usado_em IS NULL`, [casaId]);
    await c.query(
      `INSERT INTO escritorio_convite (token_hash, finalidade, email_destino, casa_id, escopos, prazo_meses, convidado_por_pessoa, expira_em)
       VALUES ($1, 'vinculo', $2, $3, $4, $5, $6, now() + make_interval(days => $7))`, [hash(token), ok, casaId, lista, prazo, pessoaId, DIAS_DO_CONVITE]);
  });
  await audita(casaId, { pessoaId, entidade: 'escritorio_vinculo', acao: 'convidar', depois: { escopos: lista, prazoMeses: prazo, para: ok ?? 'link' } });
  return { token, email: ok, escopos: lista, prazoMeses: prazo };
}

/** O convite aberto da empresa (sem o token, que só aparece na criação). */
export async function conviteAbertoDaEmpresa(casaId) {
  return (await consulta(
    `SELECT criado_em, expira_em, escopos, prazo_meses, email_destino FROM escritorio_convite
      WHERE casa_id = $1 AND finalidade = 'vinculo' AND usado_em IS NULL AND expira_em > now() ORDER BY criado_em DESC LIMIT 1`, [casaId])).rows[0] ?? null;
}

export async function cancelaConvite(casaId, { pessoaId = null } = {}) {
  const r = await consulta(`DELETE FROM escritorio_convite WHERE casa_id = $1 AND finalidade = 'vinculo' AND usado_em IS NULL`, [casaId]);
  if (r.rowCount) await audita(casaId, { pessoaId, entidade: 'escritorio_vinculo', acao: 'cancelar_convite' });
  return { ok: r.rowCount > 0 };
}

/**
 * A empresa digita o código do escritório: nasce um pedido PENDENTE (o titular já
 * consentiu; falta o escritório aceitar). Não abre nada na hora. { ok, escritorio }
 * ou { ja } ou { erro }.
 */
export async function pedeAoEscritorio(casaId, codigo, { pessoaId = null, escopos, prazoMeses } = {}) {
  const esc = await procuraEscritorioPorCodigo(codigo);
  if (!esc) return { erro: 'Não achei um escritório de contabilidade com esse código. Confira com o seu contador.' };
  const lista = escoposDoForm(escopos);
  const prazo = prazoValido(prazoMeses);
  const r = await transacao(async (c) => {
    await trava(c, casaId);
    await c.query(`UPDATE escritorio_vinculo SET estado = 'revogado', revogado_em = now(), motivo = 'expirado' WHERE casa_id = $1 AND estado IN ('pendente', 'ativo', 'pausado') AND expira_em <= now()`, [casaId]);
    const vivo = (await c.query(`SELECT id, estado FROM escritorio_vinculo WHERE casa_id = $1 AND escritorio_id = $2 AND estado <> 'revogado'`, [casaId, esc.id])).rows[0];
    if (vivo) return { ja: vivo.estado };
    await c.query(
      `INSERT INTO escritorio_vinculo (escritorio_id, casa_id, estado, iniciado_por, escopos, prazo_meses, aprovado_por, pedido_em, expira_em)
       VALUES ($1, $2, 'pendente', 'empresa', $3, $4, $5, now(), now() + make_interval(days => $6))`, [esc.id, casaId, lista, prazo, pessoaId, DIAS_DO_PEDIDO]);
    return { pedido: true };
  });
  if (r.pedido) await audita(casaId, { pessoaId, entidade: 'escritorio_vinculo', acao: 'pedir', depois: { escritorio: esc.nome, escopos: lista, prazoMeses: prazo } });
  return { ok: true, escritorio: esc, ...r };
}

/**
 * O titular aprova o pedido de um escritório, podendo REDUZIR o escopo (nunca
 * ampliar além do que foi pedido) e escolhendo o prazo. { ok } | { erro } | { naoAchou }.
 */
export async function aprovaPedido(casaId, vinculoId, { pessoaId = null, escopos, prazoMeses } = {}) {
  if (!UUID.test(String(vinculoId ?? ''))) return { naoAchou: true };
  const r = await transacao(async (c) => {
    const v = (await c.query(
      `SELECT v.id, v.escritorio_id, v.escopos, e.nome FROM escritorio_vinculo v JOIN escritorio e ON e.id = v.escritorio_id AND e.situacao = 'ativo'
        WHERE v.id = $1 AND v.casa_id = $2 AND v.estado = 'pendente' AND v.iniciado_por = 'escritorio' AND (v.expira_em IS NULL OR v.expira_em > now()) FOR UPDATE OF v`,
      [vinculoId, casaId])).rows[0];
    if (!v) return { naoAchou: true };
    const lista = normalizaEscopos([...[].concat(escopos ?? []), 'ver']).filter((x) => v.escopos.includes(x));
    if (!lista.length) return { erro: 'Escolha pelo menos uma permissão (só dá para manter ou reduzir o que o escritório pediu).' };
    const prazo = prazoValido(prazoMeses);
    const a = await ativaVinculo(c, { casaId, escritorioId: v.escritorio_id, vinculoId: v.id, escopos: lista, prazoMeses: prazo, aprovadoPor: pessoaId });
    return { ok: true, escritorio: v.nome, escopos: lista, prazoMeses: prazo, trocados: a.trocados, pedido: v.escopos };
  });
  if (r.ok) {
    await audita(casaId, { pessoaId, entidade: 'escritorio_vinculo', entidadeId: vinculoId, acao: 'conceder', depois: { escritorio: r.escritorio, escopos: r.escopos, pedido: r.pedido, prazoMeses: r.prazoMeses } });
    await auditaTrocas(casaId, r.trocados, pessoaId);
  }
  return r;
}

/** O titular nega o pedido (o escritório não é avisado do motivo; 3 negações no mesmo CNPJ bloqueiam por 30 dias). */
export async function negaPedido(casaId, vinculoId, { pessoaId = null } = {}) {
  if (!UUID.test(String(vinculoId ?? ''))) return { naoAchou: true };
  const r = await consulta(
    `UPDATE escritorio_vinculo SET estado = 'revogado', revogado_em = now(), motivo = 'negado', revogado_por_pessoa = $3
      WHERE id = $1 AND casa_id = $2 AND estado = 'pendente' AND iniciado_por = 'escritorio' RETURNING escritorio_id`, [vinculoId, casaId, pessoaId]);
  if (!r.rowCount) return { naoAchou: true };
  await audita(casaId, { pessoaId, entidade: 'escritorio_vinculo', entidadeId: vinculoId, acao: 'negar' });
  return { ok: true };
}

/** Pausa ou retoma o acesso (vale na requisição seguinte do escritório). Retomar não passa do prazo. */
export async function mudaAcesso(casaId, vinculoId, acao, { pessoaId = null } = {}) {
  if (!['pausar', 'retomar'].includes(acao) || !UUID.test(String(vinculoId ?? ''))) return { naoAchou: true };
  const r = acao === 'pausar'
    ? await consulta(
      `UPDATE escritorio_vinculo SET estado = 'pausado', pausado_em = now(), pausado_por = $3
        WHERE id = $1 AND casa_id = $2 AND estado = 'ativo' AND expira_em > now() RETURNING id`, [vinculoId, casaId, pessoaId])
    : await consulta(
      `UPDATE escritorio_vinculo SET estado = 'ativo', pausado_em = NULL, pausado_por = NULL
        WHERE id = $1 AND casa_id = $2 AND estado = 'pausado' AND expira_em > now() RETURNING id`, [vinculoId, casaId]);
  if (!r.rowCount) return { naoAchou: true };
  await audita(casaId, { pessoaId, entidade: 'escritorio_vinculo', entidadeId: vinculoId, acao });
  return { ok: true };
}

/** Revoga (ativo, pausado ou pedido pendente): encerra também os links /c/ do escritório. */
export async function revoga(casaId, vinculoId, { pessoaId = null } = {}) {
  if (!UUID.test(String(vinculoId ?? ''))) return { naoAchou: true };
  const r = await transacao(async (c) => {
    await trava(c, casaId);
    const v = (await c.query(
      `UPDATE escritorio_vinculo SET estado = 'revogado', revogado_em = now(), motivo = 'revogado_empresa', revogado_por_pessoa = $3
        WHERE id = $1 AND casa_id = $2 AND estado IN ('pendente', 'ativo', 'pausado') RETURNING escritorio_id`, [vinculoId, casaId, pessoaId])).rows[0];
    if (!v) return null;
    await fechaLinksDoEscritorio(c, casaId, v.escritorio_id);
    return v;
  });
  if (!r) return { naoAchou: true };
  await audita(casaId, { pessoaId, entidade: 'escritorio_vinculo', entidadeId: vinculoId, acao: 'revogar' });
  return { ok: true };
}

/** Revoga tudo o que a empresa tem com escritórios (a ação antiga "desconectar"). */
export async function revogaTodos(casaId, { pessoaId = null } = {}) {
  const ids = (await consulta(`SELECT id FROM escritorio_vinculo WHERE casa_id = $1 AND estado IN ('pendente', 'ativo', 'pausado')`, [casaId])).rows;
  for (const { id } of ids) await revoga(casaId, id, { pessoaId });
  return { ok: ids.length > 0 };
}

// ================================================================== lado do ESCRITÓRIO

const soDigitos = (t) => String(t ?? '').replace(/\D/g, '');

/** Os CNPJs digitados (um por linha, ou separados por vírgula/espaço): { validos, invalidos } (pura). */
export function lerCnpjs(texto) {
  const partes = String(texto ?? '').split(/[\s,;]+/).map(soDigitos).filter(Boolean);
  const vistos = new Set();
  const validos = [], invalidos = [];
  for (const p of partes) {
    if (vistos.has(p)) continue;
    vistos.add(p);
    if (p.length === 14 && documentoValido(p)) validos.push(p); else invalidos.push(p);
  }
  return { validos, invalidos };
}

/** Quantos pedidos o usuário (e o escritório dele) já fez nas últimas 24 horas. */
export async function pedidosNas24h(usuarioId, escritorioId) {
  const r = (await consulta(
    `SELECT count(*) FILTER (WHERE usuario_id = $1)::int AS do_usuario, count(*)::int AS do_escritorio
       FROM escritorio_trilha WHERE escritorio_id = $2 AND acao = 'pedir' AND quando > now() - interval '24 hours'`, [usuarioId, escritorioId])).rows[0];
  return { doUsuario: r.do_usuario, doEscritorio: r.do_escritorio };
}

/**
 * O escritório pede acesso pelo CNPJ (um ou vários). A RESPOSTA É A MESMA exista
 * ou não uma empresa com aquele CNPJ, já tenha ou não um pedido, esteja ou não
 * bloqueado: só o formato do CNPJ e o limite diário (que não dependem das
 * empresas) mudam a resposta. Achou → nasce o pedido pendente, sem dado nenhum;
 * o escritório nem vê a lista dos pedidos feitos (listá-los entregaria quais
 * CNPJs existem). Cada CNPJ processado gasta uma "tentativa" do limite.
 * { ok, recebidos } ou { erro }.
 */
export async function pedeAcessoPorCnpj(usuario, { texto, escopos } = {}, contexto = {}) {
  if (!pode(usuario)) return { erro: 'O seu perfil não pede acesso a empresas. Peça a um administrador ou contador do escritório.' };
  const { validos, invalidos } = lerCnpjs(texto);
  if (invalidos.length) return { erro: `CNPJ inválido: ${invalidos.slice(0, 3).join(', ')}. Confira os números.` };
  if (!validos.length) return { erro: 'Escreva o CNPJ da empresa (um por linha, até 20).' };
  if (validos.length > MAXIMO_DE_CNPJS_POR_ENVIO) return { erro: `Até ${MAXIMO_DE_CNPJS_POR_ENVIO} CNPJs por vez.` };
  const ja = await pedidosNas24h(usuario.id, usuario.escritorioId);
  if (ja.doUsuario + validos.length > PEDIDOS_POR_DIA_E_USUARIO || ja.doEscritorio + validos.length > PEDIDOS_POR_DIA_E_ESCRITORIO) {
    return { erro: `Limite de ${PEDIDOS_POR_DIA_E_USUARIO} pedidos por dia por pessoa (${PEDIDOS_POR_DIA_E_ESCRITORIO} por escritório). Tente amanhã.` };
  }
  const lista = escoposDoForm(escopos);
  const esc = (await consulta(`SELECT situacao FROM escritorio WHERE id = $1`, [usuario.escritorioId])).rows[0];
  if (esc?.situacao !== 'ativo') return { erro: 'O escritório não está ativo.' };
  await expiraVencidos();
  for (const cnpj of validos) {
    // a tentativa é registrada ANTES e igual para todos (casa_id nulo: nada diz se achou)
    await registraTrilha({ escritorioId: usuario.escritorioId, usuarioId: usuario.id, usuarioNome: usuario.nome, acao: 'pedir', ipHash: contexto.ipHash, aparelho: contexto.aparelho });
    const casas = (await consulta(
      `SELECT id FROM casa WHERE regexp_replace(cnpj, '[^0-9]', '', 'g') = $1 AND NOT demo ORDER BY criada_em LIMIT 5`, [cnpj])).rows;
    for (const { id } of casas) {
      const negados = (await consulta(
        `SELECT count(*)::int AS n FROM escritorio_vinculo WHERE escritorio_id = $1 AND casa_id = $2 AND motivo = 'negado' AND revogado_em > now() - make_interval(days => $3)`,
        [usuario.escritorioId, id, DIAS_DE_BLOQUEIO])).rows[0].n;
      if (negados >= NEGADOS_PARA_BLOQUEAR) continue;
      await consulta(
        `INSERT INTO escritorio_vinculo (escritorio_id, casa_id, estado, iniciado_por, escopos, pedido_por_usuario, pedido_em, cnpj_informado, expira_em)
         VALUES ($1, $2, 'pendente', 'escritorio', $3, $4, now(), $5, now() + make_interval(days => $6))
         ON CONFLICT (escritorio_id, casa_id) WHERE estado <> 'revogado' DO NOTHING`, [usuario.escritorioId, id, lista, usuario.id, cnpj, DIAS_DO_PEDIDO]);
    }
  }
  return { ok: true, recebidos: validos.length };
}

/** Os convites das empresas que esperam o aceite do escritório (a empresa escolheu se identificar). */
export async function pedidosDasEmpresas(escritorioId) {
  await expiraVencidos();
  return (await consulta(
    `SELECT v.id, v.escopos, v.prazo_meses, v.pedido_em, v.expira_em, COALESCE(c.negocio_nome, c.nome) AS empresa, c.cnpj
       FROM escritorio_vinculo v JOIN casa c ON c.id = v.casa_id
      WHERE v.escritorio_id = $1 AND v.estado = 'pendente' AND v.iniciado_por = 'empresa' ORDER BY v.pedido_em DESC LIMIT 50`, [escritorioId])).rows;
}

/** As empresas pausadas (o escritório continua vendo o nome, sem dado nenhum). */
export async function empresasPausadas(escritorioId) {
  return (await consulta(
    `SELECT v.id, COALESCE(c.negocio_nome, c.nome) AS empresa, c.cnpj, v.pausado_em
       FROM escritorio_vinculo v JOIN casa c ON c.id = v.casa_id WHERE v.escritorio_id = $1 AND v.estado = 'pausado' ORDER BY 2`, [escritorioId])).rows;
}

/** O escritório aceita o pedido que a empresa fez pelo código: o vínculo fica ativo. */
export async function aceitaVinculo(usuario, vinculoId, contexto = {}) {
  if (!pode(usuario) || !UUID.test(String(vinculoId ?? ''))) return { naoAchou: true };
  const r = await transacao(async (c) => {
    const v = (await c.query(
      `SELECT v.id, v.casa_id, v.escopos, v.prazo_meses FROM escritorio_vinculo v JOIN escritorio e ON e.id = v.escritorio_id AND e.situacao = 'ativo'
        WHERE v.id = $1 AND v.escritorio_id = $2 AND v.estado = 'pendente' AND v.iniciado_por = 'empresa' AND (v.expira_em IS NULL OR v.expira_em > now()) FOR UPDATE OF v`,
      [vinculoId, usuario.escritorioId])).rows[0];
    if (!v) return { naoAchou: true };
    const prazo = prazoValido(v.prazo_meses);
    const a = await ativaVinculo(c, { casaId: v.casa_id, escritorioId: usuario.escritorioId, vinculoId: v.id, escopos: v.escopos, prazoMeses: prazo, aceitoPorUsuario: usuario.id });
    await registraTrilha({ escritorioId: usuario.escritorioId, usuarioId: usuario.id, usuarioNome: usuario.nome, casaId: v.casa_id, vinculoId: v.id, acao: 'convite_aceito', ipHash: contexto.ipHash, aparelho: contexto.aparelho }, c);
    return { ok: true, casaId: v.casa_id, escopos: v.escopos, trocados: a.trocados };
  });
  if (r.ok) {
    await audita(r.casaId, { entidade: 'escritorio_vinculo', entidadeId: vinculoId, acao: 'conceder', canal: 'contador', depois: { aceitoPor: usuario.nome, escopos: r.escopos } });
    await auditaTrocas(r.casaId, r.trocados, null);
  }
  return r.ok ? { ok: true } : r;
}

/** O escritório recusa o pedido que a empresa fez pelo código. */
export async function recusaVinculo(usuario, vinculoId) {
  if (!pode(usuario) || !UUID.test(String(vinculoId ?? ''))) return { naoAchou: true };
  const r = await consulta(
    `UPDATE escritorio_vinculo SET estado = 'revogado', revogado_em = now(), motivo = 'revogado_escritorio', revogado_por_usuario = $3
      WHERE id = $1 AND escritorio_id = $2 AND estado = 'pendente' AND iniciado_por = 'empresa' RETURNING casa_id`, [vinculoId, usuario.escritorioId, usuario.id]);
  if (!r.rowCount) return { naoAchou: true };
  await audita(r.rows[0].casa_id, { entidade: 'escritorio_vinculo', entidadeId: vinculoId, acao: 'recusar', canal: 'contador', depois: { por: usuario.nome } });
  return { ok: true };
}

/**
 * O que a página do convite mostra: a empresa (nome e CNPJ), o que ela oferece e
 * até quando. Só quem tem o token chega aqui; a rota só mostra depois do login
 * com a segunda etapa.
 */
export async function dadosDoConvite(token) {
  if (!/^[A-Za-z0-9_-]{30,64}$/.test(String(token ?? ''))) return null;
  return (await consulta(
    `SELECT COALESCE(c.negocio_nome, c.nome) AS empresa, c.cnpj, v.escopos, v.prazo_meses, v.expira_em
       FROM escritorio_convite v JOIN casa c ON c.id = v.casa_id
      WHERE v.token_hash = $1 AND v.finalidade = 'vinculo' AND v.usado_em IS NULL AND v.expira_em > now()`, [hash(token)])).rows[0] ?? null;
}

/**
 * O escritório (usuário logado, com a segunda etapa) aceita o convite da empresa:
 * uso único. O consentimento da empresa já está no convite, então o vínculo nasce
 * ativo. Troca o escritório anterior, se havia. { ok } ou { invalido }.
 */
export async function aceitaConvite(usuario, token, contexto = {}) {
  if (!pode(usuario)) return { invalido: true };
  if (!/^[A-Za-z0-9_-]{30,64}$/.test(String(token ?? ''))) return { invalido: true };
  const r = await transacao(async (c) => {
    const cv = (await c.query(
      `SELECT token_hash, casa_id, escopos, prazo_meses, convidado_por_pessoa FROM escritorio_convite
        WHERE token_hash = $1 AND finalidade = 'vinculo' AND usado_em IS NULL AND expira_em > now() FOR UPDATE`, [hash(token)])).rows[0];
    if (!cv) return { invalido: true };
    const e = (await c.query(`SELECT id, nome FROM escritorio WHERE id = $1 AND situacao = 'ativo'`, [usuario.escritorioId])).rows[0];
    if (!e) return { invalido: true };
    const a = await ativaVinculo(c, { casaId: cv.casa_id, escritorioId: e.id, escopos: cv.escopos, prazoMeses: prazoValido(cv.prazo_meses), iniciadoPor: 'empresa',
      aprovadoPor: cv.convidado_por_pessoa, aceitoPorUsuario: usuario.id });
    await c.query(`UPDATE escritorio_convite SET usado_em = now(), usado_por = $2 WHERE token_hash = $1`, [cv.token_hash, usuario.id]);
    await registraTrilha({ escritorioId: e.id, usuarioId: usuario.id, usuarioNome: usuario.nome, casaId: cv.casa_id, vinculoId: a.id, acao: 'convite_aceito', ipHash: contexto.ipHash, aparelho: contexto.aparelho }, c);
    return { ok: true, casaId: cv.casa_id, vinculoId: a.id, escopos: cv.escopos, escritorio: e.nome, trocados: a.trocados, pessoaId: cv.convidado_por_pessoa };
  });
  if (r.ok) {
    await audita(r.casaId, { pessoaId: r.pessoaId, entidade: 'escritorio_vinculo', entidadeId: r.vinculoId, acao: 'conceder', canal: 'contador', depois: { aceitoPor: usuario.nome, escritorio: r.escritorio, escopos: r.escopos } });
    await auditaTrocas(r.casaId, r.trocados, null);
    return { ok: true };
  }
  return { invalido: true };
}

// ------------------------------------------------------------------ com o selo (a empresa já foi autorizada)

/** O escritório encerra o próprio vínculo com a empresa do selo. */
export async function encerraPeloEscritorio(sel) {
  const r = await transacao(async (c) => {
    const v = (await c.query(
      `UPDATE escritorio_vinculo SET estado = 'revogado', revogado_em = now(), motivo = 'revogado_escritorio', revogado_por_usuario = $3
        WHERE id = $1 AND escritorio_id = $2 AND estado IN ('ativo', 'pausado') RETURNING casa_id`, [sel.vinculoId, sel.escritorioId, sel.usuarioId])).rows[0];
    if (!v) return null;
    await fechaLinksDoEscritorio(c, v.casa_id, sel.escritorioId);
    return v;
  });
  if (!r) return { naoAchou: true };
  await audita(r.casa_id, { entidade: 'escritorio_vinculo', entidadeId: sel.vinculoId, acao: 'revogar', canal: 'contador', depois: { por: 'escritorio', quem: sel.usuarioNome } });
  return { ok: true };
}

/** Quem do escritório cuida desta empresa: os usuários ativos e se já estão atribuídos (só o vínculo do selo). */
export async function equipeDoVinculo(sel) {
  return (await consulta(
    `SELECT u.id, u.nome, u.perfil, EXISTS (SELECT 1 FROM escritorio_atribuicao a WHERE a.usuario_id = u.id AND a.vinculo_id = $2) AS atribuido
       FROM escritorio_usuario u WHERE u.escritorio_id = $1 AND u.ativo ORDER BY u.nome`, [sel.escritorioId, sel.vinculoId])).rows;
}

/** Atribui (ou tira) a empresa do selo a um colega do MESMO escritório. { ok } ou { naoAchou }. */
export async function atribui(sel, usuarioAlvoId, sim) {
  if (!UUID.test(String(usuarioAlvoId ?? ''))) return { naoAchou: true };
  const alvo = (await consulta(`SELECT id FROM escritorio_usuario WHERE id = $1 AND escritorio_id = $2 AND ativo`, [usuarioAlvoId, sel.escritorioId])).rows[0];
  if (!alvo) return { naoAchou: true };
  if (sim) await consulta(`INSERT INTO escritorio_atribuicao (usuario_id, vinculo_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [alvo.id, sel.vinculoId]);
  else await consulta(`DELETE FROM escritorio_atribuicao WHERE usuario_id = $1 AND vinculo_id = $2`, [alvo.id, sel.vinculoId]);
  return { ok: true };
}
