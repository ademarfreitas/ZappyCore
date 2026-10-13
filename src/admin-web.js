/**
 * Rotas do console (/admin). Tudo aqui passa por `adminOuEntrar`: sem sessão
 * de administrador válida, a pessoa vai para /admin/entrar.
 *
 *   GET  /admin/entrar  POST          e-mail e senha
 *   GET  /admin/senha?t=  POST        definir a senha pelo convite
 *   POST /admin/sair
 *   GET  /admin                       visão geral (?teste=1 inclui contas de teste)
 *   GET  /admin/clientes[.csv]        lista com filtros
 *   GET  /admin/clientes/<id>         ficha
 *   GET  /admin/acessos               quem entrou e quem errou
 *   GET  /admin/depoimentos  POST (/id) depoimentos do site
 *
 * Cabeçalhos próprios: referrer same-origin (o navegador manda a origem certa
 * no formulário, e a trava de origem vale), noindex, sem cache.
 */
import { randomBytes } from 'node:crypto';
import { clientes, indicadores, fichaDoCliente, FASES, FAIXAS, relatorioDeCustos, historicoDeCustos, salvaParametros, salvaCustoFixo, removeCustoFixo } from './admin.js';
import { definePlano } from './assinatura.js';
import { carregaHistorico, periodo, crescimento, periodoAnterior, coortes } from './admin-crescimento.js';
import { consulta } from './banco.js';
import { entra, sai, adminDaSessao, abreConvite, defineSenha, tokenDoFormAdmin, cookieAdmin, cookieAdminVazio, NOME_DO_COOKIE, ultimosAcessos } from './admin-acesso.js';
import { paginaEntrarAdmin, paginaSenhaAdmin, paginaVisaoGeral, paginaClientes, paginaFicha, paginaAcessos, paginaCustos, ORDENS } from './html-admin.js';
import { PLANOS } from './planos.js';
import { listaDepoimentos, salvaDepoimento, removeDepoimento } from './depoimentos.js';
import { paginaDepoimentos } from './html-admin.js';
import { consoleDosParceiros } from './parceiros-web.js';

