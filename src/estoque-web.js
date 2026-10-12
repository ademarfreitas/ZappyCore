/**
 * GET  /produtos/grades                 as grades e o formulário da nova
 * POST /produtos/grades                 cria (as variações nascem como produtos)
 * GET  /produtos/grades/<id>            a matriz tamanho × cor, o que mais vende
 * POST /produtos/grades/<id>            entrada, preço, novo valor, códigos
 * GET  /estoque/lojas                   o estoque de cada filial, sugestões e transferências
 * POST /estoque/transferencias          envia (sai da origem na hora)
 * GET  /estoque/transferencias/<id>     a guia (imprimir)
 * POST /estoque/transferencias/<id>     receber (destino) ou cancelar (origem)
 *
 * Plano: grade é do recurso "estoque"; lojas e transferências, de
 * "multiempresa" (servidor.js). Permissões: perfis.js.
 */
import { randomBytes } from 'node:crypto';
import { validaGrade, criaGrade, gradesDaCasa, gradeComMatriz, entradaNaGrade, precoDaGrade, adicionaValor, codigosDaGrade, editaVariacao } from './grade.js';
import { lojasDoGrupo, estoqueDasLojas, validaTransferencia, enviaTransferencia, transferenciasDaLoja, transferencia, recebeTransferencia, cancelaTransferencia } from './transferencia.js';
import { audita } from './auditoria.js';
import { paginaGrades, paginaGrade, paginaLojas, paginaTransferencia } from './html-gestao2.js';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

