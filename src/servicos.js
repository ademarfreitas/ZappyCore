/**
 * Serviços: o que a empresa vende que não é mercadoria.
 *
 * O serviço é um item do MESMO catálogo dos produtos (produto.tipo =
 * 'servico') — é assim que ele entra na venda, na margem, na curva ABC e na
 * busca do WhatsApp sem nenhuma dessas partes mudar. O que é só de serviço
 * (unidade de cobrança, duração, descrição para o orçamento) mora em
 * `servico_detalhe`, uma linha ao lado. Serviço não tem estoque.
 */
import { consulta, transacao } from './banco.js';
import { achaProduto, chaveDoProduto } from './estoque.js';
import { numeroDito } from './importar.js';
import { codigoNacionalValido, itemLista, nbsValido } from './fiscal/regras.js';

export const UNIDADES = [
  ['servico', 'por serviço'],
  ['hora', 'por hora'],
  ['visita', 'por visita'],
  ['dia', 'por dia'],
  ['mes', 'por mês'],
  ['projeto', 'por projeto'],
];
export const UNIDADE = Object.fromEntries(UNIDADES);
/** "2 horas", "1 visita" — como a quantidade aparece no orçamento. */
export function comUnidade(qtd, unidade) {
  const n = Number(qtd);
  const f = n.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
  const nomes = { hora: ['hora', 'horas'], visita: ['visita', 'visitas'], dia: ['dia', 'dias'], mes: ['mês', 'meses'], projeto: ['projeto', 'projetos'] }[unidade];
  return nomes ? `${f} ${n === 1 ? nomes[0] : nomes[1]}` : f;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cent = (v) => Math.round(Number(v) * 100) / 100;
const n = (v) => Number(v ?? 0);

/** O formulário do serviço. Devolve TODOS os erros de uma vez. */
export function validaServico(e) {
  const erros = {};
  const t = (k) => String(e?.[k] ?? '').replace(/\s+/g, ' ').trim();
  const nome = t('nome').slice(0, 80);
  if (!nome) erros.nome = 'Nome é obrigatório.';
  const dinheiro = (k, rot, obrig) => {
    if (!t(k)) { if (obrig) erros[k] = `${rot} é obrigatório.`; return null; }
    const v = numeroDito(t(k));
    if (v === undefined || v === null) { erros[k] = `${rot} precisa ser um número. Ex.: 150,00`; return null; }
    if (v < 0) { erros[k] = `${rot} não pode ser negativo.`; return null; }
    if (v > 10_000_000) { erros[k] = `${rot} alto demais.`; return null; }
    return cent(v);
  };
  const preco = dinheiro('preco', 'Preço', true);
  const custo = dinheiro('custo', 'Custo', false);
  const unidade = t('unidade') || 'servico';
  if (!UNIDADE[unidade]) erros.unidade = 'Escolha como o serviço é cobrado.';
  let duracao = null;
  if (t('duracao')) {
    const d = numeroDito(t('duracao'));
    if (!Number.isInteger(d) || d <= 0 || d > 100000) erros.duracao = 'Duração em minutos, um número inteiro. Ex.: 60';
    else duracao = d;
  }
  const descricao = String(e?.descricao ?? '').replace(/\r/g, '').trim().slice(0, 1000) || null;
  // nota fiscal (opcional): vazio = usa o padrão da empresa
  const soDigitos = (k) => t(k).replace(/\D/g, '');
  const codigoNacional = soDigitos('codigo_nacional') || null;
  if (codigoNacional && !codigoNacionalValido(codigoNacional)) erros.codigo_nacional = 'Código de tributação nacional tem 6 dígitos (ex.: 010701).';
  const itemListaDigitado = t('item_lista');
  const itemDaLista = itemListaDigitado ? itemLista(itemListaDigitado) : null;
  if (itemListaDigitado && !itemDaLista) erros.item_lista = 'Item da lista da LC 116, como 01.07.';
  const nbs = soDigitos('nbs') || null;
  if (nbs && !nbsValido(nbs)) erros.nbs = 'NBS tem 9 dígitos.';
  let iss = null;
  if (t('iss_aliquota')) {
    iss = Number(t('iss_aliquota').replace('%', '').replace(',', '.'));
    if (!Number.isFinite(iss) || iss < 0 || iss > 5) erros.iss_aliquota = 'Alíquota do ISS entre 0 e 5%.';
  }
  const fiscal = { codigo_nacional: codigoNacional, item_lista: itemDaLista, codigo_municipal: t('codigo_municipal').slice(0, 20) || null, nbs, iss_aliquota: iss };
  if (Object.keys(erros).length) return { ok: false, erros };
  return { ok: true, dados: { nome, preco, custo, unidade, duracao, descricao, fiscal } };
}

/**
 * Cadastra (sem `id`) ou atualiza (com `id`). Nome que já é de um PRODUTO é
 * recusado: o mesmo nome em dois itens faria "vendi 1 X" achar o errado.
 */
export async function salvaServico(casaId, d, id = null) {
  return transacao(async (c) => {
    const mesmoNome = await achaProduto(casaId, d.nome, c);
    if (mesmoNome && mesmoNome.id !== id) {
      return { erros: { nome: mesmoNome.tipo === 'produto'
        ? `Já existe um produto chamado "${mesmoNome.nome}". Use outro nome para o serviço.`
        : `Já existe um serviço chamado "${mesmoNome.nome}".` } };
    }
    let pid = id;
    if (id) {
      const r = await c.query(
        `UPDATE produto SET nome = $3, chave = $4, preco = $5, custo = COALESCE($6, custo), atualizado_em = now()
          WHERE id = $1 AND casa_id = $2 AND tipo = 'servico' RETURNING id`,
        [id, casaId, d.nome, chaveDoProduto(d.nome), d.preco, d.custo]);
      if (!r.rowCount) return { erros: { _: 'Não achei esse serviço.' } };
    } else {
      pid = (await c.query(
        `INSERT INTO produto (casa_id, nome, chave, tipo, preco, custo)
         VALUES ($1, $2, $3, 'servico', $4, COALESCE($5::numeric, 0)) RETURNING id`,
        [casaId, d.nome, chaveDoProduto(d.nome), d.preco, d.custo])).rows[0].id;
    }
    const f = d.fiscal ?? {};
    await c.query(
      `INSERT INTO servico_detalhe (produto_id, casa_id, unidade, duracao_min, descricao, codigo_nacional, item_lista, codigo_municipal, nbs, iss_aliquota)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (produto_id) DO UPDATE SET unidade = $3, duracao_min = $4, descricao = $5,
         codigo_nacional = $6, item_lista = $7, codigo_municipal = $8, nbs = $9, iss_aliquota = $10`,
      [pid, casaId, d.unidade, d.duracao, d.descricao, f.codigo_nacional ?? null, f.item_lista ?? null, f.codigo_municipal ?? null, f.nbs ?? null, f.iss_aliquota ?? null]);
    return { id: pid, novo: !id };
  });
}

/** Um serviço, para a ficha. */
export async function servicoDaCasa(casaId, id) {
  if (!UUID.test(String(id ?? ''))) return null;
  const x = (await consulta(
    `SELECT p.id, p.nome, p.preco, p.custo, p.ativo, p.criado_em::date::text AS desde,
            COALESCE(s.unidade, 'servico') AS unidade, s.duracao_min, s.descricao,
            s.codigo_nacional, s.item_lista, s.codigo_municipal, s.nbs, s.iss_aliquota
       FROM produto p LEFT JOIN servico_detalhe s ON s.produto_id = p.id
      WHERE p.id = $1 AND p.casa_id = $2 AND p.tipo = 'servico'`, [id, casaId])).rows[0];
  if (!x) return null;
  return { id: x.id, nome: x.nome, preco: n(x.preco), custo: n(x.custo), ativo: x.ativo, desde: x.desde,
    unidade: x.unidade, duracao: x.duracao_min, descricao: x.descricao,
    fiscal: { codigo_nacional: x.codigo_nacional, item_lista: x.item_lista, codigo_municipal: x.codigo_municipal, nbs: x.nbs,
      iss_aliquota: x.iss_aliquota === null || x.iss_aliquota === undefined ? null : n(x.iss_aliquota) } };
}

export function valoresDoServico(s) {
  const br = (v) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const f = s.fiscal ?? {};
  return { nome: s.nome, preco: br(s.preco), custo: s.custo ? br(s.custo) : '', unidade: s.unidade,
    duracao: s.duracao ? String(s.duracao) : '', descricao: s.descricao ?? '',
    codigo_nacional: f.codigo_nacional ?? '', item_lista: f.item_lista ?? '', codigo_municipal: f.codigo_municipal ?? '', nbs: f.nbs ?? '',
    iss_aliquota: f.iss_aliquota === null || f.iss_aliquota === undefined ? '' : String(f.iss_aliquota).replace('.', ',') };
}

/** A aba Serviços: o catálogo com o que cada um vendeu no período. */
export async function relServicos(casaId, periodo) {
  const r = await consulta(
    `SELECT p.id, p.nome, p.preco, p.custo, COALESCE(s.unidade, 'servico') AS unidade, s.duracao_min, s.descricao,
            COALESCE(v.qtd, 0) AS vendidos, COALESCE(v.receita, 0) AS receita, v.ultima
       FROM produto p
       LEFT JOIN servico_detalhe s ON s.produto_id = p.id
       LEFT JOIN LATERAL (
         SELECT SUM(vi.quantidade) AS qtd, SUM(vi.total) AS receita, MAX(ve.data)::text AS ultima
           FROM venda_item vi JOIN venda ve ON ve.id = vi.venda_id
          WHERE vi.produto_id = p.id AND ve.status = 'confirmada' AND ve.data BETWEEN $2 AND $3) v ON true
      WHERE p.casa_id = $1 AND p.tipo = 'servico' AND p.ativo
      ORDER BY COALESCE(v.receita, 0) DESC, p.nome`, [casaId, periodo.de, periodo.ate]);
  const linhas = r.rows.map((x) => ({
    id: x.id, nome: x.nome, preco: n(x.preco), custo: n(x.custo),
    margem: n(x.preco) > 0 && n(x.custo) > 0 ? Math.round(((n(x.preco) - n(x.custo)) / n(x.preco)) * 1000) / 10 : null,
    unidade: x.unidade, duracao: x.duracao_min, descricao: x.descricao,
    vendidos: n(x.vendidos), receita: n(x.receita), ultima: x.ultima,
  }));
  return {
    periodo,
    linhas,
    total: {
      servicos: linhas.length,
      receita: cent(linhas.reduce((s, l) => s + l.receita, 0)),
      vendidos: linhas.filter((l) => l.vendidos > 0).length,
    },
  };
}

/** Para o orçamento: os itens do catálogo (serviços primeiro) com preço e unidade. */
export async function catalogoParaOrcamento(casaId) {
  return (await consulta(
    `SELECT p.id, p.nome, p.tipo, p.preco, COALESCE(s.unidade, CASE WHEN p.tipo = 'servico' THEN 'servico' END) AS unidade
       FROM produto p LEFT JOIN servico_detalhe s ON s.produto_id = p.id
      WHERE p.casa_id = $1 AND p.ativo
      ORDER BY (p.tipo = 'servico') DESC, p.nome LIMIT 500`, [casaId])).rows
    .map((x) => ({ id: x.id, nome: x.nome, tipo: x.tipo, preco: n(x.preco), unidade: x.unidade }));
}
