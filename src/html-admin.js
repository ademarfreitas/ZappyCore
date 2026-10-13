/**
 * Telas do console do Zappy Core (/admin): entrar, definir a senha, visão
 * geral (receita, triagem, ciclo de vida, custos), clientes e a ficha.
 *
 * Desenho de gestão de SaaS: o topo responde "como está o negócio" (receita
 * recorrente, margem, conversão, receita em risco); a triagem responde "o que
 * faço hoje e com quem"; a lista e a ficha respondem "quem é esse cliente".
 */
import { esc, moldura } from './html.js';
import { logotipo } from './marca.js';
import { FASES, FAIXAS, NOMES_DOS_MODULOS, PARAMETROS } from './admin.js';
import { PLANOS, CICLOS } from './planos.js';
import { PERIODOS, GRAOS } from './admin-crescimento.js';
import { graficoArea, graficoBarras, graficoFunil, mapaDeCoortes, tabelaDosDados, CORES } from './graficos.js';

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const reais0 = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
const int = (v) => Number(v ?? 0).toLocaleString('pt-BR');
const data = (iso) => (iso ? `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}/${String(iso).slice(0, 4)}` : '—');
const dataHora = (d) => (d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '—');
const selo = (cls, t) => `<span class="selo ${cls}">${esc(t)}</span>`;
const nomeDoMes = (mes) => new Date(`${mes}-15T12:00:00Z`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const td = (rot, v, cls = '') => `<td data-r="${esc(rot)}"${cls ? ` class="${cls}"` : ''}>${v}</td>`;
const telefoneBonito = (t) => {
  const d = String(t ?? '').replace(/\D/g, '');
  // número de fora do Brasil: +país e o resto, como veio
  if (d && !d.startsWith('55')) return `+${d}`;
  const n = d.slice(2);
  return n.length === 11 ? `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}` : n.length === 10 ? `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}` : t ?? '';
};
const whatsapp = (tel, msg) => `https://wa.me/${String(tel).replace(/\D/g, '')}${msg ? `?text=${encodeURIComponent(msg)}` : ''}`;
const PRIORIDADE = { 1: ['alto', 'Alta'], 2: ['med', 'Média'], 3: ['neutro', 'Baixa'] };
const ACAO = { converter: 'Converter', onboarding: 'Onboarding', renovar: 'Renovar', recuperar: 'Recuperar', recuperar_teste: 'Recuperar teste',
  reengajar: 'Reengajar', margem: 'Margem', upsell: 'Upsell', assinatura: 'Assinatura' };

const ESTILO = `
body{background:#F3F5F9}
.adm-topo{background:#0E1B2E;color:#fff}
.adm-topo .dentro{max-width:1560px;margin:0 auto;padding:12px 20px;display:flex;align-items:center;gap:18px;flex-wrap:wrap}
.adm-topo .marca{display:flex;align-items:center;gap:12px;text-decoration:none}
.adm-topo .marca .area{font-size:13px;font-weight:600;color:rgba(255,255,255,.75);padding-left:12px;border-left:1px solid rgba(255,255,255,.2);letter-spacing:.02em}
.caixa-login .topo-logo{display:flex;align-items:center;gap:10px;margin-bottom:18px}
.caixa-login .logo{color:#0E1B2E}
.caixa-login .logo-nome span{color:#16805C}
.adm-topo nav{display:flex;gap:4px;flex-wrap:wrap}
.adm-topo nav a{color:#C9D4E5;padding:6px 12px;border-radius:8px;font-size:13.5px;text-decoration:none}
.adm-topo nav a.on,.adm-topo nav a:hover{background:#1F3350;color:#fff}
.adm-topo .quem{margin-left:auto;font-size:12.5px;color:#9FB0C8;display:flex;gap:10px;align-items:center}
.adm-topo .quem button{background:none;border:1px solid #3A4E6B;color:#C9D4E5;border-radius:8px;padding:5px 10px;font:inherit;font-size:12.5px;cursor:pointer}
.adm{max-width:1560px;margin:0 auto;padding:22px 20px 60px;display:flex;flex-direction:column;gap:18px}
.adm h1{margin:0;font-size:24px}
.adm h2{margin:0 0 10px;font-size:15.5px}
.adm .sub{color:var(--fraco);font-size:13px;margin-top:3px}
.adm .cab{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap}
.kpis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:12px}
.kpi{background:#fff;border:1px solid var(--borda);border-radius:12px;padding:14px 16px}
.kpi .r{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--fraco)}
.kpi .v{font-size:22px;font-weight:700;margin-top:6px;font-variant-numeric:tabular-nums}
.kpi .s{font-size:12px;color:var(--fraco);margin-top:4px}
.kpi .v.bom{color:#0B5C42}.kpi .v.ruim{color:#A8380A}
.painel{background:#fff;border:1px solid var(--borda);border-radius:12px;padding:16px 18px}
.duas{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:18px}
.tres{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}
.fila{list-style:none;margin:0;padding:0}
.fila li{display:grid;grid-template-columns:78px minmax(0,1fr) auto;gap:12px;align-items:start;padding:11px 0;border-bottom:1px solid var(--linha)}
.fila li:last-child{border-bottom:0}
.fila .empresa{font-weight:600;font-size:14px}
.fila .empresa a{color:var(--tinta)}
.fila .mot{font-size:13px;margin-top:2px}
.fila .ac{font-size:12px;color:var(--fraco);margin-top:2px}
.fila .tipo{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--fraco);margin-top:6px}
.bt-zap{display:inline-flex;align-items:center;gap:6px;background:#0B5C42;color:#fff;border-radius:8px;padding:6px 11px;font-size:12.5px;font-weight:600;text-decoration:none;white-space:nowrap}
.fases{display:flex;flex-direction:column;gap:8px}
.fases a{display:grid;grid-template-columns:130px 1fr 40px;gap:10px;align-items:center;font-size:13px;color:inherit;text-decoration:none}
.barra{height:10px;background:#EDF1F6;border-radius:99px;overflow:hidden}
.barra i{display:block;height:100%;background:#2E5584;border-radius:99px}
.barra i.alto{background:#C4501B}.barra i.med{background:#C89211}.barra i.bom{background:#16805C}.barra i.neutro{background:#8A97AB}
table.adm-t{width:100%;border-collapse:collapse;font-size:13px}
table.adm-t th{text-align:left;font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--fraco);padding:8px 8px;border-bottom:1px solid var(--linha);white-space:nowrap}
table.adm-t th a{color:inherit;text-decoration:none}
table.adm-t td{padding:9px 8px;border-bottom:1px solid var(--linha);vertical-align:top}
table.adm-t td.d,table.adm-t th.d{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
table.adm-t tr:hover td{background:#FAFBFD}
.cli b{display:block}
.cli span{font-size:12px;color:var(--fraco)}
.filtros{display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end}
.filtros label{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--fraco);display:flex;flex-direction:column;gap:4px}
.filtros input,.filtros select{font:inherit;font-size:13.5px;padding:7px 10px;border:1px solid var(--borda);border-radius:8px;background:#fff;min-width:130px}
.filtros button,.bt-a{font:inherit;font-size:13px;font-weight:600;padding:8px 14px;border-radius:8px;border:1px solid #0E1B2E;background:#0E1B2E;color:#fff;cursor:pointer;text-decoration:none;display:inline-flex}
.bt-a.claro{background:#fff;color:#0E1B2E;border-color:var(--borda)}
.saude{display:inline-flex;align-items:center;gap:6px}
.saude .n{font-weight:700;font-variant-numeric:tabular-nums;min-width:22px}
.limites div{display:grid;grid-template-columns:120px 1fr 80px;gap:10px;align-items:center;font-size:13px;margin:6px 0}
.mods{display:flex;gap:6px;flex-wrap:wrap}
.mods span{font-size:12px;border:1px solid var(--borda);border-radius:99px;padding:3px 9px;color:var(--fraco)}
.mods span.on{background:#EAF5F0;border-color:#CFE6DC;color:#0B5C42}
.caixa-login{max-width:400px;margin:70px auto;background:#fff;border:1px solid var(--borda);border-radius:14px;padding:26px 28px}
.caixa-login label{display:block;font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--fraco);margin:14px 0 6px}
.caixa-login input{width:100%;font:inherit;font-size:15px;padding:10px 12px;border:1px solid var(--borda);border-radius:9px}
.caixa-login button{width:100%;margin-top:18px;font:inherit;font-weight:600;font-size:15px;padding:11px;border-radius:9px;border:0;background:#0E1B2E;color:#fff;cursor:pointer}
.erro-l{margin-top:12px;background:#FDF1EB;border:1px solid #F2D2C2;color:#8A2E07;border-radius:9px;padding:10px 12px;font-size:13.5px}
.ok-l{margin-top:12px;background:#EAF5F0;border:1px solid #CFE6DC;color:#0B5C42;border-radius:9px;padding:10px 12px;font-size:13.5px}
.vazio{color:var(--fraco);font-size:13.5px;padding:8px 0}
.cresc{display:flex;flex-direction:column;gap:18px}
.cresc .periodo{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-end}
.pilulas{display:flex;gap:6px;flex-wrap:wrap}
.pilulas a{padding:6px 12px;border:1px solid var(--borda);border-radius:999px;font-size:12.5px;background:#fff;color:var(--tinta);text-decoration:none}
.pilulas a.on{background:#0E1B2E;border-color:#0E1B2E;color:#fff}
.kpis8{grid-template-columns:repeat(4,minmax(0,1fr))}
.var{font-size:12px;font-weight:600;white-space:nowrap}.var small{font-weight:400;color:var(--fraco)}
.var.bom{color:#0B5C42}.var.ruim{color:#A8380A}.var.neutro{color:var(--fraco);font-weight:400}
.graf{border:1px solid var(--linha);border-radius:12px;padding:14px 16px;min-width:0}
.graf h2{margin:0}.graf>.sub{margin:2px 0 10px}
.leg{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;color:var(--meio);margin-bottom:6px}
.leg span{display:inline-flex;align-items:center;gap:6px}.leg i{width:11px;height:11px;border-radius:3px;display:inline-block}
.dados{margin-top:8px}.dados summary{cursor:pointer;font-size:12.5px;color:var(--fraco)}
.resumo-mov{display:flex;gap:14px;flex-wrap:wrap;font-size:12.5px;font-weight:600;margin-top:6px}
.funil .etapa,.planos-b .pl{display:grid;grid-template-columns:170px 1fr 70px;gap:4px 12px;align-items:center;padding:8px 0;border-bottom:1px solid var(--linha);font-size:13.5px}
.funil .taxa,.planos-b .pl .sub{grid-column:2 / -1;font-size:12px;color:var(--fraco)}
.barra-f{height:14px;background:#EDF1F6;border-radius:6px;overflow:hidden}.barra-f i{display:block;height:100%;border-radius:6px}
.funil b,.planos-b b{text-align:right;font-variant-numeric:tabular-nums}
table.coortes td.coorte{min-width:46px;text-align:center;font-weight:600;font-size:12px}
@media(max-width:1100px){.kpis8{grid-template-columns:repeat(2,minmax(0,1fr))}}
.glossario dl{display:grid;grid-template-columns:150px 1fr;gap:6px 14px;margin:12px 0 0;font-size:13px}
.glossario dt{font-weight:600}.glossario dd{margin:0;color:var(--meio)}
.form-l{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px 14px;align-items:end}
.form-l label{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--fraco);display:flex;flex-direction:column;gap:4px}
.form-l input,.form-l select{font:inherit;font-size:13.5px;padding:7px 10px;border:1px solid var(--borda);border-radius:8px;background:#fff;width:100%}
.form-l .e{color:#A8380A;font-size:12px;text-transform:none;letter-spacing:0}
.form-l button{font:inherit;font-size:13px;font-weight:600;padding:9px 14px;border-radius:8px;border:0;background:#0E1B2E;color:#fff;cursor:pointer}
.bt-x{font:inherit;font-size:12px;padding:4px 9px;border-radius:7px;border:1px solid var(--borda);background:#fff;cursor:pointer}
@media(max-width:800px){.form-l{grid-template-columns:repeat(2,minmax(0,1fr))}.glossario dl{grid-template-columns:1fr}}
.duas>*,.tres>*,.kpis>*{min-width:0}
@media(max-width:1100px){.kpis{grid-template-columns:repeat(3,minmax(0,1fr))}.duas,.tres{grid-template-columns:minmax(0,1fr)}}
@media(max-width:640px){.kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.fila li{grid-template-columns:1fr}.rolar{overflow-x:auto}}
`;

/** A moldura do console (topo, menu, sair) — usada também pelas telas de parceiros (html-parceiros.js). */
export function paginaDoConsole(titulo, corpo, opcoes = {}) { return pagina(titulo, corpo, opcoes); }

function pagina(titulo, corpo, { admin = null, ativo = '', form = '', nonce = null } = {}) {
  const topo = admin ? `<header class="adm-topo"><div class="dentro">
    <a class="marca" href="/admin" aria-label="Zappy Core, console — voltar à visão geral">${logotipo({ tamanho: 21 })}<span class="area">Console</span></a>
    <nav aria-label="Console"><a href="/admin"${ativo === 'geral' ? ' class="on"' : ''}>Visão geral</a><a href="/admin/clientes"${ativo === 'clientes' ? ' class="on"' : ''}>Clientes</a><a href="/admin/custos"${ativo === 'custos' ? ' class="on"' : ''}>Custos</a><a href="/admin/depoimentos"${ativo === 'depoimentos' ? ' class="on"' : ''}>Depoimentos</a><a href="/admin/parceiros"${ativo === 'parceiros' ? ' class="on"' : ''}>Parceiros</a><a href="/admin/acessos"${ativo === 'acessos' ? ' class="on"' : ''}>Acessos</a></nav>
    <span class="quem">${esc(admin.email)}<form method="post" action="/admin/sair" style="margin:0"><input type="hidden" name="form" value="${esc(form)}"><button type="submit">Sair</button></form></span>
  </div></header>` : '';
  return moldura(`${titulo} · Console Zappy Core`, `<style>${ESTILO}</style>${topo}${corpo}`, nonce);
}

// ------------------------------------------------------------ entrar e senha

export function paginaEntrarAdmin({ erro = null, email = '', aviso = null }) {
  return pagina('Entrar', `<main class="caixa-login">
    <div class="topo-logo">${logotipo({ tamanho: 30, fundo: true })}</div>
    <h1 style="margin:0;font-size:21px">Console</h1>
    <div class="sub">Acesso restrito à administração da plataforma.</div>
    ${aviso ? `<div class="ok-l">${esc(aviso)}</div>` : ''}${erro ? `<div class="erro-l">${esc(erro)}</div>` : ''}
    <form method="post" action="/admin/entrar">
      <label for="a_email">E-mail</label><input id="a_email" name="email" type="email" value="${esc(email)}" autocomplete="username" required maxlength="120">
      <label for="a_senha">Senha</label><input id="a_senha" name="senha" type="password" autocomplete="current-password" required maxlength="200">
      <button type="submit">Entrar</button>
    </form></main>`);
}

export function paginaSenhaAdmin({ email = null, token = '', erro = null }) {
  if (!email) {
    return pagina('Link inválido', `<main class="caixa-login"><h1 style="margin:0;font-size:21px">Link inválido</h1>
      <div class="erro-l">Este link não vale mais: ele abre uma vez e dura 30 minutos. Gere outro com <code>npm run admin -- convite</code>.</div></main>`);
  }
  return pagina('Definir senha', `<main class="caixa-login">
    <h1 style="margin:0;font-size:21px">Definir a senha</h1>
    <div class="sub">${esc(email)}</div>
    ${erro ? `<div class="erro-l">${esc(erro)}</div>` : ''}
    <form method="post" action="/admin/senha">
      <input type="hidden" name="t" value="${esc(token)}">
      <input type="email" name="usuario" value="${esc(email)}" autocomplete="username" hidden>
      <label for="a_s1">Nova senha</label><input id="a_s1" name="senha" type="password" autocomplete="new-password" required minlength="12" maxlength="200">
      <label for="a_s2">Repita a senha</label><input id="a_s2" name="senha2" type="password" autocomplete="new-password" required minlength="12" maxlength="200">
      <div class="sub" style="margin-top:8px">Pelo menos 12 caracteres. Uma frase curta é mais forte e mais fácil de lembrar.</div>
      <button type="submit">Salvar senha</button>
    </form></main>`);
}

// ------------------------------------------------------------ visão geral

const kpi = (r, v, s = '', cls = '') => `<div class="kpi"><div class="r">${r}</div><div class="v ${cls}">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;

function linhaDaFila(t) {
  const c = t.cliente;
  const [cls, rot] = PRIORIDADE[t.prioridade];
  return `<li>
    <div>${selo(cls, rot)}<div class="tipo">${esc(ACAO[t.tipo] ?? t.tipo)}</div></div>
    <div><div class="empresa"><a href="/admin/clientes/${esc(c.id)}">${esc(c.empresa)}</a></div>
      <div class="mot">${esc(t.motivo)}</div><div class="ac">${esc(t.acao)}</div></div>
    <div>${c.telefone && t.mensagem ? `<a class="bt-zap" href="${esc(whatsapp(c.telefone, t.mensagem))}" target="_blank" rel="noopener noreferrer">WhatsApp</a>` : ''}</div>
  </li>`;
}

export function paginaVisaoGeral({ admin, k, dados, form, nonce, incluiTeste = false }) {
  const totalFases = Math.max(1, dados.lista.length);
  const fases = Object.entries(FASES).sort((a, b) => a[1].ordem - b[1].ordem).map(([f, x]) => {
    const n = k.porFase[f] ?? 0;
    return `<a href="/admin/clientes?fase=${f}${incluiTeste ? '&teste=1' : ''}"><span>${selo(x.selo, x.rotulo)}</span><span class="barra"><i class="${x.selo}" style="width:${Math.round((n / totalFases) * 100)}%"></i></span><b class="d">${n}</b></a>`;
  }).join('');
  const planos = Object.keys(PLANOS).map((p) => {
    const x = k.porPlano[p] ?? { clientes: 0, mrr: 0, mensal: 0, anual: 0, nao_definido: 0 };
    return `<tr>${td('Plano', `<b>${esc(PLANOS[p].nome)}</b>`)}${td('Clientes', int(x.clientes), 'd')}${td('Mensal', int(x.mensal ?? 0), 'd')}${td('Anual', int(x.anual ?? 0), 'd')}
      ${td('Não definido', x.nao_definido ? `<span style="color:#A8380A">${x.nao_definido}</span>` : '0', 'd')}${td('MRR', reais(x.mrr), 'd')}${td('Fatia', k.mrr ? `${Math.round((x.mrr / k.mrr) * 100)}%` : '—', 'd')}</tr>`;
  }).join('');
  const faixas = Object.entries(FAIXAS).map(([f, x]) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0">${selo(x.selo, x.rotulo)}<b>${k.porFaixa[f] ?? 0}</b></div>`).join('');
  const fila = k.fila.slice(0, 25);
  const corpo = `<main class="adm">
    <div class="cab"><div><h1>Visão geral</h1><div class="sub">Hoje, ${data(dados.hoje)} · uso e custo de ${esc(nomeDoMes(dados.mes))}${incluiTeste ? ' · incluindo contas de teste' : ''}</div></div>
      <a class="bt-a claro" href="/admin${incluiTeste ? '' : '?teste=1'}">${incluiTeste ? 'Esconder contas de teste' : 'Incluir contas de teste'}</a></div>
    <section class="kpis" aria-label="Indicadores">
      ${kpi('Receita recorrente (MRR)', reais(k.mrr), `ARR ${reais0(k.arr)}`)}
      ${kpi('Clientes pagantes', int(k.pagantes), `ticket médio ${reais(k.arpa)}`)}
      ${kpi('Em teste grátis', int(k.emTeste), k.conversao === null ? 'conversão: sem testes encerrados' : `conversão ${k.conversao}% (${k.testesAcabados} testes em 90 dias)`)}
      ${kpi('Receita em risco', reais0(k.receitaEmRisco), 'vencendo em 7 dias ou saúde baixa', k.receitaEmRisco > 0 ? 'ruim' : '')}
      ${kpi('Margem do mês', k.margemPct === null ? '—' : `${k.margemPct}%`, `${reais(k.margem)} · custo ${reais(k.custo)}`, k.margem < 0 ? 'ruim' : 'bom')}
      ${kpi('WhatsApp no mês', `${int(k.recebidas)} <span style="font-size:13px;font-weight:500">recebidas</span>`, `${int(k.enviadas)} respostas do bot (a Meta cobra) · ${int(k.franquiaSobra)} grátis sobrando`)}
    </section>
    <div class="duas">
      <section class="painel"><h2>Triagem de hoje <span class="sub" style="font-weight:400">· ${k.fila.length} ${k.fila.length === 1 ? 'ação' : 'ações'}</span></h2>
        ${fila.length ? `<ul class="fila">${fila.map(linhaDaFila).join('')}</ul>${k.fila.length > fila.length ? `<div class="sub" style="margin-top:8px">E mais ${k.fila.length - fila.length} em <a href="/admin/clientes?ordem=acoes">Clientes</a>.</div>` : ''}`
    : '<div class="vazio">Nada pendente hoje. 🎯</div>'}</section>
      <div style="display:flex;flex-direction:column;gap:18px">
        <section class="painel"><h2>Ciclo de vida</h2><div class="fases">${fases}</div></section>
        <section class="painel"><h2>Saúde dos pagantes</h2>${faixas}<div class="sub">Recência, frequência de uso, módulos usados e situação da conta (0–100).</div></section>
      </div>
    </div>
    <div class="duas">
      <section class="painel"><h2>Receita por plano</h2><div class="rolar"><table class="adm-t"><thead><tr><th>Plano</th><th class="d">Clientes</th><th class="d">Mensal</th><th class="d">Anual</th><th class="d">Não definido</th><th class="d">MRR</th><th class="d">Fatia</th></tr></thead><tbody>${planos}</tbody></table></div>
        <div class="sub" style="margin-top:8px">O anual entra na receita mensal por 1/12 do valor.${k.naoDefinidos ? ` <b style="color:#A8380A">${k.naoDefinidos} assinatura${k.naoDefinidos === 1 ? '' : 's'} sem mensal/anual definido</b> — ajuste na ficha do cliente.` : ''}</div></section>
      <section class="painel"><h2>Custos de ${esc(nomeDoMes(dados.mes))}</h2>
        <table class="adm-t"><tbody>
          <tr>${td('Item', 'WhatsApp (Meta)')}${td('Valor', reais(k.custoWhatsapp), 'd')}</tr>
          <tr>${td('Item', 'IA (Claude e Groq)')}${td('Valor', reais(k.custoIa), 'd')}</tr>
          <tr>${td('Item', `Notas fiscais (${int(k.notas)})`)}${td('Valor', reais(k.custoFiscal), 'd')}</tr>
          <tr>${td('Item', 'Custos fixos')}${td('Valor', reais(k.custoFixo), 'd')}</tr>
          <tr>${td('Item', '<b>Total</b>')}${td('Valor', `<b>${reais(k.custo)}</b>`, 'd')}</tr>
        </tbody></table>
        <div class="sub" style="margin-top:8px">Detalhe por plano e por fornecedor, e as premissas de preço, em <a href="/admin/custos">Custos</a>.</div></section>
    </div>
  </main>`;
  return pagina('Visão geral', corpo, { admin, ativo: 'geral', form, nonce });
}

