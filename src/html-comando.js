/**
 * Command Center (/comando), DRE gerencial (/gerencial/dre), o detalhe de uma
 * linha (/gerencial/lancamentos) e os centros de custo (/gerencial/centros).
 * Todo número clicável leva ao detalhe — do total até o lançamento.
 */
import { esc, moldura, topo, SCRIPT, ic } from './html.js';
import { ESTILO_CADASTRO } from './html-cadastro.js';
import { GRUPOS } from './gerencial.js';
import { planoQueTem } from './planos.js';

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const reais0 = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
const pct = (v) => (v === null || v === undefined ? '—' : `${String(v).replace('.', ',')}%`);
const data = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
const varia = (a, b) => (b ? Math.round(((a - b) / Math.abs(b)) * 1000) / 10 : null);

const ESTILO = `
.cc-k{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.cc-k a,.cc-k div.k{display:block;background:#fff;border:1px solid var(--borda);border-radius:14px;padding:14px 16px;color:var(--tinta)}
.cc-k a:hover{border-color:#C9D8EE;box-shadow:0 8px 20px -16px rgba(16,27,45,.4)}
.cc-k small{display:block;font-size:11px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--fraco)}
.cc-k b{display:block;font-size:23px;letter-spacing:-.015em;margin-top:2px}
.cc-k .sub{font-size:12.5px;color:var(--meio);margin-top:2px}
.cc-k .bom{color:var(--entra)}.cc-k .ruim{color:var(--barro)}
.cc-2{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:14px}
.dre{width:100%;border-collapse:collapse;font-size:14px}
.dre td,.dre th{padding:8px 10px;border-bottom:1px solid var(--linha);text-align:right;white-space:nowrap}
.dre td:first-child,.dre th:first-child{text-align:left;white-space:normal}
.dre th{font-size:11.5px;font-weight:600;color:var(--fraco);text-transform:uppercase;letter-spacing:.04em}
.dre tr.sub td{font-weight:700;background:var(--suave)}
.dre tr.forte td{font-weight:800;font-size:15px;background:var(--realce)}
.dre tr.cat td{color:var(--meio);font-size:13px}
.dre tr.cat td:first-child{padding-left:26px}
.dre a{color:inherit}.dre a:hover{color:var(--marinho-3);text-decoration:underline}
.dre .neg{color:var(--barro)}
.alerta{display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-bottom:1px solid var(--linha);font-size:13.5px}
.alerta:last-child{border-bottom:0}
.alerta .n{flex:none;width:8px;height:8px;border-radius:50%;margin-top:6px;background:var(--ambar)}
.alerta .n.vermelho{background:var(--barro)}
.lista-r{width:100%;border-collapse:collapse;font-size:13.5px}
.lista-r td{padding:7px 4px;border-bottom:1px solid var(--linha)}
.lista-r td.d{text-align:right;white-space:nowrap}
.curva{display:inline-block;font-size:10.5px;font-weight:700;border-radius:6px;padding:1px 6px;background:var(--realce);color:var(--marinho-3)}
.curva.A{background:var(--entra-fundo);color:var(--entra-forte)}
.tranca-cc{border:1px dashed var(--borda);border-radius:14px;padding:16px;background:var(--suave);font-size:14px}
.sel{display:inline-flex;gap:4px;background:var(--suave);border:1px solid var(--borda);border-radius:10px;padding:3px;flex-wrap:wrap}
.sel a{padding:6px 12px;border-radius:8px;font-size:13px;font-weight:600;color:var(--meio)}
.sel a.on{background:#fff;color:var(--marinho);box-shadow:0 1px 2px rgba(16,24,40,.1)}
@media(max-width:1000px){.cc-k{grid-template-columns:repeat(2,minmax(0,1fr))}.cc-2{grid-template-columns:1fr}}
`;

const PERIODOS = [['mes', 'Este mês'], ['mes-anterior', 'Mês passado'], ['ano', 'Este ano']];

function seletor(base, atual, consolidar, grupo) {
  const q = (c, cons) => `${base}?p=${c}${cons ? '&todas=1' : ''}`;
  return `<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
    <div class="sel">${PERIODOS.map(([k, r]) => `<a href="${q(k, consolidar)}"${k === atual ? ' class="on"' : ''}>${r}</a>`).join('')}</div>
    ${grupo ? `<div class="sel"><a href="${q(atual, false)}"${!consolidar ? ' class="on"' : ''}>Esta empresa</a><a href="${q(atual, true)}"${consolidar ? ' class="on"' : ''}>Todas as empresas</a></div>` : ''}
  </div>`;
}

