/**
 * As telas dos horizontes 2 e 3 (PROPOSTA-ESTRATEGICA-2026-10.md):
 * orçamento × realizado, projeção de 12 meses, "como foi o mês", tarefas
 * (Control Tower), aprovações e alçadas, auditoria, contratos, comissões e
 * metas, conciliação bancária, integrações (API e webhooks), reposição e
 * pedidos de compra.
 */
import { esc, moldura, topo, SCRIPT } from './html.js';
import { ESTILO_CADASTRO } from './html-cadastro.js';
import { textoParaHtml } from './html-perguntas.js';
import { NOME_DA_SITUACAO, ABERTOS } from './reposicao.js';

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const reais0 = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
const data = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—');
const quando = (d) => (d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const mesRot = (ym) => `${MESES[Number(ym.slice(5, 7)) - 1]}/${ym.slice(2, 4)}`;

const ESTILO = `
.cor{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px;vertical-align:middle}
.cor.verde{background:var(--entra)}.cor.ambar{background:var(--ambar)}.cor.vermelho{background:var(--barro)}.cor.cinza{background:var(--apagado)}.cor.azul{background:var(--marinho-3)}
.neg{color:var(--barro)}.pos{color:var(--entra)}
.nota{display:inline-block;min-width:30px;text-align:center;font-size:12px;font-weight:700;border-radius:8px;padding:1px 6px;margin-right:4px;color:#fff;background:var(--apagado)}
.nota.alta{background:var(--entra)}.nota.media{background:var(--ambar)}
.kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.kpis div{background:#fff;border:1px solid var(--borda);border-radius:14px;padding:12px 14px}
.kpis small{display:block;font-size:11px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--fraco)}.kpis b{font-size:20px}
.linha-form{display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap}
.linha-form label{display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;color:var(--meio)}
.linha-form input,.linha-form select{font:inherit;font-size:14px;padding:8px 10px;border:1px solid var(--borda);border-radius:9px;background:#fff}
.barras{display:flex;align-items:flex-end;gap:4px;height:140px;padding:6px 0;border-bottom:1px solid var(--linha)}
.barras div{flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:3px;height:100%;font-size:10px;color:var(--fraco)}
.barras i{display:block;width:70%;border-radius:4px 4px 0 0;background:var(--marinho-3)}.barras i.neg{background:var(--barro)}
.token{font-family:ui-monospace,Consolas,monospace;background:var(--suave);border:1px dashed var(--borda);padding:10px;border-radius:9px;word-break:break-all}
@media(max-width:900px){.kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;

function pagina(dono, plano, aba, titulo, corpo, { nonce = null, script = '', voltar = null, sub = '' } = {}) {
  return moldura(titulo, `${topo(dono, aba, '', plano)}<style>${ESTILO_CADASTRO}${ESTILO}</style>
<main class="env">
  <div>${voltar ? `<a class="volta" href="${esc(voltar[0])}">← ${esc(voltar[1])}</a>` : ''}<h1 style="margin:4px 0 2px">${esc(titulo)}</h1>${sub ? `<div class="dica">${sub}</div>` : ''}</div>
  ${corpo}
</main>`, nonce, SCRIPT + script);
}
const avisoBox = (aviso, erro) => `${aviso ? `<div class="feito" style="background:var(--entra-fundo);border:1px solid #CFE6DC;color:var(--entra-forte);border-radius:9px;padding:10px 14px;font-size:13.5px">${esc(aviso)}</div>` : ''}${erro ? `<div class="aviso">${esc(erro)}</div>` : ''}`;
const hid = (form) => `<input type="hidden" name="form" value="${esc(form)}">`;

// ---------------------------------------------------------------- orçamento
export function paginaOrcamento({ dono, plano, r, ano, mes, acumulado, form, aviso = null, erro = null }) {
  const GR = { receita: 'Receita', deducao: 'Deduções', custo_variavel: 'Custos variáveis', despesa_fixa: 'Despesas fixas', financeiro: 'Financeiro' };
  const sel = `<form class="linha-form" method="get" action="/gerencial/orcamento"><label>Ano<input name="ano" value="${ano}" size="5"></label>
    <label>Mês<select name="mes">${MESES.map((m, i) => `<option value="${i + 1}"${i + 1 === mes ? ' selected' : ''}>${m}</option>`).join('')}</select></label>
    <label style="flex-direction:row;align-items:center;gap:6px"><input type="checkbox" name="acumulado" value="1"${acumulado ? ' checked' : ''}> acumulado no ano</label>
    <button class="bt3" type="submit">Ver</button></form>`;
  const gerar = `<form class="cx" method="post" action="/gerencial/orcamento">${hid(form)}<input type="hidden" name="acao" value="gerar"><input type="hidden" name="ano" value="${ano}">
    <h2 style="margin:0 0 6px">${r.temOrcamento ? 'Refazer' : 'Criar'} o orçamento de ${ano}</h2>
    <div class="dica" style="margin-bottom:10px">Parte do realizado de ${ano - 1}, mês a mês e por categoria, com o ajuste que você escolher. Depois dá para mudar cada valor.</div>
    <div class="linha-form"><label>Receita (%)<input name="receita" value="10" size="5"></label><label>Custos variáveis (%)<input name="custo_variavel" value="5" size="5"></label>
      <label>Despesas fixas (%)<input name="despesa_fixa" value="5" size="5"></label><button class="bt3 forte" type="submit">${r.temOrcamento ? 'Refazer' : 'Criar orçamento'}</button></div></form>`;
  const tabela = r.temOrcamento ? `<div class="cx tab"><h2 style="margin:0 0 8px">${acumulado ? `Janeiro a ${MESES[mes - 1]}` : MESES[mes - 1]} de ${ano}</h2>
    <div class="kpis" style="margin-bottom:12px">${r.grupos.filter((g) => g.orcado || g.realizado).slice(0, 3).map((g) => `<div><small><span class="cor ${g.cor}"></span>${GR[g.grupo]}</small><b>${reais0(g.realizado)}</b><div class="dica">orçado ${reais0(g.orcado)}</div></div>`).join('')}
      <div><small>Resultado</small><b class="${r.resultado.realizado < r.resultado.orcado ? 'neg' : 'pos'}">${reais0(r.resultado.realizado)}</b><div class="dica">orçado ${reais0(r.resultado.orcado)}</div></div></div>
    <table class="rel"><thead><tr><th>Categoria</th><th>Grupo</th><th class="d">Orçado</th><th class="d">Realizado</th><th class="d">Desvio</th>${acumulado ? '' : '<th>Ajustar o mês</th>'}</tr></thead><tbody>
    ${r.linhas.map((l) => `<tr><td data-r="Categoria"><span class="cor ${l.cor}"></span>${esc(l.rotulo)}</td><td data-r="Grupo">${GR[l.grupo]}</td><td data-r="Orçado" class="d">${reais(l.orcado)}</td><td data-r="Realizado" class="d">${reais(l.realizado)}</td>
      <td data-r="Desvio" class="d ${(l.grupo === 'receita' ? l.desvio < 0 : l.desvio > 0) ? 'neg' : ''}">${l.desvio >= 0 ? '+' : '−'}${reais(Math.abs(l.desvio))}${l.desvioPct !== null ? ` (${String(l.desvioPct).replace('.', ',')}%)` : ''}</td>
      ${acumulado ? '' : `<td data-r="Ajustar"><form class="linha-form" method="post" action="/gerencial/orcamento">${hid(form)}<input type="hidden" name="acao" value="valor"><input type="hidden" name="ano" value="${ano}"><input type="hidden" name="mes" value="${mes}"><input type="hidden" name="categoria" value="${esc(l.categoria)}"><input name="valor" value="${String(l.orcado).replace('.', ',')}" size="9"><button class="bt3" type="submit">OK</button></form></td>`}</tr>`).join('') || '<tr><td colspan="6">Nada orçado ou realizado no período.</td></tr>'}
    </tbody></table></div>` : '';
  return pagina(dono, plano, 'relatorios', 'Orçamento × realizado', `${avisoBox(aviso, erro)}${sel}${tabela}${gerar}`, { voltar: ['/comando', 'Command Center'], sub: 'Verde: dentro do orçado · âmbar: até 10% fora · vermelho: mais de 10% fora.' });
}

// ---------------------------------------------------------------- projeção
export function paginaProjecao({ dono, plano, p, c }) {
  const campo = (n, rot, v, dica = '') => `<label>${rot}<input name="${n}" value="${esc(String(v ?? '').replace('.', ','))}" size="7"${dica ? ` title="${esc(dica)}"` : ''}></label>`;
  const max = Math.max(1, ...p.cenario.linhas.map((l) => Math.abs(l.caixa)), ...p.base.linhas.map((l) => Math.abs(l.caixa)));
  const barras = `<div class="barras" aria-label="Caixa acumulado no cenário">${p.cenario.linhas.map((l) => `<div><i class="${l.caixa < 0 ? 'neg' : ''}" style="height:${Math.max(2, Math.round((Math.abs(l.caixa) / max) * 120))}px"></i>${mesRot(l.mes)}</div>`).join('')}</div>`;
  const tabela = (t) => `<table class="rel"><thead><tr><th>Mês</th><th class="d">Receita</th><th class="d">Margem contrib.</th><th class="d">Despesas fixas</th><th class="d">EBITDA</th><th class="d">Caixa acumulado</th></tr></thead><tbody>
    ${t.linhas.map((l) => `<tr><td data-r="Mês">${mesRot(l.mes)}</td><td data-r="Receita" class="d">${reais0(l.receita)}</td><td data-r="MC" class="d">${reais0(l.mc)}${l.mcPct !== null ? ` <span class="cinza">(${String(l.mcPct).replace('.', ',')}%)</span>` : ''}</td>
      <td data-r="Fixas" class="d">${reais0(l.fixas)}</td><td data-r="EBITDA" class="d ${l.ebitda < 0 ? 'neg' : ''}">${reais0(l.ebitda)}</td><td data-r="Caixa" class="d ${l.caixa < 0 ? 'neg' : ''}">${reais0(l.caixa)}</td></tr>`).join('')}</tbody></table>`;
  const dif = p.cenario.ebitda - p.base.ebitda;
  const corpo = `${!p.temHistorico ? '<div class="aviso">Ainda há pouco histórico (menos de 3 meses): a projeção é uma estimativa grosseira.</div>' : ''}
  <form class="cx" method="get" action="/gerencial/projecao"><h2 style="margin:0 0 8px">E se…?</h2>
    <div class="linha-form">${campo('preco', 'Preço (%)', c.preco)}${campo('volume', 'Vendas em quantidade (%)', c.volume)}${campo('custo', 'Custo da mercadoria (%)', c.custo)}
      ${campo('despesa', 'Despesa fixa nova (R$/mês)', c.novaDespesa, 'ex.: contratar alguém')}${campo('desde', 'a partir do mês (1–12)', c.novaDespesaDesde)}
      ${campo('investimento', 'Investimento único (R$)', c.investimento)}${campo('mes_inv', 'no mês (1–12)', c.investimentoMes)}${campo('caixa', 'Caixa hoje (R$)', c.caixa ?? '')}
      <button class="bt3 forte" type="submit">Simular</button></div></form>
  <div class="kpis"><div><small>Receita 12 meses</small><b>${reais0(p.cenario.receita)}</b><div class="dica">base ${reais0(p.base.receita)}</div></div>
    <div><small>EBITDA 12 meses</small><b class="${p.cenario.ebitda < 0 ? 'neg' : ''}">${reais0(p.cenario.ebitda)}</b><div class="dica">${dif >= 0 ? '+' : '−'}${reais0(Math.abs(dif))} sobre a base</div></div>
    <div><small>Caixa no fim</small><b class="${p.cenario.caixaFinal < 0 ? 'neg' : ''}">${reais0(p.cenario.caixaFinal)}</b><div class="dica">menor: ${reais0(p.cenario.menorCaixa)}</div></div>
    <div><small>Caixa negativo</small><b class="${p.cenario.primeiroNegativo ? 'neg' : 'pos'}">${p.cenario.primeiroNegativo ? mesRot(p.cenario.primeiroNegativo) : 'não'}</b><div class="dica">receita recorrente ${reais0(p.recorrente.mrr)}/mês</div></div></div>
  <div class="cx"><h2 style="margin:0 0 8px">Caixa acumulado no cenário</h2>${barras}</div>
  <div class="cx tab"><h2 style="margin:0 0 8px">Cenário, mês a mês</h2>${tabela(p.cenario)}</div>
  <div class="cx tab"><h2 style="margin:0 0 8px">Sem mudanças (base)</h2>${tabela(p.base)}
    <div class="dica" style="margin-top:8px">Base: receita média dos últimos 3 meses com a sazonalidade do ano passado; custo variável ${String(Math.round(p.drivers.pctCustoVariavel * 1000) / 10).replace('.', ',')}% da receita; despesas fixas ${reais0(p.drivers.despesaFixa)}/mês.</div></div>`;
  return pagina(dono, plano, 'relatorios', 'Projeção de 12 meses', corpo, { voltar: ['/comando', 'Command Center'], sub: 'Drivers do seu histórico; mude o cenário e veja margem, EBITDA e caixa mês a mês.' });
}

// ---------------------------------------------------------------- como foi o mês
export function paginaMes({ dono, plano, texto, r, form, aviso = null }) {
  const acoes = r.acoes.length ? `<form class="cx" method="post" action="/gerencial/mes">${hid(form)}<h2 style="margin:0 0 8px">Transformar em tarefa</h2>
    ${r.acoes.map((a, i) => `<label style="display:flex;gap:8px;align-items:center;font-size:14px;margin:6px 0"><input type="checkbox" name="acao" value="${i}" checked> ${esc(a.titulo)}</label>`).join('')}
    <button class="bt3 forte" type="submit">Criar tarefas</button> <a class="bt3" href="/tarefas">Ver tarefas</a></form>` : '';
  return pagina(dono, plano, 'relatorios', 'Como foi o mês', `${avisoBox(aviso)}<div class="cx" style="font-size:15px;line-height:1.65">${textoParaHtml(texto)}</div>${acoes}
    <div class="dica">Também pelo WhatsApp: mande <b>como foi o mês?</b></div>`, { voltar: ['/comando', 'Command Center'] });
}

// ---------------------------------------------------------------- tarefas
export function paginaTarefas({ dono, plano, tarefas, equipe, form, filtro = 'aberta', aviso = null, erro = null }) {
  const opts = (sel) => `<option value="">— ninguém —</option>${equipe.map((f) => `<option value="${esc(f.id)}"${sel === f.id ? ' selected' : ''}>${esc(f.nome)}</option>`).join('')}`;
  const linha = (t) => `<tr><td data-r="#">#${t.numero}</td><td data-r="Tarefa"><span class="cor ${t.nivel}"></span><b>${esc(t.titulo)}</b>${t.detalhe ? `<div class="dica">${esc(t.detalhe)}</div>` : ''}${t.link ? `<a class="dica" href="${esc(t.link)}">abrir →</a>` : ''}</td>
    <td data-r="Responsável e prazo">${t.situacao === 'aberta' ? `<form class="linha-form" method="post" action="/tarefas">${hid(form)}<input type="hidden" name="id" value="${esc(t.id)}"><input type="hidden" name="acao" value="atribuir">
      <select name="responsavel">${opts(t.responsavel_id)}</select><input type="date" name="prazo" value="${esc(t.prazo ?? '')}"><button class="bt3" type="submit">Salvar</button></form>` : `${esc(t.responsavel ?? '—')} · ${data(t.prazo)}`}</td>
    <td data-r="">${t.situacao === 'aberta' ? `<form method="post" action="/tarefas" style="display:flex;gap:6px;flex-wrap:wrap">${hid(form)}<input type="hidden" name="id" value="${esc(t.id)}">
      ${t.responsavel_tel ? `<button class="bt3" name="acao" value="encaminhar" type="submit">${t.encaminhada_em ? 'Reenviar' : 'Enviar no WhatsApp'}</button>` : ''}
      <button class="bt3 forte" name="acao" value="feita" type="submit">Feita</button><button class="bt3" name="acao" value="descartar" type="submit">Descartar</button></form>` : `${t.situacao === 'feita' ? '✓ feita' : 'descartada'} ${quando(t.feita_em)}`}</td></tr>`;
  const nova = `<form class="cx cad" method="post" action="/tarefas" style="padding:16px 18px">${hid(form)}<input type="hidden" name="acao" value="nova"><h2 style="margin:0 0 8px">Nova tarefa</h2>
    <div class="linha-form"><label style="flex:1;min-width:240px">O que fazer<input name="titulo" maxlength="200" required></label><label>Responsável<select name="responsavel">${opts(null)}</select></label><label>Prazo<input type="date" name="prazo"></label><button class="bt3 forte" type="submit">Criar</button></div></form>`;
  return pagina(dono, plano, 'comando', 'Tarefas', `${avisoBox(aviso, erro)}
    <div class="sel" style="display:inline-flex;gap:6px">${[['aberta', 'Abertas'], ['feita', 'Feitas'], ['todas', 'Todas']].map(([k, r]) => `<a class="bt3${k === filtro ? ' forte' : ''}" href="/tarefas?s=${k}">${r}</a>`).join('')}</div>
    <div class="cx tab"><table class="rel"><thead><tr><th>#</th><th>Tarefa</th><th>Responsável e prazo</th><th></th></tr></thead><tbody>${tarefas.map(linha).join('') || '<tr><td colspan="4">Nenhuma tarefa aqui.</td></tr>'}</tbody></table></div>${nova}`,
  { voltar: ['/comando', 'Command Center'], sub: 'Os alertas do sistema viram tarefa com dono e prazo. Quem recebe no WhatsApp responde <b>feito 12</b>.' });
}

