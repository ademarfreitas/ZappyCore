/**
 * GET  /estoque/nota                    mandar o XML (e as últimas notas)
 * POST /estoque/nota  acao=ler           lê, guarda o XML no servidor e mostra a conferência
 * POST /estoque/nota  acao=conferir      a mesma conferência com outro pedido de compra
 * POST /estoque/nota  acao=importar      dá entrada (estoque, custo, código de barras, fornecedor, contas, pedido)
 * GET  /compras/devolucao               devolução ao fornecedor: o formulário, as últimas e o crédito
 * POST /compras/devolucao               devolve (sai do estoque; vira crédito ou conta a receber)
 *
 * Plano: o recurso "estoque". Permissão: "estoque.movimentar"; as contas a
 * pagar só com "financeiro.lancar"; corrigir o custo e somar frete pago à
 * parte, só com "produtos.editar".
 *
 * O XML NÃO volta do navegador: ao ler, ele fica guardado no servidor
 * (nota_compra_previa, com o SHA-256) e a tela leva só o id. Ao dar entrada,
 * o servidor pega o XML de lá, confere o hash e lê de novo: quantidade e
 * custo nunca vêm da tela.
 */
import { randomBytes, createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { consulta } from '../banco.js';
import { leNotaXml } from './nota-xml.js';
import { guardaXmlDaCompra } from '../contabil/fiscal-pacote.js';
import { previaDaNota, validaEscolhas, importaNota, notasImportadas } from './entrada.js';
import { chaveDoProduto } from '../estoque.js';
import { depositosDaCasa } from '../deposito.js';
import { validaDevolucao, criaDevolucao, devolucoesDaCasa, idsDosProdutos } from './devolucao.js';
import { paginaNotaEnviar, paginaNotaConferir, paginaNotaFeita, paginaDevolucao } from '../html-compras.js';

const reaisTxt = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sha256 = (t) => createHash('sha256').update(t, 'utf8').digest('hex');
/** Quanto tempo o XML lido espera o "Dar entrada". */
const HORAS_DA_PREVIA = 48;

/** Guarda o XML lido no servidor (e limpa os velhos desta empresa). Devolve o id. */
export async function guardaPrevia(casaId, pessoaId, xml) {
  await consulta(`DELETE FROM nota_compra_previa WHERE casa_id = $1 AND criada_em < now() - make_interval(hours => $2)`, [casaId, HORAS_DA_PREVIA]);
  return (await consulta('INSERT INTO nota_compra_previa (casa_id, pessoa_id, sha256, xml) VALUES ($1, $2, $3, $4) RETURNING id',
    [casaId, pessoaId ?? null, sha256(xml), gzipSync(Buffer.from(xml, 'utf8'))])).rows[0].id;
}

/** O XML guardado, conferido pelo hash. { xml, sha256 } ou { erro }. */
export async function lePrevia(casaId, id) {
  if (!UUID.test(String(id ?? ''))) return { erro: 'A nota se perdeu no caminho. Mande o XML de novo.' };
  const r = (await consulta(`SELECT sha256, xml FROM nota_compra_previa WHERE id = $1 AND casa_id = $2 AND criada_em >= now() - make_interval(hours => $3)`, [id, casaId, HORAS_DA_PREVIA])).rows[0];
  if (!r) return { erro: 'A nota se perdeu no caminho (ou passou de 2 dias). Mande o XML de novo.' };
  let xml;
  try { xml = gunzipSync(r.xml).toString('utf8'); } catch { return { erro: 'A nota guardada está danificada. Mande o XML de novo.' }; }
  if (sha256(xml) !== r.sha256) return { erro: 'A nota guardada não confere. Mande o XML de novo.' };
  return { xml, sha256: r.sha256 };
}

export function rotasDeCompras(d) {
  const { donoOuEntrar, html, tokenDoForm, corpoCru, corpoRecusado, cabecalhosSeguros, hojeISO } = d;
  const pagina = (res, fn) => { const n = randomBytes(16).toString('base64'); html(res, fn(n), cabecalhosSeguros(n)); };

  async function envia(req, res, dono, erro = null) {
    const recentes = await notasImportadas(dono.casaId);
    pagina(res, (n) => paginaNotaEnviar({ dono, plano: dono.plano, nonce: n, form: tokenDoForm(req), recentes, erro }));
  }

  async function confere(req, res, dono, { nota, previa, pedidoId = null, erros = [], valores = null, despesasExtras = 0 }) {
    const podeCusto = dono.acesso.pode('produtos.editar');
    const p = await previaDaNota(dono.casaId, nota, { pedidoId, despesasExtras: podeCusto ? despesasExtras : 0 });
    const depositos = (await depositosDaCasa(dono.casaId)).filter((x) => x.ativo);
    pagina(res, (n) => paginaNotaConferir({ dono, plano: dono.plano, nonce: n, form: tokenDoForm(req), nota, p, previa, podeContas: dono.acesso.pode('financeiro.lancar'),
      podeCusto, depositos: depositos.length > 1 ? depositos : [], erros, valores }));
  }

  async function devolucao(req, res, dono, url) {
    const podeReceber = dono.acesso.pode('financeiro.lancar');
    let valores = {}, erros = [], aviso = url.searchParams.get('ok');
    if (req.method === 'POST') {
      let f;
      try { f = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
      if (f.get('form') !== tokenDoForm(req)) { res.writeHead(403).end(); return; }
      valores = { ...Object.fromEntries(f), produto: f.getAll('produto'), quantidade: f.getAll('quantidade'), lote: f.getAll('lote') };
      // o nome escolhido na lista vira o id; o que não casar dá erro na linha
      const nomes = f.getAll('produto');
      const ids = await idsDosProdutos(dono.casaId, nomes);
      // conta a receber é lançamento no financeiro: sem a permissão, só crédito
      const destino = f.get('destino') === 'receber' && !podeReceber ? null : f.get('destino');
      const v = validaDevolucao({ fornecedor: f.get('fornecedor'), nota: f.get('nota'), destino, vencimento: f.get('vencimento'), motivo: f.get('motivo'), deposito: f.get('deposito'),
        produto: nomes.map((n, k) => (String(n).trim() ? ids[k] ?? 'nao-achei' : '')), quantidade: f.getAll('quantidade'), lote: f.getAll('lote') });
      if (!v.ok) erros = v.erros;
      else {
        const r = await criaDevolucao(dono.casaId, v, { pessoaId: dono.pessoaId ?? null, hoje: hojeISO() });
        if (r.erro) erros = [r.erro];
        else {
          const txt = `Devolução nº ${r.numero} a ${r.fornecedor}: ${reaisTxt(r.valor)} ${r.destino === 'credito' ? 'de crédito para a próxima compra' : 'a receber do fornecedor'}.`;
          res.writeHead(303, { location: `/compras/devolucao?ok=${encodeURIComponent(txt)}`, 'cache-control': 'no-store' }).end();
          return;
        }
      }
    }
    const [dados, produtos, depositos] = await Promise.all([devolucoesDaCasa(dono.casaId),
      consulta(`SELECT nome FROM produto WHERE casa_id = $1 AND ativo AND tipo = 'produto' ORDER BY nome LIMIT 3000`, [dono.casaId]), depositosDaCasa(dono.casaId)]);
    const ativos = depositos.filter((x) => x.ativo);
    pagina(res, (n) => paginaDevolucao({ dono, plano: dono.plano, nonce: n, form: tokenDoForm(req), dados, produtos: produtos.rows, depositos: ativos.length > 1 ? ativos : [], podeReceber, valores, erros, aviso }));
  }

  return async function trata(req, res, url) {
    const caminho = url.pathname.replace(/\/+$/, '');
    if (caminho === '/compras/devolucao') {
      if (!['GET', 'POST'].includes(req.method)) { res.writeHead(405).end(); return true; }
      const dono = await donoOuEntrar(req, res);
      if (dono) await devolucao(req, res, dono, url);
      return true;
    }
    if (caminho !== '/estoque/nota') return false;
    if (!['GET', 'POST'].includes(req.method)) { res.writeHead(405).end(); return true; }
    const dono = await donoOuEntrar(req, res);
    if (!dono) return true;
    if (req.method === 'GET') { await envia(req, res, dono); return true; }
    let f;
    try { f = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return true; }
    if (f.get('form') !== tokenDoForm(req)) { res.writeHead(403).end(); return true; }
    const podeContas = dono.acesso.pode('financeiro.lancar');
    const podeCusto = dono.acesso.pode('produtos.editar');
    const acao = f.get('acao');

    if (acao === 'ler') {
      const xml = f.get('xml') ?? '';
      const nota = leNotaXml(xml);
      if (nota.erro) { await envia(req, res, dono, nota.erro); return true; }
      const previa = await guardaPrevia(dono.casaId, dono.pessoaId, xml);
      await confere(req, res, dono, { nota, previa });
      return true;
    }
    if (acao === 'conferir' || acao === 'importar') {
      const g = await lePrevia(dono.casaId, f.get('previa'));
      if (g.erro) { await envia(req, res, dono, g.erro); return true; }
      const nota = leNotaXml(g.xml);
      if (nota.erro) { await envia(req, res, dono, nota.erro); return true; }
      const pedidoId = f.get('pedido') === 'nenhum' ? 'nenhum' : UUID.test(f.get('pedido') ?? '') ? f.get('pedido') : null;
      const despesasExtras = podeCusto ? Math.max(0, Number(String(f.get('despesas') ?? '').replace(/\./g, '').replace(',', '.')) || 0) : 0;
      const valores = Object.fromEntries(f);
      if (acao === 'conferir') { await confere(req, res, dono, { nota, previa: f.get('previa'), pedidoId, valores, despesasExtras }); return true; }
      const p = await previaDaNota(dono.casaId, nota);
      // "somar a um produto que já tenho": o nome escolhido vira o id
      const porChave = new Map(p.produtos.map((x) => [chaveDoProduto(x.nome), x.id]));
      const escolhas = {};
      for (const i of nota.itens) {
        const nomeLigado = f.get(`p_${i.n}`) ?? '';
        escolhas[i.n] = { acao: f.get(`a_${i.n}`), produtoId: porChave.get(chaveDoProduto(nomeLigado)) ?? null, nome: f.get(`nm_${i.n}`), preco: f.get(`pr_${i.n}`), fator: f.get(`f_${i.n}`),
          recebido: f.get(`rc_${i.n}`), lote: f.get(`lt_${i.n}`), validade: f.get(`vl_${i.n}`),
          // o custo só se corrige com permissão: sem ela, o campo é ignorado e vale o da nota
          custo: podeCusto ? f.get(`cu_${i.n}`) : null };
      }
      const v = validaEscolhas(nota, escolhas);
      if (!v.ok) { await confere(req, res, dono, { nota, previa: f.get('previa'), pedidoId, erros: v.erros, valores, despesasExtras }); return true; }
      const contas = podeContas ? (['duplicatas', 'pago', 'vencimento', 'nao'].includes(f.get('contas')) ? f.get('contas') : 'nao') : 'nao';
      const r = await importaNota(dono.casaId, nota, v.escolhas, { pessoaId: dono.pessoaId ?? null, hoje: hojeISO(), contas, vencimento: f.get('vencimento'),
        limiteProdutos: dono.plano?.limites?.produtos ?? Infinity, pedidoId, despesasExtras, depositoId: f.get('deposito') || null, sha256: g.sha256,
        usarCredito: podeContas && f.get('credito') === '1' });
      if (r.erro) { await confere(req, res, dono, { nota, previa: f.get('previa'), pedidoId, erros: [r.erro], valores, despesasExtras }); return true; }
      if (r.ok) {
        // o XML fica com a nota: o contador recebe no pacote fiscal (fiscal-pacote.js)
        await guardaXmlDaCompra(dono.casaId, nota.chave, g.xml).catch((e) => console.error('xml da compra:', e.message));
        await consulta('DELETE FROM nota_compra_previa WHERE id = $1 AND casa_id = $2', [f.get('previa'), dono.casaId]);
      }
      pagina(res, (n) => paginaNotaFeita({ dono, plano: dono.plano, nonce: n, r }));
      return true;
    }
    res.writeHead(400).end();
    return true;
  };
}
