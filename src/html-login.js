/**
 * Entrar pelo computador com e-mail e senha (senha.js), e a página de criar
 * ou trocar a senha (/conta/senha).
 *
 * Duas colunas em tela grande (o formulário e o que o painel mostra), uma
 * coluna no celular. Nenhum script: formulário HTML puro, que funciona com o
 * CSP fechado do resto do site.
 */
import { esc, moldura } from './html.js';
import { logotipo, FRASE } from './marca.js';

const ESTILO_LOGIN = `
.entrar{min-height:100vh;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:center;gap:48px;max-width:1180px;margin:0 auto;padding:40px 24px}
.entrar .marca{margin-bottom:22px;display:grid;gap:6px}
.entrar .logo{display:inline-flex;align-items:center;gap:10px;color:var(--marinho)}
.entrar .logo-nome{font-size:21px;letter-spacing:-.025em}
.entrar .logo-nome b{font-weight:700}
.entrar .logo-nome span{font-weight:500;color:var(--marinho-3)}
.entrar .frase{font-size:12.5px;color:var(--fraco)}
.entrar h1{font-size:34px;line-height:1.15;margin:0 0 12px;letter-spacing:-.02em}
.entrar .sub{color:#4B525A;font-size:15px;line-height:1.6;margin-bottom:26px;max-width:46ch}
.cartao{background:#fff;border:1px solid var(--borda);border-radius:16px;padding:28px;box-shadow:0 1px 2px rgba(0,0,0,.04),0 12px 32px -18px rgba(0,0,0,.18);max-width:440px}
.cartao h2{font-size:18px;margin:0 0 6px}
.cartao .ajuda{color:var(--fraco);font-size:13px;line-height:1.6;margin-bottom:18px}
.campo2{display:block;margin-bottom:14px}
.campo2 span{display:block;font-size:12.5px;font-weight:600;margin-bottom:6px}
.campo2 input{width:100%;font:inherit;font-size:16px;padding:12px 14px;border:1.5px solid #C9CED4;border-radius:11px;background:#fff}
.campo2 input:focus{outline:none;border-color:var(--marinho-3);box-shadow:0 0 0 3px rgba(46,85,132,.14)}
.campo2 input.codigo{font-variant-numeric:tabular-nums lining-nums slashed-zero;font-size:26px;font-weight:600;letter-spacing:.34em;text-align:center;padding:14px 10px}
.bt{display:inline-flex;align-items:center;justify-content:center;width:100%;height:46px;border:0;border-radius:11px;background:var(--tinta);color:#fff;font:inherit;font-size:14.5px;font-weight:600;cursor:pointer}
.bt:hover{background:var(--marinho-2)}
.erro{background:#FDECEC;border:1px solid #F0C9C9;color:#8A1F1F;border-radius:10px;padding:11px 14px;font-size:13px;margin-bottom:16px}
.okmsg{background:#E9F5F0;border:1px solid #BFE0D3;color:#0B5C42;border-radius:10px;padding:11px 14px;font-size:13px;margin-bottom:16px}
.rodapinho{margin-top:18px;font-size:12.5px;color:var(--fraco);line-height:1.7}
.rodapinho a{color:var(--marinho-3)}
.lista2{list-style:none;padding:0;margin:0;display:grid;gap:14px}
.lista2 li{display:flex;gap:12px;align-items:flex-start;font-size:14px;color:#2B3138;line-height:1.5}
.lista2 b{display:block;font-size:14px;color:var(--tinta)}
.pin{flex:none;width:26px;height:26px;border-radius:8px;background:#ECF1F7;color:var(--marinho);display:grid;place-items:center;font-size:13px;font-weight:700}
@media(max-width:900px){.entrar{grid-template-columns:1fr;gap:28px;padding:28px 18px}.entrar h1{font-size:26px}.cartao{max-width:none}.vitrine{order:2}}
`;

const VITRINE = `
<div class="vitrine">
  <div class="marca"><a href="/" aria-label="Zappy Core, início">${logotipo({ tamanho: 34, fundo: true })}</a><span class="frase">${FRASE}</span></div>
  <h1>Seu negócio inteiro, numa tela só.</h1>
  <div class="sub">Você lança pelo WhatsApp. Aqui no computador você vê o quadro completo: o que fazer agora, o caixa das próximas 12 semanas, quem te deve, o que você deve e os relatórios para baixar em planilha.</div>
  <ul class="lista2">
    <li><span class="pin">1</span><span><b>Entre com o seu e-mail e a sua senha</b>cada pessoa da equipe tem o próprio acesso</span></li>
    <li><span class="pin">2</span><span><b>Primeiro acesso ou esqueceu?</b>mande <i>senha</i> no WhatsApp do Zappy Core e crie a sua</span></li>
    <li><span class="pin">3</span><span><b>Protegido</b>5 senhas erradas seguidas travam o acesso por 15 minutos</span></li>
  </ul>
</div>`;