// ------------------------------------------------------------ clientes

const saudeCelula = (s) => `<span class="saude"><span class="n">${s.nota}</span>${selo(FAIXAS[s.faixa].selo, FAIXAS[s.faixa].rotulo)}</span>`;
const planoCelula = (p) => (p.emTeste ? `${esc(PLANOS[p.codigo]?.nome ?? '')} <span class="sub">(teste)</span>` : p.leitura ? '<span class="sub">sem plano</span>' : esc(PLANOS[p.codigo]?.nome ?? p.codigo));
/** Como o cliente paga, sem ambiguidade: Mensal, Anual ou "Não definido" (contratado sem ciclo). */
const cobrancaCelula = (c) => ({
  mensal: selo('neutro', 'Mensal'), anual: selo('bom', 'Anual'), nao_definido: selo('alto', 'Não definido'),
  teste: '<span class="sub">teste grátis</span>', sem_plano: '<span class="sub">—</span>', vencido: '<span class="sub">venceu</span>',
}[c.cobranca] ?? '—');
const cicloCelula = (p) => cobrancaCelula({ cobranca: p.emTeste ? 'teste' : p.leitura ? (p.venceu ? 'vencido' : 'sem_plano') : p.ciclo ?? 'nao_definido' });
const margemCelula = (c) => (c.receita ? `<span style="color:${c.margem < 0 ? '#A8380A' : '#0B5C42'}">${reais(c.margem)}</span>${c.margemPct !== null ? ` <span class="sub">${c.margemPct}%</span>` : ''}`
  : c.custo.total > 0 ? `<span style="color:#A8380A">− ${reais(c.custo.total)}</span>` : '—');