// ---------------------------------------------------------------- aprovações
export function paginaAprovacoes({ dono, plano, lista, alcadas, podeDecidir, form, aviso = null, erro = null }) {
  const SIT = { pendente: '⏳ pendente', aprovada: 'aprovada', recusada: '✕ recusada', executada: '✓ executada', falhou: '⚠ aprovada, não executou' };
  const linha = (a) => `<tr><td data-r="#">#${a.numero}</td><td data-r="Pedido"><b>${esc(a.descricao)}</b><div class="dica">${esc(a.pedida_por_nome ?? '—')} · ${quando(a.criada_em)}</div></td>
    <td data-r="Valor" class="d">${a.valor ? reais(a.valor) : '—'}</td><td data-r="Situação">${SIT[a.situacao]}${a.decidida_por_nome ? `<div class="dica">${esc(a.decidida_por_nome)} · ${quando(a.decidida_em)}</div>` : ''}</td>
    <td data-r="">${a.situacao === 'pendente' && podeDecidir ? `<form method="post" action="/aprovacoes" style="display:flex;gap:6px">${hid(form)}<input type="hidden" name="numero" value="${a.numero}">
      <button class="bt3 forte" name="acao" value="aprovar" type="submit">Aprovar</button><button class="bt3" name="acao" value="recusar" type="submit">Recusar</button></form>` : ''}</td></tr>`;
  const cfg = podeDecidir ? `<form class="cx cad" method="post" action="/aprovacoes" style="padding:16px 18px">${hid(form)}<input type="hidden" name="acao" value="alcadas"><h2 style="margin:0 0 6px">Alçadas</h2>
    <div class="dica" style="margin-bottom:10px">Acima disso, quem não é aprovador precisa de aprovação. Em branco = sem trava.</div>
    <div class="linha-form"><label>Pagamento acima de (R$)<input name="pagamento" value="${alcadas.pagamento ?? ''}" size="10"></label><label>Desconto acima de (%)<input name="desconto" value="${alcadas.desconto ?? ''}" size="6"></label>
      <label style="flex-direction:row;align-items:center;gap:6px"><input type="checkbox" name="cancelamento_nota" value="1"${alcadas.cancelamento_nota ? ' checked' : ''}> Cancelar nota fiscal pede aprovação</label>
      <label style="flex-direction:row;align-items:center;gap:6px"><input type="checkbox" name="gerente_aprova" value="1"${alcadas.gerenteAprova ? ' checked' : ''}> O gerente também aprova</label>
      <button class="bt3 forte" type="submit">Salvar</button></div></form>` : '';
  return pagina(dono, plano, 'financeiro', 'Aprovações', `${avisoBox(aviso, erro)}<div class="cx tab"><table class="rel"><thead><tr><th>#</th><th>Pedido</th><th class="d">Valor</th><th>Situação</th><th></th></tr></thead><tbody>
    ${lista.map(linha).join('') || '<tr><td colspan="5">Nenhum pedido de aprovação.</td></tr>'}</tbody></table></div>${cfg}`,
  { sub: 'Aprovadores recebem cada pedido no WhatsApp e respondem <b>aprovar 5</b> ou <b>recusar 5</b>. Aprovado, executa sozinho.' });
}

// ---------------------------------------------------------------- auditoria
export function paginaAuditoria({ dono, plano, linhas, entidade, entidades }) {
  const fmt = (o) => (o ? Object.entries(o).map(([k, v]) => `<b>${esc(k)}</b>: ${esc(typeof v === 'object' ? JSON.stringify(v) : String(v ?? '—'))}`).join('<br>') : '—');
  return pagina(dono, plano, 'historico', 'Trilha de auditoria', `<form class="linha-form" method="get" action="/auditoria"><label>O quê<select name="e"><option value="">tudo</option>${entidades.map((e) => `<option${e === entidade ? ' selected' : ''}>${esc(e)}</option>`).join('')}</select></label><button class="bt3" type="submit">Filtrar</button></form>
    <div class="cx tab"><table class="rel"><thead><tr><th>Quando</th><th>Quem</th><th>O quê</th><th>Antes</th><th>Depois</th></tr></thead><tbody>
    ${linhas.map((l) => `<tr><td data-r="Quando">${quando(l.quando)}<div class="dica">${esc(l.canal ?? '')}</div></td><td data-r="Quem">${esc(l.pessoa ?? 'sistema')}</td><td data-r="O quê">${esc(l.entidade)} · ${esc(l.acao)}</td>
      <td data-r="Antes" style="font-size:12.5px">${fmt(l.antes)}</td><td data-r="Depois" style="font-size:12.5px">${fmt(l.depois)}</td></tr>`).join('') || '<tr><td colspan="5">Nada registrado ainda.</td></tr>'}
    </tbody></table></div>`, { sub: 'Mudanças de preço e custo, limites, permissões, alçadas, aprovações, contratos e integrações — com o antes e o depois. Só acrescenta; nunca apaga.' });
}

