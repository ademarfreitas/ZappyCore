/**
 * /assinatura — Minha assinatura: escolher o plano e pagar, ver a próxima
 * cobrança, trocar, cancelar, os pagamentos e o "indique e ganhe".
 *
 * Sem JavaScript (CSP fechado): escolher é marcar um cartão (rádio), pagar é
 * ir para a página do provedor. Cancelar pede a confirmação num <details>,
 * para não ser um clique acidental.
 */
import { esc, moldura, topo } from './html.js';
import { cartaoDaAssinatura } from './html-planos.js';
import { PLANOS, ORDEM, CICLOS } from './planos.js';
import { STATUS_DA_ASSINATURA, STATUS_DO_PAGAMENTO, FORMAS, precoDe } from './pagamento/assinaturas.js';
import { qrSvg } from './pix.js';

const reais = (v) => `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dataBR = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
const economia = (k) => Math.round((1 - PLANOS[k].anual / (PLANOS[k].mensal * 12)) * 100);

const ESTILO = `
.escolha{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-top:14px}
.op{position:relative;display:block;border:1.5px solid var(--borda);border-radius:12px;padding:14px 14px 12px;background:#fff;cursor:pointer}
.op input{position:absolute;opacity:0;pointer-events:none}
.op:has(input:checked){border-color:var(--marinho);box-shadow:0 0 0 3px rgba(46,85,132,.14)}
.op:has(input:focus-visible){outline:2px solid var(--marinho-3);outline-offset:2px}
.op .n{font-weight:700;font-size:14px}
.op .p{font-size:20px;font-weight:600;letter-spacing:-.02em;margin-top:6px;font-variant-numeric:tabular-nums}
.op .p small{font-size:12px;color:var(--fraco);font-weight:500}
.op .f{font-size:12px;color:var(--meio);margin-top:6px;line-height:1.45}
.op .tag{position:absolute;top:10px;right:10px;font-size:10.5px;font-weight:700;border-radius:99px;padding:1px 8px;background:#EAF5F0;color:#0B5C42}
.op .tag.seu{background:#EFF2F7;color:var(--marinho)}
.ciclos{display:flex;gap:10px;margin-top:14px;flex-wrap:wrap}
.ciclos .op{flex:1 1 220px}
.pagar-fim{display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-top:18px}
.pagar-fim button,.bt-verde{min-height:44px;padding:0 22px;border:0;border-radius:10px;background:#16805C;color:#fff;font-size:14.5px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center}
.pagar-fim button:hover,.bt-verde:hover{background:#0F6B4C;color:#fff}
.doc{margin-top:16px;max-width:360px}
.doc label{display:block;font-size:12px;font-weight:600;letter-spacing:.03em;text-transform:uppercase;color:var(--fraco);margin-bottom:6px}
.doc input{width:100%;font:inherit;font-size:16px;padding:10px 12px;border:1px solid var(--borda);border-radius:9px}
.feito{background:#EAF5F0;border:1px solid #CFE6DC;color:#0B5C42;border-radius:9px;padding:10px 14px;font-size:13.5px}
.falha{background:#FDF1EB;border:1px solid #F2D2C2;color:#A8380A;border-radius:9px;padding:10px 14px;font-size:13.5px}
.resumo-ass{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin-top:12px}
.resumo-ass .v{font-size:15px;font-weight:600;margin-top:4px}
.acoes-ass{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:16px}
.acoes-ass form{margin:0}
.acoes-ass button.bt2{cursor:pointer}
details.cancelar{margin-top:16px;border-top:1px solid #F0F1F3;padding-top:12px}
details.cancelar summary{cursor:pointer;font-size:13px;color:var(--meio)}
details.cancelar button{margin-top:10px;min-height:38px;padding:0 16px;border:1.5px solid #D9A58E;border-radius:9px;background:#fff;color:#A8380A;font-weight:600;cursor:pointer}
.tab-pag{width:100%;border-collapse:collapse;margin-top:8px;font-size:13px}
.tab-pag th,.tab-pag td{padding:9px 8px;border-bottom:1px solid #F0F1F3;text-align:left}
.tab-pag th{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--fraco);font-weight:600}
.tab-pag td.num{text-align:right;font-variant-numeric:tabular-nums}
.indica{display:grid;grid-template-columns:1.3fr 1fr;gap:18px;align-items:center}
.indica .cod{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:22px;font-weight:700;letter-spacing:.12em;color:var(--marinho)}
.indica .link{font-size:13px;word-break:break-all;background:#F5F7FA;border:1px solid var(--borda);border-radius:8px;padding:8px 10px;margin-top:6px}
.indica .nums{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;text-align:center}
.indica .nums b{display:block;font-size:22px}
.indica .nums span{font-size:11.5px;color:var(--fraco)}
.seguro{font-size:12px;color:var(--fraco)}
@media(max-width:900px){.escolha{grid-template-columns:repeat(2,minmax(0,1fr))}.resumo-ass{grid-template-columns:repeat(2,minmax(0,1fr))}.indica{grid-template-columns:1fr}}
@media(max-width:520px){.escolha{grid-template-columns:1fr}}
`;

const AVISOS = {
  abrir: ['feito', 'Cobrança criada. Toque em "Pagar agora" para pagar por Pix, boleto ou cartão — o plano vale assim que o pagamento for confirmado.'],
  pago: ['feito', 'Pagamento confirmado — o plano já está valendo.'],
  aguardando: ['feito', 'Ainda não recebemos a confirmação. Pix confirma em instantes; boleto leva até 3 dias úteis.'],
  trocado: ['feito', 'Plano trocado. O novo valor vale a partir da próxima cobrança.'],
  subiu: ['feito', 'Plano trocado: o novo já está valendo. O novo valor vale a partir da próxima cobrança.'],
  cancelada: ['feito', 'Assinatura cancelada. Nenhuma cobrança nova; o que já foi pago vale até o fim do período.'],
  igual: ['feito', 'Esse já é o seu plano.'],
  diferenca: ['feito', 'Para subir agora, pague só a diferença dos dias que faltam no período. O plano novo vale assim que ela for confirmada; depois, a cobrança normal já vem com o valor novo.'],
};

/**
 * O Pix do atraso: QR e copia e cola da cobrança vencida, na própria tela.
 * Sem JavaScript: o copia e cola fica num campo que se seleciona com um toque.
 */
function blocoPix(pix) {
  if (!pix?.copiaECola && !pix?.link) return '';
  return `<section class="cx" id="pix">
    <div class="secao" style="margin-top:0"><div><h2>Pague com Pix — libera na hora</h2>
      <div class="dica">${reais(pix.valor)} · venceu em ${dataBR(pix.vencimento)}. Assim que o banco confirma, o plano volta a contar sozinho.</div></div></div>
    ${pix.copiaECola ? `<div style="display:flex;gap:16px;flex-wrap:wrap;align-items:flex-start">
      <div style="width:200px;max-width:100%">${qrSvg(pix.copiaECola, { tamanho: 200 })}</div>
      <label style="flex:1;min-width:220px;font-size:12px;font-weight:600;color:var(--meio)">Pix copia e cola
        <textarea readonly rows="4" style="width:100%;font:12px ui-monospace,Consolas,monospace;margin-top:4px;padding:8px;border:1px solid var(--borda);border-radius:9px">${esc(pix.copiaECola)}</textarea></label>
    </div>` : ''}
    ${pix.link ? `<div class="acoes-ass"><a class="bt2" href="${esc(pix.link)}" target="_blank" rel="noopener noreferrer">Abrir a fatura (Pix, boleto ou cartão)</a></div>` : ''}
  </section>`;
}

function selo(status) {
  const cls = { ativa: 'bom', aguardando: 'med', atrasada: 'alto', cancelada: 'neutro' }[status] ?? 'neutro';
  return `<span class="selo ${cls}">${esc(STATUS_DA_ASSINATURA[status] ?? status)}</span>`;
}

function blocoAssinatura(a, form, pagamentos = []) {
  if (!a || a.status === 'cancelada') return '';
  const pendente = (a.status === 'aguardando' || a.status === 'atrasada') && a.link_pagamento;
  // subiu de plano no meio do período: a diferença a pagar (o plano novo vale quando ela for paga)
  const dif = pagamentos.find((p) => p.diferenca && !p.aplicado_em && ['PENDING', 'OVERDUE'].includes(p.status) && p.link);
  return `<section class="cx">
    <div class="secao" style="margin-top:0"><div><h2>Sua assinatura ${selo(a.status)}</h2></div></div>
    <div class="resumo-ass">
      <div><div class="rot">Plano</div><div class="v">${esc(PLANOS[a.plano]?.nome ?? a.plano)}</div></div>
      <div><div class="rot">Cobrança</div><div class="v">${esc(CICLOS[a.ciclo]?.nome ?? a.ciclo)} · ${reais(a.valor)}</div></div>
      <div><div class="rot">${a.status === 'ativa' ? 'Próxima cobrança' : 'Vencimento'}</div><div class="v">${dataBR(a.proximo_vencimento)}</div></div>
      <div><div class="rot">Onde paga</div><div class="v">Pix, boleto ou cartão</div></div>
    </div>
    <div class="acoes-ass">
      ${dif ? `<a class="bt-verde" id="pagar" href="${esc(dif.link)}" target="_blank" rel="noopener noreferrer">Pagar a diferença (${reais(dif.valor)}) para o ${esc(PLANOS[dif.plano]?.nome ?? dif.plano)}</a>` : ''}
      ${pendente ? `<a class="bt-verde" id="pagar" href="${esc(a.link_pagamento)}" target="_blank" rel="noopener noreferrer">Pagar agora</a>` : ''}
      <form method="post" action="/assinatura/atualizar"><input type="hidden" name="form" value="${esc(form)}">
        <button class="bt2" type="submit">${pendente ? 'Já paguei — atualizar' : 'Atualizar'}</button></form>
      <a class="bt2" href="#trocar">Trocar de plano</a>
    </div>
    <details class="cancelar"><summary>Cancelar a assinatura</summary>
      <p class="dica" style="margin-top:8px">Nenhuma cobrança nova depois disso. O que já foi pago vale até o fim do período; depois a conta fica <b>somente leitura</b> — nada é apagado, e dá para voltar quando quiser.</p>
      <form method="post" action="/assinatura/cancelar"><input type="hidden" name="form" value="${esc(form)}">
        <button type="submit">Sim, cancelar a assinatura</button></form>
    </details>
  </section>`;
}

function escolha({ a, plano, pedido, cicloPedido, form, precisaDocumento, ligada, erro, contato }) {
  const atual = a && a.status !== 'cancelada' ? a : null;
  const marcado = PLANOS[pedido] ? pedido : atual?.plano ?? (plano?.contratado && PLANOS[plano.contratado] ? plano.contratado : 'empresa');
  const ciclo = CICLOS[cicloPedido] ? cicloPedido : atual?.ciclo ?? 'mensal';
  const cartoes = ORDEM.map((k) => {
    const p = PLANOS[k];
    const seu = atual?.plano === k;
    return `<label class="op"><input type="radio" name="plano" value="${k}"${k === marcado ? ' checked' : ''}>
      ${seu ? '<span class="tag seu">Seu plano</span>' : p.recomendado ? '<span class="tag">Recomendado</span>' : ''}
      <div class="n">${esc(p.nome)}</div>
      <div class="p">${reais(p.mensal)}<small>/mês</small></div>
      <div class="f">ou ${reais(p.anual)}/ano</div>
      <div class="f">${esc(p.frase)}</div></label>`;
  }).join('');
  const ciclos = Object.entries(CICLOS).map(([k, c]) => `<label class="op"><input type="radio" name="ciclo" value="${k}"${k === ciclo ? ' checked' : ''}>
      <div class="n">${esc(c.nome)}</div>
      <div class="f">${k === 'anual' ? `Paga uma vez por ano e economiza cerca de ${economia('empresa')}% — ${reais(PLANOS.empresa.anual)} no ${esc(PLANOS.empresa.nome)} em vez de${reais(PLANOS.empresa.mensal * 12)}.` : 'Paga todo mês; cancela quando quiser.'}</div></label>`).join('');
  const titulo = atual ? 'Trocar de plano' : 'Escolha seu plano';
  if (!ligada) {
    return `<section class="cx" id="trocar"><h2>${titulo}</h2>
      <div class="aviso" style="margin-top:10px">O pagamento online está sendo ligado. Para assinar agora, ${contato
    ? `<a href="${esc(contato)}" target="_blank" rel="noopener noreferrer">fale com a gente no WhatsApp</a>` : 'fale com a gente no WhatsApp'} — a gente libera o plano na hora.</div>
      <div class="escolha" aria-disabled="true">${cartoes.replaceAll('<input type="radio"', '<input type="radio" disabled')}</div></section>`;
  }
  return `<section class="cx" id="trocar">
    <h2>${titulo}</h2>
    <div class="dica">${atual ? 'Subir de plano vale na hora; descer vale na próxima cobrança. Você não paga duas vezes pelo mesmo período.' : 'O plano começa a valer assim que o pagamento é confirmado.'}</div>
    ${erro ? `<div class="falha" style="margin-top:12px" role="alert">${esc(erro)}</div>` : ''}
    <form method="post" action="/assinatura">
      <input type="hidden" name="form" value="${esc(form)}">
      <div class="escolha" role="radiogroup" aria-label="Plano">${cartoes}</div>
      <div class="ciclos" role="radiogroup" aria-label="Como pagar">${ciclos}</div>
      ${precisaDocumento ? `<div class="doc"><label for="f_doc">CPF ou CNPJ de quem paga</label>
        <input id="f_doc" name="documento" inputmode="numeric" autocomplete="off" maxlength="18" placeholder="000.000.000-00" required>
        <div class="dica" style="margin-top:5px">Obrigatório para emitir a cobrança. Fica salvo em Minha empresa.</div></div>` : ''}
      <div class="pagar-fim">
        <button type="submit">${atual ? 'Trocar de plano' : 'Ir para o pagamento'}</button>
        <span class="seguro">🔒 Você paga na página segura do Asaas, por Pix, boleto ou cartão. Nenhum dado de pagamento passa pelo Zappy Core.</span>
      </div>
    </form>
  </section>`;
}

function historico(pagamentos) {
  if (!pagamentos.length) return '';
  const linhas = pagamentos.map((p) => `<tr>
    <td>${dataBR(p.vencimento)}</td><td>${esc(PLANOS[p.plano]?.nome ?? p.plano)} · ${esc(CICLOS[p.ciclo]?.nome ?? p.ciclo)}</td>
    <td>${esc(FORMAS[p.forma] ?? p.forma ?? '—')}</td><td>${esc(STATUS_DO_PAGAMENTO[p.status] ?? p.status)}${p.pago_em ? ` em ${dataBR(p.pago_em)}` : ''}</td>
    <td class="num">${reais(p.valor)}</td>
    <td>${p.link ? `<a href="${esc(p.link)}" target="_blank" rel="noopener noreferrer">${['PENDING', 'OVERDUE'].includes(p.status) ? 'Pagar' : 'Recibo'}</a>` : ''}</td></tr>`).join('');
  return `<section class="cx"><h2>Pagamentos</h2><div style="overflow-x:auto"><table class="tab-pag">
    <thead><tr><th>Vencimento</th><th>Plano</th><th>Forma</th><th>Situação</th><th style="text-align:right">Valor</th><th></th></tr></thead>
    <tbody>${linhas}</tbody></table></div></section>`;
}

function indicacao(x) {
  if (!x?.codigo) return '';
  return `<section class="cx" id="indicar">
    <h2>Indique e ganhe um mês 🎁</h2>
    <div class="dica">Cada empresa que começar pelo seu link e pagar a primeira mensalidade te dá <b>${x.dias} dias</b> de plano grátis — sem limite.</div>
    <div class="indica" style="margin-top:14px">
      <div>
        <div class="rot">Seu código</div><div class="cod">${esc(x.codigo)}</div>
        <div class="rot" style="margin-top:10px">Seu link</div><div class="link">${esc(x.link)}</div>
        <div class="dica" style="margin-top:6px">Mande o link no WhatsApp de quem tem negócio. No WhatsApp do Zappy, mande <code class="cmd">indicar</code> para receber pronto para encaminhar.</div>
      </div>
      <div class="nums">
        <div><b>${x.indicadas}</b><span>chegaram pelo link</span></div>
        <div><b>${x.pagantes}</b><span>já assinaram</span></div>
        <div><b>${x.dias_ganhos + x.dias_esperando}</b><span>dias ganhos</span></div>
      </div>
    </div>
    ${x.dias_esperando ? `<div class="aviso" style="margin-top:12px">${x.dias_esperando} dias esperando: entram no seu plano quando você assinar.</div>` : ''}
  </section>`;
}

export function paginaAssinatura({ dono, plano, assinatura, pagamentos = [], indica = null, pedido = null, cicloPedido = null, form, nonce,
  aviso = null, erro = null, precisaDocumento = false, ligada = true, contato = null, pix = null }) {
  const av = AVISOS[aviso];
  const corpo = `${topo(dono, '', '', plano)}
<style>${ESTILO}</style>
<main class="env">
  <div class="secao" style="margin-top:0"><div><h1>Minha assinatura</h1>
    <div class="dica">Seu plano, a próxima cobrança e os pagamentos. <a href="/planos">Comparar os planos</a></div></div></div>
  ${av ? `<div class="${av[0]}" role="status">${esc(av[1])}</div>` : ''}
  ${cartaoDaAssinatura(plano)}
  ${blocoPix(pix)}
  ${blocoAssinatura(assinatura, form, pagamentos)}
  ${escolha({ a: assinatura, plano, pedido, cicloPedido, form, precisaDocumento, ligada, erro, contato })}
  ${historico(pagamentos)}
  ${indicacao(indica)}
</main>
<footer class="pe"><span>Dúvida sobre cobrança? Mande <code class="cmd">assinatura</code> no WhatsApp.</span><span style="display:flex;gap:14px;flex-wrap:wrap"><a href="/termos">Termos</a><a href="/privacidade">Privacidade</a></span></footer>`;
  return moldura(`Minha assinatura · ${dono.negocio ?? dono.nome}`, corpo, nonce);
}

export { precoDe };