/** A tabela da DRE gerencial: cada linha leva aos lançamentos dela. */
export function tabelaDre(dre, { link = null, colunas = null } = {}) {
  const cols = colunas ?? [{ rot: 'Período', d: dre.atual }, { rot: 'Anterior', d: dre.anterior }];
  const val = (v, neg = false) => `<span class="${v < 0 ? 'neg' : ''}">${neg && v ? '−' : ''}${reais(Math.abs(v))}</span>`;
  const linkDe = (q, txt) => (link ? `<a href="${link}${q}">${txt}</a>` : txt);
  const grupo = (k, rot, sinal) => {
    const linhas = [`<tr class="sub"><td>${linkDe(`&grupo=${k}`, `${sinal} ${esc(rot)}`)}</td>${cols.map((c) => `<td>${val(c.d.grupos[k].total, sinal === '−')}</td>`).join('')}</tr>`];
    const cats = new Map();
    for (const c of cols) for (const x of c.d.grupos[k].categorias) cats.set(x.id, x.rotulo);
    for (const [id, r] of cats) {
      linhas.push(`<tr class="cat"><td>${linkDe(`&categoria=${encodeURIComponent(id)}`, esc(r))}</td>${cols.map((c) => `<td>${reais(Math.abs(c.d.grupos[k].categorias.find((x) => x.id === id)?.total ?? 0))}</td>`).join('')}</tr>`);
    }
    return linhas.join('');
  };
  const total = (rot, f, cls, pctF) => `<tr class="${cls}"><td>${rot}</td>${cols.map((c) => `<td>${val(f(c.d))}${pctF ? `<div style="font-size:11.5px;font-weight:500;color:var(--fraco)">${pct(pctF(c.d))}</div>` : ''}</td>`).join('')}</tr>`;
  return `<table class="dre"><thead><tr><th></th>${cols.map((c) => `<th>${esc(c.rot)}</th>`).join('')}</tr></thead><tbody>
    ${grupo('receita', GRUPOS[0][1], '')}
    ${grupo('deducao', GRUPOS[1][1], '−')}
    ${total('= Receita líquida', (d) => d.receitaLiquida, 'sub')}
    ${grupo('custo_variavel', GRUPOS[2][1], '−')}
    ${total('= Margem de contribuição', (d) => d.margemContribuicao, 'forte', (d) => d.margemContribuicaoPct)}
    ${grupo('despesa_fixa', GRUPOS[3][1], '−')}
    ${total('= EBITDA', (d) => d.ebitda, 'forte', (d) => d.ebitdaPct)}
    ${grupo('financeiro', GRUPOS[4][1], '−')}
    ${total('= Resultado', (d) => d.resultado, 'forte', (d) => d.resultadoPct)}
    ${cols.some((c) => c.d.distribuicao) ? `${total('− Pró-labore (retirada do dono)', (d) => -(d.distribuicao ?? 0), 'sub')}
    ${total('= Sobra no negócio', (d) => d.sobra ?? d.resultado, 'sub')}` : ''}
  </tbody></table>`;
}

function tranca(recurso) {
  const p = planoQueTem(recurso);
  return `<div class="tranca-cc">🔒 A controladoria (DRE gerencial com EBITDA, rentabilidade por cliente e vendedor, visão por unidade) está no <b>${esc(p?.nome ?? 'Empresa+')}</b>. <a href="/planos">Ver planos</a></div>`;
}

