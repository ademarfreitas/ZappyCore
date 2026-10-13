/**
 * As rotas da cobrança.
 *
 *   GET  /cobranca/regua                    a régua: configuração, lista para aprovar e enviadas
 *   POST /cobranca/regua                    acao = config | aprovar | descartar
 *   GET  /cobranca/regua/<grupo>/abrir      marca como enviada pelo WhatsApp do dono e abre o wa.me
 *   GET  /cobranca/boletos[?ret=<arquivo>]   boletos: convênio, gerar, remessa, retorno e a lista
 *   POST /cobranca/boletos                   acao = config | gerar | remessa | retorno
 *   GET  /cobranca/boletos/<id>              o boleto para imprimir
 *   GET  /cobranca/boletos/arquivo/<id>      baixar a remessa (ou o retorno guardado)
 *
 * Permissão (perfis.js): "cobrar" para tudo; mudar a configuração é de quem
 * tem "empresa" (é a voz da empresa saindo sozinha), conferido aqui.
 */
import { randomBytes } from 'node:crypto';
import { consulta } from '../banco.js';
import { configDaCasa, configDoFormulario, salvaConfig, listaParaAprovar, decideGrupo, historicoDaRegua, descadastrados } from './regua.js';
import * as B from './boletos.js';
import { NOMES_DOS_BANCOS } from './boleto.js';
import { paginaRegua, paginaBoletos, paginaBoletoImpresso } from './html.js';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

