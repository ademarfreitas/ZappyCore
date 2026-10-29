/**
 * As rotas do CRM (plano +Empresa CRM, recurso "crm").
 *
 *   GET  /crm                                    Hoje: quem chamar, com a mensagem pronta
 *   GET  /crm/clientes · /crm/clientes.csv       clientes por segmento e filtros (e a planilha)
 *   POST /crm/clientes/<id>/relacionamento       aniversário, origem, aceite de ofertas
 *   POST /crm/clientes/<id>/proximo · /feito     marcar e tirar o próximo passo
 *   POST /crm/clientes/<id>/etiqueta             pôr / tirar etiqueta
 *   POST /crm/clientes/<id>/nota · /nota/<n>/apagar
 *   GET  /crm/funil                              o quadro e os números
 *   GET  /crm/oportunidades/nova · POST          criar
 *   GET  /crm/oportunidades/<id> · POST          ver e editar
 *   POST /crm/oportunidades/<id>/etapa           mover, ganhar, perder (com motivo), reabrir
 *   GET  /crm/campanhas · /crm/campanhas/nova · POST · /crm/campanhas/<id>
 *   GET  /crm/campanhas/<id>/enviar/<cliente>    marca o envio e abre o WhatsApp
 *   GET  /crm/cashback · POST                    cashback: a regra e os números (mudar a regra é do dono)
 *   POST /crm/clientes/<id>/bonus                bônus de volta: põe o crédito e abre o WhatsApp com o aviso
 *
 * Permissão (perfis.js): ver = "clientes.ver"; mudar = "clientes.editar".
 * O vendedor (soProprias) vê só as oportunidades dele.
 */
import { randomBytes } from 'node:crypto';
import { consulta } from '../banco.js';
import { clientesComMedidas, perfilDeCompra, SEGMENTOS, ORDEM_SEGMENTOS } from './metricas.js';
import { validaRelacionamento, salvaRelacionamento, marcaProximoPasso, adicionaEtiqueta, removeEtiqueta, etiquetasDaCasa, adicionaNota, apagaNota, linhaDoTempo } from './cliente.js';
import { validaOportunidade, criaOportunidade, atualizaOportunidade, moveEtapa, sincronizaOrcamentos, quadro, oportunidadeDaCasa, oportunidadesDoCliente, resumoDoFunil, linhasDoFunil } from './funil.js';
import { acoesDoDia, mensagemDeCashback, linkZap } from './acoes.js';
import { cashbackDaCasa, salvaCashback, validaCashback, saldosDeCashback, cashbackVencendo, resumoDoCashback, bonusDeVolta } from './cashback.js';
import { validaCampanha, criaCampanha, campanhaDaCasa, filaDaCampanha, registraEnvio, campanhasComRetorno, filtroLimpo, filtraClientes, compradoresDoProduto } from './campanhas.js';
import { pode as planoPode, planoQueTem } from '../planos.js';
import { saldoDeCreditos, alvosPeloZappy, enviaCampanhaPeloZappy, textoDoEnvio, resultadoNaUrl, resultadoDaUrl } from '../creditos.js';
import {
  paginaCrmHoje, paginaCashback, paginaCrmClientes, paginaFunil, paginaOportunidade, paginaCampanhas, paginaNovaCampanha, paginaCampanha,
} from '../html-crm.js';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const somaDias = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

async function nomeDaEmpresa(casaId) {
  return (await consulta('SELECT COALESCE(negocio_nome, nome) AS n FROM casa WHERE id = $1', [casaId])).rows[0]?.n ?? '';
}
async function produtosAtivos(casaId) {
  return (await consulta(`SELECT id, nome FROM produto WHERE casa_id = $1 AND ativo ORDER BY nome LIMIT 500`, [casaId])).rows;
}
const contaSegmentos = (clientes) => {
  const n = Object.fromEntries(ORDEM_SEGMENTOS.map((s) => [s, 0]));
  for (const c of clientes) n[c.segmento]++;
  return n;
};

/**
 * Os dados do CRM para a ficha do cliente (servidor.js chama). Sem o plano:
 * a vitrine. `null` quando o perfil não vê clientes.
 */