export function paginaComando({ dono, plano, d, codigo }) {
  const base = '/comando';
  const q = `p=${codigo}${d.consolidado ? '&todas=1' : ''}`;
  const at = d.dre.atual, an = d.dre.anterior;
  const vRec = varia(at.receitaLiquida, an.receitaLiquida);
  const kpi = (href, rot, valor, sub, cls = '') => `<a href="${href}"><small>${rot}</small><b class="${cls}">${valor}</b>${sub ? `<div class="sub">${sub}</div>` : ''}</a>`;
  const caixa = d.caixa;
  const unidades = d.grupo && d.porUnidade ? `<div class="cx"><h2 style="margin:0 0 8px">Unidades · ${esc(d.periodo.rotulo)}</h2>
    <table class="lista-r">${d.porUnidade.map((u) => `<tr><td>${esc(u.nome)}</td><td class="d">${reais0(u.faturamento)}</td><td class="d">margem ${pct(u.margemPct)}</td></tr>`).join('')}</table>
    <div class="dica" style="margin-top:8px"><a href="/empresas">Minhas empresas →</a></div></div>` : '';
  const rent = d.estrategico && d.clientes ? `<div class="cx"><h2 style="margin:0 0 4px">Quem dá lucro</h2>
    <div class="dica" style="margin-bottom:8px">${d.clientes.curvaA} cliente${d.clientes.curvaA === 1 ? '' : 's'} fazem 80% da margem bruta do período.</div>
    <table class="lista-r">${d.clientes.top.map((c) => `<tr><td><span class="curva ${c.curva}">${c.curva}</span> ${esc(c.nome)}</td><td class="d">${reais0(c.margem)}</td><td class="d">${pct(c.margemPct)}</td></tr>`).join('') || '<tr><td>Sem vendas no período.</td></tr>'}</table>
    ${d.clientes.negativos.length ? `<div class="dica" style="margin-top:10px;color:var(--barro)"><b>Vendendo com prejuízo:</b> ${d.clientes.negativos.map((c) => `${esc(c.nome)} (${reais0(c.margem)})`).join(', ')}</div>` : ''}
    ${d.vendedores?.length ? `<h2 style="margin:16px 0 6px;font-size:15px">Por vendedor</h2><table class="lista-r">${d.vendedores.map((v) => `<tr><td>${esc(v.nome)}</td><td class="d">${reais0(v.faturamento)}</td><td class="d">margem ${reais0(v.margem)}</td></tr>`).join('')}</table>` : ''}
    <div class="dica" style="margin-top:8px"><a href="/relatorios/abc">Curva ABC completa →</a></div></div>` : '';
  const alertas = `<div class="cx"><h2 style="margin:0 0 4px">O que fazer agora</h2>
    ${d.acoes.length ? d.acoes.map((a) => `<div class="alerta"><span class="n ${a.nivel === 'vermelho' ? 'vermelho' : ''}"></span><div><b>${esc(a.titulo)}</b><div class="dica">${esc(a.texto ?? '')}</div></div></div>`).join('')
    : '<div class="dica">Nada pedindo atenção agora.</div>'}
    ${d.estoqueParado.produtos ? `<div class="alerta"><span class="n"></span><div><b>${reais0(d.estoqueParado.valor)} parados no estoque</b><div class="dica">${d.estoqueParado.produtos} produto${d.estoqueParado.produtos === 1 ? '' : 's'} sem venda há 60 dias. <a href="/estoque">Ver estoque →</a></div></div></div>` : ''}
  </div>`;
  const corpo = `${topo(dono, 'comando', '', plano)}
<style>${ESTILO}</style>
<main class="env">
  <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-end">
    <div><h1 style="margin:0 0 2px">Command Center</h1><div class="dica">${esc(d.consolidado ? 'Todas as empresas' : dono.negocio ?? '')} · ${esc(d.periodo.rotulo)} · clique em qualquer número para ver o detalhe</div></div>
    ${seletor(base, codigo, d.consolidado, d.grupo)}
  </div>
  <nav class="sel" aria-label="Gestão" style="display:flex;flex-wrap:wrap">${[
    ['/tarefas', 'Tarefas'], ['/gerencial/mes', 'Como foi o mês'], ['/gerencial/orcamento', 'Orçamento × realizado'], ['/gerencial/projecao', 'Projeção 12 meses'],
    ['/gerencial/dre', 'DRE gerencial'], ['/contratos', 'Contratos'], ['/comissoes', 'Comissões e metas'], ['/conciliacao', 'Conciliação bancária'],
    ['/aprovacoes', 'Aprovações'], ['/compras/reposicao', 'Reposição'], ['/auditoria', 'Auditoria'], ['/integracoes', 'API e webhooks'],
  ].map(([h, r]) => `<a href="${h}">${r}</a>`).join('')}</nav>
  <div class="cc-k">
    ${kpi(`/gerencial/dre?${q}`, 'Receita líquida', reais0(at.receitaLiquida), vRec === null ? 'sem base anterior' : `${vRec >= 0 ? '↑' : '↓'} ${pct(Math.abs(vRec))} sobre ${esc(d.periodo.rotuloAnterior)}`, vRec !== null && vRec < 0 ? 'ruim' : '')}
    ${d.estrategico ? kpi(`/gerencial/dre?${q}`, 'Margem de contribuição', pct(at.margemContribuicaoPct), reais0(at.margemContribuicao)) : kpi('/planos', 'Margem de contribuição', '🔒', 'no Empresa+')}
    ${d.estrategico ? kpi(`/gerencial/dre?${q}`, 'EBITDA', reais0(at.ebitda), pct(at.ebitdaPct) + ' da receita', at.ebitda < 0 ? 'ruim' : 'bom') : kpi('/planos', 'EBITDA', '🔒', 'no Empresa+')}
    ${kpi('/financeiro/fluxo?h=semanas', 'Caixa · 12 semanas', caixa.semSaldo ? 'informe o saldo' : caixa.menorSaldo ? reais0(caixa.menorSaldo.saldo) : '—',
    caixa.semSaldo ? 'mande "meu caixa tem…"' : caixa.primeiroAperto ? `aperta em ${data(caixa.primeiroAperto.inicio)}` : caixa.diasDeCaixa ? `menor saldo previsto · aguenta ${caixa.diasDeCaixa.semanas ?? '—'} semanas` : 'menor saldo previsto',
    caixa.primeiroAperto ? 'ruim' : '')}
    ${kpi('/relatorios/inadimplentes', 'Em atraso', reais0(d.quemDeve.reduce((s, c) => s + Number(c.deve ?? 0), 0)), `${d.quemDeve.length} cliente${d.quemDeve.length === 1 ? '' : 's'}`, d.quemDeve.length ? 'ruim' : '')}
    ${kpi('/financeiro/receber', 'A receber · 30 dias', reais0(d.emAberto?.aReceber ?? 0), '')}
    ${kpi('/financeiro/pagar', 'A pagar · 30 dias', reais0(d.emAberto?.aPagar ?? 0), '')}
    ${d.estrategico ? kpi(`/gerencial/dre?${q}`, 'Ponto de equilíbrio', at.pontoEquilibrio ? reais0(at.pontoEquilibrio) : '—', 'receita líquida para empatar') : kpi('/planos', 'Ponto de equilíbrio', '🔒', 'no Empresa+')}
  </div>
  <div class="cc-2">
    <div class="cx"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><h2 style="margin:0">DRE gerencial</h2>${d.estrategico ? `<a class="bt3" href="/gerencial/dre?${q}">Abrir completa</a>` : ''}</div>
      ${d.estrategico ? tabelaDre(d.dre, { link: `/gerencial/lancamentos?${q}` }) : tranca('comparativo')}</div>
    <div style="display:flex;flex-direction:column;gap:14px">${alertas}${unidades}</div>
  </div>
  ${rent}
</main>`;
  return moldura('Command Center', corpo, null, SCRIPT);
}

