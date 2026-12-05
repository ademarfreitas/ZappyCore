/**
 * O PDV — frente de caixa. Tela cheia, feita para o balcão: teclado e leitor
 * de código de barras no computador, polegar no celular.
 *
 * Inspirado no que há de melhor (Square, Shopify POS, Linx, Bling, Kyte,
 * Stone) e adaptado ao Zappy:
 *   · LEITOR DE CÓDIGO DE BARRAS EM QUALQUER MOMENTO: o leitor USB/Bluetooth
 *     "digita" muito rápido e termina com Enter — a tela reconhece a rajada
 *     esteja onde estiver o cursor (até com o pagamento aberto: o item entra
 *     e o total se refaz) e devolve o campo como estava;
 *   · etiqueta de balança (prefixo 2: preço ou peso dentro do código);
 *   · código que não existe: cadastro rápido ali mesmo (quem pode cadastrar);
 *   · busca única: nome, SKU ou código; "3*7891234567890" = 3 unidades;
 *     câmera do celular lê código;
 *   · item: quantidade, preço e desconto por item; desconto no total; acima
 *     do limite, o PIN do gerente;
 *   · vendas em espera (o cliente foi buscar mais uma coisa) e orçamento
 *     carregado no carrinho;
 *   · pagamento em uma ou mais formas: dinheiro (troco), Pix (QR), débito e
 *     crédito (bandeira, autorização, parcelas, a taxa estimada), caderneta e
 *     vale-troca;
 *   · sem internet a venda fica guardada e sobe sozinha — sem duplicar;
 *   · depois da venda: recibo (80 mm ou WhatsApp) e NFC-e.
 * Atalhos: F2 busca · F3 vendedor · F4 desconto · F6 cliente · F7 espera · F8 orçamento · F10 nova venda ·
 * F9 pagar (com o pagamento aberto: concluir) · Alt+1…Alt+6 a forma de pagamento · Esc fecha.
 */
