/**
 * Gestão multiempresas (planos Empresa+): várias empresas na mesma conta.
 *
 * A MATRIZ é a conta que assina e paga; as outras são filiais (casa.matriz_id)
 * e usam o plano da matriz (assinatura.js → planoDaCasa). Cada empresa tem os
 * próprios dados — clientes, estoque, caixa, notas — e o painel consolidado
 * soma todas.
 *
 * Trocar de empresa: só o TITULAR da matriz. A sessão nova é da pessoa
 * titular da empresa de destino e guarda quem trocou (sessao.dono_pessoa_id):
 * é isso que deixa voltar e trocar de novo, e nada mais abre esse caminho.
 * O WhatsApp continua falando com a matriz.
 */
import { consulta, transacao } from './banco.js';
import { abreSessao } from './acesso.js';

/** A matriz desta empresa (ela mesma, se não for filial). */
async function raiz(casaId) {
  const r = (await consulta('SELECT id, matriz_id FROM casa WHERE id = $1', [casaId])).rows[0];
  return r ? (r.matriz_id ?? r.id) : null;
}

/**
 * Quem está na sessão pode gerir as empresas? O titular da matriz (direto) ou
 * quem entrou numa filial trocando de empresa (dono_pessoa_id).
 * Devolve { raizId, donoPessoaId } ou null.
 */
export async function quemGere(dono) {
  const casaRaiz = await raiz(dono.casaId);
  if (!casaRaiz) return null;
  const pessoaDono = dono.donoPessoaId ?? dono.pessoaId;
  const p = (await consulta(`SELECT id FROM pessoa WHERE id = $1 AND casa_id = $2 AND papel = 'titular'`, [pessoaDono, casaRaiz])).rows[0];
  return p ? { raizId: casaRaiz, donoPessoaId: p.id } : null;
}

/** As empresas do grupo, a matriz primeiro, com o resumo do mês de cada uma. */
export async function empresasDoGrupo(raizId, hoje) {
  const mes = `${hoje.slice(0, 7)}-01`;
  return (await consulta(
    `SELECT c.id, c.negocio_nome AS nome, c.cnpj, c.matriz_id IS NULL AS principal, c.criada_em,
            COALESCE((SELECT sum(v.total) FROM venda v WHERE v.casa_id = c.id AND v.status = 'confirmada' AND v.data >= $2::date AND v.data <= $3::date), 0)::float AS vendas_mes,
            COALESCE((SELECT count(*) FROM venda v WHERE v.casa_id = c.id AND v.status = 'confirmada' AND v.data >= $2::date AND v.data <= $3::date), 0)::int AS qtd_vendas,
            COALESCE((SELECT sum(m.valor - COALESCE(m.valor_baixado, 0)) FROM movimento m WHERE m.casa_id = c.id AND m.tipo = 'entrada' AND m.situacao = 'pendente'), 0)::float AS a_receber,
            COALESCE((SELECT sum(m.valor - COALESCE(m.valor_baixado, 0)) FROM movimento m WHERE m.casa_id = c.id AND m.tipo = 'saida' AND m.situacao = 'pendente' AND m.data_caixa <= $3::date + 7), 0)::float AS a_pagar_7d,
            (SELECT count(*) FROM cliente k WHERE k.casa_id = c.id)::int AS clientes
       FROM casa c WHERE c.id = $1 OR c.matriz_id = $1
      ORDER BY (c.matriz_id IS NULL) DESC, c.criada_em`, [raizId, mes, hoje])).rows;
}

/** O total do grupo (o painel consolidado). Pura. */
export function consolidado(empresas) {
  const s = (k) => empresas.reduce((t, e) => t + Number(e[k] ?? 0), 0);
  return { vendas_mes: s('vendas_mes'), qtd_vendas: s('qtd_vendas'), a_receber: s('a_receber'), a_pagar_7d: s('a_pagar_7d'), clientes: s('clientes') };
}

/** Valida o formulário de empresa nova. */
export function validaEmpresa(e) {
  const erros = {};
  const nome = String(e.nome ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (nome.length < 2) erros.nome = 'Escreva o nome da empresa.';
  const tipo = ['produto', 'servico', 'ambos'].includes(e.tipo) ? e.tipo : 'ambos';
  const cnpj = String(e.cnpj ?? '').replace(/\D/g, '');
  if (cnpj && cnpj.length !== 14 && cnpj.length !== 11) erros.cnpj = 'CNPJ com 14 dígitos (ou CPF com 11), ou deixe em branco.';
  return Object.keys(erros).length ? { erros } : { dados: { nome, tipo, cnpj: cnpj || null } };
}

/**
 * Cria uma filial no grupo, dentro do limite do plano. O titular da filial é a
 * mesma pessoa (sem telefone nem e-mail: entra trocando de empresa).
 */
export async function criaEmpresa(raizId, donoPessoaId, dados, { limite }) {
  return transacao(async (c) => {
    const ja = (await c.query('SELECT count(*)::int n FROM casa WHERE id = $1 OR matriz_id = $1', [raizId])).rows[0].n;
    if (ja >= limite) return { erro: `O seu plano permite ${limite} empresa${limite === 1 ? '' : 's'}. Para mais, fale com a gente.` };
    if (dados.cnpj && (await c.query('SELECT 1 FROM casa WHERE (id = $1 OR matriz_id = $1) AND cnpj = $2', [raizId, dados.cnpj])).rowCount) {
      return { erros: { cnpj: 'Este CNPJ já é de uma empresa sua.' } };
    }
    const dono = (await c.query('SELECT nome, termos_versao, termos_em FROM pessoa WHERE id = $1', [donoPessoaId])).rows[0];
    const id = (await c.query(
      `INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, cnpj, matriz_id, plano)
       VALUES ($1, $1, $2, false, false, $3, $4, 'nenhum') RETURNING id`, [dados.nome, dados.tipo, dados.cnpj, raizId])).rows[0].id;
    await c.query(
      `INSERT INTO pessoa (casa_id, nome, papel, entrou_em, termos_versao, termos_em) VALUES ($1, $2, 'titular', now(), $3, $4)`,
      [id, dono?.nome ?? 'Titular', dono?.termos_versao ?? null, dono?.termos_em ?? null]);
    await c.query(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1, 'Caixa', 'dinheiro', 'negocio')`, [id]);
    return { ok: true, id };
  });
}

/** Troca de empresa: abre a sessão na empresa de destino, se ela é do grupo. */
export async function entraNaEmpresa(dono, destinoId, aparelho) {
  const g = await quemGere(dono);
  if (!g) return { erro: 'Só o titular da empresa principal troca de empresa.' };
  const alvo = (await consulta('SELECT id FROM casa WHERE id = $1 AND (id = $2 OR matriz_id = $2)', [destinoId, g.raizId])).rows[0];
  if (!alvo) return { erro: 'Empresa não encontrada.' };
  const pessoa = destinoId === g.raizId
    ? g.donoPessoaId
    : (await consulta(`SELECT id FROM pessoa WHERE casa_id = $1 AND papel = 'titular' ORDER BY entrou_em LIMIT 1`, [destinoId])).rows[0]?.id;
  if (!pessoa) return { erro: 'Esta empresa não tem titular.' };
  const s = await abreSessao(destinoId, pessoa, aparelho, 'senha', destinoId === g.raizId ? null : g.donoPessoaId);
  return { ok: true, sessao: s.sessao };
}
