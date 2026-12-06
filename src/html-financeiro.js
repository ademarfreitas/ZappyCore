/**
 * A aba Financeiro: Contas, A pagar, A receber, Fluxo de caixa, Extrato e
 * Livro caixa — cada uma com o mês na frente, os totais em cima e a lista
 * embaixo. Mesma moldura do resto do site.
 *
 * Os números vêm de financeiro.js; aqui só se escreve. Nenhum texto do
 * usuário entra sem `esc`.
 */
import { esc, moldura, topo, SCRIPT, ICONE } from './html.js';
import { ABAS, HORIZONTES } from './financeiro.js';
import { pode } from './planos.js';
import { col, csvDaTabela } from './planilha.js';

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const reais0 = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
const data = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
const ddmm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '—');
const td = (rot, v, cls = '') => `<td data-r="${esc(rot)}"${cls ? ` class="${cls}"` : ''}>${v}</td>`;
const vazio = (txt) => `<div class="cx"><div class="vazio">${txt}</div></div>`;

const ESTILO_FIN = `
.fintabs{display:flex;gap:2px;border-bottom:1px solid var(--borda);margin:2px 0 4px;overflow-x:auto}
.fintabs a{padding:10px 14px;font-size:13px;color:var(--meio);border-bottom:2px solid transparent;white-space:nowrap}
.fintabs a.on{color:var(--marinho);border-bottom-color:var(--marinho);font-weight:600}
.mesnav{display:flex;align-items:center;gap:6px;background:#fff;border:1px solid var(--borda);border-radius:9px;padding:3px 4px}
.mesnav a{padding:6px 10px;border-radius:6px;color:var(--meio);font-size:14px;line-height:1}
.mesnav a:hover{background:#F4F5F7}
.mesnav .atual{font-size:12.5px;font-weight:600;letter-spacing:.02em;text-transform:uppercase;padding:0 6px;color:var(--tinta)}
.tres{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1px;background:var(--linha);border:1px solid var(--borda);border-radius:11px;overflow:hidden}
.tres>div{background:#fff;padding:16px 18px;text-align:center}
.tres .r{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--fraco)}
.tres .v{margin-top:6px;font-size:24px;font-weight:600;letter-spacing:-.02em}
.tres .s{margin-top:3px;font-size:11.5px;color:var(--fraco)}
.filtros{display:flex;gap:6px;flex-wrap:wrap;align-items:center;font-size:12.5px}
.filtros a{padding:6px 11px;border:1px solid var(--borda);border-radius:8px;background:#fff;color:var(--meio)}
.filtros a.on{background:var(--tinta);border-color:var(--tinta);color:#fff;font-weight:600}
.selo2{display:inline-block;padding:2px 8px;border-radius:99px;font-size:11px;font-weight:600}
.selo2.pago{background:#E9F5F0;color:#0B5C42}
.selo2.aberto{background:#EEF2F7;color:#33547A}
.selo2.venc{background:#FDF1EB;color:#C2410C}
/* a natureza da linha: verde é dinheiro que entra, azul o que sai (as cores do valor) */
.selo2.nat-rec{background:#fff;color:#0F7A57;border:1px solid #9FD8C1}
.selo2.nat-recd{background:#E9F5F0;color:#0B5C42}
.selo2.nat-pag{background:#fff;color:#2A78D6;border:1px solid #B5CFF0}
.selo2.nat-pago{background:#EAF2FC;color:#1F5FAE}
a.lk{color:var(--tinta);text-decoration:underline;text-decoration-color:var(--borda);text-underline-offset:3px}
a.lk:hover{color:var(--marinho-3);text-decoration-color:currentColor}
.linhadia{background:#F7F8FA;font-weight:600;font-size:12px;color:var(--meio)}

/* caixa de hoje: a régua do dia, da abertura ao fechamento previsto */
.hoje{background:#fff;border:1px solid var(--borda);border-radius:var(--r);overflow:hidden}
.hoje .topo2{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:16px 20px 0}
.hoje .topo2 h2{margin:0;font-size:13.5px;font-weight:600}
.hoje .fita{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:1px;background:var(--linha);margin-top:14px;border-top:1px solid var(--linha)}
.hoje .fita>div{background:#fff;padding:14px 16px}
.hoje .fita .r{font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--fraco)}
.hoje .fita .v{margin-top:6px;font-size:17px;font-weight:600;letter-spacing:-.01em}
.hoje .fita .s{margin-top:3px;font-size:11px;color:var(--fraco)}
.hoje .fita .forte{font-size:21px}
.hoje .fita div.chave{background:#FAFBFC}
@media(max-width:900px){.hoje .fita{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(max-width:560px){.hoje .fita{grid-template-columns:repeat(2,minmax(0,1fr))}}

/* indicadores de fôlego */
.ind{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.ind .b{background:#fff;border:1px solid var(--borda);border-radius:var(--r);padding:15px 17px}
.ind .r{font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--fraco);display:flex;align-items:center;gap:6px}
.ind .v{margin-top:7px;font-size:23px;font-weight:600;letter-spacing:-.02em}
.ind .s{margin-top:5px;font-size:11.5px;color:var(--fraco);line-height:1.45}
.ind .b.alerta{border-color:#F0CDBB;background:#FEFAF8}
@media(max-width:900px){.ind{grid-template-columns:repeat(2,minmax(0,1fr))}}

/* horizonte */
.horiz{display:flex;gap:2px;background:#fff;border:1px solid var(--borda);border-radius:9px;padding:3px;flex-wrap:wrap}
.horiz a{padding:7px 12px;border-radius:6px;font-size:12.5px;color:var(--meio);white-space:nowrap}
.horiz a.on{background:var(--tinta);color:#fff;font-weight:600}

/* linha do saldo projetado */
.linhasaldo{margin-top:14px}
.linhasaldo svg{display:block;width:100%;height:120px}
tr.neg td{background:#FEF6F2}
tr.hj td{background:#F3F7FC}
tr.hj td:first-child{box-shadow:inset 3px 0 0 var(--marinho)}
.selo2.hoje{background:var(--marinho);color:#fff}
`;