const RODAPE = `
<div class="rodapinho">
  Não tem conta? <a href="/comecar"><b>Assine o Zappy Core</b></a> — o cadastro é pelo WhatsApp, em um minuto.<br>
  <a href="/termos">Termos de uso</a> · <a href="/privacidade">Privacidade</a> · <a href="/planos">Planos</a>
</div>`;

/** Entrar: e-mail e senha. */
export function paginaEntrar({ erro = null, valor = '', aviso = null } = {}) {
  return moldura('Entrar', `
<style>${ESTILO_LOGIN}</style>
<main class="entrar">
  ${VITRINE}
  <form class="cartao" method="post" action="/entrar">
    <h2>Entrar</h2>
    <div class="ajuda">Use o e-mail e a senha do seu acesso.</div>
    ${erro ? `<div class="erro" role="alert">${esc(erro)}</div>` : ''}
    ${aviso ? `<div class="okmsg" role="status">${esc(aviso)}</div>` : ''}
    <label class="campo2" for="email"><span>E-mail</span>
      <input id="email" name="email" type="email" value="${esc(valor)}" placeholder="voce@email.com"
             autocomplete="username" maxlength="120" required${valor ? '' : ' autofocus'}></label>
    <label class="campo2" for="senha"><span>Senha</span>
      <input id="senha" name="senha" type="password" autocomplete="current-password" maxlength="200" required${valor ? ' autofocus' : ''}></label>
    <button class="bt" type="submit">Entrar</button>
    <div class="rodapinho">
      <b>Primeiro acesso ou esqueceu a senha?</b> Mande <b>senha</b> para o Zappy Core no WhatsApp: chega um link de uso único para você criar a sua.
    </div>
    ${RODAPE}
  </form>
</main>`);
}

/**
 * Minha conta → Senha de acesso: o e-mail (login) e a senha. Quem já tem senha
 * confirma a atual — menos logo depois do link de "senha" (recuperação).
 */
export function paginaSenha({ conta, erros = {}, valores = {}, salvo = false, recuperacao = false, form = '', mfa = null }) {
  const pedeAtual = conta.temSenha && !recuperacao;
  const err = (k) => (erros[k] ? `<div class="erro" role="alert" style="margin:-6px 0 12px">${esc(erros[k])}</div>` : '');
  return moldura('Senha de acesso', `
<style>${ESTILO_LOGIN}</style>
<main class="entrar">
  ${VITRINE}
  <form class="cartao" method="post" action="/conta/senha">
    <input type="hidden" name="form" value="${esc(form)}">
    <h2>${conta.temSenha ? 'Trocar a senha' : 'Crie a sua senha'}</h2>
    <div class="ajuda">${conta.temSenha ? 'O e-mail é o seu login.' : 'Daqui pra frente você entra no computador com este e-mail e esta senha.'}
      Use pelo menos 12 caracteres — uma frase curta funciona bem.</div>
    ${salvo ? '<div class="okmsg" role="status">Senha salva. Use o e-mail e esta senha na próxima vez. <a href="/painel">Ir para o painel →</a></div>' : ''}
    ${err('_')}
    <label class="campo2" for="email"><span>E-mail (login)</span>
      <input id="email" name="email" type="email" value="${esc(valores.email ?? conta.email ?? '')}" autocomplete="username" maxlength="120" required></label>
    ${err('email')}
    ${pedeAtual ? `<label class="campo2" for="atual"><span>Senha atual</span>
      <input id="atual" name="atual" type="password" autocomplete="current-password" maxlength="200" required></label>${err('atual')}` : ''}
    <label class="campo2" for="senha"><span>${conta.temSenha ? 'Nova senha' : 'Senha'}</span>
      <input id="senha" name="senha" type="password" autocomplete="new-password" minlength="12" maxlength="200" required></label>
    ${err('senha')}
    <label class="campo2" for="confirma"><span>Repita a senha</span>
      <input id="confirma" name="confirma" type="password" autocomplete="new-password" minlength="12" maxlength="200" required></label>
    ${err('confirma')}
    <button class="bt" type="submit">Salvar senha</button>
    <div class="rodapinho"><a href="/painel">← Voltar ao painel</a></div>
  </form>
  ${mfa ? blocoMfa(mfa, form) : ''}
</main>`);
}