const zero = (v) => (v ? reais(v) : '<span class="sub">—</span>');
const venceCelula = (p) => {
  if (p.emTeste) return `${data(p.testeAte)} <span class="sub">(${p.testeRestam} d)</span>`;
  if (p.venceu) return `<span style="color:#A8380A">${data(p.ate)}</span> <span class="sub">(venceu)</span>`;
  if (p.ate) return `${data(p.ate)} <span class="sub">(${p.restam} d)</span>`;
  return '—';
};
const usoCelula = (c) => (c.diasSemUso === null ? '<span class="sub">nunca</span>' : c.diasSemUso === 0 ? 'hoje' : `há ${c.diasSemUso} d`);

export const ORDENS = {
  saude: ['Saúde (pior primeiro)', (a, b) => a.saude.nota - b.saude.nota],
  receita: ['Receita', (a, b) => b.receita - a.receita],
  mensagens: ['Mensagens', (a, b) => (b.recebidas + b.enviadas) - (a.recebidas + a.enviadas)],
  custo: ['Custo', (a, b) => b.custo.total - a.custo.total],
  vence: ['Vencimento', (a, b) => (a.plano.restam ?? a.plano.testeRestam ?? 9999) - (b.plano.restam ?? b.plano.testeRestam ?? 9999)],
  acoes: ['Ações pendentes', (a, b) => b.triagem.length - a.triagem.length || (a.triagem[0]?.prioridade ?? 9) - (b.triagem[0]?.prioridade ?? 9)],
  recentes: ['Mais novos', (a, b) => String(b.criada).localeCompare(String(a.criada))],
  nome: ['Nome', (a, b) => a.empresa.localeCompare(b.empresa, 'pt-BR')],
};

