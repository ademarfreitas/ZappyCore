/**
 * As rotas do programa de parceiros (parceiros.js).
 *
 *   GET  /p/<CÓDIGO>                         o link do parceiro → /comecar com o código
 *   GET  /parceiro/<código secreto>          o painel do parceiro (só leitura)
 *   POST /parceiro/<código>/contador/<id>    o parceiro contador abre o Contador e impostos do cliente
 *   GET  /parceiro/<código>/carteira[?mes=&ver=]          o painel do contador: todas as empresas do escritório
 *   GET  /parceiro/<código>/carteira/pacotes.zip?mes=     os pacotes do mês de todas, num ZIP
 *   GET  /parceiro/<código>/carteira/<id>/pacote.zip      o pacote de uma
 *   POST /parceiro/<código>/carteira/fechar               fecha o mês das prontas (contabil/escritorio.js)
 *   GET  /empresa/parceiro  POST             a empresa vê quem a trouxe e dá (ou tira) a permissão
 *
 * E no console (chamadas de admin-web.js, com a sessão de administrador):
 *   GET  /admin/parceiros  POST              lista e cadastro
 *   GET  /admin/parceiros/<id>  POST         ficha e edição
 *   POST /admin/parceiros/<id>/painel        gera o link do painel (mostra UMA vez)
 *   POST /admin/parceiros/<id>/pagar         marca o "a pagar" como pago
 *   POST /admin/parceiros/<id>/vincular      liga uma empresa ao parceiro
 *
 * /empresa/parceiro não está em perfis.js e cai no padrão de lá ('exportar'):
 * é a mesma permissão de levar os números ao contador — deixar alguém de fora
 * ver os números é decisão do dono.
 */
import { randomBytes } from 'node:crypto';
import { consulta } from './banco.js';
import {
  parceiroDoPainel, painelDoParceiro, abreAcessoDeContador, parceiroDaEmpresa, permiteContador,
  listaParceiros, cadastraParceiro, atualizaParceiro, novoLinkDoPainel, marcaComoPaga, vinculaPeloConsole,
} from './parceiros.js';
import { paginaPainelDoParceiro, paginaParceiroDaEmpresa, paginaParceirosNoConsole, paginaParceiroNoConsole, paginaCarteira } from './html-parceiros.js';
import {
  carteiraDoMes, fechaProntas, pacotesDoMes, pacoteDaEmpresa, filtraCarteira, contaCarteira, nomeDeArquivo, FILTROS, mesDaCarteira,
} from './contabil/escritorio.js';

const nonce = () => randomBytes(16).toString('base64');
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

