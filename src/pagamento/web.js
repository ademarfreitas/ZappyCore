/**
 * As rotas da assinatura paga. O servidor entrega as peças que só ele tem
 * (sessão, formulário, cabeçalhos) e este arquivo cuida do resto.
 *
 * Rotas (sem entrada em perfis.js = só o Proprietário, como deve ser):
 *   GET  /assinatura[?plano=&ciclo=]   a página
 *   POST /assinatura                   contratar ou trocar
 *   POST /assinatura/atualizar         "já paguei": lê o provedor
 *   POST /assinatura/cancelar          cancelar
 *   POST /api/assinatura/aviso         aviso do Asaas (token no cabeçalho asaas-access-token)
 *
 * Depois de contratar, volta para /assinatura com o botão "Pagar agora": o
 * CSP da página (form-action 'self') barra o redirecionamento de um
 * formulário para outro site — e um link comum não é barrado.
 */
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { contrata, cancela, sincroniza, processaAviso, assinaturaDaCasa, pagamentosDaCasa, dadosParaCobrar, pixEmAberto } from './assinaturas.js';
import { cobrancaLigada } from './asaas.js';
import { resumoDaIndicacao } from '../indicacao.js';
import { paginaAssinatura } from '../html-assinatura.js';

export function rotasDaAssinatura(d) {
  const { donoOuEntrar, html, tokenDoForm, corpoCru, corpoRecusado, cabecalhosSeguros, hojeISO, appUrl } = d;
  const redireciona = (res, para) => res.writeHead(303, { location: para, 'cache-control': 'no-store' }).end();
  const contato = () => {
    const n = String(process.env.WHATSAPP_NUMERO_PUBLICO ?? '').replace(/\D/g, '');
    return n ? `https://wa.me/${n}?text=${encodeURIComponent('Oi! Quero assinar o Zappy Core.')}` : null;
  };

  async function formulario(req, res) {
    let campos;
    try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return null; }
    if (campos.get('form') !== tokenDoForm(req)) { res.writeHead(403).end(); return null; }
    return campos;
  }

  async function pagina(req, res, url, dono, extra = {}) {
    const [assinatura, pagamentos, dados, indica] = await Promise.all([
      assinaturaDaCasa(dono.casaId), pagamentosDaCasa(dono.casaId), dadosParaCobrar(dono.casaId),
      resumoDaIndicacao(dono.casaId, appUrl).catch(() => null),
    ]);
    // atrasou: o Pix da cobrança vencida na própria tela (provedor fora do ar não derruba a página)
    const pix = dono.plano?.emAtraso || assinatura?.status === 'atrasada' ? await pixEmAberto(dono.casaId).catch(() => null) : null;
    const n = randomBytes(16).toString('base64');
    html(res, paginaAssinatura({
      dono, plano: dono.plano, assinatura, pagamentos, indica, form: tokenDoForm(req), nonce: n,
      pedido: extra.pedido ?? url.searchParams.get('plano'), cicloPedido: extra.ciclo ?? url.searchParams.get('ciclo'),
      aviso: url.searchParams.get('feito'), erro: extra.erro ?? null,
      precisaDocumento: !dados?.documento, ligada: cobrancaLigada(), contato: contato(), pix,
    }), cabecalhosSeguros(n));
  }

  async function ver(req, res, url) {
    const dono = await donoOuEntrar(req, res);
    if (!dono) return;
    await pagina(req, res, url, dono);
  }

  async function contratar(req, res, url) {
    const dono = await donoOuEntrar(req, res);
    if (!dono) return;
    const f = await formulario(req, res);
    if (!f) return;
    const plano = f.get('plano'), ciclo = f.get('ciclo');
    const r = await contrata(dono.casaId, { plano, ciclo, hoje: hojeISO(), documento: f.get('documento') || null });
    if (r.erro || r.falta) {
      return pagina(req, res, new URL('/assinatura', 'http://x'), dono, { pedido: plano, ciclo, erro: r.erro ?? 'Informe o CPF ou CNPJ de quem paga.' });
    }
    if (r.diferenca) return redireciona(res, '/assinatura?feito=diferenca#pagar');
    if (r.link) return redireciona(res, '/assinatura?feito=abrir#pagar');
    return redireciona(res, `/assinatura?feito=${r.igual ? 'igual' : 'trocado'}`);
  }

  async function atualizar(req, res) {
    const dono = await donoOuEntrar(req, res);
    if (!dono) return;
    if (!await formulario(req, res)) return;
    const r = await sincroniza(dono.casaId, { hoje: hojeISO() }).catch((e) => ({ erro: e }));
    if (r.erro) console.error('assinatura: atualizar falhou:', r.erro.message);
    return redireciona(res, `/assinatura?feito=${r.mudou ? 'pago' : 'aguardando'}`);
  }

  async function cancelar(req, res, url) {
    const dono = await donoOuEntrar(req, res);
    if (!dono) return;
    if (!await formulario(req, res)) return;
    const r = await cancela(dono.casaId);
    if (r.erro) return pagina(req, res, url, dono, { erro: r.erro });
    return redireciona(res, '/assinatura?feito=cancelada');
  }

  // ---------------------------------------------------------- aviso do provedor

  const tokenConfere = (recebido) => {
    const s = process.env.ASAAS_WEBHOOK_TOKEN;
    if (!s || !recebido) return false;
    const a = createHash('sha256').update(String(recebido)).digest();
    const b = createHash('sha256').update(s).digest();
    return timingSafeEqual(a, b);
  };

  async function aviso(req, res) {
    if (!tokenConfere(req.headers['asaas-access-token'])) { req.resume(); res.writeHead(401).end(); return; }
    let corpo;
    try { corpo = JSON.parse((await corpoCru(req)).toString('utf8') || '{}'); } catch { res.writeHead(400).end(); return; }
    try {
      const r = await processaAviso(corpo, { hoje: hojeISO() });
      if (r.mudou) console.log(`assinatura: pagamento aplicado (${r.plano}, ${r.ciclo}, até ${r.ate})`);
      res.writeHead(200, { 'content-type': 'application/json' }).end('{"received":true}');
    } catch (e) {
      // 500: o provedor reenvia (o id do evento foi liberado em processaAviso)
      console.error('assinatura: aviso falhou:', e.message);
      res.writeHead(500).end();
    }
  }

  /** true quando a rota é daqui. */
  return async function trata(req, res, url) {
    const c = url.pathname;
    if (req.method === 'POST' && c === '/api/assinatura/aviso') { await aviso(req, res); return true; }
    if (req.method === 'GET' && c === '/assinatura') { await ver(req, res, url); return true; }
    if (req.method === 'POST' && c === '/assinatura') { await contratar(req, res, url); return true; }
    if (req.method === 'POST' && c === '/assinatura/atualizar') { await atualizar(req, res); return true; }
    if (req.method === 'POST' && c === '/assinatura/cancelar') { await cancelar(req, res, url); return true; }
    return false;
  };
}