export function paginaClientes({ admin, lista, filtros, dados, form, nonce, csv, cresc = null }) {
  const op = (v, t, atual) => `<option value="${esc(v)}"${String(atual ?? '') === String(v) ? ' selected' : ''}>${esc(t)}</option>`;
  const linhas = lista.map((c) => `<tr>
    ${td('Cliente', `<a class="cli" href="/admin/clientes/${esc(c.id)}"><b>${esc(c.empresa)}</b><span>${esc(c.titular ?? '')}${c.telefone ? ` · ${esc(telefoneBonito(c.telefone))}` : ''}${c.teste ? ' · teste' : ''}</span></a>`)}
    ${td('Fase', selo(FASES[c.fase].selo, FASES[c.fase].rotulo))}
    ${td('Saúde', saudeCelula(c.saude))}
    ${td('Plano e cobrança', `${planoCelula(c.plano)}<div style="margin-top:4px">${cobrancaCelula(c)}</div>`)}
    ${td('Receita/mês', c.receita ? reais(c.receita) : '—', 'd')}
    ${td('Vence', venceCelula(c.plano))}
    ${td('Último uso', usoCelula(c))}
    ${td('Mensagens', `<span title="mandadas pelo cliente (grátis)">${int(c.recebidas)} recebidas</span><span class="sub" style="display:block" title="mandadas pelo Zappy Core (a Meta cobra)">${int(c.enviadas)} respostas do bot</span>`, 'd')}
    ${td('Custo', `<b>${reais(c.custo.total)}</b><span class="sub" style="display:block;font-size:11.5px">WhatsApp ${reais(c.custo.whatsapp)} · IA ${reais(c.custo.ia)}<br>notas ${reais(c.custo.fiscal)} · fixo ${reais(c.custo.fixo)}</span>`, 'd')}
    ${td('Margem', margemCelula(c), 'd')}
    ${td('Ações', c.triagem.length ? selo(PRIORIDADE[c.triagem[0].prioridade][0], `${c.triagem.length} · ${ACAO[c.triagem[0].tipo]}`) : '<span class="sub">—</span>')}
  </tr>`).join('');
  const corpo = `<main class="adm">
    ${cresc ? blocoCrescimento(cresc, filtros) : ''}
    <div class="cab" id="lista"><div><h1>${cresc ? 'Lista de clientes' : 'Clientes'}</h1><div class="sub">${lista.length} de ${dados.lista.length} · mensagens e custo de ${esc(nomeDoMes(dados.mes))}</div></div>
      <a class="bt-a claro" href="${esc(csv)}">Baixar planilha (CSV)</a></div>
    <form class="painel filtros" method="get" action="/admin/clientes#lista">
      ${cresc ? camposDoPeriodo(cresc.periodo) : ''}
      <label>Buscar<input name="q" value="${esc(filtros.q ?? '')}" placeholder="empresa, titular, telefone, CNPJ" maxlength="60"></label>
      <label>Fase<select name="fase">${op('', 'Todas', filtros.fase)}${Object.entries(FASES).map(([k, x]) => op(k, x.rotulo, filtros.fase)).join('')}</select></label>
      <label>Plano<select name="plano">${op('', 'Todos', filtros.plano)}${Object.keys(PLANOS).map((k) => op(k, PLANOS[k].nome, filtros.plano)).join('')}${op('nenhum', 'Sem plano', filtros.plano)}</select></label>
      <label>Saúde<select name="faixa">${op('', 'Todas', filtros.faixa)}${Object.entries(FAIXAS).map(([k, x]) => op(k, x.rotulo, filtros.faixa)).join('')}</select></label>
      <label>Ciclo<select name="ciclo">${op('', 'Todos', filtros.ciclo)}${op('mensal', 'Mensal', filtros.ciclo)}${op('anual', 'Anual', filtros.ciclo)}</select></label>
      <label>Ordem<select name="ordem">${Object.entries(ORDENS).map(([k, [r]]) => op(k, r, filtros.ordem)).join('')}</select></label>
      <label>Mês<input name="mes" type="month" value="${esc(dados.mes)}"></label>
      <label style="flex-direction:row;align-items:center;gap:6px;text-transform:none;letter-spacing:0;font-size:13px"><input type="checkbox" name="teste" value="1"${filtros.teste ? ' checked' : ''} style="min-width:0">contas de teste</label>
      <button type="submit">Filtrar</button>
    </form>
    <details class="painel glossario"><summary style="cursor:pointer;font-weight:600;font-size:13.5px">Como ler esta tabela</summary>
      <dl>
        <dt>Cobrança</dt><dd><b>Mensal</b> ou <b>Anual</b>, como foi contratado. <b>Não definido</b>: o plano foi ativado sem dizer como paga nem quando vence — ajuste na ficha.</dd>
        <dt>Receita/mês</dt><dd>O que o cliente rende por mês: o preço do mensal, ou 1/12 do anual. Teste grátis e sem plano: zero.</dd>
        <dt>Recebidas</dt><dd>Mensagens que o cliente <b>mandou</b> ao Zappy Core no WhatsApp. São grátis.</dd>
        <dt>Respostas do bot</dt><dd>Mensagens que o Zappy Core <b>mandou</b> ao cliente. É isso que a Meta cobra (a partir de 01/10/2026), depois das grátis do mês do número.</dd>
        <dt>WhatsApp</dt><dd>A parte deste cliente no que a Meta cobrou: as respostas acima da franquia, rateadas pelo uso, mais as mensagens-modelo (código de login).</dd>
        <dt>IA</dt><dd>Leitura de foto e PDF (Claude, por tokens) e transcrição de áudio (Groq, por minuto), no câmbio.</dd>
        <dt>Notas</dt><dd>Notas fiscais de produção emitidas, a R$ por nota do provedor.</dd>
        <dt>Fixo</dt><dd>Os custos fixos do mês (infraestrutura, planos de fornecedores) divididos igualmente entre os clientes pagantes.</dd>
        <dt>Margem</dt><dd>Receita − custo total, em R$ e em % da receita. Sem receita, mostra quanto o cliente custou.</dd>
      </dl></details>
    <section class="painel rolar">${linhas ? `<table class="adm-t"><thead><tr><th>Cliente</th><th>Fase</th><th>Saúde</th><th>Plano e cobrança</th><th class="d">Receita/mês</th><th>Vence</th><th>Último uso</th>
      <th class="d">Mensagens</th><th class="d">Custo do mês</th><th class="d">Margem</th><th>Ações</th></tr></thead><tbody>${linhas}</tbody></table>`
    : '<div class="vazio">Nenhum cliente com esses filtros.</div>'}</section>
  </main>`;
  return pagina('Clientes', corpo, { admin, ativo: 'clientes', form, nonce });
}

// ------------------------------------------------------------ ficha