// ---------------------------------------------------------------- contratos
export function paginaContratos({ dono, plano, contratos, mrr, clientes, fornecedores, form, aviso = null, erro = null, erros = {}, valores = {} }) {
  const IND = { ipca: 'IPCA', igpm: 'IGP-M', fixo: '% fixo' };
  const linha = (c) => `<tr><td data-r="Contrato"><b>${esc(c.rotulo)}</b><div class="dica">${esc(c.cliente ?? c.fornecedor ?? '—')} · ${c.tipo === 'entrada' ? 'a receber' : 'a pagar'}</div></td>
    <td data-r="Valor" class="d">${reais(c.valor)}<div class="dica">${c.periodicidade} · dia ${c.dia}</div></td><td data-r="Vigência">${data(c.inicio)} → ${c.fim ? data(c.fim) : 'sem fim'}</td>
    <td data-r="Reajuste">${c.indice ? `${IND[c.indice]}${c.indice === 'fixo' ? ` ${String(c.pct).replace('.', ',')}%` : ''} em ${data(c.proximo_reajuste)}` : '—'}${c.reajustes?.length ? `<div class="dica">último: +${String(c.reajustes[0].pct).replace('.', ',')}% em ${data(c.reajustes[0].data)}</div>` : ''}</td>
    <td data-r="">${!c.fim || c.fim >= new Date().toISOString().slice(0, 10) ? `<form method="post" action="/contratos" class="linha-form">${hid(form)}<input type="hidden" name="acao" value="encerrar"><input type="hidden" name="id" value="${esc(c.id)}"><input type="date" name="fim" required><button class="bt3" type="submit">Encerrar</button></form>` : 'encerrado'}</td></tr>`;
  const e = (k) => (erros[k] ? `<div class="e">${esc(erros[k])}</div>` : '');
  const v = (k, d = '') => esc(valores[k] ?? d);
  const novo = `<form class="cx cad" method="post" action="/contratos" style="padding:16px 18px">${hid(form)}<input type="hidden" name="acao" value="novo"><h2 style="margin:0 0 10px">Novo contrato</h2>
    <div class="grade2">
      <div class="c${erros.rotulo ? ' erro' : ''}"><label>Nome</label><input name="rotulo" value="${v('rotulo')}" placeholder="Manutenção mensal — Clínica Sorriso">${e('rotulo')}</div>
      <div class="c"><label>Tipo</label><select name="tipo"><option value="entrada">A receber (cliente)</option><option value="saida"${valores.tipo === 'saida' ? ' selected' : ''}>A pagar (fornecedor)</option></select></div>
      <div class="c"><label>Cliente</label><select name="cliente"><option value="">—</option>${clientes.map((c) => `<option value="${esc(c.id)}"${valores.cliente === c.id ? ' selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></div>
      <div class="c"><label>Fornecedor</label><select name="fornecedor"><option value="">—</option>${fornecedores.map((f) => `<option value="${esc(f.id)}"${valores.fornecedor === f.id ? ' selected' : ''}>${esc(f.nome)}</option>`).join('')}</select></div>
      <div class="c${erros.valor ? ' erro' : ''}"><label>Valor (R$)</label><input name="valor" value="${v('valor')}" inputmode="decimal">${e('valor')}</div>
      <div class="c"><label>Periodicidade</label><select name="periodicidade"><option value="mensal">Mensal</option><option value="anual"${valores.periodicidade === 'anual' ? ' selected' : ''}>Anual</option></select></div>
      <div class="c${erros.dia ? ' erro' : ''}"><label>Dia do vencimento</label><input name="dia" value="${v('dia', '10')}" inputmode="numeric">${e('dia')}</div>
      <div class="c${erros.inicio ? ' erro' : ''}"><label>Início</label><input type="date" name="inicio" value="${v('inicio')}">${e('inicio')}</div>
      <div class="c${erros.fim ? ' erro' : ''}"><label>Fim (opcional)</label><input type="date" name="fim" value="${v('fim')}">${e('fim')}</div>
      <div class="c"><label>Reajuste anual</label><select name="indice"><option value="">Sem reajuste</option><option value="ipca"${valores.indice === 'ipca' ? ' selected' : ''}>IPCA (Banco Central)</option><option value="igpm"${valores.indice === 'igpm' ? ' selected' : ''}>IGP-M (Banco Central)</option><option value="fixo"${valores.indice === 'fixo' ? ' selected' : ''}>% fixo</option></select></div>
      <div class="c${erros.pct ? ' erro' : ''}"><label>% fixo (se for o caso)</label><input name="pct" value="${v('pct')}">${e('pct')}</div>
    </div><div class="fim"><button class="bt3 forte" type="submit">Criar contrato</button><span class="dica">As contas de cada mês saem sozinhas (como as contas fixas).</span></div></form>`;
  return pagina(dono, plano, 'financeiro', 'Contratos', `${avisoBox(aviso, erro)}
    <div class="kpis"><div><small>Receita recorrente</small><b>${reais0(mrr.mrr)}</b><div class="dica">por mês · ${mrr.contratos} contrato${mrr.contratos === 1 ? '' : 's'}</div></div></div>
    <div class="cx tab"><table class="rel"><thead><tr><th>Contrato</th><th class="d">Valor</th><th>Vigência</th><th>Reajuste</th><th></th></tr></thead><tbody>${contratos.map(linha).join('') || '<tr><td colspan="5">Nenhum contrato.</td></tr>'}</tbody></table>
    <form method="post" action="/contratos" style="margin-top:10px">${hid(form)}<input type="hidden" name="acao" value="reajustar"><button class="bt3" type="submit">Aplicar os reajustes vencidos agora</button></form></div>${novo}`,
  { sub: 'Mensalidades com vigência e reajuste anual automático pelo IPCA ou IGP-M. Reajuste e fim de contrato viram tarefa 30 dias antes.' });
}

// ---------------------------------------------------------------- comissões
export function paginaComissoes({ dono, plano, c, form, aviso = null, erro = null, podeEditar = true }) {
  const linha = (l) => `<tr><td data-r="#">${l.posicao}º</td><td data-r="Pessoa"><b>${esc(l.nome)}</b></td><td data-r="Vendido" class="d">${reais(l.vendido)}<div class="dica">${l.vendas} venda${l.vendas === 1 ? '' : 's'}</div></td>
    <td data-r="Meta" class="d">${l.meta ? `${reais0(l.meta)}<div class="dica">${String(l.metaPct).replace('.', ',')}%${l.faltaMeta ? ` · faltam ${reais0(l.faltaMeta)}` : ' · ✓'}</div>` : '—'}</td>
    <td data-r="Recebido" class="d">${reais(l.recebido)}</td><td data-r="Comissão" class="d"><b>${reais(l.comissao)}</b>${l.pct ? `<div class="dica">${String(l.pct).replace('.', ',')}% sobre ${l.base === 'margem' ? 'a margem' : 'a venda'}</div>` : '<div class="dica">sem regra</div>'}${l.lancada !== null ? (l.comissao - l.lancada > 0.004 ? '<div class="dica" style="color:var(--ambar)">lançada ' + reais(l.lancada) + ' · falta ' + reais(l.comissao - l.lancada) + '</div>' : '<div class="dica">✓ lançada</div>') : ''}</td>
    ${podeEditar ? `<td data-r="Regra e meta"><form class="linha-form" method="post" action="/comissoes">${hid(form)}<input type="hidden" name="mes" value="${c.mes}"><input type="hidden" name="id" value="${esc(l.id)}"><input type="hidden" name="acao" value="regra">
      <input name="pct" value="${l.pct ?? ''}" size="4" placeholder="%"><select name="base"><option value="venda">venda</option><option value="margem"${l.base === 'margem' ? ' selected' : ''}>margem</option></select><input name="meta" value="${l.meta ?? ''}" size="8" placeholder="meta R$"><button class="bt3" type="submit">OK</button></form></td>` : ''}</tr>`;
  return pagina(dono, plano, 'equipe', 'Comissões e metas', `${avisoBox(aviso, erro)}
    <form class="linha-form" method="get" action="/comissoes"><label>Mês<input name="mes" value="${c.mes}" size="8"></label><button class="bt3" type="submit">Ver</button></form>
    <div class="cx tab"><table class="rel"><thead><tr><th></th><th>Vendedor</th><th class="d">Vendido</th><th class="d">Meta</th><th class="d">Recebido</th><th class="d">Comissão</th>${podeEditar ? '<th>Regra e meta</th>' : ''}</tr></thead><tbody>
    ${c.linhas.map(linha).join('') || '<tr><td colspan="7">Nenhum vendedor com vendas neste mês.</td></tr>'}</tbody>
    <tfoot><tr><td></td><td><b>Total</b></td><td></td><td></td><td></td><td class="d"><b>${reais(c.total)}</b></td>${podeEditar ? '<td></td>' : ''}</tr></tfoot></table>
    ${podeEditar ? `<form method="post" action="/comissoes" style="margin-top:12px" class="linha-form">${hid(form)}<input type="hidden" name="acao" value="lancar"><input type="hidden" name="mes" value="${c.mes}"><label>Vencimento<input type="date" name="vencimento"></label><button class="bt3 forte" type="submit">Lançar as comissões como contas a pagar</button></form>` : ''}</div>`,
  { voltar: ['/equipe', 'Minha Equipe'], sub: 'A comissão é sobre o que foi <b>recebido</b> no mês (não sobre o vendido a prazo que ainda não entrou).' });
}

// ---------------------------------------------------------------- conciliação
const virg = (v) => String(v).replace('.', ',');
const textoDoPeriodo = (s) => (s.de === s.ate ? `de ${data(s.de)}` : `de ${data(s.de)} a ${data(s.ate)}`);
const textoDaDiferenca = (d) => (Math.abs(d) <= 0.004 ? 'bate certinho ✅' : d < 0 ? `a operadora cobrou ${reais(-d)} a mais que a taxa contratada` : `a taxa saiu ${reais(d)} menor que a prevista`);

/** A nota de confiança (0 a 100) com a cor: verde ≥ 90 (entra no lote), âmbar ≥ 70, cinza abaixo. */
const nota = (s) => `<span class="nota ${s.confianca >= 90 ? 'alta' : s.confianca >= 70 ? 'media' : 'baixa'}" title="${esc(s.motivos.join(' · '))}">${s.confianca}</span>`;

export function paginaConciliacao({ dono, plano, p, cartao = new Map(), notas = new Map(), regras = [], formatoCsv = null, categorias, form, nonce, aviso = null, erro = null }) {
  const opcoes = (sel) => categorias.map((c) => `<option value="${esc(c.id)}"${c.id === sel ? ' selected' : ''}>${esc(c.rotulo)}</option>`).join('');
  const noLote = [...notas.values()].filter((n) => n.sugestao && n.sugestao.confianca >= 90).length;
  // depósito da maquininha: várias vendas no cartão de uma vez, já sem a taxa
  const doCartao = (l, s) => `<tr><td data-r="Data">${data(l.data)}</td><td data-r="Extrato">${esc(l.memo ?? '')}<div class="dica">${esc(l.conta)}</div></td><td data-r="Valor" class="d pos">${reais(l.valor)}</td>
    <td data-r="Sugestão">💳 Depósito da maquininha: <b>${s.vendas} ${s.vendas === 1 ? 'venda' : 'vendas'} no cartão</b> ${textoDoPeriodo(s)}<div class="dica">${reais(s.bruto)} bruto − ${reais(s.taxa)} de taxa prevista = ${reais(s.liquido)} · ${textoDaDiferenca(s.diferenca)}</div></td>
    <td data-r=""><form method="post" action="/conciliacao" class="linha-form">${hid(form)}<input type="hidden" name="id" value="${esc(l.id)}">${s.chaves.map((k) => `<input type="hidden" name="chave" value="${esc(k)}">`).join('')}
      <button class="bt3 forte" name="acao" value="cartao" type="submit">Confirmar</button><button class="bt3" name="acao" value="ignorar" type="submit">Ignorar</button></form></td></tr>`;
  // o lançamento mais provável (com a nota e o porquê) ou, sem par, o que criar com um clique (pela regra)
  const linha = (l) => {
    if (cartao.has(l.id)) return doCartao(l, cartao.get(l.id));
    const n = notas.get(l.id) ?? {};
    const m = n.melhor ? n.sugestao : null;
    const sug = m ? `${nota(m)} ${esc(m.categoria)}${m.quem ? ` · ${esc(m.quem)}` : ''}<div class="dica">${data(m.data)} · ${m.situacao === 'pendente' ? 'em aberto (vai dar baixa)' : 'já pago'} · ${esc(m.motivos.join(', '))}${n.alternativas > 1 ? ` · ${n.alternativas} candidatos` : ''}</div>`
      : n.regra ? `${nota(n.sugestao)} Criar em <b>${esc(categorias.find((c) => c.id === n.regra.categoria)?.rotulo ?? n.regra.categoria)}</b><div class="dica">${esc(n.regra.motivo)}</div>`
        : '<span class="dica">sem par</span>';
    return `<tr><td data-r="Data">${data(l.data)}</td><td data-r="Extrato">${esc(l.memo ?? '')}<div class="dica">${esc(l.conta)}</div></td><td data-r="Valor" class="d ${l.valor < 0 ? 'neg' : 'pos'}">${reais(l.valor)}</td>
    <td data-r="Sugestão">${sug}</td>
    <td data-r=""><form method="post" action="/conciliacao" class="linha-form">${hid(form)}<input type="hidden" name="id" value="${esc(l.id)}">
      ${m ? `<input type="hidden" name="movimento" value="${esc(m.id)}"><button class="bt3 forte" name="acao" value="confirmar" type="submit">Confirmar</button>`
        : `<select name="categoria" aria-label="Categoria do lançamento">${opcoes(n.regra?.categoria ?? null)}</select><button class="bt3 forte" name="acao" value="criar" type="submit">Criar lançamento</button>`}
      <button class="bt3" name="acao" value="ignorar" type="submit">Ignorar</button></form></td></tr>`;
  };
  const fc = formatoCsv ?? {};
  const sel = (nome, valores, atual) => `<select name="${nome}">${valores.map(([v, r]) => `<option value="${esc(v)}"${String(atual ?? '') === v ? ' selected' : ''}>${esc(r)}</option>`).join('')}</select>`;
  const csv = `<form class="cx" method="post" action="/conciliacao" id="csv-form">${hid(form)}<input type="hidden" name="acao" value="csv"><textarea name="csv" id="csv-dados" hidden></textarea>
      <h2 style="margin:0 0 6px">Importar CSV (banco ou operadora da maquininha)</h2><div class="dica" style="margin-bottom:10px">Diga onde está cada coluna — pelo nome do cabeçalho ou pelo número (1, 2, 3…). O formato fica guardado para a próxima vez. Linhas repetidas são ignoradas.</div>
      <div class="linha-form">
        <label>Nome da conta<input name="conta" value="${esc(fc.conta ?? '')}" placeholder="Banco do Brasil" size="12"></label>
        <label>Separador${sel('separador', [[';', 'ponto e vírgula (;)'], [',', 'vírgula (,)'], ['tab', 'tabulação']], fc.separador ?? ';')}</label>
        <label>Coluna da data<input name="data" value="${esc(fc.data ?? '')}" placeholder="Data" size="8" required></label>
        <label>Coluna do valor<input name="valor" value="${esc(fc.valor ?? '')}" placeholder="Valor" size="8" required></label>
        <label>Coluna da saída (se separada)<input name="saida" value="${esc(fc.saida ?? '')}" size="8"></label>
        <label>Coluna da descrição<input name="descricao" value="${esc(fc.descricao ?? '')}" placeholder="Histórico" size="8"></label>
        <label>Coluna do CPF/CNPJ<input name="documento" value="${esc(fc.documento ?? '')}" size="8"></label>
        <label>Data como${sel('formatoData', [['dmy', '31/12/2026'], ['ymd', '2026-12-31']], fc.formatoData ?? 'dmy')}</label>
        <label>Centavos com${sel('decimal', [[',', 'vírgula (1.234,56)'], ['.', 'ponto (1,234.56)']], fc.decimal ?? ',')}</label>
        <label>1ª linha${sel('cabecalho', [['1', 'é o cabeçalho'], ['0', 'já é dado']], fc.cabecalho === false ? '0' : '1')}</label>
      </div>
      <input type="file" id="csv-arq" accept=".csv,.CSV,.txt,text/csv" style="margin-top:10px"></form>`;
  const sentidos = [['qualquer', 'entrada ou saída'], ['saida', 'saída'], ['entrada', 'entrada']];
  const blocoRegras = `<div class="cx tab"><h2 style="margin:0 0 4px">Regras</h2><div class="dica" style="margin-bottom:8px">Quando a linha do banco não tem lançamento, a regra diz em que categoria criar (um clique, ou no lote). Já vem uma: <b>tarifa bancária</b> (tarifa, pacote de serviços, manutenção de conta, anuidade, IOF) → Juros e tarifas bancárias.</div>
    <table class="rel"><thead><tr><th>Se a descrição contém</th><th>Em</th><th>Categoria</th><th></th></tr></thead><tbody>
    ${regras.map((r) => `<tr><td data-r="Contém"><b>${esc(r.contem)}</b></td><td data-r="Em">${esc(sentidos.find((s) => s[0] === r.sentido)?.[1] ?? r.sentido)}</td><td data-r="Categoria">${esc(r.rotulo)}</td>
      <td><form method="post" action="/conciliacao">${hid(form)}<input type="hidden" name="acao" value="apagar_regra"><input type="hidden" name="id" value="${esc(r.id)}"><button class="bt3" type="submit">Apagar</button></form></td></tr>`).join('') || '<tr><td colspan="4">Nenhuma regra sua ainda.</td></tr>'}</tbody></table>
    <form method="post" action="/conciliacao" class="linha-form" style="margin-top:10px">${hid(form)}<input type="hidden" name="acao" value="regra">
      <label>Se a descrição contém<input name="contem" placeholder="aluguel" required></label><label>Em${sel('sentido', sentidos, 'qualquer')}</label>
      <label>Categoria<select name="categoria">${opcoes(null)}</select></label><button class="bt3 forte" type="submit">Criar regra</button></form></div>`;
  const script = `(function(){function liga(arq,dados,form){var a=document.getElementById(arq),d=document.getElementById(dados),f=document.getElementById(form);if(!a)return;a.addEventListener('change',function(){var x=a.files&&a.files[0];if(!x)return;if(x.size>3000000){alert('Arquivo grande demais.');return;}if(f.reportValidity&&!f.reportValidity())return;var r=new FileReader();r.onload=function(){var b=new Uint8Array(r.result),t;try{t=new TextDecoder('utf-8',{fatal:true}).decode(b);}catch(e){t=new TextDecoder('windows-1252').decode(b);}d.value=t;f.submit();};r.readAsArrayBuffer(x);});}liga('ofx-arq','ofx-dados','ofx-form');liga('csv-arq','csv-dados','csv-form');})();`;
  return pagina(dono, plano, 'financeiro', 'Conciliação bancária', `${avisoBox(aviso, erro)}
    <form class="cx" method="post" action="/conciliacao" id="ofx-form">${hid(form)}<input type="hidden" name="acao" value="importar"><textarea name="ofx" id="ofx-dados" hidden></textarea>
      <h2 style="margin:0 0 6px">Importar extrato (OFX)</h2><div class="dica" style="margin-bottom:10px">No app ou site do banco, exporte o extrato em <b>OFX</b> (Money/Quicken) e escolha o arquivo. Linhas repetidas são ignoradas.</div>
      <input type="file" id="ofx-arq" accept=".ofx,.OFX,application/x-ofx"></form>
    ${csv}
    <div class="kpis"><div><small>Pendentes</small><b>${p.resumo.pendente ?? 0}</b></div><div><small>Conciliadas</small><b>${p.resumo.conciliado ?? 0}</b></div><div><small>Ignoradas</small><b>${p.resumo.ignorado ?? 0}</b></div>
      <div><form method="post" action="/conciliacao">${hid(form)}<input type="hidden" name="acao" value="lote"><button class="bt3 forte" type="submit" style="width:100%"${noLote ? '' : ' disabled'}>Aceitar ${noLote} com confiança ≥ 90</button></form>
        <form method="post" action="/conciliacao" style="margin-top:6px">${hid(form)}<input type="hidden" name="acao" value="auto"><button class="bt3" type="submit" style="width:100%">Conciliar as exatas</button></form><div class="dica">mesmo valor e data, e os depósitos da maquininha que batem</div></div></div>
    <div class="dica" style="margin:-4px 0 12px">💳 Sem extrato? <a href="/conciliacao/maquininha">Concilie o depósito da maquininha digitando o valor</a> e veja o que ainda está para cair. A nota (0 a 100) soma valor exato, data perto, nome ou CPF/CNPJ de quem pagou e se é o único lançamento com esse valor.</div>
    <div class="cx tab"><table class="rel"><thead><tr><th>Data</th><th>No extrato</th><th class="d">Valor</th><th>No sistema</th><th></th></tr></thead><tbody>${p.linhas.map(linha).join('') || '<tr><td colspan="5">Nada pendente. Importe um extrato.</td></tr>'}</tbody></table></div>
    ${blocoRegras}`,
  { nonce, script, voltar: ['/financeiro', 'Financeiro'] });
}

// ---------------------------------------------------------------- maquininha
// as de pdv/venda.js (BANDEIRAS), com o "qualquer" da tabela de taxas contratadas
const BANDEIRAS_TAXA = [['*', 'Qualquer bandeira'], ['visa', 'Visa'], ['master', 'Mastercard'], ['elo', 'Elo'], ['amex', 'American Express'], ['hiper', 'Hipercard'], ['outra', 'Outra']];

/** A tabela "taxa contratada" (por bandeira, modalidade e parcelas) e o formulário para cadastrar. */
function blocoTaxasContratadas(taxas, form) {
  const nomeB = (b) => BANDEIRAS_TAXA.find((x) => x[0] === b)?.[1] ?? b;
  const parc = (t) => (t.modalidade === 'debito' ? '—' : t.parcelas_de === t.parcelas_ate ? `${t.parcelas_de}x` : `${t.parcelas_de}x a ${t.parcelas_ate}x`);
  return `<div class="cx tab"><h2 style="margin:0 0 4px">Taxa contratada</h2><div class="dica" style="margin-bottom:8px">A taxa do seu contrato com a operadora. A cada depósito conciliado, o Zappy compara a taxa cobrada com esta e avisa quando passa. A bandeira exata vale mais que "qualquer bandeira"; sem linha aqui, vale a taxa do PDV → Configurar.</div>
    <table class="rel"><thead><tr><th>Bandeira</th><th>Modalidade</th><th>Parcelas</th><th class="d">Taxa</th><th></th></tr></thead><tbody>
    ${taxas.map((t) => `<tr><td data-r="Bandeira">${esc(nomeB(t.bandeira))}</td><td data-r="Modalidade">${t.modalidade === 'debito' ? 'Débito' : 'Crédito'}</td><td data-r="Parcelas">${parc(t)}</td><td data-r="Taxa" class="d">${virg(t.pct)}%</td>
      <td><form method="post" action="/conciliacao/maquininha">${hid(form)}<input type="hidden" name="acao" value="apagar_taxa"><input type="hidden" name="id" value="${esc(t.id)}"><button class="bt3" type="submit">Apagar</button></form></td></tr>`).join('') || '<tr><td colspan="5">Nenhuma taxa cadastrada: vale a do PDV.</td></tr>'}</tbody></table>
    <form method="post" action="/conciliacao/maquininha" class="linha-form" style="margin-top:10px">${hid(form)}<input type="hidden" name="acao" value="taxa">
      <label>Bandeira<select name="bandeira">${BANDEIRAS_TAXA.map(([v, r]) => `<option value="${v}">${esc(r)}</option>`).join('')}</select></label>
      <label>Modalidade<select name="modalidade"><option value="debito">Débito</option><option value="credito">Crédito</option></select></label>
      <label>De (parcelas)<input name="de" value="1" inputmode="numeric" size="3"></label><label>Até<input name="ate" value="1" inputmode="numeric" size="3"></label>
      <label>Taxa (%)<input name="pct" inputmode="decimal" placeholder="1,99" size="6" required></label><button class="bt3 forte" type="submit">Salvar taxa</button></form></div>`;
}

export function paginaMaquininha({ dono, plano, aReceber, repasses, taxas = [], sugestao, pedido, form, hoje, aviso = null, erro = null }) {
  const limite = new Date(Date.parse(`${hoje}T12:00:00Z`) - 3 * 86400000).toISOString().slice(0, 10);
  const proximos = aReceber.dias.filter((d) => d.dia >= limite).slice(0, 15);
  const atrasados = aReceber.dias.filter((d) => d.dia < limite);
  // atrasado: com o número das vendas que não caíram (para cobrar a operadora)
  const vendasDoDia = (d) => (aReceber.unidades ?? []).filter((u) => u.dia === d.dia && u.numero).map((u) => `nº ${u.numero}`);
  const dia = (d, atrasado) => `<tr><td data-r="Dia">${data(d.dia)}${atrasado ? ` <span class="neg">· já devia ter caído</span>${vendasDoDia(d).length ? `<div class="dica">vendas ${esc(vendasDoDia(d).join(', '))}</div>` : ''}` : ''}</td><td data-r="Vendas" class="d">${d.vendas}</td><td data-r="Bruto" class="d">${reais(d.bruto)}</td><td data-r="Taxa" class="d">${reais(d.taxa)}</td><td data-r="Líquido" class="d"><b>${reais(d.liquido)}</b></td></tr>`;
  const sug = sugestao ? `<form class="cx" method="post" action="/conciliacao/maquininha">${hid(form)}<input type="hidden" name="acao" value="confirmar"><input type="hidden" name="dia" value="${esc(pedido.dia)}"><input type="hidden" name="valor" value="${esc(pedido.valor)}">
      ${sugestao.chaves.map((k) => `<input type="hidden" name="chave" value="${esc(k)}">`).join('')}
      <h2 style="margin:0 0 6px">${reais(sugestao.liquido + sugestao.diferenca)} em ${data(pedido.dia)} pagam ${sugestao.vendas} ${sugestao.vendas === 1 ? 'venda' : 'vendas'} no cartão ${textoDoPeriodo(sugestao)}</h2>
      <div class="dica" style="margin-bottom:8px">${reais(sugestao.bruto)} bruto − ${reais(sugestao.taxa)} de taxa prevista = ${reais(sugestao.liquido)} · <b>${textoDaDiferenca(sugestao.diferenca)}</b></div>
      <table class="rel"><thead><tr><th>Venda</th><th>Previsto para</th><th class="d">Bruto</th><th class="d">Taxa</th><th class="d">Líquido</th></tr></thead><tbody>
      ${sugestao.unidades.map((u) => `<tr><td data-r="Venda">${u.numero ? `nº ${u.numero}` : 'lançamento'}${u.estorno ? ' <span class="dica">(com estorno)</span>' : ''}</td><td data-r="Previsto">${data(u.dia)}</td><td data-r="Bruto" class="d">${reais(u.bruto)}</td><td data-r="Taxa" class="d">${reais(u.taxa)}</td><td data-r="Líquido" class="d">${reais(u.liquido)}</td></tr>`).join('')}</tbody></table>
      <div class="fim" style="margin-top:10px"><button class="bt3 forte" type="submit">Confirmar: o depósito pagou essas vendas</button></div></form>` : '';
  return pagina(dono, plano, 'financeiro', 'Conciliação da maquininha', `${avisoBox(aviso, erro)}
    <form class="cx" method="post" action="/conciliacao/maquininha">${hid(form)}<input type="hidden" name="acao" value="sugerir">
      <h2 style="margin:0 0 6px">Caiu um depósito da maquininha?</h2><div class="dica" style="margin-bottom:10px">Digite o valor que entrou na conta e o dia. O Zappy acha as vendas no cartão que ele paga (de um dia, de um fim de semana, ou a combinação exata) e mostra a taxa que a operadora cobrou de verdade.</div>
      <div class="linha-form"><label>Valor que caiu<input name="valor" inputmode="decimal" placeholder="1.940,20" value="${esc(pedido?.valor ?? '')}" required></label><label>Dia<input type="date" name="dia" value="${esc(pedido?.dia ?? hoje)}" required></label><button class="bt3 forte" type="submit">Achar as vendas</button></div></form>
    ${sug}
    <div class="kpis"><div><small>A receber do cartão</small><b>${reais(aReceber.dias.reduce((s, d) => s + d.liquido, 0))}</b></div><div><small>Já devia ter caído</small><b class="${aReceber.atrasado.liquido > 0 ? 'neg' : ''}">${reais(aReceber.atrasado.liquido)}</b></div>
      <div><small>Repasses conciliados</small><b>${repasses.length}</b></div><div><small>Taxa a mais cobrada</small><b>${reais(repasses.filter((r) => r.diferenca < 0).reduce((s, r) => s - r.diferenca, 0))}</b></div></div>
    ${atrasados.length ? `<div class="cx tab"><h2 style="margin:0 0 4px">Já devia ter caído</h2><div class="dica" style="margin-bottom:8px">Passou do dia previsto e não foi conciliado. Confira no extrato: se caiu, concilie acima; se não caiu, fale com a operadora.</div>
      <table class="rel"><thead><tr><th>Previsto para</th><th class="d">Vendas</th><th class="d">Bruto</th><th class="d">Taxa</th><th class="d">Líquido</th></tr></thead><tbody>${atrasados.map((d) => dia(d, true)).join('')}</tbody></table></div>` : ''}
    <div class="cx tab"><h2 style="margin:0 0 8px">Próximos depósitos</h2><table class="rel"><thead><tr><th>Previsto para</th><th class="d">Vendas</th><th class="d">Bruto</th><th class="d">Taxa</th><th class="d">Líquido</th></tr></thead><tbody>${proximos.map((d) => dia(d, false)).join('') || '<tr><td colspan="5">Nada a receber do cartão.</td></tr>'}</tbody></table></div>
    <div class="cx tab"><h2 style="margin:0 0 8px">Repasses conciliados</h2><table class="rel"><thead><tr><th>Dia</th><th class="d">Depositado</th><th class="d">Vendas</th><th class="d">Taxa prevista</th><th class="d">Taxa contratada</th><th class="d">Taxa cobrada</th><th></th></tr></thead><tbody>
    ${repasses.map((r) => `<tr><td data-r="Dia">${data(r.data)}${r.do_extrato ? ' <span class="dica">· extrato</span>' : ''}</td><td data-r="Depositado" class="d">${reais(r.depositado)}</td><td data-r="Vendas" class="d">${r.vendas}</td>
      <td data-r="Prevista" class="d">${reais(r.taxa_prevista)}${r.pctPrevisto !== null ? ` <span class="dica">(${virg(r.pctPrevisto)}%)</span>` : ''}</td>
      <td data-r="Contratada" class="d">${r.taxa_contratada === null ? '—' : `${reais(r.taxa_contratada)}${r.pctContratado !== null ? ` <span class="dica">(${virg(r.pctContratado)}%)</span>` : ''}`}</td>
      <td data-r="Cobrada" class="d ${r.acima > 0 || r.diferenca < -0.004 ? 'neg' : ''}">${reais(r.taxaReal)}${r.pctReal !== null ? ` <span class="dica">(${virg(r.pctReal)}%)</span>` : ''}${r.acima > 0 ? `<div class="neg">⚠️ ${reais(r.acima)} acima do contratado</div>` : ''}</td>
      <td><form method="post" action="/conciliacao/maquininha">${hid(form)}<input type="hidden" name="acao" value="desfazer"><input type="hidden" name="id" value="${esc(r.id)}"><button class="bt3" type="submit">Desfazer</button></form></td></tr>`).join('') || '<tr><td colspan="7">Nenhum ainda.</td></tr>'}</tbody></table></div>
    ${blocoTaxasContratadas(taxas, form)}`,
  { voltar: ['/conciliacao', 'Conciliação bancária'], sub: 'Um depósito da operadora paga várias vendas de uma vez, já sem a taxa. Aqui ele baixa as vendas certas e mostra se a taxa cobrada é a contratada.' });
}

// ---------------------------------------------------------------- integrações
export function paginaIntegracoes({ dono, plano, chaves, webhooks, eventos, form, tokenNovo = null, segredoNovo = null, aviso = null, erro = null, base = '' }) {
  return pagina(dono, plano, 'empresa', 'Integrações (API e webhooks)', `${avisoBox(aviso, erro)}
    ${tokenNovo ? `<div class="cx"><b>Copie a chave agora</b> — ela não aparece de novo:<div class="token" style="margin-top:8px">${esc(tokenNovo)}</div></div>` : ''}
    ${segredoNovo ? `<div class="cx"><b>Segredo do webhook</b> (para conferir a assinatura: X-Zappy-Assinatura = HMAC-SHA256 do corpo; ou, contra reenvio, X-Zappy-Assinatura-V2 = HMAC-SHA256 de "X-Zappy-Momento.corpo") — não aparece de novo:<div class="token" style="margin-top:8px">${esc(segredoNovo)}</div></div>` : ''}
    <div class="cx tab"><h2 style="margin:0 0 8px">Chaves da API</h2>
      <table class="rel"><thead><tr><th>Nome</th><th>Chave</th><th>Acesso</th><th>Uso</th><th></th></tr></thead><tbody>
      ${chaves.map((k) => `<tr><td data-r="Nome">${esc(k.nome)}</td><td data-r="Chave"><code>${esc(k.prefixo)}…</code></td><td data-r="Acesso">${k.escrita ? 'leitura e escrita' : 'só leitura'}</td><td data-r="Uso">${k.revogada_em ? 'revogada' : k.usada_em ? `usada ${quando(k.usada_em)}` : 'nunca usada'}</td>
        <td>${k.revogada_em ? '' : `<form method="post" action="/integracoes">${hid(form)}<input type="hidden" name="acao" value="revogar"><input type="hidden" name="id" value="${esc(k.id)}"><button class="bt3" type="submit">Revogar</button></form>`}</td></tr>`).join('') || '<tr><td colspan="5">Nenhuma chave.</td></tr>'}</tbody></table>
      <form method="post" action="/integracoes" class="linha-form" style="margin-top:12px">${hid(form)}<input type="hidden" name="acao" value="chave"><label>Nome<input name="nome" placeholder="Loja virtual" required></label>
        <label style="flex-direction:row;align-items:center;gap:6px"><input type="checkbox" name="escrita" value="1"> pode criar clientes</label><button class="bt3 forte" type="submit">Criar chave</button></form>
      <div class="dica" style="margin-top:10px">Documentação: <code>GET ${esc(base)}/api/v1/vendas</code>, <code>/clientes</code>, <code>/produtos</code>, <code>/contas</code>, <code>/dre</code>; <code>POST /api/v1/clientes</code>. Cabeçalho <code>Authorization: Bearer &lt;chave&gt;</code>. Até 120 chamadas por minuto.</div></div>
    <div class="cx tab"><h2 style="margin:0 0 8px">Webhooks</h2>
      <table class="rel"><thead><tr><th>URL</th><th>Eventos</th><th>Último envio</th><th></th></tr></thead><tbody>
      ${webhooks.map((w) => `<tr><td data-r="URL"><code>${esc(w.url)}</code></td><td data-r="Eventos">${esc(w.eventos.join(', '))}</td><td data-r="Último">${w.ultimo_em ? `${w.ultimo_status} · ${quando(w.ultimo_em)}` : '—'}</td>
        <td><form method="post" action="/integracoes">${hid(form)}<input type="hidden" name="acao" value="apagar_webhook"><input type="hidden" name="id" value="${esc(w.id)}"><button class="bt3" type="submit">Apagar</button></form></td></tr>`).join('') || '<tr><td colspan="4">Nenhum webhook.</td></tr>'}</tbody></table>
      <form method="post" action="/integracoes" class="linha-form" style="margin-top:12px">${hid(form)}<input type="hidden" name="acao" value="webhook"><label style="flex:1;min-width:260px">URL (https)<input name="url" placeholder="https://minhaloja.com/zappy" required></label>
        ${eventos.map((e) => `<label style="flex-direction:row;align-items:center;gap:6px"><input type="checkbox" name="eventos" value="${esc(e)}" checked> ${esc(e)}</label>`).join('')}<button class="bt3 forte" type="submit">Adicionar</button></form></div>`,
  { voltar: ['/empresa', 'Minha Empresa'], sub: 'Ligue o Zappy Core à sua loja virtual, planilhas ou outros sistemas.' });
}

// ---------------------------------------------------------------- reposição e pedidos
export function paginaReposicao({ dono, plano, s, pedidos, form, aviso = null, erro = null }) {
  const grupo = (g) => `<form class="cx tab" method="post" action="/compras/reposicao">${hid(form)}<input type="hidden" name="acao" value="pedido"><input type="hidden" name="fornecedor" value="${esc(g.fornecedorId ?? '')}">
    <h2 style="margin:0 0 8px">${esc(g.fornecedor)} <span class="dica">· ${reais(g.total)} a custo</span></h2>
    <table class="rel"><thead><tr><th>Produto</th><th class="d">Estoque</th><th class="d">A caminho</th><th class="d">Vende/dia</th><th class="d">Dura</th><th class="d">Pedir</th></tr></thead><tbody>
    ${g.itens.map((i) => `<tr><td data-r="Produto">${esc(i.nome)}</td><td data-r="Estoque" class="d">${String(i.estoque).replace('.', ',')}</td>
      <td data-r="A caminho" class="d">${(i.transito ?? 0) + (i.pedido ?? 0) > 0 ? `${[i.pedido ? `${String(i.pedido).replace('.', ',')} em pedido` : '', i.transito ? `${String(i.transito).replace('.', ',')} em transferência` : ''].filter(Boolean).join(' · ')}` : '—'}</td><td data-r="Vende/dia" class="d">${String(i.porDia).replace('.', ',')}</td>
      <td data-r="Dura" class="d ${i.diasDeEstoque !== null && i.diasDeEstoque <= 7 ? 'neg' : ''}">${i.diasDeEstoque === null ? '—' : `${i.diasDeEstoque} dias`}</td>
      <td data-r="Pedir" class="d"><input type="hidden" name="produto" value="${esc(i.id)}"><input type="hidden" name="nome" value="${esc(i.nome)}"><input type="hidden" name="custo" value="${i.custo ?? 0}"><input name="qtd" value="${i.quantidade}" size="5"></td></tr>`).join('')}
    </tbody></table><div class="fim" style="margin-top:10px"><button class="bt3 forte" type="submit">Criar pedido de compra</button></div></form>`;
  return pagina(dono, plano, 'estoque', 'Reposição e pedidos de compra', `${avisoBox(aviso, erro)}
    ${s.porFornecedor.map(grupo).join('') || '<div class="cx">Nada para repor agora: o estoque cobre o prazo de entrega + 30 dias de venda.</div>'}
    <div class="cx tab"><h2 style="margin:0 0 8px">Pedidos</h2><table class="rel"><thead><tr><th>Nº</th><th>Fornecedor</th><th class="d">Total</th><th>Situação</th><th></th></tr></thead><tbody>
    ${pedidos.map((p) => `<tr><td data-r="Nº">${p.numero}</td><td data-r="Fornecedor">${esc(p.fornecedor ?? '—')}</td><td data-r="Total" class="d">${reais(p.total)}</td><td data-r="Situação">${esc(NOME_DA_SITUACAO[p.situacao] ?? p.situacao)} · ${quando(p.criado_em)}</td>
      <td><form method="post" action="/compras/reposicao" style="display:flex;gap:6px;flex-wrap:wrap">${hid(form)}<input type="hidden" name="id" value="${esc(p.id)}">
        ${p.situacao === 'rascunho' ? `${p.fornecedor_tel ? `<button class="bt3" name="acao" value="whatsapp" type="submit">Mandar no WhatsApp</button>` : ''}<button class="bt3" name="acao" value="enviado" type="submit">Marcar enviado</button>` : ''}
        ${['enviado', 'parcial'].includes(p.situacao) ? '<button class="bt3 forte" name="acao" value="recebido" type="submit">Encerrar como recebido</button>' : ''}${ABERTOS.includes(p.situacao) ? '<button class="bt3" name="acao" value="cancelado" type="submit">Cancelar</button>' : ''}</form></td></tr>`).join('') || '<tr><td colspan="5">Nenhum pedido ainda.</td></tr>'}
    </tbody></table><div class="dica" style="margin-top:8px">O pedido muda sozinho para "chegou parte" ou "recebido" quando você dá entrada na nota do fornecedor (Estoque → Entrada pela nota).</div></div>`, { voltar: ['/estoque', 'Estoque'], sub: 'Giro dos últimos 60 dias × (prazo de entrega do fornecedor + 30 dias) + estoque mínimo − estoque atual − o que já está a caminho (pedidos abertos e transferências).' });
}

// ---------------------------------------------------------------- grade (tamanho e cor)
const qtd = (v) => String(Math.round(Number(v ?? 0) * 1000) / 1000).replace('.', ',');
const ESTILO_GRADE = `<style>.mtz{border-collapse:collapse;width:100%}.mtz th,.mtz td{border:1px solid var(--linha);padding:6px 8px;text-align:center;font-size:13px}
.mtz th{background:#F7F9FC;font-weight:600}.mtz td.zero{background:#FDF1EB}.mtz td.baixo{background:#FFF7E6}.mtz td .v{display:block;font-size:10.5px;color:var(--fraco)}
.mtz input{width:64px;font:inherit;font-size:13px;padding:5px 6px;border:1px solid var(--borda);border-radius:7px;text-align:right}.rk{display:flex;gap:6px;flex-wrap:wrap}.rk span{background:#F1F4F9;border-radius:999px;padding:3px 10px;font-size:12px}</style>`;

export function paginaGrades({ dono, plano, grades, valores = {}, erros = {}, form, podeEditar, aviso = null, erro = null }) {
  const campo = (nome, rot, extra = '') => `<label>${rot}<input name="${nome}" value="${esc(valores[nome] ?? '')}" ${extra}>${erros[nome] ? `<span class="neg" style="font-weight:500">${esc(erros[nome])}</span>` : ''}</label>`;
  return pagina(dono, plano, 'produtos', 'Produtos com grade', `${ESTILO_GRADE}${avisoBox(aviso, erro)}
    ${podeEditar ? `<form class="cx" method="post" action="/produtos/grades">${hid(form)}<input type="hidden" name="acao" value="criar">
      <h2 style="margin:0 0 6px">Nova grade</h2><div class="dica" style="margin-bottom:10px">Cada combinação vira um produto com o próprio estoque e código: "Camiseta Básica M Preta". No PDV e no WhatsApp ela se vende como qualquer produto.</div>
      <div class="linha-form">${campo('nome', 'Modelo', 'placeholder="Camiseta Básica" required style="min-width:220px"')}${campo('categoria', 'Categoria', 'placeholder="Roupas"')}
        ${campo('preco', 'Preço', 'inputmode="decimal" placeholder="59,90" required size="8"')}${campo('custo', 'Custo', 'inputmode="decimal" placeholder="25,00" size="8"')}${campo('minimo', 'Mínimo por variação', 'inputmode="decimal" size="6"')}</div>
      <div class="linha-form" style="margin-top:10px">${campo('eixo1_nome', 'Eixo 1', `placeholder="Tamanho" size="10"`)}${campo('eixo1_valores', 'Valores', 'placeholder="P, M, G, GG" style="min-width:240px"')}</div>
      <div class="linha-form" style="margin-top:10px">${campo('eixo2_nome', 'Eixo 2 (opcional)', `placeholder="Cor" size="10"`)}${campo('eixo2_valores', 'Valores', 'placeholder="Preta, Branca, Azul" style="min-width:240px"')}</div>
      <label style="display:flex;gap:6px;align-items:center;margin-top:10px;font-size:13px"><input type="checkbox" name="codigos" value="1" checked> Gerar código de barras interno para cada variação (para etiquetar e ler no PDV)</label>
      <div style="margin-top:12px"><button class="bt3 forte" type="submit">Criar a grade</button></div></form>` : ''}
    <div class="cx tab"><table class="rel"><thead><tr><th>Modelo</th><th>Grade</th><th class="d">Variações</th><th class="d">Em estoque</th><th class="d">Vendidas (90 dias)</th><th></th></tr></thead><tbody>
    ${grades.map((g) => `<tr><td data-r="Modelo"><a href="/produtos/grades/${esc(g.id)}"><b>${esc(g.nome)}</b></a>${g.categoria ? `<div class="dica">${esc(g.categoria)}</div>` : ''}</td>
      <td data-r="Grade">${g.eixos.map((e) => `${esc(e.nome)}: ${esc(e.valores.join(', '))}`).join('<br>')}</td><td data-r="Variações" class="d">${g.variacoes}${g.zeradas ? ` <span class="neg">(${g.zeradas} zeradas)</span>` : ''}</td>
      <td data-r="Estoque" class="d">${qtd(g.estoque)}</td><td data-r="Vendidas" class="d">${qtd(g.vendidos)}</td><td><a class="bt3" href="/produtos/grades/${esc(g.id)}">Abrir</a></td></tr>`).join('') || '<tr><td colspan="6">Nenhuma grade ainda.</td></tr>'}</tbody></table></div>`,
  { voltar: ['/produtos', 'Produtos'], sub: 'Roupa, calçado, acessório: um modelo, vários tamanhos e cores, cada um com o seu estoque.' });
}

export function paginaGrade({ dono, plano, g, form, podeEditar, podeCusto, aviso = null, erro = null }) {
  const e1 = g.eixos[0], e2 = g.eixos[1];
  const celula = (v, entrada) => {
    if (!v) return '<td class="dica">—</td>';
    const cls = v.estoque <= 0 ? 'zero' : v.minimo !== null && v.estoque <= v.minimo ? 'baixo' : '';
    return `<td class="${cls}" title="${esc(v.nome)}">${entrada ? `<input name="q_${esc(v.id)}" inputmode="decimal" placeholder="+0" aria-label="Chegaram de ${esc(v.nome)}">` : `<b>${qtd(v.estoque)}</b><span class="v">${v.vendidos ? `${qtd(v.vendidos)} vend.` : ''}${v.codigo ? ` · ${esc(v.codigo)}` : ''}</span>`}</td>`;
  };
  const matriz = (entrada) => `<table class="mtz"><thead><tr><th>${esc(e1.nome)}${e2 ? ` \\ ${esc(e2.nome)}` : ''}</th>${(g.colunas ?? ['Estoque']).map((c) => `<th>${esc(c)}</th>`).join('')}${entrada ? '' : '<th>Total</th>'}</tr></thead><tbody>
    ${g.linhas.map((l, k) => `<tr><th>${esc(l.valor)}</th>${l.celulas.map((v) => celula(v, entrada)).join('')}${entrada ? '' : `<td><b>${qtd(g.totais[k])}</b></td>`}</tr>`).join('')}</tbody></table>`;
  return pagina(dono, plano, 'produtos', g.nome, `${ESTILO_GRADE}${avisoBox(aviso, erro)}
    <div class="kpis"><div><small>Em estoque</small><b>${qtd(g.total)}</b></div><div><small>Vendidas (90 dias)</small><b>${qtd(g.vendidos)}</b></div>
      <div><small>Variações</small><b>${g.variacoes.length}</b></div><div><small>Preço</small><b>${g.precoUnico !== null ? reais(g.precoUnico) : 'varia'}</b></div></div>
    <div class="cx tab"><h2 style="margin:0 0 8px">Estoque por ${esc(e1.nome.toLowerCase())}${e2 ? ` e ${esc(e2.nome.toLowerCase())}` : ''}</h2>${matriz(false)}
      <div class="dica" style="margin-top:8px">Vermelho: zerado. Amarelo: no mínimo ou abaixo.</div>
      ${g.maisVendidos.map((m) => `<div style="margin-top:10px"><b style="font-size:13px">O que mais vende (${esc(m.eixo.toLowerCase())}):</b> <span class="rk">${m.ranking.map((r) => `<span>${esc(r.valor)} · ${qtd(r.vendidos)}</span>`).join('')}</span></div>`).join('')}</div>
    ${podeEditar ? `<form class="cx tab" method="post" action="/produtos/grades/${esc(g.id)}">${hid(form)}<input type="hidden" name="acao" value="entrada">
      <h2 style="margin:0 0 6px">Chegou mercadoria</h2><div class="dica" style="margin-bottom:8px">Digite quantas chegaram de cada uma (soma ao estoque).</div>${matriz(true)}
      <div class="linha-form" style="margin-top:10px">${podeCusto ? '<label>Custo por peça (opcional)<input name="custo" inputmode="decimal" size="8"></label>' : ''}<button class="bt3 forte" type="submit">Dar entrada</button></div></form>
    <div class="cx"><h2 style="margin:0 0 8px">Ajustes</h2>
      <form method="post" action="/produtos/grades/${esc(g.id)}" class="linha-form">${hid(form)}<input type="hidden" name="acao" value="preco">
        <label>Preço de todas<input name="preco" inputmode="decimal" value="${g.precoUnico !== null ? esc(String(g.precoUnico).replace('.', ',')) : ''}" required size="8"></label>${podeCusto ? `<label>Custo de todas<input name="custo" inputmode="decimal" value="${g.custoUnico !== null ? esc(String(g.custoUnico).replace('.', ',')) : ''}" size="8"></label>` : ''}<button class="bt3" type="submit">Mudar o preço</button></form>
      ${g.eixos.map((e) => `<form method="post" action="/produtos/grades/${esc(g.id)}" class="linha-form" style="margin-top:10px">${hid(form)}<input type="hidden" name="acao" value="valor"><input type="hidden" name="eixo" value="${esc(e.nome)}">
        <label>Novo valor em ${esc(e.nome)}<input name="valor" placeholder="${e === e1 ? 'GG' : 'Verde'}" required size="12"></label><button class="bt3" type="submit">Adicionar</button></form>`).join('')}
      <form method="post" action="/produtos/grades/${esc(g.id)}" class="linha-form" style="margin-top:10px">${hid(form)}<input type="hidden" name="acao" value="codigos"><button class="bt3" type="submit">Gerar códigos de barras e SKUs que faltam</button> <a class="bt3" href="/pdv/etiquetas">Imprimir etiquetas</a></form></div>` : ''}
    <div class="cx tab"><h2 style="margin:0 0 6px">Cada variação</h2><div class="dica" style="margin-bottom:8px">SKU, código de barras e preço próprio de cada uma (o PDV lê o código da variação e vende ela). Campo vazio fica como está.</div>
      <table class="rel"><thead><tr><th>Variação</th><th>SKU</th><th>Código de barras</th><th class="d">Preço</th><th class="d">Estoque</th>${podeEditar ? '<th></th>' : ''}</tr></thead><tbody>
      ${[...g.variacoes].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map((v) => podeEditar
    ? `<tr><td data-r="Variação">${esc(v.nome)}</td><td colspan="3"><form method="post" action="/produtos/grades/${esc(g.id)}" class="linha-form" style="margin:0">${hid(form)}<input type="hidden" name="acao" value="variacao"><input type="hidden" name="produto" value="${esc(v.id)}">
        <input name="sku" value="${esc(v.sku ?? '')}" size="16" aria-label="SKU de ${esc(v.nome)}"><input name="codigo" value="${esc(v.codigo ?? '')}" inputmode="numeric" size="14" aria-label="Código de barras de ${esc(v.nome)}"><input name="preco" value="${esc(String(v.preco).replace('.', ','))}" inputmode="decimal" size="7" aria-label="Preço de ${esc(v.nome)}"><button class="bt3" type="submit">Salvar</button></form></td>
        <td data-r="Estoque" class="d">${qtd(v.estoque)}</td><td></td></tr>`
    : `<tr><td data-r="Variação">${esc(v.nome)}</td><td data-r="SKU">${esc(v.sku ?? '—')}</td><td data-r="Código">${esc(v.codigo ?? '—')}</td><td data-r="Preço" class="d">${reais(v.preco)}</td><td data-r="Estoque" class="d">${qtd(v.estoque)}</td></tr>`).join('')}</tbody></table></div>`,
  { voltar: ['/produtos/grades', 'Produtos com grade'], sub: g.categoria ? esc(g.categoria) : '' });
}

// ---------------------------------------------------------------- estoque entre lojas
export function paginaLojas({ dono, plano, casaId, e, transferencias, form, podeMover, aviso = null, erro = null }) {
  const nomeLoja = Object.fromEntries(e.lojas.map((l) => [l.id, l.nome]));
  if (e.lojas.length < 2) {
    return pagina(dono, plano, 'estoque', 'Estoque nas lojas', `${avisoBox(aviso, erro)}<div class="cx"><h2 style="margin:0 0 6px">Você tem uma loja só</h2>
      <div class="dica">Cada filial é uma empresa do grupo, com o próprio estoque e caixa. Cadastre a outra loja em <a href="/empresas">Minhas empresas</a> e volte aqui: o estoque de cada uma aparece lado a lado, com o que transferir.</div></div>`,
    { voltar: ['/estoque', 'Estoque'] });
  }
  const minhas = e.produtos.filter((p) => p.lojas[casaId]);
  const opcoes = minhas.map((p) => `<option value="${esc(p.lojas[casaId].id)}">${esc(p.nome)} (tem ${qtd(p.lojas[casaId].estoque)})</option>`).join('');
  const linhaForm = (k) => `<div class="linha-form" style="margin-top:6px"><label>Produto<select name="produto"><option value="">—</option>${opcoes}</select></label><label>Quantidade<input name="quantidade" inputmode="decimal" size="6"></label></div>`;
  const deAqui = e.sugestoes.filter((s) => s.de === casaId);
  return pagina(dono, plano, 'estoque', 'Estoque nas lojas', `${ESTILO_GRADE}${avisoBox(aviso, erro)}
    ${transferencias.some((t) => t.situacao === 'enviada') ? `<div class="cx tab"><h2 style="margin:0 0 8px">Em trânsito</h2><table class="rel"><thead><tr><th>Nº</th><th>De → para</th><th class="d">Peças</th><th>Enviada</th><th></th></tr></thead><tbody>
      ${transferencias.filter((t) => t.situacao === 'enviada').map((t) => `<tr><td data-r="Nº"><a href="/estoque/transferencias/${esc(t.id)}">${t.numero}</a></td><td data-r="Lojas">${esc(t.origem)} → ${esc(t.destino)}</td><td data-r="Peças" class="d">${qtd(t.pecas)}</td><td data-r="Enviada">${quando(t.criada_em)}</td>
        <td>${podeMover ? `<form method="post" action="/estoque/transferencias/${esc(t.id)}" style="display:flex;gap:6px">${hid(form)}${t.chegando ? '<button class="bt3 forte" name="acao" value="receber" type="submit">Recebi</button>' : ''}${t.saindo ? '<button class="bt3" name="acao" value="cancelar" type="submit">Cancelar</button>' : ''}</form>` : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${deAqui.length ? `<div class="cx tab"><h2 style="margin:0 0 4px">Sugestão: mandar daqui</h2><div class="dica" style="margin-bottom:8px">A outra loja está abaixo do mínimo (ou zerada e vendendo) e aqui sobra.</div>
      <table class="rel"><thead><tr><th>Produto</th><th>Para</th><th class="d">Quantidade</th><th></th></tr></thead><tbody>${deAqui.slice(0, 30).map((s) => `<tr><td data-r="Produto">${esc(s.produto)}</td><td data-r="Para">${esc(nomeLoja[s.para])}</td><td data-r="Qtd" class="d">${qtd(s.quantidade)}</td>
        <td>${podeMover ? `<form method="post" action="/estoque/transferencias">${hid(form)}<input type="hidden" name="destino" value="${esc(s.para)}"><input type="hidden" name="produto" value="${esc(s.produtoId)}"><input type="hidden" name="quantidade" value="${s.quantidade}"><button class="bt3" type="submit">Transferir</button></form>` : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${podeMover ? `<form class="cx" method="post" action="/estoque/transferencias">${hid(form)}<h2 style="margin:0 0 6px">Nova transferência</h2>
      <div class="dica" style="margin-bottom:8px">Sai do estoque desta loja agora e entra na outra quando ela confirmar que recebeu. Entre CNPJs diferentes, emita a nota de transferência no módulo fiscal ou com o contador.</div>
      <div class="linha-form"><label>Para<select name="destino" required>${e.lojas.filter((l) => l.id !== casaId).map((l) => `<option value="${esc(l.id)}">${esc(l.nome)}</option>`).join('')}</select></label><label style="flex:1;min-width:220px">Observação<input name="observacao" maxlength="300"></label></div>
      ${[0, 1, 2, 3, 4].map(linhaForm).join('')}<div style="margin-top:10px"><button class="bt3 forte" type="submit">Enviar</button></div></form>` : ''}
    <div class="cx tab"><h2 style="margin:0 0 8px">Estoque de cada loja</h2><table class="rel"><thead><tr><th>Produto</th>${e.lojas.map((l) => `<th class="d">${esc(l.nome)}</th>`).join('')}<th class="d">Em trânsito</th><th class="d">Total do grupo</th></tr></thead><tbody>
      ${e.produtos.slice(0, 500).map((p) => `<tr><td data-r="Produto">${esc(p.nome)}</td>${e.lojas.map((l) => { const x = p.lojas[l.id]; return `<td data-r="${esc(l.nome)}" class="d ${x && x.minimo !== null && x.estoque < x.minimo ? 'neg' : ''}">${x ? `${qtd(x.estoque)}${x.chegando ? ` <span class="dica">+${qtd(x.chegando)} chegando</span>` : ''}` : '<span class="dica">—</span>'}</td>`; }).join('')}<td data-r="Em trânsito" class="d">${p.transito ? qtd(p.transito) : '<span class="dica">—</span>'}</td><td class="d"><b>${qtd(p.total)}</b></td></tr>`).join('') || `<tr><td colspan="${e.lojas.length + 3}">Nenhum produto com estoque.</td></tr>`}</tbody></table>
      <div class="dica" style="margin-top:8px">O que foi enviado e a loja ainda não confirmou conta no total do grupo (está na estrada, mas é seu).</div></div>
    <div class="cx tab"><h2 style="margin:0 0 8px">Transferências</h2><table class="rel"><thead><tr><th>Nº</th><th>De → para</th><th class="d">Peças</th><th class="d">Valor (custo)</th><th>Situação</th></tr></thead><tbody>
      ${transferencias.map((t) => `<tr><td data-r="Nº"><a href="/estoque/transferencias/${esc(t.id)}">${t.numero}</a></td><td data-r="Lojas">${esc(t.origem)} → ${esc(t.destino)}</td><td data-r="Peças" class="d">${qtd(t.pecas)}</td><td data-r="Valor" class="d">${reais(t.valor)}</td><td data-r="Situação">${{ enviada: 'em trânsito', recebida: 'recebida', cancelada: 'cancelada' }[t.situacao]} · ${quando(t.fechada_em ?? t.criada_em)}</td></tr>`).join('') || '<tr><td colspan="5">Nenhuma ainda.</td></tr>'}</tbody></table></div>`,
  { voltar: ['/estoque', 'Estoque'], sub: 'O estoque de cada filial lado a lado, o que mandar de uma para outra, e as transferências.' });
}

export function paginaTransferencia({ dono, plano, t, nonce }) {
  return pagina(dono, plano, 'estoque', `Transferência nº ${t.numero}`, `<div class="cx tab"><div style="margin-bottom:8px"><b>${esc(t.origem)} → ${esc(t.destino)}</b> · ${{ enviada: 'em trânsito', recebida: 'recebida', cancelada: 'cancelada' }[t.situacao]} · enviada ${quando(t.criada_em)}${t.observacao ? `<div class="dica">${esc(t.observacao)}</div>` : ''}</div>
    <table class="rel"><thead><tr><th>Produto</th><th>Código</th><th class="d">Quantidade</th><th class="d">Custo</th></tr></thead><tbody>${t.itens.map((i) => `<tr><td data-r="Produto">${esc(i.nome)}</td><td data-r="Código">${esc(i.codigo_barras ?? '—')}</td><td data-r="Qtd" class="d">${qtd(i.quantidade)}</td><td data-r="Custo" class="d">${reais(i.quantidade * i.custo)}</td></tr>`).join('')}</tbody></table>
    <div class="dica" style="margin-top:10px">Conferido por: ______________________ &nbsp; Data: ____/____/______</div></div>
    <div><button class="bt3" type="button" data-imprimir>Imprimir a guia</button></div>`,
  { voltar: ['/estoque/lojas', 'Estoque nas lojas'], nonce, script: `document.querySelector('[data-imprimir]').addEventListener('click',function(){window.print();});` });
}

// ---------------------------------------------------------------- depósitos da empresa
/** `e` = estoquePorDeposito (deposito.js). */
export function paginaDepositos({ dono, plano, e, form, podeMover, aviso = null, erro = null }) {
  const extras = e.depositos.filter((d) => !d.principal);
  const ativos = e.depositos.filter((d) => d.ativo);
  const opcoes = ativos.map((d) => `<option value="${esc(d.id ?? '')}">${esc(d.nome)}</option>`).join('');
  const comSaldo = e.linhas.filter((l) => Object.values(l.em).some((x) => x !== 0));
  return pagina(dono, plano, 'estoque', 'Depósitos', `${avisoBox(aviso, erro)}
    ${podeMover ? `<form class="cx linha-form" method="post" action="/estoque/depositos">${hid(form)}<input type="hidden" name="acao" value="criar">
      <label>Novo depósito<input name="nome" placeholder="Depósito dos fundos" maxlength="60" required></label>
      ${extras.length ? '' : `<label>Nome do principal (onde está o estoque hoje)<input name="principal" value="Loja" maxlength="60"></label>`}
      <button class="bt3 forte" type="submit">Criar</button></form>` : ''}
    ${extras.length ? `${podeMover ? `<form class="cx linha-form" method="post" action="/estoque/depositos">${hid(form)}<input type="hidden" name="acao" value="transferir">
      <label>Produto<select name="produto">${e.linhas.map((l) => `<option value="${esc(l.id)}">${esc(l.nome)}</option>`).join('')}</select></label>
      <label>De<select name="de">${opcoes}</select></label><label>Para<select name="para">${opcoes}</select></label>
      <label>Quantidade<input name="quantidade" inputmode="decimal" size="6" required></label>
      <button class="bt3 forte" type="submit">Transferir</button><span class="dica">Entre depósitos da mesma empresa a mercadoria chega na hora (o lote vai junto).</span></form>` : ''}
    <div class="cx tab"><table class="rel"><thead><tr><th>Produto</th>${e.depositos.map((d) => `<th class="d">${esc(d.nome)}${d.ativo ? '' : ' (desativado)'}</th>`).join('')}<th class="d">Total</th></tr></thead><tbody>
      ${comSaldo.map((l) => `<tr><td data-r="Produto">${esc(l.nome)}</td>${e.depositos.map((d) => `<td data-r="${esc(d.nome)}" class="d${(l.em[d.chave] ?? 0) < 0 ? ' neg' : ''}">${qtd(l.em[d.chave] ?? 0)}</td>`).join('')}<td data-r="Total" class="d"><b>${qtd(l.estoque)}</b></td></tr>`).join('') || `<tr><td colspan="${e.depositos.length + 2}">Nenhum produto com estoque.</td></tr>`}
    </tbody></table></div>
    ${podeMover ? `<div class="cx"><h2 style="margin:0 0 8px">Desativar um depósito</h2><div class="dica" style="margin-bottom:8px">Só depósito vazio, sem caixa aberto vendendo dele.</div>
      ${extras.filter((d) => d.ativo).map((d) => `<form method="post" action="/estoque/depositos" style="display:inline-block;margin:0 6px 6px 0">${hid(form)}<input type="hidden" name="acao" value="desativar"><input type="hidden" name="id" value="${esc(d.id)}"><button class="bt3" type="submit">Desativar ${esc(d.nome)}</button></form>`).join('')}</div>` : ''}`
    : '<div class="cx">Tudo está num lugar só. Crie um depósito quando guardar mercadoria fora da loja (os fundos, um galpão): o caixa do PDV escolhe de qual depósito vende.</div>'}`,
  { voltar: ['/estoque', 'Estoque'], sub: 'O estoque de cada produto em cada lugar. O total da empresa é a soma.' });
}

// ---------------------------------------------------------------- lote e validade
/** `a` = alertasDeValidade, `l` = lotesDaCasa (lote.js). */
export function paginaLotes({ dono, plano, a, l, depositos = [], form, podeMover, podeCusto, aviso = null, erro = null }) {
  const dia = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
  const linhaAlerta = (x) => `<tr><td data-r="Produto">${esc(x.produto)}</td><td data-r="Lote">${esc(x.lote)}</td><td data-r="Depósito">${esc(x.deposito)}</td>
    <td data-r="Validade" class="${x.dias < 0 ? 'neg' : ''}">${dia(x.validade)} <span class="dica">(${x.dias < 0 ? `venceu há ${-x.dias} dia${x.dias === -1 ? '' : 's'}` : x.dias === 0 ? 'vence hoje' : `faltam ${x.dias} dia${x.dias === 1 ? '' : 's'}`})</span></td>
    <td data-r="Saldo" class="d">${qtd(x.quantidade)}</td><td data-r="Valor" class="d">${reais(x.valor)}</td></tr>`;
  const tabela = (titulo, lista, vazio) => `<div class="cx tab"><h2 style="margin:0 0 8px">${titulo}</h2><table class="rel"><thead><tr><th>Produto</th><th>Lote</th><th>Depósito</th><th>Validade</th><th class="d">Saldo</th><th class="d">Valor (custo)</th></tr></thead><tbody>
    ${lista.map(linhaAlerta).join('') || `<tr><td colspan="6">${vazio}</td></tr>`}</tbody></table></div>`;
  const controlam = l.produtos.filter((p) => p.controla_lote);
  return pagina(dono, plano, 'estoque', 'Lote e validade', `${avisoBox(aviso, erro)}
    <div class="kpis"><div class="kpi"><small>Vencidos com saldo</small><b class="${a.total.vencidos ? 'neg' : ''}">${a.total.vencidos}</b><span class="dica">${reais(a.total.valorVencido)} parados</span></div>
      <div class="kpi"><small>Vencem em 30 dias</small><b>${a.total.vencendo}</b><span class="dica">${reais(a.total.valorVencendo)} até ${dia(a.ate)}</span></div>
      <div class="kpi"><small>Produtos com lote</small><b>${controlam.length}</b><span class="dica">a venda tira o que vence primeiro</span></div></div>
    ${tabela('Vencidos com saldo', a.vencidos, 'Nenhum lote vencido com saldo.')}
    ${tabela('Vencem nos próximos 30 dias', a.vencendo, 'Nada vence nos próximos 30 dias.')}
    ${podeMover ? `<form class="cx linha-form" method="post" action="/estoque/lotes">${hid(form)}<input type="hidden" name="acao" value="entrada">
      <h2 style="margin:0 0 6px;width:100%">Entrada com lote</h2>
      <label>Produto<select name="produto">${l.produtos.map((p) => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select></label>
      <label>Quantidade<input name="quantidade" inputmode="decimal" size="6" required></label><label>Lote<input name="lote" maxlength="40" required size="10"></label>
      <label>Validade<input name="validade" placeholder="dd/mm/aaaa" size="10"></label>${podeCusto ? '<label>Custo (un.)<input name="custo" inputmode="decimal" size="7"></label>' : ''}
      ${depositos.length ? `<label>Depósito<select name="deposito">${depositos.map((d) => `<option value="${esc(d.id ?? '')}">${esc(d.nome)}</option>`).join('')}</select></label>` : ''}
      <button class="bt3 forte" type="submit">Dar entrada</button></form>` : ''}
    <div class="cx tab"><h2 style="margin:0 0 8px">Lotes com saldo</h2><table class="rel"><thead><tr><th>Produto</th><th>Lote</th><th>Depósito</th><th>Validade</th><th class="d">Saldo</th><th class="d">Entrou</th></tr></thead><tbody>
      ${l.lotes.map((x) => `<tr><td data-r="Produto">${esc(x.produto)}</td><td data-r="Lote">${esc(x.lote)}</td><td data-r="Depósito">${esc(x.deposito)}</td><td data-r="Validade">${dia(x.validade)}</td><td data-r="Saldo" class="d">${qtd(x.quantidade)}</td><td data-r="Entrou" class="d">${qtd(x.entrou)}</td></tr>`).join('') || '<tr><td colspan="6">Nenhum lote ainda. A entrada pela nota do fornecedor traz o lote quando a nota informa.</td></tr>'}
    </tbody></table></div>
    ${podeMover && controlam.length ? `<div class="cx"><h2 style="margin:0 0 8px">Controla lote</h2><div class="dica" style="margin-bottom:8px">Desligar faz a venda parar de tirar dos lotes deste produto.</div>
      ${controlam.map((p) => `<form method="post" action="/estoque/lotes" style="display:inline-block;margin:0 6px 6px 0">${hid(form)}<input type="hidden" name="acao" value="desligar"><input type="hidden" name="produto" value="${esc(p.id)}"><button class="bt3" type="submit">${esc(p.nome)}: desligar</button></form>`).join('')}</div>` : ''}`,
  { voltar: ['/estoque', 'Estoque'], sub: 'A entrada registra o lote e a validade; a venda tira o que vence primeiro. Vencido com saldo: descarte ou devolva ao fornecedor.' });
}

// ---------------------------------------------------------------- sugestões dos agentes
/**
 * As sugestões de hoje (agentes.js), o histórico e quais agentes ligar.
 * `tipos` = TIPOS; `ativos` = os tipos que o plano tem; `teto` = { usado, teto } do mês (R$).
 */
export function paginaSugestoes({ dono, plano, hoje, historico, cfg, tipos, ordem, ativos, podeConfigurar, teto, form, aviso = null, erro = null }) {
  const SIT = { pendente: '⏳ esperando', aprovada: '✓ aprovada', recusada: '✕ recusada', expirada: 'expirou', falhou: '⚠ não executou' };
  const cartao = (p) => `<div class="cx" style="padding:14px 16px"><div style="display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap">
      <div style="flex:1;min-width:240px"><div class="dica">${esc(tipos[p.tipo]?.rotulo ?? p.tipo)} · nº ${p.numero}</div><b style="font-size:15.5px">${esc(p.titulo)}</b>
        ${p.detalhe ? `<div class="dica" style="margin-top:4px">${esc(p.detalhe)}</div>` : ''}${p.custo > 0 ? `<div class="dica">≈ ${reais(p.custo)} de WhatsApp</div>` : ''}</div>
      <form method="post" action="/sugestoes" style="display:flex;gap:6px">${hid(form)}<input type="hidden" name="numero" value="${p.numero}">
        <button class="bt3 forte" name="acao" value="sim" type="submit">Aprovar</button><button class="bt3" name="acao" value="nao" type="submit">Recusar</button></form></div></div>`;
  const linha = (h) => `<tr><td data-r="Dia">${data(h.dia)} · nº ${h.numero}</td><td data-r="Sugestão"><b>${esc(h.titulo)}</b>${h.resultado ? `<div class="dica">${esc(h.resultado)}</div>` : ''}</td>
    <td data-r="Situação">${SIT[h.situacao] ?? esc(h.situacao)}${h.decidido_por ? `<div class="dica">${esc(h.decidido_por)} · ${quando(h.decidido_em)}</div>` : ''}</td></tr>`;
  const config = podeConfigurar ? `<form class="cx cad" method="post" action="/sugestoes" style="padding:16px 18px">${hid(form)}<input type="hidden" name="acao" value="config">
    <h2 style="margin:0 0 6px">Quais agentes trabalham para você</h2>
    <label style="display:flex;gap:8px;align-items:center;font-size:14px;margin:6px 0"><input type="checkbox" name="ligado" value="1"${cfg.ligado ? ' checked' : ''}> <b>Agentes ligados</b></label>
    ${ordem.map((t) => `<label style="display:flex;gap:8px;align-items:flex-start;font-size:14px;margin:6px 0 6px 22px${ativos.includes(t) ? '' : ';opacity:.55'}"><input type="checkbox" name="tipo_${t}" value="1"${cfg.tipos[t] ? ' checked' : ''}${ativos.includes(t) ? '' : ' disabled'}>
      <span><b>${esc(tipos[t].rotulo)}</b> — ${esc(tipos[t].explica)}${ativos.includes(t) ? '' : ' <i>(não está no seu plano)</i>'}</span></label>`).join('')}
    <button class="bt3 forte" type="submit">Salvar</button></form>` : '';
  const usoTeto = teto ? `<div class="dica">Mensagens automáticas do Zappy este mês (resumo, alertas, cobranças): ${reais(teto.usado)} de ${reais(teto.teto)}. Passou disso, o que é automático fica só no painel até o dia 1º.</div>` : '';
  return pagina(dono, plano, 'comando', 'Sugestões dos agentes', `${avisoBox(aviso, erro)}
    ${hoje.length ? hoje.map(cartao).join('') : '<div class="cx">✅ Nenhuma sugestão esperando você hoje.</div>'}
    ${usoTeto}
    ${config}
    <div class="cx tab"><h2 style="margin:0 0 8px">Últimas sugestões</h2><table class="rel"><thead><tr><th>Dia</th><th>Sugestão</th><th>Situação</th></tr></thead><tbody>
      ${historico.map(linha).join('') || '<tr><td colspan="3">Nenhuma sugestão ainda.</td></tr>'}</tbody></table></div>`,
  { voltar: ['/comando', 'Command Center'], sub: 'Toda manhã os agentes olham os números e sugerem o que fazer. Vem junto do resumo no WhatsApp: responda <b>sim 1</b>, <b>sim todas</b> ou <b>não 2</b>. Nada acontece sem o seu sim.' });
}

// ---------------------------------------------------------------- créditos de campanha
/** Os créditos de campanha (creditos.js): saldo, pacotes, compras e extrato. */
export function paginaCreditos({ dono, plano, saldo, pacotes, compras, extrato, ligado, form, aviso = null, erro = null }) {
  const MOT = { compra: 'Compra', envio: 'Campanha enviada', devolucao: 'Devolvido (não saiu)', estorno: 'Estorno da compra', ajuste: 'Ajuste' };
  const card = ([cod, p]) => `<form class="cx" method="post" action="/creditos" style="padding:14px 16px;text-align:center">${hid(form)}<input type="hidden" name="pacote" value="${esc(cod)}">
    <div style="font-size:22px;font-weight:700">${p.mensagens.toLocaleString('pt-BR')}</div><div class="dica">mensagens</div>
    <div style="font-size:17px;margin:6px 0">${reais(p.preco)}</div><div class="dica" style="margin-bottom:8px">${reais(p.preco / p.mensagens)} cada</div>
    <button class="bt3 forte" type="submit">Comprar</button></form>`;
  return pagina(dono, plano, 'crm', 'Créditos de campanha', `${avisoBox(aviso, erro)}
    <div class="kpis"><div><small>Saldo</small><b class="${saldo < 0 ? 'neg' : ''}">${saldo.toLocaleString('pt-BR')}</b><span class="dica">${saldo === 1 ? 'mensagem' : 'mensagens'}</span></div></div>
    ${ligado ? '' : '<div class="aviso">O envio de campanha pelo número do Zappy ainda está sendo ligado. Os créditos comprados ficam guardados até lá.</div>'}
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px">${Object.entries(pacotes).map(card).join('')}</div>
    <div class="dica">Pague por Pix, boleto ou cartão. O crédito entra sozinho quando o pagamento é confirmado. Não vence.</div>
    ${compras.length ? `<div class="cx tab"><h2 style="margin:0 0 8px">Compras</h2><table class="rel"><thead><tr><th>Quando</th><th>Pacote</th><th class="d">Valor</th><th>Situação</th></tr></thead><tbody>
      ${compras.map((c) => `<tr><td data-r="Quando">${quando(c.criado_em)}</td><td data-r="Pacote">${c.mensagens.toLocaleString('pt-BR')} mensagens</td><td data-r="Valor" class="d">${reais(c.valor)}</td>
        <td data-r="Situação">${c.estornado_em ? 'estornada' : c.creditado_em ? '✓ creditado' : c.link ? `<a href="${esc(c.link)}" target="_blank" rel="noopener noreferrer">pagar →</a>` : 'aguardando'}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="cx tab"><h2 style="margin:0 0 8px">Extrato</h2><table class="rel"><thead><tr><th>Quando</th><th>O quê</th><th class="d">Mensagens</th></tr></thead><tbody>
      ${extrato.map((x) => `<tr><td data-r="Quando">${quando(x.criado_em)}</td><td data-r="O quê">${esc(MOT[x.motivo] ?? x.motivo)}${x.referencia && x.motivo !== 'compra' && x.motivo !== 'estorno' ? ` <span class="dica">${esc(x.referencia)}</span>` : ''}</td>
        <td data-r="Mensagens" class="d ${x.quantidade < 0 ? 'neg' : 'pos'}">${x.quantidade > 0 ? '+' : ''}${x.quantidade}</td></tr>`).join('') || '<tr><td colspan="3">Nenhum movimento ainda.</td></tr>'}</tbody></table></div>`,
  { voltar: ['/crm/campanhas', 'Campanhas'], sub: 'A campanha pelo seu WhatsApp continua de graça (o botão de cada cliente). Os créditos são para mandar de uma vez, pelo número do Zappy, para quem aceitou receber ofertas.' });
}