export async function crmDaFicha({ dono, plano, clienteId, hoje, form, aviso = null, erro = null }) {
  if (!planoPode(plano, 'crm')) return { trancado: true, nome: (await consulta('SELECT nome FROM cliente WHERE id = $1 AND casa_id = $2', [clienteId, dono.casaId])).rows[0]?.nome?.split(' ')[0] ?? 'o cliente', plano: planoQueTem('crm')?.nome ?? '+Empresa CRM' };
  const [medidas, perfil, notas, oportunidades, etiquetas] = await Promise.all([
    clientesComMedidas(dono.casaId, hoje), perfilDeCompra(dono.casaId, clienteId), linhaDoTempo(dono.casaId, clienteId),
    oportunidadesDoCliente(dono.casaId, clienteId), etiquetasDaCasa(dono.casaId),
  ]);
  const cliente = medidas.clientes.find((c) => c.id === clienteId);
  if (!cliente) return null;
  return { cliente, perfil, notas, oportunidades, etiquetasDaCasa: etiquetas, form, podeEditar: dono.acesso.pode('clientes.editar'), aviso, erro };
}

export function rotasDoCrm(d) {
  const { donoOuEntrar, html, tokenDoForm, corpoCru, corpoRecusado, cabecalhosSeguros, hojeISO } = d;
  const envia = d.envia ?? {};
  const nonce = () => randomBytes(16).toString('base64');
  const vai = (res, para) => res.writeHead(303, { location: para, 'cache-control': 'no-store' }).end();
  const pagina = (res, fn) => { const n = nonce(); html(res, fn(n), cabecalhosSeguros(n)); };
  const pode = (dono, p) => dono.acesso.pode(p);
  // o vendedor vê só o que é dele no funil
  const soDele = (dono) => (dono.acesso.soProprias ? dono.pessoaId ?? '00000000-0000-0000-0000-000000000000' : null);

  async function formulario(req, res) {
    let campos;
    try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return null; }
    if (campos.get('form') !== tokenDoForm(req)) { res.writeHead(403).end(); return null; }
    return campos;
  }
  const filtroDa = (url) => filtroLimpo(Object.fromEntries(url.searchParams));

  // ------------------------------------------------------------ hoje
  async function hoje(req, res, dono) {
    const h = hojeISO();
    await sincronizaOrcamentos(dono.casaId).catch((e) => console.error('crm: orçamentos no funil:', e.message));
    const [medidas, cfgCb] = await Promise.all([clientesComMedidas(dono.casaId, h), cashbackDaCasa(dono.casaId)]);
    const cashback = cfgCb.ligado ? { cfg: cfgCb, saldos: await saldosDeCashback(dono.casaId, h), vencendo: await cashbackVencendo(dono.casaId, h) } : null;
    const [acoes, linhas] = await Promise.all([
      nomeDaEmpresa(dono.casaId).then((empresa) => acoesDoDia(dono.casaId, h, medidas, { empresa, responsavelId: soDele(dono), cashback })),
      linhasDoFunil(dono.casaId, somaDias(h, -90), { responsavelId: soDele(dono) }),
    ]);
    const funil = resumoDoFunil(linhas, { de: somaDias(h, -90), ate: h, hoje: h });
    const url = new URL(req.url, 'http://x');
    pagina(res, (n) => paginaCrmHoje({ dono, plano: dono.plano, nonce: n, medidas, acoes, funil, contagem: contaSegmentos(medidas.clientes), form: tokenDoForm(req), podeEditar: pode(dono, 'clientes.editar'),
      bonus: cfgCb.ligado && cfgCb.bonus > 0 ? cfgCb.bonus : null, aviso: url.searchParams.get('ok'), erro: url.searchParams.get('erro') }));
  }

  // ------------------------------------------------------------ cashback
  async function cashback(req, res, dono, url) {
    if (req.method === 'POST') {
      const f = await formulario(req, res);
      if (!f) return;
      // a regra do cashback é dinheiro da empresa: só quem cuida da empresa muda
      if (!pode(dono, 'empresa')) { res.writeHead(403).end(); return; }
      const v = validaCashback(Object.fromEntries(f));
      if (v.erro) return vai(res, `/crm/cashback?erro=${encodeURIComponent(v.erro)}`);
      await salvaCashback(dono.casaId, v.dados);
      return vai(res, `/crm/cashback?ok=${encodeURIComponent(v.dados.ligado ? 'Cashback ligado: as próximas vendas com cliente já ganham.' : 'Cashback desligado. O saldo de quem já tem continua valendo até vencer.')}`);
    }
    const h = hojeISO();
    const [cfg, resumo] = await Promise.all([cashbackDaCasa(dono.casaId), resumoDoCashback(dono.casaId, h)]);
    pagina(res, (n) => paginaCashback({ dono, plano: dono.plano, nonce: n, cfg, resumo, form: tokenDoForm(req), podeMudar: pode(dono, 'empresa'),
      aviso: url.searchParams.get('ok'), erro: url.searchParams.get('erro') }));
  }

  /** Bônus de volta: põe o crédito, anota na ficha e abre o WhatsApp do dono com o aviso pronto. */
  async function bonus(req, res, dono, clienteId) {
    const f = await formulario(req, res);
    if (!f) return;
    const volta = f.get('volta') === '/crm' ? '/crm' : `/clientes/${clienteId}`;
    const cli = (await consulta('SELECT id, nome, telefone FROM cliente WHERE id = $1 AND casa_id = $2', [clienteId, dono.casaId])).rows[0];
    if (!cli) { res.writeHead(404).end(); return; }
    const sai = (chave, texto) => vai(res, volta === '/crm' ? `/crm?${chave}=${encodeURIComponent(texto)}` : `${volta}?${chave === 'ok' ? 'crm' : 'crm_erro'}=${encodeURIComponent(texto)}#crm`);
    if (!cli.telefone) return sai('erro', `${cli.nome} não tem WhatsApp na ficha: cadastre o telefone antes de dar o bônus.`);
    const r = await bonusDeVolta(dono.casaId, clienteId, hojeISO(), { pessoaId: dono.pessoaId ?? null });
    if (r.erro) return sai('erro', r.erro);
    await adicionaNota(dono.casaId, clienteId, `🎁 Bônus de volta: ${r.ganhou.toFixed(2).replace('.', ',')} de crédito (saldo ${r.saldo.toFixed(2).replace('.', ',')}, até ${r.validade.split('-').reverse().join('/')}).`, dono.pessoaId ?? null);
    const msg = mensagemDeCashback('volta', { nome: cli.nome, empresa: await nomeDaEmpresa(dono.casaId), saldo: r.saldo, validade: r.validade });
    const zap = linkZap(cli.telefone, msg);
    if (!zap) return sai('ok', 'Bônus dado. O telefone não parece um WhatsApp: avise o cliente por outro meio.');
    res.writeHead(303, { location: zap, 'cache-control': 'no-store, private', 'referrer-policy': 'no-referrer' }).end();
  }

  // ------------------------------------------------------------ clientes
  async function clientes(req, res, dono, url, csv = false) {
    const h = hojeISO();
    const filtro = filtroDa(url);
    const medidas = await clientesComMedidas(dono.casaId, h);
    const compradores = await compradoresDoProduto(dono.casaId, filtro.produto);
    const linhas = filtraClientes(medidas.clientes, filtro, { compradores }).sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome));
    if (csv) {
      if (!pode(dono, 'exportar')) { res.writeHead(403).end(); return; }
      const cel = (v) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
      const num = (v) => String(v ?? '').replace('.', ',');
      const cab = ['Cliente', 'Telefone', 'Cidade', 'Segmento', 'Compras', 'Total comprado', 'Ticket médio', 'Primeira compra', 'Última compra', 'Volta a cada (dias)', 'Próxima compra esperada', 'Em aberto', 'Aniversário', 'Origem', 'Aceita ofertas', 'Etiquetas'];
      const corpo = linhas.map((c) => [c.nome, c.telefone, c.cidade, SEGMENTOS[c.segmento].um, c.compras, num(c.total), num(c.ticket), c.primeira, c.ultima, c.ritmo, c.proxima, num(c.deve), c.aniversario, c.origem, c.ofertas ? 'sim' : 'não', (c.etiquetas ?? []).join(', ')].map(cel).join(';'));
      res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="clientes-crm-${h}.csv"`, 'cache-control': 'no-store' });
      res.end(`﻿${[cab.join(';'), ...corpo].join('\r\n')}`);
      return;
    }
    const [etiquetas, produtos] = await Promise.all([etiquetasDaCasa(dono.casaId), produtosAtivos(dono.casaId)]);
    pagina(res, (n) => paginaCrmClientes({ dono, plano: dono.plano, nonce: n, linhas, filtro, contagem: contaSegmentos(medidas.clientes), etiquetas, produtos,
      total: medidas.clientes.length, podeEditar: pode(dono, 'clientes.editar'), podePlanilha: pode(dono, 'exportar') }));
  }

  /** Os POST da ficha: volta para a ficha (ou para o CRM, quando veio de lá). */
  async function acaoNoCliente(req, res, dono, clienteId, acao, extra) {
    const f = await formulario(req, res);
    if (!f) return;
    const existe = (await consulta('SELECT 1 FROM cliente WHERE id = $1 AND casa_id = $2', [clienteId, dono.casaId])).rowCount;
    if (!existe) { res.writeHead(404).end(); return; }
    const volta = f.get('volta') === '/crm' ? '/crm' : `/clientes/${clienteId}`;
    const fim = (r) => vai(res, volta === '/crm' ? '/crm' : `${volta}?${r.erro ? `crm_erro=${encodeURIComponent(r.erro)}` : `crm=${encodeURIComponent(r.aviso ?? 'Salvo.')}`}#crm`);
    if (acao === 'relacionamento') {
      const v = validaRelacionamento(Object.fromEntries(f), hojeISO());
      if (!v.ok) return fim({ erro: Object.values(v.erros).join(' ') });
      await salvaRelacionamento(dono.casaId, clienteId, v.dados);
      return fim({ aviso: 'Dados de relacionamento salvos.' });
    }
    if (acao === 'proximo') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f.get('data') ?? '')) return fim({ erro: 'Escolha a data do próximo contato.' });
      await marcaProximoPasso(dono.casaId, clienteId, { data: f.get('data'), passo: f.get('passo') });
      return fim({ aviso: 'Próximo passo marcado: ele aparece em CRM → Hoje no dia.' });
    }
    if (acao === 'feito') {
      const atual = (await consulta('SELECT proximo_passo FROM cliente WHERE id = $1 AND casa_id = $2', [clienteId, dono.casaId])).rows[0];
      await marcaProximoPasso(dono.casaId, clienteId, { data: null, passo: null });
      // o que foi feito vira anotação na linha do tempo
      await adicionaNota(dono.casaId, clienteId, `✓ Feito: ${atual?.proximo_passo ?? 'contato'}`, dono.pessoaId ?? null);
      return fim({ aviso: 'Feito. Ficou anotado na linha do tempo.' });
    }
    if (acao === 'etiqueta') {
      const r = f.get('acao') === 'tirar' ? (await removeEtiqueta(dono.casaId, clienteId, f.get('etiqueta')), { ok: true }) : await adicionaEtiqueta(dono.casaId, clienteId, f.get('etiqueta'));
      return fim(r.erro ? r : { aviso: f.get('acao') === 'tirar' ? 'Etiqueta tirada.' : `Etiqueta "${r.etiqueta}" posta.` });
    }
    if (acao === 'nota') {
      const r = await adicionaNota(dono.casaId, clienteId, f.get('texto'), dono.pessoaId ?? null);
      return fim(r.erro ? r : { aviso: 'Anotado.' });
    }
    if (acao === 'apagar') {
      await apagaNota(dono.casaId, extra);
      return fim({ aviso: 'Anotação apagada.' });
    }
    res.writeHead(404).end();
  }

  // ------------------------------------------------------------ funil
  async function funil(req, res, dono, url, erro = null) {
    await sincronizaOrcamentos(dono.casaId).catch((e) => console.error('crm: orçamentos no funil:', e.message));
    const h = hojeISO();
    const forcado = soDele(dono);
    const minhas = forcado ?? (url.searchParams.get('minhas') === '1' ? dono.pessoaId ?? null : null);
    const [ops, linhas] = await Promise.all([quadro(dono.casaId, { responsavelId: minhas }), linhasDoFunil(dono.casaId, somaDias(h, -90), { responsavelId: minhas })]);
    const resumo = resumoDoFunil(linhas, { de: somaDias(h, -90), ate: h, hoje: h });
    pagina(res, (n) => paginaFunil({ dono, plano: dono.plano, nonce: n, ops, resumo, form: tokenDoForm(req), podeEditar: pode(dono, 'clientes.editar'),
      soMinhas: !!minhas, podeVerTodas: !forcado && !!dono.pessoaId, erro: erro ?? url.searchParams.get('erro') }));
  }

  async function listasDoFormulario(casaId) {
    const [clientes, pessoas] = await Promise.all([
      consulta('SELECT id, nome FROM cliente WHERE casa_id = $1 ORDER BY nome LIMIT 3000', [casaId]).then((r) => r.rows),
      consulta(`SELECT id, nome FROM pessoa WHERE casa_id = $1 ORDER BY (papel = 'titular') DESC, nome`, [casaId]).then((r) => r.rows),
    ]);
    return { clientes, pessoas };
  }

  async function oportunidadeNova(req, res, dono, url) {
    if (req.method === 'GET') {
      const listas = await listasDoFormulario(dono.casaId);
      const cid = url.searchParams.get('cliente');
      return pagina(res, (n) => paginaOportunidade({ dono, plano: dono.plano, nonce: n, form: tokenDoForm(req), podeEditar: true, ...listas,
        valores: { cliente_id: new RegExp(`^${UUID}$`, 'i').test(cid ?? '') ? cid : '', responsavel_id: dono.pessoaId ?? '', proxima_data: somaDias(hojeISO(), 1) } }));
    }
    const f = await formulario(req, res);
    if (!f) return;
    const valores = Object.fromEntries(f);
    const v = validaOportunidade(valores);
    if (!v.ok) {
      const listas = await listasDoFormulario(dono.casaId);
      return pagina(res, (n) => paginaOportunidade({ dono, plano: dono.plano, nonce: n, form: tokenDoForm(req), podeEditar: true, ...listas, valores, erros: v.erros }));
    }
    if (dono.acesso.soProprias) v.dados.responsavelId = dono.pessoaId ?? null;
    const r = await criaOportunidade(dono.casaId, v.dados, { pessoaId: dono.pessoaId ?? null });
    if (r.erro) {
      const listas = await listasDoFormulario(dono.casaId);
      return pagina(res, (n) => paginaOportunidade({ dono, plano: dono.plano, nonce: n, form: tokenDoForm(req), podeEditar: true, ...listas, valores, erro: r.erro }));
    }
    vai(res, `/crm/oportunidades/${r.id}?feito=criada`);
  }

  async function daCasaEVisivel(dono, id) {
    const o = await oportunidadeDaCasa(dono.casaId, id);
    if (!o) return null;
    const so = soDele(dono);
    return so && o.responsavel_id !== so ? null : o;
  }

  async function oportunidade(req, res, dono, url, id) {
    const o = await daCasaEVisivel(dono, id);
    if (!o) { if (req.method === 'POST') req.resume(); res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Oportunidade não encontrada.'); return; }
    const listas = await listasDoFormulario(dono.casaId);
    const avisos = { criada: 'Oportunidade criada.', salva: 'Salvo.', ganho: 'Ganhamos! 🏆', perdido: 'Registrada como perdida — o motivo entra no relatório do funil.', reaberta: 'Reaberta.', cliente: 'Ganhamos! O contato virou cliente. 🏆' };
    if (req.method === 'GET') {
      return pagina(res, (n) => paginaOportunidade({ dono, plano: dono.plano, nonce: n, form: tokenDoForm(req), o, podeEditar: pode(dono, 'clientes.editar'), ...listas,
        aviso: avisos[url.searchParams.get('feito')] ?? null, erro: url.searchParams.get('erro'), pedeMotivo: url.searchParams.get('motivo') === '1' }));
    }
    const f = await formulario(req, res);
    if (!f) return;
    const valores = Object.fromEntries(f);
    const v = validaOportunidade({ ...valores, cliente_id: o.lead ? valores.cliente_id : o.cliente_id });
    if (!v.ok) return pagina(res, (n) => paginaOportunidade({ dono, plano: dono.plano, nonce: n, form: tokenDoForm(req), o, podeEditar: true, ...listas, valores, erros: v.erros }));
    if (dono.acesso.soProprias) v.dados.responsavelId = null;
    // lead escolhido da lista de clientes: passa a ser do cliente
    if (o.lead && v.dados.clienteId) await consulta('UPDATE oportunidade SET cliente_id = $3 WHERE id = $1 AND casa_id = $2', [id, dono.casaId, v.dados.clienteId]);
    const r = await atualizaOportunidade(dono.casaId, id, v.dados, { pessoaId: dono.pessoaId ?? null });
    vai(res, r.erro ? `/crm/oportunidades/${id}?erro=${encodeURIComponent(r.erro)}` : `/crm/oportunidades/${id}?feito=salva`);
  }

  async function etapa(req, res, dono, id) {
    const f = await formulario(req, res);
    if (!f) return;
    const o = await daCasaEVisivel(dono, id);
    if (!o) { res.writeHead(404).end(); return; }
    const para = f.get('para');
    const volta = f.get('volta') === '/crm/funil' ? '/crm/funil' : `/crm/oportunidades/${id}`;
    // perder pelo quadro (sem o motivo): vai para a oportunidade, que pede o motivo
    if (para === 'perdido' && !f.get('motivo')) return vai(res, `/crm/oportunidades/${id}?motivo=1&erro=${encodeURIComponent('Por que não fechou? Escolha o motivo abaixo.')}`);
    const r = await moveEtapa(dono.casaId, id, para, { motivo: f.get('motivo'), motivoTexto: f.get('motivo_texto'), pessoaId: dono.pessoaId ?? null });
    if (r.erro) return vai(res, `/crm/oportunidades/${id}?erro=${encodeURIComponent(r.erro)}${r.precisaMotivo ? '&motivo=1' : ''}`);
    if (volta === '/crm/funil') return vai(res, '/crm/funil');
    const feito = para === 'ganho' ? (r.virouCliente ? 'cliente' : 'ganho') : para === 'perdido' ? 'perdido' : ['ganho', 'perdido'].includes(o.etapa) ? 'reaberta' : 'salva';
    vai(res, `/crm/oportunidades/${id}?feito=${feito}`);
  }

  // ------------------------------------------------------------ campanhas
  async function novaCampanha(req, res, dono, url) {
    const h = hojeISO();
    const tela = async (filtro, valores = {}, erros = {}) => {
      const [medidas, etiquetas, produtos] = await Promise.all([clientesComMedidas(dono.casaId, h), etiquetasDaCasa(dono.casaId), produtosAtivos(dono.casaId)]);
      const compradores = await compradoresDoProduto(dono.casaId, filtro.produto);
      const grupo = filtraClientes(medidas.clientes, filtro, { compradores }).filter((c) => c.telefone && !c.descadastrado);
      const previa = { relacionamento: grupo.length, oferta: grupo.filter((c) => c.ofertas).length, semAceite: grupo.filter((c) => !c.ofertas).length, exemplos: grupo.sort((a, b) => b.total - a.total).slice(0, 8) };
      pagina(res, (n) => paginaNovaCampanha({ dono, plano: dono.plano, nonce: n, form: tokenDoForm(req), valores, erros, filtro, previa, etiquetas, produtos }));
    };
    if (req.method === 'GET') return tela(filtroDa(url), { nome: url.searchParams.get('nome') ?? '', mensagem: url.searchParams.get('mensagem') ?? undefined, tipo: url.searchParams.get('tipo') ?? undefined });
    const f = await formulario(req, res);
    if (!f) return;
    const v = validaCampanha(Object.fromEntries(f));
    if (!v.ok) return tela(filtroLimpo(Object.fromEntries(f)), Object.fromEntries(f), v.erros);
    const r = await criaCampanha(dono.casaId, v.dados, { pessoaId: dono.pessoaId ?? null });
    vai(res, `/crm/campanhas/${r.id}`);
  }

  async function campanha(req, res, dono, id, url = null) {
    const c = await campanhaDaCasa(dono.casaId, id);
    if (!c) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Campanha não encontrada.'); return; }
    const [medidas, empresa, ret, saldo] = await Promise.all([clientesComMedidas(dono.casaId, hojeISO()), nomeDaEmpresa(dono.casaId), campanhasComRetorno(dono.casaId, id), saldoDeCreditos(dono.casaId)]);
    const fila = await filaDaCampanha(dono.casaId, c, medidas, { empresa });
    const alvos = (await alvosPeloZappy(dono.casaId, c, { hoje: hojeISO(), empresa })).length;
    const volta = url ? resultadoDaUrl(url.searchParams) : null;
    const zappy = { alvos, saldo, ligado: !!process.env.WHATSAPP_MODELO_CAMPANHA, form: tokenDoForm(req), aviso: volta ? textoDoEnvio(volta) : null };
    pagina(res, (n) => paginaCampanha({ dono, plano: dono.plano, nonce: n, campanha: c, fila, retorno: ret[0] ?? { enviados: 0, compraram: 0, vendido: 0 }, podeEditar: pode(dono, 'clientes.editar'), zappy }));
  }

  /** "Mandar pelo Zappy": gasta créditos de campanha (creditos.js). */
  async function campanhaPeloZappy(req, res, dono, id) {
    const f = await formulario(req, res);
    if (!f) return;
    const r = await enviaCampanhaPeloZappy(dono.casaId, id, { modelo: envia.modelo }, { hoje: hojeISO() });
    vai(res, `/crm/campanhas/${id}?${resultadoNaUrl(r)}`);
  }

  async function enviar(req, res, dono, id, clienteId) {
    const c = await campanhaDaCasa(dono.casaId, id);
    if (!c) { res.writeHead(404).end(); return; }
    const [medidas, empresa] = await Promise.all([clientesComMedidas(dono.casaId, hojeISO()), nomeDaEmpresa(dono.casaId)]);
    const fila = await filaDaCampanha(dono.casaId, c, medidas, { empresa });
    const x = fila.fila.find((y) => y.id === clienteId);
    // só quem está na fila (oferta: com aceite) — o link não serve para mandar a qualquer um
    if (!x) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Esse cliente não está nesta campanha.'); return; }
    await registraEnvio(dono.casaId, id, clienteId);
    res.writeHead(302, { location: x.zap, 'cache-control': 'no-store, private', 'referrer-policy': 'no-referrer' }).end();
  }

  return async function trata(req, res, url) {
    const c = url.pathname.replace(/\/+$/, '') || '/';
    if (c !== '/crm' && !c.startsWith('/crm/')) return false;
    const get = req.method === 'GET', post = req.method === 'POST';
    const dono = await donoOuEntrar(req, res);
    if (!dono) return true;
    let m;
    if (get && c === '/crm') { await hoje(req, res, dono); return true; }
    if (get && c === '/crm/clientes') { await clientes(req, res, dono, url); return true; }
    if (get && c === '/crm/clientes.csv') { await clientes(req, res, dono, url, true); return true; }
    if (post && (m = c.match(new RegExp(`^/crm/clientes/(${UUID})/(relacionamento|proximo|feito|etiqueta|nota)$`, 'i')))) { await acaoNoCliente(req, res, dono, m[1], m[2]); return true; }
    if (post && (m = c.match(new RegExp(`^/crm/clientes/(${UUID})/bonus$`, 'i')))) { await bonus(req, res, dono, m[1]); return true; }
    if ((get || post) && c === '/crm/cashback') { await cashback(req, res, dono, url); return true; }
    if (post && (m = c.match(new RegExp(`^/crm/clientes/(${UUID})/nota/(${UUID})/apagar$`, 'i')))) { await acaoNoCliente(req, res, dono, m[1], 'apagar', m[2]); return true; }
    if (get && c === '/crm/funil') { await funil(req, res, dono, url); return true; }
    if ((get || post) && c === '/crm/oportunidades/nova') { await oportunidadeNova(req, res, dono, url); return true; }
    if ((get || post) && (m = c.match(new RegExp(`^/crm/oportunidades/(${UUID})$`, 'i')))) { await oportunidade(req, res, dono, url, m[1]); return true; }
    if (post && (m = c.match(new RegExp(`^/crm/oportunidades/(${UUID})/etapa$`, 'i')))) { await etapa(req, res, dono, m[1]); return true; }
    if (get && c === '/crm/campanhas') {
      const lista = await campanhasComRetorno(dono.casaId);
      pagina(res, (n) => paginaCampanhas({ dono, plano: dono.plano, nonce: n, campanhas: lista, podeEditar: pode(dono, 'clientes.editar') }));
      return true;
    }
    if ((get || post) && c === '/crm/campanhas/nova') { await novaCampanha(req, res, dono, url); return true; }
    if (get && (m = c.match(new RegExp(`^/crm/campanhas/(${UUID})$`, 'i')))) { await campanha(req, res, dono, m[1], url); return true; }
    if (post && (m = c.match(new RegExp(`^/crm/campanhas/(${UUID})/zappy$`, 'i')))) { await campanhaPeloZappy(req, res, dono, m[1]); return true; }
    if (get && (m = c.match(new RegExp(`^/crm/campanhas/(${UUID})/enviar/(${UUID})$`, 'i')))) { await enviar(req, res, dono, m[1], m[2]); return true; }
    if (post) req.resume();
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Página não encontrada.');
    return true;
  };
}
