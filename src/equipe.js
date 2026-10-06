/**
 * Minha Equipe: funcionários, cargos, salários e quem entra no sistema.
 *
 * Dois conceitos que parecem um e não são:
 *   · funcionário — quem trabalha no negócio (tabela `funcionario`). Tem cargo
 *     e salário, aparece na folha e pode ser o vendedor de uma venda.
 *   · usuário     — quem ENTRA no Zappy Core (tabela `pessoa`): manda
 *     mensagem para o WhatsApp, abre o painel. Todo usuário é funcionário;
 *     nem todo funcionário é usuário.
 *
 * Dar acesso é abrir os dados da empresa para um número de WhatsApp, então as
 * regras daqui são de segurança, não de conveniência:
 *   · quem mexe na equipe e quem vê salário é decidido em perfis.js;
 *   · o número não pode já estar em OUTRA empresa (um WhatsApp, uma empresa —
 *     é assim que a mensagem sabe de quem é);
 *   · o limite de pessoas do plano vale para quem tem acesso;
 *   · o titular não perde o acesso nem é desligado por aqui.
 */
import { consulta, transacao } from './banco.js';
import { paraWhats, nacional, variacoes } from './telefone.js';
import { numeroDito } from './importar.js';
import { acessoDe } from './perfis.js';

export const CARGOS = [
  ['proprietario', 'Proprietário'],
  ['gerente', 'Gerente'],
  ['vendedor', 'Vendedor'],
  ['escritorio', 'Escritório'],
];
export const CARGO = Object.fromEntries(CARGOS);

const cent = (v) => Math.round(Number(v) * 100) / 100;
const n = (v) => Number(v ?? 0);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/;

/** Todas as formas do mesmo número, para achar o dono com ou sem o nono dígito. */
function formasDo(tel) {
  const nac = nacional(`+${tel}`);
  return [...new Set([tel, ...(nac ? variacoes(nac).map((v) => `55${v}`) : [])])];
}

/**
 * O formulário, do texto para os dados. Devolve TODOS os erros de uma vez.
 * `acesso`: a pessoa vai entrar no sistema — aí o WhatsApp é obrigatório,
 * porque é por ele que ela fala com o Zappy Core e recebe o link do painel.
 */
export function validaMembro(e, { editando = false } = {}) {
  const erros = {};
  const t = (k) => String(e?.[k] ?? '').replace(/\s+/g, ' ').trim();
  const nome = t('nome').slice(0, 80);
  if (!nome) erros.nome = 'Nome é obrigatório.';

  let telefone = null;
  if (t('telefone')) {
    telefone = paraWhats(t('telefone'));
    if (!telefone) erros.telefone = 'Número não reconhecido. Mande com DDD: 11 99999-8888.';
  }

  let email = null;
  if (t('email')) {
    email = t('email').toLowerCase().slice(0, 120);
    if (!EMAIL.test(email)) erros.email = 'E-mail não parece válido. Ex.: ana@gmail.com';
  }

  const endereco = t('endereco').slice(0, 200) || null;

  const cargo = t('cargo');
  if (!CARGO[cargo]) erros.cargo = 'Escolha o cargo.';

  let salario = null;
  if (t('salario')) {
    const s = numeroDito(t('salario'));
    if (s === undefined || s === null) erros.salario = 'Salário precisa ser um número. Ex.: 2.500,00';
    else if (s < 0) erros.salario = 'Salário não pode ser negativo.';
    else if (s > 1_000_000) erros.salario = 'Salário alto demais.';
    else salario = cent(s);
  }

  const acesso = t('acesso') === 'sim';
  if (acesso && !telefone && !erros.telefone) {
    erros.telefone = 'Para entrar no sistema precisa do WhatsApp: é por ele que a pessoa fala com o Zappy Core.';
  }
  const ativo = editando ? t('ativo') !== 'nao' : true;

  if (Object.keys(erros).length) return { ok: false, erros };
  return { ok: true, dados: { nome, telefone, email, endereco, cargo, salario, acesso, ativo } };
}

/**
 * Quem tem acesso e ainda não está na equipe entra nela (o titular como
 * proprietário). Idempotente: roda a cada leitura e não duplica ninguém.
 * Cobre a conta criada depois da migração e a pessoa criada por outro caminho.
 */
