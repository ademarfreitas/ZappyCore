/**
 * As rotas do ambiente do contador (/escritorio): a conta do escritório.
 *
 *   GET/POST /escritorio/cadastro      o contador cadastra o escritório (e vira o admin)
 *   GET/POST /escritorio/entrar        e-mail e senha
 *   GET/POST /escritorio/verificacao   o código do app (ou de recuperação)
 *   GET/POST /escritorio/seguranca     ativar o app autenticador (OBRIGATÓRIO) e guardar os códigos
 *   POST     /escritorio/sair
 *   GET      /escritorio               o início
 *   GET      /escritorio/conta         dados, códigos novos, trocar a senha, meus acessos
 *
 * A tabela de rotas é a de rotas.js: o que não está lá não existe. Regras:
 *   · POST só com Origin do próprio site (sem Origin, ou de outro site: 403);
 *   · POST logado leva o token do formulário, amarrado à sessão;
 *   · sem a segunda etapa ativa, toda rota (menos sair) leva à ativação;
 *   · rota de empresa passa por autoriza() e responde 404 se negar (etapa 2);
 *   · nenhum token em URL; cabeçalhos fechados, no-store, noindex, HSTS.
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
  paginaCodigosEscritorio, paginaInicioEscritorio, paginaContaEscritorio,
} from '../html-escritorio.js';
import { achaRota, existeComOutroMetodo } from './rotas.js';
import { despachaEmpresa } from './despacho.js';
import { registraTrilha } from './trilha.js';

/** Os handlers das rotas de empresa, por id da tabela de rotas: (req, res, { sel, sessao }). Vazio até a etapa 4. */
export const DE_EMPRESA = {};

const nonce = () => randomBytes(16).toString('base64');

export function rotasDoEscritorio(d) {
  const { cabecalhosSeguros, corpoCru, corpoRecusado } = d;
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
    async inicio(req, res, { sessao }) {
      pagina(res, (n) => paginaInicioEscritorio({ u: sessao.usuario, form: tokenDoFormulario(sessao.token), nonce: n }));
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
  };
  const AVISOS = {
    senha: 'Senha trocada. As outras sessões foram encerradas.',
    encerradas: 'As outras sessões foram encerradas.',
    recuperacao: 'Você entrou com um código de recuperação. Gere códigos novos quando puder.',
  };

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
    const { rota, casa } = achada;
    const post = req.method === 'POST';
    // POST só da origem do próprio site (o cookie SameSite=Strict é a segunda camada)
    if (post && !origemDoSite(req)) { req.resume(); res.writeHead(403).end(); return true; }
    if (rota.nivel === 'publica') { await H[rota.id](req, res, { url }); return true; }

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
    // rota de empresa: autoriza() antes de tudo; negou = 404 (a etapa 4 põe os handlers em DE_EMPRESA)
    if (rota.nivel === 'empresa') {
      await despachaEmpresa({ rota, casa, sessao, req, res, handler: DE_EMPRESA[rota.id], naoExiste });
      return true;
    }
    await H[rota.id](req, res, { sessao, url, casa });
    return true;
  };
}
