/**
 * /contador — Contador e impostos. Uma tela por mês, organizada pelo que o
 * regime da empresa precisa entregar:
 *
 *   · todos: pendências (o que o contador vai perguntar), o resumo do mês, o
 *     pacote para baixar e o link para o contador;
 *   · MEI: relatório mensal das receitas brutas, limite anual, DASN-SIMEI e a
 *     parcela isenta do IR do dono;
 *   · Simples: estimativa do DAS por anexo, RBT12 e a decisão do IBS/CBS 2027;
 *   · autônomo: a base do carnê-leão do mês.
 *
 * A mesma função desenha a tela do dono e a do contador (link, só leitura):
 * o contador vê exatamente o que o dono vê — sem configuração e sem botões.
 */
import { esc, moldura, topo, ic } from './html.js';
import { NATUREZAS } from './contabil/apuracao.js';
import { REGIMES, MEI, REFORMA, proximaOpcaoIbsCbs, ANEXOS, FONTES, DIVIDENDOS } from './contabil/regras.js';
import { documentoBonito } from './empresa.js';

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (v) => `${(Number(v) * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeDoMes = (chave) => `${MESES[Number(chave.slice(5, 7)) - 1]} de ${chave.slice(0, 4)}`;
const dataBR = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
const passo = (chave, n) => { const [a, m] = chave.split('-').map(Number); const d = new Date(Date.UTC(a, m - 1 + n, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };

const ESTILO = `
.cont-cab{display:flex;justify-content:space-between;align-items:flex-end;gap:14px;flex-wrap:wrap}
.cont-cab h1{margin:0;font-size:22px;font-weight:650;letter-spacing:-.02em}
.cont-cab .sub{margin-top:4px;font-size:13.5px;color:var(--fraco);display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.chip{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;padding:3px 10px;border-radius:99px;background:var(--realce);color:var(--marinho)}
.mesnav2{display:inline-flex;align-items:center;gap:2px;background:#fff;border:1px solid var(--borda);border-radius:10px;padding:3px}
.mesnav2 a{display:grid;place-items:center;width:30px;height:30px;border-radius:8px;color:var(--meio)}
.mesnav2 a:hover{background:#F2F4F7}
.mesnav2 span{font-size:13px;font-weight:600;padding:0 8px;min-width:130px;text-align:center}
.cont-acoes{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.alerta-f{display:flex;gap:12px;align-items:flex-start;border-radius:var(--r-g);padding:14px 16px;font-size:13.5px;line-height:1.5}
.alerta-f.urgente{background:#FDF1EB;border:1px solid #F2D2C2;color:#7C2D0A}
.alerta-f.info{background:#EEF3FB;border:1px solid #D5E1F2;color:#1D3A5F}
.alerta-f b{display:block;font-size:14px;margin-bottom:2px}
.pend{list-style:none;margin:12px 0 0;padding:0;display:flex;flex-direction:column;gap:8px}
.pend li{display:grid;grid-template-columns:auto 1fr auto;gap:12px;align-items:start;padding:12px 14px;border:1px solid var(--borda);border-radius:12px;background:#fff}
.pend .bola{width:10px;height:10px;border-radius:50%;margin-top:5px}
.pend .alto .bola,.pend li.alto .bola{background:#C2410C}.pend li.medio .bola{background:#C79A00}.pend li.baixo .bola{background:#8A97AB}
.pend .t{font-weight:600;font-size:13.5px}.pend .x{font-size:12.5px;color:var(--meio);margin-top:2px;line-height:1.5}
.tudo-ok{margin-top:12px;display:flex;gap:10px;align-items:center;background:#F1F8F5;border:1px solid #CFE6DC;color:#0B5C42;border-radius:12px;padding:12px 14px;font-size:13.5px}
.cont-grade{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:start}
.tab-f{width:100%;border-collapse:collapse;font-size:13.5px;margin-top:10px}
.tab-f th{font-size:12px;font-weight:500;color:var(--fraco);text-align:left;padding:8px 10px;background:var(--suave);border-bottom:1px solid var(--borda)}
.tab-f td{padding:9px 10px;border-bottom:1px solid var(--linha)}
.tab-f .d{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.tab-f tr.tot td{font-weight:650;border-bottom:0;background:var(--suave)}
.medidor{height:10px;border-radius:99px;background:#EEF1F5;overflow:hidden;margin-top:12px}
.medidor i{display:block;height:100%;border-radius:99px;background:#16805C}
.medidor.perto i{background:#C79A00}.medidor.fora i{background:#C2410C}
.num-g{font-size:26px;font-weight:650;letter-spacing:-.02em;margin-top:6px;font-variant-numeric:tabular-nums}
.linhas-f{margin-top:10px;display:grid;grid-template-columns:1fr auto;gap:8px 14px;font-size:13.5px}
.linhas-f span:nth-child(even){text-align:right;font-weight:600;font-variant-numeric:tabular-nums}
.nota-f{margin-top:12px;font-size:12px;color:var(--fraco);line-height:1.55}
.cfg-f{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px 16px;margin-top:12px}
.cfg-f label{display:flex;flex-direction:column;gap:5px;font-size:12.5px;font-weight:500;color:var(--fraco)}
.cfg-f select,.cfg-f input{font:inherit;font-size:14px;padding:9px 11px;border:1px solid var(--borda);border-radius:10px;background:#fff;color:var(--tinta)}
.link-c{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:10px 0;border-top:1px solid var(--linha);font-size:13px}
.link-c:first-child{border-top:0}
.link-c code{font-size:12px;background:var(--suave);border:1px solid var(--borda);border-radius:8px;padding:6px 8px;word-break:break-all;display:block}
.fontes{font-size:11.5px;color:var(--fraco);line-height:1.6}
@media(max-width:900px){.cont-grade,.cfg-f{grid-template-columns:1fr}}
`;

function cabecalho({ f, publico, base, empresa }) {
  const chave = f.mes.chave;
  const q = (m) => `${base}${base.includes('?') ? '&' : '?'}mes=${m}`;
  return `<div class="cont-cab">
    <div><h1>${publico ? esc(empresa?.negocio_nome ?? 'Empresa') : 'Contador e impostos'}</h1>
      <div class="sub"><span class="chip">${esc(REGIMES[f.cfg.regime])}</span>${publico && empresa?.cnpj ? `<span>${esc(documentoBonito(empresa.cnpj))}</span>` : ''}
      ${f.cfg.regime_tributario ? '' : `<span>regime deduzido do cadastro${publico ? '' : ' — <a href="#config">confirme</a>'}</span>`}</div></div>
    <div class="cont-acoes">
      <nav class="mesnav2" aria-label="Mês"><a href="${q(passo(chave, -1))}" aria-label="Mês anterior">‹</a><span>${esc(nomeDoMes(chave))}</span><a href="${q(passo(chave, 1))}" aria-label="Próximo mês">›</a></nav>
      <a class="bt" href="${publico ? `${base.split('?')[0]}/pacote.zip?mes=${chave}` : `/contador/pacote.zip?mes=${chave}`}">${ic('baixar', 16)}&nbsp;Baixar pacote do mês</a>
    </div>
  </div>`;
}

function alertas(f, hoje, publico) {
  const out = [];
  const opcao = proximaOpcaoIbsCbs(hoje);
  if (f.cfg.regime === 'simples' && opcao) {
    const abertaAgora = hoje >= opcao.de;
    out.push(`<div class="alerta-f ${abertaAgora ? 'urgente' : 'info'}">${ic('fiscal', 20)}<div><b>${abertaAgora ? `Decisão do IBS/CBS: prazo até ${dataBR(opcao.ate)}` : `Próxima decisão do IBS/CBS: ${dataBR(opcao.de)} a ${dataBR(opcao.ate)}`}</b>
      Empresa do Simples pode escolher pagar o IBS e a CBS <b style="display:inline">por fora do DAS</b> (${esc(opcao.vale)}). Faz sentido quando boa parte das vendas é para empresas que aproveitam crédito. Veja abaixo quanto das suas vendas vai para CNPJ e converse com ${publico ? 'a empresa' : 'seu contador'}.</div></div>`);
  }
  if (f.cfg.regime === 'mei') {
    out.push(`<div class="alerta-f info">${ic('assinatura', 20)}<div><b>Todo mês: DAS até o dia ${MEI.vencimentoDas} e o relatório de receitas</b>
      O DAS do MEI vence no dia ${MEI.vencimentoDas}, mesmo sem faturamento. O relatório mensal das receitas brutas deve ser preenchido e guardado com as notas — ele já está pronto abaixo.
      ${hoje.slice(5) <= MEI.prazoDasn ? ` A DASN-SIMEI de ${Number(hoje.slice(0, 4)) - 1} vence em ${MEI.prazoDasn.split('-').reverse().join('/')}.` : ''}</div></div>`);
  }
  return out.join('');
}

function blocoPendencias(f, publico) {
  if (!f.pendencias.length) return `<section class="cx"><h2>Antes de mandar ao contador</h2><div class="tudo-ok">${ic('painel', 18)} Nada pendente neste mês — o pacote está pronto para o contador.</div></section>`;
  return `<section class="cx"><h2>Antes de mandar ao contador · ${f.pendencias.length} ${f.pendencias.length === 1 ? 'ponto' : 'pontos'}</h2>
    <div class="dica">É o que o contador vai perguntar. Resolver antes poupa a ida e volta${publico ? '' : ' — e o pacote sai completo'}.</div>
    <ul class="pend">${f.pendencias.map((p) => `<li class="${p.nivel}"><span class="bola" aria-hidden="true"></span><div><div class="t">${esc(p.titulo)}</div><div class="x">${esc(p.texto)}</div></div>
      ${!publico && p.link ? `<a class="bt2" href="${esc(p.link)}">Resolver</a>` : '<span></span>'}</li>`).join('')}</ul></section>`;
}

/**
 * Fechamento do mês (fechamento.js): o checklist de antes de fechar, o botão
 * de fechar (dono ou contador) e o de reabrir (só o dono). O checklist avisa,
 * não impede.
 */
function blocoFechamento(fe, { publico, base, form }) {
  if (!fe) return '';
  const nome = nomeDoMes(fe.chave);
  const itens = fe.checklist.itens.map((i) => `<li class="${i.n ? 'medio' : 'baixo'}"><span class="bola" aria-hidden="true"></span><div><div class="t">${esc(i.rotulo)}: ${i.n}${i.valor ? ` · ${reais(i.valor)}` : ''}</div>
      <div class="x">${i.n ? 'Vale resolver antes de fechar.' : 'Nada pendente.'}</div></div>
      ${!publico && i.n ? `<a class="bt2" href="${esc(i.link)}">Resolver</a>` : '<span></span>'}</li>`).join('');
  const campoForm = publico ? '' : `<input type="hidden" name="form" value="${esc(form)}">`;
  const acao = fe.fechado
    ? (!publico && fe.podeReabrir
      ? `<form method="post" action="/contador/reabrir" style="margin-top:12px">${campoForm}<input type="hidden" name="mes" value="${esc(fe.chave)}"><button class="bt2" type="submit">Reabrir ${esc(nome)}</button>
         <div class="nota-f">A reabertura fica registrada na auditoria. Depois de corrigir, feche de novo.</div></form>`
      : `<div class="nota-f">Só o dono reabre um mês fechado.</div>`)
    : fe.podeFechar
      ? `<form method="post" action="${esc(publico ? `${base}/fechar` : '/contador/fechar')}" style="margin-top:12px">${campoForm}<input type="hidden" name="mes" value="${esc(fe.chave)}"><button class="bt" type="submit">Fechar ${esc(nome)}</button>
         <div class="nota-f">Fechado, nada com data neste mês se lança, muda, paga, desfaz ou apaga — no site, no WhatsApp e na API.</div></form>`
      : `<div class="nota-f">O mês ainda não terminou: dá para fechar a partir do dia 1º do mês que vem.</div>`;
  const outros = fe.meses.filter((m) => m.chave !== fe.chave).slice(0, 6);
  return `<section class="cx" id="fechamento"><h2>Fechamento de ${esc(nome)} · ${fe.fechado ? '🔒 fechado' : 'aberto'}</h2>
    <div class="dica">${fe.fechado ? 'Este mês está como foi entregue ao contador.' : 'Confira antes de fechar:'}</div>
    ${fe.fechado ? '' : `<ul class="pend">${itens}</ul>`}
    ${acao}
    ${outros.length ? `<div class="nota-f">Outros meses fechados: ${outros.map((m) => `<a href="${esc(base)}?mes=${esc(m.chave)}#fechamento">${esc(nomeDoMes(m.chave))}</a>`).join(' · ')}</div>` : ''}</section>`;
}

function blocoResumo(f) {
  const r = f.receitas;
  const nats = Object.keys(r.porNatureza);
  const linhasNat = nats.map((k) => `<tr><td>${esc(NATUREZAS[k] ?? k)}${k === 'a_classificar' ? ' ⚠️' : ''}</td><td class="d">${reais(r.comNota[k] ?? 0)}</td><td class="d">${reais(r.semNota[k] ?? 0)}</td><td class="d">${reais(r.porNatureza[k])}</td></tr>`).join('');
  const cats = Object.entries(f.porCategoria).sort((a, b) => b[1] - a[1]);
  return `<section class="kpis">
      <div class="kpi"><div class="rot">Receita bruta</div><div class="val">${reais(r.total)}</div><div class="sub">${r.vendas} ${r.vendas === 1 ? 'venda' : 'vendas'} no mês${r.devolucoes ? ` · já sem ${reais(r.devolucoes)} de devoluções` : ''}</div></div>
      <div class="kpi"><div class="rot">Despesas</div><div class="val">${reais(f.totalDespesas)}</div><div class="sub">${f.despesas.length} lançamentos</div></div>
      <div class="kpi"><div class="rot">Resultado</div><div class="val ${f.resultado < 0 ? 'barro' : 'verde'}">${reais(f.resultado)}</div><div class="sub">o mesmo do painel${f.prolaboreDoMes ? ` · ${reais(f.sobra)} depois do pró-labore` : ''}</div></div>
      <div class="kpi"><div class="rot">Em aberto no fim do mês</div><div class="val" style="font-size:20px">${reais(f.aberto.receber.valor)}</div><div class="sub">a receber · ${reais(f.aberto.pagar.valor)} a pagar</div></div>
    </section>
    <div class="cont-grade">
      <section class="cx"><h2>Receita por natureza</h2><div class="dica">Pela data da venda (competência) — é a base do MEI e do Simples.</div>
        ${nats.length ? `<table class="tab-f"><thead><tr><th>Natureza</th><th class="d">Com nota</th><th class="d">Sem nota</th><th class="d">Total</th></tr></thead>
        <tbody>${linhasNat}<tr class="tot"><td>Total</td><td class="d">${reais(r.comNotaTotal)}</td><td class="d">${reais(r.total - r.comNotaTotal)}</td><td class="d">${reais(r.total)}</td></tr></tbody></table>
        <div class="linhas-f"><span>Vendas para empresas (CNPJ)</span><span>${reais(r.porCliente.pj)}</span><span>Vendas para pessoas (CPF)</span><span>${reais(r.porCliente.pf)}</span><span>Sem cliente identificado</span><span>${reais(r.porCliente.sem)}</span></div>`
    : '<div class="vazio">Nenhuma venda neste mês.</div>'}</section>
      <section class="cx"><h2>Despesas por categoria</h2><div class="dica">Pela data do gasto. O pró-labore aparece à parte: é o "salário" do dono.</div>
        ${cats.length ? `<table class="tab-f"><tbody>${cats.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="d">${reais(v)}</td></tr>`).join('')}<tr class="tot"><td>Total</td><td class="d">${reais(f.totalDespesas)}</td></tr></tbody></table>` : '<div class="vazio">Nenhuma despesa neste mês.</div>'}
        <div class="linhas-f"><span>Dinheiro que entrou (caixa)</span><span>${reais(f.caixa.entrou)}</span><span>Dinheiro que saiu (caixa)</span><span>${reais(f.caixa.saiu)}</span>${f.folha.pessoas ? `<span>Folha informada (${f.folha.pessoas} ${f.folha.pessoas === 1 ? 'pessoa' : 'pessoas'})</span><span>${reais(f.folha.total)}</span>` : ''}</div></section>
    </div>`;
}

function blocosMei(f, ano, publico, base) {
  const m = ano.mei;
  const cls = m.nivel === 'dentro' ? '' : m.nivel === 'perto' ? 'perto' : 'fora';
  const texto = {
    dentro: 'Dentro do limite.',
    perto: 'Perto do limite: acima dele, o MEI paga a diferença e pode ser desenquadrado.',
    excesso_ate_20: `Passou do limite em até 20%: paga o excesso como Simples (DAS complementar) e deixa de ser MEI em 1º de janeiro de ${f.mes.chave.slice(0, 4) * 1 + 1}. Fale com o contador já.`,
    excesso_acima_20: 'Passou do limite em mais de 20%: o desenquadramento vale desde janeiro deste ano, com imposto como Simples sobre o ano todo. Fale com o contador hoje.',
  }[m.nivel];
  const d = ano.dasn;
  const rel = publico ? `${base.split('?')[0]}/relatorio-mei?mes=${f.mes.chave}` : `/contador/relatorio-mei?mes=${f.mes.chave}`;
  return `<div class="cont-grade">
    <section class="cx"><h2>Relatório mensal das receitas brutas</h2><div class="dica">Obrigatório para o MEI: preencher todo mês e guardar com as notas de compra e de venda (Res. CGSN 140/2018).</div>
      <div class="linhas-f"><span>Comércio (revenda)</span><span>${reais(f.receitas.porNatureza.revenda ?? 0)}</span><span>Indústria (fabricação)</span><span>${reais(f.receitas.porNatureza.industria ?? 0)}</span><span>Serviços</span><span>${reais(f.receitas.porNatureza.servico ?? 0)}</span><span><b>Total do mês</b></span><span>${reais(f.receitas.total)}</span></div>
      <div style="margin-top:14px"><a class="bt2" href="${rel}" target="_blank" rel="noopener">${ic('orcamentos', 16)} Abrir para imprimir</a></div></section>
    <section class="cx"><h2>Limite do MEI em ${ano.ano}</h2><div class="num-g">${reais(m.receita)} <span style="font-size:14px;color:var(--fraco);font-weight:500">de ${reais(m.limite)}</span></div>
      <div class="medidor ${cls}"><i style="width:${Math.min(100, m.usado)}%"></i></div>
      <div class="nota-f">${m.usado}% usado. ${esc(texto)} No ano em que o MEI foi aberto, o limite é ${reais(MEI.limiteMensal)} por mês de atividade.</div></section>
    <section class="cx"><h2>DASN-SIMEI de ${ano.ano}</h2><div class="dica">Os números para digitar na declaração anual (entrega até 31/05/${ano.ano + 1}).</div>
      <div class="linhas-f"><span>Receita bruta total</span><span>${reais(d.total)}</span><span>Receitas de comércio, indústria e transporte</span><span>${reais(d.comercioIndustria)}</span><span>Receitas de prestação de serviços</span><span>${reais(d.servicos)}</span><span>Teve empregado no ano?</span><span>${d.empregado ? 'Sim' : 'Não'}</span></div>
      ${d.aClassificar ? `<div class="nota-f">⚠️ ${reais(d.aClassificar)} ainda sem natureza — classifique antes de declarar.</div>` : ''}</section>
    <section class="cx"><h2>IR do dono (o CPF do MEI)</h2><div class="dica">O lucro do MEI é isento até a presunção (8% comércio/indústria, 16% transporte, 32% serviços). O que passar disso é tributável — salvo com escrituração contábil.</div>
      <div class="linhas-f"><span>Lucro pelos lançamentos (${ano.ano})</span><span>${reais(ano.ir.lucroEvidenciado)}</span><span>Parcela isenta (presunção)</span><span>${reais(ano.ir.isenta)}</span><span>Excedente possivelmente tributável</span><span>${reais(ano.ir.tributavel)}</span>${ano.prolabore ? `<span>Pró-labore (tributável)</span><span>${reais(ano.prolabore)}</span>` : ''}</div>
      <div class="nota-f">Na declaração, o isento vai em "Rendimentos isentos" e o tributável em "Rendimentos tributáveis recebidos de PJ". Desde 2026, até R$ 5.000 por mês não paga IR (Lei 15.270/2025).</div></section>
  </div>`;
}

function blocosSimples(f, publico) {
  const s = f.simples;
  const r = f.receitas;
  const fatiaPj = r.total > 0 ? r.porCliente.pj / r.total : 0;
  return `<div class="cont-grade">
    <section class="cx"><h2>Estimativa do DAS do mês</h2><div class="dica">Pela receita do mês e pelo faturamento dos 12 meses anteriores (RBT12)${s.proporcional ? ', proporcional porque há menos de 12 meses de histórico' : ''}.</div>
      <table class="tab-f"><thead><tr><th>Anexo</th><th class="d">Receita</th><th class="d">Alíquota efetiva</th><th class="d">DAS estimado</th></tr></thead>
      <tbody>${s.linhas.map((l) => `<tr><td>${esc(ANEXOS[l.anexo]?.nome ?? l.anexo)}</td><td class="d">${reais(l.receita)}</td><td class="d">${l.aliquota === null ? '—' : pct(l.aliquota)}</td><td class="d">${l.das === null ? '—' : reais(l.das)}</td></tr>`).join('')}
      <tr class="tot"><td>Total</td><td class="d">${reais(r.total)}</td><td></td><td class="d">${reais(s.dasEstimado)}</td></tr></tbody></table>
      <div class="linhas-f"><span>RBT12 usado</span><span>${reais(s.rbt12)}</span></div>
      <div class="nota-f">Estimativa para planejar o caixa. O valor oficial sai do PGDAS-D feito pelo contador — ele confirma o anexo (serviço pode ir ao Anexo V pelo fator R), ST, monofásico e retenções.</div></section>
    <section class="cx"><h2>Reforma: vendas para empresas</h2><div class="num-g">${(fatiaPj * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</div>
      <div class="medidor"><i style="width:${Math.round(fatiaPj * 100)}%;background:#2E5584"></i></div>
      <div class="nota-f">da receita do mês foi para CNPJ. Quem compra de você no regime regular aproveita crédito de IBS/CBS; no Simples, esse crédito é menor. Quanto maior essa fatia, mais vale ${publico ? 'avaliar' : 'conversar com o contador sobre'} pagar IBS/CBS por fora do DAS. ${esc(REFORMA.teste2026.nota)}</div></section>
    <section class="cx"><h2>Pró-labore e lucros</h2>
      <div class="linhas-f"><span>Pró-labore pago no mês</span><span>${reais(f.caixa.prolabore)}</span></div>
      <div class="nota-f">Pró-labore é rendimento tributável do sócio (com INSS). Lucro distribuído: desde 2026, acima de ${reais(DIVIDENDOS.limiteMensal)} no mês da mesma empresa para a mesma pessoa, há retenção de 10% (Lei 15.270/2025; a aplicação ao Simples ainda está em discussão no STF).</div></section>
  </div>`;
}

function blocoCarneLeao(f) {
  const c = f.carneLeao;
  return `<section class="cx"><h2>Carnê-leão de ${esc(nomeDoMes(f.mes.chave))}</h2><div class="dica">Quem trabalha sem CNPJ e recebe de pessoa física paga o IR do mês pelo carnê-leão (vencimento: último dia útil do mês seguinte).</div>
    <div class="linhas-f"><span>Recebido de pessoas físicas (caixa)</span><span>${reais(c.rendimentosPf)}</span>
      <span>Livro-caixa (despesas dedutíveis prováveis)</span><span>${reais(c.livroCaixa)}</span>
      <span>Base de cálculo${c.usouSimplificado ? ' (com o desconto simplificado, que foi maior)' : ''}</span><span>${reais(c.base)}</span>
      <span>Imposto pela tabela</span><span>${reais(c.pelaTabela)}</span><span>Redução da Lei 15.270/2025</span><span>− ${reais(c.reducao)}</span>
      <span><b>IR estimado do mês</b></span><span>${reais(c.imposto)}</span>
      ${c.rendimentosPj ? `<span>Recebido de empresas (a empresa retém na fonte)</span><span>${reais(c.rendimentosPj)}</span>` : ''}</div>
    <div class="nota-f">Estimativa com a tabela de 2026. O cálculo oficial é no Carnê-Leão Web (gov.br) — digite lá os mesmos valores. O contador confirma quais despesas entram no livro-caixa.</div></section>`;
}

function blocoConfig(f, form) {
  const c = f.cfg;
  const op = (v, rot, atual) => `<option value="${v}"${v === atual ? ' selected' : ''}>${esc(rot)}</option>`;
  return `<section class="cx" id="config"><h2>Como a sua empresa paga imposto</h2><div class="dica">Isto decide o que a tela e o pacote mostram. Na dúvida, pergunte ao contador — ele sabe de cabeça.</div>
    <form method="post" action="/contador/config"><input type="hidden" name="form" value="${esc(form)}">
      <div class="cfg-f">
        <label>Regime<select name="regime">${Object.entries(REGIMES).map(([k, v]) => op(k, v, c.regime_tributario ?? c.regime)).join('')}</select></label>
        <label>Os produtos que você vende<select name="produtos_origem">${op('revenda', 'Compro pronto e revendo', c.produtos_origem ?? 'revenda')}${op('industria', 'Eu fabrico / produzo', c.produtos_origem)}</select></label>
        <label>Venda digitada sem item é<select name="natureza_padrao">${op('', 'Perguntar (fica a classificar)', c.naturezaPadrao ?? '')}${op('servico', 'Serviço', c.naturezaPadrao)}${op('revenda', 'Produto revendido', c.naturezaPadrao)}${op('industria', 'Produto que eu fabrico', c.naturezaPadrao)}</select></label>
        <label>Nome do contador<input name="contador_nome" value="${esc(c.contador_nome ?? '')}" maxlength="80" placeholder="Ex.: Escritório Silva Contabilidade"></label>
        <label>E-mail do contador<input name="contador_email" type="email" value="${esc(c.contador_email ?? '')}" maxlength="120"></label>
        <label>WhatsApp do contador<input name="contador_telefone" value="${esc(c.contador_telefone ?? '')}" maxlength="20" inputmode="tel"></label>
      </div>
      <div style="margin-top:14px"><button class="bt" type="submit">Salvar</button></div>
    </form></section>`;
}

function blocoLinks(links, novoLink, contador) {
  const zap = contador?.contador_telefone ? String(contador.contador_telefone).replace(/\D/g, '') : '';
  const ativos = links.filter((l) => !l.revogado_em && new Date(l.expira_em) > new Date());
  return `<section class="cx" id="link"><h2>Link para o contador</h2><div class="dica">O contador abre sem senha, só para ver e baixar — não altera nada. Vale 30 dias e você cancela quando quiser. Cada acesso fica registrado.</div>
    ${novoLink ? `<div class="alerta-f info" style="margin-top:12px"><div style="min-width:0;width:100%"><b>Link criado — copie agora (ele não aparece de novo)</b><code style="display:block;margin-top:6px;font-size:12.5px;word-break:break-all">${esc(novoLink)}</code>
      ${zap ? `<a class="bt2" style="margin-top:10px" href="https://wa.me/${zap.length <= 11 ? `55${zap}` : zap}?text=${encodeURIComponent(`Olá! Seguem os números da empresa para o fechamento (link válido por 30 dias): ${novoLink}`)}" target="_blank" rel="noopener">Mandar no WhatsApp do contador</a>` : ''}</div></div>` : ''}
    <div style="margin-top:12px">${ativos.length ? ativos.map((l) => `<div class="link-c"><span>Criado em ${dataBR(new Date(l.criado_em).toISOString().slice(0, 10))} · vale até ${dataBR(new Date(l.expira_em).toISOString().slice(0, 10))} · ${l.acessos} ${l.acessos === 1 ? 'acesso' : 'acessos'}${l.ultimo_acesso_em ? ` (último em ${dataBR(new Date(l.ultimo_acesso_em).toISOString().slice(0, 10))})` : ''}</span>
      <form method="post" action="/contador/link/${esc(l.id)}/cancelar" style="margin:0"><input type="hidden" name="form" value="${esc(links.form ?? '')}"><button class="bt2" type="submit">Cancelar link</button></form></div>`).join('') : '<div class="vazio" style="padding-top:4px">Nenhum link ativo.</div>'}</div>
    <form method="post" action="/contador/link" style="margin-top:10px"><input type="hidden" name="form" value="${esc(links.form ?? '')}"><button class="bt" type="submit">${ic('mais', 16)}&nbsp;Criar link para o contador</button></form></section>`;
}

/** O escritório de contabilidade conectado (painel do contador, contabil/escritorio.js). */
function blocoEscritorio(escritorio, achado, form) {
  const campo = `<input type="hidden" name="form" value="${esc(form)}">`;
  const procurar = (rotulo) => `<form method="post" action="/contador/escritorio" style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end">${campo}
      <input type="hidden" name="acao" value="procurar">
      <label style="display:flex;flex-direction:column;gap:4px;font-size:13px">Código do escritório<input name="codigo" maxlength="12" autocomplete="off" style="text-transform:uppercase;width:160px" required></label>
      <button class="bt2" type="submit">${rotulo}</button></form>`;
  const confirma = achado ? `<div class="alerta-f info" style="margin-top:12px"><div style="min-width:0;width:100%"><b>Conectar ${esc(achado.nome)}?</b>
      O escritório passa a ver os números desta empresa (só leitura), baixar o pacote do mês e fechar o mês. Você desconecta quando quiser.
      <form method="post" action="/contador/escritorio" style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">${campo}<input type="hidden" name="acao" value="conectar"><input type="hidden" name="codigo" value="${esc(achado.codigo)}">
      <button class="bt" type="submit">Conectar</button><a class="bt2" href="/contador#escritorio">Agora não</a></form></div></div>` : '';
  const atual = escritorio
    ? `<div class="link-c" style="margin-top:12px"><span><b>${esc(escritorio.nome)}</b> · conectado em ${dataBR(new Date(escritorio.conectado_em).toISOString().slice(0, 10))}</span>
      <form method="post" action="/contador/escritorio" style="margin:0">${campo}<input type="hidden" name="acao" value="desconectar"><button class="bt2" type="submit">Desconectar</button></form></div>`
    : '';
  return `<section class="cx" id="escritorio"><h2>Escritório de contabilidade</h2>
    <div class="dica">Se o seu contador usa o painel do contador do Zappy Core, conecte o escritório dele com o código que ele passar. Ele vê esta empresa junto com as outras que atende, sem você precisar mandar link todo mês.</div>
    ${atual}${confirma}${procurar(escritorio ? 'Trocar de escritório' : 'Procurar')}</section>`;
}

/**
 * A tela. `publico` = a do contador (link): sem configuração, sem links,
 * downloads pelo caminho do link.
 */
export function paginaContador({ dono = null, plano = null, f, ano, hoje, form = '', nonce = null, links = [], novoLink = null, aviso = null, erro = null, publico = false, base = '/contador', empresa = null, fechamento = null, escritorio = null, escritorioAchado = null }) {
  const regime = f.cfg.regime;
  const especificos = regime === 'mei' ? blocosMei(f, ano, publico, base) : regime === 'simples' ? blocosSimples(f, publico) : regime === 'autonomo' ? blocoCarneLeao(f) : '';
  if (links && !publico) links.form = form;
  const corpo = `${publico ? '' : topo(dono, 'contador', '', plano)}
<style>${ESTILO}</style>
<main class="env">
  ${publico ? `<div class="alerta-f info">${ic('equipe', 20)}<div><b>Acesso do contador — somente leitura</b>Números organizados pela empresa no Zappy Core. Os valores de imposto são estimativas de referência; a apuração oficial é sua.</div></div>` : ''}
  ${cabecalho({ f, publico, base, empresa })}
  ${aviso ? `<div class="tudo-ok" role="status">${esc(aviso)}</div>` : ''}
  ${erro ? `<div class="alerta-f urgente" role="alert">${esc(erro)}</div>` : ''}
  ${alertas(f, hoje, publico)}
  ${blocoPendencias(f, publico)}
  ${blocoFechamento(fechamento, { publico, base, form })}
  ${blocoResumo(f)}
  <section class="cx"><h2 style="margin-top:0">Plano de contas</h2>
    <div class="dica">Cada categoria já cai numa conta contábil, e o pacote sai com a conta débito e a crédito de cada lançamento (arquivo 06), pronto para importar. ${publico ? 'Você pode trocar as contas pelas do seu plano.' : 'O contador pode trocar as contas pelas do plano dele, pelo link.'}
    <a href="${esc(base)}/mapa?mes=${esc(f.mes.chave)}">Ver e ajustar o plano de contas</a></div></section>
  ${especificos}
  ${publico ? '' : blocoConfig(f, form)}
  ${publico ? '' : blocoEscritorio(escritorio, escritorioAchado, form)}
  ${publico ? '' : blocoLinks(links, novoLink, f.cfg)}
  <p class="fontes">Regras usadas (conferidas em set/2026): ${Object.values(FONTES).map(esc).join(' · ')}. Estimativas de imposto são referência para planejar; a apuração oficial é do contador.</p>
</main>`;
  return moldura(publico ? `Contador · ${empresa?.negocio_nome ?? ''}` : `Contador e impostos · ${dono?.negocio ?? dono?.nome ?? ''}`, corpo, nonce);
}

/**
 * O Relatório Mensal das Receitas Brutas do MEI, no modelo da Res. CGSN
 * 140/2018 (Anexo X) — página para imprimir, assinar e guardar com as notas.
 */
export function relatorioMensalMei({ empresa, f }) {
  const r = f.receitas;
  const val = (nat, com) => (com ? r.comNota[nat] : r.semNota[nat]) ?? 0;
  const bloco = (titulo, nat, rotSem, rotCom, rotTot, [a, b, c]) => `
    <tr class="sec"><td colspan="2">${titulo}</td></tr>
    <tr><td>${a} – ${rotSem}</td><td class="v">${reais(val(nat, false))}</td></tr>
    <tr><td>${b} – ${rotCom}</td><td class="v">${reais(val(nat, true))}</td></tr>
    <tr class="tot"><td>${c} – ${rotTot} (${a} + ${b})</td><td class="v">${reais(r.porNatureza[nat] ?? 0)}</td></tr>`;
  const aClass = r.porNatureza.a_classificar ?? 0;
  const [ano, mes] = f.mes.chave.split('-');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Relatório Mensal das Receitas Brutas — ${esc(mes)}/${esc(ano)}</title><meta name="robots" content="noindex">
<style>body{font:13.5px Arial,Helvetica,sans-serif;color:#111;margin:0;background:#F4F6F9}main{max-width:760px;margin:24px auto;background:#fff;padding:32px 36px;border:1px solid #ddd}
h1{font-size:16px;text-align:center;margin:0 0 18px;letter-spacing:.02em}table{width:100%;border-collapse:collapse}td{border:1px solid #999;padding:7px 9px;vertical-align:top}
.v{text-align:right;white-space:nowrap;width:150px}.sec td{background:#EEE;font-weight:700;font-size:12.5px}.tot td{font-weight:700}.geral td{font-weight:700;background:#F6F6F6;font-size:14px}
.cab td{border:0;padding:3px 0}.ass{margin-top:36px;display:grid;grid-template-columns:1fr 1fr;gap:30px}.ass div{border-top:1px solid #333;padding-top:6px;text-align:center;font-size:12px}
.aviso{background:#FFF4D6;border:1px solid #EBD9AE;padding:10px 12px;margin-bottom:14px;font-size:12.5px}.anexos{margin-top:18px;font-size:12px;line-height:1.6}
@media print{body{background:#fff}main{border:0;margin:0;max-width:none;padding:0}.naoimprime{display:none}}</style></head><body><main>
${aClass ? `<div class="aviso naoimprime">⚠️ ${reais(aClass)} em vendas ainda sem natureza (produto ou serviço). Defina em Contador e impostos antes de imprimir — elas não entram nas linhas abaixo.</div>` : ''}
<h1>RELATÓRIO MENSAL DAS RECEITAS BRUTAS</h1>
<table class="cab"><tr><td><b>CNPJ:</b> ${esc(documentoBonito(empresa?.cnpj) ?? '_______________________')}</td></tr>
<tr><td><b>Empreendedor individual:</b> ${esc(empresa?.negocio_nome ?? '')}</td></tr>
<tr><td><b>Período de apuração:</b> ${esc(nomeDoMes(f.mes.chave))}</td></tr></table>
<table style="margin-top:14px">
${bloco('RECEITA BRUTA MENSAL – REVENDA DE MERCADORIAS (COMÉRCIO)', 'revenda', 'Revenda de mercadorias com dispensa de emissão de documento fiscal', 'Revenda de mercadorias com documento fiscal emitido', 'Total das receitas com revenda de mercadorias', ['I', 'II', 'III'])}
${bloco('RECEITA BRUTA MENSAL – VENDA DE PRODUTOS INDUSTRIALIZADOS (INDÚSTRIA)', 'industria', 'Venda de produtos industrializados com dispensa de emissão de documento fiscal', 'Venda de produtos industrializados com documento fiscal emitido', 'Total das receitas com venda de produtos industrializados', ['IV', 'V', 'VI'])}
${bloco('RECEITA BRUTA MENSAL – PRESTAÇÃO DE SERVIÇOS', 'servico', 'Receita com prestação de serviços com dispensa de emissão de documento fiscal', 'Receita com prestação de serviços com documento fiscal emitido', 'Total das receitas com prestação de serviços', ['VII', 'VIII', 'IX'])}
<tr class="geral"><td>X – Total geral das receitas brutas no mês (III + VI + IX)</td><td class="v">${reais((r.porNatureza.revenda ?? 0) + (r.porNatureza.industria ?? 0) + (r.porNatureza.servico ?? 0))}</td></tr>
</table>
<div class="ass"><div>Local e data</div><div>Assinatura do empresário</div></div>
<div class="anexos"><b>Encontram-se anexados a este relatório:</b><br>
– Os documentos fiscais comprobatórios das entradas de mercadorias e serviços tomados referentes ao período;<br>
– As notas fiscais relativas às operações ou prestações realizadas eventualmente emitidas.</div>
<p class="naoimprime" style="margin-top:22px;font-size:11.5px;color:#666">Gerado pelo Zappy Core a partir das vendas registradas (data da venda). "Com documento fiscal" = vendas com nota emitida pelo sistema; notas emitidas fora dele contam como "com dispensa" — ajuste à mão se for o caso.</p>
</main></body></html>`;
}
