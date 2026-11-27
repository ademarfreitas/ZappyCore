/**
 * As rotas do ambiente do contador (/escritorio).
 *
 *   conta        cadastro, entrar, verificação (TOTP), segurança, sair, conta
 *   carteira     GET /escritorio · carteira.csv · pacotes.zip · POST fechar-prontas
 *   pedidos      GET/POST /escritorio/pedir (por CNPJ) · POST pedidos/<id>/aceitar|recusar
 *   convite      GET /escritorio/convite/<token> · POST …/aceitar
 *   empresa      /escritorio/empresas/<id> (mês) · pacote.zip · relatorio-mei · mapa · fechar · encerrar · atribuir
 *
 * A tabela de rotas é a de rotas.js: o que não está lá não existe. Regras:
 *   · POST só com Origin do próprio site (sem Origin, ou de outro site: 403);
 *   · POST logado leva o token do formulário, amarrado à sessão;
 *   · sem a segunda etapa ativa, toda rota (menos sair) leva à ativação;
 *   · rota de empresa passa por autoriza() e responde 404 se negar: a mesma
 *     resposta para empresa de outro escritório, inexistente, pendente, pausada,
 *     revogada, vencida ou fora do escopo (despacho.js);
 *   · este arquivo NÃO lê dado de empresa: tudo passa por dados.js/lote.js, com o selo;
 *   · nenhum token em URL de sessão; cabeçalhos fechados, no-store, noindex, HSTS.
 */
import { randomBytes } from 'node:crypto';
import { cookie } from '../acesso.js';
import {
  COOKIE_ESCRITORIO, cookieDoEscritorio, cookieDoEscritorioVazio, leSessao, elevaSessao, encerraSessao, encerraTodas, sessoesAbertas,
  tokenDoFormulario, origemDoSite, ipDoCliente, resumoDoIp, acimaDoLimite,
} from './sessao.js';
import { cadastraEscritorio, entraUsuario, trocaSenha, escritorioDoUsuario, ERRO_DE_ENTRADA } from './conta.js';
import { estadoMfa, preparaMfa, confirmaMfa, verificaMfa, novosCodigos } from './mfa.js';
import {
  paginaCadastroEscritorio, paginaEntrarEscritorio, paginaVerificacaoEscritorio, paginaAtivarMfaEscritorio,
  paginaCodigosEscritorio, paginaContaEscritorio, paginaCarteiraEscritorio, paginaPedirAcesso, paginaConviteEscritorio, blocosDaEmpresaNoEscritorio,
  paginaEquipeEscritorio, paginaAcessoColaborador,
} from '../html-escritorio.js';
import { equipeDoEscritorio, convitesAbertos, convidaColaborador, zeraAcesso, mudaColaborador, dadosDoLink, usaLink } from './equipe.js';
import { paginaContador, relatorioMensalMei } from '../html-contador.js';
import { paginaMapaContabil } from '../html-mapa-contabil.js';
import { achaRota, existeComOutroMetodo } from './rotas.js';
import { despachaEmpresa } from './despacho.js';
import { registraTrilha } from './trilha.js';
import { empresasVisiveis } from './autoriza.js';
import * as D from './dados.js';
import { escoposDoFormulario } from './escopos.js';
import { carteiraDoUsuario, csvDoUsuario, pacotesDoUsuario, fechaProntasDoUsuario } from './lote.js';
import { mesDaCarteira, filtraCarteira, contaCarteira, nomeDeArquivo, FILTROS } from './carteira.js';
import {
  pedeAcessoPorCnpj, pedidosNas24h, pedidosDasEmpresas, empresasPausadas, aceitaVinculo, recusaVinculo, dadosDoConvite, aceitaConvite,
  encerraPeloEscritorio, equipeDoVinculo, atribui, PEDIDOS_POR_DIA_E_USUARIO,
} from './vinculo.js';

/** Os handlers das rotas de empresa, por id da tabela de rotas: (req, res, { sel, sessao, url }). */
export const DE_EMPRESA = {};
/** Quem pode pedir, aceitar convite e encerrar vínculo: o auxiliar só trabalha nas empresas atribuídas. */
const GERE = ['admin', 'contador'];

const nonce = () => randomBytes(16).toString('base64');