import { esc, moldura, topo, ic } from './html.js';
import { logotipo } from './marca.js';
import { FORMAS } from './pdv/caixa.js';
import { BANDEIRAS } from './pdv/venda.js';
import { REEMBOLSOS, ESCOLHAS } from './pdv/devolucao.js';
import { documentoBonito } from './empresa.js';
import { PORTA_AGENTE } from './pdv/cupom.js';
import { aplicaPromocoes } from './pdv/promocoes.js';

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (v) => `${Number(v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
const dataBr = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');

/** O símbolo do Pix (marca do Banco Central), na cor oficial — o cliente reconhece de longe. */
const PIX_LOGO = '<svg width="24" height="24" viewBox="0 0 24 24" role="img" aria-label="Pix"><path fill="#32BCAD" d="M5.283 18.36a3.505 3.505 0 0 0 2.493-1.032l3.6-3.6a.684.684 0 0 1 .946 0l3.613 3.613a3.504 3.504 0 0 0 2.493 1.032h.71l-4.56 4.56a3.647 3.647 0 0 1-5.156 0L4.85 18.36ZM18.428 5.627a3.505 3.505 0 0 0-2.493 1.032l-3.613 3.614a.67.67 0 0 1-.946 0l-3.6-3.6A3.505 3.505 0 0 0 5.283 5.64h-.434l4.573-4.572a3.646 3.646 0 0 1 5.156 0l4.559 4.559ZM1.068 9.422 3.79 6.699h1.492a2.483 2.483 0 0 1 1.744.722l3.6 3.6a1.73 1.73 0 0 0 2.443 0l3.614-3.613a2.482 2.482 0 0 1 1.744-.723h1.767l2.737 2.737a3.646 3.646 0 0 1 0 5.156l-2.736 2.736h-1.768a2.482 2.482 0 0 1-1.744-.722l-3.613-3.613a1.77 1.77 0 0 0-2.444 0l-3.6 3.6a2.483 2.483 0 0 1-1.744.722H3.791l-2.723-2.722a3.646 3.646 0 0 1 0-5.157Z"/></svg>';
const hora = (d) => new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const verde = 'background:#EAF5F0;border-color:#CFE6DC;color:#0B5C42';

// ------------------------------------------------------------------ abrir o caixa

const ESTILO_CAIXA = `
.cx-abrir{max-width:520px}
.cx-abrir label{display:flex;flex-direction:column;gap:6px;font-size:12.5px;font-weight:500;color:var(--fraco);margin-top:14px}
.cx-abrir input,.cx-abrir select{font:inherit;font-size:22px;font-weight:600;padding:10px 14px;border:1px solid var(--borda);border-radius:12px;background:#fff}
.cx-abrir select{font-size:16px;font-weight:500}
.cx-abrir .bt{margin-top:18px;min-height:48px;font-size:15px;width:100%}
.z{display:grid;grid-template-columns:1fr auto;gap:8px 16px;font-size:14px;margin-top:12px}
.z span:nth-child(even){text-align:right;font-weight:600;font-variant-numeric:tabular-nums}
.z .sep{grid-column:1/-1;border-top:1px dashed var(--borda);margin:4px 0}
.dif{margin-top:16px;border-radius:12px;padding:14px 16px;font-size:15px;font-weight:600}
.dif.ok{background:#EAF5F0;color:#0B5C42}.dif.ruim{background:#FDF1EB;color:#A8380A}
.opcoes{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
.opcoes label{flex-direction:row!important;align-items:center;gap:8px!important;margin:0!important;border:1px solid var(--borda);border-radius:12px;padding:10px 12px;font-size:14px!important;color:var(--tinta)!important;cursor:pointer;background:#fff}
.opcoes label:has(input:checked){border-color:var(--marinho);background:var(--realce)}
.opcoes input{width:auto;font-size:14px;padding:0}
.lin{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin-top:4px}
.kpi{background:#fff;border:1px solid var(--borda);border-radius:14px;padding:14px 16px}
.kpi small{display:block;color:var(--fraco);font-size:12px}.kpi b{display:block;font-size:22px;margin-top:4px;font-variant-numeric:tabular-nums}
.kpi span{font-size:12px;color:var(--fraco)}
.barra-h{display:flex;align-items:center;gap:8px;font-size:12.5px;margin:3px 0}
.barra-h i{display:block;height:10px;border-radius:5px;background:var(--marinho-3,#3A6EA5);min-width:2px}
.qtd{width:90px;font:inherit;font-size:15px;padding:6px 8px;border:1px solid var(--borda);border-radius:8px}
`;

export function paginaAbrirCaixa({ dono, plano, form, nonce, recentes = [], erro = null, podeVerTurnos = false, depositos = [] }) {
  const corpo = `${topo(dono, 'pdv', '', plano)}<style>${ESTILO_CAIXA}</style>
<main class="env">
  <div class="secao" style="margin-top:0"><div><h1>PDV — frente de caixa</h1><div class="dica">Venda no balcão com leitor de código de barras, troco, Pix, cartão, caderneta, vale-troca e devolução.</div></div>
    ${podeVerTurnos ? '<a class="bt2" href="/pdv/relatorio">Relatório do balcão</a>' : ''}</div>
  <section class="cx cx-abrir"><h2>Abrir o caixa</h2><div class="dica">Conte o dinheiro que está na gaveta para começar o dia (o "fundo de troco").</div>
    ${erro ? `<div class="aviso" style="margin-top:12px">${esc(erro)}</div>` : ''}
    <form method="post" action="/pdv/abrir"><input type="hidden" name="form" value="${esc(form)}">
      <label>Operador<input name="operador" value="${esc(dono.nome ?? '')}" maxlength="80" style="font-size:16px;font-weight:500"></label>
      <label>Fundo de troco (R$)<input name="fundo" inputmode="decimal" placeholder="0,00" autofocus autocomplete="off"></label>
      ${depositos.length ? `<label>Vende do depósito<select name="deposito">${depositos.map((d) => `<option value="${esc(d.id ?? '')}">${esc(d.nome)}</option>`).join('')}</select></label>` : ''}
      <button class="bt" type="submit">Abrir o caixa</button>
    </form></section>
  ${podeVerTurnos && recentes.length ? `<section class="cx"><h2>Últimos caixas</h2><div style="overflow-x:auto"><table class="rel" style="margin-top:10px">
    <thead><tr><th>Caixa</th><th>Operador</th><th>Aberto</th><th>Fechado</th><th class="d">Vendas</th><th class="d">Total</th><th class="d">Diferença</th></tr></thead>
    <tbody>${recentes.map((s) => `<tr><td><a href="/pdv/caixa/${esc(s.id)}">nº ${s.numero}</a></td><td>${esc(s.operador)}</td><td>${hora(s.aberto_em)}</td><td>${s.fechado_em ? hora(s.fechado_em) : '<span class="selo med">aberto</span>'}</td>
      <td class="d">${s.vendas}</td><td class="d">${reais(s.total)}</td><td class="d">${s.diferenca === null ? '—' : `<span class="${s.diferenca < 0 ? 'barro' : s.diferenca > 0 ? 'cinza' : 'verde'}">${reais(s.diferenca)}</span>`}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
</main>`;
  return moldura(`PDV · ${dono.negocio ?? ''}`, corpo, nonce);
}

/** O relatório do caixa (X durante, Z fechado). */
function linhasZ(r, contado = null) {
  const s = r.sessao;
  const rec = r.recebimentos ?? {}, dev = r.devolucoes ?? {};
  return `<div class="z">
    <span>Caixa nº ${s.numero} · ${esc(s.operador)}</span><span>${hora(s.aberto_em)}${s.fechado_em ? ` → ${hora(s.fechado_em)}` : ''}</span>
    <span class="sep"></span>
    <span>Vendas</span><span>${r.vendas.quantas} · ${reais(r.vendas.total)}</span>
    <span>Ticket médio</span><span>${reais(r.vendas.ticket)}</span>
    ${r.descontos ? `<span>Descontos dados</span><span>${reais(r.descontos)}</span>` : ''}
    <span class="sep"></span>
    ${Object.entries(FORMAS).map(([k, rot]) => `<span>${esc(rot)}</span><span>${reais(r.porForma[k])}</span>`).join('')}
    ${r.taxas ? `<span>Taxas da maquininha (estimadas)</span><span>− ${reais(r.taxas)}</span>` : ''}
    <span class="sep"></span>
    <span>Fundo de troco</span><span>${reais(s.fundo)}</span>
    ${rec.quantas ? `<span>Caderneta recebida (${rec.quantas})</span><span>${reais(rec.valor)}${rec.dinheiro ? ` · em dinheiro ${reais(rec.dinheiro)}` : ''}</span>` : ''}
    ${dev.quantas ? `<span>Devoluções (${dev.quantas})</span><span>${reais(dev.valor)}${dev.dinheiro ? ` · em dinheiro ${reais(dev.dinheiro)}` : ''}</span>` : ''}
    <span>Sangrias (${r.sangrias.quantas})</span><span>− ${reais(r.sangrias.valor)}</span>
    <span>Suprimentos (${r.suprimentos.quantas})</span><span>+ ${reais(r.suprimentos.valor)}</span>
    <span>Vendas canceladas (${r.cancelamentos.quantas})</span><span>${reais(r.cancelamentos.valor)}</span>
    ${r.aprovacoes ? `<span>Descontos aprovados pelo gerente</span><span>${r.aprovacoes}</span>` : ''}
    <span class="sep"></span>
    <span><b>Dinheiro esperado na gaveta</b></span><span>${reais(r.esperado.dinheiro)}</span>
    ${contado ? `<span><b>Dinheiro contado</b></span><span>${reais(contado.dinheiro)}</span>` : ''}
    ${r.vales ? `<span class="sep"></span>
    <span>Vale-troca emitido · usado no turno</span><span>${reais(r.vales.troca.emitido)} · ${reais(r.vales.troca.usado)}</span>
    <span>Cashback dado · usado no turno</span><span>${reais(r.vales.cashback.emitido)} · ${reais(r.vales.cashback.usado)}</span>
    <span><b>A loja deve em vale-troca</b></span><span>${reais(r.vales.emAberto.troca)}</span>
    <span><b>A loja deve em cashback</b></span><span>${reais(r.vales.emAberto.cashback)}</span>
    <span class="cinza" style="grid-column:1/-1;font-size:12px">Saldo em aberto${s.fechado_em ? ' no fechamento' : ' agora'}, de todos os turnos e dentro da validade: é mercadoria que o cliente ainda vai levar sem pagar.</span>` : ''}
  </div>`;
}

export function paginaFecharCaixa({ dono, plano, form, nonce, sessao, erro = null }) {
  const corpo = `${topo(dono, 'pdv', '', plano)}<style>${ESTILO_CAIXA}</style>
<main class="env">
  <div class="secao" style="margin-top:0"><div><h1>Fechar o caixa nº ${sessao.numero}</h1><div class="dica">Conte a gaveta e digite o que contou. O esperado aparece depois — é assim que a conferência vale.</div></div>
    <a class="bt2" href="/pdv">Voltar ao PDV</a></div>
  <section class="cx cx-abrir">
    ${erro ? `<div class="aviso">${esc(erro)}</div>` : ''}
    <form method="post" action="/pdv/fechar"><input type="hidden" name="form" value="${esc(form)}">
      <label>Dinheiro na gaveta (R$)<input name="dinheiro" inputmode="decimal" placeholder="0,00" required autofocus autocomplete="off"></label>
      <div class="dica" style="margin-top:14px">Opcional — os totais do relatório da maquininha e do banco, para comparar:</div>
      <label>Pix (R$)<input name="pix" inputmode="decimal" autocomplete="off" style="font-size:16px"></label>
      <label>Débito (R$)<input name="debito" inputmode="decimal" autocomplete="off" style="font-size:16px"></label>
      <label>Crédito (R$)<input name="credito" inputmode="decimal" autocomplete="off" style="font-size:16px"></label>
      <label>Observação<input name="observacao" maxlength="300" style="font-size:15px;font-weight:400"></label>
      <div class="dica" style="margin-top:10px">Se faltar ou sobrar dinheiro, a diferença vira lançamento no financeiro (falta = "diferença de caixa").</div>
      <button class="bt" type="submit">Fechar o caixa</button>
    </form></section>
</main>`;
  return moldura('Fechar o caixa', corpo, nonce);
}

export function paginaRelatorioCaixa({ dono, plano, nonce, r, recemFechado = false }) {
  const s = r.sessao;
  const dif = s.diferenca;
  const contado = s.contado ?? null;
  const conf = (k) => (contado?.[k] === null || contado?.[k] === undefined ? '' : `<span>${esc(FORMAS[k])} (informado)</span><span>${reais(contado[k])}${Math.abs(contado[k] - (r.esperado[k] ?? r.porForma[k] ?? 0)) > 0.009 ? ' ⚠️' : ''}</span>`);
  const corpo = `${topo(dono, 'pdv', '', plano)}<style>${ESTILO_CAIXA}</style>
<main class="env">
  <div class="secao" style="margin-top:0"><div><h1>${s.fechado_em ? 'Relatório de fechamento (Z)' : 'Relatório parcial do caixa (X)'}</h1><div class="dica">${recemFechado ? 'Caixa fechado. O resumo foi para o WhatsApp do dono.' : ''}</div></div>
    <a class="bt2" href="/pdv">${s.fechado_em ? 'Abrir outro caixa' : 'Voltar ao PDV'}</a></div>
  <section class="cx cx-abrir" style="max-width:560px">
    ${linhasZ(r, contado)}
    ${contado ? `<div class="z">${conf('pix')}${conf('debito')}${conf('credito')}</div>` : ''}
    ${dif === null || dif === undefined ? '' : `<div class="dif ${Math.abs(dif) < 0.01 ? 'ok' : 'ruim'}">${Math.abs(dif) < 0.01 ? '✅ O dinheiro bateu.' : dif > 0 ? `Sobrou ${reais(dif)} na gaveta.` : `Faltou ${reais(-dif)} na gaveta.`}</div>`}
    ${s.observacao ? `<div class="dica" style="margin-top:10px">Obs.: ${esc(s.observacao)}</div>` : ''}
  </section>
</main>`;
  return moldura('Caixa', corpo, nonce);
}

// ------------------------------------------------------------------ a tela do PDV

const ESTILO = `
body:has(.pdv){padding:0!important;background:#EEF1F5;overflow:hidden}
.pdv{position:fixed;inset:0;display:grid;grid-template-rows:56px 1fr;font-size:14px}
.pdv-topo{display:flex;align-items:center;gap:12px;padding:0 14px;background:var(--marinho);color:#fff}
.pdv-topo .logo{color:#fff}.pdv-topo .logo-nome{display:inline!important}
.pdv-topo .info{font-size:12.5px;color:rgba(255,255,255,.75);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pdv-topo .info b{color:#fff}
.pdv-topo .acs{margin-left:auto;display:flex;gap:6px;align-items:center}
.pdv-topo .acs a,.pdv-topo .acs button,.pdv-topo .acs summary{font:inherit;font-size:12.5px;font-weight:600;color:#fff;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);border-radius:9px;padding:7px 11px;cursor:pointer;white-space:nowrap;list-style:none}
.pdv-topo .acs summary::-webkit-details-marker{display:none}
.pdv-topo .acs a:hover,.pdv-topo .acs button:hover,.pdv-topo .acs summary:hover{background:rgba(255,255,255,.18)}
.mais{position:relative}
.mais .menu{position:absolute;right:0;top:calc(100% + 6px);background:#fff;border:1px solid var(--borda);border-radius:12px;box-shadow:var(--sombra-menu);min-width:230px;padding:6px;z-index:40;display:flex;flex-direction:column}
.pdv-topo .mais .menu a{color:var(--tinta);background:none;border:0;border-radius:8px;padding:10px 12px;font-weight:500;font-size:13.5px}
.pdv-topo .mais .menu a:hover{background:var(--suave)}
.leitor{font-size:11.5px;color:rgba(255,255,255,.7);display:flex;align-items:center;gap:5px;white-space:nowrap}
.leitor i{width:8px;height:8px;border-radius:50%;background:#3DDC97;display:inline-block}
.leitor.bip i{background:#F5C450;box-shadow:0 0 0 4px rgba(245,196,80,.35)}
.fila{display:none;background:#F5C450!important;color:#3B2A00!important;border-color:#F5C450!important}
.fila.tem{display:inline-flex}
.recusada{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px 0;border-bottom:1px solid var(--borda)}.recusada>span{flex:1 1 180px}
.pdv-corpo{display:grid;grid-template-columns:minmax(0,1fr) 430px;min-height:0}
.lado-prod{display:flex;flex-direction:column;min-height:0;padding:14px;gap:12px}
.busca{display:flex;gap:8px}
.busca .campo{flex:1;display:flex;align-items:center;gap:10px;background:#fff;border:2px solid var(--borda);border-radius:14px;padding:0 14px;height:54px}
.busca .campo:focus-within{border-color:var(--marinho-3)}
.busca input{flex:1;min-width:0;border:0;outline:0;font:inherit;font-size:18px;background:transparent}
.busca kbd,.atalho{font:600 11px Inter,system-ui;color:var(--fraco);border:1px solid var(--borda);border-bottom-width:2px;border-radius:6px;padding:1px 6px;background:var(--suave)}
.busca .cam{width:54px;height:54px;border-radius:14px;border:2px solid var(--borda);background:#fff;cursor:pointer;display:grid;place-items:center;color:var(--marinho)}
.grade-prod{flex:1;overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px;align-content:start;padding-bottom:8px}
.tile{background:#fff;border:1px solid var(--borda);border-radius:14px;padding:12px;text-align:left;cursor:pointer;font:inherit;display:flex;flex-direction:column;gap:4px;min-height:96px;transition:transform .06s,border-color .1s,background-color .3s ease-out}
.tile:hover{border-color:var(--marinho-3)}.tile:active{transform:scale(.97)}
.tile.flash{background:#EAF5F0}
.tile .n{font-weight:500;font-size:13px;line-height:1.35;color:#374151;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.tile .e{font-size:11px;color:var(--fraco);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.tile .e.baixo{color:#E11D48;font-weight:500}
.tile .p{font-size:17px;font-weight:700;color:var(--marinho);margin-top:auto;padding-top:8px;border-top:1px solid #f0f0f0;font-variant-numeric:tabular-nums;letter-spacing:-0.01em}
.tile.sem-estoque{background:#FFF8F8}.tile.sem-estoque .p{color:#94A3B8}
.tile.serv .p{color:#0F6B4C}
.vazio-prod{grid-column:1/-1;color:var(--fraco);padding:30px 6px;text-align:center}
.lado-car{background:#fff;border-left:1px solid var(--borda);display:flex;flex-direction:column;min-height:0}
.car-cab{display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-bottom:1px solid var(--linha);gap:8px}
.car-cab h2{margin:0;font-size:15px}
.car-cli{font-size:12.5px;color:var(--fraco);display:flex;gap:6px;align-items:center;min-width:0}
.car-cli span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.orc{font-size:11.5px;background:#FFF6E0;color:#7A5200;border-radius:8px;padding:3px 8px;margin:8px 16px 0;display:none}
.orc.on{display:block}
.itens{flex:1;overflow-y:auto;padding:6px 10px}
.it{display:grid;grid-template-columns:1fr auto;gap:2px 10px;padding:10px 6px;border-bottom:1px solid var(--linha);align-items:center}
.it .nm{font-weight:600;font-size:14px;background:none;border:0;padding:0;text-align:left;font-family:inherit;cursor:pointer;color:var(--tinta)}
.it .nm:hover{text-decoration:underline}
.it .tt{font-weight:700;font-variant-numeric:tabular-nums;text-align:right}
.it .dsc{grid-column:1/-1;font-size:12px;color:#0F6B4C}
.it .qt{display:flex;align-items:center;gap:6px;font-size:12.5px;color:var(--fraco)}
.it .qt button{width:30px;height:30px;border-radius:9px;border:1px solid var(--borda);background:#fff;font-size:16px;cursor:pointer;color:var(--tinta)}
.it .qt .q{min-width:34px;text-align:center;font-weight:600;color:var(--tinta);font-size:14px}
.it .rm{border:0;background:none;color:#A8380A;font-size:12px;cursor:pointer;justify-self:end}
.it.novo{animation:pisca .6s}
@keyframes pisca{from{background:#FFF6E0}to{background:transparent}}
.car-vazio{color:var(--fraco);text-align:center;padding:40px 20px;line-height:1.6}
.totais{border-top:1px solid var(--borda);padding:12px 16px 14px;display:flex;flex-direction:column;gap:6px}
.totais .l{display:flex;justify-content:space-between;font-size:13.5px;color:var(--meio)}
.totais .tot{display:flex;justify-content:space-between;align-items:baseline;margin-top:4px}
.totais .tot b{font-size:30px;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.botoes{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}
.bp{font:inherit;font-size:13.5px;font-weight:600;border-radius:12px;padding:11px;border:1px solid var(--borda);background:#fff;cursor:pointer;color:var(--tinta);display:flex;justify-content:center;align-items:center;gap:7px;text-decoration:none}
.bp.pagar{grid-column:1/-1;background:#059669;border-color:#059669;color:#fff;font-size:18px;padding:16px;transition:opacity .15s}
.bp.pagar:disabled{opacity:.4;cursor:not-allowed}
.bp .cont{background:#F5C450;color:#3B2A00;border-radius:10px;padding:0 7px;font-size:11.5px}
.modal{position:fixed;inset:0;background:rgba(15,27,45,.5);display:none;align-items:center;justify-content:center;z-index:50;padding:16px}
.modal.aberto{display:flex}
.caixa-m{background:#fff;border-radius:18px;width:min(580px,100%);max-height:calc(100vh - 32px);overflow-y:auto;padding:20px 22px;box-shadow:var(--sombra-menu)}
.caixa-m h3{margin:0 0 4px;font-size:18px}
.caixa-m .falta{font-size:30px;font-weight:700;letter-spacing:-.02em;margin:6px 0 2px;font-variant-numeric:tabular-nums}
.formas{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;margin-top:14px}
.forma{font:inherit;border:2px solid var(--borda);background:#fff;border-radius:14px;padding:12px 4px;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:6px;font-size:12px;font-weight:600;color:var(--tinta)}
.forma .ico{font-size:22px;line-height:1}
.forma.on{border-color:var(--marinho);background:var(--realce)}
.forma[data-f="pix"].on{border-color:#32BCAD;background:#EAF8F6}
.forma .ico svg{display:block;width:24px;height:24px}
.campo-m{margin-top:14px;display:flex;flex-direction:column;gap:6px;font-size:12.5px;color:var(--fraco);font-weight:500}
.campo-m input,.campo-m select{font:inherit;font-size:22px;font-weight:600;padding:10px 12px;border:1px solid var(--borda);border-radius:12px;color:var(--tinta);background:#fff}
.campo-m select{font-size:16px}
.dupla{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.notas{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.notas button{font:inherit;font-size:13px;font-weight:600;border:1px solid var(--borda);background:var(--suave);border-radius:10px;padding:8px 12px;cursor:pointer}
.troco{margin-top:10px;font-size:15px;font-weight:600;color:#0B5C42}
.info-m{margin-top:8px;font-size:12.5px;color:var(--fraco)}
.pix-qr{display:flex;gap:14px;align-items:center;margin-top:12px;flex-wrap:wrap}
.forma .atalho{font-size:10px;padding:0 5px;margin-top:2px}
.tef{display:none;align-items:center;gap:14px;margin-top:14px;padding:14px 16px;border-radius:14px;background:#F1F6FF;border:1px solid #CFDDF5}
.tef.on{display:flex}.tef.ok{background:var(--entra-fundo);border-color:#CFE6DC}.tef.ruim{background:#FDF1EB;border-color:#F2D2C2}
.tef-ic{font-size:30px;line-height:1}.tef.esperando .tef-ic{animation:pulsa 1.2s ease-in-out infinite}
.tef-q{flex:1;min-width:0}.tef-q b{font-size:15px;display:block}.tef-q div{font-size:13px;color:var(--meio);margin-top:2px}
@keyframes pulsa{50%{transform:scale(1.15);opacity:.7}}
.pix-qr svg{width:180px;height:180px;border:1px solid var(--borda);border-radius:12px;padding:6px;background:#fff}
.pix-qr textarea{flex:1;min-width:180px;font:11px ui-monospace,monospace;height:90px;border:1px solid var(--borda);border-radius:10px;padding:8px;resize:none}
.pagos{margin-top:14px;border-top:1px solid var(--linha)}
.pagos div{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--linha);font-size:14px}
.pagos button{border:0;background:none;color:#A8380A;cursor:pointer;font-size:12px}
.acoes-m{display:flex;gap:8px;margin-top:16px;flex-wrap:wrap}
.acoes-m .bp{flex:1}
.acoes-m .bp.ok{background:#16805C;border-color:#16805C;color:#fff;font-size:16px}
.ok-venda{text-align:center}
.ok-venda .check{width:64px;height:64px;border-radius:50%;background:#EAF5F0;color:#16805C;display:grid;place-items:center;font-size:32px;margin:4px auto 10px}
.ok-venda .troco-g{font-size:34px;font-weight:700;color:#0B5C42;margin:6px 0}
.lista-cli{max-height:300px;overflow-y:auto;margin-top:8px;border:1px solid var(--borda);border-radius:12px}
.lista-cli button{display:flex;justify-content:space-between;align-items:center;gap:10px;width:100%;font:inherit;text-align:left;border:0;border-bottom:1px solid var(--linha);background:#fff;padding:10px 12px;cursor:pointer}
.lista-cli button:hover{background:var(--suave)}
.lista-cli small{color:var(--fraco)}
.lista-cli .deve{color:#A8380A;font-weight:600}
.lista-cli .tem-vale{color:#0F6B4C;font-weight:600}
.it .dsc.promo{color:#A8380A;font-weight:600}
.car-vend{display:block;margin:6px 16px 0;padding:4px 10px;border:1px dashed #C9D3CF;border-radius:8px;background:none;font-size:12.5px;color:var(--fraco);text-align:left;cursor:pointer}
.car-vend.on{border-style:solid;border-color:#0F6B4C;color:#0F6B4C;font-weight:600}
.msg{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:var(--tinta);color:#fff;border-radius:12px;padding:10px 16px;font-size:14px;z-index:60;display:none;max-width:90vw}
.msg.on{display:block}.msg.ruim{background:#A8380A}
video.cam-v{width:100%;border-radius:12px;background:#000;max-height:50vh}
.ver-car{display:none}
@media(max-width:900px){
  .pdv-corpo{grid-template-columns:1fr}
  .lado-car{position:fixed;left:0;right:0;bottom:0;max-height:86vh;border-left:0;border-top:1px solid var(--borda);border-radius:18px 18px 0 0;box-shadow:0 -10px 30px rgba(15,27,45,.18);transform:translateY(calc(100% - 132px));transition:transform .2s;z-index:30}
  .lado-car.aberto{transform:none}
  .ver-car{display:block;font:inherit;width:100%;border:0;background:none;padding:8px 0 0;color:var(--fraco);font-size:12px;cursor:pointer}
  .lado-prod{padding-bottom:150px}
  .formas{grid-template-columns:repeat(3,1fr)}
  .pdv-topo .info,.leitor{display:none}.pdv-topo .esconde-cel{display:none}
  .grade-prod{grid-template-columns:repeat(auto-fill,minmax(130px,1fr))}
  .botoes{grid-template-columns:1fr 1fr 1fr}
}
`;

const SCRIPT = `
(function(){
var D=JSON.parse(document.getElementById('pdv-dados').textContent);
var CHAVE='pdv-carrinho-'+D.sessao, FILA='pdv-fila-'+D.casa, ESPERA='pdv-espera-'+D.sessao;
var $=function(s){return document.querySelector(s);};
var brl=function(v){return 'R$ '+Number(v||0).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});};
var num=function(t){t=String(t==null?'':t).trim().replace(/\\s/g,'');if(!t)return NaN;if(t.indexOf(',')>=0)t=t.replace(/\\./g,'').replace(',','.');return Number(t);};
var r2=function(v){return Math.round(v*100)/100;};
var r3=function(v){return Math.round(v*1000)/1000;};
var virg=function(v){return String(v).replace('.',',');};
var uuid=function(){return (crypto.randomUUID?crypto.randomUUID():'10000000-1000-4000-8000-100000000000'.replace(/[018]/g,function(c){return (c^crypto.getRandomValues(new Uint8Array(1))[0]&15>>c/4).toString(16);}));};
var el=function(tag,attrs,kids){var e=document.createElement(tag);for(var k in (attrs||{})){if(k==='text')e.textContent=attrs[k];else if(k==='class')e.className=attrs[k];else if(k.slice(0,2)==='on')e.addEventListener(k.slice(2),attrs[k]);else e.setAttribute(k,attrs[k]);}(kids||[]).forEach(function(x){if(x)e.appendChild(typeof x==='string'?document.createTextNode(x):x);});return e;};
var msg=function(t,ruim){var m=$('#msg');m.textContent=t;m.className='msg on'+(ruim?' ruim':'');clearTimeout(msg.t);msg.t=setTimeout(function(){m.className='msg';},3800);};
var aberto=function(id){return $(id).classList.contains('aberto');};
var abre=function(id){$(id).classList.add('aberto');};
var fecha=function(id){$(id).classList.remove('aberto');};
var dia=function(n){return new Date(Date.now()+n*86400000).toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'});};
var getJ=function(url){return fetch(url,{headers:{'x-form':D.form}}).then(function(r){return r.json();});};

// ---------------- estado (o carrinho sobrevive a recarregar)
var vazio=function(){return {itens:[],desconto:0,cliente:null,pagos:[],vencimento:null,propostaId:null,propostaNumero:null};};
var E=vazio();
try{var s=JSON.parse(localStorage.getItem(CHAVE)||'null');if(s&&s.itens)E=Object.assign(vazio(),s);}catch(e){}
var guarda=function(){try{localStorage.setItem(CHAVE,JSON.stringify(E));}catch(e){}};
// ---------------- vendedor (≠ operador do caixa): fica escolhido até trocar
var VEND=null;try{VEND=JSON.parse(localStorage.getItem(CHAVE+':vend')||'null');}catch(e){}
if(VEND&&!(D.vendedores||[]).some(function(v){return v.id===VEND.id;}))VEND=null;
var vendedorAtual=function(){return VEND||((D.vendedores||[]).filter(function(v){return v.id===D.operadorId;})[0])||null;};
function pintaVend(){var b=$('#vend');if(!b)return;var v=vendedorAtual();b.textContent='Vendedor: '+(v?v.nome:'quem está no caixa');b.classList.toggle('on',!!VEND);}
function abreVendedor(){if(!(D.vendedores||[]).length)return;var l=$('#l-vend');l.textContent='';abre('#m-vend');
  (D.vendedores||[]).forEach(function(v){l.appendChild(el('button',{type:'button',onclick:function(){VEND=v.id===D.operadorId?null:{id:v.id,nome:v.nome};try{localStorage.setItem(CHAVE+':vend',JSON.stringify(VEND));}catch(e){}fecha('#m-vend');pintaVend();}},[el('span',{text:v.nome+(v.id===D.operadorId?' (você)':'')})]));});}
// ---------------- promoções automáticas (a MESMA função do servidor: pdv/promocoes.js)
var aplicaPromocoes=${aplicaPromocoes.toString()};
var hojeLocal=function(){var d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);};
var promos=function(){var r=aplicaPromocoes(E.itens.map(function(i){return {produtoId:i.id,categoria:i.cat||null,quantidade:i.q,preco:i.p,precoTabela:i.pt};}),D.promos||[],hojeLocal());
  E.itens.forEach(function(i,k){i.pr=r[k].desconto>0?Math.min(r[k].desconto,r2(i.q*i.p-(i.d||0))):0;i.prId=i.pr>0?r[k].promocaoId:null;i.prNome=i.pr>0?r[k].nome:null;});};
var bruto=function(){return r2(E.itens.reduce(function(s,i){return s+i.q*i.p;},0));};
var promoTotal=function(){promos();return r2(E.itens.reduce(function(s,i){return s+(i.pr||0);},0));};
var descItens=function(){var pt=promoTotal();return r2(pt+E.itens.reduce(function(s,i){return s+(i.d||0);},0));};
var total=function(){return r2(Math.max(0,bruto()-descItens()-E.desconto));};
var pago=function(){return r2(E.pagos.reduce(function(s,p){return s+p.valor;},0));};
var pctDesc=function(){var abaixo=E.itens.reduce(function(s,i){return s+(i.pt!=null&&i.p<i.pt?(i.pt-i.p)*i.q:0);},0);var pt=promoTotal();var ref=bruto()-pt+abaixo;return ref>0?r2((descItens()-pt+E.desconto+abaixo)/ref*100):0;};

// ---------------- catálogo, busca e leitura de código
var P=D.produtos, porCb={}, porSku={};
var indexa=function(p){if(p.cb)porCb[p.cb]=p;if(p.sku)porSku[String(p.sku).toLowerCase()]=p;};
P.forEach(indexa);
var sem=function(t){return String(t||'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase();};
function filtra(q){q=sem(q).trim();if(!q)return P.slice(0,60);var ps=q.split(/\\s+/);return P.filter(function(p){var n=sem(p.nome)+' '+(p.sku||'')+' '+(p.cb||'');return ps.every(function(x){return n.indexOf(x)>=0;});}).slice(0,60);}
function grade(lista){var g=$('#grade');g.textContent='';if(!lista.length){g.appendChild(el('div',{class:'vazio-prod',text:'Nada encontrado. Enter adiciona como item avulso — digite o valor depois.'}));return;}
  lista.forEach(function(p){var baixo=p.tipo==='produto'&&p.estoque<=0;var cls='tile'+(p.tipo==='servico'?' serv':'')+(baixo?' sem-estoque':'');var btn=el('button',{class:cls,type:'button',onclick:function(){btn.classList.add('flash');setTimeout(function(){btn.classList.remove('flash');},300);adiciona(p,1);}},[
    el('span',{class:'n',text:p.nome}),p.tipo==='produto'?el('span',{class:'e'+(baixo?' baixo':''),text:(baixo?'sem estoque · ':'')+'estoque '+Number(p.estoque).toLocaleString('pt-BR')}):el('span',{class:'e',text:'serviço'}),el('span',{class:'p',text:brl(p.preco)})]);g.appendChild(btn);});}
// o código lido: cadastro exato primeiro; depois etiqueta de balança (prefixo 2: preço ou peso)
function achaCodigo(t){var p=porCb[t]||porSku[t.toLowerCase()];if(p)return {p:p,q:1};
  var b=D.cfg.balanca;if(/^\\d{13}$/.test(t)&&t.indexOf(b.prefixo)===0){var ini=b.prefixo.length,cod=t.slice(ini,ini+b.digitos),val=Number(t.slice(ini+b.digitos,12));
    var pr=porCb[cod]||porSku[cod]||porSku[String(Number(cod))]||porCb[String(Number(cod))];
    if(pr&&val>0){if(b.tipo==='peso')return {p:pr,q:r3(val/1000),balanca:true};if(pr.preco>0)return {p:pr,q:r3(val/100/pr.preco),balanca:true,etiqueta:val/100};}}
  return null;}
var ultimo=null;
function adiciona(p,q,o){o=o||{};var x=!o.balanca&&E.itens.filter(function(i){return i.id===p.id&&i.p===Number(p.preco)&&!i.d&&!i.bal;})[0];
  if(x)x.q=r3(x.q+q);else{x={id:p.id,nome:p.nome,p:Number(p.preco),q:q,tipo:p.tipo,pt:Number(p.preco),bal:!!o.balanca,cat:p.cat||null};
    if(o.etiqueta){var dif=r2(x.q*x.p-o.etiqueta);if(dif>0)x.d=dif;}E.itens.push(x);}
  ultimo=x;if(p.tipo==='produto'&&p.estoque<q)msg('Atenção: o estoque de '+p.nome+' está em '+virg(p.estoque)+'.',true);guarda();desenha();bip();
  if(aberto('#m-pag')){escolhe(forma,true);msg(p.nome+' entrou na venda — total '+brl(total()));}}
function avulso(nome){var v=num(prompt('Valor de "'+nome+'" (R$):',''));if(!(v>=0))return;E.itens.push({id:null,nome:nome.slice(0,120),p:r2(v),q:1,tipo:'avulso',pt:null});guarda();desenha();}
function bip(){try{var a=bip.a||(bip.a=new (window.AudioContext||window.webkitAudioContext)());var o=a.createOscillator();o.frequency.value=880;o.connect(a.destination);o.start();o.stop(a.currentTime+0.06);}catch(e){}
  var l=$('#leitor');l.classList.add('bip');setTimeout(function(){l.classList.remove('bip');},250);}
function leuCodigo(t,q){q=q||1;var x=achaCodigo(t);
  if(aberto('#m-ok')){fecha('#m-ok');}
  if(x){adiciona(x.p,x.balanca?x.q:q*x.q,x);return;}
  if(/^\\d{8,14}$/.test(t)){if(D.podeCadastrar)return abreCadastro(t);msg('Código '+t+' não cadastrado. Chame quem cadastra produtos.',true);return;}
  var l=filtra(t);if(l.length===1||(l.length&&sem(l[0].nome)===sem(t)))return adiciona(l[0],q);
  avulso(t);}
var busca=$('#busca');
busca.addEventListener('input',function(){grade(filtra(busca.value.replace(/^\\d+(?:[.,]\\d+)?\\*/,'')));});
busca.addEventListener('keydown',function(e){if(e.key!=='Enter')return;e.preventDefault();var t=busca.value.trim();if(!t)return abrePagamento();
  var q=1,m=t.match(/^(\\d+(?:[.,]\\d+)?)\\*(.+)$/);if(m){q=num(m[1]);t=m[2].trim();}
  busca.value='';grade(filtra(''));leuCodigo(t,q);});

// ---------------- o leitor de código de barras em QUALQUER lugar da tela
// O leitor é um "teclado" que digita o código inteiro em poucos milissegundos e
// termina com Enter. Gente não digita assim: rajada de 6+ teclas com menos de
// 35 ms entre elas é leitura. Funciona com o cursor no campo de desconto, no
// pagamento, na busca de cliente ou em lugar nenhum — o campo volta ao que era.
var SC={buf:'',t0:0,last:0,alvo:null,valor:null};
document.addEventListener('keydown',function(e){
  if(e.ctrlKey||e.altKey||e.metaKey)return;
  var agora=performance.now();
  if(e.key&&e.key.length===1){
    if(agora-SC.last>60){SC.buf='';SC.t0=agora;SC.alvo=document.activeElement;SC.valor=SC.alvo&&('value' in SC.alvo)?SC.alvo.value:null;}
    SC.buf+=e.key;SC.last=agora;return;}
  if(e.key!=='Enter')return;
  var n=SC.buf.length,cod=SC.buf.trim(),media=n>1?(SC.last-SC.t0)/(n-1):999;SC.buf='';
  if(n<6||media>35||agora-SC.last>100)return;
  var a=document.activeElement;
  if(a===busca||(a&&a.dataset&&a.dataset.leitor==='livre'))return; // a busca e o campo do vale tratam o próprio Enter
  e.preventDefault();e.stopImmediatePropagation();
  if(SC.alvo&&SC.valor!==null&&('value' in SC.alvo)){SC.alvo.value=SC.valor;try{SC.alvo.dispatchEvent(new Event('input'));}catch(x){}}
  leuCodigo(cod);
},true);

// ---------------- carrinho
function desenha(){var box=$('#itens');box.textContent='';
  if(!E.itens.length)box.appendChild(el('div',{class:'car-vazio',text:'Carrinho vazio. Passe o leitor de código de barras, busque pelo nome ou toque num produto.'}));
  promos();E.itens.forEach(function(i,k){var liq=r2(i.q*i.p-(i.d||0)-(i.pr||0));var linha=el('div',{class:'it'+(i===ultimo?' novo':'')},[el('button',{class:'nm',type:'button',title:'Mudar quantidade, preço ou desconto',onclick:function(){abreItem(k);},text:i.nome+(i.bal?' ⚖':'')}),el('span',{class:'tt',text:brl(liq)}),
    el('span',{class:'qt'},[el('button',{type:'button','aria-label':'Menos',onclick:function(){i.q=r3(i.q-1);if(i.q<=0)E.itens.splice(k,1);else if(i.d)i.d=Math.min(i.d,r2(i.q*i.p));guarda();desenha();}},['−']),el('span',{class:'q',text:virg(i.q)}),
      el('button',{type:'button','aria-label':'Mais',onclick:function(){i.q=r3(i.q+1);guarda();desenha();}},['+']),el('span',{text:'× '+brl(i.p)+(i.pt!=null&&i.p!==i.pt?' (tabela '+brl(i.pt)+')':'')})]),
    el('button',{class:'rm',type:'button',onclick:function(){E.itens.splice(k,1);guarda();desenha();}},['remover']),
    i.d?el('span',{class:'dsc',text:'desconto − '+brl(i.d)}):null,i.pr?el('span',{class:'dsc promo',text:'🏷 '+i.prNome+' − '+brl(i.pr)}):null]);box.appendChild(linha);});
  if(ultimo){var n=box.querySelector('.novo');if(n)n.scrollIntoView({block:'nearest'});ultimo=null;}
  $('#subtotal').textContent=brl(bruto());var dt=r2(descItens()+E.desconto);$('#desc').textContent=dt?'− '+brl(dt)+' ('+virg(pctDesc())+'%)':brl(0);$('#total').textContent=brl(total());
  $('#ncar').textContent=E.itens.reduce(function(s,i){return s+i.q;},0).toLocaleString('pt-BR');
  $('#cli').textContent=E.cliente?E.cliente.nome:'sem cliente';$('#pagar').disabled=!E.itens.length||!(total()>0);
  var o=$('#orc');o.classList.toggle('on',!!E.propostaId);o.textContent=E.propostaId?'Do orçamento nº '+E.propostaNumero+' — ao concluir, ele fica aprovado':'';
  var acima=pctDesc()>D.cfg.descontoMax+0.001&&!D.supervisor&&D.cfg.exigeDesconto;$('#desc-aviso').style.display=acima?'':'none';
  esperaBotao();}

// desconto no total
$('#bt-desc').addEventListener('click',desconto);
function desconto(){if(!E.itens.length)return;var t=prompt('Desconto no total: valor em R$ (ex.: 5,00) ou porcentagem (ex.: 10%)',E.desconto?virg(E.desconto):'');if(t===null)return;t=t.trim();
  var base=r2(bruto()-descItens());var v=/%$/.test(t)?r2(base*num(t.slice(0,-1))/100):num(t);if(!(v>=0)||v>base)return msg('Desconto inválido.',true);E.desconto=r2(v||0);guarda();desenha();}
// um item: quantidade, preço e desconto
var itemK=null;
function abreItem(k){itemK=k;var i=E.itens[k];$('#i-nome').textContent=i.nome;$('#i-q').value=virg(i.q);$('#i-p').value=virg(i.p.toFixed(2));$('#i-d').value=i.d?virg(i.d.toFixed(2)):'';
  $('#i-tab').textContent=i.pt!=null?'Preço de tabela: '+brl(i.pt):'Item avulso';abre('#m-item');setTimeout(function(){$('#i-q').select();},30);}
$('#i-ok').addEventListener('click',function(){var i=E.itens[itemK];if(!i)return fecha('#m-item');var q=num($('#i-q').value),p=num($('#i-p').value),dt=$('#i-d').value.trim(),d=0;
  if(!(q>0))return msg('Quantidade inválida.',true);if(!(p>=0))return msg('Preço inválido.',true);
  if(dt){d=/%$/.test(dt)?r2(q*p*num(dt.slice(0,-1))/100):num(dt);if(!(d>=0)||d>q*p)return msg('Desconto inválido.',true);}
  i.q=r3(q);i.p=r2(p);i.d=r2(d)||0;guarda();fecha('#m-item');desenha();busca.focus();});
$('#i-rm').addEventListener('click',function(){E.itens.splice(itemK,1);guarda();fecha('#m-item');desenha();busca.focus();});
$('#bt-cli').addEventListener('click',function(){abreCliente(false);});
$('#bt-limpa').addEventListener('click',function(){if(E.itens.length&&!confirm('Limpar o carrinho?'))return;E=vazio();guarda();desenha();busca.focus();});
$('#ver-car').addEventListener('click',function(){$('.lado-car').classList.toggle('aberto');});

// ---------------- vendas em espera (o cliente foi buscar mais uma coisa)
var esperas=function(){try{return JSON.parse(localStorage.getItem(ESPERA)||'[]');}catch(e){return [];}};
var salvaEsperas=function(l){try{localStorage.setItem(ESPERA,JSON.stringify(l));}catch(e){}esperaBotao();};
function esperaBotao(){var n=esperas().length;var b=$('#bt-espera');b.textContent='';b.appendChild(document.createTextNode('⏸ Espera '));if(n)b.appendChild(el('span',{class:'cont',text:String(n)}));b.appendChild(el('span',{class:'atalho',text:'F7'}));}
function poeEmEspera(){if(!E.itens.length)return false;var l=esperas();l.push({quando:Date.now(),rotulo:(E.cliente?E.cliente.nome:'Balcão')+' · '+brl(total()),E:Object.assign({},E,{pagos:[]})});salvaEsperas(l);E=vazio();guarda();desenha();return true;}
function espera(){if(E.itens.length){poeEmEspera();msg('Venda em espera. Pode atender o próximo.');busca.focus();return;}abreEsperas();}
function abreEsperas(){var l=esperas(),box=$('#l-espera');box.textContent='';if(!l.length){msg('Nenhuma venda em espera.');return;}
  l.forEach(function(x,k){box.appendChild(el('button',{type:'button',onclick:function(){var lista=esperas();var y=lista.splice(k,1)[0];salvaEsperas(lista);if(E.itens.length)poeEmEspera();E=Object.assign(vazio(),y.E);guarda();desenha();fecha('#m-espera');busca.focus();}},
    [el('span',{},[x.rotulo,el('br'),el('small',{text:'desde '+new Date(x.quando).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})+' · '+x.E.itens.length+' itens'})]),el('span',{text:'retomar →'})]));});abre('#m-espera');}
$('#bt-espera').addEventListener('click',espera);

// ---------------- orçamento para o carrinho
function orcamento(){var n=prompt('Número do orçamento:','');if(!n)return;getJ('/pdv/orcamento?numero='+encodeURIComponent(n)).then(function(j){if(!j.ok)return msg(j.erro||'Orçamento não encontrado.',true);
  if(E.itens.length&&!confirm('Trocar o carrinho pelo orçamento nº '+j.numero+'? (o carrinho atual vai para a espera)'))return;if(E.itens.length)poeEmEspera();
  E=vazio();j.itens.forEach(function(i){var p=P.filter(function(x){return x.id===i.id;})[0];E.itens.push({id:p?p.id:null,nome:i.nome,p:Number(i.p),q:Number(i.q),tipo:p?p.tipo:'avulso',pt:p?Number(p.preco):null});});
  E.desconto=r2(Math.min(j.desconto||0,bruto()));if(j.cliente)E.cliente={id:j.cliente.id,nome:j.cliente.nome,telefone:j.cliente.telefone};E.propostaId=j.propostaId;E.propostaNumero=j.numero;guarda();desenha();msg('Orçamento nº '+j.numero+' no carrinho.');})
  .catch(function(){msg('Sem internet para buscar o orçamento.',true);});}
$('#bt-orc').addEventListener('click',orcamento);

// ---------------- cadastro rápido de código que não existe
function abreCadastro(cod){$('#c-cod').textContent=cod;$('#c-nome').value='';$('#c-preco').value='';$('#c-est').value='';abre('#m-cad');setTimeout(function(){$('#c-nome').focus();},30);}
$('#c-ok').addEventListener('click',function(){var b=this;if(b.disabled)return;var cod=$('#c-cod').textContent;b.disabled=true;
  fetch('/pdv/produto',{method:'POST',headers:{'content-type':'application/json','x-form':D.form},body:JSON.stringify({codigo:cod,nome:$('#c-nome').value,preco:$('#c-preco').value,estoque:$('#c-est').value})})
  .then(function(r){return r.json();}).then(function(j){b.disabled=false;if(!j.ok)return msg(j.erro||'Não deu para cadastrar.',true);
    var p=j.produto;var ja=P.filter(function(x){return x.id===p.id;})[0];if(ja){ja.cb=p.cb;p=ja;}else P.unshift(p);indexa(p);fecha('#m-cad');adiciona(p,1);
    msg(j.existia?'Código ligado a '+p.nome+'.':p.nome+' cadastrado.');busca.focus();}).catch(function(){b.disabled=false;msg('Sem internet para cadastrar.',true);});});

// ---------------- cliente (caderneta, vale e CPF na nota)
function abreCliente(praCaderneta){var f=$('#f-cli'),l=$('#l-cli');abre('#m-cli');f.value='';
  var pinta=function(){l.textContent='';var q=sem(f.value);D.clientes.filter(function(c){return !q||sem(c.nome+' '+(c.documento||'')+' '+(c.telefone||'')).indexOf(q)>=0;}).slice(0,50).forEach(function(c){
    l.appendChild(el('button',{type:'button',onclick:function(){E.cliente={id:c.id,nome:c.nome,deve:c.deve,telefone:c.telefone,vale:c.vale,cb:c.cb};guarda();fecha('#m-cli');desenha();if(praCaderneta)pinta2();}},[el('span',{},[c.nome,el('br'),el('small',{text:[c.documento,c.telefone].filter(Boolean).join(' · ')})]),
      el('span',{},[c.deve>0?el('span',{class:'deve',text:'deve '+brl(c.deve)}):null,c.vale>0?el('span',{class:'tem-vale',text:' vale '+brl(c.vale)}):null])]));});
    if(f.value.trim())l.appendChild(el('button',{type:'button',onclick:function(){E.cliente={id:null,nome:f.value.trim()};guarda();fecha('#m-cli');desenha();if(praCaderneta)pinta2();}},[el('span',{text:'+ Cadastrar "'+f.value.trim()+'"'})]));};
  f.oninput=pinta;pinta();setTimeout(function(){f.focus();},30);}
$('#cli-nenhum').addEventListener('click',function(){E.cliente=null;guarda();fecha('#m-cli');desenha();});
if($('#vend')){$('#vend').addEventListener('click',abreVendedor);$('#bt-vend').addEventListener('click',abreVendedor);pintaVend();}

// ---------------- pagamento
var forma='dinheiro', valeAtual=null;
// os pagamentos recomeçam, menos os já aprovados na maquininha/Pix (o dinheiro já saiu do cliente):
// se a página recarregou entre a aprovação e o registro, a venda conclui com eles
function abrePagamento(){if(!E.itens.length||!(total()>0))return;E.pagos=(E.pagos||[]).filter(function(p){return p.cobranca;});guarda();abre('#m-pag');escolhe(forma);
  if(E.pagos.length&&falta()<=0.009)conclui();}
function falta(){return r2(total()-pago());}
function escolhe(f,manter){if(TEF&&TEF.estado==='aguardando'&&TEF.forma!==f){if(TEF.forma!=='pix')return msg('A maquininha está esperando o cartão. Cancele antes de trocar a forma.',true);tefCancela(true);}
  forma=f;document.querySelectorAll('.forma').forEach(function(b){b.classList.toggle('on',b.dataset.f===f);});
  var v=$('#p-valor');if(!manter||!(num(v.value)>0)||num(v.value)>falta())v.value=falta()>0?virg(falta().toFixed(2)):'';
  var mostra=function(id,sim){$(id).style.display=sim?'':'none';};
  mostra('#p-din',f==='dinheiro');mostra('#p-pix',f==='pix');mostra('#p-cartao',f==='debito'||f==='credito');mostra('#p-parc-box',f==='credito');mostra('#p-cad',f==='caderneta');mostra('#p-vale-box',f==='vale');mostra('#p-manual-box',!cartaoIntegrado());
  // ao voltar para modo integrado, limpa campos manuais para evitar envio acidental
  if(cartaoIntegrado()){var band=$('#p-band');if(band)band.value='';var aut=$('#p-aut');if(aut)aut.value='';}
  if(!manter&&(!TEF||TEF.forma!==f))tefMostra(null);
  if(f==='pix'&&!manter)qrPix();if(f==='caderneta'&&!E.cliente)abreCliente(true);if(f==='vale'&&!manter){valeAtual=null;$('#p-vale').value='';$('#p-vale-info').textContent='';
    // cliente com cashback: o código já vem preenchido e conferido
    if(E.cliente&&E.cliente.cb){$('#p-vale').value=E.cliente.cb;consultaVale();}}
  pinta2();if(!manter)setTimeout(function(){(f==='dinheiro'?$('#p-receb'):f==='vale'?$('#p-vale'):v).focus();},30);}
document.querySelectorAll('.forma').forEach(function(b){b.addEventListener('click',function(){escolhe(b.dataset.f);});});
function qrPix(){if(D.maq.pix)return pixDinamico();var box=$('#p-qr');box.textContent='Gerando o QR…';var v=num($('#p-valor').value)||falta();
  if(!D.pix){box.textContent='Sem chave Pix cadastrada (Minha empresa). Use a maquininha ou cadastre a chave.';return;}
  getJ('/pdv/pix?valor='+encodeURIComponent(v.toFixed(2))).then(function(j){if(!j.ok){box.textContent=j.erro||'Não consegui gerar o QR.';return;}
    box.textContent='';var d=document.createElement('div');d.innerHTML=j.svg;box.appendChild(d.firstChild);box.appendChild(el('textarea',{readonly:'',text:j.payload}));}).catch(function(){box.textContent='Sem internet: use a maquininha para o Pix.';});}
function taxaInfo(){var v=num($('#p-valor').value)||0,n=Number($('#p-parc').value)||1,t=forma==='debito'?D.cfg.taxas.debito:(n>1?D.cfg.taxas.parcelado:D.cfg.taxas.credito);
  $('#p-taxa').textContent='Taxa estimada da maquininha: '+brl(v*t.pct/100)+' ('+virg(t.pct)+'%) · cai na conta em '+dia(t.dias)+(n>1&&forma==='credito'?' (1ª de '+n+')':'')+'. Ajuste em PDV → Configurar.';}
$('#p-valor').addEventListener('change',function(){if(forma==='pix')qrPix();pinta2();});
$('#p-valor').addEventListener('input',function(){if(forma==='debito'||forma==='credito')taxaInfo();});
$('#p-parc').addEventListener('change',taxaInfo);
$('#p-receb').addEventListener('input',pinta2);
document.querySelectorAll('#p-notas button').forEach(function(b){b.addEventListener('click',function(){var v=b.dataset.v==='exato'?num($('#p-valor').value):Number(b.dataset.v);$('#p-receb').value=virg(v.toFixed(2));pinta2();});});
function consultaVale(){var c=$('#p-vale').value.toUpperCase().replace(/[^A-Z0-9]/g,'');if(c.length!==8)return msg('O código do vale tem 8 letras e números.',true);$('#p-vale-info').textContent='Consultando…';
  getJ('/pdv/vale?codigo='+c).then(function(j){if(!j.ok){valeAtual=null;$('#p-vale-info').textContent=j.erro;return;}valeAtual={codigo:c,saldo:j.saldo};
    var usado=E.pagos.filter(function(p){return p.vale===c;}).reduce(function(s,p){return s+p.valor;},0),livre=r2(j.saldo-usado);
    $('#p-vale-info').textContent='Saldo '+brl(livre)+(j.cliente?' · '+j.cliente:'')+(j.validade?' · válido até '+j.validade.split('-').reverse().join('/'):'');$('#p-valor').value=virg(Math.min(livre,falta()).toFixed(2));pinta2();})
  .catch(function(){$('#p-vale-info').textContent='Sem internet para conferir o vale.';});}
$('#p-vale-ok').addEventListener('click',consultaVale);
$('#p-vale').addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();e.stopPropagation();consultaVale();}});
function pinta2(){$('#p-total').textContent=brl(total());$('#p-falta').textContent=falta()>0?'Falta '+brl(falta()):'Pago';
  var v=num($('#p-valor').value),rec=num($('#p-receb').value);$('#p-troco').textContent=forma==='dinheiro'&&rec>v?'Troco: '+brl(rec-v):'';
  $('#p-cliente').textContent=E.cliente?(E.cliente.nome+(E.cliente.deve>0?' — já deve '+brl(E.cliente.deve):'')):'Escolha o cliente';
  if(forma==='debito'||forma==='credito')taxaInfo();
  var l=$('#pagos');l.textContent='';E.pagos.forEach(function(p,k){l.appendChild(el('div',{},[el('span',{text:D.formas[p.forma]+(p.bandeira?' '+D.bandeiras[p.bandeira]:'')+(p.parcelas>1?' '+p.parcelas+'x':'')+(p.vale?' '+p.vale:'')+(p.troco?' (troco '+brl(p.troco)+')':'')}),el('span',{},[brl(p.valor)+' ',el('button',{type:'button',onclick:function(){E.pagos.splice(k,1);guarda();escolhe(forma,true);}},['tirar'])])]));});
  var b=$('#p-add');b.disabled=false;
  if(cartaoIntegrado())b.textContent=TEF&&TEF.estado==='aguardando'?'Esperando o cartão…':'💳 Cobrar na maquininha';
  else if(forma==='pix'&&D.maq.pix)b.textContent=TEF&&TEF.estado==='aguardando'?'Gerar outro QR':'Gerar o Pix';
  else b.textContent=falta()>0&&v<falta()-0.009?'Adicionar e continuar':'Concluir venda';
  if(cartaoIntegrado()&&TEF&&TEF.estado==='aguardando')b.disabled=true;}
$('#p-add').addEventListener('click',adicionaPagamento);
function adicionaPagamento(){var v=r2(num($('#p-valor').value));if(!(v>0))return msg('Digite o valor.',true);if(v>falta()+0.009)return msg('O valor passa do que falta. O troco é calculado pelo dinheiro recebido.',true);
  // maquininha/Pix integrados: quem conclui é a aprovação que volta, não o botão
  if(cartaoIntegrado())return tefCartao(v);
  if(forma==='pix'&&D.maq.pix)return pixDinamico(true);
  var p={forma:forma,valor:v};
  if(forma==='dinheiro'){var rec=num($('#p-receb').value);if(rec>=0&&!isNaN(rec)){if(rec<v-0.009)return msg('Recebido menor que o valor.',true);p.recebido=r2(rec);p.troco=r2(rec-v);}}
  if(forma==='debito'||forma==='credito'){if(!cartaoIntegrado()){p.bandeira=$('#p-band').value||null;p.autorizacao=$('#p-aut').value.trim()||null;if(p.autorizacao&&!/^[A-Za-z0-9-]{1,40}$/.test(p.autorizacao))return msg('Autorização: só letras e números.',true);}else{p.bandeira=null;p.autorizacao=null;}}
  if(forma==='credito')p.parcelas=Number($('#p-parc').value)||1;
  if(forma==='caderneta'){if(!E.cliente)return abreCliente(true);E.vencimento=$('#p-venc').value||null;}
  if(forma==='vale'){if(!valeAtual)return msg('Consulte o vale primeiro.',true);var usado=E.pagos.filter(function(x){return x.vale===valeAtual.codigo;}).reduce(function(s,x){return s+x.valor;},0);if(v>valeAtual.saldo-usado+0.009)return msg('O vale não tem tudo isso.',true);p.vale=valeAtual.codigo;}
  E.pagos.push(p);guarda();$('#p-receb').value='';$('#p-aut').value='';if(falta()<=0.009)return conclui();escolhe(forma==='dinheiro'?'pix':forma);}

// ---------------- maquininha integrada (cartão) e Pix com confirmação automática
// O valor vai para a maquininha; a tela pergunta o estado a cada 1,5 s; aprovado,
// o pagamento entra com bandeira e autorização e a venda conclui sozinha.
var TEF=null;
function manualOn(){var c=$('#p-manual');return !!(c&&c.checked);}
function cartaoIntegrado(){return D.maq.cartao&&(forma==='debito'||forma==='credito')&&!manualOn();}
if($('#p-manual'))$('#p-manual').addEventListener('change',function(){escolhe(forma,true);});
var postJ=function(url,corpo){return fetch(url,{method:'POST',headers:{'content-type':'application/json','x-form':D.form},body:JSON.stringify(corpo||{})}).then(function(r){return r.json().catch(function(){return {erro:'O servidor não respondeu.'};});});};
function tefMostra(estado,tit,sub){var t=$('#p-tef');if(!estado){t.className='tef';return;}t.className='tef on '+estado;
  $('#tef-ic').textContent=estado==='ok'?'✅':estado==='ruim'?'⚠️':(TEF&&TEF.forma==='pix'?'⏳':'💳');$('#tef-tit').textContent=tit||'';$('#tef-sub').textContent=sub||'';$('#tef-cancela').style.display=estado==='esperando'?'':'none';}
function tefCartao(v){if(TEF&&TEF.estado!=='aprovado')return;var n=forma==='credito'?(Number($('#p-parc').value)||1):1;
  TEF={estado:'enviando',forma:forma,valor:v,parcelas:n};tefMostra('esperando','Mandando '+brl(v)+' para a maquininha…',forma==='credito'&&n>1?n+'x no crédito':D.formas[forma]);pinta2();
  postJ('/pdv/maquininha',{forma:forma,valor:v,parcelas:n}).then(function(j){if(j.erro){TEF=null;tefMostra('ruim','Não foi para a maquininha',j.erro);pinta2();return;}
    TEF.id=j.id;TEF.estado='aguardando';tefMostra('esperando','Na maquininha: '+brl(v),'Peça para o cliente passar, inserir ou aproximar o cartão.');pinta2();tefAcompanha();})
  .catch(function(){TEF=null;tefMostra('ruim','Sem internet','A maquininha integrada precisa de internet: marque "cobrar em outra maquininha" e digite à mão.');pinta2();});}
function pixDinamico(forcar){var v=r2(num($('#p-valor').value)||falta());if(!(v>0))return;
  if(TEF&&TEF.forma==='pix'&&TEF.estado!=='aprovado'){if(!forcar&&Math.abs(TEF.valor-v)<0.005)return;tefCancela(true);}
  var box=$('#p-qr');box.textContent='Gerando o Pix…';TEF={estado:'enviando',forma:'pix',valor:v};pinta2();
  postJ('/pdv/maquininha',{forma:'pix',valor:v}).then(function(j){if(!TEF||TEF.forma!=='pix')return;if(j.erro){TEF=null;box.textContent=j.erro;pinta2();return;}
    TEF.id=j.id;TEF.estado='aguardando';box.textContent='';var d=document.createElement('div');d.innerHTML=j.pix.svg;box.appendChild(d.firstChild);box.appendChild(el('textarea',{readonly:'',text:j.pix.copia}));
    tefMostra('esperando','Pix de '+brl(v)+': esperando o pagamento','A venda conclui sozinha quando o Pix cair.');pinta2();tefAcompanha();})
  .catch(function(){TEF=null;box.textContent='Sem internet para gerar o Pix.';pinta2();});}
function tefAcompanha(){var meu=TEF;clearTimeout(tefAcompanha.t);tefAcompanha.t=setTimeout(function(){if(TEF!==meu||!meu||meu.estado!=='aguardando')return;
  getJ('/pdv/maquininha/'+meu.id).then(function(j){if(TEF!==meu)return;
    if(j.estado==='aguardando'){if(j.etapa)$('#tef-sub').textContent=j.etapa;return tefAcompanha();}
    meu.estado=j.estado;TEF=null;$('#p-qr').textContent='';
    if(j.estado==='aprovado'){var p={forma:meu.forma,valor:meu.valor,cobranca:meu.id,bandeira:j.bandeira||null,autorizacao:j.autorizacao||null};if(meu.forma==='credito')p.parcelas=j.parcelas||meu.parcelas;
      E.pagos.push(p);guarda();tefMostra('ok',meu.forma==='pix'?'Pix recebido':'Aprovado'+(j.bandeira?' · '+D.bandeiras[j.bandeira]:'')+(j.final?' · final '+j.final:''),j.autorizacao?'Autorização '+j.autorizacao:'');
      // o botão ficou travado enquanto a maquininha esperava: destrava antes de concluir
      pinta2();if(falta()<=0.009)return conclui();escolhe(forma,true);return;}
    tefMostra('ruim',j.estado==='recusado'?'Recusado':j.estado==='cancelado'?'Cancelado':'Não deu certo',j.motivo||'Tente de novo ou use outra forma.');pinta2();})
  .catch(function(){if(TEF===meu){$('#tef-sub').textContent='Sem resposta… tentando de novo.';tefAcompanha();}});},1500);}
function tefCancela(calado){var meu=TEF;if(!meu)return;if(!meu.id){TEF=null;tefMostra(null);pinta2();return;}
  if(calado){TEF=null;tefMostra(null);$('#p-qr').textContent='';pinta2();postJ('/pdv/maquininha/'+meu.id+'/cancelar',{});return;}
  $('#tef-sub').textContent='Cancelando…';
  postJ('/pdv/maquininha/'+meu.id+'/cancelar',{}).then(function(j){if(TEF!==meu)return;
    if(j.aprovado){$('#tef-sub').textContent='Acabou de ser aprovado!';return tefAcompanha();}
    if(j.erro){$('#tef-sub').textContent=j.erro;return;}
    TEF=null;tefMostra('ruim','Cancelado','Nada foi cobrado.');$('#p-qr').textContent='';pinta2();})
  .catch(function(){$('#tef-sub').textContent='Sem internet para cancelar: cancele na maquininha.';});}
$('#tef-cancela').addEventListener('click',function(){tefCancela(false);});
if($('#p-pix-manual'))$('#p-pix-manual').addEventListener('click',function(){var v=r2(num($('#p-valor').value)||falta());if(!(v>0))return;if(TEF&&TEF.forma==='pix')tefCancela(true);
  E.pagos.push({forma:'pix',valor:v});guarda();if(falta()<=0.009)return conclui();escolhe(forma);});
// "Voltar" com a maquininha esperando: Pix cancela junto; cartão pede para cancelar antes
document.querySelector('#m-pag [data-fecha]').addEventListener('click',function(e){if(!TEF||TEF.estado!=='aguardando')return;
  if(TEF.forma==='pix'){tefCancela(true);return;}e.stopImmediatePropagation();msg('A maquininha está esperando o cartão: cancele primeiro.',true);});

// ---------------- atalhos: nova venda (F10) e a forma de pagamento (Alt+1 … Alt+6)
var ATALHOS_FORMA=['dinheiro','pix','debito','credito','caderneta','vale'];
function escolheForma(f){if(aberto('#m-pag'))return escolhe(f);if(!E.itens.length)return msg('Carrinho vazio: passe um produto primeiro.',true);forma=f;abrePagamento();}
function novaVenda(){if(TEF&&TEF.estado==='aguardando')return msg('A maquininha está esperando o cartão: cancele antes.',true);
  if(aberto('#m-ok'))fecha('#m-ok');
  if(aberto('#m-pag')){if(E.pagos.length)return msg('Esta venda já tem pagamento lançado: conclua ou tire os pagamentos.',true);fecha('#m-pag');}
  if(E.itens.length){poeEmEspera();msg('A venda anterior foi para Vendas em espera (F7). Nova venda aberta.');}
  busca.value='';busca.focus();}
$('#bt-nova').addEventListener('click',novaVenda);

// ---------------- PIN do gerente
var pinDepois=null;
function pedePin(motivo,errado,depois){pinDepois=depois;$('#pin-motivo').textContent=motivo||'Precisa do gerente';$('#pin-erro').textContent=errado?'PIN errado. Tente de novo.':'';$('#pin').value='';abre('#m-pin');setTimeout(function(){$('#pin').focus();},30);}
$('#pin-ok').addEventListener('click',function(){var v=$('#pin').value;if(!/^\\d{4,8}$/.test(v))return msg('O PIN tem de 4 a 8 números.',true);fecha('#m-pin');var f=pinDepois;pinDepois=null;if(f)f(v);});
$('#pin').addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();e.stopPropagation();$('#pin-ok').click();}});

// ---------------- concluir (com fila para quando a internet cair)
function conclui(pin){var bt=$('#p-add');if(bt.disabled)return;bt.disabled=true;bt.textContent='Registrando…';var libera=function(){bt.disabled=false;pinta2();};
  var envio=conclui.envio||(conclui.envio=uuid());
  promos();var corpo={envio:envio,itens:E.itens.map(function(i){return {produtoId:i.id,descricao:i.nome,quantidade:i.q,preco:i.p,desconto:i.d||0,precoTabela:i.pt,promo:i.pr||0,promocaoId:i.prId||null};}),desconto:E.desconto,pagamentos:E.pagos,
    cliente:E.cliente?{id:E.cliente.id,nome:E.cliente.nome}:null,vencimento:E.vencimento,propostaId:E.propostaId,vendedorId:VEND?VEND.id:null};
  if(pin)corpo.aprovacao={pin:pin};
  var troco=r2(E.pagos.reduce(function(s,p){return s+(p.troco||0);},0)),tel=E.cliente&&E.cliente.telefone;
  envia(corpo).then(function(r){libera();
    if(r.precisaAprovacao){return pedePin(r.motivo,r.errado,function(p){conclui(p);});}
    conclui.envio=null;if(r.erro){E.pagos=[];guarda();pinta2();escolhe(forma,true);msg(r.erro,true);return;}fim(r,troco,tel);})
  .catch(function(e){libera();if(e&&e.recusada){conclui.envio=null;E.pagos=[];guarda();pinta2();msg(e.message,true);return;}
    conclui.envio=null;var f=fila();delete corpo.aprovacao;
    // sem internet: leva o caixa e a hora em que a venda aconteceu (o servidor grava nesse caixa, mesmo que já fechado)
    corpo.offline=true;corpo.sessao=D.sessao;corpo.feitaEm=new Date().toISOString();f.push(corpo);salvaFila(f);fim({numero:null,offline:true,total:total(),corpo:corpo,troco:troco},troco,tel);});}
// resposta que não é JSON: 5xx ou queda = sem internet (vai para a fila); 4xx = recusada (não adianta repetir)
function envia(corpo){return fetch('/pdv/venda',{method:'POST',headers:{'content-type':'application/json','x-form':D.form},body:JSON.stringify(corpo)}).then(function(r){
  if(r.status>=500)throw new Error('servidor');return r.json().catch(function(){if(r.status>=400){var e=new Error(r.status===403?'Sessão expirada. Recarregue a página.':'O servidor recusou a venda.');e.recusada=true;throw e;}throw new Error('resposta');});});}
function fim(r,troco,tel){fecha('#m-pag');abre('#m-ok');
  $('#ok-tit').textContent=r.offline?'Venda guardada (sem internet)':'Venda nº '+r.numero+' registrada';
  $('#ok-troco').textContent=troco>0?'Troco: '+brl(troco):'';$('#ok-sub').textContent=r.offline?'Ela sobe sozinha quando a internet voltar — sem duplicar.':'Total '+brl(r.total)+'. Pode passar o próximo produto no leitor.';
  // cashback: o operador avisa o cliente na hora (e o código fica na ficha para a próxima)
  if(r.cashback){$('#ok-sub').textContent+=' 🎁 '+(E.cliente?E.cliente.nome.split(' ')[0]+' ganhou ':'Ganhou ')+brl(r.cashback.ganhou)+' de cashback: saldo '+brl(r.cashback.saldo)+(r.cashback.validade?' até '+r.cashback.validade.split('-').reverse().join('/'):'')+'.';
    if(E.cliente)D.clientes.forEach(function(c){if(c.id===E.cliente.id){c.cb=r.cashback.codigo;c.vale=r2((c.vale||0)+r.cashback.ganhou);}});}
  var ac=$('#ok-acoes');ac.textContent='';
  if(!r.offline){ac.appendChild(el('a',{class:'bp',href:'/pdv/recibo/'+r.vendaId,target:'_blank',rel:'noopener'},['Recibo']));
    ac.appendChild(el('a',{class:'bp',href:'/pdv/recibo/'+r.vendaId+'?zap=1',target:'_blank',rel:'noopener'},['Recibo no WhatsApp']));
    if(D.nfce)ac.appendChild(el('button',{class:'bp',type:'button',onclick:function(){nfce(r.vendaId,this);}},['Emitir NFC-e']));}
  if(!r.offline){if(D.impressao.modo==='perguntar')ac.appendChild(el('button',{class:'bp',type:'button',onclick:function(){imprime(r.vendaId,true);}},['Imprimir cupom']));posVenda(r);}
  else{if(D.impressao.modo==='perguntar')ac.appendChild(el('button',{class:'bp',type:'button',onclick:function(){imprimeOffline(r.corpo,r.troco,false);}},['Imprimir recibo']));posVendaOffline(r.corpo,r.troco);}
  r.avisos&&r.avisos.forEach(function(a){msg('Estoque baixo: '+a.produto+' ('+a.restante+')');});
  E.itens.forEach(function(i){P.forEach(function(p){if(p.id===i.id&&p.tipo==='produto')p.estoque=r3(p.estoque-i.q);});});
  if(E.cliente&&E.cliente.id){var pc=E.pagos.filter(function(p){return p.forma==='caderneta';}).reduce(function(s,p){return s+p.valor;},0);D.clientes.forEach(function(c){if(c.id===E.cliente.id)c.deve=r2(c.deve+pc);});}
  E=vazio();guarda();desenha();grade(filtra(''));setTimeout(function(){$('#ok-nova').focus();},50);}
function nfce(id,b){b.disabled=true;b.textContent='Emitindo…';fetch('/pdv/nfce/'+id,{method:'POST',headers:{'x-form':D.form}}).then(function(r){return r.json();}).then(function(j){
  if(j.erro){b.disabled=false;b.textContent='Emitir NFC-e';msg(j.erro,true);return;}b.textContent=j.status==='autorizada'?'NFC-e autorizada ✓':'NFC-e: '+j.status;
  if(D.impressao&&D.impressao.modo==='automatica'&&!D.nfceAuto)imprime(id,false);if(j.link){var a=el('a',{class:'bp',href:j.link,target:'_blank',rel:'noopener'},['Ver NFC-e']);b.after(a);}}).catch(function(){b.disabled=false;b.textContent='Emitir NFC-e';msg('Sem internet.',true);});}
// ---- impressão automática e gaveta (pdv/cupom.js): Zappy Agente quando está no computador, senão o navegador
var AG={ok:false,url:'http://127.0.0.1:'+D.agente};
function sondaAgente(){var c=new AbortController();setTimeout(function(){c.abort();},2500);
  fetch(AG.url+'/status',{signal:c.signal}).then(function(r){return r.json();}).then(function(j){AG.ok=!!(j&&j.zappy);AG.impressora=j.impressora||null;mostraImp();})
  .catch(function(){AG.ok=false;mostraImp();});}
function mostraImp(){var s=$('#imp-status');if(s)s.textContent=AG.ok?'🖨 Zappy Agente'+(AG.impressora?'':' (sem impressora)'):'🖨 navegador';}
function quadro(src){var f=document.getElementById('f-cupom');if(!f){f=document.createElement('iframe');f.id='f-cupom';f.title='Cupom para imprimir';f.setAttribute('aria-hidden','true');
  f.style.cssText='position:fixed;left:-10000px;top:0;width:80mm;height:300px;border:0';document.body.appendChild(f);}f.src=src;}
function pedeAgente(caminho,corpo){return fetch(AG.url+caminho,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(corpo)}).then(function(r){if(!r.ok)throw new Error('agente');return r.json();});}
function imprime(id,manual){
  if(AG.ok){fetch('/pdv/cupom/'+id+'/escpos').then(function(r){return r.json();}).then(function(j){if(!j.dados)throw new Error('cupom');return pedeAgente('/imprimir',{dados:j.dados});})
    .catch(function(){AG.ok=false;mostraImp();msg('O Zappy Agente não respondeu: imprimindo pelo navegador.');quadro('/pdv/cupom/'+id+'?auto=1');});return;}
  quadro('/pdv/cupom/'+id+'?auto=1');}
function abreGaveta(motivo){fetch('/pdv/gaveta',{method:'POST',headers:{'content-type':'application/json','x-form':D.form},body:JSON.stringify({motivo:motivo})}).then(function(r){return r.json();}).then(function(j){
    if(AG.ok&&j.dados)return pedeAgente('/imprimir',{dados:j.dados});
    // sem o agente: a gaveta abre pelo driver da impressora, com uma impressão curtinha
    quadro('/pdv/gaveta/folha?auto=1');}).catch(function(){
    // sem internet: com o agente, a gaveta abre do mesmo jeito (o registro na auditoria fica sem esta vez)
    if(AG.ok)return pedeAgente('/gaveta',{}).then(function(){msg('Gaveta aberta (sem internet).');}).catch(function(){msg('Não deu para abrir a gaveta.',true);});
    msg('Sem internet: a gaveta só abre pelo Zappy Agente ou pela chave.',true);});}
function posVenda(r){var I=D.impressao||{};
  if(r.alertaSangria)msg('Gaveta com '+brl(r.alertaSangria.naGaveta)+' (limite '+brl(r.alertaSangria.limite)+'): faça uma sangria.',true);
  var temNota=D.nfce&&D.nfceAuto;
  if(I.modo==='automatica'&&(temNota||I.recibo)){imprime(r.vendaId,false);return;}
  // sem impressão automática: com o agente, a gaveta ainda abre na venda em dinheiro
  if(AG.ok&&r.dinheiro&&I.gaveta!=='nunca')pedeAgente('/gaveta',{}).catch(function(){});}
// ---- sem internet: o recibo é montado aqui mesmo (o servidor não responde); a NFC-e sai quando a fila subir
var AVISO_OFF='VENDA SEM INTERNET - o cupom fiscal sai quando a conexão voltar (Vendas do caixa)';
function linhasOffline(c,troco){var it=c.itens.map(function(i){return {d:i.descricao||'Item',q:i.quantidade,p:i.preco,t:r2(i.quantidade*i.preco-(i.desconto||0))};});
  var tot=r2(it.reduce(function(s,i){return s+i.t;},0)-(c.desconto||0));
  var pg=c.pagamentos.map(function(p){return {n:D.formas[p.forma]||p.forma,v:p.recebido||p.valor};});
  return {it:it,tot:tot,pg:pg,troco:troco,quando:new Date().toLocaleString('pt-BR')};}
function htmlOffline(c,troco){var L=linhasOffline(c,troco),h=function(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;');},largura=(D.impressao&&D.impressao.largura)===58?54:76;
  var t='<!doctype html><html><head><meta charset="utf-8"><style>body{font:12px Courier New,monospace;margin:0}main{width:'+largura+'mm;margin:0 auto;padding:3mm 2mm}.c{text-align:center}.b{font-weight:700}table{width:100%;border-collapse:collapse}.v{text-align:right}hr{border:0;border-top:1px dashed #000}@media print{@page{size:'+(largura===54?58:80)+'mm auto;margin:0}}</style></head><body><main>';
  t+='<div class="c b">'+h(D.empresa||'')+'</div><div class="c b">RECIBO - NÃO É DOCUMENTO FISCAL</div><div class="c">'+h(AVISO_OFF)+'</div><hr><table>';
  L.it.forEach(function(i){t+='<tr><td colspan="2">'+h(i.d)+'</td></tr><tr><td>'+fmtQ(i.q)+' x '+brl(i.p)+'</td><td class="v">'+brl(i.t)+'</td></tr>';});
  t+='</table><hr><table><tr class="b"><td>Total</td><td class="v">'+brl(L.tot)+'</td></tr>';
  L.pg.forEach(function(p){t+='<tr><td>'+h(p.n)+'</td><td class="v">'+brl(p.v)+'</td></tr>';});
  if(troco>0)t+='<tr class="b"><td>Troco</td><td class="v">'+brl(troco)+'</td></tr>';
  return t+'</table><hr><div class="c">'+h(L.quando)+'</div></main></body></html>';}
function fmtQ(q){return String(q).replace('.',',');}
// ESC/POS no navegador (o agente imprime mesmo sem o servidor): texto, acentos na página 850, corte e gaveta
var CP850={'Ç':128,'ü':129,'é':130,'â':131,'à':133,'ç':135,'ê':136,'É':144,'ô':147,'á':160,'í':161,'ó':162,'ú':163,'ª':166,'º':167,'Á':181,'Â':182,'À':183,'ã':198,'Ã':199,'Ê':210,'Í':214,'Ó':224,'Ô':226,'õ':228,'Õ':229,'Ú':233};
function escposOffline(c,troco,gaveta){var L=linhasOffline(c,troco),col=(D.impressao&&D.impressao.largura)===58?32:48,b=[27,64,27,116,2];
  if(gaveta)b.push(27,112,0,25,250);
  var tx=function(s){String(s).split('').forEach(function(ch){var k=ch.charCodeAt(0);b.push(k<128?k:(CP850[ch]||63));});b.push(10);};
  var lin=function(e,d){e=String(e);d=String(d);e=e.slice(0,Math.max(1,col-d.length-1));var n=col-e.length-d.length;tx(e+new Array(Math.max(1,n)+1).join(' ')+d);};
  var cent=function(on){b.push(27,97,on?1:0);};var neg=function(on){b.push(27,69,on?1:0);};
  cent(true);neg(true);tx(D.empresa||'');tx('RECIBO - NÃO É DOCUMENTO FISCAL');neg(false);
  for(var i=0;i<AVISO_OFF.length;i+=col)tx(AVISO_OFF.slice(i,i+col));
  tx(new Array(col+1).join('-'));cent(false);
  L.it.forEach(function(i){tx(i.d.slice(0,col));lin('  '+fmtQ(i.q)+' x '+brl(i.p),brl(i.t));});
  tx(new Array(col+1).join('-'));neg(true);lin('Total',brl(L.tot));neg(false);
  L.pg.forEach(function(p){lin(p.n,brl(p.v));});if(troco>0){neg(true);lin('Troco',brl(troco));neg(false);}
  cent(true);tx(L.quando);b.push(10,10,10,29,86,66,0);
  return btoa(String.fromCharCode.apply(null,b));}
function imprimeOffline(c,troco,gaveta){
  if(AG.ok){pedeAgente('/imprimir',{dados:escposOffline(c,troco,gaveta)}).catch(function(){AG.ok=false;mostraImp();imprimeOffline(c,troco,false);});return;}
  var f=document.getElementById('f-off');if(!f){f=document.createElement('iframe');f.id='f-off';f.title='Recibo para imprimir';f.setAttribute('aria-hidden','true');
    f.style.cssText='position:fixed;left:-10000px;top:0;width:80mm;height:300px;border:0';document.body.appendChild(f);}
  f.onload=function(){try{f.contentWindow.print();}catch(e){}};f.srcdoc=htmlOffline(c,troco);}
function posVendaOffline(c,troco){var I=D.impressao||{},din=c.pagamentos.some(function(p){return p.forma==='dinheiro';});
  var gav=I.gaveta==='sempre'||(I.gaveta!=='nunca'&&din);
  if(I.modo==='automatica'){imprimeOffline(c,troco,gav);return;}
  if(AG.ok&&gav)pedeAgente('/gaveta',{}).catch(function(){});}
var bg=$('#abre-gaveta');if(bg)bg.addEventListener('click',function(){abreGaveta('sem venda');});
// abrir o PDV sem internet: guarda esta tela no aparelho (pdv/web.js SERVICE_WORKER)
if('serviceWorker' in navigator)navigator.serviceWorker.register('/pdv/sw.js',{scope:'/pdv'}).catch(function(){});
sondaAgente();setInterval(sondaAgente,60000);
$('#ok-nova').addEventListener('click',function(){fecha('#m-ok');busca.focus();});
var fila=function(){try{return JSON.parse(localStorage.getItem(FILA)||'[]');}catch(e){return [];}};
var salvaFila=function(f){try{localStorage.setItem(FILA,JSON.stringify(f));}catch(e){}var b=$('#fila');b.textContent=f.length+(f.length===1?' venda':' vendas')+' sem internet';b.classList.toggle('tem',f.length>0);};
// A venda da fila que o servidor recusa (desconto sem PIN, caderneta acima do
// limite, sessão expirada) NUNCA é descartada: o cliente já pagou e levou. Ela
// passa para "para o gerente resolver" — reenviar (com o PIN, se for o caso)
// ou apagar com confirmação. Antes ela sumia com um aviso de 3 segundos.
var RECUSADAS='pdv-recusadas-'+D.casa;
var recusadas=function(){try{return JSON.parse(localStorage.getItem(RECUSADAS)||'[]');}catch(e){return [];}};
var salvaRecusadas=function(l){try{localStorage.setItem(RECUSADAS,JSON.stringify(l));}catch(e){}var b=$('#recusadas');b.textContent=l.length+(l.length===1?' venda':' vendas')+' para o gerente';b.classList.toggle('tem',l.length>0);};
var guardaRecusada=function(x,motivo,pin){var l=recusadas().filter(function(y){return y.corpo.envio!==x.envio;});l.push({corpo:x,motivo:motivo,pin:!!pin,quando:Date.now()});salvaRecusadas(l);};
function sobeFila(){var f=fila();if(!f.length||sobeFila.ocupado)return;sobeFila.ocupado=true;var x=f[0];
  var tira=function(){var g=fila().filter(function(y){return y.envio!==x.envio;});salvaFila(g);sobeFila.ocupado=false;return g;};
  envia(x).then(function(r){if(r.erro||r.precisaAprovacao){guardaRecusada(x,r.erro||r.motivo,r.precisaAprovacao);msg('Uma venda guardada precisa do gerente: '+(r.erro||r.motivo),true);}var g=tira();if(g.length)sobeFila();})
  .catch(function(e){if(e&&e.recusada){guardaRecusada(x,e.message,false);tira();msg('Uma venda guardada precisa do gerente: '+e.message,true);return;}sobeFila.ocupado=false;});}
salvaFila(fila());salvaRecusadas(recusadas());setInterval(sobeFila,15000);window.addEventListener('online',sobeFila);sobeFila();
function abreRecusadas(){var l=recusadas(),box=$('#l-recusadas');box.textContent='';if(!l.length){fecha('#m-recusadas');return;}
  l.forEach(function(x){var tot=r2((x.corpo.pagamentos||[]).reduce(function(s,p){return s+(Number(p.valor)||0);},0));
    var tira=function(){salvaRecusadas(recusadas().filter(function(y){return y.corpo.envio!==x.corpo.envio;}));abreRecusadas();};
    var manda=function(pin){var c=Object.assign({},x.corpo);if(pin)c.aprovacao={pin:pin};envia(c).then(function(r){
      if(r.precisaAprovacao)return pedePin(r.motivo,r.errado,manda);if(r.erro){x.motivo=r.erro;guardaRecusada(x.corpo,r.erro,false);abreRecusadas();return msg(r.erro,true);}
      tira();msg('Venda nº '+r.numero+' registrada.');}).catch(function(e){msg(e&&e.message?e.message:'Sem internet. Tente de novo depois.',true);});};
    box.appendChild(el('div',{class:'recusada'},[el('span',{},[brl(tot)+' · '+(x.corpo.itens||[]).length+' itens'+(x.corpo.cliente?' · '+x.corpo.cliente.nome:''),el('br'),
      el('small',{text:new Date(x.quando).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})+' · '+(x.motivo||'recusada')})]),
      el('button',{type:'button',class:'bp ok',onclick:function(){if(x.pin)pedePin(x.motivo,false,manda);else manda(null);},text:x.pin?'Aprovar com PIN':'Enviar de novo'}),
      el('button',{type:'button',class:'bp',onclick:function(){if(confirm('Apagar esta venda do aparelho? Ela não vai para o caixa nem baixa o estoque. Só faça isso se o cliente não levou a mercadoria.'))tira();},text:'Apagar'})]));});
  abre('#m-recusadas');}
$('#recusadas').addEventListener('click',abreRecusadas);

// ---------------- câmera (código de barras pelo celular)
var cam=$('#cam');if(!('BarcodeDetector' in window))cam.style.display='none';
cam.addEventListener('click',function(){var m=$('#m-cam'),v=$('#cam-v');m.classList.add('aberto');var det=new BarcodeDetector({formats:['ean_13','ean_8','upc_a','upc_e','code_128']});
  navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}}).then(function(st){v.srcObject=st;v.play();var para=function(){st.getTracks().forEach(function(t){t.stop();});m.classList.remove('aberto');};
    $('#cam-fecha').addEventListener('click',para);var le=function(){if(!m.classList.contains('aberto'))return;det.detect(v).then(function(cs){if(cs.length){para();leuCodigo(cs[0].rawValue);}else requestAnimationFrame(le);}).catch(function(){requestAnimationFrame(le);});};le();})
  .catch(function(){m.classList.remove('aberto');msg('Sem acesso à câmera.',true);});});

// ---------------- menu "Mais" e atalhos
document.addEventListener('click',function(e){document.querySelectorAll('details.mais[open]').forEach(function(d){if(!d.contains(e.target))d.removeAttribute('open');});});
document.querySelectorAll('[data-fecha]').forEach(function(b){b.addEventListener('click',function(){b.closest('.modal').classList.remove('aberto');});});
document.addEventListener('keydown',function(e){
  // Alt+1 … Alt+6: a forma de pagamento (pelo código da tecla: vale no teclado de qualquer layout)
  if(e.altKey&&!e.ctrlKey&&!e.metaKey&&e.code&&e.code.indexOf('Digit')===0){var k=Number(e.code.slice(5));if(k>=1&&k<=6){e.preventDefault();escolheForma(ATALHOS_FORMA[k-1]);return;}}
  if(e.key==='Escape'){if(TEF&&TEF.estado==='aguardando'&&aberto('#m-pag')){e.preventDefault();if(TEF.forma==='pix')tefCancela(true);else return tefCancela(false);}
    document.querySelectorAll('.modal.aberto').forEach(function(m){m.classList.remove('aberto');});busca.focus();}
  else if(e.key==='F10'){e.preventDefault();novaVenda();}
  else if(e.key==='F2'){e.preventDefault();busca.focus();busca.select();}
  else if(e.key==='F4'){e.preventDefault();desconto();}
  else if(e.key==='F6'){e.preventDefault();abreCliente(false);}
  else if(e.key==='F3'){e.preventDefault();abreVendedor();}
  else if(e.key==='F7'){e.preventDefault();espera();}
  else if(e.key==='F8'){e.preventDefault();orcamento();}
  else if(e.key==='F9'){e.preventDefault();if(aberto('#m-pag'))adicionaPagamento();else abrePagamento();}
  else if(e.key==='Enter'&&aberto('#m-pag')&&e.target.tagName==='INPUT'){e.preventDefault();adicionaPagamento();}
  else if(e.key==='Enter'&&aberto('#m-item')&&e.target.tagName==='INPUT'){e.preventDefault();$('#i-ok').click();}
  else if(e.key==='Enter'&&aberto('#m-cad')&&e.target.tagName==='INPUT'){e.preventDefault();$('#c-ok').click();}
});
$('#pagar').addEventListener('click',abrePagamento);
$('#p-trocacli').addEventListener('click',function(){abreCliente(true);});
grade(filtra(''));desenha();busca.focus();
})();
`;

const NOME_MAQ = { simulada: 'maquininha simulada', mercadopago: 'Mercado Pago Point', stone: 'maquininha Stone', cielo: 'Cielo LIO' };

export function paginaPdv({ dono, sessao, produtos, clientes, vendedores = [], operadorId = null, promocoes = [], form, nonce, pix, nfce, nfceAuto = false, cfg, maq = null, supervisor = false, podeCadastrar = false, podeConfigurar = false, podeRelatorio = false, podeEtiquetas = false }) {
  const m = maq ?? { provedor: 'nenhum', integrada: false, pixIntegrado: false };
  const dados = { sessao: sessao.id, casa: dono.casaId, form, pix, nfce, nfceAuto, formas: FORMAS, bandeiras: BANDEIRAS, supervisor, podeCadastrar,
    impressao: cfg.impressao, agente: PORTA_AGENTE, empresa: dono.negocio ?? '',
    maq: { provedor: m.provedor, cartao: !!m.integrada, pix: !!m.pixIntegrado, nome: NOME_MAQ[m.provedor] ?? null },
    cfg: { taxas: cfg.taxas, descontoMax: cfg.descontoMax, exigeDesconto: !!cfg.exigeGerente.desconto, balanca: { prefixo: cfg.balanca.prefixo, digitos: cfg.balanca.digitosCodigo, tipo: cfg.balanca.tipo } },
    produtos: produtos.map((p) => ({ id: p.id, nome: p.nome, tipo: p.tipo, preco: p.preco, estoque: p.estoque, cb: p.cb, sku: p.sku, cat: p.categoria ?? null })),
    promos: promocoes,
    clientes: clientes.map((c) => ({ id: c.id, nome: c.nome, telefone: c.telefone, documento: c.documento ? documentoBonito(c.documento) : null, deve: c.deve, vale: c.vale, cb: c.cashback ?? null })),
    vendedores: vendedores.map((v) => ({ id: v.id, nome: v.nome })), operadorId };
  // "<" escapado: um nome de produto com "</script>" não fecha o bloco de dados
  const json = JSON.stringify(dados).replace(/</g, '\\u003c');
  // Alt+1 … Alt+6 escolhem a forma (de qualquer lugar da tela: abre o pagamento já nela)
  const ATALHO_FORMA = { dinheiro: 1, pix: 2, debito: 3, credito: 4, caderneta: 5, vale: 6 };
  const forma = (k, ico, rot) => `<button class="forma" type="button" data-f="${k}" aria-keyshortcuts="Alt+${ATALHO_FORMA[k]}"><span class="ico" aria-hidden="true">${ico}</span>${rot}<span class="atalho">Alt+${ATALHO_FORMA[k]}</span></button>`;
  const menu = [
    ['/pdv/receber', 'Receber caderneta'], ['/pdv/devolucao', 'Devolução / troca'], ['/pdv/movimento', 'Sangria / suprimento'],
    podeRelatorio ? ['/pdv/relatorio', 'Relatório do balcão'] : null, podeEtiquetas ? ['/pdv/etiquetas', 'Etiquetas de código de barras'] : null,
    podeConfigurar ? ['/pdv/promocoes', 'Promoções'] : null,
    podeConfigurar ? ['/pdv/config', 'Configurar (taxas, PIN, balança)'] : null,
    ['/pdv/impressora', 'Impressora e gaveta'],
  ].filter(Boolean);
  const corpo = `<style>${ESTILO}</style>
<div class="pdv">
  <header class="pdv-topo">
    <a href="/painel" aria-label="Sair do PDV">${logotipo({ tamanho: 24, fundo: false })}</a>
    <span class="info"><b>${esc(dono.negocio ?? '')}</b> · Caixa nº ${sessao.numero} · ${esc(sessao.operador)}</span>
    <span class="leitor" id="leitor" title="Passe o código de barras a qualquer momento — até com o pagamento aberto"><i></i>leitor pronto</span>
    <div class="acs">
      <button class="fila" id="fila" type="button"></button>
      <button class="fila" id="recusadas" type="button" title="Vendas feitas sem internet que o servidor não aceitou"></button>
      <a href="/pdv/impressora" class="esconde-cel" id="imp-status" title="Impressora e gaveta">🖨 navegador</a>
      <button type="button" class="esconde-cel" id="abre-gaveta" title="Abrir a gaveta sem venda (fica registrado)">Abrir gaveta</button>
      <a href="/pdv/vendas" class="esconde-cel">Vendas do caixa</a>
      <details class="mais"><summary>Mais ▾</summary><div class="menu">${menu.map(([h, t]) => `<a href="${h}">${esc(t)}</a>`).join('')}<a href="/painel">Sair do PDV</a></div></details>
      <a href="/pdv/fechar">Fechar caixa</a>
    </div>
  </header>
  <div class="pdv-corpo">
    <section class="lado-prod">
      <div class="busca"><label class="campo">${ic('perguntar', 20)}<input id="busca" placeholder="Código de barras, nome ou SKU — 3* para quantidade" autocomplete="off" aria-label="Buscar produto"><kbd>F2</kbd></label>
        <button class="cam" id="cam" type="button" aria-label="Ler código de barras com a câmera">📷</button></div>
      <div class="grade-prod" id="grade"></div>
    </section>
    <aside class="lado-car" aria-label="Carrinho">
      <button class="ver-car" id="ver-car" type="button">▲ ver o carrinho</button>
      <div class="car-cab"><h2>Carrinho · <span id="ncar">0</span></h2><span class="car-cli">${ic('clientes', 15)}<span id="cli">sem cliente</span></span></div>
      ${vendedores.length ? '<button class="car-vend" id="vend" type="button" title="Quem vendeu (comissão e ranking) — F3"></button>' : ''}
      <div class="orc" id="orc"></div>
      <div class="itens" id="itens"></div>
      <div class="totais">
        <div class="l"><span>Subtotal</span><span id="subtotal">R$ 0,00</span></div>
        <div class="l"><span>Desconto</span><span id="desc">R$ 0,00</span></div>
        <div class="l" id="desc-aviso" style="display:none;color:#A8380A;font-size:12px"><span>Acima de ${pct(cfg.descontoMax)}: o gerente digita o PIN ao concluir.</span></div>
        <div class="tot"><span>Total</span><b id="total">R$ 0,00</b></div>
        <div class="botoes">
          <button class="bp" id="bt-cli" type="button">${ic('clientes', 16)} Cliente <span class="atalho">F6</span></button>
          ${vendedores.length ? '<button class="bp" id="bt-vend" type="button">Vendedor <span class="atalho">F3</span></button>' : ''}
          <button class="bp" id="bt-desc" type="button">% Desconto <span class="atalho">F4</span></button>
          <button class="bp" id="bt-espera" type="button">⏸ Espera <span class="atalho">F7</span></button>
          <button class="bp" id="bt-orc" type="button">Orçamento <span class="atalho">F8</span></button>
          <button class="bp pagar" id="pagar" type="button" disabled>Pagar <span class="atalho" style="background:rgba(255,255,255,.2);color:#fff;border-color:rgba(255,255,255,.3)">F9</span></button>
          <button class="bp" id="bt-nova" type="button" title="Começa outra venda; a que estava no carrinho vai para Vendas em espera">＋ Nova venda <span class="atalho">F10</span></button>
          <button class="bp" id="bt-limpa" type="button" style="color:var(--fraco)">Limpar carrinho</button>
        </div>
      </div>
    </aside>
  </div>
</div>

<div class="modal" id="m-pag" role="dialog" aria-modal="true" aria-label="Pagamento"><div class="caixa-m">
  <h3>Pagamento</h3><div class="dica">Total <b id="p-total"></b> · <span id="p-falta"></span> · o leitor continua valendo: o item entra e o total se refaz.</div>
  <div class="formas">${forma('dinheiro', '💵', 'Dinheiro')}${forma('pix', PIX_LOGO, 'Pix')}${forma('debito', '💳', 'Débito')}${forma('credito', '💳', 'Crédito')}${forma('caderneta', '📒', 'Caderneta')}${forma('vale', '🎟️', 'Vale-troca')}</div>
  <label class="campo-m">Valor nesta forma (R$)<input id="p-valor" inputmode="decimal" autocomplete="off"></label>
  <div id="p-din"><label class="campo-m">Dinheiro recebido do cliente (R$)<input id="p-receb" inputmode="decimal" autocomplete="off" placeholder="para calcular o troco"></label>
    <div class="notas" id="p-notas"><button type="button" data-v="exato">Valor exato</button><button type="button" data-v="10">R$ 10</button><button type="button" data-v="20">R$ 20</button><button type="button" data-v="50">R$ 50</button><button type="button" data-v="100">R$ 100</button><button type="button" data-v="200">R$ 200</button></div>
    <div class="troco" id="p-troco"></div></div>
  <div id="p-pix"><div class="pix-qr" id="p-qr"></div><div class="dica" id="p-pix-dica" style="margin-top:6px">${m.pixIntegrado ? 'Pix com confirmação automática: a venda conclui sozinha quando o pagamento cair.' : 'Confira o Pix no app do banco antes de concluir.'}</div>
    ${m.pixIntegrado ? '<button class="bp" type="button" id="p-pix-manual" style="margin-top:8px">Recebi pelo app do banco (concluir sem esperar a confirmação)</button>' : ''}</div>
  <div class="tef" id="p-tef" aria-live="polite"><div class="tef-ic" id="tef-ic">💳</div><div class="tef-q"><b id="tef-tit"></b><div id="tef-sub"></div></div><button class="bp" type="button" id="tef-cancela">Cancelar <span class="atalho">Esc</span></button></div>
  <div id="p-cartao">
    ${m.integrada ? `<div class="info-m" style="margin-top:10px">💳 Integrada à <b>${esc(NOME_MAQ[m.provedor] ?? 'maquininha')}</b>: o valor vai para a maquininha e a aprovação volta sozinha, com bandeira e autorização.
      <label style="display:inline-flex;gap:5px;align-items:center;margin-left:6px"><input type="checkbox" id="p-manual"> cobrar em outra maquininha (digitar à mão)</label></div>` : ''}
    <div id="p-manual-box"><div class="dupla">
      <label class="campo-m">Bandeira<select id="p-band"><option value="">—</option>${Object.entries(BANDEIRAS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label>
      <label class="campo-m">Autorização (do comprovante)<input id="p-aut" autocomplete="off" maxlength="40" style="font-size:16px" placeholder="opcional"></label></div></div>
    <div id="p-parc-box"><label class="campo-m">Parcelas na maquininha<select id="p-parc">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i + 1}x</option>`).join('')}</select></label></div>
    <div class="info-m" id="p-taxa"></div></div>
  <div id="p-cad"><div class="campo-m">Cliente da caderneta<b id="p-cliente" style="font-size:16px;color:var(--tinta)"></b><button class="bp" type="button" id="p-trocacli" style="margin-top:6px">Escolher o cliente</button></div>
    <label class="campo-m">Vencimento<select id="p-venc"><option value="">30 dias</option></select></label></div>
  <div id="p-vale-box"><div class="dupla"><label class="campo-m">Código do vale-troca<input id="p-vale" data-leitor="livre" autocomplete="off" maxlength="9" style="text-transform:uppercase;letter-spacing:.08em"></label>
    <div class="campo-m"><span>&nbsp;</span><button class="bp" type="button" id="p-vale-ok">Consultar saldo</button></div></div><div class="info-m" id="p-vale-info"></div></div>
  <div class="pagos" id="pagos"></div>
  <div class="acoes-m"><button class="bp" type="button" data-fecha>Voltar</button><button class="bp ok" type="button" id="p-add">Concluir venda</button></div>
</div></div>

<div class="modal" id="m-item" role="dialog" aria-modal="true" aria-label="Item"><div class="caixa-m">
  <h3 id="i-nome"></h3><div class="dica" id="i-tab"></div>
  <div class="dupla"><label class="campo-m">Quantidade<input id="i-q" inputmode="decimal" autocomplete="off"></label><label class="campo-m">Preço unitário (R$)<input id="i-p" inputmode="decimal" autocomplete="off"></label></div>
  <label class="campo-m">Desconto neste item — R$ ou % (ex.: 10%)<input id="i-d" autocomplete="off" placeholder="0,00"></label>
  <div class="info-m">Desconto acima de ${pct(cfg.descontoMax)} da venda (contando preço abaixo da tabela) pede o PIN do gerente.</div>
  <div class="acoes-m"><button class="bp" type="button" id="i-rm" style="color:#A8380A">Remover</button><button class="bp" type="button" data-fecha>Cancelar</button><button class="bp ok" type="button" id="i-ok">Salvar</button></div>
</div></div>

<div class="modal" id="m-cad" role="dialog" aria-modal="true" aria-label="Cadastrar produto"><div class="caixa-m">
  <h3>Código novo: <span id="c-cod"></span></h3><div class="dica">Esse código não está cadastrado. Cadastre agora e ele entra na venda. Se o nome já existir, o código passa a ser daquele produto.</div>
  <label class="campo-m">Nome do produto<input id="c-nome" autocomplete="off" maxlength="120" style="font-size:17px;font-weight:500"></label>
  <div class="dupla"><label class="campo-m">Preço de venda (R$)<input id="c-preco" inputmode="decimal" autocomplete="off"></label><label class="campo-m">Estoque agora (opcional)<input id="c-est" inputmode="decimal" autocomplete="off"></label></div>
  <div class="acoes-m"><button class="bp" type="button" data-fecha>Cancelar</button><button class="bp ok" type="button" id="c-ok">Cadastrar e vender</button></div>
</div></div>

<div class="modal" id="m-pin" role="dialog" aria-modal="true" aria-label="PIN do gerente"><div class="caixa-m" style="width:min(380px,100%)">
  <h3>🔒 Precisa do gerente</h3><div class="dica" id="pin-motivo"></div>
  <label class="campo-m">PIN do gerente<input id="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="8"></label><div class="info-m" id="pin-erro" style="color:#A8380A"></div>
  <div class="acoes-m"><button class="bp" type="button" data-fecha>Cancelar</button><button class="bp ok" type="button" id="pin-ok">Aprovar</button></div>
</div></div>

<div class="modal" id="m-espera" role="dialog" aria-modal="true" aria-label="Vendas em espera"><div class="caixa-m">
  <h3>Vendas em espera</h3><div class="dica">Toque para retomar. O carrinho atual (se houver) vai para a espera.</div>
  <div class="lista-cli" id="l-espera"></div><div class="acoes-m"><button class="bp" type="button" data-fecha>Fechar</button></div>
</div></div>

<div class="modal" id="m-recusadas" role="dialog" aria-modal="true" aria-label="Vendas para o gerente resolver"><div class="caixa-m">
  <h3>Vendas para o gerente resolver</h3><div class="dica">Feitas sem internet e não aceitas pelo servidor. O cliente já pagou: aprove ou envie de novo. Ficam guardadas neste aparelho até alguém resolver.</div>
  <div class="lista-cli" id="l-recusadas"></div><div class="acoes-m"><button class="bp" type="button" data-fecha>Fechar</button></div>
</div></div>

<div class="modal" id="m-vend" role="dialog" aria-modal="true" aria-label="Vendedor"><div class="caixa-m">
  <h3>Quem vendeu?</h3><div class="dica">A venda conta para a comissão e o ranking de quem atendeu o cliente. Fica escolhido para as próximas vendas até você trocar.</div>
  <div class="lista-cli" id="l-vend"></div>
  <div class="acoes-m"><button class="bp" type="button" data-fecha>Fechar</button></div>
</div></div>

<div class="modal" id="m-cli" role="dialog" aria-modal="true" aria-label="Cliente"><div class="caixa-m">
  <h3>Cliente</h3><div class="dica">Para a caderneta, o vale-troca, o recibo no WhatsApp e o CPF na nota.</div>
  <label class="campo-m">Buscar<input id="f-cli" placeholder="Nome, CPF ou telefone" autocomplete="off" style="font-size:17px;font-weight:500"></label>
  <div class="lista-cli" id="l-cli"></div>
  <div class="acoes-m"><button class="bp" type="button" id="cli-nenhum">Sem cliente</button><button class="bp" type="button" data-fecha>Fechar</button></div>
</div></div>

<div class="modal" id="m-ok" role="dialog" aria-modal="true" aria-label="Venda concluída"><div class="caixa-m ok-venda">
  <div class="check">✓</div><h3 id="ok-tit"></h3><div class="troco-g" id="ok-troco"></div><div class="dica" id="ok-sub"></div>
  <div class="acoes-m" id="ok-acoes"></div>
  <div class="acoes-m"><button class="bp ok" type="button" id="ok-nova">Nova venda (Enter)</button></div>
</div></div>

<div class="modal" id="m-cam" role="dialog" aria-modal="true" aria-label="Câmera"><div class="caixa-m"><h3>Aponte para o código de barras</h3><video class="cam-v" id="cam-v" playsinline muted></video>
  <div class="acoes-m"><button class="bp" type="button" id="cam-fecha">Fechar</button></div></div></div>
<div class="msg" id="msg" role="status" aria-live="polite"></div>
<script type="application/json" id="pdv-dados">${json}</script>`;
  // vencimentos da caderneta: 7, 15, 30, 60 dias
  const venc = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
  const comVenc = corpo.replace('<option value="">30 dias</option>', [7, 15, 30, 60].map((d) => `<option value="${venc(d)}"${d === 30 ? ' selected' : ''}>${d} dias (${venc(d).split('-').reverse().slice(0, 2).join('/')})</option>`).join(''));
  return moldura(`PDV · ${dono.negocio ?? ''}`, comVenc, nonce, SCRIPT);
}

// ------------------------------------------------------------------ vendas do turno, sangria, receber, devolução

export function paginaVendasDoCaixa({ dono, plano, form, nonce, sessao, vendas, aviso = null, erro = null, precisaPin = false }) {
  const corpo = `${topo(dono, 'pdv', '', plano)}<style>${ESTILO_CAIXA}</style>
<main class="env">
  <div class="secao" style="margin-top:0"><div><h1>Vendas do caixa nº ${sessao.numero}</h1><div class="dica">Reimprima o recibo, mande no WhatsApp, devolva itens ou cancele uma venda do turno${precisaPin ? ' (cancelar pede o PIN do gerente)' : ''}.</div></div><a class="bt" href="/pdv">Voltar ao PDV</a></div>
  ${aviso ? `<div class="aviso" style="${verde}">${esc(aviso)}</div>` : ''}${erro ? `<div class="aviso">${esc(erro)}</div>` : ''}
  <section class="cx"><div style="overflow-x:auto"><table class="rel">
    <thead><tr><th>Venda</th><th>Hora</th><th>Cliente</th><th>Forma</th><th class="d">Total</th><th></th></tr></thead>
    <tbody>${vendas.length ? vendas.map((v) => `<tr><td>nº ${v.numero}${v.com_nota ? ' <span class="selo bom">NFC-e</span>' : ''}${v.devolvida ? ' <span class="selo med">devolução</span>' : ''}</td><td>${hora(v.criado_em)}</td><td>${esc(v.cliente ?? 'Balcão')}</td>
      <td>${esc(v.forma === 'misto' ? 'Várias' : FORMAS[v.forma] ?? v.forma ?? '')}</td><td class="d">${reais(v.total)}</td>
      <td class="d" style="white-space:nowrap"><a class="bt2" href="/pdv/recibo/${esc(v.id)}" target="_blank" rel="noopener">Recibo</a>
        <a class="bt2" href="/pdv/devolucao?venda=${v.numero}">Devolver</a>
        ${v.devolvida ? '' : `<form method="post" action="/pdv/vendas/${esc(v.id)}/cancelar" style="display:inline-flex;gap:4px;align-items:center"><input type="hidden" name="form" value="${esc(form)}">
          ${precisaPin ? '<input name="pin" type="password" inputmode="numeric" maxlength="8" placeholder="PIN" aria-label="PIN do gerente" class="qtd" style="width:70px" required>' : ''}
          <button class="bt2" type="submit" style="color:#A8380A;cursor:pointer">Cancelar</button></form>`}</td></tr>`).join('')
    : '<tr><td colspan="6" class="vazio">Nenhuma venda neste caixa ainda.</td></tr>'}</tbody></table></div></section>
</main>`;
  return moldura('Vendas do caixa', corpo, nonce);
}

export function paginaMovimento({ dono, plano, form, nonce, sessao, r, erro = null, aviso = null }) {
  const corpo = `${topo(dono, 'pdv', '', plano)}<style>${ESTILO_CAIXA}</style>
<main class="env">
  <div class="secao" style="margin-top:0"><div><h1>Sangria e suprimento</h1><div class="dica">Sangria: tirar dinheiro da gaveta (levar ao cofre ou ao banco). Suprimento: pôr troco. Nenhum dos dois é venda nem gasto — no financeiro ficam como transferência entre contas.</div></div><a class="bt" href="/pdv">Voltar ao PDV</a></div>
  ${aviso ? `<div class="aviso" style="${verde}">${esc(aviso)}</div>` : ''}${erro ? `<div class="aviso">${esc(erro)}</div>` : ''}
  <div class="duas">
    <section class="cx cx-abrir"><h2>Registrar</h2>
      <form method="post" action="/pdv/movimento"><input type="hidden" name="form" value="${esc(form)}">
        <label>Tipo<select name="tipo"><option value="sangria">Sangria (tirar da gaveta)</option><option value="suprimento">Suprimento (pôr na gaveta)</option></select></label>
        <label>Para / de onde<select name="conta"><option value="cofre">Cofre da loja</option><option value="banco">Banco (depósito)</option></select></label>
        <label>Valor (R$)<input name="valor" inputmode="decimal" required autocomplete="off"></label>
        <label>Motivo<input name="motivo" maxlength="200" style="font-size:15px;font-weight:400" placeholder="Ex.: depósito no banco"></label>
        <button class="bt" type="submit">Registrar</button></form></section>
    <section class="cx"><h2>Caixa agora (relatório X)</h2>${linhasZ(r)}</section>
  </div>
</main>`;
  return moldura('Sangria e suprimento', corpo, nonce);
}

/** O cliente paga a caderneta no balcão. */
export function paginaReceber({ dono, plano, form, nonce, sessao, clientes, erro = null, feito = null, escolhido = null }) {
  const corpo = `${topo(dono, 'pdv', '', plano)}<style>${ESTILO_CAIXA}</style>
<main class="env">
  <div class="secao" style="margin-top:0"><div><h1>Receber caderneta</h1><div class="dica">O cliente veio pagar o que deve. Baixa as contas dele da mais antiga para a mais nova; em dinheiro, entra no esperado da gaveta do caixa nº ${sessao.numero}.</div></div><a class="bt" href="/pdv">Voltar ao PDV</a></div>
  ${feito ? `<div class="aviso" style="${verde}">Recebido ${reais(feito.recebido)} de ${esc(feito.cliente)}. ${feito.aindaDeve > 0 ? `Ainda deve ${reais(feito.aindaDeve)}.` : 'Caderneta quitada ✅'}</div>` : ''}${erro ? `<div class="aviso">${esc(erro)}</div>` : ''}
  <section class="cx cx-abrir">
    ${clientes.length ? `<form method="post" action="/pdv/receber"><input type="hidden" name="form" value="${esc(form)}">
      <label>Cliente<select name="cliente" required>${clientes.map((c) => `<option value="${esc(c.id)}"${c.id === escolhido ? ' selected' : ''}>${esc(c.nome)} — deve ${reais(c.deve)}</option>`).join('')}</select></label>
      <label>Valor recebido (R$)<input name="valor" inputmode="decimal" required autocomplete="off"></label>
      <label>Como pagou</label><div class="opcoes">${['dinheiro', 'pix', 'debito', 'credito'].map((f, i) => `<label><input type="radio" name="forma" value="${f}"${i === 0 ? ' checked' : ''}> ${esc(FORMAS[f])}</label>`).join('')}</div>
      <label>Parcelas (crédito)<select name="parcelas">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i + 1}x</option>`).join('')}</select></label>
      <button class="bt" type="submit">Receber</button></form>` : '<div class="dica">Nenhum cliente com caderneta em aberto. 🎉</div>'}
  </section>
</main>`;
  return moldura('Receber caderneta', corpo, nonce);
}

/** Devolução e troca: acha a venda, marca os itens, escolhe como devolver. */
export function paginaDevolucao({ dono, plano, form, nonce, sessao, venda = null, recentes = [], erro = null, precisaPin = false, pedePin = false, motivoPin = null }) {
  const pin = precisaPin || pedePin;
  const v = venda?.ok ? venda : null;
  const passo2 = v ? `<section class="cx">
    <h2>Venda nº ${v.numero} · ${dataBr(v.data)} · ${esc(v.cliente ?? 'Balcão')}</h2>
    <div class="dica">Pago com: ${v.formas.map((f) => `${esc(FORMAS[f.forma] ?? f.forma)} ${reais(f.valor)}`).join(' · ') || '—'}${v.com_nota ? ' · <b>tem NFC-e</b> (a nota de devolução se faz no fiscal)' : ''}</div>
    <form method="post" action="/pdv/devolucao"><input type="hidden" name="form" value="${esc(form)}"><input type="hidden" name="venda" value="${esc(v.id)}">
      <div style="overflow-x:auto"><table class="rel" style="margin-top:10px"><thead><tr><th>Item</th><th class="d">Vendido</th><th class="d">Já voltou</th><th class="d">Valor un. (líquido)</th><th class="d">Volta agora</th></tr></thead>
      <tbody>${v.itens.map((i) => `<tr><td>${esc(i.descricao)}</td><td class="d">${String(i.quantidade).replace('.', ',')}</td><td class="d">${i.devolvido ? String(i.devolvido).replace('.', ',') : '—'}</td><td class="d">${reais(i.unitario)}</td>
        <td class="d">${i.pode > 0 ? `<input class="qtd" name="q_${esc(i.id)}" inputmode="decimal" placeholder="0" aria-label="Quantidade de ${esc(i.descricao)}" max="${i.pode}">` : 'tudo devolvido'}</td></tr>`).join('')}</tbody></table></div>
      <div class="cx-abrir" style="max-width:none">
        <label>Como devolver o valor</label>
        <div class="opcoes">${Object.entries(ESCOLHAS).map(([k, rot], i) => `<label><input type="radio" name="reembolso" value="${k}"${i === 0 ? ' checked' : ''}> ${esc(rot)}</label>`).join('')}</div>
        <div class="dica" style="margin-top:6px">O valor volta na forma em que foi pago (venda dividida: na proporção de cada forma). Cartão: estorno nas parcelas que ainda não caíram${v.formas.some((f) => f.forma === 'debito' || f.forma === 'credito') ? ' (ou vale-troca, se escolher)' : ''}. Caderneta: abate a dívida${v.cliente_id && v.deve > 0 ? ` (deve ${reais(v.deve)})` : ''}, sem dinheiro. Vale e cashback: voltam como vale e cashback. A escolha vale para o que foi pago em dinheiro e Pix: dinheiro sai da gaveta, Pix sai do banco, vale-troca não tira dinheiro da loja.</div>
        <label>Motivo<input name="motivo" maxlength="200" style="font-size:15px;font-weight:400" placeholder="Ex.: tamanho errado, defeito"></label>
        ${pin ? `<label>PIN do gerente${motivoPin ? ` — ${esc(motivoPin)}` : ''}<input name="pin" type="password" inputmode="numeric" maxlength="8" autocomplete="off"${pedePin ? ' autofocus' : ''}></label>` : ''}
        <button class="bt" type="submit" style="max-width:360px">Registrar devolução</button>
      </div>
    </form></section>` : '';
  const corpo = `${topo(dono, 'pdv', '', plano)}<style>${ESTILO_CAIXA}</style>
<main class="env">
  <div class="secao" style="margin-top:0"><div><h1>Devolução e troca</h1><div class="dica">O estoque volta, o valor é o líquido da venda (com o desconto que ela teve). Caixa nº ${sessao.numero}.</div></div><a class="bt" href="/pdv">Voltar ao PDV</a></div>
  ${erro ? `<div class="aviso">${esc(erro)}</div>` : ''}${venda && !venda.ok ? `<div class="aviso">${esc(venda.erro)}</div>` : ''}
  <section class="cx cx-abrir"><form method="get" action="/pdv/devolucao"><label>Número da venda (está no recibo)<input name="venda" inputmode="numeric" required autocomplete="off" value="${v ? v.numero : ''}"${v ? '' : ' autofocus'}></label><button class="bt" type="submit">Buscar a venda</button></form></section>
  ${passo2}
  ${recentes.length ? `<section class="cx"><h2>Últimas devoluções</h2><div style="overflow-x:auto"><table class="rel" style="margin-top:10px"><thead><tr><th>Nº</th><th>Quando</th><th>Venda</th><th>Cliente</th><th>Como</th><th class="d">Valor</th><th></th></tr></thead>
    <tbody>${recentes.map((d) => `<tr><td>${d.numero}</td><td>${hora(d.criado_em)}</td><td>nº ${d.venda_numero ?? '—'}</td><td>${esc(d.cliente ?? 'Balcão')}</td><td>${esc(REEMBOLSOS[d.reembolso] ?? d.reembolso)}${d.vale ? ` <code>${esc(d.vale)}</code>` : ''}</td><td class="d">${reais(d.valor)}</td><td class="d"><a class="bt2" href="/pdv/devolucao/${esc(d.id)}" target="_blank" rel="noopener">Comprovante</a></td></tr>`).join('')}</tbody></table></div></section>` : ''}
</main>`;
  return moldura('Devolução e troca', corpo, nonce);
}

/** Comprovante de devolução (80 mm) — com o vale-troca em destaque quando houver. */
export function paginaComprovanteDevolucao({ d, empresa, nonce, feita = false }) {
  const texto = [`*${empresa?.negocio_nome ?? ''}*`, `Devolução nº ${d.numero} (venda nº ${d.venda_numero ?? '—'})`,
    ...(d.formas?.length ? d.formas : [{ forma: d.reembolso, valor: d.valor }]).map((f) => `${REEMBOLSOS[f.forma] ?? f.forma}: ${reais(f.valor)}`),
    d.vale ? `\n🎟️ *Vale-troca ${d.vale}* — ${reais(d.vale_saldo)}${d.vale_validade ? ` até ${dataBr(d.vale_validade)}` : ''}\nApresente este código na próxima compra.` : null].filter(Boolean).join('\n');
  const fone = String(d.cliente_tel ?? '').replace(/\D/g, '');
  const zap = fone ? `https://wa.me/${fone.length <= 11 ? `55${fone}` : fone}?text=${encodeURIComponent(texto)}` : `https://wa.me/?text=${encodeURIComponent(texto)}`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Devolução nº ${d.numero}</title><meta name="robots" content="noindex">
<style>body{margin:0;background:#EEF1F5;font:13px ui-monospace,Menlo,Consolas,monospace;color:#111}.cupom{width:80mm;max-width:100%;margin:16px auto;background:#fff;padding:12px 14px;box-sizing:border-box}
h1{font-size:14px;text-align:center;margin:0}p{margin:2px 0;text-align:center}table{width:100%;border-collapse:collapse;margin-top:8px}td{padding:3px 0;vertical-align:top}.v{text-align:right;white-space:nowrap}
.tot td{font-weight:700;font-size:15px;border-top:1px dashed #333;padding-top:6px}hr{border:0;border-top:1px dashed #333;margin:8px 0}
.vale{border:2px dashed #111;border-radius:8px;padding:10px;margin-top:10px;text-align:center}.vale b{display:block;font-size:24px;letter-spacing:.12em;margin:6px 0}
.acoes{width:80mm;max-width:100%;margin:0 auto 16px;display:flex;gap:8px}.acoes a,.acoes button{flex:1;font:600 14px system-ui;padding:12px;border-radius:10px;border:0;text-align:center;text-decoration:none;cursor:pointer;background:#12263F;color:#fff}.acoes .z{background:#1FA855}
@media print{body{background:#fff}.cupom{margin:0;width:100%}.acoes{display:none}}</style></head><body>
<div class="cupom"><h1>${esc(empresa?.negocio_nome ?? '')}</h1>${empresa?.cnpj ? `<p>${esc(documentoBonito(empresa.cnpj))}</p>` : ''}
<hr><p>DEVOLUÇÃO nº ${d.numero} · ${hora(d.criado_em)}</p><p>Venda nº ${d.venda_numero ?? '—'}${d.cliente ? ` · ${esc(d.cliente)}` : ''}</p>
<table>${d.itens.map((i) => `<tr><td>${String(i.quantidade).replace('.', ',')}× ${esc(i.descricao)}</td><td class="v">${reais(i.valor)}</td></tr>`).join('')}
<tr class="tot"><td>Devolvido</td><td class="v">${reais(d.valor)}</td></tr>
${(d.formas?.length ? d.formas : [{ forma: d.reembolso, valor: d.valor }]).map((f) => `<tr><td>${esc(REEMBOLSOS[f.forma] ?? f.forma)}</td><td class="v">${reais(f.valor)}</td></tr>`).join('')}</table>
${d.motivo ? `<p style="text-align:left;margin-top:6px">Motivo: ${esc(d.motivo)}</p>` : ''}${d.aprovado_por ? `<p style="text-align:left">Aprovado: ${esc(d.aprovado_por)}</p>` : ''}
${d.vale ? `<div class="vale">VALE-TROCA<b>${esc(d.vale)}</b>Saldo ${reais(d.vale_saldo)}${d.vale_validade ? `<br>Válido até ${dataBr(d.vale_validade)}` : ''}<br><small>Apresente na próxima compra.</small></div>` : ''}
<hr><p>Não é documento fiscal.</p></div>
<div class="acoes"><button type="button" id="imprimir">Imprimir</button><a class="z" href="${esc(zap)}" target="_blank" rel="noopener">WhatsApp</a>${feita ? '<a href="/pdv">Voltar ao PDV</a>' : ''}</div>
<script nonce="${esc(nonce)}">document.getElementById('imprimir').addEventListener('click',function(){window.print();});</script>
</body></html>`;
}

// ------------------------------------------------------------------ configurar, relatório, etiquetas

/**
 * Impressora e gaveta (/pdv/impressora): o que está ligado (Zappy Agente ou o
 * navegador), imprimir um teste, abrir a gaveta, o passo a passo de cada jeito
 * e — para dono/gerente — como imprimir depois da venda e o alerta de sangria.
 */
export function paginaImpressora({ dono, plano, nonce, cfg, form, aviso = null, podeConfigurar = false, porta, appUrl = '' }) {
  const I = cfg.impressao;
  const op = (nome, valor, atual, rot) => `<option value="${valor}"${String(atual) === String(valor) ? ' selected' : ''}>${rot}</option>`;
  const site = String(appUrl || '').replace(/\/$/, '');
  const config = podeConfigurar ? `<section class="cx cx-abrir" style="max-width:none;grid-column:1/-1"><h2>Depois da venda</h2>
    <form method="post" action="/pdv/impressora"><input type="hidden" name="form" value="${esc(form)}">
      <div class="lin"><label>Imprimir o cupom<select name="imp_modo">${op('m', 'automatica', I.modo, 'Sozinho, logo depois da venda')}${op('m', 'perguntar', I.modo, 'Só quando o operador pedir')}${op('m', 'nao', I.modo, 'Não imprimir')}</select></label>
        <label>Vias<select name="imp_vias">${op('v', 1, I.vias, '1 via')}${op('v', 2, I.vias, '2 vias')}</select></label></div>
      <div class="lin"><label>Papel<select name="imp_largura">${op('l', 80, I.largura, '80 mm')}${op('l', 58, I.largura, '58 mm')}</select></label>
        <label>Abrir a gaveta<select name="imp_gaveta">${op('g', 'dinheiro', I.gaveta, 'Só em venda com dinheiro (agente)')}${op('g', 'sempre', I.gaveta, 'Em toda venda')}${op('g', 'nunca', I.gaveta, 'Nunca')}</select></label></div>
      <div class="lin"><label>QR Code da NFC-e<select name="imp_qr">${op('q', 'nativo', I.qrNativo ? 'nativo' : 'texto', 'Pela impressora (mais nítido)')}${op('q', 'texto', I.qrNativo ? 'nativo' : 'texto', 'Como texto (impressora antiga sem QR)')}</select></label>
        <label>Alerta de sangria: gaveta acima de (R$)<input name="limite_gaveta" inputmode="decimal" placeholder="sem alerta" value="${cfg.limiteGaveta ? String(cfg.limiteGaveta).replace('.', ',') : ''}"></label></div>
      <label style="display:flex;gap:8px;align-items:center;font-weight:500"><input type="checkbox" name="imp_recibo" value="1"${I.recibo ? ' checked' : ''} style="width:auto"> Sem NFC-e, imprimir o recibo (não fiscal)</label>
      <button class="bt" type="submit">Salvar</button></form>
    <div class="dica" style="margin-top:8px">Com NFC-e, sai o cupom fiscal (DANFE NFC-e, com QR Code). Sem nota, sai o recibo — se marcado acima. Abrir a gaveta sem venda fica registrado na auditoria.</div></section>` : '';
  const corpo = `${topo(dono, 'pdv', '', plano)}<style>${ESTILO_CAIXA}
.estado{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.estado b{font-size:16px}.passos{margin:6px 0 0 18px;padding:0}.passos li{margin:4px 0}
code{background:#F2F4F7;border-radius:6px;padding:2px 6px;font-size:12.5px;word-break:break-all}</style>
<main class="env">
  <div class="secao" style="margin-top:0"><div><h1>Impressora e gaveta</h1><div class="dica">O cupom sai sozinho depois da venda e a gaveta abre no troco. Dois jeitos: pelo <b>Zappy Agente</b> (recomendado) ou pelo <b>navegador</b>.</div></div><a class="bt" href="/pdv">Voltar ao PDV</a></div>
  ${aviso ? `<div class="aviso" style="${verde}">${esc(aviso)}</div>` : ''}
  <div class="grade-caixa" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:14px">
  <section class="cx cx-abrir" style="max-width:none;grid-column:1/-1"><h2>Neste computador</h2>
    <div class="estado"><b id="ag-estado">Procurando o Zappy Agente…</b></div>
    <div id="ag-imp" style="display:none;margin-top:10px"><label>Impressora<select id="ag-lista"></select></label>
      <div class="dica">Impressora de rede? Escreva <code>rede:192.168.0.50</code>. Porta serial? <code>serial:COM3</code>.</div>
      <input id="ag-manual" placeholder="ou digite: rede:IP ou serial:COMx" style="margin-top:6px">
      <button class="bt" type="button" id="ag-usar" style="margin-top:8px">Usar esta impressora</button></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="bt" type="button" id="teste">Imprimir um teste</button><button class="bt2" type="button" id="gaveta">Abrir a gaveta</button></div>
    <div class="dica" id="msg" style="margin-top:8px"></div></section>
  <section class="cx cx-abrir" style="max-width:none"><h2>Zappy Agente (recomendado)</h2>
    <div class="dica">Um programinha que fica no computador do caixa e fala direto com a impressora: imprime sem perguntar, corta o papel, QR nítido e abre a gaveta <b>só no dinheiro</b>. Funciona com impressora USB, de rede ou serial.</div>
    <ol class="passos"><li>Baixe <a href="/pdv/agente/instalar.ps1">instalar.ps1</a> e <a href="/pdv/agente/zappy-agente.mjs">zappy-agente.mjs</a> para a mesma pasta.</li>
      <li>Clique com o botão direito em <b>instalar.ps1</b> → <b>Executar com o PowerShell</b>. Ele instala o que falta e liga o agente sempre que o Windows abrir.</li>
      <li>Volte a esta página: aparece "Zappy Agente ligado". Escolha a impressora e imprima um teste.</li></ol></section>
  <section class="cx cx-abrir" style="max-width:none"><h2>Pelo navegador (sem instalar nada)</h2>
    <ol class="passos"><li>No Windows, deixe a impressora térmica como <b>impressora padrão</b>.</li>
      <li>No driver da impressora (Propriedades → Gaveta/Cash drawer), marque <b>abrir gaveta antes de imprimir</b> (Elgin: "Abre Gaveta"; POS-80: "Cash Drawer #1 Before Printing").</li>
      <li>Crie um atalho do Chrome para o PDV com impressão silenciosa: <code>"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --kiosk-printing --app=${esc(site)}/pdv</code></li>
      <li>Abra o PDV por esse atalho. Sem ele, o cupom ainda sai, mas o Chrome pergunta antes de imprimir.</li></ol>
    <div class="dica">Pelo navegador, a gaveta abre em toda impressão (inclusive Pix e cartão). Para abrir só no dinheiro, use o Zappy Agente.</div></section>
  ${config}
  </div>
</main>
<script nonce="${esc(nonce)}">(function(){
var AG='http://127.0.0.1:${Number(porta)}',ok=false;var $=function(s){return document.querySelector(s);};
function msg(t){$('#msg').textContent=t;}
function quadro(src){var f=document.getElementById('f-cupom');if(!f){f=document.createElement('iframe');f.id='f-cupom';f.title='Cupom para imprimir';f.style.cssText='position:fixed;left:-10000px;top:0;width:80mm;height:300px;border:0';document.body.appendChild(f);}f.src=src;}
function post(c,b){return fetch(AG+c,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b||{})}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.erro||'erro');return j;});});}
function sonda(){var c=new AbortController();setTimeout(function(){c.abort();},3000);fetch(AG+'/status',{signal:c.signal}).then(function(r){return r.json();}).then(function(j){
  ok=!!j.zappy;$('#ag-estado').textContent='✅ Zappy Agente ligado (versão '+j.versao+')'+(j.impressora?' — imprime em: '+j.impressora:' — escolha a impressora');
  $('#ag-imp').style.display='block';var l=$('#ag-lista');l.textContent='';(j.impressoras||[]).forEach(function(n){var o=document.createElement('option');o.value='windows:'+n;o.textContent=n;if(j.impressora==='windows:'+n)o.selected=true;l.appendChild(o);});
}).catch(function(){ok=false;$('#ag-estado').textContent='Zappy Agente não encontrado neste computador: o cupom sai pelo navegador.';});}
$('#ag-usar').addEventListener('click',function(){var v=$('#ag-manual').value.trim()||$('#ag-lista').value;if(!v)return msg('Escolha a impressora.');post('/configurar',{impressora:v}).then(function(){msg('Pronto: o agente imprime em '+v+'.');sonda();}).catch(function(e){msg('Não deu: '+e.message);});});
$('#teste').addEventListener('click',function(){if(ok){fetch('/pdv/cupom/teste/escpos').then(function(r){return r.json();}).then(function(j){return post('/imprimir',{dados:j.dados});}).then(function(){msg('Teste enviado ao agente.');}).catch(function(e){msg('O agente não imprimiu: '+e.message);});}
  else{quadro('/pdv/cupom/teste?auto=1');msg('Teste enviado pelo navegador.');}});
$('#gaveta').addEventListener('click',function(){fetch('/pdv/gaveta',{method:'POST',headers:{'content-type':'application/json','x-form':'${esc(form)}'},body:JSON.stringify({motivo:'teste'})}).then(function(r){return r.json();}).then(function(j){
  if(ok)return post('/imprimir',{dados:j.dados}).then(function(){msg('Gaveta aberta pelo agente.');});quadro('/pdv/gaveta/folha?auto=1');msg('Pelo navegador: a gaveta abre se o driver estiver com "abrir gaveta antes de imprimir".');}).catch(function(e){msg('Não deu: '+e.message);});});
sonda();})();</script>`;
  return moldura('Impressora e gaveta', corpo, nonce);
}

export function paginaConfigPdv({ dono, plano, form, nonce, cfg, aviso = null, erro = null, maq = null, dispositivos = null, erroDispositivos = null }) {
  const mq = maq ?? { provedor: 'nenhum', temToken: false, deviceId: null };
  const provedores = [['nenhum', 'Sem integração — o operador digita a bandeira e a autorização'], ['mercadopago', 'Mercado Pago Point (cartão) + Pix com confirmação'],
    ['stone', 'Stone (Smart POS) — cartão'], ['cielo', 'Cielo LIO — cartão'], ['simulada', 'Maquininha simulada (para treinar a equipe)']];
  const guardado = (sim) => (sim ? ' <span style="color:#0B5C42">(guardado, cifrado — deixe em branco para manter)</span>' : '');
  const secaoMaquininha = `<section class="cx cx-abrir" style="max-width:none;grid-column:1/-1"><h2>Maquininha e Pix integrados</h2>
    <div class="dica">Integrada, o PDV manda o valor para a maquininha e a aprovação volta sozinha — com bandeira, autorização e parcelas, sem digitar. No Pix, o QR é do Mercado Pago e a venda conclui quando o pagamento cai.
      PagBank e Getnet integram só por app no próprio terminal e ainda não estão disponíveis: com elas, use "Sem integração".</div>
    <form method="post" action="/pdv/config"><input type="hidden" name="form" value="${esc(form)}"><input type="hidden" name="acao" value="maquininha">
      <label>Provedor<select name="provedor">${provedores.map(([k, r]) => `<option value="${k}"${mq.provedor === k ? ' selected' : ''}>${esc(r)}</option>`).join('')}</select></label>
      <div class="lin"><label>Access token do Mercado Pago ${mq.temToken ? '<span style="color:#0B5C42">(guardado, cifrado — deixe em branco para manter)</span>' : ''}<input name="token" type="password" autocomplete="off" placeholder="APP_USR-…" style="font-size:14px"></label>
        <label>E-mail para o Pix (o Mercado Pago pede um pagador)<input name="pix_email" type="email" value="${esc(cfg.maquininha?.pixEmail ?? '')}" placeholder="vendas@sualoja.com.br" style="font-size:14px"></label></div>
      <label>Maquininha Point${dispositivos ? `<select name="device"><option value="">— escolha —</option>${dispositivos.map((d) => `<option value="${esc(d.id)}"${mq.deviceId === d.id ? ' selected' : ''}>${esc(d.id)}${d.modo === 'PDV' ? ' · modo PDV' : ''}</option>`).join('')}</select>`
        : `<input name="device" value="${esc(mq.deviceId ?? '')}" placeholder="salve o token e as maquininhas da conta aparecem aqui" style="font-size:14px">`}</label>
      ${erroDispositivos ? `<div class="aviso">${esc(erroDispositivos)}</div>` : ''}
      <div class="dica">Onde achar o token: Mercado Pago → Seu negócio → Configurações → Credenciais de produção. Ao salvar com a maquininha escolhida, ela é posta no <b>modo PDV</b> (passa a receber as cobranças do Zappy).</div>
      <h3 style="margin:14px 0 4px">Stone</h3>
      <div class="lin"><label>Secret Key (Pagar.me)${guardado(mq.provedor === 'stone' && mq.temToken)}<input name="stone_chave" type="password" autocomplete="off" placeholder="sk_…" style="font-size:14px"></label>
        <label>Código de parceiro (ServiceRefererName)<input name="stone_parceiro" value="${esc(mq.parceiro ?? '')}" autocomplete="off" style="font-size:14px"></label></div>
      <label>Número de série da maquininha<input name="stone_serial" value="${esc(mq.provedor === 'stone' ? mq.deviceId ?? '' : '')}" placeholder="6C582505" style="font-size:14px"></label>
      <div class="dica">A chave fica no Partner Hub da Stone (Integração → Setup → Connect Stone) ou no Dash da Pagar.me (Desenvolvimento → Chaves). Para a aprovação chegar na hora, cadastre o webhook <b>charge.paid</b> apontando para <code>/pdv/maquininha/aviso/stone</code> no endereço do seu Zappy; sem ele, o PDV confere o pedido a cada 10 segundos. Estorno na Stone é só na maquininha ou no Portal Stone.</div>
      <h3 style="margin:14px 0 4px">Cielo LIO</h3>
      <div class="lin"><label>Client-Id${guardado(mq.provedor === 'cielo' && mq.temToken)}<input name="cielo_client" type="password" autocomplete="off" style="font-size:14px"></label>
        <label>Access-Token<input name="cielo_token" type="password" autocomplete="off" style="font-size:14px"></label></div>
      <div class="lin"><label>Merchant-Id<input name="cielo_merchant" value="${esc(mq.merchantId ?? '')}" autocomplete="off" style="font-size:14px"></label>
        <label>Ambiente<select name="cielo_ambiente"><option value="producao">Produção</option><option value="sandbox"${mq.ambiente === 'sandbox' ? ' selected' : ''}>Sandbox (teste)</option></select></label></div>
      <div class="dica">As credenciais vêm do cadastro de desenvolvedor da Cielo (integração remota da LIO). O pedido aparece na LIO da loja: o operador abre o pedido, escolhe débito ou crédito e o cliente passa o cartão. Estorno na Cielo é só na própria LIO.</div>
      <button class="bt" type="submit">Salvar a maquininha</button></form></section>`;
  const t = (k, rot) => `<div class="lin"><label>${rot} — taxa (%)<input name="${k}_pct" inputmode="decimal" value="${String(cfg.taxas[k].pct).replace('.', ',')}" style="font-size:16px"></label>
    <label>cai na conta em (dias)<input name="${k}_dias" inputmode="numeric" value="${cfg.taxas[k].dias}" style="font-size:16px"></label></div>`;
  const ck = (k, rot) => `<label><input type="checkbox" name="exige_${k}" value="1"${cfg.exigeGerente[k] ? ' checked' : ''}> ${rot}</label>`;
  const corpo = `${topo(dono, 'pdv', '', plano)}<style>${ESTILO_CAIXA}</style>
<main class="env">
  <div class="secao" style="margin-top:0"><div><h1>Configurar o PDV</h1><div class="dica">A maquininha, as taxas, o código de barras e a balança também estão em <a href="/empresa/recebimentos">Minha Empresa → Recebimentos e maquininha</a> e <a href="/empresa/codigos">Código de barras e balança</a>. Sem integração com a operadora, as taxas e os prazos são os do seu contrato com a maquininha. Com eles o caixa mostra o dinheiro de verdade e a data em que ele cai.</div></div><a class="bt" href="/pdv">Voltar ao PDV</a></div>
  ${aviso ? `<div class="aviso" style="${verde}">${esc(aviso)}</div>` : ''}${erro ? `<div class="aviso">${esc(erro)}</div>` : ''}
  <div class="duas">
  <section class="cx cx-abrir" style="max-width:none"><h2>Maquininha, descontos e balança</h2>
    <form method="post" action="/pdv/config"><input type="hidden" name="form" value="${esc(form)}"><input type="hidden" name="acao" value="config">
      ${t('debito', 'Débito')}${t('credito', 'Crédito à vista')}${t('parcelado', 'Crédito parcelado')}
      <label>Desconto máximo sem o gerente (% da venda)<input name="desconto_max" inputmode="decimal" value="${String(cfg.descontoMax).replace('.', ',')}" style="font-size:16px"></label>
      <label>Pedir o PIN do gerente para</label><div class="opcoes">${ck('desconto', 'Desconto acima do limite')}${ck('cancelar', 'Cancelar venda')}${ck('devolver', 'Devolução / troca')}</div>
      <label>Validade do vale-troca (dias; 0 = sem validade)<input name="vale_dias" inputmode="numeric" value="${cfg.valeDias}" style="font-size:16px"></label>
      <div class="dica" style="margin-top:14px"><b>Etiqueta de balança</b> (a balança imprime um código de 13 dígitos começando com 2, com o código do produto e o preço ou o peso dentro). Cadastre no produto, como SKU ou código de barras, o código que a balança usa.</div>
      <div class="lin"><label>Prefixo<input name="balanca_prefixo" value="${esc(cfg.balanca.prefixo)}" maxlength="2" style="font-size:16px"></label>
        <label>Dígitos do código<select name="balanca_digitos">${[4, 5, 6].map((n) => `<option${n === cfg.balanca.digitosCodigo ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>O código traz<select name="balanca_tipo"><option value="preco"${cfg.balanca.tipo === 'preco' ? ' selected' : ''}>o preço (centavos)</option><option value="peso"${cfg.balanca.tipo === 'peso' ? ' selected' : ''}>o peso (gramas)</option></select></label></div>
      <button class="bt" type="submit">Salvar</button></form></section>
  <section class="cx cx-abrir"><h2>PIN do gerente</h2><div class="dica">${cfg.temPin ? 'Há um PIN definido. Digite um novo para trocar.' : 'Ainda não há PIN. Sem ele, o operador não consegue liberar o que pede gerente.'} O dono e o gerente logados não precisam do PIN.</div>
    <form method="post" action="/pdv/config"><input type="hidden" name="form" value="${esc(form)}"><input type="hidden" name="acao" value="pin">
      <label>Novo PIN (4 a 8 números)<input name="pin" type="password" inputmode="numeric" maxlength="8" autocomplete="new-password" required></label>
      <label>Repita o PIN<input name="pin2" type="password" inputmode="numeric" maxlength="8" autocomplete="new-password" required></label>
      <button class="bt" type="submit">Salvar o PIN</button></form></section>
  ${secaoMaquininha}
  </div>
</main>`;
  return moldura('Configurar o PDV', corpo, nonce);
}

export function paginaRelatorioPdv({ dono, plano, nonce, r }) {
  const maxH = Math.max(1, ...r.horas.map((h) => h.total));
  const kpi = (rot, val, sub = '') => `<div class="kpi"><small>${rot}</small><b>${val}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;
  const corpo = `${topo(dono, 'pdv', '', plano)}<style>${ESTILO_CAIXA}</style>
<main class="env">
  <div class="secao" style="margin-top:0"><div><h1>Relatório do balcão</h1><div class="dica">Vendas do PDV de ${dataBr(r.de)} a ${dataBr(r.ate)}.</div></div>
    <form method="get" action="/pdv/relatorio" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><input type="date" name="de" value="${esc(r.de)}" class="qtd" style="width:auto"><input type="date" name="ate" value="${esc(r.ate)}" class="qtd" style="width:auto"><button class="bt2" type="submit">Ver</button><a class="bt2" href="/pdv">PDV</a></form></div>
  <div class="kpis">
    ${kpi('Vendas', `${r.vendas.quantas}`, reais(r.vendas.total))}
    ${kpi('Ticket médio', reais(r.vendas.ticket))}
    ${kpi('Margem (venda − custo)', reais(r.vendas.margem))}
    ${kpi('Descontos', reais(r.vendas.descontos), r.vendas.aprovados ? `${r.vendas.aprovados} com o gerente` : '')}
    ${kpi('Taxas da maquininha', reais(r.taxas), 'estimadas pelas taxas configuradas')}
    ${kpi('A receber da maquininha', reais(r.maquininha.aReceber), r.maquininha.proximo ? `hoje, de todas as vendas no cartão (não só deste período) · próximo depósito ${dataBr(r.maquininha.proximo)}` : 'nada pendente')}
    ${kpi('A loja deve em vales', reais(r.vales.saldo), `hoje, de todos os períodos: vale-troca ${reais(r.vales.troca ?? 0)} · cashback ${reais(r.vales.cashback ?? 0)}`)}
    ${kpi('Vale-troca no período', `${reais(r.vales.troca_emitido ?? 0)} emitido`, `${reais(r.vales.troca_usado ?? 0)} usado em compras`)}
    ${kpi('Cashback no período', `${reais(r.vales.cashback_emitido ?? 0)} dado`, `${reais(r.vales.cashback_usado ?? 0)} usado em compras`)}
    ${kpi('Diferenças de caixa', reais(r.caixas.saldoDiferencas), `${r.caixas.comDiferenca.length} de ${r.caixas.fechados} caixas fechados no período${r.caixas.saldoDiferencas < 0 ? ' · a falta já saiu do financeiro' : ''}`)}
  </div>
  <div class="duas" style="margin-top:16px">
    <section class="cx"><h2>Por forma de pagamento</h2><table class="rel" style="margin-top:8px"><thead><tr><th>Forma</th><th class="d">Vezes</th><th class="d">Valor</th><th class="d">Taxa</th></tr></thead>
      <tbody>${r.formas.map((f) => `<tr><td>${esc(FORMAS[f.forma] ?? f.forma)}</td><td class="d">${f.n}</td><td class="d">${reais(f.valor)}</td><td class="d">${f.taxa ? reais(f.taxa) : '—'}</td></tr>`).join('') || '<tr><td colspan="4" class="vazio">Sem vendas no período.</td></tr>'}</tbody></table></section>
    <section class="cx"><h2>Por operador</h2><table class="rel" style="margin-top:8px"><thead><tr><th>Operador</th><th class="d">Vendas</th><th class="d">Total</th></tr></thead>
      <tbody>${r.operadores.map((o) => `<tr><td>${esc(o.operador)}</td><td class="d">${o.n}</td><td class="d">${reais(o.total)}</td></tr>`).join('') || '<tr><td colspan="3" class="vazio">—</td></tr>'}</tbody></table></section>
    ${(r.vendedores ?? []).length ? `<section class="cx"><h2>Por vendedor</h2><table class="rel" style="margin-top:8px"><thead><tr><th>Quem vendeu</th><th class="d">Vendas</th><th class="d">Total</th></tr></thead>
      <tbody>${r.vendedores.map((o) => `<tr><td>${esc(o.vendedor)}</td><td class="d">${o.n}</td><td class="d">${reais(o.total)}</td></tr>`).join('')}</tbody></table></section>` : ''}
    ${(r.promocoes ?? []).length ? `<section class="cx"><h2>Promoções</h2><table class="rel" style="margin-top:8px"><thead><tr><th>Promoção</th><th class="d">Vendas</th><th class="d">Vendido</th><th class="d">Desconto</th></tr></thead>
      <tbody>${r.promocoes.map((o) => `<tr><td>${esc(o.nome)}</td><td class="d">${o.vendas}</td><td class="d">${reais(o.total)}</td><td class="d">${reais(o.desconto)}</td></tr>`).join('')}</tbody></table></section>` : ''}
    <section class="cx"><h2>Hora do dia</h2><div style="margin-top:8px">${r.horas.map((h) => `<div class="barra-h"><span style="width:38px">${String(h.h).padStart(2, '0')}h</span><i style="width:${Math.round((h.total / maxH) * 70)}%"></i><span>${reais(h.total)} · ${h.n}</span></div>`).join('') || '<div class="dica">—</div>'}</div></section>
    <section class="cx"><h2>Mais vendidos</h2><table class="rel" style="margin-top:8px"><thead><tr><th>Item</th><th class="d">Qtd.</th><th class="d">Total</th></tr></thead>
      <tbody>${r.top.map((t) => `<tr><td>${esc(t.descricao)}</td><td class="d">${String(t.q).replace('.', ',')}</td><td class="d">${reais(t.total)}</td></tr>`).join('') || '<tr><td colspan="3" class="vazio">—</td></tr>'}</tbody></table></section>
    <section class="cx"><h2>Cancelamentos e devoluções</h2><div class="z">
      <span>Vendas canceladas</span><span>${r.cancelamentos.n} · ${reais(r.cancelamentos.valor)}</span>
      ${r.devolucoes.map((d) => `<span>Devolução — ${esc(REEMBOLSOS[d.reembolso] ?? d.reembolso)}</span><span>${d.n} · ${reais(d.valor)}</span>`).join('')}
    </div></section>
    <section class="cx"><h2>Caixas com diferença</h2><table class="rel" style="margin-top:8px"><thead><tr><th>Caixa</th><th>Operador</th><th>Fechado</th><th class="d">Diferença</th></tr></thead>
      <tbody>${r.caixas.comDiferenca.map((c) => `<tr><td><a href="/pdv/caixa/${esc(c.id)}">nº ${c.numero}</a></td><td>${esc(c.operador)}</td><td>${hora(c.fechado_em)}</td><td class="d"><span class="${c.diferenca < 0 ? 'barro' : 'cinza'}">${reais(c.diferenca)}</span></td></tr>`).join('') || '<tr><td colspan="4" class="vazio">Todos os caixas bateram. ✅</td></tr>'}</tbody></table></section>
  </div>
</main>`;
  return moldura('Relatório do balcão', corpo, nonce);
}

export function paginaEtiquetas({ dono, plano, form, nonce, produtos, podeGerar = false, gerados = null }) {
  const semCodigo = produtos.filter((p) => !p.cb).length;
  const corpo = `${topo(dono, 'pdv', '', plano)}<style>${ESTILO_CAIXA}</style>
<main class="env">
  <div class="secao" style="margin-top:0"><div><h1>Etiquetas de código de barras</h1><div class="dica">Marque os produtos e quantas etiquetas de cada. Produto sem código ganha um código interno (começa com 29 — a faixa que o padrão GS1 reserva para uso da loja) e passa a ser lido pelo leitor.</div></div><a class="bt" href="/pdv">Voltar ao PDV</a></div>
  ${gerados !== null ? `<div class="aviso" style="${verde}">${gerados} código(s) interno(s) gerado(s).</div>` : ''}
  <section class="cx"><form method="post" action="/pdv/etiquetas" target="_blank"><input type="hidden" name="form" value="${esc(form)}">
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" name="preco" value="1" checked> mostrar o preço</label>
      <select name="tamanho" class="qtd" style="width:auto"><option value="m">Etiqueta média (prateleira)</option><option value="p">Etiqueta pequena (no produto)</option></select>
      <button class="bt" type="submit" name="acao" value="imprimir">Imprimir as marcadas</button>
      ${podeGerar && semCodigo ? `<button class="bt2" type="submit" name="acao" value="gerar" formtarget="_self">Gerar código interno para as marcadas sem código (${semCodigo} sem código)</button>` : ''}
    </div>
    <div style="overflow-x:auto;margin-top:10px"><table class="rel"><thead><tr><th></th><th>Produto</th><th>Código</th><th class="d">Preço</th><th class="d">Estoque</th><th class="d">Etiquetas</th></tr></thead>
      <tbody>${produtos.map((p) => `<tr><td><input type="checkbox" name="p" value="${esc(p.id)}" aria-label="Marcar ${esc(p.nome)}"></td><td>${esc(p.nome)}</td><td>${p.cb ? `<code>${esc(p.cb)}</code>` : '<span class="cinza">sem código</span>'}</td>
        <td class="d">${reais(p.preco)}</td><td class="d">${String(p.estoque).replace('.', ',')}</td><td class="d"><input class="qtd" name="n_${esc(p.id)}" inputmode="numeric" value="${Math.max(1, Math.min(50, Math.round(p.estoque) || 1))}" style="width:70px"></td></tr>`).join('') || '<tr><td colspan="6" class="vazio">Nenhum produto cadastrado.</td></tr>'}</tbody></table></div>
  </form></section>
</main>`;
  return moldura('Etiquetas', corpo, nonce);
}

/** A folha de etiquetas para imprimir (A4 ou impressora de etiqueta). */
export function paginaImprimeEtiquetas({ produtos, nonce, preco = true, tamanho = 'm' }) {
  const largura = tamanho === 'p' ? '38mm' : '62mm';
  const etiquetas = produtos.flatMap((p) => Array.from({ length: p.copias }, () => `<div class="et"><div class="n">${esc(p.nome)}</div>${preco ? `<div class="pr">${reais(p.preco)}</div>` : ''}${p.svg ?? `<div class="cod">${esc(p.cb)}</div>`}</div>`));
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Etiquetas</title><meta name="robots" content="noindex">
<style>body{margin:0;font:12px system-ui,sans-serif;color:#000;background:#EEF1F5}.folha{display:flex;flex-wrap:wrap;gap:3mm;padding:8mm;background:#fff;max-width:210mm;margin:12px auto;box-sizing:border-box}
.et{width:${largura};border:1px dashed #bbb;padding:2mm;box-sizing:border-box;break-inside:avoid;text-align:center}.et .n{font-weight:600;font-size:${tamanho === 'p' ? '9px' : '11px'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.et .pr{font-weight:800;font-size:${tamanho === 'p' ? '12px' : '18px'};margin:1mm 0}.et svg{width:100%;height:auto;display:block}.cod{font-family:monospace}
.acoes{max-width:210mm;margin:12px auto 0;display:flex;gap:8px}.acoes button{font:600 14px system-ui;padding:12px 18px;border-radius:10px;border:0;background:#12263F;color:#fff;cursor:pointer}
@media print{body{background:#fff}.folha{margin:0;padding:0;max-width:none}.et{border-color:transparent}.acoes{display:none}}</style></head><body>
<div class="acoes"><button type="button" id="imprimir">Imprimir ${etiquetas.length} etiqueta(s)</button></div>
<div class="folha">${etiquetas.join('') || '<p>Nenhum produto marcado tem código de barras. Gere o código interno primeiro.</p>'}</div>
<script nonce="${esc(nonce)}">document.getElementById('imprimir').addEventListener('click',function(){window.print();});</script>
</body></html>`;
}

/** O recibo de 80 mm (não fiscal) — imprimir ou mandar no WhatsApp. */
export function paginaRecibo({ v, empresa, nonce, zap = null }) {
  const nomeForma = (p) => `${FORMAS[p.forma] ?? p.forma}${p.bandeira ? ` ${BANDEIRAS[p.bandeira] ?? ''}` : ''}${p.parcelas > 1 ? ` ${p.parcelas}x` : ''}${p.vale ? ` ${p.vale}` : ''}`;
  const linhas = v.itens.map((i) => `<tr><td>${esc(i.descricao)}<br><small>${String(i.quantidade).replace('.', ',')} × ${reais(i.preco)}</small></td><td class="v">${reais(i.quantidade * i.preco)}</td></tr>`).join('');
  const pags = v.pagamentos.map((p) => `<tr><td>${esc(nomeForma(p))}${p.autorizacao ? `<br><small>aut. ${esc(p.autorizacao)}</small>` : ''}</td><td class="v">${reais(p.recebido ?? p.valor)}</td></tr>${p.troco > 0 ? `<tr><td>Troco</td><td class="v">${reais(p.troco)}</td></tr>` : ''}`).join('');
  const texto = [`*${empresa?.negocio_nome ?? ''}*`, `Recibo da venda nº ${v.numero} — ${hora(v.criado_em)}`, '',
    ...v.itens.map((i) => `${String(i.quantidade).replace('.', ',')}× ${i.descricao} — ${reais(i.quantidade * i.preco)}`),
    v.desconto > 0 ? `Desconto: − ${reais(v.desconto)}` : null, `*Total: ${reais(v.total)}*`,
    ...v.pagamentos.map((p) => `${nomeForma(p)}: ${reais(p.valor)}`),
    v.cashback ? `\n🎁 *Você ganhou ${reais(v.cashback.ganhou)} de cashback!* Saldo ${reais(v.cashback.saldo)}${v.cashback.validade ? ` até ${dataBr(v.cashback.validade)}` : ''}. Use na próxima compra (código ${v.cashback.codigo}).` : null,
    '', 'Obrigado pela preferência!'].filter((x) => x !== null).join('\n');
  const fone = String(v.cliente_tel ?? '').replace(/\D/g, '');
  const destino = fone ? `https://wa.me/${fone.length <= 11 ? `55${fone}` : fone}?text=${encodeURIComponent(texto)}` : `https://wa.me/?text=${encodeURIComponent(texto)}`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Recibo nº ${v.numero}</title><meta name="robots" content="noindex">
<style>body{margin:0;background:#EEF1F5;font:13px ui-monospace,Menlo,Consolas,monospace;color:#111}.cupom{width:80mm;max-width:100%;margin:16px auto;background:#fff;padding:12px 14px;box-sizing:border-box}
h1{font-size:14px;text-align:center;margin:0}p{margin:2px 0;text-align:center}table{width:100%;border-collapse:collapse;margin-top:8px}td{padding:3px 0;vertical-align:top}.v{text-align:right;white-space:nowrap}
.tot td{font-weight:700;font-size:15px;border-top:1px dashed #333;padding-top:6px}hr{border:0;border-top:1px dashed #333;margin:8px 0}.aviso{text-align:center;font-size:11px;margin-top:8px}
.acoes{width:80mm;max-width:100%;margin:0 auto 16px;display:flex;gap:8px}.acoes a,.acoes button{flex:1;font:600 14px system-ui;padding:12px;border-radius:10px;border:0;text-align:center;text-decoration:none;cursor:pointer;background:#12263F;color:#fff}.acoes .z{background:#1FA855}
@media print{body{background:#fff}.cupom{margin:0;width:100%}.acoes{display:none}}</style></head><body>
<div class="cupom"><h1>${esc(empresa?.negocio_nome ?? '')}</h1>${empresa?.cnpj ? `<p>${esc(documentoBonito(empresa.cnpj))}</p>` : ''}${empresa?.endereco ? `<p>${esc(empresa.endereco)}</p>` : ''}
<hr><p>Venda nº ${v.numero} · ${hora(v.criado_em)}</p>${v.caixa ? `<p>Caixa ${v.caixa} · ${esc(v.operador ?? '')}</p>` : ''}${v.cliente ? `<p>Cliente: ${esc(v.cliente)}${v.cliente_doc ? ` · ${esc(documentoBonito(v.cliente_doc))}` : ''}</p>` : ''}
<table>${linhas}${v.desconto > 0 ? `<tr><td>Desconto</td><td class="v">− ${reais(v.desconto)}</td></tr>` : ''}<tr class="tot"><td>TOTAL</td><td class="v">${reais(v.total)}</td></tr>${pags}</table>
${v.cashback ? `<div class="aviso" style="border:1px dashed #333;padding:6px;margin-top:8px;font-size:12px">CASHBACK: você ganhou <b>${reais(v.cashback.ganhou)}</b><br>Saldo ${reais(v.cashback.saldo)}${v.cashback.validade ? ` até ${dataBr(v.cashback.validade)}` : ''}<br>Código <b>${esc(v.cashback.codigo)}</b></div>` : ''}
<hr><p class="aviso">Não é documento fiscal.</p><p class="aviso">Trocas com este recibo (venda nº ${v.numero}).</p><p class="aviso">Obrigado pela preferência!</p></div>
<div class="acoes"><button type="button" id="imprimir">Imprimir</button><a class="z" href="${esc(destino)}" target="_blank" rel="noopener">WhatsApp</a></div>
<script nonce="${esc(nonce)}">document.getElementById('imprimir').addEventListener('click',function(){window.print();});${zap ? `location.href=${JSON.stringify(destino)};` : ''}</script>
</body></html>`;
}

/** PDV → Promoções: o desconto que entra sozinho no carrinho. */
export function paginaPromocoes({ dono, plano, form, nonce, promocoes, produtos, categorias, tipos, dias, aviso = null, erro = null }) {
  const regra = (p) => {
    const alvo = p.produto ? esc(p.produto) : p.categoria ? `categoria ${esc(p.categoria)}` : 'toda a loja';
    const quando = [p.inicio ? `de ${dataBr(p.inicio)}` : '', p.fim ? `até ${dataBr(p.fim)}` : '', p.dias?.length ? `só ${p.dias.map((d) => dias[d]).join(', ')}` : ''].filter(Boolean).join(' ');
    const como = { percentual: `${pct(p.percentual)} de desconto`, preco: `por ${reais(p.preco)}`, leve_pague: `leve ${p.leve}, pague ${p.pague}`, atacado: `${pct(p.percentual)} a partir de ${String(p.minimo).replace('.', ',')} un.` }[p.tipo];
    return `${como} · ${alvo}${quando ? ` · ${quando}` : ''}`;
  };
  const corpo = `${topo(dono, 'pdv', '', plano)}<style>${ESTILO_CAIXA}</style>
<main class="env">
  <div class="secao" style="margin-top:0"><div><h1>Promoções</h1><div class="dica">A promoção entra sozinha no carrinho do PDV, sem PIN do gerente: leve 3 pague 2, preço de oferta, desconto por categoria ou de atacado. Cada item recebe a que dá mais desconto. Item com preço mexido à mão fica de fora.</div></div><a class="bt" href="/pdv">Voltar ao PDV</a></div>
  ${aviso ? `<div class="aviso" style="${verde}">${esc(aviso)}</div>` : ''}${erro ? `<div class="aviso">${esc(erro)}</div>` : ''}
  <div class="duas">
  <section class="cx cx-abrir" style="max-width:none"><h2>Nova promoção</h2>
    <form method="post" action="/pdv/promocoes"><input type="hidden" name="form" value="${esc(form)}"><input type="hidden" name="acao" value="criar">
      <label>Nome (aparece no carrinho)<input name="nome" maxlength="60" required placeholder="Ex.: Terça da ração" style="font-size:16px"></label>
      <label>Tipo<select name="tipo">${Object.entries(tipos).map(([k, r]) => `<option value="${k}">${esc(r)}</option>`).join('')}</select></label>
      <div class="lin"><label>Produto<select name="produto"><option value="">— nenhum (use a categoria ou a loja toda) —</option>${produtos.map((p) => `<option value="${esc(p.id)}">${esc(p.nome)} · ${reais(p.preco)}</option>`).join('')}</select></label>
        <label>ou categoria<select name="categoria"><option value="">— toda a loja —</option>${categorias.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select></label></div>
      <div class="lin"><label>Desconto (%)<input name="percentual" inputmode="decimal" placeholder="10" style="font-size:16px"></label>
        <label>Preço promocional (R$)<input name="preco" inputmode="decimal" placeholder="só no tipo Preço" style="font-size:16px"></label></div>
      <div class="lin"><label>Leve<input name="leve" inputmode="numeric" placeholder="3" style="font-size:16px"></label><label>Pague<input name="pague" inputmode="numeric" placeholder="2" style="font-size:16px"></label>
        <label>Atacado a partir de (un.)<input name="minimo" inputmode="decimal" placeholder="12" style="font-size:16px"></label></div>
      <div class="lin"><label>Começa<input type="date" name="inicio" style="font-size:15px"></label><label>Termina<input type="date" name="fim" style="font-size:15px"></label></div>
      <label>Só nestes dias (nenhum marcado = todos)</label><div class="opcoes">${dias.map((d, i) => `<label><input type="checkbox" name="dias" value="${i}"> ${d}</label>`).join('')}</div>
      <button class="bt" type="submit" style="margin-top:12px">Criar a promoção</button></form></section>
  <section class="cx" style="max-width:none"><h2>Promoções da loja</h2>
    <table class="rel" style="margin-top:8px"><thead><tr><th>Promoção</th><th class="d">Vendas</th><th class="d">Desconto dado</th><th></th></tr></thead>
    <tbody>${promocoes.map((p) => `<tr><td><b>${esc(p.nome)}</b>${p.ativa ? '' : ' <span class="selo">encerrada</span>'}<br><small>${regra(p)}</small></td><td class="d">${p.vendas}</td><td class="d">${reais(p.desconto_dado)}</td>
      <td class="d">${p.ativa ? `<form method="post" action="/pdv/promocoes"><input type="hidden" name="form" value="${esc(form)}"><input type="hidden" name="acao" value="encerrar"><input type="hidden" name="id" value="${esc(p.id)}"><button class="bt2" type="submit">Encerrar</button></form>` : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="vazio">Nenhuma promoção ainda.</td></tr>'}</tbody></table></section>
  </div>
</main>`;
  return moldura('Promoções', corpo, nonce);
}
