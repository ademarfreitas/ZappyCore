/**
 * As telas do ambiente do contador (/escritorio): cadastro do escritório,
 * entrar, segunda etapa, segurança (ativar o app e guardar os códigos de
 * recuperação), início e conta. Sem script e sem fetch: formulários comuns.
 */
import { esc, moldura } from './html.js';
import { documentoBonito } from './empresa.js';
import { SITUACOES, FILTROS } from './escritorio/carteira.js';
import { ROTULO_ESCOPO, rotuloDoEscopo, PERFIS_DE_ACESSO, perfilDosEscopos } from './escritorio/escopos.js';

const ESTILO = `
.ec{max-width:460px;margin:40px auto;padding:0 16px}
.ec.largo{max-width:720px}
.ec.muito{max-width:1100px}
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
.ec .topo .menu{display:flex;gap:14px;flex-wrap:wrap}
.ec .pc-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:12px 0}
.ec .pc-kpi{background:#fff;border:1px solid var(--borda);border-radius:12px;padding:14px 16px}
.ec .pc-kpi .r{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--fraco)}
.ec .pc-kpi .v{font-size:22px;font-weight:700;margin-top:6px;font-variant-numeric:tabular-nums}
.ec .pc-t{width:100%;border-collapse:collapse;font-size:13.5px}
.ec .pc-t th{text-align:left;font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--fraco);padding:8px 10px;border-bottom:1px solid var(--borda)}
.ec .pc-t td{padding:9px 10px;border-bottom:1px solid #EEF1F5;vertical-align:top}
.ec .pc-t .d{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.ec .pc-et{display:inline-block;border:1px solid;border-radius:999px;padding:2px 9px;font-size:12px;font-weight:600;white-space:nowrap}
.ec .pc-falta{margin:0;padding-left:16px;font-size:12.5px}
.ec .pc-acoes{display:flex;gap:6px;flex-wrap:wrap}
.ec .pc-par{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding:8px 0;border-bottom:1px solid #EEF1F5}
.ec .pc-barra{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:10px 0}
.ec .pc-barra form{flex-direction:row}
.ec .pc-filtros{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}
.ec .pc-filtro{border:1px solid var(--borda);border-radius:999px;padding:5px 12px;font-size:13px;background:#fff}
.ec .pc-filtro.on{background:var(--marinho);color:#fff;border-color:var(--marinho)}
.ec .pc-rolar{overflow-x:auto}
@media(max-width:800px){.ec .pc-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}
  .ec .pc-t thead{display:none}.ec .pc-t tr{display:block;border-bottom:1px solid var(--borda);padding:6px 0}
  .ec .pc-t td{display:flex;justify-content:space-between;gap:12px;border:0;padding:4px 2px}
  .ec .pc-t td::before{content:attr(data-r);color:var(--fraco);font-size:12px}}
`;
const campoErro = (erros, k) => (erros?.[k] ? `<span class="erro">${esc(erros[k])}</span>` : '');
const alerta = (t) => (t ? `<div class="alerta-f urgente" role="alert" style="margin-bottom:12px">${esc(t)}</div>` : '');
const aviso = (t) => (t ? `<div class="dica" role="status" style="margin-bottom:12px;color:#0B6B3A">${esc(t)}</div>` : '');
const pagina = (titulo, corpo, nonce, largo = false) =>
  moldura(titulo, `<style>${ESTILO}</style><main class="ec${largo === 'muito' ? ' muito' : largo ? ' largo' : ''}">${corpo}</main>`, nonce);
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
  <p class="dica" style="margin-top:12px">Depois da senha, o código do app autenticador. Escritório novo? <a href="/escritorio/cadastro">Cadastrar</a>. Perdeu o celular? Use um código de recuperação. Esqueceu a senha? O administrador do seu escritório zera o acesso em <i>Equipe</i> e lhe entrega um link para criar outra (o administrador sem acesso fala com a equipe do Zappy Core).</p>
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

/** A barra de cima: quem está logado e o menu do ambiente. */
export function barraDoEscritorio(u, form) {
  return `<div class="topo"><div><b>${esc(u.escritorioNome)}</b> · ${esc(u.nome)} (${esc(u.perfil)})</div>
  <nav class="menu"><a href="/escritorio">Carteira</a><a href="/escritorio/pedir">Pedir acesso</a>${u.perfil === 'admin' ? '<a href="/escritorio/equipe">Equipe</a>' : ''}<a href="/escritorio/conta">Minha conta</a></nav>
  <form method="post" action="/escritorio/sair">${campoForm(form)}<button class="bt2" type="submit">Sair</button></form></div>`;
}
const barra = barraDoEscritorio;

