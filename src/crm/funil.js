/**
 * O funil de vendas: oportunidades que andam de etapa até ganhar ou perder.
 *
 * Liga no que já existe: orçamento enviado entra no funil sozinho (ou se
 * prende à oportunidade aberta do mesmo cliente); aprovado → Ganho, com a
 * venda; recusado/cancelado → Perdido, com o motivo que o cliente deu.
 * Lead que ainda não é cliente vira cliente quando a oportunidade é ganha.
 */
import { consulta, transacao } from '../banco.js';
import { ORIGENS } from './metricas.js';
import { casaCadastro } from '../casar.js';

export const ETAPAS = {
  contato: { rotulo: 'Contato', prob: 10, dica: 'Chegou: alguém pediu informação.' },
  qualificado: { rotulo: 'Qualificado', prob: 30, dica: 'Tem interesse, dinheiro e prazo.' },
  orcamento: { rotulo: 'Orçamento enviado', prob: 50, dica: 'Esperando a resposta.' },
  negociacao: { rotulo: 'Negociando', prob: 70, dica: 'Ajustando preço, prazo ou condição.' },
  ganho: { rotulo: 'Ganho', prob: 100, dica: 'Fechou.' },
  perdido: { rotulo: 'Perdido', prob: 0, dica: 'Não fechou.' },
};
export const ABERTAS = ['contato', 'qualificado', 'orcamento', 'negociacao'];
export const MOTIVOS_PERDA = {
  preco: 'Achou caro', prazo: 'Prazo não serviu', concorrente: 'Fechou com outro', desistiu: 'Desistiu / adiou',
  sem_resposta: 'Parou de responder', outro: 'Outro motivo',
};
const ORIGENS_OP = { ...ORIGENS, orcamento: 'Orçamento' };

const limpa = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const dataValida = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v ?? '') && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) ? v : null);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const valorDito = (t) => {
  let s = String(t ?? '').replace(/[R$\s]/g, '');
  if (!s) return 0;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};

/** Confere o formulário. Pura. Telefone vira só dígitos com DDI 55. */
export function validaOportunidade(f) {
  const erros = {};
  const titulo = limpa(f.titulo, 120);
  if (!titulo) erros.titulo = 'Diga o que a pessoa quer (ex.: "3 bolos para sábado").';
  const clienteId = UUID.test(f.cliente_id ?? '') ? f.cliente_id : null;
  const contatoNome = clienteId ? null : limpa(f.contato_nome, 80) || null;
  if (!clienteId && !contatoNome) erros.contato_nome = 'Escolha o cliente ou escreva o nome de quem pediu.';
  let contatoTel = clienteId ? null : String(f.contato_tel ?? '').replace(/\D/g, '') || null;
  if (contatoTel && contatoTel.length <= 11) contatoTel = `55${contatoTel}`;
  if (contatoTel && !/^[0-9]{12,15}$/.test(contatoTel)) erros.contato_tel = 'Telefone com DDD, ex.: 34 99999-0000.';
  const valor = valorDito(f.valor);
  if (Number.isNaN(valor) || valor < 0) erros.valor = 'Valor inválido.';
  const etapa = ABERTAS.includes(f.etapa) ? f.etapa : 'contato';
  const origem = ORIGENS_OP[f.origem] ? f.origem : null;
  const proximaData = f.proxima_data ? dataValida(f.proxima_data) : null;
  if (f.proxima_data && !proximaData) erros.proxima_data = 'Data inválida.';
  const proximaAcao = limpa(f.proxima_acao, 200) || null;
  const responsavelId = UUID.test(f.responsavel_id ?? '') ? f.responsavel_id : null;
  return Object.keys(erros).length ? { ok: false, erros }
    : { ok: true, dados: { titulo, clienteId, contatoNome, contatoTel, valor, etapa, origem, proximaData, proximaAcao, responsavelId } };
}

const evento = (c, casaId, id, de, para, texto, pessoaId) => c.query(
  'INSERT INTO oportunidade_evento (casa_id, oportunidade_id, de, para, texto, pessoa_id) VALUES ($1, $2, $3, $4, $5, $6)',
  [casaId, id, de, para, texto ? String(texto).slice(0, 300) : null, pessoaId]);