/** Verificação em duas etapas: ativar (QR Code + primeiro código) ou desligar. */
function blocoMfa(m, form) {
  const campo = (rot) => `<label class="campo2" for="mfa_cod"><span>${rot}</span>
      <input id="mfa_cod" class="codigo" name="codigo" inputmode="numeric" pattern="[0-9 ]*" maxlength="7" autocomplete="one-time-code" placeholder="000000" required></label>`;
  const topo = `<form class="cartao" method="post" action="/conta/mfa" style="margin-top:18px"><input type="hidden" name="form" value="${esc(form)}">
    <h2>Verificação em duas etapas</h2>`;
  if (m.ativo) return `${topo}<div class="okmsg" role="status">Ligada. Para entrar, além da senha, o código do app autenticador.</div>
    ${m.erro ? `<div class="erro" role="alert">${esc(m.erro)}</div>` : ''}
    <input type="hidden" name="acao" value="desligar">${campo('Para desligar, digite o código do app')}<button class="bt" type="submit">Desligar</button></form>`;
  if (m.qr) return `${topo}<div class="ajuda">1. Abra o Google Authenticator, Microsoft Authenticator ou Authy e escaneie o código. 2. Digite o código de 6 dígitos que aparecer.</div>
    ${m.erro ? `<div class="erro" role="alert">${esc(m.erro)}</div>` : ''}
    <div style="display:flex;justify-content:center;margin:8px 0">${m.qr}</div>
    <div class="ajuda" style="text-align:center">Sem câmera? Digite a chave: <b style="letter-spacing:.08em">${esc(m.segredo.replace(/(.{4})/g, '$1 ').trim())}</b></div>
    <input type="hidden" name="acao" value="confirmar">${campo('Código do app')}<button class="bt" type="submit">Ligar</button></form>`;
  return `${topo}<div class="ajuda">Mais proteção: além da senha, um código que muda a cada 30 segundos no seu celular. Recomendado para quem cuida do financeiro.</div>
    ${m.feito === 'desligada' ? '<div class="okmsg" role="status">Verificação em duas etapas desligada.</div>' : ''}
    <input type="hidden" name="acao" value="preparar"><button class="bt" type="submit">Ligar a verificação em duas etapas</button></form>`;
}

/** Senha certa, duas etapas ligada: o código do app. */
/**
 * A segunda etapa. `metodo`: 'app' (o app autenticador) ou 'whatsapp' (o
 * código que mandamos). `acao` e `reenvio` trocam os endereços (o contador
 * usa a mesma tela em /parceiro/…).
 */
export function paginaSegundaEtapa({ desafio, erro = null, aviso = null, metodo = 'app', final = null, acao = '/entrar/verificacao', reenvio = '/entrar/verificacao/whatsapp', semApp = false }) {
  const app = metodo === 'app';
  const titulo = app ? 'Digite o código do app' : 'Digite o código do WhatsApp';
  const ajuda = app
    ? 'Abra o app autenticador no celular e digite o código de 6 dígitos do Zappy Core.'
    : `Mandamos um código de 6 dígitos para o seu WhatsApp${final ? ` terminado em <b>${esc(final)}</b>` : ''}. Ele vale 5 minutos.`;
  // sem o app não há outro caminho pelo código (o do WhatsApp foi desligado): "Perdeu o celular?" abaixo
  const outro = app ? '' : `<form method="post" action="${esc(reenvio)}" style="margin:0"><input type="hidden" name="desafio" value="${esc(desafio)}">
      <button class="link-bt" type="submit">Não chegou? Mandar de novo</button></form>`;
  return moldura('Verificação', `
<style>${ESTILO_LOGIN}.link-bt{background:none;border:0;padding:0;color:var(--marinho,#1F3A5F);text-decoration:underline;cursor:pointer;font:inherit;font-size:13px}</style>
<main class="entrar">
  ${VITRINE}
  <div class="cartao">
  <form method="post" action="${esc(acao)}">
    <h2>${titulo}</h2>
    <div class="ajuda">${ajuda}</div>
    ${aviso ? `<div class="ajuda" role="status"><b>${esc(aviso)}</b></div>` : ''}
    ${erro ? `<div class="erro" role="alert">${esc(erro)}</div>` : ''}
    <input type="hidden" name="desafio" value="${esc(desafio)}">
    <label class="campo2" for="codigo"><span>Código</span>
      <input id="codigo" class="codigo" name="codigo" inputmode="numeric" pattern="[0-9 ]*" maxlength="7" autocomplete="one-time-code" placeholder="000000" required autofocus></label>
    <button class="bt" type="submit">Entrar</button>
  </form>
  ${outro ? `<div class="rodapinho">${outro}</div>` : ''}
  ${semApp ? '' : `<div class="rodapinho">Perdeu o celular? Mande <b>senha</b> no WhatsApp para entrar${app ? ' e desligar a verificação' : ''}.</div>`}
  </div>
</main>`);
}
