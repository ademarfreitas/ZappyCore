/**
 * As rotas de Contador e impostos.
 *
 *   GET  /contador[?mes=]                  a tela do mês
 *   GET  /contador/pacote.zip?mes=         o pacote do contador
 *   GET  /contador/relatorio-mei?mes=      o relatório mensal do MEI (imprimir)
 *   POST /contador/config                  regime, natureza, contato do contador
 *   POST /contador/link                    cria o link do contador (mostra UMA vez)
 *   POST /contador/link/<id>/cancelar      cancela
 *   POST /contador/fechar · /reabrir       fecha o mês / reabre (só o dono) — fechamento.js
 *   GET  /contador/mapa  POST              o plano de contas (mapa.js)
 *   GET  /contador/escritorio              o escritório de contabilidade: vínculo, pedidos, convite, trilha (vinculo.js)
 *   POST /contador/escritorio              procurar o escritório pelo código e pedir (vira pedido: o escritório aceita)
 *   POST /contador/escritorio/convidar · /cancelar-convite · /<id>/aprovar|negar|pausar|retomar|revogar   (só o titular)
 *   GET  /c/<código>[?mes=] · /pacote.zip · /relatorio-mei · /mapa   o link da empresa (do dono) ou, se for de parceiro, só enquanto o vínculo vale
 *   POST /c/<código>/mapa                  o contador troca o plano de contas (a única escrita do link)
 *   POST /c/<código>/fechar                o contador fecha o mês (não reabre)
 *
 * Permissão (perfis.js): "exportar" — levar os números da empresa para fora é
 * do dono. O link do contador guarda só o hash do código, vale 30 dias, é
 * revogável, e cada acesso é contado.
 */
import { randomBytes, createHash } from 'node:crypto';
import { consulta } from '../banco.js';
import { fechamentoDoMes, resumoDoAno } from './apuracao.js';
import { pacoteDoMes } from './pacote.js';
import { REGIMES } from './regras.js';
import { paginaContador, relatorioMensalMei } from '../html-contador.js';
import { mapaDaCasa, salvaMapa, lancamentosContabeis } from './mapa.js';
import { paginaMapaContabil } from '../html-mapa-contabil.js';
import { checklistDoMes, mesEstaFechado, mesesFechados, fechaMes, reabreMes } from '../fechamento.js';
import {
  vinculosDaEmpresa, pedidosParaAprovar, conviteAbertoDaEmpresa, convidaEscritorio, cancelaConvite, procuraEscritorioPorCodigo, pedeAoEscritorio,
  aprovaPedido, negaPedido, mudaAcesso, revoga, revogaTodos,
} from '../escritorio/vinculo.js';
import { trilhaAgrupadaDaEmpresa, resumoDaTrilha } from '../escritorio/trilha.js';
import { escoposDoFormulario } from '../escritorio/escopos.js';
import { pedidosParaODono, respondePedido } from './pedidos.js';
import { paginaEscritorioDaEmpresa, blocoResumoDoEscritorio, blocoPedidosDoContador, mailtoDoConvite } from '../html-vinculo-escritorio.js';

const DIAS_DO_LINK = 30;
const hash = (t) => createHash('sha256').update(String(t)).digest('hex');
const mesValido = (m, hoje) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(m ?? '') && Number(m.slice(0, 4)) >= 2000 && m <= hoje.slice(0, 7) ? m : hoje.slice(0, 7));