/** ‹ SET. DE 2026 › */
function navegadorDeMes(aba, mes, extra = '') {
  return `<nav class="mesnav" aria-label="Mês">
    <a href="/financeiro/${aba}?m=${mes.anterior}${extra}" title="Mês anterior" rel="prev">‹</a>
    <span class="atual">${esc(mes.curto)}</span>
    <a href="/financeiro/${aba}?m=${mes.proximo}${extra}" title="Próximo mês" rel="next">›</a>
  </nav>`;
}

const tres = (a, b, c) => `<div class="tres">
  <div><div class="r">${a.r}</div><div class="v n ${a.cls ?? 'verde'}">${a.v}</div><div class="s">${a.s ?? ''}</div></div>
  <div><div class="r">${b.r}</div><div class="v n ${b.cls ?? ''}" style="color:#2A78D6">${b.v}</div><div class="s">${b.s ?? ''}</div></div>
  <div><div class="r">${c.r}</div><div class="v n ${c.cls ?? ''}">${c.v}</div><div class="s">${c.s ?? ''}</div></div>
</div>`;

const situacao = (l) => (l.aberto <= 0
  ? '<span class="selo2 pago">pago</span>'
  : l.vencida ? '<span class="selo2 venc">vencida</span>' : '<span class="selo2 aberto">em aberto</span>');

const oQueE = (l) => `${l.descricao ? `<b>${esc(l.descricao[0].toUpperCase() + l.descricao.slice(1))}</b> ` : ''}` +
  `<span class="cinza">${esc(l.categoria)}</span>${l.fixa ? ' <span class="selo2 aberto">fixa</span>' : ''}`;

/**
 * O que a linha é, do ponto de vista do caixa: entrada ainda por receber,
 * entrada recebida, saída a pagar, saída paga. É a primeira pergunta de quem
 * olha a lista de contas — antes da categoria.
 */
const naturezaDa = (l) => l.tipo === 'entrada'
  ? (l.aberto > 0 ? '<span class="selo2 nat-rec">A receber</span>' : '<span class="selo2 nat-recd">Recebido</span>')
  : (l.aberto > 0 ? '<span class="selo2 nat-pag">A pagar</span>' : '<span class="selo2 nat-pago">Pago</span>');

/** Quem: o cliente abre a ficha dele; fornecedor ainda não tem ficha. */
const quemDa = (l) => l.cliente && l.clienteId
  ? `<a class="lk" href="/clientes/${esc(l.clienteId)}" title="Abrir a ficha de ${esc(l.cliente)}">${esc(l.cliente)}</a>`
  : l.quem ? esc(l.quem) : '<span class="cinza">—</span>';

/** O que dá para fazer com a linha: conta em aberto se baixa daqui. */
const acaoDa = (l) => l.aberto <= 0 ? ''
  : l.tipo === 'entrada' ? `<a class="bt2" href="/receber/${esc(l.id)}">Receber</a> <a class="bt2" href="/faturas/${esc(l.id)}" title="A fatura com Pix, para mandar ao cliente">Fatura</a>` : `<a class="bt2" href="/pagar/${esc(l.id)}">Pagar</a>`;

// ------------------------------------------------------------------ abas