export function paginaFicha({ admin, c, form, nonce, aviso = null, erros = {} }) {
  const p = c.plano;
  const barra = (usado, max) => {
    if (max === Infinity) return `<span class="barra"><i class="bom" style="width:${usado ? 8 : 0}%"></i></span>`;
    const pct = max > 0 ? Math.min(100, Math.round((usado / max) * 100)) : (usado ? 100 : 0);
    return `<span class="barra"><i class="${pct >= 100 ? 'alto' : pct >= 80 ? 'med' : 'bom'}" style="width:${pct}%"></i></span>`;
  };
  const hist = c.historico.map((h) => `<tr>${td('Mês', esc(nomeDoMes(h.mes)))}${td('Dias no WhatsApp', int(h.dias), 'd')}${td('Recebidas', int(h.recebidas), 'd')}${td('Enviadas', int(h.enviadas), 'd')}
    ${td('Fotos', int(h.fotos), 'd')}${td('Áudios', int(h.audios), 'd')}${td('Vendas', int(h.vendas), 'd')}${td('Faturou', reais0(h.faturamento), 'd')}${td('Notas', int(h.notas), 'd')}</tr>`).join('');
  const planos = c.planos.map((x) => `<tr>${td('Quando', dataHora(x.criado_em))}${td('De', esc(PLANOS[x.de]?.nome ?? x.de ?? '—'))}${td('Para', esc(PLANOS[x.para]?.nome ?? x.para))}
    ${td('Ciclo', esc(x.ciclo ? CICLOS[x.ciclo]?.nome ?? x.ciclo : '—'))}${td('Até', data(x.ate))}${td('Origem', esc(x.origem))}</tr>`).join('');
  const equipe = c.equipe.map((x) => `<tr>${td('Nome', esc(x.nome))}${td('Papel', esc(x.papel === 'titular' ? 'Titular' : x.cargo ?? x.papel))}
    ${td('WhatsApp', x.telefone ? esc(telefoneBonito(x.telefone)) : '—')}${td('Entrou', data(x.entrou_em ? new Date(x.entrou_em).toISOString() : null))}</tr>`).join('');
  const corpo = `<main class="adm">
    <div><a href="/admin/clientes" style="font-size:13px">← Clientes</a>
      <div class="cab" style="margin-top:6px"><div><h1>${esc(c.empresa)}</h1>
        <div class="sub">${esc(c.titular ?? '')}${c.telefone ? ` · ${esc(telefoneBonito(c.telefone))}` : ''}${c.cnpj ? ` · CNPJ/CPF ${esc(c.cnpj)}` : ''} · cliente desde ${data(c.criada)}${c.teste ? ' · conta de teste' : ''}</div></div>
        <div style="display:flex;gap:8px;align-items:center">${selo(FASES[c.fase].selo, FASES[c.fase].rotulo)}${saudeCelula(c.saude)}
          ${c.telefone ? `<a class="bt-zap" href="${esc(whatsapp(c.telefone, `Oi, ${String(c.titular ?? '').split(' ')[0]}! Aqui é do Zappy Core.`))}" target="_blank" rel="noopener noreferrer">WhatsApp</a>` : ''}</div></div></div>
    <section class="kpis">
      ${kpi('Plano', planoCelula(p), cicloCelula(p))}
      ${kpi('Receita', c.receita ? reais(c.receita) : '—', 'por mês')}
      ${kpi('Vence', venceCelula(p))}
      ${kpi('Custo no mês', reais(c.custo.total), `margem ${c.receita ? `${reais(c.margem)} (${c.margemPct}%)` : '— (sem receita)'}`, c.margem < 0 ? 'ruim' : '')}
      ${kpi('Último uso', usoCelula(c), `${c.dias14} dias com uso (WhatsApp ou site) nas últimas 2 semanas`)}
      ${kpi('Faturou no mês', reais0(c.faturamento), 'vendas registradas')}
    </section>
    ${aviso ? `<div class="ok-l" style="margin:0">${esc(aviso)}</div>` : ''}
    <div class="duas">
      <section class="painel"><h2>O que este cliente rende e custa (${esc(nomeDoMes(c.hoje.slice(0, 7)))})</h2>
        <table class="adm-t"><tbody>
          <tr>${td('Item', `<b>Receita</b> <span class="sub">${c.cobranca === 'anual' ? `anual ${reais(PLANOS[p.codigo].anual)} ÷ 12` : c.cobranca === 'mensal' ? 'mensalidade' : c.cobranca === 'nao_definido' ? 'mensalidade (cobrança não definida)' : 'sem receita'}</span>`)}${td('Valor', `<b>${reais(c.receita)}</b>`, 'd')}</tr>
          <tr>${td('Item', `WhatsApp: respostas do bot <span class="sub">${int(c.enviadas)} enviadas, parte das cobradas</span>`)}${td('Valor', `− ${reais(c.custo.whatsappRespostas)}`, 'd')}</tr>
          <tr>${td('Item', `WhatsApp: mensagens-modelo <span class="sub">${int(c.modelos)} (código de login)</span>`)}${td('Valor', `− ${reais(c.custo.whatsappModelos)}`, 'd')}</tr>
          <tr>${td('Item', `IA: leitura de foto e PDF <span class="sub">${int(c.fotos)} leituras · Claude</span>`)}${td('Valor', `− ${reais(c.custo.iaFoto)}`, 'd')}</tr>
          <tr>${td('Item', `IA: áudio <span class="sub">${int(c.audios)} áudios, ${int(c.minutosAudio)} min · Groq</span>`)}${td('Valor', `− ${reais(c.custo.iaAudio)}`, 'd')}</tr>
          <tr>${td('Item', `Notas fiscais <span class="sub">${int(c.notas)} de produção</span>`)}${td('Valor', `− ${reais(c.custo.fiscal)}`, 'd')}</tr>
          <tr>${td('Item', 'Custos fixos (rateio entre pagantes)')}${td('Valor', `− ${reais(c.custo.fixo)}`, 'd')}</tr>
          <tr>${td('Item', '<b>Margem</b>')}${td('Valor', `<b style="color:${c.margem < 0 ? '#A8380A' : '#0B5C42'}">${reais(c.margem)}${c.margemPct !== null ? ` (${c.margemPct}%)` : ''}</b>`, 'd')}</tr>
        </tbody></table></section>
      <section class="painel"><h2>Assinatura</h2>
        <div class="sub" style="margin-bottom:12px">Hoje: ${planoCelula(p)} · ${cicloCelula(p)}${p.ate ? ` · vence ${data(p.ate)}` : ''}. Ajuste quando o cliente contratar, renovar ou mudar de plano — fica no histórico.</div>
        <form class="form-l" method="post" action="/admin/clientes/${esc(c.id)}/assinatura">
          <input type="hidden" name="form" value="${esc(form)}">
          <label>Plano<select name="plano">${Object.keys(PLANOS).map((k) => `<option value="${k}"${(p.contratado ?? p.codigo) === k ? ' selected' : ''}>${esc(PLANOS[k].nome)}</option>`).join('')}<option value="nenhum">Sem plano (encerrar)</option></select></label>
          <label>Cobrança<select name="ciclo"><option value="mensal"${p.ciclo !== 'anual' ? ' selected' : ''}>Mensal</option><option value="anual"${p.ciclo === 'anual' ? ' selected' : ''}>Anual</option></select></label>
          <label>Vence em<input type="date" name="ate" value="${esc(p.ate ?? '')}">${erros.ate ? `<span class="e">${esc(erros.ate)}</span>` : ''}</label>
          <button type="submit">Salvar assinatura</button>
        </form>
        ${erros._ ? `<div class="erro-l">${esc(erros._)}</div>` : ''}
        <div class="sub" style="margin-top:8px">Vencimento em branco: um ciclo a partir de hoje (1 mês no mensal, 12 no anual).</div></section>
    </div>
    <div class="duas">
      <section class="painel"><h2>O que fazer</h2>${c.triagem.length ? `<ul class="fila">${c.triagem.map((t) => linhaDaFila({ ...t, cliente: c })).join('')}</ul>` : '<div class="vazio">Nada pendente com este cliente.</div>'}</section>
      <section class="painel"><h2>Saúde: ${c.saude.nota}/100</h2>
        <div class="limites">
          <div><span>Recência</span>${barra(c.saude.partes.recencia, 30)}<span class="sub">${c.saude.partes.recencia}/30</span></div>
          <div><span>Frequência</span>${barra(c.saude.partes.frequencia, 30)}<span class="sub">${c.saude.partes.frequencia}/30</span></div>
          <div><span>Amplitude</span>${barra(c.saude.partes.amplitude, 20)}<span class="sub">${c.saude.partes.amplitude}/20</span></div>
          <div><span>Conta</span>${barra(c.saude.partes.conta, 20)}<span class="sub">${c.saude.partes.conta}/20</span></div>
        </div>
        <h2 style="margin-top:14px">Módulos usados (30 dias)</h2>
        <div class="mods">${Object.entries(NOMES_DOS_MODULOS).map(([k, n]) => `<span class="${c.modulos.includes(k) ? 'on' : ''}">${esc(n)}</span>`).join('')}</div></section>
    </div>
    <div class="duas">
      <section class="painel"><h2>Uso do plano</h2><div class="limites">
        ${c.limites.map((l) => `<div><span>${esc(l.nome)}</span>${barra(l.usado, l.max)}<span class="sub">${int(l.usado)} / ${l.max === Infinity ? '∞' : int(l.max)}</span></div>`).join('')}
      </div>${c.proximoPlano ? `<div class="sub" style="margin-top:6px">Próximo plano: ${esc(c.proximoPlano.nome)} (${reais(c.proximoPlano.mensal)}/mês).</div>` : ''}</section>
      <section class="painel"><h2>Equipe</h2><div class="rolar"><table class="adm-t"><thead><tr><th>Nome</th><th>Papel</th><th>WhatsApp</th><th>Entrou</th></tr></thead><tbody>${equipe}</tbody></table></div></section>
    </div>
    <section class="painel rolar"><h2>Últimos 6 meses</h2><table class="adm-t"><thead><tr><th>Mês</th><th class="d">Dias no WhatsApp</th><th class="d">Recebidas</th><th class="d">Enviadas</th><th class="d">Fotos</th><th class="d">Áudios</th><th class="d">Vendas</th><th class="d">Faturou</th><th class="d">Notas</th></tr></thead><tbody>${hist}</tbody></table></section>
    <section class="painel rolar"><h2>Histórico do plano</h2>${planos ? `<table class="adm-t"><thead><tr><th>Quando</th><th>De</th><th>Para</th><th>Ciclo</th><th>Até</th><th>Origem</th></tr></thead><tbody>${planos}</tbody></table>` : '<div class="vazio">Sem mudanças de plano registradas.</div>'}</section>
  </main>`;
  return pagina(c.empresa, corpo, { admin, ativo: 'clientes', form, nonce });
}

// ------------------------------------------------------------ acessos

const EVENTOS = { entrou: ['bom', 'Entrou'], senha_errada: ['med', 'Senha errada'], bloqueado: ['alto', 'Travado'], fora_da_lista: ['alto', 'Fora da lista'],
  senha_definida: ['neutro', 'Senha definida'], saiu: ['neutro', 'Saiu'] };