export function paginaDreGerencial({ dono, plano, d, codigo }) {
  const q = `p=${codigo}${d.consolidado ? '&todas=1' : ''}`;
  const porUnidade = d.consolidado && d.unidades.length > 1
    ? `<div class="cx tab"><h2 style="margin:0 0 8px">Por unidade</h2>${tabelaDre(d, { colunas: [...d.unidades.map((u) => ({ rot: u.nome, d: u.dre })), { rot: 'Consolidado', d: d.atual }] })}</div>` : '';
  const porCentro = d.centros.length > 1 || d.centros[0]?.id
    ? `<div class="cx tab"><h2 style="margin:0 0 8px">Por centro de custo</h2>${tabelaDre(d, { colunas: d.centros.map((c) => ({ rot: c.nome, d: c.dre })) })}</div>` : '';
  const corpo = `${topo(dono, 'relatorios', '', plano)}
<style>${ESTILO}</style>
<main class="env">
  <div><a class="volta" href="/comando?${q}">← Command Center</a>
    <h1 style="margin:4px 0 2px">DRE gerencial</h1>
    <div class="dica">Receita → margem de contribuição → EBITDA → resultado, por competência. Clique numa linha para ver os lançamentos.</div></div>
  ${seletor('/gerencial/dre', codigo, d.consolidado, d.unidades.length > 1 || d.consolidado)}
  ${d.semCentro > 0 && (d.centros.length > 1) ? `<div class="aviso">${reais(d.semCentro)} de despesas sem centro de custo neste período. <a href="/gerencial/centros">Definir o centro de cada categoria →</a></div>` : ''}
  <div class="cx tab">${tabelaDre(d, { link: `/gerencial/lancamentos?${q}` })}
    <div class="dica" style="margin-top:10px">Ponto de equilíbrio: <b>${d.atual.pontoEquilibrio ? reais(d.atual.pontoEquilibrio) : '—'}</b> de receita líquida no período. <a href="/gerencial/centros">Centros de custo →</a></div></div>
  ${porUnidade}${porCentro}
</main>`;
  return moldura('DRE gerencial', corpo, null, SCRIPT);
}

