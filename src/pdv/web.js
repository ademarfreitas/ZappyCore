/**
 * As rotas do PDV (frente de caixa).
 *
 *   GET  /pdv                       abre o caixa, ou a tela de venda se já está aberto
 *   POST /pdv/abrir                 abre o caixa (fundo de troco)
 *   POST /pdv/venda                 a venda (JSON) — idempotente pelo id de envio
 *   POST /pdv/produto               cadastro rápido de um código lido que não existe (JSON)
 *   GET  /pdv/orcamento?numero=     um orçamento para o carrinho (JSON)
 *   GET  /pdv/vale?codigo=          saldo do vale-troca (JSON)
 *   GET  /pdv/pix?valor=            QR do Pix com o valor (chave da empresa)
 *   POST /pdv/nfce/<venda>          emite a NFC-e da venda
 *   GET  /pdv/recibo/<venda>        recibo de 80 mm (?zap=1 abre o WhatsApp)
 *   GET  /pdv/vendas · POST /pdv/vendas/<id>/cancelar
 *   GET  /pdv/movimento · POST      sangria e suprimento (transferência gaveta ↔ cofre/banco)
 *   GET  /pdv/receber · POST        o cliente paga a caderneta no balcão
 *   GET  /pdv/devolucao · POST      devolução e troca (vale-troca, dinheiro, Pix, estorno, caderneta)
 *   GET  /pdv/devolucao/<id>        comprovante da devolução (e o vale)
 *   GET  /pdv/fechar · POST         fechamento cego → relatório Z
 *   GET  /pdv/caixa/<id>            relatório de um caixa (dono)
 *   GET  /pdv/relatorio             relatório do balcão por período (dono)
 *   GET  /pdv/config · POST         taxas da maquininha, limite de desconto, PIN, balança (dono/gerente)
 *   GET  /pdv/etiquetas · POST      etiquetas de código de barras e código interno
 *   POST /pdv/maquininha            manda a cobrança para a maquininha / gera o Pix dinâmico (JSON)
 *   GET  /pdv/maquininha/<id>       o estado da cobrança (a tela pergunta a cada 1,5 s)
 *   POST /pdv/maquininha/<id>/cancelar
 *   POST /pdv/maquininha/aviso/stone   o webhook da Stone (sem login: só antecipa a consulta)
 *
 * Permissão (perfis.js): "vendas.lancar" — quem vende no balcão. Plano: o
 * recurso "pdv" (planos.js). As chamadas JSON exigem o token do formulário no
 * cabeçalho x-form e a mesma origem.
 */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { consulta } from '../banco.js';
import { depositosDaCasa } from '../deposito.js';
import { caixaAberto, abreCaixa, movimentaCaixa, recebeNoCaixa, resumoDoCaixa, fechaCaixa, caixasRecentes, textoDoFechamento } from './caixa.js';
import { promocoesAtivas, promocoesDaCasa, criaPromocao, encerraPromocao, categoriasDeProduto, TIPOS as TIPOS_PROMO, DIAS as DIAS_PROMO } from './promocoes.js';
import { vendePdv, vendaOffline, catalogoPdv, clientesPdv, vendedoresPdv, cancelaVendaPdv, vendasDoCaixa, vendaParaRecibo, valePorCodigo, orcamentoParaPdv } from './venda.js';
import { vendaParaDevolver, devolve, devolucaoParaComprovante, devolucoesRecentes } from './devolucao.js';
import { configPdv, salvaConfigPdv, salvaParteDoPdv, definePin, aprovacao, ehSupervisor, liquidaRecebiveis } from './config.js';
import { relatorioPdv } from './relatorio.js';
import { pode as planoPode } from '../planos.js';
import { cobra, acompanha, cancelaCobranca, cobrancasDaVenda, estornaCobrancas, salvaMaquininha, dispositivosMp, modoPdvMp, resumoMaquininha, avisoDoProvedor } from './maquininha.js';
import { produtosParaEtiqueta, geraCodigosInternos, svgEan } from './etiquetas.js';
import { criaProduto } from '../cadastro.js';
import { contagemDeEstoque } from '../estoque.js';
import { payloadPix, qrSvg } from '../pix.js';
import { configDaCasa, rascunhoDaVenda, emite } from '../fiscal/notas.js';
import { cupomDaVenda, htmlDoCupom, htmlGaveta, escpos, escposGaveta, abreGaveta, modeloTeste, PORTA_AGENTE } from './cupom.js';
import { audita } from '../auditoria.js';
import {
  paginaAbrirCaixa, paginaPdv, paginaFecharCaixa, paginaRelatorioCaixa, paginaVendasDoCaixa, paginaMovimento, paginaRecibo,
  paginaReceber, paginaDevolucao, paginaComprovanteDevolucao, paginaConfigPdv, paginaPromocoes, paginaRelatorioPdv, paginaEtiquetas, paginaImprimeEtiquetas, paginaImpressora,
} from '../html-pdv.js';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const num = (t) => { let s = String(t ?? '').trim().replace(/\s/g, ''); if (!s) return NaN; if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); return Number(s); };
const AGENTE = `http://127.0.0.1:${PORTA_AGENTE}`, AGENTE_LOCALHOST = `http://localhost:${PORTA_AGENTE}`;
/**
 * Service worker do PDV: guarda a ÚLTIMA tela de venda que abriu com internet
 * (catálogo, clientes e o caixa vêm dentro dela) e a devolve quando não há
 * conexão — a venda segue pela fila do aparelho, que já existia. Só a tela
 * /pdv; nada mais é guardado. Se o servidor responder que a pessoa não está
 * mais logada (redireciona para entrar), a cópia é apagada.
 */