export async function garanteEquipe(casaId, c = null) {
  const q = c ? c.query.bind(c) : consulta;
  await q(
    `INSERT INTO funcionario (casa_id, pessoa_id, nome, telefone, email, cargo)
     SELECT p.casa_id, p.id, p.nome, p.telefone, p.email,
            CASE WHEN p.papel = 'titular' THEN 'proprietario' ELSE 'escritorio' END
       FROM pessoa p
      WHERE p.casa_id = $1 AND NOT EXISTS (SELECT 1 FROM funcionario f WHERE f.pessoa_id = p.id)
     ON CONFLICT (pessoa_id) DO NOTHING`, [casaId]);
}

/** Pode mexer na equipe? A regra é a de perfis.js (Proprietário e Gerente). */
export async function podeGerir(casaId, pessoaId) {
  if (!pessoaId) return false;
  return (await acessoDe(casaId, pessoaId)).pode('equipe.gerir');
}

/** A tela: todos da equipe, os usuários entre eles, e a folha. */
export async function equipeDaCasa(casaId, hoje) {
  await garanteEquipe(casaId);
  const mes = `${hoje.slice(0, 7)}-01`;
  const r = await consulta(
    `SELECT f.id, f.nome, f.telefone, f.email, f.endereco, f.cargo, f.salario, f.ativo, f.criado_em::text AS desde,
            p.id AS pessoa_id, p.papel, p.entrou_em::text AS entrou_em, p.termos_versao,
            (SELECT count(*) FROM sessao s WHERE s.pessoa_id = p.id AND s.encerrada_em IS NULL AND s.expira_em > now()) AS sessoes,
            (SELECT max(o.criada_em)::text FROM operacao o WHERE o.pessoa_id = p.id) AS ultimo_lancamento,
            (SELECT count(*) FROM venda v WHERE v.vendedor_id = f.id AND v.status = 'confirmada' AND v.data >= $2::date) AS vendas_mes,
            (SELECT COALESCE(sum(v.total), 0) FROM venda v WHERE v.vendedor_id = f.id AND v.status = 'confirmada' AND v.data >= $2::date) AS vendido_mes
       FROM funcionario f LEFT JOIN pessoa p ON p.id = f.pessoa_id
      WHERE f.casa_id = $1
      ORDER BY f.ativo DESC, (p.papel = 'titular') DESC NULLS LAST,
               array_position(ARRAY['proprietario','gerente','vendedor','escritorio'], f.cargo), f.nome`,
    [casaId, mes]);
  const membros = r.rows.map((x) => ({
    id: x.id,
    nome: x.nome,
    cargo: x.cargo,
    // o número inteiro não vai para a lista: só o final, como no WhatsApp
    telefone: x.telefone ? `…${String(x.telefone).slice(-4)}` : null,
    email: x.email,
    endereco: x.endereco,
    salario: x.salario === null ? null : n(x.salario),
    ativo: x.ativo,
    desde: x.desde,
    acesso: !!x.pessoa_id,
    titular: x.papel === 'titular',
    // adicionado pelo site e ainda não mandou mensagem: o acesso existe, mas não foi usado
    aguardando: !!x.pessoa_id && x.papel !== 'titular' && !x.termos_versao,
    sessoes: Number(x.sessoes ?? 0),
    ultimoLancamento: x.ultimo_lancamento,
    vendasMes: Number(x.vendas_mes),
    vendidoMes: n(x.vendido_mes),
  }));
  const ativos = membros.filter((m) => m.ativo);
  return {
    membros,
    total: {
      pessoas: membros.filter((m) => m.acesso).length,
      funcionarios: ativos.length,
      desligados: membros.length - ativos.length,
      folha: cent(ativos.reduce((s, m) => s + (m.salario ?? 0), 0)),
      semSalario: ativos.filter((m) => m.salario === null).length,
    },
  };
}

/** Um da equipe, para a ficha (com o número inteiro — só quem gere abre a ficha). */
export async function membroDaCasa(casaId, id) {
  if (!UUID.test(String(id ?? ''))) return null;
  const x = (await consulta(
    `SELECT f.*, f.criado_em::text AS desde, p.papel FROM funcionario f LEFT JOIN pessoa p ON p.id = f.pessoa_id
      WHERE f.id = $1 AND f.casa_id = $2`, [id, casaId])).rows[0];
  if (!x) return null;
  return {
    id: x.id, nome: x.nome, telefone: x.telefone, email: x.email, endereco: x.endereco, cargo: x.cargo,
    salario: x.salario === null ? null : n(x.salario), ativo: x.ativo, desde: x.desde,
    pessoaId: x.pessoa_id, acesso: !!x.pessoa_id, titular: x.papel === 'titular',
  };
}

