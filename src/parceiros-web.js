/**
 * As rotas do programa de parceiros (parceiros.js).
 *
 *   GET  /p/<CÓDIGO>                         o link do parceiro → /comecar com o código
 *   GET  /parceiro/entrar  POST              o login do parceiro: e-mail e senha (parceiro-acesso.js)
 *   POST /parceiro/verificacao[/reenviar]    o código no WhatsApp (sempre) → a sessão
 *   POST /parceiro/sair
 *   GET  /parceiro/<código>/acesso  POST     criar a senha a partir do link secreto (vale com o código)
 *   GET  /parceiro/conta                     o painel, pela sessão (no lugar do código em todas as rotas abaixo)
 *   GET  /parceiro/<código secreto>          o painel do parceiro (só leitura; sem senha criada ainda)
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
import {
  paginaPainelDoParceiro, paginaParceiroDaEmpresa, paginaParceirosNoConsole, paginaParceiroNoConsole, paginaCarteira,
  paginaEntrarParceiro, paginaCriarAcessoDoParceiro,
} from './html-parceiros.js';
import { paginaSegundaEtapa } from './html-login.js';
import { cookie } from './acesso.js';
import { ERROS_DO_ENVIO as ERROS_DO_CODIGO } from './codigo-telefone.js';
import {
  COOKIE_PARCEIRO, cookieDoParceiro, cookieDoParceiroVazio, entraParceiro, pedeSenhaNova, resolveDesafioDoParceiro,
  mandaCodigoDoParceiro, infoDoDesafioDoParceiro, leSessaoDoParceiro, encerraSessaoDoParceiro,
} from './parceiro-acesso.js';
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

  // POST só da origem do próprio site
  const deFora = (req) => {
    const origem = req.headers.origin;
    if (origem === 'null') return true;
    if (!origem) return false;
    try { return new URL(origem).host !== req.headers.host; } catch { return true; }
  };

  /**
   * Quem é o parceiro desta página. `seg` = "conta" (a sessão do login com
   * senha) ou o código do link secreto. O link de quem já tem senha só serve
   * para criar uma senha nova (o console gera quando o parceiro esquece).
   */
  async function quem(req, seg) {
    if (seg === 'conta') {
      const p = await leSessaoDoParceiro(cookie(req.headers.cookie, COOKIE_PARCEIRO));
      return p ? { p, base: '/parceiro/conta', porSessao: true } : { entrar: true };
    }
    const p = await parceiroDoPainel(seg);
    if (!p) return {};
    if (p.senha_hash) return { soAcesso: true, base: `/parceiro/${seg}` };
    return { p, base: `/parceiro/${seg}`, porSessao: false };
  }
  function semAcesso(req, res, q) {
    if (q.entrar) {
      if (req.method === 'GET') { res.writeHead(303, { location: '/parceiro/entrar', 'cache-control': 'no-store' }).end(); return; }
      res.writeHead(403).end();
      return;
    }
    if (q.soAcesso && req.method === 'GET') { res.writeHead(303, { location: `${q.base}/acesso`, 'cache-control': 'no-store' }).end(); return; }
    linkInvalido(res);
  }
  const SEG = '(conta|[A-Za-z0-9_-]{30,64})';

  // a segunda etapa do parceiro: a mesma tela do login das empresas, nos endereços do /parceiro
  const telaDoCodigo = (res, extra) => html(res, paginaSegundaEtapa({ acao: '/parceiro/verificacao', reenvio: '/parceiro/verificacao/reenviar', metodo: 'whatsapp', semApp: true, ...extra }), cabecalhosSeguros(null));
  const telaDeEntrar = (res, extra = {}) => { const n = nonce(); res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...PUBLICO(n) }); res.end(paginaEntrarParceiro({ nonce: n, ...extra })); };
  const lerCampos = async (req, res) => {
    try { return new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return null; }
  };

  /** /parceiro/entrar, /parceiro/verificacao[/reenviar], /parceiro/sair e /parceiro/<link>/acesso. Devolve true se tratou. */
  async function login(req, res, c) {
    const get = req.method === 'GET', post = req.method === 'POST';
    if (c === '/parceiro/entrar' && get) {
      if (await leSessaoDoParceiro(cookie(req.headers.cookie, COOKIE_PARCEIRO))) { res.writeHead(303, { location: '/parceiro/conta', 'cache-control': 'no-store' }).end(); return true; }
      telaDeEntrar(res);
      return true;
    }
    if (c === '/parceiro/entrar' && post) {
      if (deFora(req)) { req.resume(); res.writeHead(403).end(); return true; }
      const f = await lerCampos(req, res);
      if (!f) return true;
      const email = String(f.get('email') ?? '').slice(0, 120).trim();
      if (ipAcimaDoLimite(req, 30, 15)) { telaDeEntrar(res, { erro: 'Muitas tentativas deste computador. Espere alguns minutos.', valor: email }); return true; }
      const r = await entraParceiro(email, f.get('senha') ?? '');
      if (r.mfa) { telaDoCodigo(res, { desafio: r.desafio, final: r.final, erro: r.erroDoEnvio ? ERROS_DO_CODIGO[r.erroDoEnvio] ?? ERROS_DO_CODIGO.falhou : null }); return true; }
      const erro = r.motivo === 'travada' ? 'Muitas senhas erradas: o acesso ficou travado por 15 minutos.'
        : r.motivo === 'sem_telefone' ? 'Falta o seu WhatsApp no cadastro para mandar o código. Fale com a equipe do Zappy Core.'
          : 'E-mail ou senha não conferem. Primeiro acesso? Use o link do painel que a equipe do Zappy Core mandou.';
      telaDeEntrar(res, { erro, valor: email });
      return true;
    }
    if ((c === '/parceiro/verificacao' || c === '/parceiro/verificacao/reenviar') && post) {
      if (deFora(req)) { req.resume(); res.writeHead(403).end(); return true; }
      const f = await lerCampos(req, res);
      if (!f) return true;
      const desafio = String(f.get('desafio') ?? '').slice(0, 80);
      if (ipAcimaDoLimite(req, 30, 15)) { telaDeEntrar(res, { erro: 'Muitas tentativas deste computador. Espere alguns minutos.' }); return true; }
      if (c === '/parceiro/verificacao/reenviar') {
        const r = await mandaCodigoDoParceiro(desafio);
        if (r.erro === 'expirado') { telaDeEntrar(res, { erro: 'A verificação expirou. Entre de novo.' }); return true; }
        const info = await infoDoDesafioDoParceiro(desafio);
        telaDoCodigo(res, { desafio, final: info?.final, aviso: r.ok ? 'Código novo mandado no WhatsApp.' : null, erro: r.erro ? ERROS_DO_CODIGO[r.erro] : null });
        return true;
      }
      const r = await resolveDesafioDoParceiro(desafio, f.get('codigo'), req.headers['user-agent']);
      if (r.ok) {
        res.writeHead(303, { location: `/parceiro/conta${r.senhaCriada ? '?feito=senha' : ''}`, 'set-cookie': cookieDoParceiro(r.sessao), 'cache-control': 'no-store' }).end();
        return true;
      }
      if (r.motivo === 'errado') {
        const info = await infoDoDesafioDoParceiro(desafio);
        telaDoCodigo(res, { desafio, final: info?.final, erro: `Código errado. ${r.restam > 0 ? `Restam ${r.restam} tentativas.` : ''}` });
        return true;
      }
      telaDeEntrar(res, { erro: r.motivo === 'email' ? 'Este e-mail já é o login de outro parceiro.' : 'A verificação expirou. Comece de novo.' });
      return true;
    }
    if (c === '/parceiro/sair' && post) {
      if (deFora(req)) { req.resume(); res.writeHead(403).end(); return true; }
      req.resume();
      await encerraSessaoDoParceiro(cookie(req.headers.cookie, COOKIE_PARCEIRO));
      res.writeHead(303, { location: '/parceiro/entrar', 'set-cookie': cookieDoParceiroVazio(), 'cache-control': 'no-store' }).end();
      return true;
    }
    // criar a senha a partir do link secreto (o primeiro acesso, ou quem esqueceu e pediu link novo ao console)
    const acesso = c.match(/^\/parceiro\/([A-Za-z0-9_-]{30,64})\/acesso$/);
    if (acesso && (get || post)) {
      if (ipAcimaDoLimite(req, 30, 15)) { req.resume(); res.writeHead(429).end(); return true; }
      const p = await parceiroDoPainel(acesso[1]);
      if (!p) { req.resume(); linkInvalido(res); return true; }
      const base = `/parceiro/${acesso[1]}`;
      const tela = (extra = {}) => { const n = nonce(); res.writeHead(extra.status ?? 200, { 'content-type': 'text/html; charset=utf-8', ...PUBLICO(n) }); res.end(paginaCriarAcessoDoParceiro({ p, base, nonce: n, ...extra })); };
      if (get) { tela({ valores: { email: p.email ?? '' } }); return true; }
      if (deFora(req)) { req.resume(); res.writeHead(403).end(); return true; }
      const f = await lerCampos(req, res);
      if (!f) return true;
      const v = { email: f.get('email') ?? '', senha: f.get('senha') ?? '', confirma: f.get('confirma') ?? '' };
      const r = await pedeSenhaNova(p, v);
      if (r.erros) { tela({ erros: r.erros, valores: { email: v.email }, status: 400 }); return true; }
      if (r.erro) { tela({ erros: { _: 'Falta o seu WhatsApp no cadastro: peça à equipe do Zappy Core para incluir.' }, valores: { email: v.email }, status: 400 }); return true; }
      telaDoCodigo(res, { desafio: r.desafio, final: r.final, erro: r.erroDoEnvio ? ERROS_DO_CODIGO[r.erroDoEnvio] ?? ERROS_DO_CODIGO.falhou : null });
      return true;
    }
    return false;
  }

  async function carteira(req, res, url, [, token, sub, casaId]) {
    const get = req.method === 'GET', post = req.method === 'POST';
    if (ipAcimaDoLimite(req, 60, 60)) { req.resume(); res.writeHead(429).end(); return; }
    if (!(get && sub !== 'fechar') && !(post && sub === 'fechar')) { req.resume(); res.writeHead(405).end(); return; }
    const q0 = await quem(req, token);
    if (!q0.p) { req.resume(); return semAcesso(req, res, q0); }
    const { p, base } = q0;
    if (p.tipo !== 'contador') { req.resume(); linkInvalido(res); return; }
    const hoje = hojeISO();
    if (post) {
      // a origem tem de ser a do próprio site (o link ou o cookie não bastam)
      if (deFora(req)) { req.resume(); res.writeHead(403).end(); return; }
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

    // o login do parceiro (parceiro-acesso.js)
    if (c.startsWith('/parceiro/') && await login(req, res, c)) return true;

    // o painel do contador (contabil/escritorio.js): só para parceiro do tipo contador
    const cart = c.match(new RegExp(`^/parceiro/${SEG}/carteira(?:/(pacotes\\.zip|fechar|(${UUID})/pacote\\.zip))?$`, 'i'));
    if (cart) { await carteira(req, res, url, cart); return true; }

    const painel = c.match(new RegExp(`^/parceiro/${SEG}(?:/contador/(${UUID}))?$`, 'i'));
    if (painel && (get || post)) {
      if (ipAcimaDoLimite(req, 60, 60)) { req.resume(); res.writeHead(429).end(); return true; }
      if (post) req.resume();
      if (post && deFora(req)) { res.writeHead(403).end(); return true; }
      const q = await quem(req, painel[1]);
      if (!q.p) { semAcesso(req, res, q); return true; }
      const p = q.p;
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
      res.end(paginaPainelDoParceiro({ x, base: q.base, link: `${appUrl}/p/${p.codigo}`, nonce: n, porSessao: q.porSessao, aviso: url.searchParams.get('feito') === 'senha' ? 'Pronto: a partir de agora você entra com o e-mail e a senha, e o link antigo do painel não abre mais.' : null }));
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