async function proximoNumero(c, casaId) {
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 37))', [casaId]);
  return (await c.query('SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM oportunidade WHERE casa_id = $1', [casaId])).rows[0].n;
}

export async function criaOportunidade(casaId, d, { pessoaId = null, propostaId = null } = {}) {
  return transacao(async (c) => {
    if (d.clienteId && !(await c.query('SELECT 1 FROM cliente WHERE id = $1 AND casa_id = $2', [d.clienteId, casaId])).rowCount) return { erro: 'Cliente não encontrado.' };
    const numero = await proximoNumero(c, casaId);
    const o = (await c.query(
      `INSERT INTO oportunidade (casa_id, numero, cliente_id, contato_nome, contato_tel, titulo, valor, etapa, origem, proxima_acao, proxima_data,
                                 proposta_id, responsavel_id, criado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
      [casaId, numero, d.clienteId, d.contatoNome, d.contatoTel, d.titulo, d.valor, d.etapa, d.origem, d.proximaAcao, d.proximaData,
        propostaId, d.responsavelId ?? pessoaId, pessoaId])).rows[0];
    await evento(c, casaId, o.id, null, d.etapa, 'criada', pessoaId);
    return { ok: true, id: o.id, numero };
  });
}

export async function atualizaOportunidade(casaId, id, d, { pessoaId = null } = {}) {
  const atual = (await consulta('SELECT etapa FROM oportunidade WHERE id = $1 AND casa_id = $2', [id, casaId])).rows[0];
  if (!atual) return { erro: 'Oportunidade não encontrada.' };
  if (!ABERTAS.includes(atual.etapa)) return { erro: 'Oportunidade fechada. Reabra para editar.' };
  await consulta(
    `UPDATE oportunidade SET titulo = $3, valor = $4, origem = $5, proxima_acao = $6, proxima_data = $7, responsavel_id = COALESCE($8, responsavel_id),
            contato_nome = CASE WHEN cliente_id IS NULL THEN COALESCE($9, contato_nome) ELSE contato_nome END,
            contato_tel = CASE WHEN cliente_id IS NULL THEN COALESCE($10, contato_tel) ELSE contato_tel END
      WHERE id = $1 AND casa_id = $2`,
    [id, casaId, d.titulo, d.valor, d.origem, d.proximaAcao, d.proximaData, d.responsavelId, d.contatoNome, d.contatoTel]);
  if (d.etapa && d.etapa !== atual.etapa) return moveEtapa(casaId, id, d.etapa, { pessoaId });
  return { ok: true };
}

/**
 * Muda de etapa. Perder pede o motivo; ganhar um lead cria o cliente (com o
 * telefone). Reabrir (de ganho/perdido para uma etapa aberta) também vale.
 */
export async function moveEtapa(casaId, id, para, { motivo = null, motivoTexto = null, pessoaId = null, vendaId = null } = {}) {
  if (!ETAPAS[para]) return { erro: 'Etapa desconhecida.' };
  if (para === 'perdido' && !MOTIVOS_PERDA[motivo]) return { erro: 'Por que não fechou? Escolha o motivo — é ele que mostra onde melhorar.', precisaMotivo: true };
  return transacao(async (c) => {
    const o = (await c.query('SELECT * FROM oportunidade WHERE id = $1 AND casa_id = $2 FOR UPDATE', [id, casaId])).rows[0];
    if (!o) return { erro: 'Oportunidade não encontrada.' };
    if (o.etapa === para) return { ok: true };
    let clienteId = o.cliente_id;
    if (para === 'ganho' && !clienteId) {
      // o lead vira cliente: casa pelo telefone e só então pelo nome — um
      // cliente antigo com o mesmo nome e OUTRO telefone é outra pessoa, e
      // fundir os dois punha a conta de um na carteira do outro (auditoria 07/10)
      const achou = await casaCadastro(c, 'cliente', casaId, { nome: o.contato_nome, telefone: o.contato_tel });
      if (achou.achado) {
        clienteId = achou.achado.id;
        if (o.contato_tel && !achou.achado.telefone) await c.query('UPDATE cliente SET telefone = $2 WHERE id = $1', [clienteId, o.contato_tel]);
      } else {
        clienteId = (await c.query('INSERT INTO cliente (casa_id, nome, telefone) VALUES ($1, $2, $3) RETURNING id',
          [casaId, achou.nomeLivre, o.contato_tel])).rows[0].id;
      }
    }
    const fecha = para === 'ganho' || para === 'perdido';
    await c.query(
      `UPDATE oportunidade SET etapa = $3, etapa_desde = now(), cliente_id = $4,
              fechado_em = CASE WHEN $5 THEN now() ELSE NULL END,
              motivo_perda = CASE WHEN $3 = 'perdido' THEN $6 ELSE NULL END,
              motivo_texto = CASE WHEN $3 = 'perdido' THEN $7 ELSE NULL END,
              venda_id = COALESCE($8, venda_id),
              proxima_data = CASE WHEN $5 THEN NULL ELSE proxima_data END,
              proxima_acao = CASE WHEN $5 THEN NULL ELSE proxima_acao END
        WHERE id = $1 AND casa_id = $2`,
      [id, casaId, para, clienteId, fecha, para === 'perdido' ? motivo : null, para === 'perdido' ? limpa(motivoTexto, 300) || null : null, vendaId]);
    await evento(c, casaId, id, o.etapa, para, para === 'perdido' ? `${MOTIVOS_PERDA[motivo]}${motivoTexto ? ` — ${limpa(motivoTexto, 200)}` : ''}` : null, pessoaId);
    return { ok: true, clienteId, virouCliente: !o.cliente_id && para === 'ganho' };
  });
}

/**
 * Os orçamentos no funil: enviado entra (ou se prende à oportunidade aberta
 * do cliente); aprovado → Ganho; recusado/cancelado → Perdido. Idempotente:
 * a tela do funil chama ao abrir.
 */
export async function sincronizaOrcamentos(casaId) {
  return transacao(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 37))', [casaId]);
    // 1) orçamento enviado de cliente com oportunidade aberta e sem orçamento: prende nela
    const presos = await c.query(
      `WITH alvo AS (
         SELECT DISTINCT ON (p.id) p.id AS proposta_id, o.id AS op_id, o.etapa, p.total
           FROM proposta p JOIN oportunidade o ON o.casa_id = p.casa_id AND o.cliente_id = p.cliente_id
          WHERE p.casa_id = $1 AND p.status IN ('enviado', 'aprovado', 'recusado') AND o.proposta_id IS NULL
            AND o.etapa IN ('contato', 'qualificado', 'orcamento', 'negociacao') AND o.criado_em <= COALESCE(p.enviado_em, p.criado_em) + interval '1 minute'
            AND NOT EXISTS (SELECT 1 FROM oportunidade o2 WHERE o2.proposta_id = p.id)
          ORDER BY p.id, o.criado_em DESC)
       UPDATE oportunidade o SET proposta_id = alvo.proposta_id, valor = GREATEST(o.valor, alvo.total),
              etapa = CASE WHEN o.etapa = 'negociacao' THEN o.etapa ELSE 'orcamento' END, etapa_desde = now()
         FROM alvo WHERE o.id = alvo.op_id RETURNING o.id, alvo.etapa AS de, o.etapa AS para`, [casaId]);
    for (const p of presos.rows) if (p.de !== p.para) await evento(c, casaId, p.id, p.de, p.para, 'orçamento enviado', null);
    // 2) orçamento enviado sem oportunidade: entra no funil
    const novos = (await c.query(
      `SELECT p.id, p.numero, p.cliente_id, p.total::float AS total, p.validade::text AS validade, p.criado_por
         FROM proposta p WHERE p.casa_id = $1 AND p.status IN ('enviado', 'aprovado', 'recusado')
          AND NOT EXISTS (SELECT 1 FROM oportunidade o WHERE o.proposta_id = p.id)
          AND p.criado_em > now() - interval '180 days' ORDER BY p.numero`, [casaId])).rows;
    let n = novos.length ? (await c.query('SELECT COALESCE(MAX(numero), 0) AS n FROM oportunidade WHERE casa_id = $1', [casaId])).rows[0].n : 0;
    for (const p of novos) {
      n += 1;
      const o = (await c.query(
        `INSERT INTO oportunidade (casa_id, numero, cliente_id, titulo, valor, etapa, origem, proxima_acao, proxima_data, proposta_id, criado_por, responsavel_id)
         VALUES ($1, $2, $3, $4, $5, 'orcamento', 'orcamento', 'Cobrar a resposta do orçamento', $6, $7, $8, $8) RETURNING id`,
        [casaId, n, p.cliente_id, `Orçamento nº ${p.numero}`, p.total, p.validade, p.id, p.criado_por])).rows[0];
      await evento(c, casaId, o.id, null, 'orcamento', `orçamento nº ${p.numero}`, null);
    }
    // 3) aprovado → ganho; recusado/cancelado → perdido
    const fechados = await c.query(
      `UPDATE oportunidade o SET etapa = CASE WHEN p.status = 'aprovado' THEN 'ganho' ELSE 'perdido' END, etapa_desde = now(), fechado_em = now(),
              venda_id = COALESCE(p.venda_id, o.venda_id), valor = CASE WHEN p.status = 'aprovado' THEN p.total ELSE o.valor END,
              motivo_perda = CASE WHEN p.status = 'aprovado' THEN NULL ELSE 'outro' END,
              motivo_texto = CASE WHEN p.status = 'aprovado' THEN NULL ELSE COALESCE(p.motivo, CASE p.status WHEN 'cancelado' THEN 'orçamento cancelado' ELSE 'o cliente recusou o orçamento' END) END,
              proxima_acao = NULL, proxima_data = NULL
         FROM proposta p
        WHERE o.casa_id = $1 AND p.id = o.proposta_id AND o.etapa IN ('contato', 'qualificado', 'orcamento', 'negociacao')
          AND p.status IN ('aprovado', 'recusado', 'cancelado')
        RETURNING o.id, o.etapa`, [casaId]);
    for (const f of fechados.rows) await evento(c, casaId, f.id, 'orcamento', f.etapa, f.etapa === 'ganho' ? 'orçamento aprovado' : 'orçamento recusado', null);
    return { presos: presos.rowCount, novos: novos.length, fechados: fechados.rowCount };
  });
}

const CAMPOS = `o.id, o.numero, o.cliente_id, COALESCE(c.nome, o.contato_nome) AS nome, COALESCE(c.telefone, o.contato_tel) AS telefone,
  o.titulo, o.valor::float AS valor, o.etapa, o.origem, o.proxima_acao, o.proxima_data::text AS proxima_data, o.proposta_id,
  p.numero AS proposta_numero, o.venda_id, o.motivo_perda, o.motivo_texto, o.responsavel_id, r.nome AS responsavel,
  o.criado_em, o.etapa_desde, o.fechado_em, (o.cliente_id IS NULL) AS lead`;
const DE = `FROM oportunidade o LEFT JOIN cliente c ON c.id = o.cliente_id LEFT JOIN proposta p ON p.id = o.proposta_id
  LEFT JOIN pessoa r ON r.id = o.responsavel_id`;

/** O quadro: abertas e as fechadas dos últimos 30 dias. `responsavelId` filtra (vendedor vê as dele). */
export async function quadro(casaId, { responsavelId = null } = {}) {
  return (await consulta(
    `SELECT ${CAMPOS} ${DE}
      WHERE o.casa_id = $1 AND ($2::uuid IS NULL OR o.responsavel_id = $2)
        AND (o.fechado_em IS NULL OR o.fechado_em > now() - interval '30 days')
      ORDER BY o.proxima_data NULLS LAST, o.etapa_desde`, [casaId, responsavelId])).rows;
}

export async function oportunidadeDaCasa(casaId, id) {
  const o = (await consulta(`SELECT ${CAMPOS} ${DE} WHERE o.id = $1 AND o.casa_id = $2`, [id, casaId])).rows[0];
  if (!o) return null;
  o.eventos = (await consulta(
    `SELECT e.de, e.para, e.texto, e.criado_em, pe.nome AS pessoa FROM oportunidade_evento e LEFT JOIN pessoa pe ON pe.id = e.pessoa_id
      WHERE e.oportunidade_id = $1 ORDER BY e.criado_em`, [id])).rows;
  return o;
}

export async function oportunidadesDoCliente(casaId, clienteId) {
  return (await consulta(`SELECT ${CAMPOS} ${DE} WHERE o.casa_id = $1 AND o.cliente_id = $2 ORDER BY o.fechado_em NULLS FIRST, o.criado_em DESC LIMIT 10`, [casaId, clienteId])).rows;
}

/**
 * Os números do funil num período (fechadas entre `de` e `ate`) e o que está
 * aberto agora. Pura sobre as linhas: o teste chama `resumoDoFunil` direto.
 */
export function resumoDoFunil(linhas, { de, ate, hoje }) {
  const abertas = linhas.filter((o) => ABERTAS.includes(o.etapa));
  // o dia do fechamento no horário de Brasília (em UTC, a noite daqui já é amanhã)
  const diaLocal = (ts) => new Date(ts).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const noPeriodo = (o) => o.fechado_em && diaLocal(o.fechado_em) >= de && diaLocal(o.fechado_em) <= ate;
  const ganhas = linhas.filter((o) => o.etapa === 'ganho' && noPeriodo(o));
  const perdidas = linhas.filter((o) => o.etapa === 'perdido' && noPeriodo(o));
  const soma = (l) => Math.round(l.reduce((s, o) => s + Number(o.valor || 0), 0) * 100) / 100;
  const dias = (o) => Math.max(0, Math.round((new Date(o.fechado_em) - new Date(o.criado_em)) / 86400000));
  const porEtapa = Object.fromEntries(ABERTAS.map((e) => [e, { quantas: 0, valor: 0 }]));
  for (const o of abertas) { porEtapa[o.etapa].quantas++; porEtapa[o.etapa].valor = Math.round((porEtapa[o.etapa].valor + Number(o.valor || 0)) * 100) / 100; }
  const motivos = {};
  for (const o of perdidas) motivos[o.motivo_perda] = (motivos[o.motivo_perda] ?? 0) + 1;
  const porOrigem = {};
  for (const o of [...ganhas, ...perdidas]) {
    const k = o.origem ?? 'sem';
    porOrigem[k] ??= { ganhas: 0, perdidas: 0, valor: 0 };
    if (o.etapa === 'ganho') { porOrigem[k].ganhas++; porOrigem[k].valor += Number(o.valor || 0); } else porOrigem[k].perdidas++;
  }
  return {
    abertas: abertas.length,
    valorAberto: soma(abertas),
    previsto: Math.round(abertas.reduce((s, o) => s + Number(o.valor || 0) * ETAPAS[o.etapa].prob / 100, 0) * 100) / 100,
    ganhas: ganhas.length, valorGanho: soma(ganhas), perdidas: perdidas.length, valorPerdido: soma(perdidas),
    conversao: ganhas.length + perdidas.length ? Math.round((ganhas.length / (ganhas.length + perdidas.length)) * 100) : null,
    diasAteFechar: ganhas.length ? Math.round(ganhas.reduce((s, o) => s + dias(o), 0) / ganhas.length) : null,
    atrasadas: abertas.filter((o) => o.proxima_data && o.proxima_data < hoje).length,
    semProximo: abertas.filter((o) => !o.proxima_data).length,
    porEtapa, motivos, porOrigem,
  };
}

/** As linhas para o resumo: abertas + fechadas no período. */
export async function linhasDoFunil(casaId, de, { responsavelId = null } = {}) {
  return (await consulta(
    `SELECT o.etapa, o.valor::float AS valor, o.origem, o.motivo_perda, o.criado_em, o.fechado_em, o.proxima_data::text AS proxima_data
       FROM oportunidade o WHERE o.casa_id = $1 AND ($3::uuid IS NULL OR o.responsavel_id = $3)
        AND (o.fechado_em IS NULL OR o.fechado_em >= $2::date)`, [casaId, de, responsavelId])).rows;
}

export const rotuloOrigem = (k) => ORIGENS_OP[k] ?? null;