const UUID = /^\/admin\/clientes\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export function rotasAdmin({ corpoCru, cabecalhosSeguros, hojeISO, cookie, mesmaOrigem, ipAcimaDoLimite, appUrl = '' }) {
  const ipDe = (req) => String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();
  const cabecalhos = (nonce, extra = {}) => ({
    'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store, private', 'referrer-policy': 'same-origin',
    'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex, nofollow', ...cabecalhosSeguros(nonce), ...extra,
  });
  const html = (res, corpo, nonce = null, status = 200, extra = {}) => { res.writeHead(status, cabecalhos(nonce, extra)); res.end(corpo); };
  const vai = (res, para, extra = {}) => res.writeHead(303, { location: para, 'cache-control': 'no-store', ...extra }).end();
  const nonce = () => randomBytes(16).toString('base64');

  async function formulario(req, res) {
    if (!mesmaOrigem(req)) { req.resume(); res.writeHead(403).end(); return null; }
    try { return new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch { res.writeHead(413).end(); return null; }
  }

  /** O administrador, ou já mandou para a tela de entrar e devolve null. */
  async function adminOuEntrar(req, res) {
    const token = cookie(req.headers.cookie, NOME_DO_COOKIE);
    const admin = await adminDaSessao(token);
    if (admin) return { ...admin, token, form: tokenDoFormAdmin(token) };
    if (req.method === 'POST') req.resume();
    vai(res, '/admin/entrar', token ? { 'set-cookie': cookieAdminVazio() } : {});
    return null;
  }

  async function entrar(req, res) {
    if (req.method === 'GET') {
      if (await adminDaSessao(cookie(req.headers.cookie, NOME_DO_COOKIE))) return vai(res, '/admin');
      return html(res, paginaEntrarAdmin({}));
    }
    const f = await formulario(req, res);
    if (!f) return;
    const email = (f.get('email') ?? '').slice(0, 120);
    if (ipAcimaDoLimite(req, 20, 15)) return html(res, paginaEntrarAdmin({ email, erro: 'Muitas tentativas deste computador. Espere alguns minutos.' }), null, 429);
    const r = await entra(email, (f.get('senha') ?? '').slice(0, 200), { ip: ipDe(req), aparelho: req.headers['user-agent'] });
    if (r.erro) return html(res, paginaEntrarAdmin({ email, erro: r.erro }), null, 401);
    console.log('console: entrada de administrador');
    return vai(res, '/admin', { 'set-cookie': cookieAdmin(r.sessao) });
  }

  async function senha(req, res, url) {
    if (req.method === 'GET') {
      const t = url.searchParams.get('t') ?? '';
      return html(res, paginaSenhaAdmin({ email: await abreConvite(t), token: t }));
    }
    const f = await formulario(req, res);
    if (!f) return;
    const t = f.get('t') ?? '';
    const email = await abreConvite(t);
    if (!email) return html(res, paginaSenhaAdmin({}), null, 400);
    if ((f.get('senha') ?? '') !== (f.get('senha2') ?? '')) return html(res, paginaSenhaAdmin({ email, token: t, erro: 'As duas senhas não são iguais.' }), null, 400);
    const r = await defineSenha(t, f.get('senha') ?? '', { ip: ipDe(req) });
    if (r.erro) return html(res, paginaSenhaAdmin({ email: r.email ?? email, token: t, erro: r.erro }), null, 400);
    return html(res, paginaEntrarAdmin({ email: r.email, aviso: 'Senha salva. Agora entre com ela.' }));
  }

  async function sair(req, res) {
    const admin = await adminOuEntrar(req, res);
    if (!admin) return;
    const f = await formulario(req, res);
    if (!f) return;
    if (f.get('form') !== admin.form) { res.writeHead(403).end(); return; }
    await sai(admin.token, { ip: ipDe(req) });
    return vai(res, '/admin/entrar', { 'set-cookie': cookieAdminVazio() });
  }

  const mesDe = (url, hoje) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(url.searchParams.get('mes') ?? '') ? url.searchParams.get('mes') : hoje.slice(0, 7));

  async function visaoGeral(req, res, url) {
    const admin = await adminOuEntrar(req, res);
    if (!admin) return;
    const hoje = hojeISO();
    const incluiTeste = url.searchParams.get('teste') === '1';
    const dados = await clientes(hoje, { mes: mesDe(url, hoje), incluiTeste });
    const n = nonce();
    html(res, paginaVisaoGeral({ admin, k: indicadores(dados), dados, form: admin.form, nonce: n, incluiTeste }), n);
  }

  /** A lista filtrada e ordenada — a mesma para a tela e para a planilha. */
  function filtra(dados, url) {
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase().slice(0, 60);
    const f = {
      q, fase: FASES[url.searchParams.get('fase')] ? url.searchParams.get('fase') : '',
      plano: PLANOS[url.searchParams.get('plano')] || url.searchParams.get('plano') === 'nenhum' ? url.searchParams.get('plano') : '',
      faixa: FAIXAS[url.searchParams.get('faixa')] ? url.searchParams.get('faixa') : '',
      ciclo: ['mensal', 'anual'].includes(url.searchParams.get('ciclo')) ? url.searchParams.get('ciclo') : '',
      ordem: ORDENS[url.searchParams.get('ordem')] ? url.searchParams.get('ordem') : 'acoes',
      teste: url.searchParams.get('teste') === '1',
    };
    const digitos = q.replace(/\D/g, '');
    const lista = dados.lista.filter((c) => (!f.fase || c.fase === f.fase)
      && (!f.plano || (f.plano === 'nenhum' ? c.plano.leitura : c.plano.codigo === f.plano))
      && (!f.faixa || c.saude.faixa === f.faixa)
      && (!f.ciclo || (!c.plano.leitura && !c.plano.emTeste && (c.plano.ciclo ?? 'mensal') === f.ciclo))
      && (!q || c.empresa.toLowerCase().includes(q) || String(c.titular ?? '').toLowerCase().includes(q)
        || (digitos.length >= 4 && (String(c.telefone ?? '').includes(digitos) || String(c.cnpj ?? '').includes(digitos)))))
      .sort(ORDENS[f.ordem][1]);
    return { lista, filtros: f };
  }

  async function listaDeClientes(req, res, url) {
    const admin = await adminOuEntrar(req, res);
    if (!admin) return;
    const hoje = hojeISO();
    const dados = await clientes(hoje, { mes: mesDe(url, hoje), incluiTeste: url.searchParams.get('teste') === '1' });
    const { lista, filtros } = filtra(dados, url);
    if (url.pathname.endsWith('.csv')) return planilha(res, lista, dados.mes);
    const csv = `/admin/clientes.csv${url.search}`;
    // o painel de crescimento: período escolhido e o anterior, de mesmo tamanho
    const incluiTeste = url.searchParams.get('teste') === '1';
    const casas = await carregaHistorico({ incluiTeste });
    const inicio = casas.map((c) => c.criada).filter(Boolean).sort()[0] ?? null;
    const p = periodo({ preset: url.searchParams.get('periodo') ?? '90d', de: url.searchParams.get('de'), ate: url.searchParams.get('ate'), grao: url.searchParams.get('grao') }, hoje, inicio);
    const cresc = { periodo: p, atual: crescimento(casas, p), anterior: crescimento(casas, periodoAnterior(p)), coortes: coortes(casas, hoje, 12), incluiTeste };
    const n = nonce();
    html(res, paginaClientes({ admin, lista, filtros, dados, form: admin.form, nonce: n, csv, cresc }), n);
  }

  function planilha(res, lista, mes) {
    const c = (v) => { const s = String(v ?? ''); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const br = (v) => (v === null || v === undefined ? '' : String(Number(v).toFixed(2)).replace('.', ','));
    const COBRANCA = { mensal: 'Mensal', anual: 'Anual', nao_definido: 'Não definido', teste: 'Teste grátis', sem_plano: 'Sem plano', vencido: 'Venceu' };
    const cab = ['Empresa', 'Titular', 'Telefone', 'CNPJ/CPF', 'Cliente desde', 'Fase', 'Saúde', 'Faixa', 'Plano', 'Cobrança', 'Receita mensal', 'Vence em',
      'Último uso', 'Dias com uso (14 d)', 'Mensagens recebidas (do cliente)', 'Respostas do bot (Meta cobra)', 'Mensagens-modelo', 'Fotos lidas', 'Áudios',
      'Minutos de áudio', 'Notas fiscais', 'Custo WhatsApp respostas', 'Custo WhatsApp modelos', 'Custo IA foto (Claude)', 'Custo IA áudio (Groq)',
      'Custo notas fiscais', 'Custo fixo rateado', 'Custo total', 'Margem', 'Margem %', 'Módulos (30 d)', 'Ações pendentes'];
    const linhas = lista.map((x) => [x.empresa, x.titular, x.telefone, x.cnpj, x.criada, FASES[x.fase].rotulo, x.saude.nota, FAIXAS[x.saude.faixa].rotulo,
      x.plano.emTeste ? `${PLANOS[x.plano.codigo]?.nome} (teste)` : x.plano.leitura ? 'sem plano' : PLANOS[x.plano.codigo]?.nome,
      COBRANCA[x.cobranca] ?? x.cobranca, br(x.receita), x.plano.emTeste ? x.plano.testeAte : x.plano.ate ?? '',
      x.ultimo ?? '', x.dias14, x.recebidas, x.enviadas, x.modelos, x.fotos, x.audios, x.minutosAudio, x.notas,
      br(x.custo.whatsappRespostas), br(x.custo.whatsappModelos), br(x.custo.iaFoto), br(x.custo.iaAudio), br(x.custo.fiscal), br(x.custo.fixo),
      br(x.custo.total), br(x.margem), x.margemPct ?? '', x.modulos.join(', '), x.triagem.map((t) => t.tipo).join(', ')].map(c).join(';'));
    res.writeHead(200, {
      'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="clientes-zappy-core-${mes}.csv"`,
      'cache-control': 'no-store, private', 'x-content-type-options': 'nosniff',
    }).end(`﻿${[cab.join(';'), ...linhas].join('\r\n')}\r\n`);
  }

  async function ficha(req, res, url, { aviso = null, erros = {} } = {}) {
    const admin = await adminOuEntrar(req, res);
    if (!admin) return;
    const c = await fichaDoCliente(url.pathname.match(UUID)[1], hojeISO());
    if (!c) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Cliente não encontrado.'); return; }
    const n = nonce();
    html(res, paginaFicha({ admin, c, form: admin.form, nonce: n, aviso: aviso ?? (url.searchParams?.get('feito') === 'assinatura' ? 'Assinatura salva.' : null), erros }), n);
  }

  /** POST /admin/clientes/<id>/assinatura — plano, mensal ou anual, vencimento. */
  async function assinatura(req, res, url) {
    const admin = await adminOuEntrar(req, res);
    if (!admin) return;
    const f = await formulario(req, res);
    if (!f) return;
    if (f.get('form') !== admin.form) { res.writeHead(403).end(); return; }
    const id = url.pathname.split('/')[3];
    const volta = (erros) => ficha(Object.assign(req, { method: 'GET' }), res, new URL(`/admin/clientes/${id}`, 'http://x'), { erros });
    const plano = f.get('plano');
    const ciclo = f.get('ciclo') === 'anual' ? 'anual' : 'mensal';
    const ate = (f.get('ate') ?? '').trim();
    if (!PLANOS[plano] && plano !== 'nenhum') return volta({ _: 'Escolha o plano.' });
    if (ate && (!/^\d{4}-\d{2}-\d{2}$/.test(ate) || Number.isNaN(Date.parse(`${ate}T12:00:00Z`)))) return volta({ ate: 'Data inválida.' });
    const existe = (await consulta('SELECT 1 FROM casa WHERE id = $1', [id])).rowCount;
    if (!existe) { res.writeHead(404).end(); return; }
    await definePlano(id, plano, plano === 'nenhum' ? { origem: 'console' } : { ate: ate || null, ciclo, hoje: hojeISO(), origem: 'console' });
    console.log('console: assinatura ajustada');
    return vai(res, `/admin/clientes/${id}?feito=assinatura`);
  }

  async function custos(req, res, url, { aviso = null, erros = {}, errosFixo = {} } = {}) {
    const admin = await adminOuEntrar(req, res);
    if (!admin) return;
    const hoje = hojeISO();
    const dados = await clientes(hoje, { mes: mesDe(url, hoje), incluiTeste: false });
    const [historico] = await Promise.all([historicoDeCustos(hoje, dados.par)]);
    const avisos = { premissas: 'Premissas salvas.', fixo: 'Custo fixo salvo.', removido: 'Custo fixo removido.' };
    const n = nonce();
    html(res, paginaCustos({ admin, r: relatorioDeCustos(dados), dados, historico, fixos: dados.fixos, par: dados.par, form: admin.form, nonce: n,
      aviso: aviso ?? avisos[url.searchParams.get('feito')] ?? null, erros, errosFixo }), n);
  }

  async function postCustos(req, res, url) {
    const admin = await adminOuEntrar(req, res);
    if (!admin) return;
    const f = await formulario(req, res);
    if (!f) return;
    if (f.get('form') !== admin.form) { res.writeHead(403).end(); return; }
    const e = Object.fromEntries(f);
    const volta = (o) => custos(Object.assign(req, { method: 'GET' }), res, new URL('/admin/custos', 'http://x'), o);
    const c = url.pathname;
    if (c === '/admin/custos/premissas') {
      const r = await salvaParametros(e);
      return r.erros ? volta({ erros: r.erros }) : vai(res, '/admin/custos?feito=premissas');
    }
    if (c === '/admin/custos/fixos') {
      const r = await salvaCustoFixo(e);
      return r.erros ? volta({ errosFixo: r.erros }) : vai(res, '/admin/custos?feito=fixo');
    }
    const id = c.split('/')[4];
    if (e.acao === 'remover') { await removeCustoFixo(id); return vai(res, '/admin/custos?feito=removido'); }
    const r = await salvaCustoFixo(e, id);
    return r.erros ? volta({ errosFixo: r.erros }) : vai(res, '/admin/custos?feito=fixo');
  }

  async function acessos(req, res) {
    const admin = await adminOuEntrar(req, res);
    if (!admin) return;
    const n = nonce();
    html(res, paginaAcessos({ admin, acessos: await ultimosAcessos(50), form: admin.form, nonce: n }), n);
  }

  async function depoimentos(req, res, url, { aviso = null, erros = {}, valores = {} } = {}) {
    const admin = await adminOuEntrar(req, res);
    if (!admin) return;
    const avisos = { salvo: 'Depoimento salvo.', removido: 'Depoimento removido.' };
    const n = nonce();
    html(res, paginaDepoimentos({ admin, lista: await listaDepoimentos(), form: admin.form, nonce: n,
      aviso: aviso ?? avisos[url.searchParams.get('feito')] ?? null, erros, valores }), n);
  }

  async function postDepoimentos(req, res, c) {
    const admin = await adminOuEntrar(req, res);
    if (!admin) return;
    const f = await formulario(req, res);
    if (!f) return;
    if (f.get('form') !== admin.form) { res.writeHead(403).end(); return; }
    const e = Object.fromEntries(f);
    const id = c.split('/')[3] ?? null;
    if (id && e.acao === 'remover') { await removeDepoimento(id); return vai(res, '/admin/depoimentos?feito=removido'); }
    const r = await salvaDepoimento(e, id);
    if (r.erros) return depoimentos(Object.assign(req, { method: 'GET' }), res, new URL('/admin/depoimentos', 'http://x'), { erros: r.erros, valores: e });
    return vai(res, '/admin/depoimentos?feito=salvo');
  }

  const ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
  // o programa de parceiros (parceiros-web.js): lista, cadastro, ficha, pagar
  const parceiros = consoleDosParceiros({ adminOuEntrar, formulario, html, vai, hojeISO, appUrl });

  /** true se a rota é do console (e já respondeu). */
  return async function trata(req, res, url) {
    const c = url.pathname.replace(/\/+$/, '') || '/';
    if (c !== '/admin' && !c.startsWith('/admin/')) return false;
    const get = req.method === 'GET', post = req.method === 'POST';
    if (c === '/admin/entrar' && (get || post)) { await entrar(req, res); return true; }
    if (c === '/admin/senha' && (get || post)) { await senha(req, res, url); return true; }
    if (c === '/admin/sair' && post) { await sair(req, res); return true; }
    if (await parceiros(req, res, url)) return true;
    if (post && new RegExp(`^/admin/clientes/${ID}/assinatura$`, 'i').test(c)) { await assinatura(req, res, url); return true; }
    if (post && (c === '/admin/custos/premissas' || c === '/admin/custos/fixos' || new RegExp(`^/admin/custos/fixos/${ID}$`, 'i').test(c))) {
      await postCustos(req, res, new URL(c, 'http://x')); return true;
    }
    if (post && (c === '/admin/depoimentos' || new RegExp(`^/admin/depoimentos/${ID}$`, 'i').test(c))) { await postDepoimentos(req, res, c); return true; }
    if (!get) { req.resume(); res.writeHead(405).end(); return true; }
    if (c === '/admin') { await visaoGeral(req, res, url); return true; }
    if (c === '/admin/clientes' || c === '/admin/clientes.csv') { await listaDeClientes(req, res, url); return true; }
    if (UUID.test(c)) { await ficha(req, res, new URL(`${c}${url.search}`, 'http://x')); return true; }
    if (c === '/admin/custos') { await custos(req, res, url); return true; }
    if (c === '/admin/acessos') { await acessos(req, res); return true; }
    if (c === '/admin/depoimentos') { await depoimentos(req, res, url); return true; }
    res.writeHead(404).end();
    return true;
  };
}