/** Os dados do banco no formato do formulário. */
export function valoresDoMembro(m) {
  return {
    nome: m.nome, telefone: m.telefone ?? '', email: m.email ?? '', endereco: m.endereco ?? '', cargo: m.cargo,
    salario: m.salario === null ? '' : m.salario.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    acesso: m.acesso ? 'sim' : '', ativo: m.ativo ? 'sim' : 'nao',
  };
}

/**
 * Confere e cria o acesso (a pessoa). Dentro da transação de quem chamou.
 * Devolve `{ erros }` ou `{ pessoaId }`.
 */
async function daAcesso(c, casaId, d, limite) {
  const donos = (await c.query(
    'SELECT casa_id, nome FROM pessoa WHERE telefone = ANY($1)', [formasDo(d.telefone)])).rows;
  if (donos.some((p) => p.casa_id !== casaId)) {
    return { erros: { telefone: 'Esse WhatsApp já usa o Zappy Core em outra empresa. Cada número entra em uma empresa só.' } };
  }
  if (donos.length) return { erros: { telefone: `Esse WhatsApp já tem acesso a esta empresa (${donos[0].nome}).` } };
  if (d.email) {
    const dono = (await c.query('SELECT 1 FROM pessoa WHERE lower(email) = $1', [d.email])).rowCount;
    if (dono) return { erros: { email: 'Esse e-mail já é o login de outra pessoa no Zappy Core.' } };
  }
  const quantos = Number((await c.query('SELECT count(*) AS n FROM pessoa WHERE casa_id = $1', [casaId])).rows[0].n);
  if (limite !== null && limite !== undefined && Number.isFinite(limite) && quantos >= limite) {
    return { erros: { acesso: `O seu plano permite ${limite} ${limite === 1 ? 'pessoa' : 'pessoas'} com acesso, e já são ${quantos}. Cadastre sem acesso ou veja os planos.` } };
  }
  const p = (await c.query(
    `INSERT INTO pessoa (casa_id, nome, telefone, email, papel, convidada_em)
     VALUES ($1, $2, $3, $4, 'adulto', now()) RETURNING id`,
    [casaId, d.nome, d.telefone, d.email])).rows[0];
  return { pessoaId: p.id };
}

/** O mesmo WhatsApp em dois funcionários ativos da empresa é quase sempre erro de digitação. */
async function telefoneRepetido(c, casaId, tel, exceto = null) {
  if (!tel) return null;
  return (await c.query(
    `SELECT nome FROM funcionario WHERE casa_id = $1 AND ativo AND telefone = ANY($2)
        AND ($3::uuid IS NULL OR id <> $3::uuid) LIMIT 1`,
    [casaId, formasDo(tel), exceto])).rows[0]?.nome ?? null;
}