export function paginaAcessos({ admin, acessos, form, nonce }) {
  const linhas = acessos.map((a) => `<tr>${td('Quando', dataHora(a.criado_em))}${td('E-mail', esc(a.email ?? '—'))}${td('Evento', selo(...(EVENTOS[a.evento] ?? ['neutro', a.evento])))}${td('Origem', `<code>${esc(a.ip_resumo ?? '—')}</code>`)}</tr>`).join('');
  return pagina('Acessos', `<main class="adm"><div><h1>Acessos ao console</h1><div class="sub">Os últimos 50 eventos. A origem é um resumo do IP (nunca o IP).</div></div>
    <section class="painel rolar"><table class="adm-t"><thead><tr><th>Quando</th><th>E-mail</th><th>Evento</th><th>Origem</th></tr></thead><tbody>${linhas}</tbody></table></section></main>`,
  { admin, ativo: 'acessos', form, nonce });
}

// ------------------------------------------------------------ custos

/**
 * A aba Custos: o que cada plano rende e custa, quanto vai para cada
 * fornecedor, a evolução do custo variável, os custos fixos e as premissas.
 */
export function paginaCustos({ admin, r, dados, historico, fixos, par, form, nonce, aviso = null, erros = {}, errosFixo = {} }) {
  const pct = (v) => (v === null || v === undefined ? '—' : `<span style="color:${v < 0 ? '#A8380A' : '#0B5C42'}">${v}%</span>`);
  const dinheiroCor = (v) => `<span style="color:${v < 0 ? '#A8380A' : 'inherit'}">${reais(v)}</span>`;
  const planos = r.porPlano.filter((x) => x.clientes || PLANOS[x.grupo]).map((x) => `<tr>
    ${td('Plano', `<b>${esc(x.nome)}</b>${x.precoMensal ? `<span class="sub" style="display:block">${reais(x.precoMensal)}/mês · ${reais(x.precoAnual)}/ano</span>` : ''}`)}
    ${td('Clientes', `${int(x.clientes)}${x.clientes && PLANOS[x.grupo] ? `<span class="sub" style="display:block">${x.mensal} mensal · ${x.anual} anual${x.naoDefinido ? ` · <span style="color:#A8380A">${x.naoDefinido} não def.</span>` : ''}</span>` : ''}`, 'd')}
    ${td('Receita/mês', reais(x.receita), 'd')}
    ${td('WhatsApp', zero(x.whatsapp), 'd')}${td('IA foto', zero(x.iaFoto), 'd')}${td('IA áudio', zero(x.iaAudio), 'd')}${td('Notas', zero(x.fiscal), 'd')}${td('Fixo', zero(x.fixo), 'd')}
    ${td('Custo total', `<b>${reais(x.custo)}</b>`, 'd')}
    ${td('Margem', dinheiroCor(x.margem), 'd')}${td('Margem %', pct(x.margemPct), 'd')}
    ${td('Custo por cliente', x.clientes ? reais(x.custoMedio) : '—', 'd')}
  </tr>`).join('');
  const fornecedores = r.fornecedores.map((f) => `<tr>${td('Fornecedor', `<b>${esc(f.fornecedor)}</b>`)}${td('Item', esc(f.item))}${td('Volume', esc(f.volume))}
    ${td('Preço', `<span class="sub">${esc(f.unitario)}</span>`)}${td('Total', reais(f.total), 'd')}</tr>`).join('');
  const maxHist = Math.max(1, ...historico.map((h) => h.variavel));
  const hist = historico.map((h) => `<tr>${td('Mês', esc(nomeDoMes(h.mes)))}${td('Respostas do bot', int(h.respostas), 'd')}${td('Modelos', int(h.modelos), 'd')}
    ${td('Fotos', int(h.fotos), 'd')}${td('Áudios', int(h.audios), 'd')}${td('Notas', int(h.notas), 'd')}
    ${td('WhatsApp', reais(h.whatsapp), 'd')}${td('IA', reais(h.ia), 'd')}${td('Notas R$', reais(h.fiscal), 'd')}${td('Total', `<b>${reais(h.variavel)}</b>`, 'd')}
    ${td('', `<span class="barra" style="display:block;width:120px"><i class="bom" style="width:${Math.round((h.variavel / maxHist) * 100)}%"></i></span>`)}</tr>`).join('');
  const linhaFixo = (f) => `<tr><td colspan="5"><form class="form-l" method="post" action="/admin/custos/fixos/${esc(f.id)}" style="grid-template-columns:2fr 2fr 1fr 1fr auto auto">
      <input type="hidden" name="form" value="${esc(form)}">
      <label>Nome<input name="nome" value="${esc(f.nome)}" maxlength="60" required></label>
      <label>Fornecedor<input name="fornecedor" value="${esc(f.fornecedor ?? '')}" maxlength="60"></label>
      <label>R$ por mês<input name="valor_mensal" value="${esc(String(f.valor_mensal).replace('.', ','))}" inputmode="decimal" maxlength="12"></label>
      <label>Situação<select name="ativo"><option value="1"${f.ativo ? ' selected' : ''}>Ativo</option><option value="0"${!f.ativo ? ' selected' : ''}>Pausado</option></select></label>
      <button type="submit" name="acao" value="salvar">Salvar</button><button type="submit" name="acao" value="remover" class="bt-x" style="background:#fff;color:#A8380A;border:1px solid var(--borda)">Remover</button>
    </form></td></tr>`;
  const premissas = Object.entries(PARAMETROS).map(([k, d]) => `<label>${esc(d.rotulo)}
    <input name="${k}" value="${esc(d.data ? par[k] : String(par[k]).replace('.', ','))}" ${d.data ? 'type="date"' : 'inputmode="decimal"'} maxlength="20">
    ${erros[k] ? `<span class="e">${esc(erros[k])}</span>` : ''}</label>`).join('');
  const corpo = `<main class="adm">
    <div class="cab"><div><h1>Custos</h1><div class="sub">Quanto cada plano rende e quanto custa em ${esc(nomeDoMes(dados.mes))}. Contas de teste ficam fora.</div></div>
      <form method="get" action="/admin/custos" class="filtros"><label>Mês<input name="mes" type="month" value="${esc(dados.mes)}"></label><button type="submit">Ver</button></form></div>
    ${aviso ? `<div class="ok-l" style="margin:0">${esc(aviso)}</div>` : ''}
    <section class="kpis">
      ${kpi('Receita do mês', reais(r.receita), 'mensalidades + 1/12 dos anuais')}
      ${kpi('Custo total', reais(r.custo), `${reais(r.totalVariavel)} variável · ${reais(r.totalFixo)} fixo`)}
      ${kpi('Margem', r.margemPct === null ? '—' : `${r.margemPct}%`, reais(r.margem), r.margem < 0 ? 'ruim' : 'bom')}
      ${kpi('Custo por pagante', r.custoPorPagante === null ? '—' : reais(r.custoPorPagante), 'custo total ÷ clientes pagantes')}
      ${kpi('Fixo por pagante', r.empate === null ? '—' : reais(r.empate), 'o que cada pagante precisa cobrir dos fixos')}
      ${kpi('Custo por resposta', r.custoPorResposta === null ? '—' : `R$ ${r.custoPorResposta.toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 4 })}`, 'WhatsApp ÷ respostas do bot (franquia diluída)')}
    </section>
    ${r.fixoSemRateio ? `<div class="erro-l" style="margin:0">Nenhum cliente pagante neste mês: ${reais(r.fixoSemRateio)} de custo fixo sem quem ratear.</div>` : ''}
    <section class="painel rolar"><h2>Por plano: receita, custo e margem</h2>
      <table class="adm-t"><thead><tr><th>Plano</th><th class="d">Clientes</th><th class="d">Receita/mês</th><th class="d">WhatsApp</th><th class="d">IA foto</th><th class="d">IA áudio</th>
        <th class="d">Notas</th><th class="d">Fixo</th><th class="d">Custo total</th><th class="d">Margem</th><th class="d">Margem %</th><th class="d">Custo por cliente</th></tr></thead><tbody>${planos}</tbody></table>
      <div class="sub" style="margin-top:8px">"Teste grátis" é custo de aquisição: usa e ainda não paga. "Sem plano / vencido": contas somente leitura que ainda geram algum custo.</div></section>
    <section class="painel rolar"><h2>Por fornecedor</h2>
      <table class="adm-t"><thead><tr><th>Fornecedor</th><th>Item</th><th>Volume no mês</th><th>Preço</th><th class="d">Total</th></tr></thead><tbody>${fornecedores}
        <tr>${td('', '<b>Total</b>')}<td></td><td></td><td></td>${td('Total', `<b>${reais(r.custo)}</b>`, 'd')}</tr></tbody></table></section>
    <section class="painel rolar"><h2>Custo variável nos últimos 6 meses</h2>
      <table class="adm-t"><thead><tr><th>Mês</th><th class="d">Respostas do bot</th><th class="d">Modelos</th><th class="d">Fotos</th><th class="d">Áudios</th><th class="d">Notas</th>
        <th class="d">WhatsApp</th><th class="d">IA</th><th class="d">Notas R$</th><th class="d">Total</th><th></th></tr></thead><tbody>${hist}</tbody></table>
      <div class="sub" style="margin-top:8px">Uso medido em cada mês, com as premissas de preço de hoje. A contagem das respostas do bot começou em 26/09/2026.</div></section>
    <div class="duas">
      <section class="painel rolar"><h2>Custos fixos (por mês)</h2>
        <table class="adm-t"><tbody>${fixos.length ? fixos.map(linhaFixo).join('') : '<tr><td class="vazio">Nenhum custo fixo ainda. Cadastre abaixo: Cloud Run, Neon, plano da Focus, domínio…</td></tr>'}</tbody></table>
        <form class="form-l" method="post" action="/admin/custos/fixos" style="margin-top:12px;grid-template-columns:2fr 2fr 1fr auto">
          <input type="hidden" name="form" value="${esc(form)}">
          <label>Nome<input name="nome" maxlength="60" placeholder="Cloud Run" required>${errosFixo.nome ? `<span class="e">${esc(errosFixo.nome)}</span>` : ''}</label>
          <label>Fornecedor<input name="fornecedor" maxlength="60" placeholder="Google Cloud"></label>
          <label>R$ por mês<input name="valor_mensal" inputmode="decimal" maxlength="12" placeholder="120,00" required>${errosFixo.valor_mensal ? `<span class="e">${esc(errosFixo.valor_mensal)}</span>` : ''}</label>
          <button type="submit">Adicionar</button>
        </form>
        <div class="sub" style="margin-top:8px">Total: ${reais(r.totalFixo)} por mês, dividido igualmente entre os clientes pagantes.</div></section>
      <section class="painel"><h2>Premissas de preço</h2>
        <div class="sub" style="margin-bottom:12px">O uso (mensagens, tokens, minutos, notas) é medido pelo sistema; estes preços o transformam em reais. Atualize quando o fornecedor mudar o preço.</div>
        <form class="form-l" method="post" action="/admin/custos/premissas" style="grid-template-columns:repeat(2,minmax(0,1fr))">
          <input type="hidden" name="form" value="${esc(form)}">
          ${premissas}
          <button type="submit">Salvar premissas</button>
        </form></section>
    </div>
  </main>`;
  return pagina('Custos', corpo, { admin, ativo: 'custos', form, nonce });
}

