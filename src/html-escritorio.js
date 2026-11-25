/**
 * As telas do ambiente do contador (/escritorio): cadastro do escritório,
 * entrar, segunda etapa, segurança (ativar o app e guardar os códigos de
 * recuperação), início e conta. Sem script e sem fetch: formulários comuns.
 */
import { esc, moldura } from './html.js';
import { documentoBonito } from './empresa.js';

const ESTILO = `
.ec{max-width:460px;margin:40px auto;padding:0 16px}
.ec.largo{max-width:720px}
.ec form{display:flex;flex-direction:column;gap:12px}
.ec label{display:flex;flex-direction:column;gap:4px;font-size:13px}
.ec input,.ec select{height:42px;border:1px solid var(--borda);border-radius:8px;padding:0 12px;font-size:15px;background:#fff}
.ec .erro{color:#A8380A;font-size:12.5px}
.ec .linha{display:grid;grid-template-columns:96px 1fr;gap:12px}
.ec .topo{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px;font-size:13px}
.ec .topo form{flex-direction:row;gap:8px}
.ec .qr{display:flex;justify-content:center;margin:10px 0}
.ec .seg{font:14px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:#F3F6FA;border:1px solid var(--borda);border-radius:8px;padding:8px 10px;word-break:break-all;text-align:center}
.ec .cods{display:grid;grid-template-columns:1fr 1fr;gap:8px;font:15px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;margin:12px 0}
.ec .cods span{background:#F3F6FA;border:1px solid var(--borda);border-radius:8px;padding:8px 10px;text-align:center}
.ec .ck{flex-direction:row;align-items:flex-start;gap:8px}
.ec .ck input{height:auto;margin-top:3px}
`;
const campoErro = (erros, k) => (erros?.[k] ? `<span class="erro">${esc(erros[k])}</span>` : '');
const alerta = (t) => (t ? `<div class="alerta-f urgente" role="alert" style="margin-bottom:12px">${esc(t)}</div>` : '');
const aviso = (t) => (t ? `<div class="dica" role="status" style="margin-bottom:12px;color:#0B6B3A">${esc(t)}</div>` : '');
const pagina = (titulo, corpo, nonce, largo = false) =>
  moldura(titulo, `<style>${ESTILO}</style><main class="ec${largo ? ' largo' : ''}">${corpo}</main>`, nonce);
const campoForm = (form) => `<input type="hidden" name="form" value="${esc(form)}">`;

const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];

/** GET/POST /escritorio/cadastro */
export function paginaCadastroEscritorio({ erros = {}, valores = {}, nonce = null } = {}) {
  const v = (k) => esc(valores[k] ?? '');
  return pagina('Cadastro do escritório', `<section class="cx">
  <div class="sub">Zappy Core · ambiente do contador</div>
  <h1 style="margin:4px 0 6px;font-size:22px">Cadastrar o escritório</h1>
  <div class="dica" style="margin-bottom:12px">Cada pessoa do escritório tem o seu próprio login. A verificação em duas etapas (app autenticador) é obrigatória. Você só vê uma empresa depois que o titular dela aprovar.</div>
  ${alerta(erros._)}
  <form method="post" action="/escritorio/cadastro">
    <label>Nome do escritório<input name="nome" maxlength="120" value="${v('nome')}" required>${campoErro(erros, 'nome')}</label>
    <label>CNPJ (ou CPF, se for contador autônomo)<input name="documento" inputmode="numeric" maxlength="20" value="${v('documento')}" required>${campoErro(erros, 'documento')}</label>
    <div class="linha">
      <label>CRC (UF)<select name="crc_uf" required><option value="">UF</option>${UFS.map((u) => `<option${valores.crc_uf === u ? ' selected' : ''}>${u}</option>`).join('')}</select>${campoErro(erros, 'crc_uf')}</label>
      <label>Número do CRC<input name="crc_numero" maxlength="20" value="${v('crc_numero')}" required>${campoErro(erros, 'crc_numero')}</label>
    </div>
    <label>Telefone do escritório<input name="telefone" type="tel" maxlength="20" value="${v('telefone')}"></label>
    <hr style="border:0;border-top:1px solid var(--borda);width:100%">
    <label>Seu nome<input name="usuario_nome" maxlength="120" value="${v('usuario_nome')}" required>${campoErro(erros, 'usuario_nome')}</label>
    <label>Seu e-mail (é o seu login)<input name="email" type="email" autocomplete="username" maxlength="120" value="${v('email')}" required>${campoErro(erros, 'email')}</label>
    <label>Senha (12 caracteres ou mais)<input name="senha" type="password" autocomplete="new-password" maxlength="200" required>${campoErro(erros, 'senha')}</label>
    <label>Repita a senha<input name="confirma" type="password" autocomplete="new-password" maxlength="200" required>${campoErro(erros, 'confirma')}</label>
    <label class="ck"><input type="checkbox" name="termos" value="sim" required><span>Li e aceito os <a href="/termos">termos de uso</a> e a <a href="/privacidade">política de privacidade</a>.</span></label>
    ${campoErro(erros, 'termos')}
    <button class="bt" type="submit">Criar o escritório</button>
  </form>
  <p class="dica" style="margin-top:12px">Já tem conta? <a href="/escritorio/entrar">Entrar</a></p>
</section>`, nonce);
}

