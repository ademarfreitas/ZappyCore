/**
 * GET  /estoque/nota                    mandar o XML (e as últimas notas)
 * POST /estoque/nota  acao=ler           lê e mostra a conferência
 * POST /estoque/nota  acao=importar      dá entrada (estoque, custo, código de barras, fornecedor, contas)
 *
 * Plano: o recurso "estoque". Permissão: "estoque.movimentar"; as contas a
 * pagar só com "financeiro.lancar". O XML volta escondido (gzip + base64) e é
 * lido de novo no servidor: quantidade e custo nunca vêm da tela.
 */
import { randomBytes } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { leNotaXml } from './nota-xml.js';
import { previaDaNota, validaEscolhas, importaNota, notasImportadas } from './entrada.js';
import { chaveDoProduto } from '../estoque.js';
import { paginaNotaEnviar, paginaNotaConferir, paginaNotaFeita } from '../html-compras.js';

export function rotasDeCompras(d) {
  const { donoOuEntrar, html, tokenDoForm, corpoCru, corpoRecusado, cabecalhosSeguros, hojeISO } = d;
  const pagina = (res, fn) => { const n = randomBytes(16).toString('base64'); html(res, fn(n), cabecalhosSeguros(n)); };

  async function envia(req, res, dono, erro = null) {
    const recentes = await notasImportadas(dono.casaId);
    pagina(res, (n) => paginaNotaEnviar({ dono, plano: dono.plano, nonce: n, form: tokenDoForm(req), recentes, erro }));
  }

  return async function trata(req, res, url) {
    if (url.pathname.replace(/\/+$/, '') !== '/estoque/nota') return false;
    if (!['GET', 'POST'].includes(req.method)) { res.writeHead(405).end(); return true; }
    const dono = await donoOuEntrar(req, res);
    if (!dono) return true;
    if (req.method === 'GET') { await envia(req, res, dono); return true; }
    let f;
    try { f = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return true; }
    if (f.get('form') !== tokenDoForm(req)) { res.writeHead(403).end(); return true; }
    const podeContas = dono.acesso.pode('financeiro.lancar');

    if (f.get('acao') === 'ler') {
      const xml = f.get('xml') ?? '';
      const nota = leNotaXml(xml);
      if (nota.erro) { await envia(req, res, dono, nota.erro); return true; }
      const p = await previaDaNota(dono.casaId, nota);
      const xml64 = gzipSync(Buffer.from(xml, 'utf8')).toString('base64');
      pagina(res, (n) => paginaNotaConferir({ dono, plano: dono.plano, nonce: n, form: tokenDoForm(req), nota, p, xml64, podeContas }));
      return true;
    }
    if (f.get('acao') === 'importar') {
      let xml;
      try { xml = gunzipSync(Buffer.from(f.get('xml64') ?? '', 'base64')).toString('utf8'); } catch { await envia(req, res, dono, 'A nota se perdeu no caminho. Mande o XML de novo.'); return true; }
      const nota = leNotaXml(xml);
      if (nota.erro) { await envia(req, res, dono, nota.erro); return true; }
      const p = await previaDaNota(dono.casaId, nota);
      // "somar a um produto que já tenho": o nome escolhido vira o id
      const porChave = new Map(p.produtos.map((x) => [chaveDoProduto(x.nome), x.id]));
      const escolhas = {};
      for (const i of nota.itens) {
        const nomeLigado = f.get(`p_${i.n}`) ?? '';
        escolhas[i.n] = { acao: f.get(`a_${i.n}`), produtoId: porChave.get(chaveDoProduto(nomeLigado)) ?? null, nome: f.get(`nm_${i.n}`), preco: f.get(`pr_${i.n}`), fator: f.get(`f_${i.n}`) };
      }
      const v = validaEscolhas(nota, escolhas);
      const valores = Object.fromEntries(f);
      if (!v.ok) {
        pagina(res, (n) => paginaNotaConferir({ dono, plano: dono.plano, nonce: n, form: tokenDoForm(req), nota, p, xml64: f.get('xml64'), podeContas, erros: v.erros, valores }));
        return true;
      }
      const contas = podeContas ? (['duplicatas', 'pago', 'vencimento', 'nao'].includes(f.get('contas')) ? f.get('contas') : 'nao') : 'nao';
      const r = await importaNota(dono.casaId, nota, v.escolhas, { pessoaId: dono.pessoaId ?? null, hoje: hojeISO(), contas, vencimento: f.get('vencimento'), limiteProdutos: dono.plano?.limites?.produtos ?? Infinity });
      if (r.erro) {
        pagina(res, (n) => paginaNotaConferir({ dono, plano: dono.plano, nonce: n, form: tokenDoForm(req), nota, p, xml64: f.get('xml64'), podeContas, erros: [r.erro], valores }));
        return true;
      }
      pagina(res, (n) => paginaNotaFeita({ dono, plano: dono.plano, nonce: n, r }));
      return true;
    }
    res.writeHead(400).end();
    return true;
  };
}