export function rotasDaCobranca(d) {
  const { donoOuEntrar, html, tokenDoForm, corpoCru, corpoRecusado, cabecalhosSeguros, hojeISO, envia } = d;
  const modelo = () => process.env.WHATSAPP_MODELO_COBRANCA || null;
  const pagina = (res, fn) => { const n = randomBytes(16).toString('base64'); html(res, fn(n), cabecalhosSeguros(n)); };
  const vai = (res, para) => res.writeHead(303, { location: para, 'cache-control': 'no-store' }).end();
  async function formulario(req, res) {
    let campos;
    try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return null; }
    if (campos.get('form') !== tokenDoForm(req)) { res.writeHead(403).end(); return null; }
    return campos;
  }

  async function regua(req, res, dono, url) {
    const hoje = hojeISO();
    if (req.method === 'POST') {
      const f = await formulario(req, res);
      if (!f) return;
      const acao = f.get('acao');
      if (acao === 'config') {
        if (!dono.acesso.pode('empresa')) { res.writeHead(403).end(); return; }
        const cfg = configDoFormulario(f);
        await salvaConfig(dono.casaId, cfg);
        return vai(res, `/cobranca/regua?ok=${encodeURIComponent(cfg.ligada ? 'Cobrança automática ligada.' : 'Cobrança automática desligada: nenhuma mensagem sai.')}`);
      }
      if (acao === 'aprovar' || acao === 'descartar') {
        const r = await decideGrupo(dono.casaId, f.get('grupo'), acao === 'aprovar' ? 'aprovado' : null, hoje, { envia, modelo: modelo() });
        if (r.erro) return vai(res, `/cobranca/regua?erro=${encodeURIComponent(r.erro)}`);
        return vai(res, `/cobranca/regua?ok=${encodeURIComponent(r.descartado ? `A cobrança de ${r.g.cliente} não vai sair.` : `Cobrança enviada para ${r.g.cliente}.`)}`);
      }
      res.writeHead(400).end();
      return;
    }
    const [cfg, lista, historico, saidos, pix] = await Promise.all([
      configDaCasa(dono.casaId), listaParaAprovar(dono.casaId, hoje), historicoDaRegua(dono.casaId), descadastrados(dono.casaId),
      consulta('SELECT pix_chave FROM casa WHERE id = $1', [dono.casaId]).then((x) => !!x.rows[0]?.pix_chave),
    ]);
    pagina(res, (n) => paginaRegua({ dono, plano: dono.plano, nonce: n, form: tokenDoForm(req),
      aviso: url.searchParams.get('ok'), erro: url.searchParams.get('erro'),
      r: { cfg, lista, historico, saidos, temModelo: !!modelo(), podeConfigurar: dono.acesso.pode('empresa'), temPix: pix } }));
  }

  /** O dono manda do WhatsApp dele: fica registrado (não sai de novo) e abre o wa.me com o texto. */
  async function abrir(req, res, dono, grupo) {
    const r = await decideGrupo(dono.casaId, grupo, 'link', hojeISO());
    if (r.erro) return vai(res, `/cobranca/regua?erro=${encodeURIComponent(r.erro)}`);
    res.writeHead(303, { location: r.link, 'cache-control': 'no-store, private', 'referrer-policy': 'no-referrer' }).end();
  }

  // ------------------------------------------------------------ boletos
  async function boletos(req, res, dono, url) {
    const hoje = hojeISO();
    let valores = null, erros = null;
    if (req.method === 'POST') {
      const f = await formulario(req, res);
      if (!f) return;
      const acao = f.get('acao');
      if (acao === 'config') {
        if (!dono.acesso.pode('empresa')) { res.writeHead(403).end(); return; }
        const v = B.validaConfig(Object.fromEntries(f));
        if (v.ok) {
          await B.salvaConfig(dono.casaId, v.dados);
          return vai(res, `/cobranca/boletos?ok=${encodeURIComponent('Convênio salvo.')}`);
        }
        valores = Object.fromEntries(f); erros = v.erros;
      } else if (acao === 'gerar') {
        const ids = f.getAll('conta').filter((x) => new RegExp(`^${UUID}$`, 'i').test(x));
        if (!ids.length) return vai(res, `/cobranca/boletos?erro=${encodeURIComponent('Marque as contas que vão virar boleto.')}`);
        const r = await B.geraBoletos(dono.casaId, ids, hoje);
        if (r.erro) return vai(res, `/cobranca/boletos?erro=${encodeURIComponent(r.erro)}`);
        const txt = `${r.gerados.length} ${r.gerados.length === 1 ? 'boleto gerado' : 'boletos gerados'}.` +
          (r.pulados.length ? ` Ficaram de fora (sem CPF/CNPJ): ${r.pulados.map((x) => x.cliente).join(', ')}.` : '') +
          (r.gerados.length ? ' Agora gere a remessa e mande ao banco.' : '');
        return vai(res, `/cobranca/boletos?ok=${encodeURIComponent(txt)}`);
      } else if (acao === 'remessa') {
        const r = await B.geraRemessaDaCasa(dono.casaId);
        if (r.erro) return vai(res, `/cobranca/boletos?erro=${encodeURIComponent(r.erro)}`);
        return vai(res, `/cobranca/boletos?ok=${encodeURIComponent(`Remessa ${r.nome} pronta, com ${r.boletos} ${r.boletos === 1 ? 'boleto' : 'boletos'}. Baixe na lista de arquivos e envie no site do banco.`)}`);
      } else if (acao === 'retorno') {
        const texto = String(f.get('retorno') ?? '');
        if (!texto.trim()) return vai(res, `/cobranca/boletos?erro=${encodeURIComponent('Escolha o arquivo de retorno.')}`);
        const r = await B.importaRetorno(dono.casaId, texto, { pessoaId: dono.pessoaId ?? null, hoje });
        if (r.erro) return vai(res, `/cobranca/boletos?erro=${encodeURIComponent(r.erro)}`);
        return vai(res, `/cobranca/boletos?ret=${r.id}`);
      } else { res.writeHead(400).end(); return; }
    }
    const [cfg, contas, lista, arquivos] = await Promise.all([
      B.configDaCasa(dono.casaId), B.contasParaBoleto(dono.casaId, hoje), B.boletosDaCasa(dono.casaId), B.arquivosDaCasa(dono.casaId)]);
    const retId = url.searchParams.get('ret');
    const retorno = retId && new RegExp(`^${UUID}$`, 'i').test(retId) ? (await B.arquivoDaCasa(dono.casaId, retId))?.resumo ?? null : null;
    pagina(res, (n) => paginaBoletos({ dono, plano: dono.plano, nonce: n, form: tokenDoForm(req),
      aviso: url.searchParams.get('ok'), erro: url.searchParams.get('erro'),
      r: { cfg, valores, erros, contas, boletos: lista, arquivos, retorno, podeConfigurar: dono.acesso.pode('empresa'), bancos: NOMES_DOS_BANCOS } }));
  }

  async function imprime(req, res, dono, id) {
    const x = await B.boletoParaImprimir(dono.casaId, id);
    if (!x) { res.writeHead(404).end(); return; }
    pagina(res, (n) => paginaBoletoImpresso({ b: x.boleto, cfg: x.cfg, nonce: n }));
  }

  async function arquivo(req, res, dono, id) {
    const a = await B.arquivoDaCasa(dono.casaId, id);
    if (!a) { res.writeHead(404).end(); return; }
    // o banco quer o arquivo em ASCII puro (o CNAB não tem acento)
    res.writeHead(200, { 'content-type': 'text/plain; charset=us-ascii', 'content-disposition': `attachment; filename="${a.nome.replace(/[^A-Za-z0-9_.-]/g, '')}"`, 'cache-control': 'no-store, private', 'x-content-type-options': 'nosniff' });
    res.end(Buffer.from(a.conteudo, 'latin1'));
  }

  return async function trata(req, res, url) {
    const c = url.pathname.replace(/\/+$/, '');
    const ab = c.match(new RegExp(`^/cobranca/regua/(${UUID})/abrir$`, 'i'));
    const imp = c.match(new RegExp(`^/cobranca/boletos/(${UUID})$`, 'i'));
    const arq = c.match(new RegExp(`^/cobranca/boletos/arquivo/(${UUID})$`, 'i'));
    if (c === '/cobranca/boletos' || imp || arq) {
      if (c === '/cobranca/boletos' ? !['GET', 'POST'].includes(req.method) : req.method !== 'GET') { res.writeHead(405).end(); return true; }
      const dono = await donoOuEntrar(req, res);
      if (!dono) return true;
      if (imp) await imprime(req, res, dono, imp[1].toLowerCase());
      else if (arq) await arquivo(req, res, dono, arq[1].toLowerCase());
      else await boletos(req, res, dono, url);
      return true;
    }
    if (c !== '/cobranca/regua' && !ab) return false;
    if (ab ? req.method !== 'GET' : !['GET', 'POST'].includes(req.method)) { res.writeHead(405).end(); return true; }
    const dono = await donoOuEntrar(req, res);
    if (!dono) return true;
    if (ab) await abrir(req, res, dono, ab[1].toLowerCase());
    else await regua(req, res, dono, url);
    return true;
  };
}