export const SERVICE_WORKER = `const CACHE = 'zappy-pdv-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname !== '/pdv' || e.request.mode !== 'navigate') return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.redirected || !r.ok) { caches.delete(CACHE); return r; }
    if ((r.headers.get('content-type') || '').includes('text/html')) { const copia = r.clone(); caches.open(CACHE).then((k) => k.put('/pdv', copia)); }
    return r;
  }).catch(() => caches.match('/pdv').then((r) => r || new Response('<!doctype html><meta charset="utf-8"><title>Sem internet</title><p style="font:16px system-ui;padding:24px">Sem internet, e o PDV ainda não foi aberto neste aparelho com conexão. Assim que a internet voltar, abra o PDV uma vez: daí em diante ele abre mesmo sem internet.</p>', { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } }))));
});
self.addEventListener('message', (e) => { if (e.data === 'limpar') caches.delete(CACHE); });
`;

/** Os arquivos do agente para baixar (pasta agente/ do projeto). */
function arquivoDoAgente(res, nome, tipo) {
  let b;
  try { b = readFileSync(new URL(`../../agente/${nome}`, import.meta.url)); } catch { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': tipo, 'content-disposition': `attachment; filename="${nome}"`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }).end(b);
}
const somaDias = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

export function rotasDoPdv(d) {
  const { donoOuEntrar, html, tokenDoForm, corpoCru, corpoRecusado, cabecalhosSeguros, hojeISO, mesmaOrigem, avisaOTitular, appUrl, emiteSozinho = null } = d;
  const nonce = () => randomBytes(16).toString('base64');
  const vai = (res, para) => res.writeHead(303, { location: para, 'cache-control': 'no-store' }).end();
  const pagina = (res, fn) => { const n = nonce(); html(res, fn(n), cabecalhosSeguros(n)); };
  // a tela de venda fala com o próprio servidor (fila sem internet, Pix, NFC-e)
  const cspPdv = (n) => {
    const base = cabecalhosSeguros(n);
    // + o Zappy Agente (impressora e gaveta, só no próprio computador) e o cupom num quadro escondido (impressão)
    return { ...base, 'content-security-policy': base['content-security-policy'].replace("connect-src 'none'", `connect-src 'self' ${AGENTE} ${AGENTE_LOCALHOST}; frame-src 'self'; worker-src 'self'`), 'permissions-policy': 'camera=(self)' };
  };
  // o cupom pode ser aberto dentro da tela do PDV (quadro escondido que imprime)
  const cspCupom = (n) => {
    const base = cabecalhosSeguros(n);
    return { ...base, 'content-security-policy': base['content-security-policy'].replace("frame-ancestors 'none'", "frame-ancestors 'self'") };
  };
  const json = (res, status, corpo) => res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(corpo));
  const ctxDe = (dono) => ({ pessoaId: dono.pessoaId ?? null, vendedorId: dono.acesso?.funcionarioId ?? null, acesso: dono.acesso ?? null });
  const pode = (dono, p) => !dono.acesso || dono.acesso.pode(p);

  async function formulario(req, res) {
    let campos;
    try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return null; }
    if (campos.get('form') !== tokenDoForm(req)) { res.writeHead(403).end(); return null; }
    return campos;
  }
  const jsonOk = (req, res) => {
    if (req.headers['x-form'] !== tokenDoForm(req) || !mesmaOrigem(req)) { req.resume(); json(res, 403, { erro: 'Sessão expirada. Recarregue a página.' }); return false; }
    return true;
  };
  async function corpoJson(req, res) {
    try { return JSON.parse((await corpoCru(req)).toString('utf8')); } catch { json(res, 400, { erro: 'Pedido inválido.' }); return null; }
  }

  async function inicio(req, res, dono, extra = {}) {
    const sessao = await caixaAberto(dono.casaId, dono.pessoaId ?? null);
    if (!sessao) {
      const podeVerTurnos = pode(dono, 'financeiro.ver');
      const recentes = podeVerTurnos ? await caixasRecentes(dono.casaId) : [];
      // com mais de um depósito, o caixa escolhe de qual ele vende (deposito.js)
      const depositos = (await depositosDaCasa(dono.casaId)).filter((d) => d.ativo);
      return pagina(res, (n) => paginaAbrirCaixa({ dono, plano: dono.plano, form: tokenDoForm(req), nonce: n, recentes, podeVerTurnos, erro: extra.erro ?? null, depositos: depositos.length > 1 ? depositos : [] }));
    }
    // o que a maquininha já depositou baixa agora (além do relógio do servidor)
    liquidaRecebiveis(hojeISO(), dono.casaId).catch(() => {});
    const [produtos, clientes, empresa, fiscal, cfg, vendedores, promocoes] = await Promise.all([
      catalogoPdv(dono.casaId), clientesPdv(dono.casaId),
      consulta('SELECT pix_chave FROM casa WHERE id = $1', [dono.casaId]).then((r) => r.rows[0]),
      configDaCasa(dono.casaId).catch(() => null),
      configPdv(dono.casaId),
      vendedoresPdv(dono.casaId),
      promocoesAtivas(dono.casaId, hojeISO()),
    ]);
    const n = nonce();
    html(res, paginaPdv({ dono, sessao, produtos, clientes, vendedores, promocoes, operadorId: ctxDe(dono).vendedorId, form: tokenDoForm(req), nonce: n, pix: !!empresa?.pix_chave,
      nfce: !!(fiscal?.existe && fiscal.emite_nfce && pode(dono, 'fiscal.emitir')),
      nfceAuto: !!(fiscal?.existe && fiscal.emite_nfce && fiscal.emite_ao_vender),
      cfg, maq: resumoMaquininha(cfg), supervisor: ehSupervisor(dono.acesso), podeCadastrar: pode(dono, 'produtos.editar'), podeConfigurar: ehSupervisor(dono.acesso),
      podeRelatorio: pode(dono, 'financeiro.ver'), podeEtiquetas: pode(dono, 'produtos.ver') }), cspPdv(n));
  }

  async function venda(req, res, dono) {
    if (!jsonOk(req, res)) return;
    const corpo = await corpoJson(req, res);
    if (!corpo) return;
    // Venda feita sem internet: já aconteceu — o cliente pagou e levou. Vai para
    // o caixa em que foi feita (mesmo que já fechado) e no dia em que foi feita.
    const off = await vendaOffline(dono.casaId, corpo);
    const sessao = off?.sessao ?? await caixaAberto(dono.casaId, dono.pessoaId ?? null);
    if (!sessao) return json(res, 409, { erro: 'O caixa está fechado. Abra o caixa para vender.' });
    const r = await vendePdv(dono.casaId, corpo, { ...ctxDe(dono), crm: planoPode(dono.plano, 'crm'), sessaoId: sessao.id, hoje: off?.dia ?? hojeISO(), offline: !!off });
    // a NFC-e sai sozinha quando a empresa ligou "emitir ao vender"
    if (r.ok && !r.repetida && emiteSozinho) emiteSozinho(dono.casaId, { vendaId: r.vendaId });
    // alerta de sangria: dinheiro na gaveta acima do limite da loja
    if (r.ok) {
      r.dinheiro = Array.isArray(corpo.pagamentos) && corpo.pagamentos.some((p) => p?.forma === 'dinheiro');
      const cfg = await configPdv(dono.casaId);
      if (cfg.limiteGaveta) {
        const rc = await resumoDoCaixa(dono.casaId, sessao.id).catch(() => null);
        if (rc && rc.esperado.dinheiro > cfg.limiteGaveta) r.alertaSangria = { naGaveta: rc.esperado.dinheiro, limite: cfg.limiteGaveta };
      }
    }
    return json(res, r.precisaAprovacao ? 200 : r.erro ? 422 : 200, r);
  }

  async function maquininha(req, res, dono) {
    if (!jsonOk(req, res)) return;
    const sessao = await caixaAberto(dono.casaId, dono.pessoaId ?? null);
    if (!sessao) { req.resume(); return json(res, 409, { erro: 'O caixa está fechado.' }); }
    const c = await corpoJson(req, res);
    if (!c) return;
    const [cfg, emp] = await Promise.all([configPdv(dono.casaId), empresa(dono.casaId)]);
    const r = await cobra(dono.casaId, cfg, { forma: c.forma, valor: c.valor, parcelas: c.parcelas, sessaoId: sessao.id, pessoaId: dono.pessoaId ?? null, empresa: emp?.negocio_nome });
    return json(res, r.erro ? 422 : 200, r);
  }

  async function produtoRapido(req, res, dono) {
    if (!jsonOk(req, res)) return;
    if (!pode(dono, 'produtos.editar')) { req.resume(); return json(res, 403, { erro: 'Seu perfil não cadastra produto. Chame o gerente.' }); }
    const c = await corpoJson(req, res);
    if (!c) return;
    const nome = String(c.nome ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
    const preco = num(c.preco);
    if (nome.length < 2) return json(res, 422, { erro: 'Digite o nome do produto.' });
    if (!(preco >= 0)) return json(res, 422, { erro: 'Digite o preço.' });
    const estoque = c.estoque === '' || c.estoque === null || c.estoque === undefined ? null : num(c.estoque);
    try {
      // nome que já existe: o código lido passa a ser desse produto (preço e estoque dele não mudam)
      const r = await criaProduto(dono.casaId, { nome, preco, custo: Number.isNaN(num(c.custo)) ? null : num(c.custo), estoque: null, codigo_barras: String(c.codigo ?? '') });
      if (r.novo && estoque > 0) await contagemDeEstoque(dono.casaId, { produto: r.produto.nome, quantidade: estoque, motivo: 'estoque inicial (PDV)' });
      const p = (await consulta('SELECT id, nome, tipo, preco::float AS preco, estoque::float AS estoque, codigo_barras AS cb, sku FROM produto WHERE id = $1', [r.produto.id])).rows[0];
      return json(res, 200, { ok: true, produto: p, existia: !r.novo });
    } catch (e) {
      if (e.codigoDeBarras) return json(res, 422, { erro: e.codigoDeBarras });
      throw e;
    }
  }

  async function pix(req, res, dono, url) {
    const v = Number(url.searchParams.get('valor'));
    const e = (await consulta('SELECT pix_chave, pix_cidade, negocio_nome FROM casa WHERE id = $1', [dono.casaId])).rows[0];
    if (!e?.pix_chave) return json(res, 200, { ok: false, erro: 'Cadastre a chave Pix em Minha empresa.' });
    const p = payloadPix({ chave: e.pix_chave, nome: e.negocio_nome, cidade: e.pix_cidade, valor: v, txid: `PDV${Date.now().toString(36)}` });
    if (!p.ok) return json(res, 200, { ok: false, erro: p.erro });
    return json(res, 200, { ok: true, payload: p.payload, svg: qrSvg(p.payload, { tamanho: 180 }) });
  }

  async function nfce(req, res, dono, vendaId) {
    if (!jsonOk(req, res)) return;
    req.resume();
    if (!pode(dono, 'fiscal.emitir')) return json(res, 403, { erro: 'Seu perfil não emite nota.' });
    const r = await rascunhoDaVenda(dono.casaId, vendaId, { modelo: 'nfce', pessoaId: dono.pessoaId ?? null, origem: 'site' });
    if (r.erro) return json(res, 422, { erro: r.erro });
    const e = await emite(dono.casaId, r.id, { pessoaId: dono.pessoaId ?? null, plano: dono.plano, hoje: hojeISO() });
    if (e.erro) return json(res, 422, { erro: e.pendencias?.length ? `${e.erro} Abra a nota para completar.` : e.erro, link: `/fiscal/notas/${r.id}` });
    return json(res, 200, { ok: true, status: e.status, link: `/fiscal/notas/${r.id}` });
  }

  async function empresa(casaId) {
    return (await consulta('SELECT negocio_nome, cnpj, endereco FROM casa WHERE id = $1', [casaId])).rows[0];
  }

  /** GET /pdv/cupom/<venda> — o cupom (NFC-e ou recibo) para imprimir; ?auto=1 imprime ao abrir. */
  async function cupom(req, res, dono, vendaId, url) {
    const [c, cfg] = await Promise.all([cupomDaVenda(dono.casaId, vendaId), configPdv(dono.casaId)]);
    if (!c) { res.writeHead(404).end(); return; }
    const n = nonce();
    const vias = Number(url.searchParams.get('vias')) || cfg.impressao.vias;
    html(res, htmlDoCupom(c.modelo, { nonce: n, auto: url.searchParams.get('auto') === '1', vias, largura: cfg.impressao.largura }), cspCupom(n));
  }

  /** GET /pdv/cupom/<venda>/escpos — o mesmo cupom em ESC/POS para o Zappy Agente (com o pulso da gaveta quando a regra manda). */
  async function cupomEscpos(req, res, dono, vendaId, url) {
    const [c, cfg] = await Promise.all([cupomDaVenda(dono.casaId, vendaId), configPdv(dono.casaId)]);
    if (!c) return json(res, 404, { erro: 'Venda não encontrada.' });
    const gaveta = url.searchParams.get('gaveta') === '0' ? false : abreGaveta(cfg.impressao.gaveta, c.modelo);
    const dados = escpos(c.modelo, { colunas: cfg.impressao.largura === 58 ? 32 : 48, gaveta, qrNativo: cfg.impressao.qrNativo,
      vias: Number(url.searchParams.get('vias')) || cfg.impressao.vias });
    json(res, 200, { tipo: c.modelo.tipo, gaveta, dados: dados.toString('base64') });
  }

  /** POST /pdv/gaveta — abrir a gaveta sem venda (troco, conferência): fica na auditoria, com quem e quando. */
  async function gavetaSemVenda(req, res, dono) {
    if (!jsonOk(req, res)) return;
    const corpo = await corpoJson(req, res);
    if (!corpo) return;
    const sessao = await caixaAberto(dono.casaId, dono.pessoaId ?? null);
    await audita(dono.casaId, { pessoaId: dono.pessoaId ?? null, entidade: 'gaveta', entidadeId: sessao?.id ?? null, acao: 'abriu',
      depois: { motivo: String(corpo.motivo ?? '').slice(0, 120) || 'sem venda', caixa: sessao?.numero ?? null } });
    json(res, 200, { ok: true, dados: escposGaveta().toString('base64') });
  }

  async function recibo(req, res, dono, vendaId, url) {
    const v = await vendaParaRecibo(dono.casaId, vendaId);
    if (!v) { res.writeHead(404).end(); return; }
    const n = nonce();
    html(res, paginaRecibo({ v, empresa: await empresa(dono.casaId), nonce: n, zap: url.searchParams.get('zap') === '1' }), cabecalhosSeguros(n));
  }

  // ---------------------------------------------------------------- devolução
  async function devolucao(req, res, dono, url, sessao) {
    const form = tokenDoForm(req);
    const tela = async (extra = {}) => {
      const numero = extra.numero ?? url.searchParams.get('venda');
      const venda = numero ? await vendaParaDevolver(dono.casaId, numero) : null;
      const recentes = await devolucoesRecentes(dono.casaId, 15);
      const cfg = await configPdv(dono.casaId);
      pagina(res, (n) => paginaDevolucao({ dono, plano: dono.plano, form, nonce: n, sessao, venda, recentes, precisaPin: !ehSupervisor(dono.acesso) && cfg.exigeGerente.devolver, ...extra }));
    };
    if (req.method === 'GET') return tela();
    const f = await formulario(req, res);
    if (!f) return;
    const itens = [...f.keys()].filter((k) => k.startsWith('q_')).map((k) => ({ id: k.slice(2), quantidade: num(f.get(k)) })).filter((i) => i.quantidade > 0);
    const r = await devolve(dono.casaId, { vendaId: f.get('venda'), itens, reembolso: f.get('reembolso'), motivo: f.get('motivo'), pin: f.get('pin') || null },
      { ...ctxDe(dono), sessaoId: sessao.id, hoje: hojeISO() });
    if (r.ok) return vai(res, `/pdv/devolucao/${r.id}?feita=1`);
    return tela({ numero: f.get('venda'), erro: r.erro ?? r.motivo, pedePin: !!r.precisaAprovacao, motivoPin: r.motivo ?? null });
  }

  return async function trata(req, res, url) {
    const c = url.pathname;
    if (c !== '/pdv' && !c.startsWith('/pdv/')) return false;
    const get = req.method === 'GET', post = req.method === 'POST';
    // o service worker do PDV (abrir sem internet): público, como todo script; escopo /pdv
    if (get && c === '/pdv/sw.js') {
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'service-worker-allowed': '/pdv', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' }).end(SERVICE_WORKER);
      return true;
    }
    // o aviso da Stone (webhook charge.paid): sem login — só faz a cobrança daquele pedido ser
    // consultada na hora no provedor; o corpo não é tomado como verdade (maquininha.js)
    if (post && c === '/pdv/maquininha/aviso/stone') {
      let corpo = null;
      try { corpo = JSON.parse((await corpoCru(req)).toString('utf8')); } catch { corpo = null; }
      if (corpo) await avisoDoProvedor('stone', corpo).catch((e) => console.error('aviso da maquininha:', e.message));
      res.writeHead(200, { 'content-type': 'text/plain' }).end('ok');
      return true;
    }
    const dono = await donoOuEntrar(req, res);
    if (!dono) return true;
    let m;

    if (get && c === '/pdv') { await inicio(req, res, dono); return true; }
    if (post && c === '/pdv/abrir') {
      const f = await formulario(req, res);
      if (!f) return true;
      const fundo = f.get('fundo') ? num(f.get('fundo')) : 0;
      const r = await abreCaixa(dono.casaId, { pessoaId: dono.pessoaId ?? null, operador: (f.get('operador') || dono.nome || 'Caixa').trim(), fundo: Number.isNaN(fundo) ? -1 : fundo, depositoId: f.get('deposito') || null });
      if (r.erro && !r.id) { await inicio(req, res, dono, { erro: r.erro }); return true; }
      vai(res, '/pdv');
      return true;
    }
    if (post && c === '/pdv/venda') { await venda(req, res, dono); return true; }
    if (post && c === '/pdv/maquininha') { await maquininha(req, res, dono); return true; }
    if (get && (m = c.match(new RegExp(`^/pdv/maquininha/(${UUID})$`, 'i')))) {
      const r = await acompanha(dono.casaId, await configPdv(dono.casaId), m[1]);
      return r ? (json(res, 200, r), true) : (json(res, 404, { erro: 'Cobrança não encontrada.' }), true);
    }
    if (post && (m = c.match(new RegExp(`^/pdv/maquininha/(${UUID})/cancelar$`, 'i')))) {
      if (!jsonOk(req, res)) return true;
      req.resume();
      const r = await cancelaCobranca(dono.casaId, await configPdv(dono.casaId), m[1]);
      json(res, r.erro ? 422 : 200, r);
      return true;
    }
    if (post && c === '/pdv/produto') { await produtoRapido(req, res, dono); return true; }
    if (get && c === '/pdv/pix') { await pix(req, res, dono, url); return true; }
    if (get && c === '/pdv/vale') { json(res, 200, await valePorCodigo(dono.casaId, url.searchParams.get('codigo'), hojeISO())); return true; }
    if (get && c === '/pdv/orcamento') { json(res, 200, await orcamentoParaPdv(dono.casaId, url.searchParams.get('numero'))); return true; }
    if (post && (m = c.match(new RegExp(`^/pdv/nfce/(${UUID})$`, 'i')))) { await nfce(req, res, dono, m[1]); return true; }
    if (get && (m = c.match(new RegExp(`^/pdv/recibo/(${UUID})$`, 'i')))) { await recibo(req, res, dono, m[1], url); return true; }
    if (get && c === '/pdv/cupom/teste') {
      const cfg = await configPdv(dono.casaId);
      const n = nonce();
      html(res, htmlDoCupom(modeloTeste(dono.negocio), { nonce: n, auto: url.searchParams.get('auto') === '1', largura: cfg.impressao.largura }), cspCupom(n));
      return true;
    }
    if (get && c === '/pdv/cupom/teste/escpos') {
      const cfg = await configPdv(dono.casaId);
      json(res, 200, { tipo: 'teste', gaveta: false, dados: escpos(modeloTeste(dono.negocio), { colunas: cfg.impressao.largura === 58 ? 32 : 48, qrNativo: cfg.impressao.qrNativo }).toString('base64') });
      return true;
    }
    if (get && (m = c.match(new RegExp(`^/pdv/cupom/(${UUID})$`, 'i')))) { await cupom(req, res, dono, m[1], url); return true; }
    if (get && (m = c.match(new RegExp(`^/pdv/cupom/(${UUID})/escpos$`, 'i')))) { await cupomEscpos(req, res, dono, m[1], url); return true; }
    if (post && c === '/pdv/gaveta') { await gavetaSemVenda(req, res, dono); return true; }
    if (get && c === '/pdv/gaveta/folha') { const n = nonce(); html(res, htmlGaveta({ nonce: n }), cspCupom(n)); return true; }
    if (c === '/pdv/impressora') {
      // ver e testar: qualquer operador; mudar como imprime: só dono/gerente
      let aviso = null;
      if (post) {
        if (!ehSupervisor(dono.acesso)) { req.resume(); res.writeHead(403).end(); return true; }
        const f = await formulario(req, res);
        if (!f) return true;
        await salvaParteDoPdv(dono.casaId, 'impressao', Object.fromEntries(f));
        aviso = 'Impressão salva.';
      }
      const cfg = await configPdv(dono.casaId);
      const n = nonce();
      html(res, paginaImpressora({ dono, plano: dono.plano, nonce: n, cfg, form: tokenDoForm(req), aviso, podeConfigurar: ehSupervisor(dono.acesso), porta: PORTA_AGENTE, appUrl }), cspPdv(n));
      return true;
    }
    if (get && c === '/pdv/agente/zappy-agente.mjs') { arquivoDoAgente(res, 'zappy-agente.mjs', 'text/javascript; charset=utf-8'); return true; }
    if (get && c === '/pdv/agente/instalar.ps1') { arquivoDoAgente(res, 'instalar.ps1', 'text/plain; charset=utf-8'); return true; }
    if (get && (m = c.match(new RegExp(`^/pdv/devolucao/(${UUID})$`, 'i')))) {
      const dv = await devolucaoParaComprovante(dono.casaId, m[1]);
      if (!dv) { res.writeHead(404).end(); return true; }
      const n = nonce();
      html(res, paginaComprovanteDevolucao({ d: dv, empresa: await empresa(dono.casaId), nonce: n, feita: url.searchParams.get('feita') === '1' }), cabecalhosSeguros(n));
      return true;
    }

    // ---- telas do dono (não dependem de caixa aberto)
    if (get && (m = c.match(new RegExp(`^/pdv/caixa/(${UUID})$`, 'i')))) {
      if (!pode(dono, 'financeiro.ver')) { res.writeHead(403).end(); return true; }
      const r = await resumoDoCaixa(dono.casaId, m[1]);
      if (!r) { res.writeHead(404).end(); return true; }
      pagina(res, (n) => paginaRelatorioCaixa({ dono, plano: dono.plano, nonce: n, r }));
      return true;
    }
    if (get && c === '/pdv/relatorio') {
      if (!pode(dono, 'financeiro.ver')) { res.writeHead(403).end(); return true; }
      const hoje = hojeISO();
      const ok = (x) => /^\d{4}-\d{2}-\d{2}$/.test(x ?? '');
      const de = ok(url.searchParams.get('de')) ? url.searchParams.get('de') : somaDias(hoje, -29);
      const ate = ok(url.searchParams.get('ate')) ? url.searchParams.get('ate') : hoje;
      await liquidaRecebiveis(hoje, dono.casaId);
      const r = await relatorioPdv(dono.casaId, de <= ate ? de : ate, ate);
      pagina(res, (n) => paginaRelatorioPdv({ dono, plano: dono.plano, nonce: n, r }));
      return true;
    }
    if (c === '/pdv/config') {
      if (!ehSupervisor(dono.acesso)) { if (post) req.resume(); res.writeHead(403).end(); return true; }
      let aviso = null, erro = null;
      if (post) {
        const f = await formulario(req, res);
        if (!f) return true;
        if (f.get('acao') === 'pin') {
          if (f.get('pin') !== f.get('pin2')) erro = 'Os dois PINs não são iguais.';
          else { const r = await definePin(dono.casaId, f.get('pin')); if (r.erro) erro = r.erro; else aviso = 'PIN do gerente salvo.'; }
        } else if (f.get('acao') === 'maquininha') {
          const provedor = f.get('provedor');
          const r = await salvaMaquininha(dono.casaId, { provedor, deviceId: f.get(provedor === 'stone' ? 'stone_serial' : 'device'), token: f.get('token'), pixEmail: f.get('pix_email'), extra: Object.fromEntries(f) });
          if (r.erro) erro = r.erro;
          else {
            aviso = provedor === 'nenhum' ? 'Integração desligada: o operador digita a bandeira e a autorização.' : 'Maquininha salva.';
            // Mercado Pago: a maquininha escolhida vai para o modo PDV (sem isso ela não recebe cobrança)
            const cfg2 = await configPdv(dono.casaId);
            if (provedor === 'mercadopago' && cfg2.maquininha?.deviceId) {
              try { await modoPdvMp(cfg2, cfg2.maquininha.deviceId); aviso += ' A maquininha foi posta no modo PDV.'; } catch (e) { erro = `Salvo, mas não consegui pôr a maquininha no modo PDV: ${e.message}`; }
            }
          }
        } else {
          await salvaConfigPdv(dono.casaId, Object.fromEntries(f));
          aviso = 'Configuração salva.';
        }
      }
      const cfg = await configPdv(dono.casaId);
      // as maquininhas da conta (Mercado Pago), para escolher
      let dispositivos = null, erroDispositivos = null;
      if (cfg.maquininha?.provedor === 'mercadopago' && cfg.maquininha?.token) {
        try { dispositivos = await dispositivosMp(cfg); } catch (e) { erroDispositivos = e.message; }
      }
      pagina(res, (n) => paginaConfigPdv({ dono, plano: dono.plano, form: tokenDoForm(req), nonce: n, cfg, aviso, erro, maq: resumoMaquininha(cfg), dispositivos, erroDispositivos }));
      return true;
    }
    if (c === '/pdv/promocoes') {
      if (!ehSupervisor(dono.acesso)) { if (post) req.resume(); res.writeHead(403).end(); return true; }
      let aviso = null, erro = null;
      if (post) {
        const f = await formulario(req, res);
        if (!f) return true;
        const r = f.get('acao') === 'encerrar'
          ? await encerraPromocao(dono.casaId, f.get('id'))
          : await criaPromocao(dono.casaId, { ...Object.fromEntries(f), dias: f.getAll('dias') });
        if (r.erro) erro = r.erro; else aviso = f.get('acao') === 'encerrar' ? 'Promoção encerrada.' : 'Promoção criada: já vale no PDV.';
        if (r.ok) await audita(dono.casaId, { pessoaId: dono.pessoaId ?? null, entidade: 'promocao', entidadeId: r.id ?? f.get('id'), acao: f.get('acao') === 'encerrar' ? 'encerrou' : 'criou', depois: { nome: f.get('nome') ?? null } });
      }
      const [promocoes, produtos, categorias] = await Promise.all([promocoesDaCasa(dono.casaId), catalogoPdv(dono.casaId), categoriasDeProduto(dono.casaId)]);
      pagina(res, (n) => paginaPromocoes({ dono, plano: dono.plano, form: tokenDoForm(req), nonce: n, promocoes, produtos: produtos.filter((p) => p.tipo === 'produto' || p.tipo === 'servico'), categorias, tipos: TIPOS_PROMO, dias: DIAS_PROMO, aviso, erro }));
      return true;
    }
    if (c === '/pdv/etiquetas') {
      if (!pode(dono, 'produtos.ver')) { if (post) req.resume(); res.writeHead(403).end(); return true; }
      if (post) {
        const f = await formulario(req, res);
        if (!f) return true;
        const ids = f.getAll('p');
        if (f.get('acao') === 'gerar') {
          if (!pode(dono, 'produtos.editar')) { res.writeHead(403).end(); return true; }
          const r = await geraCodigosInternos(dono.casaId, ids);
          vai(res, `/pdv/etiquetas?gerados=${r.gerados}`);
          return true;
        }
        // imprimir: N etiquetas de cada produto escolhido
        const todos = await produtosParaEtiqueta(dono.casaId);
        const escolhidos = todos.filter((p) => ids.includes(p.id) && p.cb).map((p) => ({ ...p, copias: Math.max(1, Math.min(200, Math.trunc(num(f.get(`n_${p.id}`)) || 1))), svg: svgEan(p.cb) }));
        const n = nonce();
        html(res, paginaImprimeEtiquetas({ produtos: escolhidos, nonce: n, preco: f.get('preco') === '1', tamanho: f.get('tamanho') }), cabecalhosSeguros(n));
        return true;
      }
      const produtos = await produtosParaEtiqueta(dono.casaId);
      pagina(res, (n) => paginaEtiquetas({ dono, plano: dono.plano, form: tokenDoForm(req), nonce: n, produtos, podeGerar: pode(dono, 'produtos.editar'),
        gerados: url.searchParams.has('gerados') ? Number(url.searchParams.get('gerados')) : null }));
      return true;
    }

    // ---- daqui para baixo, só com o caixa aberto
    const sessao = await caixaAberto(dono.casaId, dono.pessoaId ?? null);
    if (!sessao) { if (post) req.resume(); vai(res, '/pdv'); return true; }

    if (get && c === '/pdv/vendas') {
      const vendas = await vendasDoCaixa(dono.casaId, sessao.id);
      const cfg = await configPdv(dono.casaId);
      const aviso = { cancelada: 'Venda cancelada: o estoque voltou e o valor saiu do caixa.', estornada: 'Venda cancelada e o valor estornado no cartão/Pix pela maquininha.' }[url.searchParams.get('feito')] ?? null;
      pagina(res, (n) => paginaVendasDoCaixa({ dono, plano: dono.plano, form: tokenDoForm(req), nonce: n, sessao, vendas, aviso, erro: url.searchParams.get('erro'),
        precisaPin: !ehSupervisor(dono.acesso) && cfg.exigeGerente.cancelar }));
      return true;
    }
    if (post && (m = c.match(new RegExp(`^/pdv/vendas/(${UUID})/cancelar$`, 'i')))) {
      const f = await formulario(req, res);
      if (!f) return true;
      const v = (await consulta('SELECT caixa_sessao_id, numero FROM venda WHERE id = $1 AND casa_id = $2', [m[1], dono.casaId])).rows[0];
      if (!v || v.caixa_sessao_id !== sessao.id) { vai(res, `/pdv/vendas?erro=${encodeURIComponent('Essa venda não é deste caixa.')}`); return true; }
      const a = await aprovacao(dono.casaId, dono.acesso, { acao: 'cancelar', pin: f.get('pin') || null, detalhe: `venda nº ${v.numero}` });
      if (a.erro || a.precisa) { vai(res, `/pdv/vendas?erro=${encodeURIComponent(a.erro ?? (a.errado ? 'PIN do gerente errado.' : `${a.motivo}: digite o PIN do gerente.`))}`); return true; }
      // as cobranças da maquininha ANTES de cancelar (o cancelamento desliga a venda delas)
      const cobs = await cobrancasDaVenda(dono.casaId, m[1]);
      const r = await cancelaVendaPdv(dono.casaId, m[1], { pessoaId: dono.pessoaId ?? null, motivo: f.get('motivo'), aprovadoPor: a.por });
      if (r.erro) { vai(res, `/pdv/vendas?erro=${encodeURIComponent(r.erro)}`); return true; }
      const est = await estornaCobrancas(dono.casaId, await configPdv(dono.casaId), cobs).catch(() => ({ estornadas: 0, falhas: ['Não consegui pedir o estorno: faça na maquininha.'] }));
      vai(res, est.falhas.length ? `/pdv/vendas?erro=${encodeURIComponent(`Venda cancelada. ${est.falhas.join(' ')}`)}` : `/pdv/vendas?feito=${est.estornadas ? 'estornada' : 'cancelada'}`);
      return true;
    }
    if (c === '/pdv/movimento') {
      let erro = null, aviso = null;
      if (post) {
        const f = await formulario(req, res);
        if (!f) return true;
        const r = await movimentaCaixa(dono.casaId, sessao.id, { tipo: f.get('tipo'), valor: num(f.get('valor')), motivo: f.get('motivo'), conta: f.get('conta'), pessoaId: dono.pessoaId ?? null, hoje: hojeISO() });
        if (r.erro) erro = r.erro; else aviso = f.get('tipo') === 'sangria' ? 'Sangria registrada.' : 'Suprimento registrado.';
      }
      const r = await resumoDoCaixa(dono.casaId, sessao.id);
      pagina(res, (n) => paginaMovimento({ dono, plano: dono.plano, form: tokenDoForm(req), nonce: n, sessao, r, erro, aviso }));
      return true;
    }
    if (c === '/pdv/receber') {
      let erro = null, feito = null;
      if (post) {
        const f = await formulario(req, res);
        if (!f) return true;
        const r = await recebeNoCaixa(dono.casaId, sessao.id, { clienteId: f.get('cliente'), valor: num(f.get('valor')), forma: f.get('forma'), parcelas: Number(f.get('parcelas')) || 1, pessoaId: dono.pessoaId ?? null, hoje: hojeISO() });
        if (r.erro) erro = r.erro; else feito = r;
      }
      const clientes = (await clientesPdv(dono.casaId)).filter((x) => x.deve > 0);
      pagina(res, (n) => paginaReceber({ dono, plano: dono.plano, form: tokenDoForm(req), nonce: n, sessao, clientes, erro, feito, escolhido: url.searchParams.get('cliente') }));
      return true;
    }
    if (c === '/pdv/devolucao') { await devolucao(req, res, dono, url, sessao); return true; }
    if (c === '/pdv/fechar') {
      if (get) { pagina(res, (n) => paginaFecharCaixa({ dono, plano: dono.plano, form: tokenDoForm(req), nonce: n, sessao })); return true; }
      if (post) {
        const f = await formulario(req, res);
        if (!f) return true;
        const valor = (k) => (f.get(k) ? num(f.get(k)) : null);
        const dinheiro = valor('dinheiro');
        if (dinheiro === null || Number.isNaN(dinheiro)) {
          pagina(res, (n) => paginaFecharCaixa({ dono, plano: dono.plano, form: tokenDoForm(req), nonce: n, sessao, erro: 'Digite quanto dinheiro há na gaveta (pode ser zero).' }));
          return true;
        }
        const r = await fechaCaixa(dono.casaId, sessao.id, { contado: { dinheiro, pix: valor('pix'), debito: valor('debito'), credito: valor('credito') }, observacao: f.get('observacao'), hoje: hojeISO() });
        if (r.erro) { pagina(res, (n) => paginaFecharCaixa({ dono, plano: dono.plano, form: tokenDoForm(req), nonce: n, sessao, erro: r.erro })); return true; }
        // o resumo vai para o WhatsApp do dono (dentro da janela de 24 h, como os outros avisos)
        if (avisaOTitular) avisaOTitular(dono.casaId, `${textoDoFechamento(r.resumo, r.diferenca)}\n\nRelatório: ${appUrl}/pdv/caixa/${sessao.id}`, { tipo: 'caixa_fechado', importante: Math.abs(r.diferenca ?? 0) >= 50, link: `/pdv/caixa/${sessao.id}` }).catch(() => {});
        const resumo = await resumoDoCaixa(dono.casaId, sessao.id);
        pagina(res, (n) => paginaRelatorioCaixa({ dono, plano: dono.plano, nonce: n, r: resumo, recemFechado: true }));
        return true;
      }
    }
    if (post) req.resume();
    res.writeHead(404).end();
    return true;
  };
}