function corpoContas(d, mes, filtro) {
  const t = d.total;
  const f = (chave, valor, rotulo) => {
    const atual = filtro[chave] === valor;
    const q = new URLSearchParams({ m: mes.chave, ...filtro, [chave]: atual ? '' : valor });
    for (const [k, v] of [...q]) if (!v) q.delete(k);
    return `<a href="/financeiro/contas?${q}"${atual ? ' class="on"' : ''}>${rotulo}</a>`;
  };
  const cab = `<div class="filtros" style="margin:2px 0 10px">
    <span class="cinza">Filtrar:</span>
    ${f('tipo', 'entrada', 'Só entradas')}${f('tipo', 'saida', 'Só saídas')}
    ${f('situacao', 'pendente', 'Em aberto')}${f('situacao', 'baixado', 'Pagas')}
  </div>`;
  if (!d.linhas.length) {
    return `${cab}${vazio(`Nenhuma conta em ${esc(mes.rotulo)}. Lançamentos entram por aqui quando você manda no WhatsApp — <code class="cmd">vendi 500 pro João</code>, <code class="cmd">tenho que pagar 300 de luz dia 15</code>.`)}`;
  }
  const linhas = d.linhas.map((l) => `<tr>
    ${td('Data', data(l.vencimento))}
    ${td('Tipo', naturezaDa(l))}
    ${td('Categoria', oQueE(l))}
    ${td('Cliente / Fornecedor', quemDa(l))}
    ${td('Documento', l.venda ? `venda #${l.venda}` : '<span class="cinza">—</span>')}
    ${td('Parcela', l.parcela ?? '<span class="cinza">única</span>')}
    ${td('Situação', situacao(l))}
    ${td('Valor', `<b class="n ${l.tipo === 'entrada' ? 'verde' : ''}" ${l.tipo === 'saida' ? 'style="color:#2A78D6"' : ''}>${l.tipo === 'entrada' ? '' : '− '}${reais(l.valor)}</b>`, 'd')}
    ${td('', acaoDa(l), 'd')}
  </tr>`).join('');
  return `${cab}
  ${tres(
    { r: `Total de entradas (${t.quantasEntradas})`, v: reais(t.entradas), s: `${reais(t.recebido)} já recebido` },
    { r: `Total de saídas (${t.quantasSaidas})`, v: reais(t.saidas), s: `${reais(t.pago)} já pago` },
    // não é o resultado (DRE): compra de mercadoria aqui é saída, lá vira custo do que foi vendido
    { r: 'Entradas menos saídas', v: reais(t.resultado), cls: t.resultado >= 0 ? 'verde' : 'barro', s: t.vencidas > 0 ? `${reais(t.vencidas)} vencido` : 'nada vencido' },
  )}
  <div class="cx tab" style="margin-top:12px"><table class="rel">
    <thead><tr><th>Data</th><th>Tipo</th><th>Categoria</th><th>Cliente / Fornecedor</th><th>Documento</th><th>Parcela</th><th>Situação</th><th class="d">Valor (R$)</th><th></th></tr></thead>
    <tbody>${linhas}</tbody></table></div>`;
}

function corpoAberto(d, mes, tipo) {
  const receber = tipo === 'receber';
  const t = d.total;
  if (!d.linhas.length && !d.atrasadasDeAntes.length) {
    return vazio(receber
      ? `Nada a receber com vencimento em ${esc(mes.rotulo)}.`
      : `Nada a pagar com vencimento em ${esc(mes.rotulo)}.`);
  }
  const tabela = (linhas, titulo) => !linhas.length ? '' : `
    <div class="grupo${titulo.includes('atrasad') ? ' barro' : ''}"><span>${titulo.includes('atrasad') ? ICONE.atencao + ' ' : ''}${titulo}</span>
      <span class="n">${reais(linhas.reduce((s, l) => s + l.aberto, 0))}</span></div>
    <table class="rel"><thead><tr><th>Vencimento</th><th>${receber ? 'Cliente' : 'Conta'}</th><th>${receber ? 'Venda' : 'Fornecedor'}</th><th>Parcela</th><th class="d">Valor</th><th class="d">Já ${receber ? 'recebido' : 'pago'}</th><th class="d">Em aberto</th><th></th></tr></thead>
    <tbody>${linhas.map((l) => `<tr>
      ${td('Vencimento', `${data(l.vencimento)}${l.vencida ? '<br><span class="barro" style="font-size:11.5px">vencida</span>' : ''}`)}
      ${td(receber ? 'Cliente' : 'Conta', receber ? (l.cliente ? esc(l.cliente) : '<span class="cinza">sem cliente</span>') : oQueE(l))}
      ${td(receber ? 'Venda' : 'Fornecedor', receber ? (l.venda ? `#${l.venda}` : '<span class="cinza">—</span>') : (l.fornecedor ? esc(l.fornecedor) : '<span class="cinza">—</span>'))}
      ${td('Parcela', l.parcela ?? '<span class="cinza">única</span>')}
      ${td('Valor', `<span class="n">${reais(l.valor)}</span>`, 'd')}
      ${td('Já pago', l.pago > 0 ? `<span class="n">${reais(l.pago)}</span>` : '<span class="cinza">—</span>', 'd')}
      ${td('Em aberto', `<b class="n${l.vencida ? ' barro' : ''}">${reais(l.aberto)}</b>`, 'd')}
      ${td('', receber ? `<a class="bt2" href="/receber/${esc(l.id)}">Receber</a> <a class="bt2" href="/faturas/${esc(l.id)}" title="A fatura com Pix, para mandar ao cliente">Fatura</a>` : `<a class="bt2" href="/pagar/${esc(l.id)}">Pagar</a>`, 'd')}
    </tr>`).join('')}</tbody></table>`;
  return `${tres(
    { r: `${receber ? 'A receber' : 'A pagar'} em ${esc(mes.curto)}`, v: reais(t.doMes), cls: receber ? 'verde' : '', s: `${t.contas} ${t.contas === 1 ? 'conta' : 'contas'}` },
    { r: 'Vencido no mês', v: reais(t.vencidoNoMes), s: t.vencidoNoMes > 0 ? 'já passou do dia' : 'em dia' },
    { r: 'Atrasado de meses anteriores', v: reais(t.atrasado), cls: t.atrasado > 0 ? 'barro' : '', s: `${d.atrasadasDeAntes.length} ${d.atrasadasDeAntes.length === 1 ? 'conta' : 'contas'}` },
  )}
  <div class="cx tab" style="margin-top:12px;padding-top:4px">
    ${tabela(d.linhas, `Vencem em ${esc(mes.rotulo)}`)}
    ${tabela(d.atrasadasDeAntes, 'Vencidas antes do mês, ainda em aberto')}
  </div>`;
}

function corpoExtrato(d, mes) {
  const t = d.total;
  if (!d.linhas.length) return vazio(`Nenhum dinheiro entrou ou saiu em ${esc(mes.rotulo)}. O extrato mostra só o que foi pago ou recebido de verdade.`);
  return `${tres(
    { r: 'Entrou', v: reais(t.entrou), s: `${t.movimentos} movimentos` },
    { r: 'Saiu', v: reais(t.saiu) },
    { r: 'Saldo no fim do mês', v: reais(t.fechamento), cls: t.fechamento >= 0 ? 'verde' : 'barro', s: `começou com ${reais(d.abertura)} + entrou − saiu` },
  )}
  <div class="cx tab" style="margin-top:12px"><table class="rel">
    <thead><tr><th>Data</th><th>Histórico</th><th>Quem</th><th class="d">Entrada</th><th class="d">Saída</th><th class="d">Saldo</th></tr></thead>
    <tbody>${d.linhas.map((l) => `<tr>
      ${td('Data', data(l.quando))}
      ${td('Histórico', oQueE(l))}
      ${td('Quem', l.quem ? esc(l.quem) : '<span class="cinza">—</span>')}
      ${td('Entrada', l.tipo === 'entrada' ? `<span class="n verde">${reais(l.pago)}</span>` : '<span class="cinza">—</span>', 'd')}
      ${td('Saída', l.tipo === 'saida' ? `<span class="n" style="color:#2A78D6">${reais(l.pago)}</span>` : '<span class="cinza">—</span>', 'd')}
      ${td('Saldo', `<b class="n${l.saldo < 0 ? ' barro' : ''}">${reais(l.saldo)}</b>`, 'd')}
    </tr>`).join('')}</tbody></table></div>`;
}

function corpoLivro(d, mes) {
  const t = d.total;
  if (!d.dias.length) return vazio(`Nada movimentado em ${esc(mes.rotulo)}.`);
  return `${tres(
    { r: 'Entradas do mês', v: reais(t.entrou) },
    { r: 'Saídas do mês', v: reais(t.saiu) },
    { r: 'Saldo final', v: reais(t.fechamento), cls: t.fechamento >= 0 ? 'verde' : 'barro', s: `começou com ${reais(d.abertura)} + entrou − saiu` },
  )}
  <div class="cx tab" style="margin-top:12px">
    <div class="dica" style="margin-bottom:8px">Um dia por linha, como o contador pede. O detalhe de cada lançamento está no <a href="/financeiro/extrato?m=${mes.chave}">extrato</a>.</div>
    <table class="rel"><thead><tr><th>Dia</th><th class="d">Movimentos</th><th class="d">Entradas</th><th class="d">Saídas</th><th class="d">Saldo do dia</th><th class="d">Saldo acumulado</th></tr></thead>
    <tbody>${d.dias.map((x) => `<tr>
      ${td('Dia', data(x.dia))}
      ${td('Movimentos', `<span class="n">${x.movimentos}</span>`, 'd')}
      ${td('Entradas', x.entradas ? `<span class="n verde">${reais(x.entradas)}</span>` : '<span class="cinza">—</span>', 'd')}
      ${td('Saídas', x.saidas ? `<span class="n" style="color:#2A78D6">${reais(x.saidas)}</span>` : '<span class="cinza">—</span>', 'd')}
      ${td('Saldo do dia', `<span class="n">${reais(Math.round((x.entradas - x.saidas) * 100) / 100)}</span>`, 'd')}
      ${td('Saldo acumulado', `<b class="n${x.saldo < 0 ? ' barro' : ''}">${reais(x.saldo)}</b>`, 'd')}
    </tr>`).join('')}</tbody></table></div>`;
}

// ---------------------------------------------------------- fluxo de caixa

const azul = (v) => `<span class="n" style="color:var(--sai)">${v}</span>`;
const dias = (n) => `${n} ${n === 1 ? 'dia' : 'dias'}`;
const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
const MES3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
/** '2026-09' → 'set/2026'. Ninguém lê mês em ISO. */
const mesBR = (m) => `${MES3[Number(String(m).slice(5, 7)) - 1] ?? '?'}/${String(m).slice(0, 4)}`;

/**
 * O caixa de HOJE: com quanto o dia abriu, o que já bateu na conta, o que
 * ainda vence e com quanto fecha. É a pergunta da manhã — dá para pagar isto
 * agora? — e nenhum fechamento mensal responde.
 */
function fitaDeHoje(d) {
  const p = d.posicao;
  if (!d.saldoConhecido) {
    return `<div class="cx"><div class="vazio">
      <b>Falta dizer quanto você tem em caixa.</b><br>
      Sem isso o sistema sabe o que entra e o que sai, mas não de quanto parte — e um saldo projetado a partir do zero não serve para decidir nada.
      Mande <code class="cmd">meu caixa tem 5000</code> no WhatsApp e esta tela passa a valer.
    </div></div>`;
  }
  const celula = (r, v, cls, s, chave) =>
    `<div${chave ? ' class="chave"' : ''}><div class="r">${r}</div><div class="v n ${cls ?? ''}${chave ? ' forte' : ''}">${v}</div><div class="s">${s ?? ''}</div></div>`;
  return `<div class="hoje">
    <div class="topo2"><h2>Caixa de hoje · ${data(p.hoje)}</h2>
      <span class="dica">${p.movimentos.length} ${p.movimentos.length === 1 ? 'movimento' : 'movimentos'} no dia</span></div>
    <div class="fita">
      ${celula('Abriu o dia com', reais(p.abertura), p.abertura < 0 ? 'barro' : '')}
      ${celula('Entrou hoje', p.entrou ? reais(p.entrou) : '—', p.entrou ? 'verde' : 'cinza')}
      ${celula('Saiu hoje', p.saiu ? `− ${reais(p.saiu)}` : '—', p.saiu ? '' : 'cinza', '', false)}
      ${celula('Você tem agora', reais(p.saldoAgora), p.saldoAgora < 0 ? 'barro' : 'verde', 'dinheiro disponível', true)}
      ${celula('Ainda vence hoje', `${p.aindaEntra ? `+${reais(p.aindaEntra)}` : '—'} / ${p.aindaSai ? `−${reais(p.aindaSai)}` : '—'}`, 'cinza', p.atrasadoSai ? `a receber / a pagar (${reais(p.atrasadoSai)} já vencido)` : 'a receber / a pagar')}
      ${celula('Fecha o dia com', reais(p.fechamento), p.fechamento < 0 ? 'barro' : '', p.fechamento < 0 ? 'não fecha sem entrar dinheiro' : 'se todos cumprirem', true)}
    </div>
  </div>`;
}

/** Os números que dizem se o caixa aguenta. */
function indicadores(d, rotuloHorizonte) {
  const i = d.indicadores;
  const apertou = i.piorSaldo < 0;
  const caixa = (cls, r, v, s) => `<div class="b${cls}"><div class="r">${r}</div><div class="v n">${v}</div><div class="s">${s}</div></div>`;
  const folego = caixa(i.folego !== null && i.folego < 15 ? ' alerta' : '', 'Fôlego de caixa',
    i.folego === null ? '—' : dias(i.folego),
    i.folego === null ? 'precisa de 3 semanas de histórico e saldo positivo' : 'quanto o caixa aguenta se não entrar mais nada');
  const atrasado = caixa('', 'Atrasado a receber', reais(d.vencidoAReceber),
    d.vencidoAReceber === 0 ? 'ninguém devendo vencido'
      : i.cobrancaResolve ? `${ICONE.ok} cobrar isto resolve o aperto` : 'fora da projeção: já venceu e não entrou');
  // No horizonte "hoje" o pior saldo e o resultado do dia já estão na fita de
  // cima. Repetir número não informa, só ocupa tela.
  if (d.horizonte === 'hoje') return `<div class="ind" style="grid-template-columns:repeat(2,minmax(0,1fr))">${folego}${atrasado}</div>`;
  return `<div class="ind">
    ${caixa(i.folego !== null && i.folego < 15 ? ' alerta' : '', 'Fôlego de caixa',
      i.folego === null ? '—' : dias(i.folego),
      i.folego === null ? 'precisa de 3 semanas de histórico e saldo positivo' : 'quanto o caixa aguenta se não entrar mais nada')}
    ${caixa(apertou ? ' alerta' : '', `Pior saldo ${esc(rotuloHorizonte)}`,
      reais(i.piorSaldo),
      i.piorQuando ? `no dia ${ddmm(i.piorQuando)}` : 'sem movimento previsto')}
    ${apertou
      ? caixa(' alerta', 'Falta para não furar', reais(i.falta),
        `${ICONE.atencao} é o que precisa entrar antes de ${ddmm(i.piorQuando)}`)
      // sem aperto, repetir o pior saldo ao lado dele não diz nada: o que
      // falta saber é se o período sozinho gera ou consome dinheiro
      : caixa('', 'Resultado do período', `<span class="${i.entra - i.sai < 0 ? 'barro' : 'verde'}">${reais(cent(i.entra - i.sai))}</span>`,
        i.entra - i.sai >= 0 ? `entra ${reais0(i.entra)}, sai ${reais0(i.sai)}` : `sai ${reais0(i.sai)} contra ${reais0(i.entra)} entrando`)}
    ${atrasado}
  </div>`;
}

/** A linha do saldo projetado: um traço que cruza o zero é o alerta inteiro. */
function linhaDoSaldo(pontos) {
  if (pontos.length < 2) return '';
  const L = 60, R = 8, T = 10, B = 18, A = 320, H = 120;
  const vals = pontos.map((p) => p.saldo);
  const alto = Math.max(0, ...vals), baixo = Math.min(0, ...vals);
  const faixa = alto - baixo || 1;
  const x = (i) => L + (i / (pontos.length - 1)) * (A - L - R);
  const y = (v) => T + (1 - (v - baixo) / faixa) * (H - T - B);
  const d = pontos.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.saldo).toFixed(1)}`).join(' ');
  const area = `${d} L${x(pontos.length - 1).toFixed(1)} ${y(0).toFixed(1)} L${x(0).toFixed(1)} ${y(0).toFixed(1)} Z`;
  const negativo = vals.some((v) => v < 0);
  const zero = y(0).toFixed(1);
  return `<div class="linhasaldo"><svg viewBox="0 0 ${A} ${H}" preserveAspectRatio="none" role="img"
    aria-label="Saldo projetado de ${reais(vals[0])} a ${reais(vals[vals.length - 1])}, menor valor ${reais(Math.min(...vals))}">
    <path d="${area}" fill="${negativo ? 'rgba(194,65,12,.08)' : 'rgba(15,122,87,.08)'}"/>
    <line x1="${L}" x2="${A - R}" y1="${zero}" y2="${zero}" stroke="#C9CED4" stroke-width="1" stroke-dasharray="3 3"/>
    <path d="${d}" fill="none" stroke="${negativo ? 'var(--barro)' : 'var(--entra)'}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    <text x="4" y="${(T + 4).toFixed(1)}" font-size="9" fill="#8A9199">${esc(reais0(alto))}</text>
    <text x="4" y="${(H - B + 4).toFixed(1)}" font-size="9" fill="#8A9199">${esc(reais0(baixo))}</text>
    <text x="${L}" y="${H - 4}" font-size="9" fill="#8A9199">${ddmm(pontos[0].dia ?? pontos[0].inicio)}</text>
    <text x="${A - R}" y="${H - 4}" font-size="9" fill="#8A9199" text-anchor="end">${ddmm(pontos[pontos.length - 1].dia ?? pontos[pontos.length - 1].inicio)}</text>
  </svg></div>`;
}

/** Os movimentos de hoje e o que ainda vence hoje — a aba "Hoje". */
function corpoHorizonteHoje(d) {
  const p = d.posicao;
  // realizado mostra o que foi pago; pendente mostra o que falta pagar
  const tabela = (linhas, titulo, vazioTxt, campo) => `
    <div class="cx tab" style="margin-top:12px">
      <h2>${titulo}</h2>
      ${!linhas.length ? `<div class="dica" style="margin-top:8px">${vazioTxt}</div>` : `
      <table class="rel" style="margin-top:10px"><thead><tr><th>O que é</th><th>Quem</th><th>Documento</th><th class="d">Valor</th><th class="d">Situação</th></tr></thead>
      <tbody>${linhas.map((l) => `<tr>
        ${td('O que é', oQueE(l))}
        ${td('Quem', l.quem ? esc(l.quem) : '<span class="cinza">—</span>')}
        ${td('Documento', l.venda ? `venda #${l.venda}` : '<span class="cinza">—</span>')}
        ${td('Valor', l.tipo === 'entrada'
          ? `<b class="n verde">+ ${reais(l[campo])}</b>`
          : `<b>${azul(`− ${reais(l[campo])}`)}</b>`, 'd')}
        ${td('Situação', situacao(l), 'd')}
      </tr>`).join('')}</tbody></table>`}
    </div>`;
  return `${tabela(p.movimentos, 'Já bateu no caixa hoje', 'Nenhum dinheiro entrou ou saiu hoje até agora.', 'pago')}
  ${tabela(p.venceHoje, p.atrasadoSai ? 'Ainda vence hoje (e o que já venceu a pagar)' : 'Ainda vence hoje','Nada vencendo hoje. O próximo compromisso está no horizonte de 7 dias.', 'aberto')}
  <div class="dica" style="padding:0 2px">Baixou uma conta? Mande no WhatsApp — <code class="cmd">paguei a conta de luz</code>, <code class="cmd">recebi 500 do João</code> — e esta tela muda na hora.</div>`;
}

/** Dia a dia com saldo corrente: 7, 30 ou 90 dias. */
function corpoHorizonteDiario(d, rotulo) {
  const j = d.diario;
  const linhas = j.comMovimento.length ? j.comMovimento : j.linhas.slice(0, 1);
  return `<div class="cx tab" style="margin-top:12px">
    <div class="cabeca"><div>
      <h2>Dia a dia · ${esc(rotulo)}</h2>
      <div class="dica">Só os dias com movimento marcado. Entre eles o saldo não muda — venda que ainda não aconteceu não entra na conta.</div>
    </div></div>
    ${linhaDoSaldo(j.linhas)}
    <table class="rel" style="margin-top:12px"><thead><tr><th>Dia</th><th class="d">Entra</th><th class="d">Sai</th><th class="d">Saldo no fim do dia</th></tr></thead>
    <tbody>${linhas.map((l) => `<tr class="${l.negativo ? 'neg' : ''}${l.hoje ? ' hj' : ''}">
      ${td('Dia', `${data(l.dia)}${l.hoje ? ' <span class="selo2 hoje">hoje</span>' : ''}`)}
      ${td('Entra', l.entradas ? `<span class="n verde">${reais(l.entradas)}</span>` : '<span class="cinza">—</span>', 'd')}
      ${td('Sai', l.saidas ? azul(reais(l.saidas)) : '<span class="cinza">—</span>', 'd')}
      ${td('Saldo', `<b class="n${l.negativo ? ' barro' : ''}">${reais(l.saldo)}</b>${l.negativo ? ` ${ICONE.atencao}` : ''}`, 'd')}
    </tr>`).join('')}</tbody>
    <tfoot><tr>${td('Total', `<b>No período</b>`)}${td('Entra', `<b class="n verde">${reais(j.entraTotal)}</b>`, 'd')}${td('Sai', `<b>${azul(reais(j.saiTotal))}</b>`, 'd')}${td('Saldo', `<b class="n${j.fim < 0 ? ' barro' : ''}">${reais(j.fim)}</b>`, 'd')}</tr></tfoot>
    </table>
    ${j.atrasadoAPagar > 0 ? `<div class="dica" style="margin-top:10px">${ICONE.atencao} ${reais(j.atrasadoAPagar)} de contas já vencidas entraram no dia de hoje: a dívida não some porque passou do prazo.</div>` : ''}
  </div>`;
}

/** As 12 semanas — o mesmo cálculo do painel. */
function corpoHorizonteSemanas(d) {
  const semanas = (d.projecao?.semanas ?? []).slice(0, 12);
  return `<div class="cx tab" style="margin-top:12px">
    <h2>Semana a semana · 12 semanas</h2>
    <div class="dica">O mesmo cálculo que o painel usa em "Daqui pra frente". A semana começa na segunda.</div>
    ${linhaDoSaldo(semanas.map((s) => ({ dia: s.inicio, saldo: s.saldo })))}
    <table class="rel" style="margin-top:12px"><thead><tr><th>Semana</th><th class="d">Entra</th><th class="d">Sai</th><th class="d">Saldo no fim</th></tr></thead>
    <tbody>${semanas.map((s) => `<tr class="${s.negativo ? 'neg' : ''}${s.atual ? ' hj' : ''}">
      ${td('Semana', `${ddmm(s.inicio)} a ${ddmm(s.fim)}${s.atual ? ' <span class="selo2 hoje">esta semana</span>' : ''}`)}
      ${td('Entra', s.entradas ? `<span class="n verde">${reais(s.entradas)}</span>` : '<span class="cinza">—</span>', 'd')}
      ${td('Sai', s.saidas ? azul(reais(s.saidas)) : '<span class="cinza">—</span>', 'd')}
      ${td('Saldo', `<b class="n${s.saldo < 0 ? ' barro' : ''}">${reais(s.saldo)}</b>`, 'd')}
    </tr>`).join('')}</tbody></table>
  </div>`;
}

function corpoFluxo(d, mes) {
  const rotulo = Object.fromEntries(HORIZONTES.map(([k, n]) => [k, n]))[d.horizonte] ?? '30 dias';
  const abas = `<nav class="horiz" aria-label="Horizonte">${HORIZONTES.map(([k, n]) =>
    `<a href="/financeiro/fluxo?m=${mes.chave}&h=${k}"${k === d.horizonte ? ' class="on" aria-current="page"' : ''}>${n}</a>`).join('')}</nav>`;
  const corpo = d.horizonte === 'hoje' ? corpoHorizonteHoje(d)
    : d.horizonte === 'semanas' ? corpoHorizonteSemanas(d)
      : corpoHorizonteDiario(d, rotulo);
  const realizado = d.realizado.slice(-6);
  const maiorMes = Math.max(1, ...realizado.flatMap((m) => [m.entrou, m.saiu]));
  const barra = (v) => Math.max(2, Math.round((Math.abs(v) / maiorMes) * 100));
  return `${fitaDeHoje(d)}
  <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:6px">
    <div><b style="font-size:13.5px">Daqui pra frente</b> <span class="dica">· só o que já está marcado para entrar e sair</span></div>
    ${abas}
  </div>
  ${d.saldoConhecido ? indicadores(d, rotulo === 'Hoje' ? 'hoje' : `em ${rotulo}`) : ''}
  ${corpo}
  <div class="cx" style="margin-top:12px">
    <h2>Como foi de verdade, mês a mês</h2>
    <div class="dica">O que entrou e saiu do caixa nos últimos 6 meses — sem previsão, só o realizado.</div>
    <table class="rel" style="margin-top:10px"><thead><tr><th>Mês</th><th class="d">Entrou</th><th class="d">Saiu</th><th class="d">Resultado</th><th>Proporção</th></tr></thead>
    <tbody>${realizado.map((m) => `<tr>
      ${td('Mês', esc(mesBR(m.mes)))}
      ${td('Entrou', `<span class="n verde">${reais(m.entrou)}</span>`, 'd')}
      ${td('Saiu', azul(reais(m.saiu)), 'd')}
      ${td('Resultado', `<b class="n${m.resultado < 0 ? ' barro' : ''}">${reais(m.resultado)}</b>`, 'd')}
      ${td('Proporção', `<span style="display:inline-block;height:8px;width:${barra(m.entrou)}%;background:var(--entra);border-radius:2px"></span>
        <span style="display:inline-block;height:8px;width:${barra(m.saiu)}%;background:var(--sai);border-radius:2px;margin-left:3px"></span>`)}
    </tr>`).join('') || '<tr><td colspan="5" class="cinza">Nada movimentado ainda.</td></tr>'}</tbody></table>
  </div>`;
}

export function paginaFinanceiro({ dono, aba, mes, dados, filtro = {}, plano = null, nonce = null, aviso = null }) {
  const corpo = {
    contas: () => corpoContas(dados, mes, filtro),
    pagar: () => corpoAberto(dados, mes, 'pagar'),
    receber: () => corpoAberto(dados, mes, 'receber'),
    fluxo: () => corpoFluxo(dados, mes),
    extrato: () => corpoExtrato(dados, mes),
    livro: () => corpoLivro(dados, mes),
  }[aba]();
  // o fluxo carrega o horizonte escolhido para a planilha e para o mês vizinho
  const extra = aba === 'fluxo' && dados?.horizonte ? `&h=${dados.horizonte}` : '';
  const planilha = !plano || pode(plano, 'planilha')
    ? `<a class="bt2" href="/financeiro/${aba}.xlsx?m=${mes.chave}${extra}">Baixar Excel</a><a class="bt2" href="/financeiro/${aba}.csv?m=${mes.chave}${extra}" title="Para levar os dados a outro sistema">CSV</a>`
    : '<a class="bt2" href="/planos" title="Planilha no +Empresa Plus">🔒 Planilha</a>';
  const html = `${topo(dono, 'financeiro', '', plano)}
<style>${ESTILO_FIN}</style>
<main class="env">
  <div class="secao" style="margin-top:0">
    <div><h1>Financeiro <span style="font-weight:500;color:var(--fraco)">· ${aba === 'fluxo' ? 'fluxo de caixa' : esc(mes.rotulo)}</span></h1>
      <div class="dica">${aba === 'fluxo'
    ? 'Onde o dinheiro está hoje e para onde vai. Ancorado na data de hoje, não no mês.'
    : 'Tudo que entra e sai, mês a mês. Os lançamentos vêm do WhatsApp.'}</div></div>
    <div class="acoesrel">${aba === 'fluxo' ? '' : navegadorDeMes(aba, mes)}${planilha}</div>
  </div>
  ${aviso ? `<div class="resultado ok" role="status" style="border-radius:11px;padding:14px 18px;font-size:13.5px;background:var(--entra-fundo);border:1px solid #CFE6DC;color:var(--entra-forte)">${esc(aviso)}</div>` : ''}
  <nav class="fintabs" aria-label="Financeiro">
    ${ABAS.map(([k, n]) => `<a href="/financeiro/${k}?m=${mes.chave}"${k === aba ? ' class="on" aria-current="page"' : ''}>${n}</a>`).join('')}
  </nav>
  ${corpo}
</main>
<footer class="pe"><span>Os números vêm do que você registrou no WhatsApp.</span><span style="display:flex;gap:14px;flex-wrap:wrap"><a href="/exportar">Exportar meus dados</a><a href="/termos">Termos</a><a href="/privacidade">Privacidade</a><a href="/sair?tudo=1">Sair de todos os aparelhos</a></span></footer>`;
  return moldura(`Financeiro · ${dono.negocio ?? dono.nome}`, html, nonce, SCRIPT);
}

/** CSV de cada aba, no formato que o Excel brasileiro abre direito. */
/**
 * A tabela de cada aba do Financeiro, com o tipo de cada coluna. Dela saem o
 * CSV e o Excel (planilha.js).
 */
export function tabelaDoFinanceiro(aba, d, mes) {
  let colunas, linhas, titulo = ABAS.find(([k]) => k === aba)?.[1] ?? 'Contas';
  switch (aba) {
    case 'pagar':
    case 'receber':
      colunas = [col('Vencimento', 'd'), col('O que é'), col('Cliente/Fornecedor'), col('Parcela'), col('Valor', 'r', true), col('Já pago', 'r', true), col('Em aberto', 'r', true), col('Situação')];
      linhas = [...d.linhas, ...d.atrasadasDeAntes].map((l) => [l.vencimento, l.descricao ?? l.categoria, l.quem ?? '', l.parcela ?? 'única', l.valor, l.pago, l.aberto, l.vencida ? 'vencida' : 'em aberto']);
      break;
    case 'extrato':
      colunas = [col('Data', 'd'), col('Tipo'), col('Histórico'), col('Quem'), col('Entrada', 'r', true), col('Saída', 'r', true), col('Saldo', 'r')];
      linhas = d.linhas.map((l) => [l.quando, l.tipo, l.descricao ?? l.categoria, l.quem ?? '', l.tipo === 'entrada' ? l.pago : '', l.tipo === 'saida' ? l.pago : '', l.saldo]);
      break;
    case 'livro':
      colunas = [col('Dia', 'd'), col('Movimentos', 'n', true), col('Entradas', 'r', true), col('Saídas', 'r', true), col('Saldo do dia', 'r', true), col('Saldo acumulado', 'r')];
      linhas = d.dias.map((x) => [x.dia, x.movimentos, x.entradas, x.saidas, Math.round((x.entradas - x.saidas) * 100) / 100, x.saldo]);
      break;
    case 'fluxo':
      if (d.horizonte === 'semanas') {
        titulo = 'Fluxo de caixa por semana';
        colunas = [col('Semana', 'd'), col('Entra', 'r', true), col('Sai', 'r', true), col('Saldo no fim', 'r')];
        linhas = (d.projecao?.semanas ?? []).map((s) => [s.inicio, s.entradas, s.saidas, s.saldo]);
      } else if (d.horizonte === 'hoje') {
        titulo = 'Fluxo de caixa de hoje';
        colunas = [col('Data', 'd'), col('Situação'), col('Tipo'), col('O que é'), col('Quem'), col('Valor', 'r')];
        linhas = [
          ...d.posicao.movimentos.map((l) => [l.quando, 'realizado', l.tipo, l.descricao ?? l.categoria, l.quem ?? '', l.pago]),
          ...d.posicao.venceHoje.map((l) => [l.vencimento, 'em aberto', l.tipo, l.descricao ?? l.categoria, l.quem ?? '', l.aberto]),
        ];
      } else {
        titulo = 'Fluxo de caixa por dia';
        colunas = [col('Dia', 'd'), col('Entra', 'r', true), col('Sai', 'r', true), col('Saldo no fim do dia', 'r')];
        linhas = (d.diario?.linhas ?? []).map((l) => [l.dia, l.entradas, l.saidas, l.saldo]);
      }
      break;
    default:
      colunas = [col('Data', 'd'), col('Tipo'), col('O que é'), col('Categoria'), col('Cliente/Fornecedor'), col('Documento'), col('Parcela'), col('Situação'), col('Valor', 'r', true), col('Já pago', 'r', true), col('Em aberto', 'r', true)];
      linhas = d.linhas.map((l) => [l.vencimento, l.tipo, l.descricao ?? '', l.categoria, l.quem ?? '', l.venda ? `venda ${l.venda}` : '', l.parcela ?? 'única', l.aberto <= 0 ? 'pago' : l.vencida ? 'vencida' : 'em aberto', l.valor, l.pago, l.aberto]);
  }
  return { titulo: `Financeiro · ${titulo}`, subtitulo: mes?.rotulo ? `Mês: ${mes.rotulo}` : null, colunas, linhas };
}

export function csvDoFinanceiro(aba, d, mes) {
  return csvDaTabela(tabelaDoFinanceiro(aba, d, mes));
}