export function rotasDeEstoque(d) {
  const { donoOuEntrar, html, tokenDoForm, corpoCru, corpoRecusado, cabecalhosSeguros } = d;
  const vai = (res, para) => res.writeHead(303, { location: para, 'cache-control': 'no-store' }).end();
  const mostra = (res, h, nonce = null) => html(res, h, cabecalhosSeguros(nonce));
  const q = (url, k) => url.searchParams.get(k);

  async function formulario(req, res) {
    let campos;
    try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return null; }
    if (campos.get('form') !== tokenDoForm(req)) { res.writeHead(403).end(); return null; }
    return campos;
  }

  // ------------------------------------------------------------ grades
  async function grades(req, res, dono, url) {
    const podeEditar = dono.acesso.pode('produtos.editar');
    let valores = { eixo1_nome: 'Tamanho', eixo2_nome: 'Cor' }, erros = {}, erro = null;
    if (req.method === 'POST') {
      const f = await formulario(req, res);
      if (!f) return;
      valores = Object.fromEntries(f);
      const v = validaGrade(valores);
      if (v.erros) erros = v.erros;
      else {
        const r = await criaGrade(dono.casaId, v.dados);
        if (r.erro) erro = r.erro;
        else {
          await audita(dono.casaId, { pessoaId: dono.pessoaId ?? null, entidade: 'produto_grade', entidadeId: r.id, acao: 'criou', depois: { nome: v.dados.nome, variacoes: r.ids.length } });
          return vai(res, `/produtos/grades/${r.id}?feito=criada&n=${r.ids.length}`);
        }
      }
    }
    mostra(res, paginaGrades({ dono, plano: dono.plano, grades: await gradesDaCasa(dono.casaId), valores, erros, form: tokenDoForm(req), podeEditar, erro }));
  }

  async function grade(req, res, dono, url, id) {
    if (req.method === 'POST') {
      const f = await formulario(req, res);
      if (!f) return;
      const acao = f.get('acao');
      let r;
      if (acao === 'entrada') {
        const qs = {};
        for (const [k, v] of f) if (k.startsWith('q_')) qs[k.slice(2)] = v;
        r = await entradaNaGrade(dono.casaId, id, qs, { custo: dono.acesso.pode('produtos.custo') ? f.get('custo') : null });
        if (r.ok) r.aviso = `Entrada de ${String(r.pecas).replace('.', ',')} peças em ${r.variacoes} variações.`;
      } else if (acao === 'preco') {
        r = await precoDaGrade(dono.casaId, id, { preco: f.get('preco'), custo: dono.acesso.pode('produtos.custo') ? f.get('custo') : null });
        if (r.ok) r.aviso = `Preço de ${r.variacoes} variações atualizado.`;
      } else if (acao === 'valor') {
        r = await adicionaValor(dono.casaId, id, f.get('eixo'), f.get('valor'));
        if (r.ok) r.aviso = `${r.criadas} ${r.criadas === 1 ? 'variação nova' : 'variações novas'}.`;
      } else if (acao === 'variacao') {
        // o que é só da variação: SKU, código de barras e preço próprio
        r = await editaVariacao(dono.casaId, id, f.get('produto'), { sku: f.get('sku'), codigo: f.get('codigo'), preco: f.get('preco') });
        if (r.ok) r.aviso = `${r.nome} atualizada.`;
      } else if (acao === 'codigos') {
        r = await codigosDaGrade(dono.casaId, id);
        if (r.ok) r.aviso = r.gerados ? `${r.gerados} códigos de barras gerados.` : 'Todas as variações já têm código.';
      } else r = { erro: 'Ação desconhecida.' };
      return vai(res, `/produtos/grades/${id}?${r.erro ? `erro=${encodeURIComponent(r.erro)}` : `ok=${encodeURIComponent(r.aviso)}`}`);
    }
    const g = await gradeComMatriz(dono.casaId, id);
    if (!g) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Grade não encontrada.'); return; }
    const aviso = q(url, 'feito') === 'criada' ? `Grade criada com ${q(url, 'n')} variações. Dê entrada no que chegou abaixo.` : q(url, 'ok');
    mostra(res, paginaGrade({ dono, plano: dono.plano, g, form: tokenDoForm(req), podeEditar: dono.acesso.pode('produtos.editar'), podeCusto: dono.acesso.pode('produtos.custo'), aviso, erro: q(url, 'erro') }));
  }

  // ------------------------------------------------------------ lojas
  async function lojas(req, res, dono, url) {
    const [e, transferencias] = await Promise.all([estoqueDasLojas(dono.casaId), transferenciasDaLoja(dono.casaId)]);
    mostra(res, paginaLojas({ dono, plano: dono.plano, casaId: dono.casaId, e, transferencias, form: tokenDoForm(req), podeMover: dono.acesso.pode('estoque.movimentar'), aviso: q(url, 'ok'), erro: q(url, 'erro') }));
  }

  async function envia(req, res, dono) {
    const f = await formulario(req, res);
    if (!f) return;
    const v = validaTransferencia({ destino: f.get('destino'), produto: f.getAll('produto'), quantidade: f.getAll('quantidade'), observacao: f.get('observacao') }, await lojasDoGrupo(dono.casaId), dono.casaId);
    const r = v.erro ? v : await enviaTransferencia(dono.casaId, v, { pessoaId: dono.pessoaId ?? null });
    if (r.ok) await audita(dono.casaId, { pessoaId: dono.pessoaId ?? null, entidade: 'transferencia', entidadeId: r.id, acao: 'enviou', depois: { numero: r.numero, pecas: r.pecas, destino: v.destino.nome } });
    vai(res, `/estoque/lojas?${r.erro ? `erro=${encodeURIComponent(r.erro)}` : `ok=${encodeURIComponent(`Transferência nº ${r.numero} enviada para ${v.destino.nome} (${String(r.pecas).replace('.', ',')} peças). Entra lá quando a loja confirmar.`)}`}`);
  }

  async function umaTransferencia(req, res, dono, id) {
    if (req.method === 'POST') {
      const f = await formulario(req, res);
      if (!f) return;
      const acao = f.get('acao');
      const r = acao === 'receber' ? await recebeTransferencia(dono.casaId, id, { pessoaId: dono.pessoaId ?? null })
        : acao === 'cancelar' ? await cancelaTransferencia(dono.casaId, id, { pessoaId: dono.pessoaId ?? null }) : { erro: 'Ação desconhecida.' };
      if (r.ok) await audita(dono.casaId, { pessoaId: dono.pessoaId ?? null, entidade: 'transferencia', entidadeId: id, acao: acao === 'receber' ? 'recebeu' : 'cancelou', depois: { numero: r.numero } });
      const ok = acao === 'receber' ? `Transferência nº ${r.numero} recebida: ${r.itens} ${r.itens === 1 ? 'produto entrou' : 'produtos entraram'} no estoque${r.criados ? ` (${r.criados} cadastrado${r.criados === 1 ? '' : 's'} nesta loja)` : ''}.` : `Transferência nº ${r.numero} cancelada: o estoque voltou.`;
      return vai(res, `/estoque/lojas?${r.erro ? `erro=${encodeURIComponent(r.erro)}` : `ok=${encodeURIComponent(ok)}`}`);
    }
    const t = await transferencia(dono.casaId, id);
    if (!t) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Transferência não encontrada.'); return; }
    const n = randomBytes(16).toString('base64');
    mostra(res, paginaTransferencia({ dono, plano: dono.plano, t, nonce: n }), n);
  }

  return async function trata(req, res, url) {
    const c = url.pathname.replace(/\/+$/, '') || '/';
    const nossa = c === '/produtos/grades' || c.startsWith('/produtos/grades/') || c === '/estoque/lojas' || c === '/estoque/transferencias' || c.startsWith('/estoque/transferencias/');
    if (!nossa) return false;
    if (!['GET', 'POST'].includes(req.method)) { res.writeHead(405).end(); return true; }
    const dono = await donoOuEntrar(req, res);
    if (!dono) return true;
    const get = req.method === 'GET', post = req.method === 'POST';
    let m;
    if (c === '/produtos/grades') { await grades(req, res, dono, url); return true; }
    if ((m = c.match(new RegExp(`^/produtos/grades/(${UUID})$`, 'i')))) { await grade(req, res, dono, url, m[1]); return true; }
    if (get && c === '/estoque/lojas') { await lojas(req, res, dono, url); return true; }
    if (post && c === '/estoque/transferencias') { await envia(req, res, dono); return true; }
    if ((m = c.match(new RegExp(`^/estoque/transferencias/(${UUID})$`, 'i')))) { await umaTransferencia(req, res, dono, m[1]); return true; }
    if (post) req.resume();
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Página não encontrada.');
    return true;
  };
}
