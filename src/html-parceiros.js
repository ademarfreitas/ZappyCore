/**
 * As telas do programa de parceiros (parceiros.js):
 *
 *   · console: a lista de parceiros, o cadastro e a ficha (clientes, comissões,
 *     "marcar como paga", link do painel);
 *   · o painel do parceiro (/parceiro/<código>): clientes, situação de cada um,
 *     comissão do mês, a pagar e paga — só leitura;
 *   · a página da empresa (/empresa/parceiro): quem a trouxe e a permissão de
 *     o parceiro contador ver o Contador e impostos.
 *
 * O nome do programa vem de NOME_PROGRAMA: nenhum texto daqui o escreve.
 */
import { esc, moldura, topo } from './html.js';
import { paginaDoConsole } from './html-admin.js';
import { NOME_PROGRAMA, TIPOS_DE_PARCEIRO, PERCENTUAL_PADRAO, MESES_PADRAO } from './parceiros.js';
import { documentoBonito } from './empresa.js';
import { bonito as telefoneBonito } from './telefone.js';
import { navEmpresa, ESTILO_EMP } from './html-empresa.js';
import { REGIMES } from './contabil/regras.js';
import { SITUACOES, FILTROS } from './contabil/escritorio.js';

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const data = (iso) => (iso ? `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}/${String(iso).slice(0, 4)}` : '—');
const dataDe = (d) => (d ? data(new Date(d).toISOString()) : '—');
const num = (v) => Number(v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const td = (rot, v, cls = '') => `<td data-r="${esc(rot)}"${cls ? ` class="${cls}"` : ''}>${v}</td>`;
const nomeDoMes = (mes) => new Date(`${mes}-15T12:00:00Z`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

const ESTILO = `
.pc-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.pc-kpi{background:#fff;border:1px solid var(--borda);border-radius:12px;padding:14px 16px}
.pc-kpi .r{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--fraco)}
.pc-kpi .v{font-size:22px;font-weight:700;margin-top:6px;font-variant-numeric:tabular-nums}
.pc-kpi .s{font-size:12px;color:var(--fraco);margin-top:4px}
.pc-t{width:100%;border-collapse:collapse;font-size:13.5px}
.pc-t th{text-align:left;font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--fraco);padding:8px 10px;border-bottom:1px solid var(--borda)}
.pc-t td{padding:9px 10px;border-bottom:1px solid var(--linha,#EEF1F5);vertical-align:top}
.pc-t .d{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.pc-t .neg{color:#A8380A}
.pc-link{font:13px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:#F3F6FA;border:1px solid var(--borda);border-radius:8px;padding:8px 10px;word-break:break-all}
.pc-rolar{overflow-x:auto}
@media(max-width:800px){.pc-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}
  .pc-t thead{display:none}.pc-t tr{display:block;border-bottom:1px solid var(--borda);padding:6px 0}
  .pc-t td{display:flex;justify-content:space-between;gap:12px;border:0;padding:4px 2px}
  .pc-t td::before{content:attr(data-r);color:var(--fraco);font-size:12px}}
`;
const kpi = (r, v, s = '') => `<div class="pc-kpi"><div class="r">${esc(r)}</div><div class="v">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;

function tabelaDeClientes(x, { comAcesso = false, base = '' } = {}) {
  if (!x.clientes.length) return '<div class="sub">Nenhum cliente ainda. Quando alguém assinar pelo link, aparece aqui.</div>';
  const linhas = x.clientes.map((c) => {
    const janela = `${num(c.meses_usados)} de ${x.parceiro.meses} meses${c.janelaAcabou ? ' · comissão encerrada' : ''}`;
    const acesso = comAcesso && x.parceiro.tipo === 'contador'
      ? (c.parceiro_ve_contador
        ? `<form method="post" action="${esc(base)}/contador/${esc(c.id)}" style="margin:0"><button class="bt2" type="submit">Abrir como contador</button></form>`
        : '<span class="sub">sem permissão da empresa</span>')
      : '';
    return `<tr>${td('Empresa', `<b>${esc(c.empresa ?? '—')}</b>`)}${td('Desde', dataDe(c.parceiro_desde))}${td('Situação', esc(c.situacao))}
      ${td('Plano', esc(c.planoNome ?? '—'))}${td('Comissão', esc(janela))}${td('Rendeu', reais(c.rendeu), 'd')}${comAcesso ? td('Contador', acesso) : ''}</tr>`;
  }).join('');
  return `<div class="pc-rolar"><table class="pc-t"><thead><tr><th>Empresa</th><th>Desde</th><th>Situação</th><th>Plano</th><th>Comissão</th><th class="d">Rendeu</th>${comAcesso ? '<th>Contador</th>' : ''}</tr></thead><tbody>${linhas}</tbody></table></div>`;
}

function tabelaDeComissoes(x) {
  if (!x.linhas.length) return '<div class="sub">Nenhuma comissão ainda.</div>';
  const linhas = x.linhas.map((l) => `<tr>${td('Dia', data(l.competencia))}${td('Empresa', esc(l.empresa ?? '—'))}
    ${td('O quê', l.tipo === 'estorno' ? 'Estorno do pagamento (desconta)' : `${num(l.percentual)}% de ${reais(l.base)}`)}
    ${td('Valor', `<span class="${l.valor < 0 ? 'neg' : ''}">${reais(l.valor)}</span>`, 'd')}
    ${td('Situação', l.status === 'paga' ? `paga em ${dataDe(l.paga_em)}` : 'a pagar')}</tr>`).join('');
  return `<div class="pc-rolar"><table class="pc-t"><thead><tr><th>Dia</th><th>Empresa</th><th>O quê</th><th class="d">Valor</th><th>Situação</th></tr></thead><tbody>${linhas}</tbody></table></div>`;
}

function kpisDoParceiro(x) {
  return `<section class="pc-kpis">
    ${kpi('Clientes', String(x.clientes.length), `${x.pagantes} pagando`)}
    ${kpi(`Comissão de ${nomeDoMes(x.mes)}`, reais(x.doMes))}
    ${kpi('A pagar', reais(x.aPagar), x.aPagar < 0 ? 'estornos descontam da próxima comissão' : 'vai para a sua chave Pix')}
    ${kpi('Já pago', reais(x.paga))}
  </section>`;
}

// ------------------------------------------------------------------ painel do parceiro

export function paginaPainelDoParceiro({ x, base, link, nonce = null, porSessao = false, aviso = null }) {
  const p = x.parceiro;
  const sair = porSessao ? `<form method="post" action="/parceiro/sair" style="margin:0"><button class="bt2" type="submit">Sair</button></form>` : '';
  const criarAcesso = porSessao ? '' : `<section class="cx" style="border-color:#E3C66B;background:#FFFBEA"><h2 style="margin-top:0">Crie o seu acesso com e-mail e senha</h2>
    <div class="dica">Mais seguro que este link: você entra com e-mail e senha, e cada entrada pede um código que chega no seu WhatsApp. Depois de criar, este link deixa de abrir o painel.</div>
    <a class="bt" style="margin-top:10px" href="${esc(base)}/acesso">Criar meu acesso</a></section>`;
  const corpo = `<style>${ESTILO}</style>
<main class="env" style="display:flex;flex-direction:column;gap:16px;padding-top:28px">
  <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start"><div><div class="sub">${esc(NOME_PROGRAMA)} · painel do parceiro</div>
    <h1 style="margin:4px 0 0;font-size:24px">${esc(p.nome)}</h1>
    <div class="sub">${esc(TIPOS_DE_PARCEIRO[p.tipo])} · ${esc(num(p.percentual))}% de cada mensalidade paga, nos primeiros ${p.meses} meses de cada cliente</div></div>${sair}</div>
  ${aviso ? `<div class="tudo-ok" role="status">${esc(aviso)}</div>` : ''}
  ${criarAcesso}
  ${kpisDoParceiro(x)}
  <section class="cx"><h2 style="margin-top:0">Seu link</h2>
    <div class="pc-link">${esc(link)}</div>
    <div class="dica" style="margin-top:8px">Quem assinar o Zappy Core por este link fica ligado a você. Seu código: <b>${esc(p.codigo)}</b>.</div></section>
  ${p.tipo === 'contador' ? `<section class="cx"><h2 style="margin-top:0">Painel do contador</h2>
    <div class="dica">Todas as empresas que você atende num lugar só: o que falta em cada uma, quais estão prontas para fechar, e os pacotes do mês de todas num ZIP. Entram as que vieram pelo seu link e deram a permissão, e as que conectaram o seu código <b>${esc(p.codigo)}</b> em Contador e impostos.</div>
    <a class="bt" style="margin-top:10px" href="${esc(base)}/carteira">Abrir o painel do contador</a></section>` : ''}
  <section class="cx"><h2 style="margin-top:0">Clientes</h2>${tabelaDeClientes(x, { comAcesso: true, base })}
    ${p.tipo === 'contador' ? '<div class="dica" style="margin-top:8px">"Abrir como contador" mostra o Contador e impostos da empresa (só leitura). A empresa liga e desliga essa permissão em Minha Empresa.</div>' : ''}</section>
  <section class="cx"><h2 style="margin-top:0">Comissões</h2>${tabelaDeComissoes(x)}</section>
  <p class="dica">${porSessao ? 'Você entrou com e-mail, senha e o código do WhatsApp. A sessão dura 12 horas; use "Sair" num computador que não é seu.' : 'Este link é pessoal: não compartilhe. Se ele vazar, peça um novo à equipe do Zappy Core.'}</p>
</main>`;
  return moldura(`${NOME_PROGRAMA} · ${p.nome}`, corpo, nonce);
}

// ------------------------------------------------------------------ login do parceiro (parceiro-acesso.js)

const ESTILO_ACESSO = `
.pa{max-width:420px;margin:48px auto;padding:0 16px}
.pa form{display:flex;flex-direction:column;gap:12px}
.pa label{display:flex;flex-direction:column;gap:4px;font-size:13px}
.pa input{height:42px;border:1px solid var(--borda);border-radius:8px;padding:0 12px;font-size:15px}
.pa .erro{color:#A8380A;font-size:12.5px}
`;
const campoErro = (erros, k) => (erros?.[k] ? `<span class="erro">${esc(erros[k])}</span>` : '');

/** /parceiro/entrar: e-mail e senha (o código do WhatsApp vem depois, sempre). */
export function paginaEntrarParceiro({ erro = null, valor = '', nonce = null } = {}) {
  const corpo = `<style>${ESTILO_ACESSO}</style>
<main class="pa"><section class="cx">
  <div class="sub">${esc(NOME_PROGRAMA)} · contadores e parceiros</div>
  <h1 style="margin:4px 0 14px;font-size:22px">Entrar</h1>
  ${erro ? `<div class="alerta-f urgente" role="alert" style="margin-bottom:12px">${esc(erro)}</div>` : ''}
  <form method="post" action="/parceiro/entrar">
    <label>E-mail<input name="email" type="email" autocomplete="username" maxlength="120" value="${esc(valor)}" required autofocus></label>
    <label>Senha<input name="senha" type="password" autocomplete="current-password" maxlength="200" required></label>
    <button class="bt" type="submit">Continuar</button>
  </form>
  <p class="dica" style="margin-top:12px">Depois da senha, mandamos um código no seu WhatsApp. Esqueceu a senha? Peça à equipe do Zappy Core um link novo do painel.</p>
</section></main>`;
  return moldura('Entrar · parceiros', corpo, nonce);
}

/** /parceiro/<link>/acesso: criar a senha (vale só depois do código no WhatsApp). */
export function paginaCriarAcessoDoParceiro({ p, base, erros = {}, valores = {}, nonce = null }) {
  const corpo = `<style>${ESTILO_ACESSO}</style>
<main class="pa"><section class="cx">
  <div class="sub">${esc(NOME_PROGRAMA)} · ${esc(p.nome)}</div>
  <h1 style="margin:4px 0 6px;font-size:22px">Criar o seu acesso</h1>
  <div class="dica" style="margin-bottom:12px">O e-mail vira o seu login. Para confirmar, mandamos um código no WhatsApp${p.telefone ? ` terminado em <b>${esc(String(p.telefone).replace(/\D/g, '').slice(-4))}</b>` : ''}.</div>
  ${erros._ ? `<div class="alerta-f urgente" role="alert" style="margin-bottom:12px">${esc(erros._)}</div>` : ''}
  <form method="post" action="${esc(base)}/acesso">
    <label>E-mail<input name="email" type="email" autocomplete="username" maxlength="120" value="${esc(valores.email ?? '')}" required>${campoErro(erros, 'email')}</label>
    <label>Senha<input name="senha" type="password" autocomplete="new-password" maxlength="200" required>${campoErro(erros, 'senha')}</label>
    <label>Repita a senha<input name="confirma" type="password" autocomplete="new-password" maxlength="200" required>${campoErro(erros, 'confirma')}</label>
    <button class="bt" type="submit">Mandar o código</button>
  </form>
  <p class="dica" style="margin-top:12px"><a href="${esc(base)}">Voltar ao painel</a></p>
</section></main>`;
  return moldura('Criar acesso · parceiros', corpo, nonce);
}

// ------------------------------------------------------------------ painel do contador (contabil/escritorio.js)

const COR_SITUACAO = { pendente: '#A8380A', pronto: '#0B6B3A', aberto: '#5B6576', fechado: '#1F3A5F', erro: '#A8380A' };
const etiqueta = (s) => `<span class="pc-et" style="color:${COR_SITUACAO[s] ?? '#5B6576'};border-color:currentColor">${esc(SITUACOES[s]?.rotulo ?? s)}</span>`;

/** Os últimos 13 meses, do mais novo para o mais velho (o mês corrente incluído). */
function mesesParaEscolher(hoje) {
  const [a, m] = String(hoje).slice(0, 7).split('-').map(Number);
  return Array.from({ length: 13 }, (_, i) => {
    const d = new Date(Date.UTC(a, m - 1 - i, 15));
    return d.toISOString().slice(0, 7);
  });
}

function tabelaDaCarteira(linhas, { base, chave }) {
  if (!linhas.length) return '<div class="sub">Nenhuma empresa aqui.</div>';
  const corpo = linhas.map((l) => {
    const falta = l.falta ?? [];
    const lista = falta.length
      ? `<ul class="pc-falta">${falta.slice(0, 3).map((x) => `<li>${esc(x)}</li>`).join('')}${falta.length > 3 ? `<li class="sub">e mais ${falta.length - 3}</li>` : ''}</ul>`
      : '<span class="sub">nada</span>';
    const acoes = `<div class="pc-acoes"><form method="post" action="${esc(base)}/contador/${esc(l.id)}" style="margin:0"><button class="bt2" type="submit">Abrir</button></form>
      <a class="bt2" href="${esc(base)}/carteira/${esc(l.id)}/pacote.zip?mes=${esc(chave)}">Pacote</a></div>`;
    return `<tr>${td('Empresa', `<b>${esc(l.empresa)}</b>${l.cnpj ? `<div class="sub">${esc(documentoBonito(l.cnpj) ?? l.cnpj)}</div>` : ''}${l.origem === 'conectou' ? '' : '<div class="sub">veio pelo seu link</div>'}`)}
      ${td('Regime', esc(REGIMES[l.regime] ?? '—'))}${td('Situação', etiqueta(l.situacao))}
      ${td('Receita', l.receita === undefined ? '—' : reais(l.receita), 'd')}${td('DAS estimado', l.das === null || l.das === undefined ? '—' : reais(l.das), 'd')}
      ${td('O que falta', lista)}${td('', acoes)}</tr>`;
  }).join('');
  return `<div class="pc-rolar"><table class="pc-t"><thead><tr><th>Empresa</th><th>Regime</th><th>Situação</th><th class="d">Receita</th><th class="d">DAS estimado</th><th>O que falta</th><th></th></tr></thead><tbody>${corpo}</tbody></table></div>`;
}

/**
 * O painel do contador: todas as empresas clientes do escritório no mês
 * escolhido. Só leitura, menos "fechar as prontas" (o link é o segredo, como
 * no /c/…; a rota confere a origem).
 */
export function paginaCarteira({ p, chave, hoje, linhas, ver = 'todas', conta, base, aviso = null, erro = null, nonce = null }) {
  const terminou = chave < String(hoje).slice(0, 7);
  const filtros = Object.entries(FILTROS).map(([k, rot]) => {
    const n = k === 'todas' ? conta.total : k === 'pendentes' ? conta.pendente + conta.erro : k === 'prontas' ? conta.pronto : conta.fechado;
    return `<a class="pc-filtro${k === ver ? ' on' : ''}" href="${esc(base)}/carteira?mes=${esc(chave)}${k === 'todas' ? '' : `&ver=${k}`}">${esc(rot)} (${n})</a>`;
  }).join('');
  const meses = mesesParaEscolher(hoje).map((m) => `<option value="${m}"${m === chave ? ' selected' : ''}>${esc(nomeDoMes(m))}</option>`).join('');
  const corpo = `<style>${ESTILO}
.pc-et{display:inline-block;border:1px solid;border-radius:999px;padding:2px 9px;font-size:12px;font-weight:600;white-space:nowrap}
.pc-falta{margin:0;padding-left:16px;font-size:12.5px}.pc-acoes{display:flex;gap:6px;flex-wrap:wrap}
.pc-filtros{display:flex;gap:8px;flex-wrap:wrap}.pc-filtro{border:1px solid var(--borda);border-radius:999px;padding:5px 12px;font-size:13px;background:#fff}
.pc-filtro.on{background:var(--marinho);color:#fff;border-color:var(--marinho)}
.pc-barra{display:flex;gap:10px;flex-wrap:wrap;align-items:center}</style>
<main class="env" style="display:flex;flex-direction:column;gap:16px;padding-top:28px">
  <div><div class="sub">Painel do contador · <a href="${esc(base)}">voltar ao painel do parceiro</a></div>
    <h1 style="margin:4px 0 0;font-size:24px">${esc(p.nome)}</h1>
    <div class="sub">Todas as empresas que você atende no Zappy Core, mês a mês.</div></div>
  ${aviso ? `<div class="tudo-ok" role="status">${esc(aviso)}</div>` : ''}
  ${erro ? `<div class="alerta-f urgente" role="alert">${esc(erro)}</div>` : ''}
  <form method="get" action="${esc(base)}/carteira" class="pc-barra"><label class="sub" for="mes">Mês</label>
    <select id="mes" name="mes">${meses}</select>${ver !== 'todas' ? `<input type="hidden" name="ver" value="${esc(ver)}">` : ''}<button class="bt2" type="submit">Ver</button></form>
  <section class="pc-kpis">
    ${kpi('Empresas', String(conta.total), `receita somada ${reais(conta.receita)}`)}
    ${kpi('Falta resolver', String(conta.pendente + conta.erro))}
    ${kpi('Prontas para fechar', String(conta.pronto))}
    ${kpi('Fechadas', String(conta.fechado))}
  </section>
  <div class="pc-barra">
    <a class="bt" href="${esc(base)}/carteira/pacotes.zip?mes=${esc(chave)}">Baixar os pacotes de todas (ZIP)</a>
    ${terminou && conta.pronto ? `<form method="post" action="${esc(base)}/carteira/fechar" style="margin:0"><input type="hidden" name="mes" value="${esc(chave)}"><button class="bt2" type="submit">Fechar ${esc(nomeDoMes(chave))} das ${conta.pronto} prontas</button></form>` : ''}
  </div>
  <div class="pc-filtros">${filtros}</div>
  <section class="cx">${tabelaDaCarteira(linhas, { base, chave })}</section>
  <p class="dica">"Pronta para fechar": o mês terminou, não há conta vencida sem baixa, extrato sem conciliar nem caixa aberto, e nenhuma venda sem natureza ou para CNPJ sem nota. Fechar trava os lançamentos do mês; só o dono reabre. "Abrir" mostra o Contador e impostos da empresa, como no link do contador. Os impostos são estimativa de referência; a apuração oficial é sua.</p>
  <p class="dica">A empresa conecta o seu escritório em Contador e impostos com o seu código <b>${esc(p.codigo)}</b>, e desconecta quando quiser. Este link é pessoal: não compartilhe.</p>
</main>`;
  return moldura(`Painel do contador · ${p.nome}`, corpo, nonce);
}

// ------------------------------------------------------------------ página da empresa

export function paginaParceiroDaEmpresa({ dono, plano, p, form, nonce = null, aviso = null }) {
  const corpo = `${topo(dono, 'empresa', '', plano)}
<style>${ESTILO_EMP}</style>
<main class="env" style="display:flex;flex-direction:column;gap:16px">
  <h1 style="margin:0">Minha Empresa</h1>
  ${navEmpresa('parceiro')}
  <h2 style="margin:0">Parceiro ${esc(NOME_PROGRAMA)}</h2>
  ${aviso ? `<div class="tudo-ok" role="status">${esc(aviso)}</div>` : ''}
  ${p ? `<section class="cx">
    <div style="font-size:16px;font-weight:600">${esc(p.nome)}</div>
    <div class="dica">${esc(TIPOS_DE_PARCEIRO[p.tipo])}${p.email ? ` · ${esc(p.email)}` : ''}${p.telefone ? ` · ${esc(telefoneBonito(p.telefone) ?? p.telefone)}` : ''} · trouxe a sua empresa em ${dataDe(p.parceiro_desde)}</div>
    ${p.tipo === 'contador' ? `<form method="post" action="/empresa/parceiro" style="margin-top:14px">
      <input type="hidden" name="form" value="${esc(form)}">
      <label style="display:flex;gap:10px;align-items:flex-start;font-size:14px"><input type="checkbox" name="contador" value="sim"${p.parceiro_ve_contador ? ' checked' : ''} style="margin-top:3px">
        <span>Deixar ${esc(p.nome)} ver o <b>Contador e impostos</b> da empresa (receitas, despesas, pacote do mês) — só leitura, sem mudar nada.</span></label>
      <button class="bt" type="submit" style="margin-top:12px">Salvar</button></form>
      <div class="dica" style="margin-top:8px">Desligar corta na hora os acessos que ele abriu.</div>` : ''}
  </section>` : '<section class="cx"><div class="dica">Sua empresa não chegou pelo link de um parceiro.</div></section>'}
</main>`;
  return moldura(`Parceiro · ${dono?.negocio ?? dono?.nome ?? ''}`, corpo, nonce);
}

// ------------------------------------------------------------------ console

function formularioDoParceiro(acao, v = {}, erros = {}, form = '', { novo = true } = {}) {
  const campo = (nome, rot, extra = '') => `<label>${esc(rot)}<input name="${nome}" value="${esc(v[nome] ?? '')}" ${extra}>${erros[nome] ? `<span class="e">${esc(erros[nome])}</span>` : ''}</label>`;
  return `<form class="form-l" method="post" action="${esc(acao)}">
    <input type="hidden" name="form" value="${esc(form)}">
    ${campo('nome', 'Nome', 'required maxlength="120"')}
    ${novo ? campo('documento', 'CPF ou CNPJ', 'required maxlength="20"') : `<label>CPF ou CNPJ<input value="${esc(documentoBonito(v.documento) ?? '')}" disabled></label>`}
    <label>Tipo<select name="tipo">${Object.entries(TIPOS_DE_PARCEIRO).map(([k, n]) => `<option value="${k}"${v.tipo === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>${erros.tipo ? `<span class="e">${esc(erros.tipo)}</span>` : ''}</label>
    ${campo('email', 'E-mail', 'type="email" maxlength="120"')}
    ${campo('telefone', 'Telefone', 'maxlength="20"')}
    ${campo('chave_pix', 'Chave Pix', 'required maxlength="140"')}
    ${campo('percentual', 'Comissão (%)', `inputmode="decimal" placeholder="${PERCENTUAL_PADRAO}"`)}
    ${campo('meses', 'Por quantos meses', `inputmode="numeric" placeholder="${MESES_PADRAO}"`)}
    ${novo ? '' : `<label>Situação<select name="ativo"><option value="sim"${v.ativo !== false ? ' selected' : ''}>Ativo</option><option value="nao"${v.ativo === false ? ' selected' : ''}>Desativado (não ganha cliente novo)</option></select></label>`}
    ${campo('observacao', 'Observação', 'maxlength="500"')}
    <button type="submit">${novo ? 'Cadastrar parceiro' : 'Salvar'}</button>
  </form>`;
}

export function paginaParceirosNoConsole({ admin, lista, form, nonce, erros = {}, valores = {}, aviso = null }) {
  const linhas = lista.map((p) => `<tr>${td('Parceiro', `<a href="/admin/parceiros/${esc(p.id)}"><b>${esc(p.nome)}</b></a>${p.ativo ? '' : ' <span class="sub">(desativado)</span>'}`)}
    ${td('Tipo', esc(TIPOS_DE_PARCEIRO[p.tipo]))}${td('Código', esc(p.codigo))}${td('Regra', `${num(p.percentual)}% · ${p.meses} meses`)}
    ${td('Clientes', String(p.clientes), 'd')}${td('A pagar', reais(p.a_pagar), 'd')}${td('Pago', reais(p.paga), 'd')}</tr>`).join('');
  const corpo = `<style>${ESTILO}</style><main class="adm">
    <div class="cab"><div><h1>${esc(NOME_PROGRAMA)}</h1><div class="sub">Programa de parceiros: contadores, consultores e agências que trazem clientes. Separado da indicação de 30 dias.</div></div></div>
    ${aviso ? `<div class="ok-l" style="margin:0">${esc(aviso)}</div>` : ''}
    <section class="painel"><h2>Parceiros</h2>${lista.length ? `<div class="pc-rolar"><table class="pc-t"><thead><tr><th>Parceiro</th><th>Tipo</th><th>Código</th><th>Regra</th><th class="d">Clientes</th><th class="d">A pagar</th><th class="d">Pago</th></tr></thead><tbody>${linhas}</tbody></table></div>` : '<div class="vazio">Nenhum parceiro ainda.</div>'}</section>
    <section class="painel"><h2>Cadastrar parceiro</h2>${formularioDoParceiro('/admin/parceiros', valores, erros, form)}</section>
  </main>`;
  return paginaDoConsole(NOME_PROGRAMA, corpo, { admin, ativo: 'parceiros', form, nonce });
}

export function paginaParceiroNoConsole({ admin, x, form, nonce, link, novoPainel = null, erros = {}, aviso = null, valores = null }) {
  const p = x.parceiro;
  const corpo = `<style>${ESTILO}</style><main class="adm">
    <div><a href="/admin/parceiros" style="font-size:13px">← ${esc(NOME_PROGRAMA)}</a>
      <div class="cab" style="margin-top:6px"><div><h1>${esc(p.nome)}</h1>
        <div class="sub">${esc(TIPOS_DE_PARCEIRO[p.tipo])} · ${esc(documentoBonito(p.documento) ?? '')} · Pix ${esc(p.chave_pix ?? '—')} · código ${esc(p.codigo)}${p.ativo ? '' : ' · desativado'}</div></div></div></div>
    ${aviso ? `<div class="ok-l" style="margin:0">${esc(aviso)}</div>` : ''}
    ${kpisDoParceiro(x)}
    <div class="duas">
      <section class="painel"><h2>Link de cadastro</h2><div class="pc-link">${esc(link)}</div>
        <div class="sub" style="margin-top:6px">Quem assina por ele fica ligado a este parceiro.</div></section>
      <section class="painel"><h2>Painel do parceiro</h2>
        ${novoPainel ? `<div class="pc-link">${esc(novoPainel)}</div><div class="sub" style="margin-top:6px">Copie agora: o link aparece só esta vez. O anterior parou de valer.</div>`
          : `<div class="sub">${p.painel_hash ? 'O parceiro já tem um link. Gerar outro corta o anterior.' : 'O parceiro ainda não tem link do painel.'}</div>`}
        <form method="post" action="/admin/parceiros/${esc(p.id)}/painel" style="margin-top:10px"><input type="hidden" name="form" value="${esc(form)}"><button class="bt-x" type="submit">Gerar link do painel</button></form></section>
    </div>
    <section class="painel"><h2>Pagar a comissão</h2>
      <div class="sub">A pagar agora: <b>${reais(x.aPagar)}</b> (já com os estornos descontados). Faça o Pix para ${esc(p.chave_pix ?? '—')} e marque aqui.</div>
      ${x.aPagar > 0 ? `<form method="post" action="/admin/parceiros/${esc(p.id)}/pagar" style="margin-top:10px"><input type="hidden" name="form" value="${esc(form)}"><button class="bt-x" type="submit">Marcar ${reais(x.aPagar)} como pago</button></form>` : ''}</section>
    <section class="painel"><h2>Clientes</h2>${tabelaDeClientes(x)}
      <form class="form-l" method="post" action="/admin/parceiros/${esc(p.id)}/vincular" style="margin-top:12px">
        <input type="hidden" name="form" value="${esc(form)}">
        <label>Vincular empresa (id da ficha)<input name="casa" placeholder="00000000-0000-0000-0000-000000000000" maxlength="36">${erros.casa ? `<span class="e">${esc(erros.casa)}</span>` : ''}</label>
        <button type="submit">Vincular</button></form>
      <div class="sub" style="margin-top:6px">Para empresa que chegou pelo parceiro sem usar o link. Empresa que já tem parceiro não troca.</div></section>
    <section class="painel"><h2>Comissões</h2>${tabelaDeComissoes(x)}</section>
    <section class="painel"><h2>Dados do parceiro</h2>${formularioDoParceiro(`/admin/parceiros/${p.id}`, valores ?? p, erros, form, { novo: false })}</section>
  </main>`;
  return paginaDoConsole(p.nome, corpo, { admin, ativo: 'parceiros', form, nonce });
}
