/**
 * As rotas de Contador e impostos.
 *
 *   GET  /contador[?mes=]                  a tela do mês
 *   GET  /contador/pacote.zip?mes=         o pacote do contador
 *   GET  /contador/relatorio-mei?mes=      o relatório mensal do MEI (imprimir)
 *   POST /contador/config                  regime, natureza, contato do contador
 *   POST /contador/link                    cria o link do contador (mostra UMA vez)
 *   POST /contador/link/<id>/cancelar      cancela
 *   GET  /c/<código>[?mes=] · /pacote.zip · /relatorio-mei   o acesso do contador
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
    const [f, links] = await Promise.all([fechamentoDoMes(dono.casaId, chave), linksDa(dono.casaId)]);
    const ano = f.cfg.regime === 'mei' ? await resumoDoAno(dono.casaId, Number(chave.slice(0, 4))) : null;
    const n = nonce();
    html(res, paginaContador({ dono, plano: dono.plano, f, ano, hoje, form: tokenDoForm(req), nonce: n, links,
      novoLink: extra.novoLink ?? null, aviso: extra.aviso ?? { salvo: 'Configuração salva.', cancelado: 'Link cancelado.' }[url.searchParams.get('feito')] ?? null }), cabecalhosSeguros(n));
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

  async function acessoDoLink(token, conta = false) {
    if (!/^[A-Za-z0-9_-]{30,64}$/.test(token)) return null;
    const r = await consulta(
      `UPDATE acesso_contador SET acessos = acessos + $2, ultimo_acesso_em = CASE WHEN $2 = 1 THEN now() ELSE ultimo_acesso_em END
        WHERE token_hash = $1 AND revogado_em IS NULL AND expira_em > now() RETURNING casa_id`, [hash(token), conta ? 1 : 0]);
    return r.rows[0]?.casa_id ?? null;
  }
  const PUBLICO = (n) => ({ ...cabecalhosSeguros(n), 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store, private' });

  async function publico(req, res, url, token, sub) {
    if (ipAcimaDoLimite(req, 120, 60)) { res.writeHead(429).end(); return; }
    const casaId = await acessoDoLink(token, !sub);
    if (!casaId) return d.linkInvalido(res);
    const hoje = hojeISO();
    const chave = mesValido(url.searchParams.get('mes'), hoje);
    const empresa = (await consulta('SELECT negocio_nome, cnpj FROM casa WHERE id = $1', [casaId])).rows[0];
    if (sub === 'pacote.zip') return zipResposta(res, await pacoteDoMes(casaId, chave, hoje), chave, empresa?.negocio_nome);
    if (sub === 'relatorio-mei') return relatorio(res, casaId, chave);
    const f = await fechamentoDoMes(casaId, chave);
    const ano = f.cfg.regime === 'mei' ? await resumoDoAno(casaId, Number(chave.slice(0, 4))) : null;
    const n = nonce();
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...PUBLICO(n) });
    res.end(paginaContador({ f, ano, hoje, nonce: n, publico: true, base: `/c/${token}`, empresa }));
  }

  return async function trata(req, res, url) {
    const c = url.pathname;
    const get = req.method === 'GET', post = req.method === 'POST';
    const pub = c.match(/^\/c\/([A-Za-z0-9_-]{30,64})(?:\/(pacote\.zip|relatorio-mei))?$/);
    if (pub && get) { await publico(req, res, url, pub[1], pub[2] ?? null); return true; }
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