// ------------------------------------------------------------ crescimento

/** Os parâmetros do período, escondidos no formulário da lista (filtrar a lista não perde o período). */
function camposDoPeriodo(p) {
  const h = (k, v) => (v ? `<input type="hidden" name="${k}" value="${esc(v)}">` : '');
  return p.chave === 'personalizado' ? `${h('de', p.de)}${h('ate', p.ate)}${p.auto ? '' : h('grao', p.grao)}` : `${h('periodo', p.chave)}${p.auto ? '' : h('grao', p.grao)}`;
}

/** Variação contra o período anterior: ▲ verde quando é bom, ▼ vermelho quando é ruim. */
function variacao(atual, anterior, { menorMelhor = false, pontos = false } = {}) {
  if (atual === null || atual === undefined || anterior === null || anterior === undefined) return '<span class="var neutro">sem comparação</span>';
  const d = atual - anterior;
  if (Math.abs(d) < 1e-9) return '<span class="var neutro">= período anterior</span>';
  const bom = menorMelhor ? d < 0 : d > 0;
  const txt = pontos ? `${d > 0 ? '+' : ''}${Math.round(d * 10) / 10} p.p.` : anterior ? `${d > 0 ? '+' : ''}${Math.round((d / anterior) * 100)}%` : `${d > 0 ? '+' : ''}${int(d)}`;
  return `<span class="var ${bom ? 'bom' : 'ruim'}">${d > 0 ? '▲' : '▼'} ${txt} <small>vs anterior</small></span>`;
}
const kpiC = (r, v, sub, varia, dica = '') => `<div class="kpi"${dica ? ` title="${esc(dica)}"` : ''}><div class="r">${r}</div><div class="v">${v}</div>${sub ? `<div class="s">${sub}</div>` : ''}<div style="margin-top:6px">${varia}</div></div>`;
const pctTxt = (v) => (v === null || v === undefined ? '—' : `${String(v).replace('.', ',')}%`);