export function rotasDoContador(d) {
  const { donoOuEntrar, html, tokenDoForm, corpoCru, corpoRecusado, cabecalhosSeguros, hojeISO, appUrl, ipAcimaDoLimite } = d;
  const nonce = () => randomBytes(16).toString('base64');
  const vai = (res, para) => res.writeHead(303, { location: para, 'cache-control': 'no-store' }).end();

  async function formulario(req, res) {
    let campos;
    try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return null; }
    if (campos.get('form') !== tokenDoForm(req)) { res.writeHead(403).end(); return null; }
    return campos;
  }

  const linksDa = async (casaId) => (await consulta(
    'SELECT id, criado_em, expira_em, revogado_em, ultimo_acesso_em, acessos FROM acesso_contador WHERE casa_id = $1 ORDER BY criado_em DESC LIMIT 10', [casaId])).rows;

  async function tela(req, res, url, dono, extra = {}) {
    const hoje = hojeISO();
    const chave = mesValido(url.searchParams.get('mes'), hoje);
    const [f, links, fech, vinc, pedidos, documentos] = await Promise.all([fechamentoDoMes(dono.casaId, chave), linksDa(dono.casaId), fechamentoDaTela(dono.casaId, chave, hoje), vinculosDaEmpresa(dono.casaId), pedidosParaAprovar(dono.casaId),
      pedidosParaODono(dono.casaId).catch(() => [])]);
    const ano = f.cfg.regime === 'mei' ? await resumoDoAno(dono.casaId, Number(chave.slice(0, 4))) : null;
    const n = nonce();
    fech.podeReabrir = !!dono.acesso?.titular;
    html(res, paginaContador({ dono, plano: dono.plano, f, ano, hoje, form: tokenDoForm(req), nonce: n, links, fechamento: fech,
      novoLink: extra.novoLink ?? null, erro: extra.erro ?? null, blocoEscritorio: blocoPedidosDoContador({ pedidos: documentos, form: tokenDoForm(req), erro: extra.erroPedido ?? null }) + blocoResumoDoEscritorio({ atual: vinc.atual, pedidos }),
      aviso: extra.aviso ?? { salvo: 'Configuração salva.', cancelado: 'Link cancelado.', fechado: 'Mês fechado. Nada com data nele muda até o dono reabrir.', reaberto: 'Mês reaberto. A reabertura ficou na auditoria.', respondido: 'Resposta enviada ao escritório.', desconectado: 'Escritório desconectado. Ele não vê mais esta empresa.' }[url.searchParams.get('feito')] ?? null }), cabecalhosSeguros(n));
  }

  // a tela do lado da empresa do ambiente do contador: vínculo, pedidos, convite, trilha
  async function telaDoEscritorio(req, res, dono, { aviso = null, erro = null, achado = null, novo = null } = {}) {
    const [v, convite, trilha, resumo, casa] = await Promise.all([
      vinculosDaEmpresa(dono.casaId), conviteAbertoDaEmpresa(dono.casaId), trilhaAgrupadaDaEmpresa(dono.casaId), resumoDaTrilha(dono.casaId),
      consulta('SELECT contador_email FROM casa WHERE id = $1', [dono.casaId]).then((r) => r.rows[0]),
    ]);
    const n = nonce();
    html(res, paginaEscritorioDaEmpresa({ dono: { ...dono, contador_email: casa?.contador_email ?? '' }, plano: dono.plano, v, convite, novo, achado, trilha, resumo,
      form: tokenDoForm(req), titular: !!dono.acesso?.titular, aviso, erro, nonce: n }), cabecalhosSeguros(n));
  }

  // o bloco "Fechamento do mês": fechado ou não, o checklist e os meses fechados
  async function fechamentoDaTela(casaId, chave, hoje) {
    const [fechado, checklist, meses] = await Promise.all([mesEstaFechado(casaId, chave), checklistDoMes(casaId, chave), mesesFechados(casaId)]);
    return { chave, fechado, checklist, meses, podeFechar: chave < hoje.slice(0, 7) };
  }

  function zipResposta(res, pacote, chave, empresa) {
    const nome = `contador-${String(empresa ?? 'empresa').normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'empresa'}-${chave}.zip`;
    res.writeHead(200, { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="${nome}"`, 'cache-control': 'no-store, private' });
    res.end(pacote.zip);
  }

  async function relatorio(res, casaId, chave) {
    const [f, empresa] = await Promise.all([fechamentoDoMes(casaId, chave), consulta('SELECT negocio_nome, cnpj FROM casa WHERE id = $1', [casaId]).then((r) => r.rows[0])]);
    html(res, relatorioMensalMei({ empresa, f }), { ...cabecalhosSeguros(nonce()), 'x-robots-tag': 'noindex' });
  }

  // ------------------------------------------------------------ o acesso do contador

  /**
   * O link /c/ vale se não foi revogado nem venceu. O link feito pelo DONO da empresa
   * (parceiro_id nulo) é da empresa e só ela cancela. O link emitido a um escritório
   * (parceiro_id) vale ENQUANTO o escritório e o parceiro estão ativos e o vínculo
   * está ativo, dentro do prazo e com o escopo da operação: pausar, revogar, vencer,
   * suspender o escritório ou desativar o parceiro derrubam o link na requisição seguinte.
   */
  async function acessoDoLink(token, conta = false, escopo = 'ver') {
    if (!/^[A-Za-z0-9_-]{30,64}$/.test(token)) return null;
    const r = await consulta(
      `UPDATE acesso_contador a SET acessos = acessos + $2, ultimo_acesso_em = CASE WHEN $2 = 1 THEN now() ELSE ultimo_acesso_em END
        WHERE a.token_hash = $1 AND a.revogado_em IS NULL AND a.expira_em > now()
          AND (a.parceiro_id IS NULL OR EXISTS (
            SELECT 1 FROM parceiro p
              JOIN escritorio e ON e.parceiro_id = p.id AND e.situacao = 'ativo'
              JOIN escritorio_vinculo v ON v.escritorio_id = e.id AND v.casa_id = a.casa_id AND v.estado = 'ativo' AND v.expira_em > now() AND $3::text = ANY(v.escopos)
             WHERE p.id = a.parceiro_id AND p.ativo))
        RETURNING a.casa_id`, [hash(token), conta ? 1 : 0, escopo]);
    return r.rows[0]?.casa_id ?? null;
  }
  /** POST só da origem do próprio site: sem Origin ou de outro site, não passa (o link sozinho não basta). */
  const origemDeFora = (req) => {
    const origem = req.headers.origin;
    if (!origem || origem === 'null') return origem === 'null';
    try { return new URL(origem).host !== req.headers.host; } catch { return true; }
  };
  const PUBLICO = (n) => ({ ...cabecalhosSeguros(n), 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store, private' });

  async function publico(req, res, url, token, sub) {
    if (ipAcimaDoLimite(req, 120, 60)) { res.writeHead(429).end(); return; }
    const casaId = await acessoDoLink(token, !sub, sub === 'pacote.zip' || sub === 'relatorio-mei' ? 'pacote' : sub === 'mapa' ? 'mapa' : 'ver');
    if (!casaId) return d.linkInvalido(res);
    const hoje = hojeISO();
    const chave = mesValido(url.searchParams.get('mes'), hoje);
    const empresa = (await consulta('SELECT negocio_nome, cnpj FROM casa WHERE id = $1', [casaId])).rows[0];
    if (sub === 'pacote.zip') return zipResposta(res, await pacoteDoMes(casaId, chave, hoje), chave, empresa?.negocio_nome);
    if (sub === 'relatorio-mei') return relatorio(res, casaId, chave);
    if (sub === 'mapa') return telaDoMapa(res, { casaId, chave, publico: true, base: `/c/${token}`, empresa, form: formDoLink(token) });
    const [f, fech] = await Promise.all([fechamentoDoMes(casaId, chave), fechamentoDaTela(casaId, chave, hoje)]);
    const ano = f.cfg.regime === 'mei' ? await resumoDoAno(casaId, Number(chave.slice(0, 4))) : null;
    const n = nonce();
    const aviso = { fechado: 'Mês fechado. Nada com data nele muda até o dono reabrir.' }[url.searchParams.get('feito')] ?? null;
    const erro = url.searchParams.get('erro') === 'fechar' ? 'Não deu para fechar este mês (ele ainda não terminou ou já estava fechado).' : null;
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...PUBLICO(n) });
    res.end(paginaContador({ f, ano, hoje, nonce: n, publico: true, base: `/c/${token}`, empresa, fechamento: fech, aviso, erro }));
  }

  /**
   * O contador fecha o mês pelo link. O link é o segredo (como no GET); a
   * origem tem de ser a do próprio site, para outra página não mandar o
   * formulário por ele. Reabrir não: isso é do dono.
   */
  async function fechaPeloLink(req, res, token) {
    if (ipAcimaDoLimite(req, 120, 60)) { res.writeHead(429).end(); return; }
    if (origemDeFora(req)) { req.resume(); res.writeHead(403).end(); return; }
    let campos;
    try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
    const casaId = await acessoDoLink(token, false, 'fechar');
    if (!casaId) return d.linkInvalido(res);
    const chave = String(campos.get('mes') ?? '');
    const r = await fechaMes(casaId, chave, hojeISO(), { porContador: true, canal: 'contador' });
    vai(res, `/c/${token}?mes=${encodeURIComponent(/^\d{4}-\d{2}$/.test(chave) ? chave : '')}&${r.ok ? 'feito=fechado' : 'erro=fechar'}#fechamento`);
  }

  // ------------------------------------------------------------ o plano de contas (mapa.js)

  // o formulário do link do contador não tem sessão: o token do formulário sai do próprio código do link
  const formDoLink = (token) => hash(`mapa:${token}`).slice(0, 32);

  async function telaDoMapa(res, { casaId, chave, publico: pub = false, base, empresa = null, form, dono = null, erros = {}, aviso = null, status = 200 }) {
    const mapa = await mapaDaCasa(casaId);
    const [a, m] = chave.split('-').map(Number);
    const amostra = await lancamentosContabeis(casaId, `${chave}-01`, `${chave}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}`, mapa);
    const n = nonce();
    res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', ...(pub ? PUBLICO(n) : { ...cabecalhosSeguros(n), 'cache-control': 'no-store, private' }) });
    res.end(paginaMapaContabil({ dono, plano: dono?.plano ?? null, mapa, amostra, form, nonce: n, publico: pub, base, empresa, erros, aviso, mes: chave }));
  }

  /** POST do plano de contas: o dono (sessão) ou o contador (o link). Devolve true se salvou. */
  async function salvaDoMapa(req, res, casaId, formEsperado, quem, tela) {
    let campos;
    try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
    if (campos.get('form') !== formEsperado) { res.writeHead(403).end(); return; }
    const r = await salvaMapa(casaId, campos, quem);
    if (r.erros) return tela({ erros: r.erros, status: 400 });
    return tela({ aviso: r.mudou ? 'Plano de contas salvo. O próximo pacote já sai com estas contas.' : 'Nada mudou.' });
  }

  return async function trata(req, res, url) {
    const c = url.pathname;
    const get = req.method === 'GET', post = req.method === 'POST';
    const pub = c.match(/^\/c\/([A-Za-z0-9_-]{30,64})(?:\/(pacote\.zip|relatorio-mei|mapa))?$/);
    if (pub && get) { await publico(req, res, url, pub[1], pub[2] ?? null); return true; }
    // o contador troca o plano de contas pelo link: a ÚNICA escrita do link (não mexe em número nenhum)
    if (pub && post && pub[2] === 'mapa') {
      if (ipAcimaDoLimite(req, 30, 60)) { req.resume(); res.writeHead(429).end(); return true; }
      // o formulário do plano de contas só vale vindo do próprio site (o link sozinho não basta), como o de fechar
      if (origemDeFora(req)) { req.resume(); res.writeHead(403).end(); return true; }
      const casaId = await acessoDoLink(pub[1], false, 'mapa');
      if (!casaId) { req.resume(); d.linkInvalido(res); return true; }
      const empresa = (await consulta('SELECT negocio_nome, cnpj FROM casa WHERE id = $1', [casaId])).rows[0];
      const chave = mesValido(url.searchParams.get('mes'), hojeISO());
      const base = `/c/${pub[1]}`, form = formDoLink(pub[1]);
      await salvaDoMapa(req, res, casaId, form, 'contador (link)', (x) => telaDoMapa(res, { casaId, chave, publico: true, base, empresa, form, ...x }));
      return true;
    }
    const pubFecha = c.match(/^\/c\/([A-Za-z0-9_-]{30,64})\/fechar$/);
    if (pubFecha && post) { await fechaPeloLink(req, res, pubFecha[1]); return true; }
    if (c !== '/contador' && !c.startsWith('/contador/')) return false;

    const dono = await donoOuEntrar(req, res);
    if (!dono) return true;
    const hoje = hojeISO();
    if (get && c === '/contador') { await tela(req, res, url, dono); return true; }
    if (get && c === '/contador/pacote.zip') {
      const chave = mesValido(url.searchParams.get('mes'), hoje);
      zipResposta(res, await pacoteDoMes(dono.casaId, chave, hoje), chave, dono.negocio);
      return true;
    }
    if (c === '/contador/mapa' && (get || post)) {
      const chave = mesValido(url.searchParams.get('mes'), hoje);
      const tela = (x = {}) => telaDoMapa(res, { casaId: dono.casaId, chave, base: '/contador', form: tokenDoForm(req), dono, ...x });
      if (get) await tela();
      else await salvaDoMapa(req, res, dono.casaId, tokenDoForm(req), `dono:${dono.pessoaId ?? ''}`.slice(0, 60), tela);
      return true;
    }
    const respostaDoPedido = c.match(/^\/contador\/pedidos\/([0-9a-f-]{36})\/responder$/i);
    if (post && respostaDoPedido) {
      const f = await formulario(req, res);
      if (!f) return true;
      const r = await respondePedido(dono.casaId, respostaDoPedido[1].toLowerCase(), f.get('resposta'), { pessoaId: dono.pessoaId ?? null });
      if (r.naoAchou) { res.writeHead(404, { 'cache-control': 'no-store' }).end(); return true; }
      if (r.erro) { await tela(Object.assign(req, { method: 'GET' }), res, new URL('/contador', 'http://x'), dono, { erroPedido: r.erro }); return true; }
      res.writeHead(303, { location: '/contador?feito=respondido#pedidos-contador', 'cache-control': 'no-store' }).end();
      return true;
    }
    if (get && c === '/contador/relatorio-mei') { await relatorio(res, dono.casaId, mesValido(url.searchParams.get('mes'), hoje)); return true; }
    if (post && c === '/contador/config') {
      const f = await formulario(req, res);
      if (!f) return true;
      const regime = REGIMES[f.get('regime')] ? f.get('regime') : null;
      const origem = ['revenda', 'industria'].includes(f.get('produtos_origem')) ? f.get('produtos_origem') : null;
      const natureza = ['revenda', 'industria', 'servico'].includes(f.get('natureza_padrao')) ? f.get('natureza_padrao') : null;
      const texto = (k, max) => (String(f.get(k) ?? '').trim().slice(0, max) || null);
      const email = texto('contador_email', 120);
      await consulta(
        `UPDATE casa SET regime_tributario = $2, produtos_origem = $3, natureza_padrao = $4, contador_nome = $5,
                contador_email = $6, contador_telefone = $7, mei = CASE WHEN $2::text IS NULL THEN mei ELSE $2::text = 'mei' END WHERE id = $1`,
        [dono.casaId, regime, origem, natureza, texto('contador_nome', 80), email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null,
          texto('contador_telefone', 20)?.replace(/[^\d+() -]/g, '') || null]);
      vai(res, '/contador?feito=salvo#config');
      return true;
    }
    if (post && c === '/contador/link') {
      if (!await formulario(req, res)) return true;
      const token = randomBytes(32).toString('base64url');
      await consulta(`INSERT INTO acesso_contador (casa_id, token_hash, expira_em) VALUES ($1, $2, now() + make_interval(days => $3))`,
        [dono.casaId, hash(token), DIAS_DO_LINK]);
      // o código aparece UMA vez, nesta resposta (no banco fica só o hash)
      await tela(Object.assign(req, { method: 'GET' }), res, new URL('/contador', 'http://x'), dono, { novoLink: `${appUrl}/c/${token}`, aviso: 'Link criado.' });
      return true;
    }
    if (post && (c === '/contador/fechar' || c === '/contador/reabrir')) {
      const f = await formulario(req, res);
      if (!f) return true;
      const chave = String(f.get('mes') ?? '');
      const r = c === '/contador/fechar'
        ? await fechaMes(dono.casaId, chave, hoje, { pessoaId: dono.pessoaId })
        : await reabreMes(dono.casaId, chave, { pessoaId: dono.pessoaId, titular: !!dono.acesso?.titular });
      if (r.ok) { vai(res, `/contador?mes=${chave}&feito=${c === '/contador/fechar' ? 'fechado' : 'reaberto'}#fechamento`); return true; }
      await tela(Object.assign(req, { method: 'GET' }), res, new URL(`/contador?mes=${encodeURIComponent(chave)}`, 'http://x'), dono, { erro: r.erro });
      return true;
    }
    // ------------------------------------------------------------ o escritório de contabilidade (escritorio/vinculo.js)
    // Ver é de quem tem "exportar" (a regra de /contador); decidir (convidar, pedir, aprovar, negar, pausar, retomar,
    // revogar) é só do titular. O casaId vem SEMPRE da sessão; o id do vínculo na URL é conferido contra ele.
    if (get && c === '/contador/escritorio') {
      const avisos = { pedido: 'Pedido enviado. O acesso só abre quando o escritório aceitar.', aprovado: 'Acesso liberado ao escritório.', negado: 'Pedido negado.', pausado: 'Acesso pausado: o escritório não vê nada até você retomar.',
        retomado: 'Acesso retomado.', revogado: 'Acesso revogado: o escritório não vê mais esta empresa.', 'convite-cancelado': 'Convite cancelado.' };
      await telaDoEscritorio(req, res, dono, { aviso: avisos[url.searchParams.get('feito')] ?? null });
      return true;
    }
    const acaoDoVinculo = c.match(/^\/contador\/escritorio\/([0-9a-f-]{36})\/(aprovar|negar|pausar|retomar|revogar)$/i);
    if (post && (c === '/contador/escritorio' || c === '/contador/escritorio/convidar' || c === '/contador/escritorio/cancelar-convite' || acaoDoVinculo)) {
      const f = await formulario(req, res);
      if (!f) return true;
      if (!dono.acesso?.titular) {
        res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }).end('Só o titular da conta decide quem do escritório de contabilidade vê esta empresa.');
        return true;
      }
      const eu = { pessoaId: dono.pessoaId };
      const opcoes = { ...eu, escopos: escoposDoFormulario(f), prazoMeses: f.get('prazo') };
      const semVinculo = () => { res.writeHead(404, { 'cache-control': 'no-store' }).end(); return true; };
      if (acaoDoVinculo) {
        const id = acaoDoVinculo[1].toLowerCase();
        const acao = acaoDoVinculo[2].toLowerCase();
        const r = acao === 'aprovar' ? await aprovaPedido(dono.casaId, id, opcoes)
          : acao === 'negar' ? await negaPedido(dono.casaId, id, eu)
            : acao === 'revogar' ? await revoga(dono.casaId, id, eu)
              : await mudaAcesso(dono.casaId, id, acao === 'pausar' ? 'pausar' : 'retomar', eu);
        if (r.naoAchou) return semVinculo();
        if (r.erro) { await telaDoEscritorio(req, res, dono, { erro: r.erro }); return true; }
        vai(res, `/contador/escritorio?feito=${{ aprovar: 'aprovado', negar: 'negado', revogar: 'revogado', pausar: 'pausado', retomar: 'retomado' }[acao]}`);
        return true;
      }
      if (c === '/contador/escritorio/convidar') {
        const r = await convidaEscritorio(dono.casaId, { ...opcoes, email: f.get('email') });
        const empresa = (await consulta('SELECT COALESCE(negocio_nome, nome) AS nome FROM casa WHERE id = $1', [dono.casaId])).rows[0]?.nome ?? 'a empresa';
        const link = `${appUrl}/escritorio/convite/${r.token}`;
        // o token aparece UMA vez, nesta resposta (no banco fica só o hash)
        await telaDoEscritorio(req, res, dono, { novo: { link, mailto: mailtoDoConvite({ email: r.email, link, empresa }) }, aviso: 'Convite criado.' });
        return true;
      }
      if (c === '/contador/escritorio/cancelar-convite') {
        await cancelaConvite(dono.casaId, eu);
        vai(res, '/contador/escritorio?feito=convite-cancelado');
        return true;
      }
      const acao = f.get('acao');
      if (acao === 'desconectar') {
        await revogaTodos(dono.casaId, eu);
        vai(res, '/contador?feito=desconectado#escritorio');
        return true;
      }
      if (acao === 'procurar') {
        // mostra nome, CNPJ e CRC antes de pedir: código digitado errado não entrega a empresa a outro escritório
        const e = await procuraEscritorioPorCodigo(f.get('codigo'));
        await telaDoEscritorio(req, res, dono, e ? { achado: e } : { erro: 'Não achei um escritório de contabilidade com esse código. Confira com o seu contador.' });
        return true;
      }
      if (acao === 'conectar') {
        const r = await pedeAoEscritorio(dono.casaId, f.get('codigo'), opcoes);
        if (r.erro) { await telaDoEscritorio(req, res, dono, { erro: r.erro }); return true; }
        if (r.ja) { await telaDoEscritorio(req, res, dono, { aviso: r.ja === 'pendente' ? 'Já existe um pedido com este escritório.' : 'Este escritório já tem acesso.' }); return true; }
        vai(res, '/contador/escritorio?feito=pedido');
        return true;
      }
      res.writeHead(400).end();
      return true;
    }
    const cancelar = c.match(/^\/contador\/link\/([0-9a-f-]{36})\/cancelar$/);
    if (post && cancelar) {
      if (!await formulario(req, res)) return true;
      await consulta('UPDATE acesso_contador SET revogado_em = now() WHERE id = $1 AND casa_id = $2 AND revogado_em IS NULL', [cancelar[1], dono.casaId]);
      vai(res, '/contador?feito=cancelado#link');
      return true;
    }
    res.writeHead(404).end();
    return true;
  };
}