/** GET/POST /escritorio/entrar */
export function paginaEntrarEscritorio({ erro = null, valor = '', nonce = null } = {}) {
  return pagina('Entrar · escritório', `<section class="cx">
  <div class="sub">Zappy Core · ambiente do contador</div>
  <h1 style="margin:4px 0 14px;font-size:22px">Entrar</h1>
  ${alerta(erro)}
  <form method="post" action="/escritorio/entrar">
    <label>E-mail<input name="email" type="email" autocomplete="username" maxlength="120" value="${esc(valor)}" required autofocus></label>
    <label>Senha<input name="senha" type="password" autocomplete="current-password" maxlength="200" required></label>
    <button class="bt" type="submit">Continuar</button>
  </form>
  <p class="dica" style="margin-top:12px">Depois da senha, o código do app autenticador. Escritório novo? <a href="/escritorio/cadastro">Cadastrar</a>. Esqueceu a senha ou perdeu o celular? Fale com o administrador do seu escritório ou com a equipe do Zappy Core.</p>
</section>`, nonce);
}

/** GET/POST /escritorio/verificacao: o código do app ou um de recuperação. */
export function paginaVerificacaoEscritorio({ erro = null, form, nonce = null } = {}) {
  return pagina('Verificação · escritório', `<section class="cx">
  <div class="sub">Zappy Core · ambiente do contador</div>
  <h1 style="margin:4px 0 6px;font-size:22px">Código do app</h1>
  <div class="dica" style="margin-bottom:12px">Digite o código de 6 dígitos do seu app autenticador. Sem o celular, use um dos códigos de recuperação.</div>
  ${alerta(erro)}
  <form method="post" action="/escritorio/verificacao">
    ${campoForm(form)}
    <label>Código<input name="codigo" inputmode="text" autocomplete="one-time-code" maxlength="14" required autofocus></label>
    <button class="bt" type="submit">Entrar</button>
  </form>
  <form method="post" action="/escritorio/sair" style="margin-top:10px">${campoForm(form)}<button class="bt2" type="submit">Cancelar e sair</button></form>
</section>`, nonce);
}

/** GET /escritorio/seguranca com a verificação ainda por ativar: o QR e o campo do código. */
export function paginaAtivarMfaEscritorio({ u, prep, erro = null, form, nonce = null } = {}) {
  return pagina('Segurança · escritório', `<section class="cx">
  <div class="sub">${esc(u.escritorioNome)} · ${esc(u.nome)}</div>
  <h1 style="margin:4px 0 6px;font-size:22px">Ative a verificação em duas etapas</h1>
  <div class="dica" style="margin-bottom:12px">É obrigatória para entrar no ambiente do contador. Leia o QR Code com o Google Authenticator, Microsoft Authenticator ou Authy e digite o código que aparecer.</div>
  ${alerta(erro)}
  <div class="qr">${prep.qr}</div>
  <div class="dica" style="text-align:center">Não consegue ler? Digite este segredo no app:</div>
  <div class="seg">${esc(prep.segredo)}</div>
  <form method="post" action="/escritorio/seguranca" style="margin-top:12px">
    ${campoForm(form)}
    <label>Código do app<input name="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="8" required autofocus></label>
    <button class="bt" type="submit">Ativar</button>
  </form>
  <form method="post" action="/escritorio/sair" style="margin-top:10px">${campoForm(form)}<button class="bt2" type="submit">Sair</button></form>
</section>`, nonce);
}

/** Os códigos de recuperação, mostrados UMA vez. */
export function paginaCodigosEscritorio({ codigos, nonce = null } = {}) {
  return pagina('Códigos de recuperação · escritório', `<section class="cx">
  <h1 style="margin:4px 0 6px;font-size:22px">Guarde os códigos de recuperação</h1>
  <div class="dica">Cada código vale uma vez e entra no lugar do app se você perder o celular. Eles <b>não aparecem de novo</b>: guarde num lugar seguro (gerenciador de senhas), longe do celular.</div>
  <div class="cods">${codigos.map((c) => `<span>${esc(c)}</span>`).join('')}</div>
  <a class="bt" href="/escritorio">Já guardei, continuar</a>
</section>`, nonce);
}