export function blocoCrescimento({ atual, anterior, coortes: cts, periodo: p, incluiTeste = false }, filtros = {}) {
  const a = atual.ind, b = anterior.ind;
  const s = atual.serie;
  const rot = s.map((x) => x.rotulo);
  const q = (extra) => `/admin/clientes?${new URLSearchParams({ ...extra, ...(incluiTeste ? { teste: '1' } : {}) }).toString()}`;
  const presets = Object.entries(PERIODOS).map(([k, x]) => `<a href="${esc(q({ periodo: k }))}"${p.chave === k ? ' class="on"' : ''}>${esc(x.rotulo)}</a>`).join('');
  const baseSeries = [
    { nome: 'Pagantes', cor: CORES.pagante, valores: s.map((x) => x.pagante) },
    { nome: 'Em teste', cor: CORES.teste, valores: s.map((x) => x.teste) },
    { nome: 'Sem plano', cor: CORES.sem_plano, valores: s.map((x) => x.sem_plano) },
  ];
  const mrrSeries = [{ nome: 'Receita recorrente (MRR)', cor: CORES.mrr, valores: s.map((x) => x.mrr) }];
  const movSeries = [
    { nome: 'Nova', cor: CORES.novo, valores: s.map((x) => x.novo) },
    { nome: 'Reativação', cor: CORES.reativacao, valores: s.map((x) => x.reativacao) },
    { nome: 'Expansão', cor: CORES.expansao, valores: s.map((x) => x.expansao) },
    { nome: 'Contração', cor: CORES.contracao, valores: s.map((x) => x.contracao) },
    { nome: 'Cancelamento', cor: CORES.churn, valores: s.map((x) => x.churn) },
  ];
  const fluxoSeries = [
    { nome: 'Novos cadastros', cor: CORES.novo, valores: s.map((x) => x.novos) },
    { nome: 'Novos pagantes', cor: CORES.pagante, valores: s.map((x) => x.novosPagantes) },
    { nome: 'Cancelamentos', cor: CORES.churn, valores: s.map((x) => -x.cancelamentos) },
  ];
  const planos = Object.keys(PLANOS).map((k) => ({ k, ...(atual.porPlano[k] ?? { clientes: 0, mrr: 0, mensal: 0, anual: 0, naoDefinido: 0 }) }));
  const maxPlano = Math.max(1, ...planos.map((x) => x.mrr));
  const r$ = (v) => reais0(v);
  return `<section class="painel cresc" aria-label="Crescimento de clientes">
    <div class="cab"><div><h1>Crescimento de clientes</h1>
      <div class="sub">${data(p.de)} a ${data(p.ate)} · ${int(p.dias)} dias · visão ${esc(GRAOS[p.grao].toLowerCase())} · comparado com ${data(anterior.periodo.de)} a ${data(anterior.periodo.ate)}</div></div></div>
    <div class="periodo">
      <nav class="pilulas" aria-label="Período">${presets}</nav>
      <form method="get" action="/admin/clientes" class="filtros">
        ${incluiTeste ? '<input type="hidden" name="teste" value="1">' : ''}
        <label>De<input type="date" name="de" value="${esc(p.de)}"></label>
        <label>Até<input type="date" name="ate" value="${esc(p.ate)}"></label>
        <label>Visão<select name="grao"><option value="">Automática</option>${Object.entries(GRAOS).map(([k, t]) => `<option value="${k}"${!p.auto && p.grao === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <button type="submit">Aplicar</button>
      </form>
    </div>
    <div class="kpis kpis8">
      ${kpiC('Novos cadastros', int(a.cadastros), `${int(a.clientesFim)} empresas no fim do período`, variacao(a.cadastros, b.cadastros))}
      ${kpiC('Ativação', pctTxt(a.ativacao), `${a.ativados} de ${a.cadastros} usaram na 1ª semana`, variacao(a.ativacao, b.ativacao, { pontos: true }), 'Cadastros do período que lançaram algo (WhatsApp ou site) nos 7 primeiros dias.')}
      ${kpiC('Conversão do teste', pctTxt(a.conversao), `${a.convertidos} de ${a.testesEncerrados} testes encerrados`, variacao(a.conversao, b.conversao, { pontos: true }), 'Dos testes grátis que acabaram no período, quantos viraram pagantes.')}
      ${kpiC('Novos pagantes', int(a.novosPagantes), a.reativacoes ? `${a.reativacoes} reativações` : 'primeiro pagamento ou volta', variacao(a.novosPagantes, b.novosPagantes))}
      ${kpiC('Cancelamentos', int(a.cancelamentos), `churn ${pctTxt(a.churn)} dos pagantes`, variacao(a.cancelamentos, b.cancelamentos, { menorMelhor: true }), 'Pagantes que deixaram de pagar (venceu sem renovar ou encerrou). Churn = cancelamentos ÷ pagantes no início.')}
      ${kpiC('Pagantes', int(a.pagantesFim), `${a.liquidoPagantes >= 0 ? '+' : ''}${a.liquidoPagantes} no período (era ${a.pagantesInicio})`, variacao(a.pagantesFim, b.pagantesFim))}
      ${kpiC('MRR no fim', reais(a.mrrFim), `era ${reais(a.mrrInicio)}${a.crescimentoMrr === null ? '' : ` · ${a.crescimentoMrr > 0 ? '+' : ''}${pctTxt(a.crescimentoMrr)}`}`, variacao(a.mrrFim, b.mrrFim))}
      ${kpiC('Retenção de receita (NRR)', pctTxt(a.nrr), 'de quem já pagava no início', variacao(a.nrr, b.nrr, { pontos: true }), 'Receita, no fim, de quem já pagava no início (com upgrades, downgrades e cancelamentos) ÷ receita dessas empresas no início. Acima de 100% = a base cresce sozinha.')}
    </div>
    <div class="duas">
      <div class="graf"><h2>Base de clientes</h2><div class="sub">Quantas empresas em cada situação ao fim de cada período.</div>
        ${graficoArea({ titulo: 'Base de clientes por situação', rotulos: rot, series: baseSeries, empilhado: true, linhaTotal: 'Total' })}
        ${tabelaDosDados(rot, [...baseSeries, { nome: 'Total', valores: s.map((x) => x.total) }])}</div>
      <div class="graf"><h2>Receita recorrente (MRR)</h2><div class="sub">Mensalidades + 1/12 dos anuais, ao fim de cada período.</div>
        ${graficoArea({ titulo: 'Receita recorrente mensal', rotulos: rot, series: mrrSeries, formato: r$ })}
        ${tabelaDosDados(rot, mrrSeries, reais)}</div>
    </div>
    <div class="duas">
      <div class="graf"><h2>Por que a receita mudou</h2><div class="sub">Entra: nova, reativação, expansão (upgrade). Sai: contração (downgrade) e cancelamento. ◆ = saldo.</div>
        ${graficoBarras({ titulo: 'Movimentos da receita recorrente', rotulos: rot, series: movSeries, formato: r$, liquido: 'Saldo' })}
        <div class="resumo-mov">
          <span style="color:${CORES.novo}">Nova ${reais(a.mrrNovo)}</span><span style="color:${CORES.reativacao}">Reativação ${reais(a.mrrReativacao)}</span>
          <span style="color:${CORES.expansao}">Expansão ${reais(a.mrrExpansao)}</span><span style="color:${CORES.contracao}">Contração ${reais(a.mrrContracao)}</span>
          <span style="color:${CORES.churn}">Cancelamento ${reais(a.mrrChurn)}</span></div>
        ${tabelaDosDados(rot, movSeries, reais)}</div>
      <div class="graf"><h2>Entradas e saídas</h2><div class="sub">Cadastros e pagantes que entraram; cancelamentos para baixo.</div>
        ${graficoBarras({ titulo: 'Entradas e saídas de clientes', rotulos: rot, series: fluxoSeries, empilhado: false })}
        ${tabelaDosDados(rot, fluxoSeries.map((x) => ({ ...x, valores: x.valores.map(Math.abs) })))}</div>
    </div>
    <div class="duas">
      <div class="graf"><h2>Funil do período</h2><div class="sub">Das empresas que se cadastraram no período.</div>
        ${graficoFunil([
    { nome: 'Cadastros', valor: a.cadastros, cor: CORES.novo },
    { nome: 'Ativaram (1ª semana)', valor: a.ativados, cor: CORES.reativacao },
    { nome: 'Viraram pagantes', valor: a.cadastrosPagantes, cor: CORES.pagante },
  ])}</div>
      <div class="graf"><h2>Pagantes por plano (fim do período)</h2><div class="sub">Receita de cada plano e como pagam.</div>
        <div class="planos-b">${planos.map((x) => `<div class="pl"><span class="nome">${esc(PLANOS[x.k].nome)}</span>
          <span class="barra-f"><i style="width:${Math.round((x.mrr / maxPlano) * 100)}%;background:${CORES.pagante}"></i></span>
          <b>${reais(x.mrr)}</b><span class="sub">${x.clientes} cliente${x.clientes === 1 ? '' : 's'} · ${x.mensal} mensal · ${x.anual} anual${x.naoDefinido ? ` · <span style="color:#A8380A">${x.naoDefinido} não def.</span>` : ''}</span></div>`).join('')}</div></div>
    </div>
    <div class="graf"><h2>Coortes: retenção por uso</h2><div class="sub">Cada linha é o mês de cadastro; cada coluna, o % dessas empresas que usou o Zappy Core (WhatsApp ou site) naquele mês. Quanto mais verde, mais ficam.</div>
      ${mapaDeCoortes(cts, 12)}</div>
    <div class="sub" style="margin-top:6px">Histórico reconstruído das datas de cadastro, do teste grátis e das mudanças de plano. Empresas apagadas (LGPD) saem também do passado.${incluiTeste ? ' Incluindo contas de teste.' : ' Contas de teste ficam fora.'} <a href="#lista">Ir para a lista ↓</a></div>
  </section>`;
}

// ------------------------------------------------------------ depoimentos

/**
 * Depoimentos do site. Só de cliente de verdade e com o consentimento anotado:
 * o site mostra os publicados; sem nenhum, a seção some.
 */
export function paginaDepoimentos({ admin, lista, form, nonce, aviso = null, erros = {}, valores = {} }) {
  const campos = (d = {}, e = {}) => `
      <label>Nome<input name="nome" value="${esc(d.nome ?? '')}" maxlength="60" required>${e.nome ? `<span class="e">${esc(e.nome)}</span>` : ''}</label>
      <label>Empresa<input name="empresa" value="${esc(d.empresa ?? '')}" maxlength="80"></label>
      <label>Cidade<input name="cidade" value="${esc(d.cidade ?? '')}" maxlength="60" placeholder="Uberlândia/MG"></label>
      <label>Ordem<input name="ordem" value="${esc(String(d.ordem ?? 0))}" inputmode="numeric" maxlength="4">${e.ordem ? `<span class="e">${esc(e.ordem)}</span>` : ''}</label>
      <label style="grid-column:1 / -1">Depoimento (as palavras da pessoa)<textarea name="texto" maxlength="400" rows="3" required style="font:inherit;font-size:13.5px;padding:7px 10px;border:1px solid var(--borda);border-radius:8px;resize:vertical">${esc(d.texto ?? '')}</textarea>${e.texto ? `<span class="e">${esc(e.texto)}</span>` : ''}</label>
      <label style="grid-column:span 2">Consentimento (como e quando autorizou)<input name="consentimento" value="${esc(d.consentimento ?? '')}" maxlength="120" placeholder="WhatsApp 27/09/2026" required>${e.consentimento ? `<span class="e">${esc(e.consentimento)}</span>` : ''}</label>
      <label>No site<select name="publicado"><option value="0"${!d.publicado ? ' selected' : ''}>Rascunho</option><option value="1"${d.publicado ? ' selected' : ''}>Publicado</option></select></label>`;
  const itens = lista.map((d) => `<section class="painel">
      <div style="display:flex;justify-content:space-between;gap:10px;align-items:center;margin-bottom:10px"><b>${esc(d.nome)}${d.empresa ? ` · ${esc(d.empresa)}` : ''}</b>${selo(...(d.publicado ? ['bom', 'Publicado'] : ['neutro', 'Rascunho']))}</div>
      <form class="form-l" method="post" action="/admin/depoimentos/${esc(d.id)}">
        <input type="hidden" name="form" value="${esc(form)}">
        ${campos(d)}
        <div style="display:flex;gap:8px"><button type="submit" name="acao" value="salvar">Salvar</button><button type="submit" name="acao" value="remover" class="bt-x" style="color:#A8380A">Remover</button></div>
      </form></section>`).join('');
  const corpo = `<main class="adm">
    <div class="cab"><div><h1>Depoimentos do site</h1><div class="sub">Só de cliente de verdade, com autorização anotada. O site mostra até 6 publicados, na ordem (menor primeiro). Sem nenhum, a seção não aparece.</div></div></div>
    ${aviso ? `<div class="ok-l" style="margin:0">${esc(aviso)}</div>` : ''}
    <section class="painel"><h2>Novo depoimento</h2>
      <form class="form-l" method="post" action="/admin/depoimentos">
        <input type="hidden" name="form" value="${esc(form)}">
        ${campos(valores, erros)}
        <div><button type="submit">Adicionar</button></div>
      </form></section>
    ${itens || '<section class="painel"><div class="sub">Nenhum depoimento ainda. Peça aos clientes que mais usam (a aba Clientes mostra quem são) e anote a autorização.</div></section>'}
  </main>`;
  return pagina('Depoimentos', corpo, { admin, ativo: 'depoimentos', form, nonce });
}