export function paginaLancamentos({ dono, plano, titulo, linhas, voltar }) {
  const corpo = `${topo(dono, 'relatorios', '', plano)}
<style>${ESTILO}</style>
<main class="env">
  <div><a class="volta" href="${esc(voltar)}">← Voltar</a><h1 style="margin:4px 0 2px">${esc(titulo)}</h1>
    <div class="dica">${linhas.length} lançamento${linhas.length === 1 ? '' : 's'} · total ${reais(linhas.reduce((s, l) => s + l.valor, 0))}</div></div>
  <div class="cx tab"><table class="rel"><thead><tr><th>Data</th><th>Categoria</th><th>De / para</th><th>Unidade</th><th>Situação</th><th class="d">Valor</th></tr></thead><tbody>
    ${linhas.map((l) => `<tr><td data-r="Data">${data(l.data)}</td><td data-r="Categoria">${esc(l.categoria)}</td>
      <td data-r="De / para">${esc(l.cliente ?? l.fornecedor ?? (l.venda ? `Venda #${l.venda}` : '—'))}</td><td data-r="Unidade">${esc(l.unidade)}</td>
      <td data-r="Situação">${l.situacao === 'pendente' ? `em aberto · vence ${data(l.vencimento)}` : 'pago'}</td><td data-r="Valor" class="d">${l.tipo === 'saida' ? '−' : ''}${reais(l.valor)}</td></tr>`).join('') || '<tr><td colspan="6">Nenhum lançamento.</td></tr>'}
  </tbody></table></div>
</main>`;
  return moldura(titulo, corpo, null, SCRIPT);
}

export function paginaCentros({ dono, plano, centros, mapa, categorias, form, aviso = null, erro = null }) {
  const opts = (sel) => `<option value="">— sem centro —</option>${centros.map((c) => `<option value="${esc(c.id)}"${sel === c.id ? ' selected' : ''}>${esc(c.nome)}</option>`).join('')}`;
  const corpo = `${topo(dono, 'relatorios', '', plano)}
<style>${ESTILO_CADASTRO}${ESTILO}</style>
<main class="env">
  <div><a class="volta" href="/gerencial/dre">← DRE gerencial</a><h1 style="margin:4px 0 2px">Centros de custo</h1>
    <div class="dica">Cada categoria de gasto vai para um centro (Comercial, Administrativo, Operação…). A DRE gerencial abre por centro sozinha.</div></div>
  ${aviso ? `<div class="feito" style="background:var(--entra-fundo);border:1px solid #CFE6DC;color:var(--entra-forte);border-radius:9px;padding:10px 14px;font-size:13.5px">${esc(aviso)}</div>` : ''}
  ${erro ? `<div class="aviso">${esc(erro)}</div>` : ''}
  ${!centros.length ? `<form class="cx" method="post" action="/gerencial/centros"><input type="hidden" name="form" value="${esc(form)}"><input type="hidden" name="acao" value="sugeridos">
    <h2 style="margin:0 0 6px">Começar com o padrão</h2><div class="dica" style="margin-bottom:10px">Cria Comercial, Administrativo e Operação, e já liga cada categoria ao seu centro. Dá para mudar tudo depois.</div>
    <button class="bt3 forte" type="submit">Criar os centros sugeridos</button></form>` : ''}
  <form class="cx cad" method="post" action="/gerencial/centros" style="padding:18px 20px"><input type="hidden" name="form" value="${esc(form)}"><input type="hidden" name="acao" value="novo">
    <h2 style="margin:0 0 10px">Novo centro de custo</h2>
    <div class="grade2"><div class="c"><label for="cc_nome">Nome</label><input id="cc_nome" name="nome" maxlength="60" placeholder="Ex.: Loja Centro, Delivery, Marketing" required></div></div>
    <div class="fim"><button class="bt3 forte" type="submit">Adicionar</button></div></form>
  ${centros.length ? `<form class="cx tab" method="post" action="/gerencial/centros"><input type="hidden" name="form" value="${esc(form)}"><input type="hidden" name="acao" value="mapa">
    <h2 style="margin:0 0 8px">Centro de cada categoria</h2>
    <table class="rel"><thead><tr><th>Categoria</th><th>Centro de custo</th></tr></thead><tbody>
    ${categorias.map((c) => `<tr><td data-r="Categoria">${esc(c.rotulo)}</td><td data-r="Centro"><select name="cat_${esc(c.id)}">${opts(mapa[c.id] ?? '')}</select></td></tr>`).join('')}
    </tbody></table><div class="fim" style="margin-top:12px"><button class="bt3 forte" type="submit">Salvar</button></div></form>` : ''}
</main>`;
  return moldura('Centros de custo', corpo, null, SCRIPT);
}