export function rotasDoEscritorio(d) {
  const { cabecalhosSeguros, corpoCru, corpoRecusado, hojeISO, appUrl = '' } = d;
  /** O link de uso único do colaborador (o Zappy não manda e-mail: o admin entrega). */
  const linkDeAcesso = (req, token) => `${appUrl || `https://${String(req.headers.host ?? '').replace(/[^A-Za-z0-9.:-]/g, '')}`}/escritorio/acesso/${token}`;
  const PUBLICO = (n) => ({
    ...cabecalhosSeguros(n), 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store, private',
    'x-content-type-options': 'nosniff', 'strict-transport-security': 'max-age=31536000; includeSubDomains', 'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  });
  const vai = (res, para, extra = {}) => res.writeHead(303, { location: para, 'cache-control': 'no-store', ...extra }).end();
  const pagina = (res, fazHtml, status = 200, extra = {}) => {
    const n = nonce();
    res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', ...PUBLICO(n), ...extra });
    res.end(fazHtml(n));
  };
  const naoExiste = (res) => {
    const n = nonce();
    res.writeHead(404, { 'content-type': 'text/html; charset=utf-8', ...PUBLICO(n) });
    res.end('<!doctype html><meta charset="utf-8"><title>Não encontrado</title><p style="font:16px system-ui;padding:40px">Não encontrado.</p>');
  };
  const lerCampos = async (req, res) => {
    if (req.corpoLido) return req.corpoLido; // o despachante já leu (POST logado)
    try { return new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return null; }
  };
  const aparelhoDe = (req) => req.headers['user-agent'];
  const limiteDoIp = (req, nome, max, minutos) => acimaDoLimite(`${nome}:${ipDoCliente(req)}`, max, minutos);
  const limiteGlobal = (nome, max, minutos) => acimaDoLimite(`${nome}:*`, max, minutos);
  const FRASE_LIMITE = 'Muitas tentativas deste computador. Espere alguns minutos.';

  /** Para onde vai quem tem só a senha: verificar o app, ou ativá-lo (obrigatório). */
  const proximaEtapa = (sessao) => (sessao.usuario.mfaAtivo ? '/escritorio/verificacao' : '/escritorio/seguranca');

  const H = {
    // ------------------------------------------------------------ públicas
    async cadastro(req, res) { pagina(res, (n) => paginaCadastroEscritorio({ nonce: n })); },

    async cadastra(req, res) {
      const f = await lerCampos(req, res);
      if (!f) return;
      const valores = Object.fromEntries([...f].filter(([k]) => !/senha|confirma/.test(k)));
      if (limiteDoIp(req, 'esc-cadastro', 10, 60) || limiteGlobal('esc-cadastro', 200, 60)) { pagina(res, (n) => paginaCadastroEscritorio({ erros: { _: FRASE_LIMITE }, valores, nonce: n }), 429); return; }
      const r = await cadastraEscritorio(Object.fromEntries(f), { aparelho: aparelhoDe(req) });
      if (r.erros) { pagina(res, (n) => paginaCadastroEscritorio({ erros: r.erros, valores, nonce: n }), 400); return; }
      vai(res, '/escritorio/seguranca', { 'set-cookie': cookieDoEscritorio(r.sessao) });
    },

    async entrar(req, res) {
      const s = await leSessao(cookie(req.headers.cookie, COOKIE_ESCRITORIO));
      if (s) { vai(res, s.mfaOk ? '/escritorio' : proximaEtapa(s)); return; }
      pagina(res, (n) => paginaEntrarEscritorio({ nonce: n }));
    },

    async entra(req, res) {
      const f = await lerCampos(req, res);
      if (!f) return;
      const email = String(f.get('email') ?? '').slice(0, 120).trim();
      if (limiteDoIp(req, 'esc-entrar', 30, 15) || limiteGlobal('esc-entrar', 600, 15)) { pagina(res, (n) => paginaEntrarEscritorio({ erro: FRASE_LIMITE, valor: email, nonce: n }), 429); return; }
      const r = await entraUsuario(email, f.get('senha') ?? '', { aparelho: aparelhoDe(req) });
      if (!r.ok) { pagina(res, (n) => paginaEntrarEscritorio({ erro: ERRO_DE_ENTRADA, valor: email, nonce: n }), 401); return; }
      const mfa = await estadoMfa(r.usuario.id);
      vai(res, mfa.ativo ? '/escritorio/verificacao' : '/escritorio/seguranca', { 'set-cookie': cookieDoEscritorio(r.sessao) });
    },

    // ------------------------------------------------------------ só a senha
    async verificacao(req, res, { sessao }) {
      if (sessao.mfaOk) { vai(res, '/escritorio'); return; }
      if (!sessao.usuario.mfaAtivo) { vai(res, '/escritorio/seguranca'); return; }
      pagina(res, (n) => paginaVerificacaoEscritorio({ form: tokenDoFormulario(sessao.token), nonce: n }));
    },

    async verifica(req, res, { sessao }) {
      if (sessao.mfaOk) { req.resume(); vai(res, '/escritorio'); return; }
      if (!sessao.usuario.mfaAtivo) { req.resume(); vai(res, '/escritorio/seguranca'); return; }
      const f = await lerCampos(req, res);
      if (!f) return;
      const form = tokenDoFormulario(sessao.token);
      const tela = (erro, status = 401) => pagina(res, (n) => paginaVerificacaoEscritorio({ erro, form, nonce: n }), status);
      if (limiteDoIp(req, 'esc-verifica', 30, 15)) { tela(FRASE_LIMITE, 429); return; }
      const r = await verificaMfa(sessao.usuario.id, f.get('codigo'));
      // a trilha de acesso também guarda as entradas (e as tentativas que falharam); não derruba o login
      const entrada = (acao) => registraTrilha({ escritorioId: sessao.usuario.escritorioId, usuarioId: sessao.usuario.id, usuarioNome: sessao.usuario.nome,
        acao, ipHash: resumoDoIp(ipDoCliente(req)), aparelho: aparelhoDe(req) }).catch((e) => console.error('trilha de login:', e.message));
      if (!r.ok) {
        await entrada('login_falhou');
        tela(r.motivo === 'travada' ? 'Muitos códigos errados: a verificação ficou travada por 15 minutos.' : 'Código errado.');
        return;
      }
      await entrada('login');
      const token = await elevaSessao(sessao.token, sessao.usuario.id, aparelhoDe(req));
      vai(res, r.via === 'recuperacao' ? '/escritorio/conta?feito=recuperacao' : '/escritorio', { 'set-cookie': cookieDoEscritorio(token) });
    },

    async seguranca(req, res, { sessao }) {
      if (sessao.mfaOk) { vai(res, '/escritorio/conta'); return; }
      if (sessao.usuario.mfaAtivo) { vai(res, '/escritorio/verificacao'); return; }
      const prep = await preparaMfa(sessao.usuario.id, sessao.usuario.email);
      if (!prep.ok) { naoExiste(res); return; }
      pagina(res, (n) => paginaAtivarMfaEscritorio({ u: sessao.usuario, prep, form: tokenDoFormulario(sessao.token), nonce: n }));
    },

    async ativa(req, res, { sessao }) {
      if (sessao.usuario.mfaAtivo) { req.resume(); vai(res, sessao.mfaOk ? '/escritorio/conta' : '/escritorio/verificacao'); return; }
      const f = await lerCampos(req, res);
      if (!f) return;
      if (limiteDoIp(req, 'esc-ativa', 30, 15)) { res.writeHead(429).end(); return; }
      const r = await confirmaMfa(sessao.usuario.id, f.get('codigo'));
      if (!r.ok) {
        const prep = await preparaMfa(sessao.usuario.id, sessao.usuario.email);
        if (!prep.ok) { vai(res, '/escritorio/verificacao'); return; }
        pagina(res, (n) => paginaAtivarMfaEscritorio({ u: sessao.usuario, prep, erro: r.erro, form: tokenDoFormulario(sessao.token), nonce: n }), 400);
        return;
      }
      // a segunda etapa passou: token novo, e os códigos de recuperação aparecem UMA vez
      const token = await elevaSessao(sessao.token, sessao.usuario.id, aparelhoDe(req));
      pagina(res, (n) => paginaCodigosEscritorio({ codigos: r.codigos, nonce: n }), 200, { 'set-cookie': cookieDoEscritorio(token) });
    },

    async sair(req, res, { sessao }) {
      req.resume();
      await encerraSessao(sessao?.token);
      vai(res, '/escritorio/entrar', { 'set-cookie': cookieDoEscritorioVazio() });
    },

    // ------------------------------------------------------------ usuário (com a segunda etapa)
    // ------------------------------------------------------------ a carteira (só as empresas que o usuário vê)
    async inicio(req, res, { sessao, url }) {
      const u = sessao.usuario;
      const hoje = hojeISO();
      const chave = mesDaCarteira(url.searchParams.get('mes'), hoje);
      const ver = FILTROS[url.searchParams.get('ver')] ? url.searchParams.get('ver') : 'todas';
      const todas = await carteiraDoUsuario(u.id, chave, hoje, contextoDe(req));
      const [pedidos, pausadas] = GERE.includes(u.perfil) ? await Promise.all([pedidosDasEmpresas(u.escritorioId), empresasPausadas(u.escritorioId)]) : [[], []];
      const q = url.searchParams;
      const n = (k) => (/^\d{1,4}$/.test(q.get(k) ?? '') ? Number(q.get(k)) : null);
      const avisos = { convite: 'Convite aceito: a empresa já está na sua carteira.', aceito: 'Pedido aceito: a empresa já está na sua carteira.', recusado: 'Pedido recusado.', encerrado: 'Vínculo encerrado. O escritório não vê mais a empresa.' };
      const aviso = n('fechadas') === null ? avisos[q.get('feito')] ?? null
        : n('fechadas') ? `${n('fechadas') === 1 ? '1 empresa fechada' : `${n('fechadas')} empresas fechadas`}.${n('puladas') ? ` ${n('puladas')} ficaram como estavam.` : ''}` : 'Nenhuma empresa estava pronta para fechar.';
      const erro = q.get('erro') === 'mes' ? 'Só dá para fechar um mês que já terminou.' : null;
      pagina(res, (nn) => paginaCarteiraEscritorio({ u, form: tokenDoFormulario(sessao.token), chave, hoje, linhas: filtraCarteira(todas, ver), ver, conta: contaCarteira(todas),
        pedidos, pausadas, aviso, erro, podeFechar: u.perfil !== 'auxiliar' && todas.some((l) => l.escopos.includes('fechar')), nonce: nn }));
    },

    async carteiraCsv(req, res, { sessao, url }) {
      const chave = mesDaCarteira(url.searchParams.get('mes'), hojeISO());
      const csv = await csvDoUsuario(sessao.usuario.id, chave, hojeISO(), contextoDe(req));
      baixa(res, csv, 'text/csv; charset=utf-8', `carteira-${nomeDeArquivo(sessao.usuario.escritorioNome)}-${chave}.csv`);
    },

    async pacotes(req, res, { sessao, url }) {
      const chave = mesDaCarteira(url.searchParams.get('mes'), hojeISO());
      if (limiteDoIp(req, 'esc-lote', 12, 60)) { res.writeHead(429).end(); return; }
      const r = await pacotesDoUsuario(sessao.usuario.id, chave, hojeISO(), contextoDe(req));
      baixa(res, r.zip, 'application/zip', `pacotes-${nomeDeArquivo(sessao.usuario.escritorioNome)}-${chave}.zip`);
    },

    async fechaProntas(req, res, { sessao }) {
      const f = await lerCampos(req, res);
      if (!f) return;
      const chave = String(f.get('mes') ?? '');
      const r = await fechaProntasDoUsuario(sessao.usuario.id, chave, hojeISO(), contextoDe(req));
      const mes = /^\d{4}-\d{2}$/.test(chave) ? chave : '';
      vai(res, `/escritorio?mes=${mes}&${r.ok ? `fechadas=${r.fechadas.length}&puladas=${r.puladas}` : 'erro=mes'}`);
    },

    // ------------------------------------------------------------ pedidos e convites
    async pedir(req, res, { sessao }) { await telaDoPedido(res, sessao); },

    async pede(req, res, { sessao }) {
      const f = await lerCampos(req, res);
      if (!f) return;
      const u = sessao.usuario;
      if (limiteDoIp(req, 'esc-pedir', 40, 60)) { res.writeHead(429).end(); return; }
      const r = await pedeAcessoPorCnpj(u, { texto: f.get('cnpjs'), escopos: escoposDoFormulario(f) }, contextoDe(req));
      if (r.erro) { await telaDoPedido(res, sessao, { erro: r.erro, valor: String(f.get('cnpjs') ?? '').slice(0, 600) }, 400); return; }
      await telaDoPedido(res, sessao, { enviado: r.recebidos });
    },

    async aceitaPedido(req, res, { sessao, id }) {
      req.resume?.();
      const r = await aceitaVinculo(sessao.usuario, id, contextoDe(req));
      if (!r.ok) { naoExiste(res); return; }
      vai(res, '/escritorio?feito=aceito');
    },

    async recusaPedido(req, res, { sessao, id }) {
      const r = await recusaVinculo(sessao.usuario, id);
      if (!r.ok) { naoExiste(res); return; }
      vai(res, '/escritorio?feito=recusado');
    },

    /** O convite que a empresa mandou: quem não entrou vê só o convite para entrar; quem entrou vê a empresa. */
    async convite(req, res, { token }) {
      if (limiteDoIp(req, 'esc-convite', 60, 15)) { res.writeHead(429).end(); return; }
      const dados = await dadosDoConvite(token);
      if (!dados) { pagina(res, (n) => paginaConviteEscritorio({ dados: null, nonce: n }), 404); return; }
      const s = await leSessao(cookie(req.headers.cookie, COOKIE_ESCRITORIO));
      const u = s?.mfaOk ? s.usuario : null;
      pagina(res, (n) => paginaConviteEscritorio({ dados: u ? dados : { vazio: true }, u, form: u ? tokenDoFormulario(s.token) : '', token, nonce: n }));
    },

    async aceitaConvite(req, res, { sessao, token }) {
      const r = await aceitaConvite(sessao.usuario, token, contextoDe(req));
      if (!r.ok) { pagina(res, (n) => paginaConviteEscritorio({ dados: null, nonce: n }), 404); return; }
      vai(res, '/escritorio?feito=convite');
    },


    async conta(req, res, { sessao, url }) { await telaDaConta(res, sessao, { aviso: AVISOS[url.searchParams.get('feito')] ?? null }); },

    async trocaSenha(req, res, { sessao }) {
      const f = await lerCampos(req, res);
      if (!f) return;
      if (limiteDoIp(req, 'esc-senha', 20, 15)) { res.writeHead(429).end(); return; }
      const r = await trocaSenha(sessao.usuario.id, { atual: f.get('atual'), senha: f.get('senha'), confirma: f.get('confirma') }, sessao.token);
      if (r.erros) { await telaDaConta(res, sessao, { erros: r.erros }, 400); return; }
      vai(res, '/escritorio/conta?feito=senha');
    },

    async novosCodigos(req, res, { sessao }) {
      const f = await lerCampos(req, res);
      if (!f) return;
      if (limiteDoIp(req, 'esc-codigos', 20, 15)) { res.writeHead(429).end(); return; }
      const r = await novosCodigos(sessao.usuario.id, f.get('codigo'));
      if (!r.ok) { await telaDaConta(res, sessao, { erros: { codigo: r.erro } }, 400); return; }
      await telaDaConta(res, sessao, { codigos: r.codigos });
    },

    async encerraOutras(req, res, { sessao }) {
      req.resume();
      await encerraTodas(sessao.usuario.id, sessao.token);
      vai(res, '/escritorio/conta?feito=encerradas');
    },

    // ------------------------------------------------------------ a equipe (só o admin)
    async equipe(req, res, { sessao, url }) {
      if (sessao.usuario.perfil !== 'admin') { naoExiste(res); return; }
      const avisos = { perfil: 'Pronto.' };
      const erros = { admin: 'O escritório precisa de pelo menos um administrador ativo.' };
      await telaDaEquipe(res, sessao, { aviso: avisos[url.searchParams.get('feito')] ?? null, erro: erros[url.searchParams.get('erro')] ?? null });
    },

    async convidaColaborador(req, res, { sessao }) {
      const f = await lerCampos(req, res);
      if (!f) return;
      if (sessao.usuario.perfil !== 'admin') { naoExiste(res); return; }
      if (limiteDoIp(req, 'esc-equipe', 30, 60)) { res.writeHead(429).end(); return; }
      const r = await convidaColaborador(sessao.usuario, { email: f.get('email'), perfil: f.get('perfil') });
      if (r.erros) { await telaDaEquipe(res, sessao, { erros: r.erros, erro: r.erros._ ?? null }, 400); return; }
      await telaDaEquipe(res, sessao, { link: { para: r.email, url: linkDeAcesso(req, r.token) } });
    },

    async zeraColaborador(req, res, { sessao, id }) {
      req.resume?.();
      if (sessao.usuario.perfil !== 'admin') { naoExiste(res); return; }
      if (limiteDoIp(req, 'esc-equipe', 30, 60)) { res.writeHead(429).end(); return; }
      const r = await zeraAcesso(sessao.usuario, id, contextoDe(req));
      if (!r.ok) { naoExiste(res); return; }
      await telaDaEquipe(res, sessao, { link: { para: r.nome, url: linkDeAcesso(req, r.token) }, aviso: `O acesso de ${r.nome} foi zerado e as sessões dela encerradas.` });
    },

    async mudaColaborador(req, res, { sessao, id }) {
      const f = await lerCampos(req, res);
      if (!f) return;
      if (sessao.usuario.perfil !== 'admin') { naoExiste(res); return; }
      const ativo = f.get('ativo') === 'sim' ? true : f.get('ativo') === 'nao' ? false : null;
      const r = await mudaColaborador(sessao.usuario, id, { perfil: f.get('perfil'), ativo });
      if (r.naoAchou) { naoExiste(res); return; }
      vai(res, `/escritorio/equipe?${r.ok ? 'feito=perfil' : 'erro=admin'}`);
    },

    // ------------------------------------------------------------ o link do colaborador (público, uso único)
    async acesso(req, res, { token }) {
      const dados = await dadosDoLink(token);
      pagina(res, (n) => paginaAcessoColaborador({ dados, token, nonce: n }), dados ? 200 : 404);
    },

    async usaAcesso(req, res, { token }) {
      const f = await lerCampos(req, res);
      if (!f) return;
      if (limiteDoIp(req, 'esc-acesso', 20, 15)) { pagina(res, (n) => paginaAcessoColaborador({ dados: null, nonce: n }), 429); return; }
      const r = await usaLink(token, { nome: f.get('nome'), senha: f.get('senha'), confirma: f.get('confirma') }, { aparelho: aparelhoDe(req) });
      if (r.invalido) { pagina(res, (n) => paginaAcessoColaborador({ dados: null, nonce: n }), 404); return; }
      if (r.erros) { const dados = await dadosDoLink(token); pagina(res, (n) => paginaAcessoColaborador({ dados, token, erros: r.erros, nonce: n }), 400); return; }
      vai(res, '/escritorio/seguranca', { 'set-cookie': cookieDoEscritorio(r.sessao) });
    },
  };
  const AVISOS = {
    senha: 'Senha trocada. As outras sessões foram encerradas.',
    encerradas: 'As outras sessões foram encerradas.',
    recuperacao: 'Você entrou com um código de recuperação. Gere códigos novos quando puder.',
  };

  /** O que a trilha guarda de quem pediu: o IP resumido (nunca o IP) e o aparelho. */
  const contextoDe = (req) => ({ ipHash: resumoDoIp(ipDoCliente(req)), aparelho: aparelhoDe(req) });
  const baixa = (res, corpo, tipo, nome) => {
    res.writeHead(200, { 'content-type': tipo, 'content-disposition': `attachment; filename="${nome}"`, 'cache-control': 'no-store, private', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex' });
    res.end(corpo);
  };
  /** O mês pedido, se válido e não futuro; senão o corrente (a tela do mês da empresa). */
  const mesValido = (m, hoje) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(m ?? '') && Number(m.slice(0, 4)) >= 2000 && m <= hoje.slice(0, 7) ? m : hoje.slice(0, 7));

  async function telaDoPedido(res, sessao, extra = {}, status = 200) {
    const usados = await pedidosNas24h(sessao.usuario.id, sessao.usuario.escritorioId);
    pagina(res, (n) => paginaPedirAcesso({ u: sessao.usuario, form: tokenDoFormulario(sessao.token), usados, limite: PEDIDOS_POR_DIA_E_USUARIO, nonce: n, ...extra }), status);
  }

  // ------------------------------------------------------------ as rotas de empresa: SEMPRE com o selo (despacho.js)
  const baseDaEmpresa = (sel) => `/escritorio/empresas/${sel.casaId}`;
  Object.assign(DE_EMPRESA, {
    async empresa(req, res, { sel, sessao, url }) {
      const hoje = hojeISO();
      const chave = mesValido(url.searchParams.get('mes'), hoje);
      const u = sessao.usuario;
      const [t, visiveis, equipe] = await Promise.all([D.telaDoMes(sel, chave, hoje), empresasVisiveis(u.id, 'ver'), u.perfil === 'admin' ? equipeDoVinculo(sel) : []]);
      const escopos = (visiveis.find((x) => x.casaId === sel.casaId)?.escopos ?? ['ver']).filter((e) => !(u.perfil === 'auxiliar' && e === 'fechar'));
      const form = tokenDoFormulario(sessao.token);
      const avisos = { fechado: 'Mês fechado. Nada com data nele muda até o dono reabrir.', atribuido: 'Atribuição salva.', pedido: 'Pedido enviado. A empresa vê em Contador e impostos.', resolvido: 'Pedido atualizado.' };
      const aviso = avisos[url.searchParams.get('feito')] ?? null;
      const erro = url.searchParams.get('erro') === 'fechar' ? 'Não deu para fechar este mês (ele ainda não terminou ou já estava fechado).' : null;
      const erroPedido = url.searchParams.get('erro') === 'pedido' ? 'Não deu para enviar o pedido: escreva o que precisa (e um prazo que não esteja no passado).' : null;
      const extras = { alerta: t.alerta, mudou: t.mudou, pedidos: t.pedidos, contasNaoNumericas: t.contasNaoNumericas, erroPedido };
      const blocos = blocosDaEmpresaNoEscritorio({ u, form, casa: sel.casaId, equipe, podeEncerrar: GERE.includes(u.perfil), aviso, erro, mes: chave, escopos, extras });
      pagina(res, (n) => paginaContador({ f: t.f, ano: t.ano, hoje, nonce: n, publico: true, base: baseDaEmpresa(sel), empresa: t.empresa, fechamento: t.fechamento, form, escopos, ...blocos }));
    },

    async empresaPacote(req, res, { sel, url }) {
      const hoje = hojeISO();
      const chave = mesValido(url.searchParams.get('mes'), hoje);
      const p = await D.pacote(sel, chave, hoje);
      baixa(res, p.zip, 'application/zip', `contador-${nomeDeArquivo(p.empresa)}-${chave}.zip`);
    },

    async empresaRelatorio(req, res, { sel, url }) {
      const chave = mesValido(url.searchParams.get('mes'), hojeISO());
      const r = await D.relatorioMei(sel, chave);
      const n = nonce();
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...PUBLICO(n) });
      res.end(relatorioMensalMei({ empresa: r.empresa, f: r.f }));
    },

    async empresaLancamentos(req, res, { sel, url }) {
      const chave = mesValido(url.searchParams.get('mes'), hojeISO());
      const r = await D.lancamentosNoLayout(sel, chave, String(url.searchParams.get('sistema') ?? ''));
      if (!r) { naoExiste(res); return; }
      baixa(res, r.dados, r.tipo, `${nomeDeArquivo(r.empresa)}-${chave}-${r.arquivo}`);
    },

    async empresaFiscal(req, res, { sel, url }) {
      const chave = mesValido(url.searchParams.get('mes'), hojeISO());
      const p = await D.fiscal(sel, chave);
      baixa(res, p.zip, 'application/zip', `notas-${nomeDeArquivo(p.empresa)}-${chave}.zip`);
    },

    async empresaPedeDocumento(req, res, { sel }) {
      const f = await lerCampos(req, res);
      if (!f) return;
      const hoje = hojeISO();
      const chave = mesValido(String(f.get('mes') ?? ''), hoje);
      const r = await D.pedeDocumento(sel, { texto: f.get('texto'), mes: chave, prazo: f.get('prazo'), movimentoId: f.get('movimento') }, hoje);
      vai(res, `${baseDaEmpresa(sel)}?mes=${encodeURIComponent(chave)}&${r.ok ? 'feito=pedido' : 'erro=pedido'}#pedidos`);
    },

    async empresaFechaPedido(req, res, { sel }) {
      const f = await lerCampos(req, res);
      if (!f) return;
      const chave = mesValido(String(f.get('mes') ?? ''), hojeISO());
      const r = await D.fechaPedidoDeDocumento(sel, f.get('pedido'), { cancelar: f.get('acao') === 'cancelar' });
      if (r.naoAchou) { naoExiste(res); return; }
      vai(res, `${baseDaEmpresa(sel)}?mes=${encodeURIComponent(chave)}&feito=resolvido#pedidos`);
    },

    async empresaMapa(req, res, { sel, sessao, url }) { await telaDoMapa(res, sel, sessao, mesValido(url.searchParams.get('mes'), hojeISO())); },

    async empresaGravaMapa(req, res, { sel, sessao, url }) {
      const f = await lerCampos(req, res);
      if (!f) return;
      const chave = mesValido(url.searchParams.get('mes'), hojeISO());
      const r = await D.gravaMapa(sel, f);
      if (r.erros) { await telaDoMapa(res, sel, sessao, chave, { erros: r.erros }, 400); return; }
      await telaDoMapa(res, sel, sessao, chave, { aviso: r.mudou ? 'Plano de contas salvo. O próximo pacote já sai com estas contas.' : 'Nada mudou.' });
    },

    async empresaFecha(req, res, { sel }) {
      const f = await lerCampos(req, res);
      if (!f) return;
      const chave = String(f.get('mes') ?? '');
      const r = await D.fecha(sel, chave, hojeISO());
      vai(res, `${baseDaEmpresa(sel)}?mes=${encodeURIComponent(/^\d{4}-\d{2}$/.test(chave) ? chave : '')}&${r.ok ? 'feito=fechado' : 'erro=fechar'}#fechamento`);
    },

    async empresaEncerra(req, res, { sel, sessao }) {
      req.resume?.();
      if (!GERE.includes(sessao.usuario.perfil)) { naoExiste(res); return; }
      const r = await encerraPeloEscritorio(sel);
      if (!r.ok) { naoExiste(res); return; }
      vai(res, '/escritorio?feito=encerrado');
    },

    async empresaAtribui(req, res, { sel, sessao }) {
      const f = await lerCampos(req, res);
      if (!f) return;
      if (sessao.usuario.perfil !== 'admin') { naoExiste(res); return; }
      const r = await atribui(sel, f.get('usuario'), f.get('atribuir') === 'sim');
      if (!r.ok) { naoExiste(res); return; }
      vai(res, `${baseDaEmpresa(sel)}?feito=atribuido`);
    },
  });

  async function telaDoMapa(res, sel, sessao, chave, extra = {}, status = 200) {
    const m = await D.telaDoMapa(sel, chave);
    const u = sessao.usuario;
    const form = tokenDoFormulario(sessao.token);
    const { antes } = blocosDaEmpresaNoEscritorio({ u, form, casa: sel.casaId });
    const n = nonce();
    res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', ...PUBLICO(n) });
    res.end(paginaMapaContabil({ mapa: m.mapa, amostra: m.amostra, form, nonce: n, publico: true, base: baseDaEmpresa(sel), empresa: m.empresa, mes: chave, antes, ...extra }));
  }

  async function telaDaEquipe(res, sessao, extra = {}, status = 200) {
    const [equipe, convites] = await Promise.all([equipeDoEscritorio(sessao.usuario.escritorioId), convitesAbertos(sessao.usuario.escritorioId)]);
    pagina(res, (n) => paginaEquipeEscritorio({ u: sessao.usuario, form: tokenDoFormulario(sessao.token), equipe, convites, nonce: n, ...extra }), status);
  }

  async function telaDaConta(res, sessao, { erros = {}, aviso = null, codigos = null } = {}, status = 200) {
    const [e, mfa, sessoes] = await Promise.all([escritorioDoUsuario(sessao.usuario.id), estadoMfa(sessao.usuario.id), sessoesAbertas(sessao.usuario.id, sessao.token)]);
    pagina(res, (n) => paginaContaEscritorio({ u: sessao.usuario, esc: e, mfa, sessoes, erros, aviso, codigos, form: tokenDoFormulario(sessao.token), nonce: n }), status);
  }

  return async function trata(req, res, url) {
    const caminho = url.pathname.replace(/\/+$/, '') || '/';
    if (caminho !== '/escritorio' && !caminho.startsWith('/escritorio/')) return false;
    const achada = achaRota(req.method, caminho);
    if (!achada) {
      req.resume();
      if (existeComOutroMetodo(req.method, caminho)) res.writeHead(405, { allow: 'GET, POST' }).end(); else naoExiste(res);
      return true;
    }
    const { rota, casa, id, token } = achada;
    const post = req.method === 'POST';
    // POST só da origem do próprio site (o cookie SameSite=Strict é a segunda camada)
    if (post && !origemDoSite(req)) { req.resume(); res.writeHead(403).end(); return true; }
    if (rota.nivel === 'publica') { await H[rota.id](req, res, { url, token }); return true; }

    const sessao = await leSessao(cookie(req.headers.cookie, COOKIE_ESCRITORIO));
    if (!sessao) {
      req.resume();
      vai(res, '/escritorio/entrar', { 'set-cookie': cookieDoEscritorioVazio() });
      return true;
    }
    // POST logado: o token do formulário, amarrado à sessão
    let campos = null;
    if (post) {
      campos = await lerCampos(req, res);
      if (!campos) return true;
      if (campos.get('form') !== tokenDoFormulario(sessao.token)) { res.writeHead(403).end(); return true; }
      // o corpo já foi lido: o handler recebe os campos prontos
      req.corpoLido = campos;
    }
    // TOTP obrigatório: sem a segunda etapa, só verificação, ativação e sair
    if (rota.nivel !== 'senha' && !sessao.mfaOk) { req.resume(); vai(res, proximaEtapa(sessao)); return true; }
    // rota de empresa: autoriza() antes de tudo; negou = 404 (os handlers estão em DE_EMPRESA)
    if (rota.nivel === 'empresa') {
      await despachaEmpresa({ rota, casa, sessao, req, res, handler: DE_EMPRESA[rota.id], naoExiste, extra: { url } });
      return true;
    }
    try {
      await H[rota.id](req, res, { sessao, url, casa, id, token });
    } catch (e) {
      // a trilha não gravou: nada é entregue (fail-closed)
      if (!(e instanceof D.TrilhaIndisponivel)) throw e;
      console.error('trilha do escritório indisponível:', e.causa?.message ?? e.message);
      if (!res.headersSent) res.writeHead(503, { 'cache-control': 'no-store' });
      res.end();
    }
    return true;
  };
}
