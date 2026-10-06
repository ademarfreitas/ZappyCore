/**
 * As rotas do módulo fiscal. O servidor entrega as peças que só ele tem
 * (sessão, formulário, cabeçalhos, WhatsApp) e este arquivo cuida do resto —
 * o servidor.js não cresce mais trezentas linhas.
 *
 * Rotas (permissão em perfis.js):
 *   GET  /fiscal                         lista do mês
 *   GET  /fiscal/configurar  POST        configuração
 *   POST /fiscal/conectar                certificado (revenda) ou tokens
 *   GET  /fiscal/naturezas   POST (/id)  naturezas de operação
 *   GET  /fiscal/inutilizar  POST        inutilização
 *   GET  /fiscal/contador?mes=           ZIP dos XMLs do mês
 *   POST /fiscal/venda/<id>              cria (ou abre) a nota da venda
 *   GET  /fiscal/notas/<id>  POST        a nota; salvar/emitir/CNPJ/CEP
 *   POST /fiscal/notas/<id>/(emitir|atualizar|cancelar|cce|email|descartar|devolucao|link)
 *   GET  /fiscal/notas/<id>/(pdf|xml)
 *   POST /api/fiscal/gatilho             aviso do provedor (segredo no cabeçalho)
 *   GET  /n/<token>[/pdf|/xml]           a nota para o cliente, sem login
 */
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import {
  configDaCasa, validaConfig, salvaConfig, guardaTokens, conecta, guardaCertificadoDireto, desligaDireto, diretoLigado, naturezasDaCasa, salvaNatureza, rascunhoDaVenda, notaDaCasa,
  atualizaRascunho, dadosDoFormulario, pendenciasDa, emite, sincroniza, cancela, cartaDeCorrecao, enviaPorEmail, inutiliza,
  inutilizacoesDaCasa, descarta, devolucao, listaNotas, usoDoMes, arquivoDaNota, linkDaNota, abreLinkDaNota, pacoteDoContador,
  notaPorRef, marcaAvisado, provedorDa, criaGatilhos, paradasEmProcessamento, guardaCsc, defineEmissorNfce,
} from './notas.js';
import { confereCidade } from '../municipios.js';
import { temToken } from './focus.js';
import { MODELOS, digitos, STATUS, validaJustificativa } from './regras.js';
import { paginaFiscal, paginaConfigFiscal, paginaNaturezas, paginaNota, paginaInutilizar, paginaNotaPublica } from '../html-fiscal.js';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const dinheiro = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function rotasFiscais(d) {
  const { donoOuEntrar, html, tokenDoForm, corpoCru, corpoRecusado, cabecalhosSeguros, hojeISO, appUrl, avisaOTitular, linkDeCobranca, dadosDaEmpresa, pedeSeAcimaDaAlcada = null } = d;
  const nonce = () => randomBytes(16).toString('base64');
  const pagina = (res, corpoFn) => { const n = nonce(); html(res, corpoFn(n), cabecalhosSeguros(n)); };
  const redireciona = (res, para) => res.writeHead(303, { location: para, 'cache-control': 'no-store' }).end();
  const mesAtual = () => hojeISO().slice(0, 7);
  const pode = (dono) => ({ emitir: dono.acesso.pode('fiscal.emitir'), configurar: dono.acesso.pode('fiscal.configurar') });

  async function formulario(req, res) {
    let campos;
    try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return null; }
    if (campos.get('form') !== tokenDoForm(req)) { res.writeHead(403).end(); return null; }
    return campos;
  }

  // ---------------------------------------------------------- lista

  async function lista(req, res, url) {
    const dono = await donoOuEntrar(req, res);
    if (!dono) return;
    const mesPedido = url.searchParams.get('mes');
    const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(mesPedido ?? '') ? mesPedido : mesAtual();
    const cfg = await configDaCasa(dono.casaId);
    const [dados, uso] = cfg?.existe ? await Promise.all([listaNotas(dono.casaId, { mes }), usoDoMes(dono.casaId, hojeISO())]) : [null, 0];
    pagina(res, (n) => paginaFiscal({ dono, plano: dono.plano, cfg, dados, mes, uso, nonce: n, form: tokenDoForm(req), pode: pode(dono),
      aviso: { descartada: 'Nota descartada.', configurado: 'Configuração salva.' }[url.searchParams.get('feito')] ?? null }));
  }

  // ---------------------------------------------------------- configuração

  async function configurar(req, res, url, extra = {}) {
    const dono = await donoOuEntrar(req, res);
    if (!dono) return;
    if (req.method === 'POST' && !extra.depoisDoPost) {
      const campos = await formulario(req, res);
      if (!campos) return;
      const e = Object.fromEntries(campos);
      const v = validaConfig(e);
      if (!v.ok) return configurar(Object.assign(req, { method: 'GET' }), res, url, { depoisDoPost: true, erros: v.erros, valores: { ...e, emite_nfe: !!e.emite_nfe, emite_nfce: !!e.emite_nfce, emite_nfse: !!e.emite_nfse } });
      const r = await salvaConfig(dono.casaId, v.dados, { plano: dono.plano });
      if (r.erros) return configurar(Object.assign(req, { method: 'GET' }), res, url, { depoisDoPost: true, erros: r.erros, valores: v.dados });
      return redireciona(res, '/fiscal/configurar?feito=1');
    }
    const cfg = await configDaCasa(dono.casaId);
    pagina(res, (n) => paginaConfigFiscal({ dono, plano: dono.plano, cfg, valores: extra.valores ?? null, erros: extra.erros ?? {}, nonce: n,
      form: tokenDoForm(req), revenda: temToken(), direto: diretoLigado(), erroConexao: extra.erroConexao ?? null,
      aviso: extra.aviso ?? (url.searchParams.get('feito') === '1' ? 'Configuração salva.' : url.searchParams.get('feito') === 'conectado' ? 'Empresa conectada ao emissor.' : url.searchParams.get('feito') === 'direto' ? 'Pronto: a NFS-e agora sai direto no Emissor Nacional.' : url.searchParams.get('feito') === 'semdireto' ? 'A emissão direta foi desligada e o certificado foi apagado.' : url.searchParams.get('feito') === 'certificado' ? 'Certificado guardado (cifrado).' : url.searchParams.get('feito') === 'nfcedireta' ? 'Pronto: a NFC-e agora sai direto na SEFAZ.' : url.searchParams.get('feito') === 'semnfce' ? 'A NFC-e voltou para o emissor.' : null) }));
  }

  async function conectar(req, res, url) {
    const dono = await donoOuEntrar(req, res);
    if (!dono) return;
    const campos = await formulario(req, res);
    if (!campos) return;
    const volta = (erroConexao) => configurar(Object.assign(req, { method: 'GET' }), res, url, { depoisDoPost: true, erroConexao });
    let r;
    if (temToken()) {
      r = await conecta(dono.casaId, { certificado: campos.get('certificado'), senha: campos.get('senha'), cscId: digitos(campos.get('csc_id')) || null,
        csc: campos.get('csc') || null, base: appUrl });
    } else {
      r = await guardaTokens(dono.casaId, { homologacao: campos.get('token_homologacao'), producao: campos.get('token_producao') });
      if (r.ok && !r.nada) await criaGatilhos(dono.casaId, appUrl).catch(() => {});
    }
    if (r.erro) return volta(r.erro);
    return redireciona(res, '/fiscal/configurar?feito=conectado');
  }

  /** POST /fiscal/direto — liga (guarda o certificado cifrado) ou desliga a NFS-e direto no Emissor Nacional. */
  async function direto(req, res, url) {
    const dono = await donoOuEntrar(req, res);
    if (!dono) return;
    const campos = await formulario(req, res);
    if (!campos) return;
    if (campos.get('acao') === 'desligar') {
      await desligaDireto(dono.casaId);
      return redireciona(res, '/fiscal/configurar?feito=semdireto#direto');
    }
    const paraNfse = campos.get('para_nfse') !== '0';
    const r = await guardaCertificadoDireto(dono.casaId, { certificado: campos.get('certificado'), senha: campos.get('senha'), paraNfse });
    if (r.erro) return configurar(Object.assign(req, { method: 'GET' }), res, url, { depoisDoPost: true, erroConexao: r.erro });
    return redireciona(res, `/fiscal/configurar?feito=${paraNfse ? 'direto' : 'certificado'}#direto`);
  }

  /** POST /fiscal/nfce-direta — CSC, série e liga/desliga a NFC-e direto na SEFAZ. */
  async function nfceDireta(req, res, url) {
    const dono = await donoOuEntrar(req, res);
    if (!dono) return;
    const campos = await formulario(req, res);
    if (!campos) return;
    const erro = (e) => configurar(Object.assign(req, { method: 'GET' }), res, url, { depoisDoPost: true, erroConexao: e });
    if (campos.get('acao') === 'desligar') {
      await defineEmissorNfce(dono.casaId, { direto: false });
      return redireciona(res, '/fiscal/configurar?feito=semnfce#nfce-direta');
    }
    const cfg = await configDaCasa(dono.casaId);
    if (campos.get('csc') || campos.get('csc_id')) {
      const g = await guardaCsc(dono.casaId, { ambiente: cfg.ambiente, id: campos.get('csc_id'), csc: campos.get('csc') });
      if (g.erro) return erro(g.erro);
    }
    const r = await defineEmissorNfce(dono.casaId, { direto: true, serie: campos.get('serie') });
    if (r.erro) return erro(r.erro);
    return redireciona(res, '/fiscal/configurar?feito=nfcedireta#nfce-direta');
  }

  // ---------------------------------------------------------- naturezas

  async function naturezas(req, res, url, extra = {}) {
    const dono = await donoOuEntrar(req, res);
    if (!dono) return;
    const id = url.pathname.split('/')[3] ?? null;
    if (req.method === 'POST' && !extra.depoisDoPost) {
      const campos = await formulario(req, res);
      if (!campos) return;
      const e = Object.fromEntries(campos);
      const r = await salvaNatureza(dono.casaId, e, id);
      if (r.erros) return naturezas(Object.assign(req, { method: 'GET' }), res, url, { depoisDoPost: true, erros: r.erros, valores: e, editando: id });
      return redireciona(res, '/fiscal/naturezas?feito=1');
    }
    const [cfg, lista] = await Promise.all([configDaCasa(dono.casaId), naturezasDaCasa(dono.casaId)]);
    const editar = extra.editando ?? url.searchParams.get('editar');
    const atual = editar ? lista.find((x) => x.id === editar) : null;
    pagina(res, (n) => paginaNaturezas({ dono, plano: dono.plano, cfg, naturezas: lista, editando: atual?.id ?? null,
      valores: extra.valores ?? atual ?? {}, erros: extra.erros ?? {}, nonce: n, form: tokenDoForm(req),
      aviso: url.searchParams.get('feito') ? 'Natureza salva.' : null }));
  }

  // ---------------------------------------------------------- inutilização

  async function inutilizar(req, res, url) {
    const dono = await donoOuEntrar(req, res);
    if (!dono) return;
    const cfg = await configDaCasa(dono.casaId);
    if (!cfg?.existe) return redireciona(res, '/fiscal');
    let erro = null, aviso = null, valores = {};
    if (req.method === 'POST') {
      const campos = await formulario(req, res);
      if (!campos) return;
      valores = Object.fromEntries(campos);
      const r = await inutiliza(dono.casaId, valores, { pessoaId: dono.pessoaId });
      if (r.erro) erro = r.erro; else { aviso = `Numeração inutilizada (protocolo ${r.protocolo ?? '—'}).`; valores = {}; }
    }
    const historico = await inutilizacoesDaCasa(dono.casaId);
    pagina(res, (n) => paginaInutilizar({ dono, plano: dono.plano, cfg, historico, nonce: n, form: tokenDoForm(req), erro, aviso, valores }));
  }

  // ---------------------------------------------------------- contador

  async function contador(req, res, url) {
    const dono = await donoOuEntrar(req, res);
    if (!dono) return;
    const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(url.searchParams.get('mes') ?? '') ? url.searchParams.get('mes') : mesAtual();
    const r = await pacoteDoContador(dono.casaId, mes);
    res.writeHead(200, {
      'content-type': 'application/zip',
      'content-disposition': `attachment; filename="notas-fiscais-${mes}.zip"`,
      'cache-control': 'no-store, private', 'x-content-type-options': 'nosniff',
    }).end(r.zip);
  }

  // ---------------------------------------------------------- a nota

  /** POST /fiscal/venda/<id> — abre a nota da venda (ou cria o rascunho). */
  async function daVenda(req, res, url) {
    const dono = await donoOuEntrar(req, res);
    if (!dono) return;
    const campos = await formulario(req, res);
    if (!campos) return;
    const vendaId = url.pathname.split('/')[3];
    const modelo = MODELOS[campos.get('modelo')] ? campos.get('modelo') : null;
    const trocar = campos.get('trocar');
    if (trocar && new RegExp(`^${UUID}$`, 'i').test(trocar)) await descarta(dono.casaId, trocar, { pessoaId: dono.pessoaId });
    const r = await rascunhoDaVenda(dono.casaId, vendaId, { modelo, pessoaId: dono.pessoaId });
    if (r.semConfig) return redireciona(res, '/fiscal');
    if (r.erro) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end(r.erro); return; }
    return redireciona(res, `/fiscal/notas/${r.id}`);
  }

  async function mostraNota(req, res, url, { aviso = null, erro = null, n: jaLida = null } = {}) {
    const dono = await donoOuEntrar(req, res);
    if (!dono) return;
    const id = url.pathname.split('/')[3];
    let n = jaLida ?? await notaDaCasa(dono.casaId, id, { comEventos: true });
    if (!n) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Nota não encontrada.'); return; }
    // processando: confere na hora (o webhook pode não ter chegado)
    if (n.status === 'processando') {
      const s = await sincroniza(dono.casaId, id).catch(() => null);
      if (s?.mudou) { await avisaSeFor(dono.casaId, id); n = await notaDaCasa(dono.casaId, id, { comEventos: true }); }
    }
    const [cfg, lista, pend] = await Promise.all([configDaCasa(dono.casaId), naturezasDaCasa(dono.casaId),
      ['rascunho', 'rejeitada'].includes(n.status) ? pendenciasDa(dono.casaId, n) : []]);
    // "enviada" que já voltou autorizada (a consulta acima) diz o que é
    const feito = url.searchParams?.get('feito') === 'emitida' && n.status === 'autorizada' ? 'autorizada' : url.searchParams?.get('feito');
    const avisos = { emitida: 'Nota enviada. Autorizada em instantes.', autorizada: 'Nota autorizada.', salva: 'Alterações salvas.', cancelada: 'Nota cancelada.',
      cce: 'Carta de correção registrada.', email: 'E-mail enviado.', devolucao: 'Nota de devolução criada. Confira e emita.' };
    pagina(res, (x) => paginaNota({ dono, plano: dono.plano, n, pend, naturezas: lista, cfg, nonce: x, form: tokenDoForm(req),
      aviso: aviso ?? avisos[feito] ?? null, erro, pode: pode(dono) }));
  }

  /** POST /fiscal/notas/<id> — salvar, emitir, preencher pelo CNPJ ou CEP. */
  async function salvaNota(req, res, url) {
    const dono = await donoOuEntrar(req, res);
    if (!dono) return;
    const campos = await formulario(req, res);
    if (!campos) return;
    const id = url.pathname.split('/')[3];
    const n = await notaDaCasa(dono.casaId, id);
    if (!n) { res.writeHead(404).end(); return; }
    const volta = (o) => mostraNota(Object.assign(req, { method: 'GET' }), res, new URL(`http://x/fiscal/notas/${id}`), o);
    let dados = dadosDoFormulario(campos, n.dados);
    const acao = campos.get('acao');

    if (acao === 'cnpj' || acao === 'cep') {
      const p = await provedorDa(dono.casaId, (await configDaCasa(dono.casaId)).ambiente);
      if (!p) return volta({ erro: 'Conecte a empresa ao emissor para buscar pelo CNPJ ou CEP.' });
      try {
        if (acao === 'cnpj') {
          const cnpj = digitos(dados.destinatario.documento);
          if (cnpj.length !== 14) return volta({ erro: 'Informe um CNPJ (14 dígitos) para buscar.' });
          const r = await p.cnpj(cnpj);
          if (r.status !== 200) return volta({ erro: 'CNPJ não encontrado na Receita.' });
          const e = r.json.endereco ?? {};
          dados = { ...dados, destinatario: { ...dados.destinatario, nome: dados.destinatario.nome || r.json.razao_social,
            logradouro: [e.tipo_logradouro, e.logradouro].filter(Boolean).join(' ') || dados.destinatario.logradouro, numero: e.numero || dados.destinatario.numero,
            complemento: e.complemento || dados.destinatario.complemento, bairro: e.bairro || dados.destinatario.bairro, cep: e.cep || dados.destinatario.cep,
            municipio: e.nome_municipio ? tituloDeCidade(e.nome_municipio) : dados.destinatario.municipio, uf: e.uf || dados.destinatario.uf } };
          const oficial = confereCidade(dados.destinatario.municipio, dados.destinatario.uf);
          if (!oficial.erro) dados.destinatario = { ...dados.destinatario, municipio: oficial.cidade, uf: oficial.uf };
        } else {
          const c = digitos(dados.destinatario.cep);
          if (c.length !== 8) return volta({ erro: 'Informe o CEP (8 dígitos) para buscar.' });
          const r = await p.cep(c);
          if (r.status !== 200) return volta({ erro: 'CEP não encontrado.' });
          dados = { ...dados, destinatario: { ...dados.destinatario, logradouro: [r.json.tipo_logradouro, r.json.nome_logradouro].filter(Boolean).join(' ') || dados.destinatario.logradouro,
            bairro: r.json.bairro || dados.destinatario.bairro, municipio: r.json.nome_localidade || dados.destinatario.municipio, uf: r.json.uf || dados.destinatario.uf } };
        }
      } catch {
        return volta({ erro: 'O serviço de consulta não respondeu. Preencha à mão ou tente de novo.' });
      }
    }
    const naturezaId = campos.has('natureza_id') ? (campos.get('natureza_id') || null) : undefined;
    const r = await atualizaRascunho(dono.casaId, id, { dados, naturezaId, atualizaCadastro: campos.get('atualiza_cadastro') === '1' });
    if (r.erro) return volta({ erro: r.erro });
    if (acao !== 'emitir') return acao === 'salvar' ? redireciona(res, `/fiscal/notas/${id}?feito=salva`) : volta({ aviso: 'Dados preenchidos. Confira e emita.' });
    return emitirENotificar(req, res, dono, id, volta);
  }

  async function emitirENotificar(req, res, dono, id, volta) {
    const r = await emite(dono.casaId, id, { pessoaId: dono.pessoaId, plano: dono.plano, hoje: hojeISO() });
    if (r.pendencias) return volta({ erro: 'Faltam dados — veja a lista abaixo.' });
    if (r.erro && !r.status) return volta({ erro: r.erro });
    if (r.status === 'rejeitada') return volta({});
    return redireciona(res, `/fiscal/notas/${id}?feito=${r.status === 'autorizada' ? 'autorizada' : 'emitida'}`);
  }

  /** POST /fiscal/notas/<id>/<acao> */
  async function acaoNota(req, res, url) {
    const dono = await donoOuEntrar(req, res);
    if (!dono) return;
    const campos = await formulario(req, res);
    if (!campos) return;
    const [, , , id, acao] = url.pathname.split('/');
    const volta = (o) => mostraNota(Object.assign(req, { method: 'GET' }), res, new URL(`http://x/fiscal/notas/${id}`), o);
    const n = await notaDaCasa(dono.casaId, id);
    if (!n) { res.writeHead(404).end(); return; }
    const quem = { pessoaId: dono.pessoaId };
    switch (acao) {
      case 'emitir': return emitirENotificar(req, res, dono, id, volta);
      case 'atualizar': {
        const s = await sincroniza(dono.casaId, id);
        if (s.erro) return volta({ erro: s.erro });
        return volta({ aviso: s.mudou ? `Situação: ${STATUS[s.nota.status].rotulo}.` : 'Ainda em processamento.' });
      }
      case 'cancelar': {
        // alçada: "cancelar nota pede aprovação" — quem não aprova faz o pedido; aprovado, cancela sozinho
        const j = validaJustificativa(campos.get('justificativa'));
        if (j.erro) return volta({ erro: j.erro });
        const pedido = pedeSeAcimaDaAlcada ? await pedeSeAcimaDaAlcada(dono, 'cancelamento_nota', {
          descricao: `Cancelar ${MODELOS[n.modelo]?.nome ?? 'nota'}${n.numero ? ` nº ${n.numero}` : ''} (${j.texto.slice(0, 120)})`,
          valor: Number(n.valor_total) || null, dados: { notaId: id, justificativa: j.texto } }) : null;
        if (pedido) return volta({ aviso: `Cancelar nota pede aprovação: pedido nº ${pedido.numero} enviado. A nota é cancelada assim que aprovarem.` });
        const r = await cancela(dono.casaId, id, campos.get('justificativa'), quem);
        if (r.erro) return volta({ erro: r.erro });
        return r.aviso ? volta({ aviso: `Nota cancelada. ${r.aviso}` }) : redireciona(res, `/fiscal/notas/${id}?feito=cancelada`);
      }
      case 'cce': {
        const r = await cartaDeCorrecao(dono.casaId, id, campos.get('correcao'), quem);
        return r.erro ? volta({ erro: r.erro }) : redireciona(res, `/fiscal/notas/${id}?feito=cce`);
      }
      case 'email': {
        const r = await enviaPorEmail(dono.casaId, id, campos.get('emails'), quem);
        return r.erro ? volta({ erro: r.erro }) : redireciona(res, `/fiscal/notas/${id}?feito=email`);
      }
      case 'descartar': {
        const r = await descarta(dono.casaId, id, quem);
        return r.erro ? volta({ erro: r.erro }) : redireciona(res, '/fiscal?feito=descartada');
      }
      case 'devolucao': {
        const r = await devolucao(dono.casaId, id, quem);
        return r.erro ? volta({ erro: r.erro }) : redireciona(res, `/fiscal/notas/${r.id}?feito=devolucao`);
      }
      case 'link': {
        const token = await linkDaNota(dono.casaId, id);
        if (!token) return volta({ erro: 'Só nota autorizada tem link.' });
        const link = `${appUrl}/n/${token}`;
        const empresa = await dadosDaEmpresa(dono.casaId);
        const cliente = n.dados.destinatario?.nome ? `, ${n.dados.destinatario.nome.split(' ')[0]}` : '';
        const mensagem = `Olá${cliente}! Segue a ${MODELOS[n.modelo].nome} nº ${n.numero} da ${empresa?.negocio_nome ?? ''} (${dinheiro(n.valor_total)}):\n\n${link}\n\nPelo link você baixa o PDF e o XML.`;
        const telefone = n.cliente_id ? (await clienteTelefone(dono.casaId, n.cliente_id)) : null;
        return d.paginaLinkPronto(res, dono, { titulo: `${MODELOS[n.modelo].nome} nº ${n.numero} pronta para enviar`, url: link,
          whatsapp: linkDeCobranca({ telefone, mensagem }), semTelefone: !telefone, volta: `/fiscal/notas/${id}`, textoVolta: 'Voltar à nota' });
      }
      default: res.writeHead(404).end();
    }
  }

  async function arquivo(req, res, url) {
    const dono = await donoOuEntrar(req, res);
    if (!dono) return;
    const [, , , id, tipo] = url.pathname.split('/');
    return entregaArquivo(res, dono.casaId, id, tipo);
  }

  async function entregaArquivo(res, casaId, id, tipo) {
    let a;
    try { a = await arquivoDaNota(casaId, id, tipo); } catch { a = null; }
    if (!a) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Arquivo indisponível no momento. Tente de novo em instantes.'); return; }
    res.writeHead(200, {
      'content-type': a.tipo,
      'content-disposition': `${tipo === 'xml' ? 'attachment' : 'inline'}; filename="${a.nome}"`,
      'cache-control': 'no-store, private', 'x-content-type-options': 'nosniff',
      // o PDF/HTML do provedor abre sozinho, sem script
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data: https:; sandbox",
    }).end(a.bytes);
  }

  // ---------------------------------------------------------- avisos

  /** Autorizou ou foi rejeitada uma nota que o dono pediu pelo WhatsApp (ou que saiu sozinha): avisa uma vez. */
  async function avisaSeFor(casaId, id) {
    const n = await notaDaCasa(casaId, id);
    if (!n || !['autorizada', 'rejeitada', 'denegada'].includes(n.status)) return;
    if (!['whatsapp', 'automatica'].includes(n.dados?.origem)) return;
    if (!await marcaAvisado(casaId, id)) return;
    const nome = `${MODELOS[n.modelo].nome}${n.numero ? ` nº ${n.numero}` : ''}`;
    const texto = n.status === 'autorizada'
      ? `✅ *${nome} autorizada*${n.venda_numero ? ` (venda #${n.venda_numero})` : ''} — ${dinheiro(n.valor_total)}.\n\nPara mandar ao cliente e baixar o PDF: ${appUrl}/fiscal/notas/${n.id}`
      : `⚠️ A nota da venda #${n.venda_numero ?? '—'} *não foi autorizada*.\n${(n.mensagem ?? '').split('\n')[0]}\n\nCorrija aqui: ${appUrl}/fiscal/notas/${n.id}`;
    // autorizada automática: só no painel (numa loja com NFC-e em toda venda, era uma mensagem por venda);
    // pedida pelo WhatsApp: a pessoa espera a resposta lá; rejeitada pede ação
    await avisaOTitular(casaId, texto, { tipo: `nota_${n.status}`, importante: n.status !== 'autorizada' || n.dados?.origem === 'whatsapp', link: `/fiscal/notas/${n.id}` }).catch(() => {});
  }

  // ---------------------------------------------------------- webhook

  const segredoConfere = (recebido) => {
    const s = process.env.FOCUS_GATILHO_SEGREDO;
    if (!s || !recebido) return false;
    const a = createHash('sha256').update(String(recebido)).digest();
    const b = createHash('sha256').update(s).digest();
    return timingSafeEqual(a, b);
  };

  async function gatilho(req, res) {
    if (!segredoConfere(req.headers['x-zappy-gatilho'])) { req.resume(); res.writeHead(401).end(); return; }
    let corpo;
    try { corpo = JSON.parse((await corpoCru(req)).toString('utf8') || '{}'); } catch { res.writeHead(400).end(); return; }
    const alvo = await notaPorRef(corpo?.ref);
    // 200 mesmo sem nota: o provedor não precisa reenviar o que não é nosso
    res.writeHead(200, { 'content-type': 'text/plain' }).end('ok');
    if (!alvo) return;
    const s = await sincroniza(alvo.casa_id, alvo.id).catch(() => null);
    if (s?.mudou) await avisaSeFor(alvo.casa_id, alvo.id).catch(() => {});
  }

  // ---------------------------------------------------------- pública

  async function publica(req, res, url) {
    const [, , token, tipo] = url.pathname.split('/');
    const n = await abreLinkDaNota(token);
    if (!n) return d.linkInvalido(res);
    if (tipo === 'pdf' || tipo === 'xml') return entregaArquivo(res, n.casa_id, n.id, tipo);
    const empresa = await dadosDaEmpresa(n.casa_id);
    const x = nonce();
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', ...cabecalhosSeguros(x) });
    res.end(paginaNotaPublica({ n, empresa, token, nonce: x }));
  }

  // ---------------------------------------------------------- roteador

  /** Devolve true se a rota é do fiscal (e já respondeu). */
  async function trata(req, res, url) {
    const c = url.pathname;
    const get = req.method === 'GET', post = req.method === 'POST';
    if (post && c === '/api/fiscal/gatilho') { await gatilho(req, res); return true; }
    if (get && new RegExp('^/n/[A-Za-z0-9_-]{20,64}(/(pdf|xml))?$').test(c)) { await publica(req, res, url); return true; }
    if (!c.startsWith('/fiscal')) return false;
    if (get && c === '/fiscal') { await lista(req, res, url); return true; }
    if (c === '/fiscal/configurar' && (get || post)) { await configurar(req, res, url); return true; }
    if (post && c === '/fiscal/conectar') { await conectar(req, res, url); return true; }
    if (post && c === '/fiscal/direto') { await direto(req, res, url); return true; }
    if (post && c === '/fiscal/nfce-direta') { await nfceDireta(req, res, url); return true; }
    if ((get && c === '/fiscal/naturezas') || (post && new RegExp(`^/fiscal/naturezas(/${UUID})?$`, 'i').test(c))) { await naturezas(req, res, url); return true; }
    if (c === '/fiscal/inutilizar' && (get || post)) { await inutilizar(req, res, url); return true; }
    if (get && c === '/fiscal/contador') { await contador(req, res, url); return true; }
    if (post && new RegExp(`^/fiscal/venda/${UUID}$`, 'i').test(c)) { await daVenda(req, res, url); return true; }
    if (get && new RegExp(`^/fiscal/notas/${UUID}$`, 'i').test(c)) { await mostraNota(req, res, url); return true; }
    if (post && new RegExp(`^/fiscal/notas/${UUID}$`, 'i').test(c)) { await salvaNota(req, res, url); return true; }
    if (post && new RegExp(`^/fiscal/notas/${UUID}/(emitir|atualizar|cancelar|cce|email|descartar|devolucao|link)$`, 'i').test(c)) { await acaoNota(req, res, url); return true; }
    if (get && new RegExp(`^/fiscal/notas/${UUID}/(pdf|xml)$`, 'i').test(c)) { await arquivo(req, res, url); return true; }
    return false;
  }
  // a conferência periódica e o aviso ao dono, para o servidor e para o WhatsApp
  trata.confereParadas = () => confereParadas({ paradasEmProcessamento, avisa: avisaSeFor });
  trata.avisaSeFor = avisaSeFor;
  return trata;

  async function clienteTelefone(casaId, clienteId) {
    return (await d.consulta('SELECT telefone FROM cliente WHERE id = $1 AND casa_id = $2', [clienteId, casaId])).rows[0]?.telefone ?? null;
  }
}

/** "UBERLANDIA" (Receita) → "Uberlandia": o nome oficial sai da conferência com a lista do IBGE. */
function tituloDeCidade(s) {
  return String(s).toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase());
}

/**
 * A conferência periódica das notas paradas em "processando" (o webhook pode
 * não chegar: endereço de teste, instância dormindo). Uma rodada, poucas notas.
 */
export async function confereParadas({ paradasEmProcessamento, avisa }) {
  const lista = await paradasEmProcessamento(10);
  for (const x of lista) {
    const s = await sincroniza(x.casa_id, x.id).catch(() => null);
    if (s?.mudou && avisa) await avisa(x.casa_id, x.id).catch(() => {});
  }
  return lista.length;
}