export function rotasDosParceiros(d) {
  const { donoOuEntrar, html, tokenDoForm, corpoCru, corpoRecusado, cabecalhosSeguros, hojeISO, appUrl, ipAcimaDoLimite, linkInvalido } = d;
  const vai = (res, para) => res.writeHead(303, { location: para, 'cache-control': 'no-store' }).end();
  const PUBLICO = (n) => ({ ...cabecalhosSeguros(n), 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store, private' });

  const zipResposta = (res, dados, nome) => {
    res.writeHead(200, { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="${nome}"`, 'cache-control': 'no-store, private', 'x-robots-tag': 'noindex' });
    res.end(dados);
  };

  async function carteira(req, res, url, [, token, sub, casaId]) {
    const get = req.method === 'GET', post = req.method === 'POST';
    if (ipAcimaDoLimite(req, 60, 60)) { req.resume(); res.writeHead(429).end(); return; }
    if (!(get && sub !== 'fechar') && !(post && sub === 'fechar')) { req.resume(); res.writeHead(405).end(); return; }
    const p = await parceiroDoPainel(token);
    if (!p || p.tipo !== 'contador') { req.resume(); linkInvalido(res); return; }
    const hoje = hojeISO();
    const base = `/parceiro/${token}`;
    if (post) {
      // como o "fechar" do link do contador: o link é o segredo e a origem tem de ser a do site
      const origem = req.headers.origin;
      let deFora = origem === 'null';
      if (origem && !deFora) { try { deFora = new URL(origem).host !== req.headers.host; } catch { deFora = true; } }
      if (deFora) { req.resume(); res.writeHead(403).end(); return; }
      let campos;
      try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
      const chave = String(campos.get('mes') ?? '');
      const r = await fechaProntas(p.id, chave, hoje);
      const mes = /^\d{4}-\d{2}$/.test(chave) ? chave : '';
      vai(res, `${base}/carteira?mes=${mes}&${r.ok ? `fechadas=${r.fechadas.length}&puladas=${r.puladas}` : 'erro=mes'}`);
      return;
    }
    const chave = mesDaCarteira(url.searchParams.get('mes'), hoje);
    if (sub === 'pacotes.zip') {
      const r = await pacotesDoMes(p.id, chave, hoje);
      zipResposta(res, r.zip, `pacotes-${nomeDeArquivo(p.nome)}-${chave}.zip`);
      return;
    }
    if (casaId) {
      const r = await pacoteDaEmpresa(p.id, casaId.toLowerCase(), chave, hoje);
      if (!r) { linkInvalido(res); return; }
      zipResposta(res, r.zip, `contador-${nomeDeArquivo(r.empresa)}-${chave}.zip`);
      return;
    }
    const ver = FILTROS[url.searchParams.get('ver')] ? url.searchParams.get('ver') : 'todas';
    const todas = await carteiraDoMes(p.id, chave, hoje);
    const q = url.searchParams;
    const n = (k) => (/^\d{1,4}$/.test(q.get(k) ?? '') ? Number(q.get(k)) : null);
    const aviso = n('fechadas') === null ? null
      : n('fechadas') ? `${n('fechadas') === 1 ? '1 empresa fechada' : `${n('fechadas')} empresas fechadas`}.${n('puladas') ? ` ${n('puladas')} ficaram como estavam.` : ''}`
      : 'Nenhuma empresa estava pronta para fechar.';
    const erro = q.get('erro') === 'mes' ? 'Só dá para fechar um mês que já terminou.' : null;
    const nc = nonce();
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...PUBLICO(nc) });
    res.end(paginaCarteira({ p, chave, hoje, linhas: filtraCarteira(todas, ver), ver, conta: contaCarteira(todas), base, aviso, erro, nonce: nc }));
  }

  return async function trata(req, res, url) {
    const c = url.pathname;
    const get = req.method === 'GET', post = req.method === 'POST';

    // o link que o parceiro espalha: só leva ao começo, com o código
    const link = c.match(/^\/p\/([A-Za-z0-9]{4,12})$/);
    if (link && get) {
      const codigo = link[1].toUpperCase();
      const ok = (await consulta('SELECT 1 FROM parceiro WHERE codigo = $1 AND ativo', [codigo])).rowCount;
      res.writeHead(302, { location: ok ? `/comecar?parceiro=${codigo}` : '/', 'cache-control': 'no-store' }).end();
      return true;
    }

    // o painel do contador (contabil/escritorio.js): só para parceiro do tipo contador
    const cart = c.match(new RegExp(`^/parceiro/([A-Za-z0-9_-]{30,64})/carteira(?:/(pacotes\\.zip|fechar|(${UUID})/pacote\\.zip))?$`, 'i'));
    if (cart) { await carteira(req, res, url, cart); return true; }

    const painel = c.match(new RegExp(`^/parceiro/([A-Za-z0-9_-]{30,64})(?:/contador/(${UUID}))?$`, 'i'));
    if (painel && (get || post)) {
      if (ipAcimaDoLimite(req, 60, 60)) { req.resume(); res.writeHead(429).end(); return true; }
      if (post) req.resume();
      const p = await parceiroDoPainel(painel[1]);
      if (!p) { linkInvalido(res); return true; }
      if (post && painel[2]) {
        const token = await abreAcessoDeContador(p, painel[2]);
        if (!token) { linkInvalido(res); return true; }
        vai(res, `/c/${token}`);
        return true;
      }
      if (!get || painel[2]) { res.writeHead(405).end(); return true; }
      const x = await painelDoParceiro(p.id, hojeISO());
      const n = nonce();
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...PUBLICO(n) });
      res.end(paginaPainelDoParceiro({ x, base: `/parceiro/${painel[1]}`, link: `${appUrl}/p/${p.codigo}`, nonce: n }));
      return true;
    }

    if (c !== '/empresa/parceiro') return false;
    const dono = await donoOuEntrar(req, res);
    if (!dono) return true;
    let aviso = null;
    if (post) {
      let campos;
      try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return true; }
      if (campos.get('form') !== tokenDoForm(req)) { res.writeHead(403).end(); return true; }
      await permiteContador(dono.casaId, campos.get('contador') === 'sim');
      aviso = campos.get('contador') === 'sim' ? 'Pronto: o seu contador parceiro pode ver o Contador e impostos.' : 'Pronto: o parceiro não vê mais o Contador e impostos.';
    } else if (!get) { res.writeHead(405).end(); return true; }
    const n = nonce();
    html(res, paginaParceiroDaEmpresa({ dono, plano: dono.plano, p: await parceiroDaEmpresa(dono.casaId), form: tokenDoForm(req), nonce: n, aviso }), cabecalhosSeguros(n));
    return true;
  };
}

/**
 * As rotas do console. `adminOuEntrar`, `formulario`, `html` e `vai` são os do
 * admin-web.js (sessão, trava de origem, cabeçalhos do console).
 */
export function consoleDosParceiros({ adminOuEntrar, formulario, html, vai, hojeISO, appUrl = '' }) {
  async function ficha(res, admin, id, extra = {}) {
    const x = await painelDoParceiro(id, hojeISO());
    if (!x) { res.writeHead(404).end(); return; }
    const n = nonce();
    html(res, paginaParceiroNoConsole({ admin, x, form: admin.form, nonce: n, link: `${appUrl}/p/${x.parceiro.codigo}`, ...extra }), n);
  }

  return async function trata(req, res, url) {
    const c = url.pathname.replace(/\/+$/, '');
    if (c !== '/admin/parceiros' && !c.startsWith('/admin/parceiros/')) return false;
    const get = req.method === 'GET', post = req.method === 'POST';
    const admin = await adminOuEntrar(req, res);
    if (!admin) return true;
    const avisos = { cadastrado: 'Parceiro cadastrado.', salvo: 'Salvo.', vinculado: 'Empresa vinculada.' };

    if (c === '/admin/parceiros') {
      if (get) {
        const n = nonce();
        html(res, paginaParceirosNoConsole({ admin, lista: await listaParceiros(), form: admin.form, nonce: n, aviso: avisos[url.searchParams.get('feito')] ?? null }), n);
        return true;
      }
      if (!post) { res.writeHead(405).end(); return true; }
      const f = await formulario(req, res);
      if (!f) return true;
      if (f.get('form') !== admin.form) { res.writeHead(403).end(); return true; }
      const e = Object.fromEntries(f);
      const r = await cadastraParceiro(e);
      if (r.erros) {
        const n = nonce();
        html(res, paginaParceirosNoConsole({ admin, lista: await listaParceiros(), form: admin.form, nonce: n, erros: r.erros, valores: e }), n, 400);
        return true;
      }
      vai(res, `/admin/parceiros/${r.parceiro.id}?feito=cadastrado`);
      return true;
    }

    const m = c.match(new RegExp(`^/admin/parceiros/(${UUID})(?:/(painel|pagar|vincular))?$`, 'i'));
    if (!m) { res.writeHead(404).end(); return true; }
    const [, id, acao] = m;
    if (get && !acao) { await ficha(res, admin, id, { aviso: avisos[url.searchParams.get('feito')] ?? null }); return true; }
    if (!post) { res.writeHead(405).end(); return true; }
    const f = await formulario(req, res);
    if (!f) return true;
    if (f.get('form') !== admin.form) { res.writeHead(403).end(); return true; }
    if (!acao) {
      const e = Object.fromEntries(f);
      const r = await atualizaParceiro(id, e);
      if (r.erros) { await ficha(res, admin, id, { erros: r.erros, valores: { ...e, ativo: e.ativo !== 'nao' } }); return true; }
      vai(res, `/admin/parceiros/${id}?feito=salvo`);
      return true;
    }
    if (acao === 'painel') {
      const token = await novoLinkDoPainel(id);
      if (!token) { res.writeHead(404).end(); return true; }
      await ficha(res, admin, id, { novoPainel: `${appUrl}/parceiro/${token}`, aviso: 'Link do painel gerado.' });
      return true;
    }
    if (acao === 'pagar') {
      const r = await marcaComoPaga(id, admin.email);
      await ficha(res, admin, id, { aviso: r.nada ? 'Nada a pagar agora.' : `Marcado como pago: R$ ${r.pago.toFixed(2).replace('.', ',')}.` });
      return true;
    }
    // vincular
    const casa = String(f.get('casa') ?? '').trim().toLowerCase();
    const ok = new RegExp(`^${UUID}$`).test(casa) && await vinculaPeloConsole(casa, id);
    if (!ok) { await ficha(res, admin, id, { erros: { casa: 'Empresa não encontrada, ou ela já tem parceiro.' } }); return true; }
    vai(res, `/admin/parceiros/${id}?feito=vinculado`);
    return true;
  };
}