const dataBR = (d) => (d ? new Date(d).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—');
const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const nomeDoMes = (mes) => new Date(`${mes}-15T12:00:00Z`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export { rotuloDoEscopo };
const COR_SITUACAO = { pendente: '#A8380A', pronto: '#0B6B3A', aberto: '#5B6576', fechado: '#1F3A5F', erro: '#A8380A' };
const etiqueta = (s) => `<span class="pc-et" style="color:${COR_SITUACAO[s] ?? '#5B6576'};border-color:currentColor">${esc(SITUACOES[s]?.rotulo ?? s)}</span>`;

/** Os últimos 13 meses, do mais novo para o mais velho (o corrente incluído). */
function mesesParaEscolher(hoje) {
  const [a, m] = String(hoje).slice(0, 7).split('-').map(Number);
  return Array.from({ length: 13 }, (_, i) => new Date(Date.UTC(a, m - 1 - i, 15)).toISOString().slice(0, 7));
}
const kpi = (r, v) => `<div class="pc-kpi"><div class="r">${esc(r)}</div><div class="v">${v}</div></div>`;

const AVISO_NAO_CONFERIDO = 'Escritório ainda não conferido pelo Zappy Core: as empresas veem este aviso até a equipe conferir o CRC e o CNPJ.';

function tabelaDaCarteira(linhas, chave) {
  if (!linhas.length) return '<div class="dica">Nenhuma empresa aqui.</div>';
  const corpo = linhas.map((l) => {
    const falta = l.falta ?? [];
    const lista = falta.length
      ? `<ul class="pc-falta">${falta.slice(0, 3).map((x) => `<li>${esc(x)}</li>`).join('')}${falta.length > 3 ? `<li class="dica">e mais ${falta.length - 3}</li>` : ''}</ul>`
      : '<span class="dica">nada</span>';
    const pacote = `${(l.escopos ?? []).includes('pacote') ? `<a class="bt2" href="/escritorio/empresas/${esc(l.id)}/pacote.zip?mes=${esc(chave)}">Pacote</a>` : ''}${(l.escopos ?? []).includes('fiscal') ? `<a class="bt2" href="/escritorio/empresas/${esc(l.id)}/fiscal.zip?mes=${esc(chave)}">Notas</a>` : ''}`;
    return `<tr>
      <td data-r="Empresa"><b>${esc(l.empresa)}</b>${l.cnpj ? `<div class="dica">${esc(documentoBonito(l.cnpj) ?? l.cnpj)}</div>` : ''}${l.alerta ? `<div style="font-size:12px;margin-top:3px;color:${l.alerta.nivel === 'urgente' ? '#A8380A' : '#8A5A00'}">${esc(l.alerta.texto)}</div>` : ''}</td>
      <td data-r="Situação">${etiqueta(l.situacao)}</td>
      <td data-r="Receita" class="d">${l.receita === undefined ? '—' : reais(l.receita)}</td>
      <td data-r="DAS estimado" class="d">${l.das === null || l.das === undefined ? '—' : reais(l.das)}</td>
      <td data-r="O que falta">${lista}</td>
      <td data-r=""><div class="pc-acoes"><a class="bt2" href="/escritorio/empresas/${esc(l.id)}?mes=${esc(chave)}">Abrir</a>${pacote}</div></td></tr>`;
  }).join('');
  return `<div class="pc-rolar"><table class="pc-t"><thead><tr><th>Empresa</th><th>Situação</th><th class="d">Receita</th><th class="d">DAS estimado</th><th>O que falta</th><th></th></tr></thead><tbody>${corpo}</tbody></table></div>`;
}

/**
 * GET /escritorio: a carteira do mês. `linhas` já vem só das empresas que o
 * usuário vê (lote.js); os pedidos das empresas esperam o aceite; as pausadas
 * ficam numa faixa à parte, sem dado nenhum.
 */
export function paginaCarteiraEscritorio({ u, form, chave, hoje, linhas, ver = 'todas', conta, pedidos = [], pausadas = [], aviso: av = null, erro = null, podeFechar = false, nonce = null } = {}) {
  const terminou = chave < String(hoje).slice(0, 7);
  const filtros = Object.entries(FILTROS).map(([k, rot]) => {
    const n = k === 'todas' ? conta.total : k === 'pendentes' ? conta.pendente + conta.erro : k === 'prontas' ? conta.pronto : conta.fechado;
    return `<a class="pc-filtro${k === ver ? ' on' : ''}" href="/escritorio?mes=${esc(chave)}${k === 'todas' ? '' : `&ver=${k}`}">${esc(rot)} (${n})</a>`;
  }).join('');
  const meses = mesesParaEscolher(hoje).map((m) => `<option value="${m}"${m === chave ? ' selected' : ''}>${esc(nomeDoMes(m))}</option>`).join('');
  const faixaPedidos = pedidos.length ? `<section class="cx"><h2 style="margin-top:0">Empresas que querem este escritório</h2>
    <div class="dica">O titular da empresa digitou o código do escritório. O acesso só abre quando alguém do escritório aceita.</div>
    ${pedidos.map((p) => `<div class="pc-par"><div><b>${esc(p.empresa)}</b>${p.cnpj ? ` · ${esc(documentoBonito(p.cnpj) ?? p.cnpj)}` : ''}
      <div class="dica">Permissões: ${esc(p.escopos.map(rotuloDoEscopo).join(', '))} · por ${p.prazo_meses ?? 12} meses · pedido em ${esc(dataBR(p.pedido_em))}, vale até ${esc(dataBR(p.expira_em))}</div></div>
      <div class="pc-acoes"><form method="post" action="/escritorio/pedidos/${esc(p.id)}/aceitar" style="margin:0">${campoForm(form)}<button class="bt" type="submit">Aceitar</button></form>
        <form method="post" action="/escritorio/pedidos/${esc(p.id)}/recusar" style="margin:0">${campoForm(form)}<button class="bt2" type="submit">Recusar</button></form></div></div>`).join('')}</section>` : '';
  const faixaPausadas = pausadas.length ? `<section class="cx"><h2 style="margin-top:0">Pausadas pela empresa</h2>
    <div class="dica">O titular pausou o acesso: sem números, até ele retomar.</div>
    <ul style="padding-left:18px;margin:6px 0 0">${pausadas.map((p) => `<li>${esc(p.empresa)}${p.cnpj ? ` · ${esc(documentoBonito(p.cnpj) ?? p.cnpj)}` : ''}</li>`).join('')}</ul></section>` : '';
  const vazio = !conta.total && !pedidos.length && !pausadas.length
    ? '<div class="dica">Você ainda não tem empresas vinculadas. O vínculo nasce quando o titular da empresa convida o escritório, ou aprova o seu <a href="/escritorio/pedir">pedido por CNPJ</a>.</div>' : '';
  return pagina('Carteira · escritório', `${barra(u, form)}
<div class="sub">${esc(u.escritorioNome)}</div>
<h1 style="margin:4px 0 4px;font-size:24px">Carteira de ${esc(nomeDoMes(chave))}</h1>
${u.verificado ? '' : `<div class="dica" style="margin-bottom:8px">${esc(AVISO_NAO_CONFERIDO)}</div>`}
${aviso(av)}${alerta(erro)}
${faixaPedidos}${faixaPausadas}${vazio}
${conta.total ? `<form method="get" action="/escritorio" class="pc-barra"><label class="dica" for="mes">Mês</label>
  <select id="mes" name="mes" style="width:auto">${meses}</select>${ver !== 'todas' ? `<input type="hidden" name="ver" value="${esc(ver)}">` : ''}<button class="bt2" type="submit">Ver</button></form>
<section class="pc-kpis">${kpi('Empresas', String(conta.total))}${kpi('Falta resolver', String(conta.pendente + conta.erro))}${kpi('Prontas para fechar', String(conta.pronto))}${kpi('Fechadas', String(conta.fechado))}</section>
<div class="pc-barra">
  <a class="bt2" href="/escritorio/carteira.csv?mes=${esc(chave)}">Baixar a carteira (CSV)</a>
  <a class="bt" href="/escritorio/pacotes.zip?mes=${esc(chave)}">Baixar os pacotes (ZIP, até 80)</a>
  ${terminou && conta.pronto && podeFechar ? `<form method="post" action="/escritorio/fechar-prontas" style="margin:0">${campoForm(form)}<input type="hidden" name="mes" value="${esc(chave)}"><button class="bt2" type="submit">Fechar ${esc(nomeDoMes(chave))} das ${conta.pronto} prontas</button></form>` : ''}
</div>
<div class="pc-filtros">${filtros}</div>
<section class="cx">${tabelaDaCarteira(linhas, chave)}</section>` : ''}
<p class="dica">Só aparecem as empresas que aceitaram este escritório e dentro do que o titular permitiu. Cada abertura, download e fechamento fica na trilha que o titular vê. Os impostos são estimativa de referência; a apuração oficial é sua.</p>`, nonce, 'muito');
}

/** GET/POST /escritorio/pedir: o pedido por CNPJ. A resposta é a mesma exista ou não a empresa. */
export function paginaPedirAcesso({ u, form, erro = null, enviado = null, valor = '', escopos = ['ver', 'pacote'], usados = { doUsuario: 0 }, limite = 10, nonce = null } = {}) {
  const marca = (e) => (escopos.includes(e) ? ' checked' : '');
  return pagina('Pedir acesso · escritório', `${barra(u, form)}
<section class="cx"><h1 style="margin:0 0 6px;font-size:22px">Pedir acesso a empresas</h1>
  <div class="dica" style="margin-bottom:12px">Escreva o CNPJ da empresa (um por linha, até 20). O titular da empresa recebe o pedido e escolhe o que liberar. Você não vê nada da empresa antes de ele aprovar.</div>
  ${alerta(erro)}
  ${enviado ? `<div class="dica" role="status" style="margin-bottom:12px;color:#0B6B3A"><b>${enviado} ${enviado === 1 ? 'pedido processado' : 'pedidos processados'}.</b> Se existir empresa com esse CNPJ, o titular verá o pedido em <i>Contador e impostos</i> e, ao aprovar, ela aparece na sua carteira. Por segurança, esta tela não diz se o CNPJ foi encontrado. O pedido vale por 15 dias.</div>` : ''}
  <form method="post" action="/escritorio/pedir">${campoForm(form)}
    <label>CNPJ das empresas<textarea name="cnpjs" rows="4" maxlength="600" style="border:1px solid var(--borda);border-radius:8px;padding:10px;font-size:15px" required>${esc(valor)}</textarea></label>
    <fieldset style="border:1px solid var(--borda);border-radius:8px;padding:10px 12px"><legend class="dica">O que você quer poder fazer (o titular pode reduzir)</legend>
      ${Object.entries(PERFIS_DE_ACESSO).map(([k, p]) => `<label class="ck"><input type="radio" name="perfil" value="${k}"${perfilDosEscopos(escopos) === k ? ' checked' : ''}><span><b>${esc(p.nome)}</b>: ${esc(p.explica)}</span></label>`).join('')}
      <label class="ck"><input type="radio" name="perfil" value=""${perfilDosEscopos(escopos) ? '' : ' checked'}><span><b>Escolher abaixo</b></span></label>
      <label class="ck"><input type="checkbox" name="escopos" value="ver" checked disabled><input type="hidden" name="escopos" value="ver"><span>${esc(ROTULO_ESCOPO.ver)}</span></label>
      <label class="ck"><input type="checkbox" name="escopos" value="pacote"${marca('pacote')}><span>${esc(ROTULO_ESCOPO.pacote)}</span></label>
      <label class="ck"><input type="checkbox" name="escopos" value="fiscal"${marca('fiscal')}><span>${esc(ROTULO_ESCOPO.fiscal)}</span></label>
      <label class="ck"><input type="checkbox" name="escopos" value="mapa"${marca('mapa')}><span>${esc(ROTULO_ESCOPO.mapa)}</span></label>
      <label class="ck"><input type="checkbox" name="escopos" value="fechar"${marca('fechar')}><span>${esc(ROTULO_ESCOPO.fechar)}</span></label></fieldset>
    <button class="bt" type="submit">Enviar o pedido</button>
  </form>
  <div class="dica" style="margin-top:10px">Pedidos feitos nas últimas 24 horas: ${usados.doUsuario} de ${limite} por pessoa.${u.verificado ? '' : ` ${esc(AVISO_NAO_CONFERIDO)}`}</div>
</section>`, nonce);
}

/** GET /escritorio/convite/<token>: o convite que a empresa mandou. */
export function paginaConviteEscritorio({ dados = null, u = null, form = '', token = '', erro = null, nonce = null } = {}) {
  if (!dados) {
    return pagina('Convite · escritório', `<section class="cx"><h1 style="margin:0 0 8px;font-size:22px">Convite que não vale mais</h1>
      <div class="dica">O link já foi usado, venceu (vale 7 dias) ou a empresa o cancelou. Peça um convite novo ao titular da empresa.</div>
      <p style="margin-top:12px"><a href="/escritorio">Ir ao ambiente do contador</a></p></section>`, nonce);
  }
  if (!u) {
    return pagina('Convite · escritório', `<section class="cx"><h1 style="margin:0 0 8px;font-size:22px">Uma empresa convidou o seu escritório</h1>
      <div class="dica">Para ver quem convidou e aceitar, entre no ambiente do contador (e-mail, senha e o código do app). Quem ainda não tem conta cadastra o escritório e depois abre este mesmo link.</div>
      <p style="margin-top:12px;display:flex;gap:10px;flex-wrap:wrap"><a class="bt" href="/escritorio/entrar">Entrar</a><a class="bt2" href="/escritorio/cadastro">Cadastrar o escritório</a></p>
      <div class="dica" style="margin-top:10px">Depois de entrar, abra o link do convite de novo.</div></section>`, nonce);
  }
  const pode = ['admin', 'contador'].includes(u.perfil);
  return pagina('Convite · escritório', `${barra(u, form)}
<section class="cx"><h1 style="margin:0 0 8px;font-size:22px">Convite de ${esc(dados.empresa)}</h1>
  ${alerta(erro)}
  <div><b>${esc(dados.empresa)}</b>${dados.cnpj ? ` · ${esc(documentoBonito(dados.cnpj) ?? dados.cnpj)}` : ''}</div>
  <div class="dica" style="margin-top:6px">Quer que o escritório <b>${esc(u.escritorioNome)}</b> possa: ${esc(dados.escopos.map(rotuloDoEscopo).join('; '))}.<br>
    Acesso por ${dados.prazo_meses ?? 12} meses (a empresa pode pausar ou revogar quando quiser). Convite válido até ${esc(dataBR(dados.expira_em))}.</div>
  <div class="dica" style="margin-top:6px">Confira se o CNPJ é de um cliente seu antes de aceitar: o acesso é de todo o escritório (admin e contadores) e fica registrado na trilha da empresa.</div>
  ${pode ? `<form method="post" action="/escritorio/convite/${esc(token)}/aceitar" style="margin-top:12px">${campoForm(form)}<button class="bt" type="submit">Aceitar o convite</button></form>`
    : '<div class="dica" style="margin-top:12px">O seu perfil não aceita convites. Peça a um administrador ou contador do escritório.</div>'}
</section>`, nonce);
}

/**
 * Os blocos que o ambiente do contador acrescenta à tela da empresa (a mesma
 * tela do dono, paginaContador): a barra de cima e, embaixo, a equipe (só o
 * admin atribui) e o encerramento do vínculo.
 */
export function blocosDaEmpresaNoEscritorio({ u, form, casa, equipe = [], podeEncerrar = false, aviso: av = null, erro = null, mes = null, escopos = [], extras = null }) {
  const topo = `${barra(u, form)}<div class="topo" style="margin:0 0 8px"><a href="/escritorio">← Carteira</a></div>${aviso(av)}${alerta(erro)}${extras ? painelDoContador({ form, casa, mes, escopos, ...extras }) : ''}`;
  const atribuicao = u.perfil === 'admin'
    ? `<section class="cx"><h2 style="margin-top:0">Quem do escritório cuida desta empresa</h2>
      <div class="dica">Administradores e contadores veem todas as empresas do escritório; o auxiliar vê só as que forem atribuídas a ele.</div>
      <ul style="list-style:none;padding:0;margin:8px 0 0;display:flex;flex-direction:column;gap:8px">${equipe.map((m) => `<li class="pc-par"><span>${esc(m.nome)} <span class="dica">(${esc(m.perfil)})</span></span>
        <form method="post" action="/escritorio/empresas/${esc(casa)}/atribuir" style="margin:0">${campoForm(form)}<input type="hidden" name="usuario" value="${esc(m.id)}"><input type="hidden" name="atribuir" value="${m.atribuido ? 'nao' : 'sim'}">
        <button class="bt2" type="submit">${m.atribuido ? 'Retirar' : 'Atribuir'}</button></form></li>`).join('')}</ul></section>` : '';
  const encerra = podeEncerrar
    ? `<section class="cx"><h2 style="margin-top:0">Encerrar o vínculo</h2>
      <div class="dica">O escritório deixa de ver esta empresa agora. Para voltar, a empresa precisa convidar ou aprovar um pedido novo.</div>
      <form method="post" action="/escritorio/empresas/${esc(casa)}/encerrar" style="margin-top:8px">${campoForm(form)}<button class="bt2" type="submit">Encerrar o vínculo com esta empresa</button></form></section>` : '';
  const moldeia = (x) => (x ? `<style>${ESTILO}</style><div class="ec muito" style="margin:12px auto">${x}</div>` : '');
  return { antes: moldeia(topo), depois: moldeia(`${atribuicao}${encerra}`) };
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

// ------------------------------------------------------------ onda 1: arquivos, notas, alertas, pedidos, equipe

const horaBR = (d) => (d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '—');
const ESTADO_PEDIDO = { aberto: 'esperando a empresa', respondido: 'a empresa respondeu', resolvido: 'resolvido', cancelado: 'cancelado' };
const COR_ALERTA = { urgente: '#A8380A', atencao: '#8A5A00', ok: '#0B6B3A' };

/**
 * O painel do contador no topo da tela da empresa: o alerta de limite, "mudou
 * depois de fechado", os arquivos para o sistema contábil, as notas e os
 * pedidos de documento. Só os botões que o escopo permite.
 */
export function painelDoContador({ form, casa, mes, escopos = [], alerta: al = null, mudou = null, pedidos = [], contasNaoNumericas = [], erroPedido = null }) {
  const base = `/escritorio/empresas/${esc(casa)}`;
  const q = `mes=${esc(mes)}`;
  const partes = [];
  if (al) partes.push(`<div class="alerta-f ${al.nivel === 'urgente' ? 'urgente' : 'info'}" role="status" style="margin-bottom:12px;border-left:4px solid ${COR_ALERTA[al.nivel] ?? '#5B6576'}"><div><b>Limite do regime</b> ${esc(al.texto)}</div></div>`);
  if (mudou) {
    partes.push(`<div class="alerta-f urgente" role="alert" style="margin-bottom:12px"><div><b>Os números mudaram depois do fechamento de ${esc(horaBR(mudou.fechadoEm))}</b>
      ${mudou.diferencas.map((d) => `${esc(d.rotulo)}: ${d.campo === 'lancamentos' ? `${d.antes} → ${d.agora}` : `${esc(reais(d.antes))} → ${esc(reais(d.agora))}`}`).join(' · ')}.
      O dono reabriu o mês e mexeu. Confira antes de entregar de novo.</div></div>`);
  }
  const arquivos = [];
  if (escopos.includes('pacote')) {
    arquivos.push(`<a class="bt2" href="${base}/lancamentos?sistema=dominio&${q}">Domínio (.txt)</a>`,
      `<a class="bt2" href="${base}/lancamentos?sistema=alterdata&${q}">Alterdata (.txt)</a>`,
      `<a class="bt2" href="${base}/lancamentos?sistema=generico&${q}">Questor, Contmatic e outros (.csv)</a>`);
  }
  if (escopos.includes('fiscal')) arquivos.push(`<a class="bt2" href="${base}/fiscal.zip?${q}">Notas fiscais e conferência (.zip)</a>`);
  if (arquivos.length) {
    partes.push(`<section class="cx"><h2 style="margin-top:0">Arquivos para o seu sistema</h2>
      <div class="pc-barra">${arquivos.join('')}</div>
      ${escopos.includes('pacote') ? `<div class="dica">Os lançamentos do mês com conta débito e crédito, no plano de contas desta empresa. No Domínio: Utilitários &gt; Importação &gt; Importação Padrão &gt; "Leiaute Domínio Sistemas com Separador". Na Alterdata: Lançamentos &gt; Importação Financeira &gt; "Importação Personalizada - Texto".</div>` : ''}
      ${escopos.includes('pacote') && contasNaoNumericas.length ? `<div class="dica" style="color:#8A5A00;margin-top:6px">O Domínio importa pela conta reduzida (só números). Este plano ainda tem ${contasNaoNumericas.length} conta(s) como ${esc(contasNaoNumericas.slice(0, 3).join(', '))}${escopos.includes('mapa') ? `: troque em <a href="${base}/mapa?${q}">Plano de contas</a>` : ''}.</div>` : ''}
      ${escopos.includes('fiscal') ? '<div class="dica" style="margin-top:6px">O ZIP fiscal traz os XML de saída e de entrada e uma conferência: falha na numeração, contingência não transmitida, notas denegadas e vendas sem nota.</div>' : ''}
    </section>`);
  }
  const abertos = pedidos.filter((p) => p.estado === 'aberto' || p.estado === 'respondido');
  const resolvidos = pedidos.filter((p) => p.estado === 'resolvido').slice(0, 5);
  const linhaPedido = (p) => `<div class="pc-par"><div style="flex:1;min-width:240px"><b>${esc(p.texto)}</b>
      <div class="dica">${esc(ESTADO_PEDIDO[p.estado] ?? p.estado)} · pedido por ${esc(p.usuario_nome)} em ${esc(horaBR(p.criado_em))}${p.mes ? ` · mês ${esc(p.mes)}` : ''}${p.prazo ? ` · prazo ${esc(dataBR(p.prazo))}` : ''}${p.visto_em ? ` · visto pela empresa em ${esc(horaBR(p.visto_em))}` : ' · a empresa ainda não viu'}</div>
      ${p.resposta ? `<div style="margin-top:4px;font-size:13.5px"><span class="dica">Resposta (${esc(horaBR(p.respondido_em))}):</span> ${esc(p.resposta)}</div>` : ''}</div>
      ${p.estado === 'aberto' || p.estado === 'respondido' ? `<div class="pc-acoes"><form method="post" action="${base}/pedidos/resolver" style="margin:0">${campoForm(form)}<input type="hidden" name="pedido" value="${esc(p.id)}"><input type="hidden" name="mes" value="${esc(mes)}"><button class="bt2" type="submit">Resolvido</button></form>
        <form method="post" action="${base}/pedidos/resolver" style="margin:0">${campoForm(form)}<input type="hidden" name="pedido" value="${esc(p.id)}"><input type="hidden" name="acao" value="cancelar"><input type="hidden" name="mes" value="${esc(mes)}"><button class="bt2" type="submit">Cancelar</button></form></div>` : ''}</div>`;
  partes.push(`<section class="cx" id="pedidos"><h2 style="margin-top:0">Pedidos de documento</h2>
    <div class="dica">Peça à empresa o que falta (nota, extrato, explicação). Ela vê em <i>Contador e impostos</i>, responde ali, e você vê quando ela abriu. No lugar do WhatsApp.</div>
    ${alerta(erroPedido)}
    <form method="post" action="${base}/pedidos" style="margin-top:8px">${campoForm(form)}<input type="hidden" name="mes" value="${esc(mes)}">
      <label>O que você precisa<input name="texto" maxlength="1000" required placeholder="Ex.: a nota da despesa de R$ 1.250,00 do dia 12 (Aluguel)"></label>
      <label style="max-width:220px">Prazo (opcional)<input name="prazo" type="date"></label>
      <button class="bt" type="submit">Pedir à empresa</button></form>
    ${abertos.length ? `<h3 style="margin:14px 0 4px;font-size:15px">Em aberto (${abertos.length})</h3>${abertos.map(linhaPedido).join('')}` : ''}
    ${resolvidos.length ? `<h3 style="margin:14px 0 4px;font-size:15px">Resolvidos recentes</h3>${resolvidos.map(linhaPedido).join('')}` : ''}
  </section>`);
  return partes.join('');
}

/** GET /escritorio/equipe (só o admin). */
export function paginaEquipeEscritorio({ u, form, equipe = [], convites = [], link = null, erros = {}, aviso: av = null, erro = null, nonce = null } = {}) {
  const perfis = { admin: 'Administrador', contador: 'Contador', auxiliar: 'Auxiliar (só as empresas atribuídas)' };
  const opcoes = (atual) => Object.entries(perfis).map(([k, r]) => `<option value="${k}"${k === atual ? ' selected' : ''}>${esc(r)}</option>`).join('');
  const linhas = equipe.map((p) => {
    const eu = p.id === u.id;
    const situacao = !p.ativo ? 'desativado' : !p.tem_senha ? 'esperando criar a senha' : !p.mfa ? 'sem o app ativado' : `último acesso ${horaBR(p.ultimo_acesso_em)}`;
    return `<div class="pc-par"><div style="flex:1;min-width:220px"><b>${esc(p.nome)}</b>${eu ? ' <span class="dica">(você)</span>' : ''}<div class="dica">${esc(p.email)} · ${esc(perfis[p.perfil] ?? p.perfil)} · ${esc(situacao)}${p.perfil === 'auxiliar' ? ` · ${p.empresas} empresa(s) atribuída(s)` : ''}</div></div>
      ${eu ? '' : `<div class="pc-acoes">
        <form method="post" action="/escritorio/equipe/${esc(p.id)}/mudar" style="margin:0;flex-direction:row;gap:6px">${campoForm(form)}<select name="perfil" style="height:36px">${opcoes(p.perfil)}</select><button class="bt2" type="submit">Trocar perfil</button></form>
        ${p.ativo ? `<form method="post" action="/escritorio/equipe/${esc(p.id)}/zerar" style="margin:0">${campoForm(form)}<button class="bt2" type="submit">Zerar senha e app</button></form>` : ''}
        <form method="post" action="/escritorio/equipe/${esc(p.id)}/mudar" style="margin:0">${campoForm(form)}<input type="hidden" name="ativo" value="${p.ativo ? 'nao' : 'sim'}"><button class="bt2" type="submit">${p.ativo ? 'Desativar' : 'Reativar'}</button></form></div>`}</div>`;
  }).join('');
  return pagina('Equipe · escritório', `${barra(u, form)}
<h1 style="margin:4px 0 10px;font-size:22px">Equipe do escritório</h1>
${aviso(av)}${alerta(erro)}
${link ? `<section class="cx" role="status"><h2 style="margin-top:0">Link para ${esc(link.para)}</h2>
  <div class="dica">Entregue este link à pessoa (e-mail, mensagem). Vale por 7 dias e uma vez só. Ela cria a senha e, em seguida, ativa o app autenticador. <b>O link não aparece de novo.</b></div>
  <div class="seg" style="margin-top:8px;text-align:left">${esc(link.url)}</div></section>` : ''}
<section class="cx"><h2 style="margin-top:0">Pessoas</h2>${linhas || '<div class="dica">Só você por enquanto.</div>'}
  <div class="dica" style="margin-top:8px">Zerar apaga a senha, o app e os códigos de recuperação da pessoa e encerra as sessões dela; você recebe um link para ela recomeçar. Ninguém zera o próprio acesso.</div></section>
<section class="cx"><h2 style="margin-top:0">Convidar alguém</h2>
  <form method="post" action="/escritorio/equipe/convidar">${campoForm(form)}
    <label>E-mail (vira o login)<input name="email" type="email" maxlength="120" required>${campoErro(erros, 'email')}</label>
    <label>Perfil<select name="perfil">${opcoes('contador')}</select>${campoErro(erros, 'perfil')}</label>
    <button class="bt" type="submit">Gerar o link de convite</button></form>
  ${convites.length ? `<div class="dica" style="margin-top:10px">Links ainda abertos: ${convites.map((c) => `${esc(c.alvo ? `recomeço de ${c.alvo}` : c.email)} (até ${esc(dataBR(c.expira_em))})`).join('; ')}.</div>` : ''}
</section>`, nonce, true);
}

/** GET/POST /escritorio/acesso/<token>: criar a senha pelo link do administrador. */
export function paginaAcessoColaborador({ dados = null, token = '', erros = {}, nonce = null } = {}) {
  if (!dados) {
    return pagina('Link inválido · escritório', `<section class="cx"><h1 style="margin:0 0 6px;font-size:22px">Este link não vale mais</h1>
      <div class="dica">Ele já foi usado ou passou de 7 dias. Peça um novo ao administrador do seu escritório.</div></section>`, nonce);
  }
  return pagina('Criar acesso · escritório', `<section class="cx">
  <div class="sub">${esc(dados.escritorio)} · ambiente do contador</div>
  <h1 style="margin:4px 0 6px;font-size:22px">${dados.recomeco ? 'Crie uma senha nova' : 'Crie o seu acesso'}</h1>
  <div class="dica" style="margin-bottom:12px">Login: <b>${esc(dados.email)}</b>. Depois da senha, você ativa o app autenticador (obrigatório).</div>
  ${alerta(erros._)}
  <form method="post" action="/escritorio/acesso/${esc(token)}">
    ${dados.recomeco ? '' : `<label>Seu nome<input name="nome" maxlength="120" autocomplete="name" required>${campoErro(erros, 'nome')}</label>`}
    <label>Senha<input name="senha" type="password" autocomplete="new-password" maxlength="200" required>${campoErro(erros, 'senha')}</label>
    <label>Repita a senha<input name="confirma" type="password" autocomplete="new-password" maxlength="200" required>${campoErro(erros, 'confirma')}</label>
    <button class="bt" type="submit">Continuar</button>
  </form>
</section>`, nonce);
}