/** "+ Adicionar usuário". Devolve `{ id }` ou `{ erros }`. */
export async function adicionaMembro(casaId, d, { limite = null } = {}) {
  return transacao(async (c) => {
    // dois cliques ao mesmo tempo não passam juntos pelo limite do plano
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 22))', [casaId]);
    const repetido = await telefoneRepetido(c, casaId, d.telefone);
    if (repetido) return { erros: { telefone: `Esse WhatsApp já é de ${repetido}, da equipe.` } };
    let pessoaId = null;
    if (d.acesso) {
      const a = await daAcesso(c, casaId, d, limite);
      if (a.erros) throw Object.assign(new Error('recusado'), { erros: a.erros });
      pessoaId = a.pessoaId;
    }
    const f = (await c.query(
      `INSERT INTO funcionario (casa_id, pessoa_id, nome, telefone, email, endereco, cargo, salario)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [casaId, pessoaId, d.nome, d.telefone, d.email, d.endereco, d.cargo, d.salario])).rows[0];
    return { id: f.id };
  }).catch((e) => { if (e.erros) return { erros: e.erros }; throw e; });
}

/**
 * A ficha salva. Dar acesso cria a pessoa; tirar apaga a pessoa (as sessões
 * caem em cascata, na hora) e a conversa dela — o funcionário e as vendas
 * dele ficam. Desligar tira o acesso também.
 */
export async function atualizaMembro(casaId, id, d, { limite = null } = {}) {
  return transacao(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 22))', [casaId]);
    const atual = (await c.query(
      `SELECT f.id, f.pessoa_id, p.papel, p.telefone AS tel_pessoa FROM funcionario f LEFT JOIN pessoa p ON p.id = f.pessoa_id
        WHERE f.id = $1 AND f.casa_id = $2 FOR UPDATE OF f`, [id, casaId])).rows[0];
    if (!atual) return { erros: { _: 'Não achei essa pessoa na equipe.' } };
    const titular = atual.papel === 'titular';
    if (titular && (!d.acesso || !d.ativo)) {
      return { erros: { acesso: 'O titular é o dono da conta: não perde o acesso nem é desligado por aqui.' } };
    }
    if (d.ativo) {
      const repetido = await telefoneRepetido(c, casaId, d.telefone, id);
      if (repetido) return { erros: { telefone: `Esse WhatsApp já é de ${repetido}, da equipe.` } };
    }
    const falha = (erros) => { throw Object.assign(new Error('recusado'), { erros }); };
    let pessoaId = atual.pessoa_id;
    const querAcesso = d.acesso && d.ativo;

    if (querAcesso && !pessoaId) {
      const a = await daAcesso(c, casaId, d, limite);
      if (a.erros) falha(a.erros);
      pessoaId = a.pessoaId;
    } else if (querAcesso && pessoaId) {
      // mudou o número ou o e-mail de quem já entra: as mesmas conferências
      if (d.telefone !== atual.tel_pessoa) {
        const outro = (await c.query('SELECT 1 FROM pessoa WHERE telefone = ANY($1) AND id <> $2',
          [formasDo(d.telefone), pessoaId])).rowCount;
        if (outro) falha({ telefone: 'Esse WhatsApp já é o acesso de outra pessoa no Zappy Core.' });
      }
      if (d.email) {
        const outro = (await c.query('SELECT 1 FROM pessoa WHERE lower(email) = $1 AND id <> $2', [d.email, pessoaId])).rowCount;
        if (outro) falha({ email: 'Esse e-mail já é o login de outra pessoa no Zappy Core.' });
      }
      await c.query('UPDATE pessoa SET nome = $2, telefone = $3, email = $4 WHERE id = $1',
        [pessoaId, d.nome, d.telefone, d.email]);
    } else if (!querAcesso && pessoaId) {
      await c.query('DELETE FROM conversa WHERE telefone = $1', [atual.tel_pessoa]);
      await c.query('DELETE FROM pessoa WHERE id = $1 AND casa_id = $2', [pessoaId, casaId]);
      pessoaId = null;
    }

    await c.query(
      `UPDATE funcionario SET pessoa_id = $3, nome = $4, telefone = $5, email = $6, endereco = $7,
              cargo = $8, salario = $9, ativo = $10
        WHERE id = $1 AND casa_id = $2`,
      [id, casaId, pessoaId, d.nome, d.telefone, d.email, d.endereco, d.cargo, d.salario, d.ativo]);
    return { id };
  }).catch((e) => { if (e.erros) return { erros: e.erros }; throw e; });
}

/** Para o campo Vendedor da venda: a equipe ativa. */
export async function vendedoresDaCasa(casaId) {
  await garanteEquipe(casaId);
  return (await consulta(
    `SELECT id, nome, cargo, pessoa_id FROM funcionario WHERE casa_id = $1 AND ativo
      ORDER BY (cargo = 'vendedor') DESC, nome`, [casaId])).rows
    .map((x) => ({ id: x.id, nome: x.nome, cargo: x.cargo, pessoaId: x.pessoa_id }));
}

/** O funcionário de quem está lançando — o vendedor padrão (no site e no WhatsApp). */
export async function funcionarioDaPessoa(casaId, pessoaId) {
  if (!pessoaId) return null;
  await garanteEquipe(casaId);
  return (await consulta('SELECT id FROM funcionario WHERE casa_id = $1 AND pessoa_id = $2 AND ativo',
    [casaId, pessoaId])).rows[0]?.id ?? null;
}