/** GET /escritorio: o início (a carteira vem nas próximas etapas). */
export function paginaInicioEscritorio({ u, form, nonce = null } = {}) {
  return pagina('Escritório', `${barra(u, form)}
<section class="cx">
  <div class="sub">${esc(u.escritorioNome)}</div>
  <h1 style="margin:4px 0 6px;font-size:22px">Olá, ${esc(u.nome.split(' ')[0])}</h1>
  <div class="dica">${u.verificado ? 'Escritório conferido pelo Zappy Core.' : 'Escritório ainda não conferido pelo Zappy Core: as empresas verão este aviso até a equipe conferir o CRC e o CNPJ.'}</div>
  <div class="dica" style="margin-top:10px">Você ainda não tem empresas vinculadas. O vínculo nasce quando o titular da empresa convida o escritório ou aprova o seu pedido.</div>
  <p style="margin-top:14px"><a href="/escritorio/conta">Minha conta e segurança</a></p>
</section>`, nonce, true);
}

function barra(u, form) {
  return `<div class="topo"><div><b>${esc(u.escritorioNome)}</b> · ${esc(u.nome)} (${esc(u.perfil)})</div>
  <form method="post" action="/escritorio/sair">${campoForm(form)}<button class="bt2" type="submit">Sair</button></form></div>`;
}

/** GET/POST /escritorio/conta */
export function paginaContaEscritorio({ u, esc: e, mfa, sessoes = [], erros = {}, aviso: av = null, codigos = null, form, nonce = null } = {}) {
  const hora = (d) => (d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—');
  return pagina('Minha conta · escritório', `${barra(u, form)}
${aviso(av)}
<section class="cx"><h2 style="margin-top:0">Escritório</h2>
  <div><b>${esc(e.nome)}</b> · ${esc(documentoBonito(e.documento))}</div>
  <div class="dica">CRC-${esc(e.crc_uf ?? '—')} ${esc(e.crc_numero ?? '')} · ${e.verificado_em ? 'conferido pelo Zappy Core' : 'ainda não conferido'} · código para as empresas: <b>${esc(e.codigo)}</b></div>
</section>
<section class="cx"><h2 style="margin-top:0">Verificação em duas etapas</h2>
  <div class="dica">Ligada desde ${esc(hora(mfa.desde))}. Códigos de recuperação que restam: <b>${mfa.codigosRestantes}</b>.</div>
  ${codigos ? `<div class="cods">${codigos.map((c) => `<span>${esc(c)}</span>`).join('')}</div><div class="dica">Guarde estes códigos: não aparecem de novo. Os antigos deixaram de valer.</div>` : ''}
  <form method="post" action="/escritorio/conta/codigos" style="margin-top:10px">${campoForm(form)}
    <label>Código do app (para gerar 10 códigos novos)<input name="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="8" required></label>
    ${campoErro(erros, 'codigo')}
    <button class="bt2" type="submit">Gerar códigos novos</button></form>
</section>
<section class="cx"><h2 style="margin-top:0">Trocar a senha</h2>
  ${alerta(erros._)}
  <form method="post" action="/escritorio/conta/senha">${campoForm(form)}
    <label>Senha atual<input name="atual" type="password" autocomplete="current-password" maxlength="200" required>${campoErro(erros, 'atual')}</label>
    <label>Senha nova<input name="senha" type="password" autocomplete="new-password" maxlength="200" required>${campoErro(erros, 'senha')}</label>
    <label>Repita a senha nova<input name="confirma" type="password" autocomplete="new-password" maxlength="200" required>${campoErro(erros, 'confirma')}</label>
    <button class="bt" type="submit">Trocar a senha</button></form>
  <div class="dica" style="margin-top:8px">Trocar a senha encerra as outras sessões.</div>
</section>
<section class="cx"><h2 style="margin-top:0">Meus acessos</h2>
  ${sessoes.length ? `<ul style="padding-left:18px;margin:0">${sessoes.map((s) => `<li>${esc(hora(s.criado_em))} · ${esc(String(s.aparelho ?? 'aparelho desconhecido').slice(0, 80))}${s.atual ? ' · <b>esta sessão</b>' : ''}</li>`).join('')}</ul>` : '<div class="dica">Nenhuma sessão aberta.</div>'}
  <form method="post" action="/escritorio/conta/encerrar" style="margin-top:10px">${campoForm(form)}<button class="bt2" type="submit">Encerrar as outras sessões</button></form>
  <div class="dica" style="margin-top:8px">A sessão dura 12 horas.</div>
</section>`, nonce, true);
}
