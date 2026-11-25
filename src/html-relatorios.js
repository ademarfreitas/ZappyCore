/**
 * Os relatórios no site. Mesmos dados de `relatorios.js`, mesma moldura e
 * mesma paleta do painel.
 *
 * Cada relatório tem:
 *   · números de resumo no topo — a resposta antes da lista
 *   · a tabela completa (no celular, cada linha vira um cartão)
 *   · "Baixar Excel": .xlsx com os dados e o logo da empresa (planilha.js);
 *     o CSV continua ao lado, para levar os dados a outro sistema
 *     (ponto e vírgula, vírgula decimal, BOM) — para mandar ao contador
 */
import { esc, moldura, topo, SCRIPT, ICONE } from './html.js';
import { RELATORIOS, FAIXAS, IDADES } from './relatorios.js';
import { pode, planoQueTem, RECURSOS } from './planos.js';
import { textoCobranca } from './negocio.js';
import { blocoImportar, caixaDoResultado, ESTILO_IMPORTAR, SCRIPT_IMPORTAR } from './html-importar.js';
import { blocoCadastro, ESTILO_CADASTRO, SCRIPT_CIDADES } from './html-cadastro.js';
import { col, csvDaTabela } from './planilha.js';
import { blocoVenda, ESTILO_LANCAR, SCRIPT_VENDA } from './html-lancar.js';

const RECURSO_DO_RELATORIO = { clientes: 'relatorio_clientes', inadimplentes: 'inadimplencia', estoque: 'estoque', dre: 'comparativo', abc: 'comparativo', margem: 'comparativo', categorias: 'comparativo' };

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const reais0 = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
const qtd = (v) => Number(v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const data = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
const ddmm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
const dias = (d) => `${d} ${d === 1 ? 'dia' : 'dias'}`;
const td = (rot, v, cls = '') => `<td data-r="${esc(rot)}"${cls ? ` class="${cls}"` : ''}>${v}</td>`;

const PERIODOS = [['hoje', 'Hoje'], ['semana', '7 dias'], ['mes', 'Este mês'], ['mes-anterior', 'Mês passado'], ['ano', 'Este ano']];

function tile(rot, val, sub = '', cls = '') {
  return `<div class="tile"><div class="rot">${rot}</div><div class="val n ${cls}">${val}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
}

function cabecalho(qual, dados, codigo, plano = null, ativo = 'relatorios') {
  const r = RELATORIOS[qual];
  const volta = ativo === 'relatorios' ? '<a class="volta" href="/relatorios">← todos os relatórios</a>' : '';
  const periodo = r.periodo
    ? `<nav class="periodo" aria-label="Período">${PERIODOS.map(([c, rot]) =>
      `<a href="/relatorios/${qual}?p=${c}"${c === codigo ? ' class="on" aria-current="page"' : ''}>${rot}</a>`).join('')}</nav>`
    : '';
  return `${volta}
  <div class="secao" style="margin-top:4px">
    <div><h1>${r.titulo}${r.periodo ? ` <span style="font-weight:500;color:var(--fraco)">· ${esc(dados.periodo.rotulo)}</span>` : ''}</h1><div class="dica">${r.frase}</div></div>
    <div class="acoesrel">${periodo}${!plano || pode(plano, 'planilha')
    ? `<a class="bt2" href="/relatorios/${qual}.xlsx${r.periodo ? `?p=${codigo}` : ''}">Baixar Excel</a><a class="bt2" href="/relatorios/${qual}.csv${r.periodo ? `?p=${codigo}` : ''}" title="Para levar os dados a outro sistema">CSV</a>`
    : '<a class="bt2" href="/planos" title="Planilha no +Empresa Plus">🔒 Planilha</a>'}</div>
  </div>`;
}

const vazio = (txt) => `<div class="cx"><div class="vazio">${txt}</div></div>`;

// ------------------------------------------------------------------ corpos

function corpoClientes(d) {
  const t = d.total;
  if (!d.linhas.length) return vazio('Nenhum cliente ainda. Cadastre no botão acima ou, no WhatsApp: <code class="cmd">vendi 500 pro João</code>.');
  const linhas = d.linhas.map((c) => `<tr>
    ${td('Cliente', c.id ? `<a class="nome-cli" href="/clientes/${esc(c.id)}" title="Abrir a ficha de ${esc(c.nome)}">${esc(c.nome)}</a>` : `<b>${esc(c.nome)}</b>`)}
    ${td('No período', `<span class="n">${reais(c.noPeriodo)}</span>`, 'd')}
    ${td('Fatia', `<span class="n">${String(c.fatia).replace('.', ',')}%</span>`, 'd')}
    ${td('Compras', `<span class="n">${c.comprasPeriodo}</span> <span class="cinza">de ${c.compras}</span>`, 'd')}
    ${td('Valor médio', `<span class="n">${reais(c.ticket)}</span>`, 'd')}
    ${td('Última compra', data(c.ultima), 'd')}
    ${td('A receber', c.aberto > 0 ? `<span class="n">${reais(c.aberto)}</span>` : '<span class="cinza">—</span>', 'd')}
    ${td('Em atraso', c.vencido > 0 ? `<span class="n barro">${reais(c.vencido)}</span><br><span class="cinza" style="font-size:11.5px">${dias(c.diasAtraso)}</span>` : '<span class="cinza">—</span>', 'd')}
    ${td('Como paga', !c.compras && !c.aberto ? '<span class="selo neutro">sem compras ainda</span>' : `<span class="selo ${{ parado: 'alto', atrasa: 'alto', folgado: 'med', emdia: 'bom', novo: 'neutro' }[c.risco.nivel]}">${{ parado: 'parou de pagar', atrasa: 'atrasa sempre', folgado: 'atrasa um pouco', emdia: 'paga em dia', novo: 'sem histórico' }[c.risco.nivel]}</span>`)}
  </tr>`).join('');
  return `<style>.nome-cli{font-weight:600;color:var(--tinta);text-decoration:underline;text-decoration-color:var(--borda);text-underline-offset:3px}.nome-cli:hover{color:var(--marinho-3);text-decoration-color:currentColor}</style>
  <div class="tiles">
    ${tile('Clientes', t.clientes, `${t.compraramNoPeriodo} compraram em ${esc(d.periodo.rotulo)}`)}
    ${tile('Faturamento com clientes', reais0(t.faturamento), 'vendas com nome de cliente')}
    ${tile('A receber', reais0(t.aberto))}
    ${tile('Em atraso', reais0(t.vencido), t.vencido > 0 ? '<a href="/relatorios/inadimplentes">ver inadimplentes →</a>' : 'ninguém atrasado', t.vencido > 0 ? 'barro' : '')}
  </div>
  <div class="cx tab"><table class="rel"><thead><tr><th>Cliente</th><th class="d">No período</th><th class="d">Fatia</th><th class="d">Compras</th><th class="d">Valor médio</th><th class="d">Última compra</th><th class="d">A receber</th><th class="d">Em atraso</th><th>Como paga</th></tr></thead>
  <tbody>${linhas}</tbody></table></div>`;
}

/** A nota da venda: a situação (com link), ou o botão de emitir. */
function celulaDaNota(v, d) {
  const n = d.notas?.[v.id];
  if (n) {
    const rot = { autorizada: `nº ${esc(n.numero ?? '')}`, processando: 'processando', rascunho: 'em digitação', rejeitada: 'rejeitada', cancelada: 'cancelada', denegada: 'denegada' }[n.status] ?? n.status;
    const cls = { autorizada: 'bom', rejeitada: 'alto', denegada: 'alto', processando: 'med' }[n.status] ?? 'neutro';
    return `<a href="/fiscal/notas/${esc(n.id)}"><span class="selo ${cls}">${rot}</span></a>`;
  }
  if (!d.fiscal.emitir) return '<span class="cinza">—</span>';
  return `<form method="post" action="/fiscal/venda/${esc(v.id)}" style="margin:0"><input type="hidden" name="form" value="${esc(d.fiscal.form)}"><button class="bt3" type="submit" style="min-height:30px;padding:0 10px;font-size:12px">Emitir nota</button></form>`;
}

function corpoVendas(d, soProprias = false) {
  const t = d.total;
  if (!t.vendas) return vazio(`Nenhuma venda ${soProprias ? 'sua ' : ''}em ${esc(d.periodo.rotulo)}.`);
  const sit = { recebida: '<span class="selo bom">recebida</span>', parcial: '<span class="selo med">parcial</span>', 'em aberto': '<span class="selo med">em aberto</span>',
    'no cartão': '<span class="selo bom" title="Paga no cartão: falta a operadora depositar">no cartão</span>',
    devolvida: '<span class="selo med">devolvida</span>' };
  const linhas = d.linhas.map((v) => `<tr>
    ${td('Venda', `<span class="n">#${v.numero}</span>`)}
    ${td('Data', data(v.data))}
    ${td('Cliente', v.cliente ? esc(v.cliente) : '<span class="cinza">balcão</span>')}
    ${td('Vendedor', v.vendedor ? esc(v.vendedor) : '<span class="cinza">—</span>')}
    ${td('Itens', v.itens ? esc(v.itens) : '<span class="cinza">—</span>')}
    ${td('Valor', `<b class="n">${reais(v.total)}</b>`, 'd')}
    ${td('Forma', esc(v.forma))}
    ${td('Situação', sit[v.situacao] + (v.situacao === 'parcial' ? ` <span class="cinza n" style="font-size:11.5px">falta ${reais(v.falta)}</span>` : ''))}
    ${d.fiscal ? td('Nota', celulaDaNota(v, d)) : ''}
  </tr>`).join('');
  const produtos = d.produtos.length ? `<div class="cx"><h2>Mais vendidos</h2>
    <table class="rel" style="margin-top:8px"><thead><tr><th>Produto</th><th class="d">Quantidade</th><th class="d">Total</th></tr></thead><tbody>
    ${d.produtos.map((p) => `<tr>${td('Produto', esc(p.nome))}${td('Quantidade', `<span class="n">${qtd(p.quantidade)}</span>`, 'd')}${td('Total', `<span class="n">${reais(p.total)}</span>`, 'd')}</tr>`).join('')}
    </tbody></table></div>` : '';
  // só aparece quando alguma venda tem vendedor: negócio de uma pessoa só não precisa
  const porVendedor = d.porVendedor?.some((x) => x.nome) ? `<div class="cx"><h2>Por vendedor</h2>
    <table class="rel" style="margin-top:8px"><thead><tr><th>Vendedor</th><th class="d">Vendas</th><th class="d">Valor médio</th><th class="d">Total</th><th class="d">Fatia</th></tr></thead><tbody>
    ${d.porVendedor.map((x) => `<tr>${td('Vendedor', x.nome ? `<b>${esc(x.nome)}</b>` : '<span class="cinza">sem vendedor</span>')}${td('Vendas', `<span class="n">${x.vendas}</span>`, 'd')}${td('Valor médio', `<span class="n">${reais(x.ticket)}</span>`, 'd')}${td('Total', `<span class="n">${reais(x.total)}</span>`, 'd')}${td('Fatia', `<span class="n">${x.fatia.toLocaleString('pt-BR')}%</span>`, 'd')}</tr>`).join('')}
    </tbody></table></div>` : '';
  return `${soProprias ? '<div class="dica" style="margin-bottom:10px">Só as vendas em que você é o vendedor.</div>' : ''}<div class="tiles">
    ${tile(soProprias ? 'Minhas vendas' : 'Vendas', t.vendas)}
    ${tile('Faturamento', reais0(t.faturamento))}
    ${tile('Valor médio', reais0(t.ticket), 'por venda')}
    ${tile('Já entrou', reais0(t.recebido), `falta entrar ${reais0(t.aReceber)}`, 'verde')}
  </div>
  <div class="cx tab"><table class="rel"><thead><tr><th>Venda</th><th>Data</th><th>Cliente</th><th>Vendedor</th><th>Itens</th><th class="d">Valor</th><th>Forma</th><th>Situação</th>${d.fiscal ? '<th>Nota</th>' : ''}</tr></thead>
  <tbody>${linhas}</tbody>
  <tfoot><tr>${td('', 'Total')}${td('', '')}${td('', '')}${td('', '')}${td('', '')}${td('Total', `<span class="n">${reais(t.faturamento)}</span>`, 'd')}${td('', '')}${td('', '')}</tr></tfoot></table></div>
  ${porVendedor}
  ${produtos}`;
}

function corpoContas(d, tipo) {
  const receber = tipo === 'receber';
  if (!d.linhas.length) return vazio(receber ? 'Nada a receber em aberto.' : 'Nenhuma conta a pagar em aberto. Contas com vencimento entram assim: <code class="cmd">tenho que pagar 1200 de aluguel dia 10</code>.');
  const grupos = FAIXAS.map(([k, rot]) => {
    const ls = d.linhas.filter((l) => l.faixa === k);
    if (!ls.length) return '';
    const linhas = ls.map((l) => `<tr>
      ${td('Vencimento', `${data(l.vencimento)}${l.diasAtraso > 0 ? `<br><span class="barro" style="font-size:11.5px">há ${dias(l.diasAtraso)}</span>` : ''}`)}
      ${receber
    ? td('Cliente', `${l.cliente ? esc(l.cliente) : '<span class="cinza">sem cliente</span>'}${l.venda ? ` <span class="cinza">· venda #${l.venda}</span>` : ''}`)
    : td('Conta', `${l.descricao ? `<b>${esc(l.descricao[0].toUpperCase() + l.descricao.slice(1))}</b> <span class="cinza">· ${esc(l.categoria)}</span>` : esc(l.categoria)}${l.fornecedor ? ` <span class="cinza">· ${esc(l.fornecedor)}</span>` : ''}`)}
      ${td('Parcela', l.parcela ?? '<span class="cinza">única</span>')}
      ${td('Valor', `<span class="n">${reais(l.valor)}</span>`, 'd')}
      ${td('Já pago', l.pago > 0 ? `<span class="n">${reais(l.pago)}</span>` : '<span class="cinza">—</span>', 'd')}
      ${td('Em aberto', `<b class="n${k === 'vencida' ? ' barro' : ''}">${reais(l.aberto)}</b>`, 'd')}
    </tr>`).join('');
    return `<div class="grupo${k === 'vencida' ? ' barro' : ''}"><span>${k === 'vencida' ? ICONE.atencao + ' ' : ''}${rot}</span><span class="n">${reais(d.porFaixa[k])}</span></div>
    <table class="rel"><thead><tr><th>Vencimento</th><th>${receber ? 'Cliente' : 'Conta'}</th><th>Parcela</th><th class="d">Valor</th><th class="d">Já pago</th><th class="d">Em aberto</th></tr></thead><tbody>${linhas}</tbody></table>`;
  }).join('');
  const f = d.porFaixa;
  return `<div class="tiles">
    ${tile(receber ? 'Total a receber' : 'Total a pagar', reais0(d.total.aberto), `${d.total.contas} ${d.total.contas === 1 ? 'conta' : 'contas'}`)}
    ${tile('Vencidas', reais0(f.vencida), receber && f.vencida > 0 ? '<a href="/relatorios/inadimplentes">por cliente →</a>' : '', f.vencida > 0 ? 'barro' : '')}
    ${tile('Até 7 dias', reais0(f.hoje + f['7dias']))}
    ${tile('De 8 a 30 dias', reais0(f['30dias']))}
    ${tile('Depois', reais0(f.depois))}
  </div>
  <div class="cx tab" style="padding-top:4px">${grupos}</div>`;
}

/** Cadastrar fornecedor pelo site: nome só, com token anti-CSRF. */
function formFornecedor(form) {
  if (!form) return '';
  return `<form class="cadf" method="post" action="/fornecedores">
    <input type="hidden" name="form" value="${esc(form)}">
    <label for="nomef">Cadastrar fornecedor</label>
    <div class="linha"><input id="nomef" name="nome" required maxlength="80" placeholder="Ex.: Distribuidora Silva" autocomplete="off">
    <button type="submit" class="bt2">Cadastrar</button></div>
  </form>`;
}

function corpoFornecedores(d, form, aviso) {
  const t = d.total;
  const cab = `${aviso ? `<div class="aviso" role="status" style="margin-bottom:12px">${esc(aviso)}</div>` : ''}${form ? formFornecedor(form) : ''}`;
  if (!d.linhas.length) {
    return cab + vazio('Nenhum fornecedor ainda. Cadastre acima, ou no WhatsApp: <code class="cmd">cadastrar fornecedor Distribuidora Silva</code>. ' +
      'Compra a prazo entra assim: <code class="cmd">comprei 2000 de mercadoria da Distribuidora Silva pra pagar dia 30</code>.');
  }
  const linhas = d.linhas.map((l) => `<tr>
    ${td('Fornecedor', `<b>${esc(l.nome)}</b>${l.cidade ? `<br><span class="cinza" style="font-size:12px">${esc(l.cidade)}${l.uf && l.uf !== 'EX' ? `/${esc(l.uf)}` : ''}</span>` : ''}`)}
    ${td('Você deve', l.aberto > 0 ? `<b class="n${l.vencido > 0 ? ' barro' : ''}">${reais(l.aberto)}</b>` : '<span class="cinza">nada</span>', 'd')}
    ${td('Vencido', l.vencido > 0 ? `<span class="n barro">${reais(l.vencido)}</span>` : '<span class="cinza">—</span>', 'd')}
    ${td('Vence primeiro', l.primeiro ? `${data(l.primeiro)}${l.contas > 1 ? ` <span class="cinza">· ${l.contas} contas</span>` : ''}` : '<span class="cinza">—</span>', 'd')}
    ${td('Comprado no período', l.comprado > 0 ? `<span class="n">${reais(l.comprado)}</span>` : '<span class="cinza">—</span>', 'd')}
    ${td('Pago no período', l.pago > 0 ? `<span class="n">${reais(l.pago)}</span>` : '<span class="cinza">—</span>', 'd')}
  </tr>`).join('');
  return `${cab}<div class="tiles">
    ${tile('Você deve', reais0(t.aberto), `a ${t.devendo} de ${t.fornecedores} ${t.fornecedores === 1 ? 'fornecedor' : 'fornecedores'}`)}
    ${tile('Vencido', reais0(t.vencido), t.vencido > 0 ? '<a href="/relatorios/pagar">ver contas →</a>' : 'nada vencido', t.vencido > 0 ? 'barro' : '')}
    ${tile('Comprado', reais0(t.comprado), esc(d.periodo.rotulo))}
    ${tile('Pago', reais0(t.pago), esc(d.periodo.rotulo))}
  </div>
  <div class="cx tab"><table class="rel"><thead><tr><th>Fornecedor</th><th class="d">Você deve</th><th class="d">Vencido</th><th class="d">Vence primeiro</th><th class="d">Comprado no período</th><th class="d">Pago no período</th></tr></thead>
  <tbody>${linhas}</tbody></table>
  ${d.semFornecedor.aberto > 0 ? `<div class="vazio" style="padding-top:10px">Contas a pagar sem fornecedor: <b class="n">${reais(d.semFornecedor.aberto)}</b> (${d.semFornecedor.contas} ${d.semFornecedor.contas === 1 ? 'conta' : 'contas'}) — <a href="/relatorios/pagar">ver</a>.</div>` : ''}
  </div>`;
}

/**
 * Mensagem de cobrança com todas as parcelas atrasadas do cliente.
 *
 * Monta os itens no formato de `textoCobranca` e delega: a cobrança que sai
 * daqui tem que ser a MESMA que sai do botão do painel. Eram duas redações
 * diferentes para a mesma dívida, e o cliente recebia uma ou outra conforme o
 * botão que o dono clicou.
 */
function cobranca(c, negocio) {
  return textoCobranca({
    cliente: c.nome,
    negocio,
    itens: c.contas.map((l) => ({
      valor: l.aberto,
      vencimento: l.vencimento,
      diasAtraso: l.diasAtraso ?? 0,
      oQueE: [l.venda ? `venda #${l.venda}` : null, l.parcela ? `parcela ${l.parcela}` : null]
        .filter(Boolean).join(' · ') || null,
    })),
  });
}

function corpoInadimplentes(d, dono) {
  const t = d.total;
  if (!d.clientes.length) return `<div class="calmo">${ICONE.ok}<span><b>Ninguém com conta atrasada.</b> Quem passar do vencimento aparece aqui, com cada parcela.</span></div>`;
  // uma cor só, do claro ao escuro: quanto mais escuro, mais velha a dívida (validada como escala ordinal)
  const CORES = { ate30: '#DB7F4E', ate60: '#C85A27', ate90: '#A83C0E', mais90: '#6E260A' };
  const barra = IDADES.filter(([k]) => d.idades[k] > 0)
    .map(([k]) => `<i style="width:${(d.idades[k] / t.vencido) * 100}%;background:${CORES[k]}"></i>`).join('');
  const leg = IDADES.map(([k, rot]) => `<span><span class="pt" style="background:${CORES[k]}"></span>${rot}: <b class="n">${reais0(d.idades[k])}</b></span>`).join('');
  const clientes = d.clientes.map((c) => `<div class="devedor">
    <div class="cab">
      <div><div style="font-size:15px;font-weight:600">${esc(c.nome)}</div>
        <div class="cinza" style="font-size:12.5px;margin-top:2px">${c.contas.length} ${c.contas.length === 1 ? 'conta' : 'contas'} · a mais antiga venceu há <b class="${c.maisVelha > 30 ? 'barro' : ''}">${dias(c.maisVelha)}</b></div></div>
      <div style="text-align:right"><div class="n barro" style="font-size:18px;font-weight:600">${reais(c.total)}</div>
        <button class="copiar" type="button" data-texto="${esc(cobranca(c, dono.negocio ?? dono.nome))}">Copiar cobrança</button></div>
    </div>
    <table class="rel" style="margin-top:8px"><thead><tr><th>Venda</th><th>Parcela</th><th>Vencimento</th><th class="d">Atraso</th><th class="d">Em aberto</th></tr></thead><tbody>
    ${c.contas.map((l) => `<tr>${td('Venda', l.venda ? `#${l.venda}` : '—')}${td('Parcela', l.parcela ?? 'única')}${td('Vencimento', data(l.vencimento))}${td('Atraso', dias(l.diasAtraso), 'd')}${td('Em aberto', `<span class="n">${reais(l.aberto)}</span>`, 'd')}</tr>`).join('')}
    </tbody></table>
  </div>`).join('');
  return `<div class="tiles">
    ${tile('Em atraso', reais0(t.vencido), '', 'barro')}
    ${tile('Clientes', t.clientes, `${t.contas} ${t.contas === 1 ? 'conta ou parcela' : 'contas ou parcelas'}`)}
    ${tile('Do que tem a receber', `${t.fatiaDoAReceber}%`, 'já venceu')}
  </div>
  <div class="cx"><h2>Há quanto tempo está atrasado</h2><div class="dica">quanto mais velha a dívida, menor a chance de receber</div>
    <div class="idades">${barra}</div><div class="leg2">${leg}</div></div>
  <div class="cx tab" style="padding-top:6px">${clientes}</div>`;
}

function corpoEstoque(d) {
  const t = d.total;
  if (!d.linhas.length) {
    return vazio('Nenhum produto cadastrado ainda. No WhatsApp:<br><code class="cmd">cadastrar camiseta preço 50 custo 20 mínimo 10</code><br><code class="cmd">chegaram 30 camisetas</code><br>Depois disso, cada <code class="cmd">vendi 3 camisetas</code> baixa do estoque sozinho.');
  }
  const SIT = {
    negativo: `<span class="selo alto">${ICONE.atencao} negativo — conferir</span>`,
    zerado: '<span class="selo alto">acabou</span>',
    baixo: '<span class="selo med">repor</span>',
    ok: '<span class="selo bom">ok</span>',
  };
  const linha = (l, variacao = false) => `<tr${variacao ? ' class="var"' : ''}>
    ${td('Produto', variacao ? `<span class="cinza">↳</span> ${esc(l.nome)}` : `<b>${esc(l.nome)}</b>`)}
    ${td('Estoque', `<b class="n${l.estoque < 0 ? ' barro' : ''}">${qtd(l.estoque)}</b>`, 'd')}
    ${td('Mínimo', l.minimo !== null ? `<span class="n">${qtd(l.minimo)}</span>` : '<span class="cinza">—</span>', 'd')}
    ${td('Situação', SIT[l.situacao])}
    ${td('Saiu em 30 dias', `<span class="n">${qtd(l.saiu30)}</span>`, 'd')}
    ${td('Dá para', l.diasDeEstoque !== null ? `~${dias(l.diasDeEstoque)}` : '<span class="cinza">—</span>', 'd')}
    ${td('Custo', l.custo > 0 ? `<span class="n">${reais(l.custo)}</span>` : '<span class="cinza">sem custo</span>', 'd')}
    ${td('Preço', l.preco > 0 ? `<span class="n">${reais(l.preco)}</span>` : '<span class="cinza">—</span>', 'd')}
    ${td('Margem', l.margem !== null ? `<span class="n">${l.margem}%</span>` : '<span class="cinza">—</span>', 'd')}
    ${td('Parado', `<span class="n">${reais(l.valorEmEstoque)}</span>`, 'd')}
  </tr>`;
  // produto com grade: uma linha com a soma do modelo, e as variações embaixo (na posição da pior delas)
  const grades = new Map((d.grades ?? []).map((g) => [g.id, g]));
  const feitas = new Set();
  const linhas = d.linhas.map((l) => {
    if (!l.gradeId || !grades.has(l.gradeId)) return linha(l);
    if (feitas.has(l.gradeId)) return '';
    feitas.add(l.gradeId);
    const g = grades.get(l.gradeId);
    return `<tr class="grade">${td('Produto', `<b>${esc(g.nome)}</b> <span class="cinza">· ${g.variacoes} variações</span> <a href="/produtos/grades/${esc(g.id)}">abrir a grade</a>`)}
      ${td('Estoque', `<b class="n">${qtd(g.estoque)}</b>`, 'd')}${td('Mínimo', '<span class="cinza">—</span>', 'd')}
      ${td('Situação', g.repor ? `<span class="selo med">${g.repor} para repor</span>` : '<span class="selo bom">ok</span>')}
      ${td('Saiu em 30 dias', `<span class="n">${qtd(g.saiu30)}</span>`, 'd')}${td('Dá para', '', 'd')}${td('Custo', '', 'd')}${td('Preço', '', 'd')}${td('Margem', '', 'd')}
      ${td('Parado', `<span class="n">${reais(g.valorEmEstoque)}</span>`, 'd')}</tr>
      ${d.linhas.filter((x) => x.gradeId === l.gradeId).map((x) => linha(x, true)).join('')}`;
  }).join('');
  return `<div class="tiles">
    ${tile('Produtos', t.produtos)}
    ${tile('Dinheiro parado em estoque', reais0(t.valor), t.semCusto ? `${t.semCusto} sem custo cadastrado não entram` : 'pelo custo de compra')}
    ${tile('Para repor ou conferir', t.repor, '', t.repor ? 'barro' : '')}
  </div>
  <div class="cx tab"><table class="rel"><thead><tr><th>Produto</th><th class="d">Estoque</th><th class="d">Mínimo</th><th>Situação</th><th class="d">Saiu em 30 dias</th><th class="d">Dá para</th><th class="d">Custo</th><th class="d">Preço</th><th class="d">Margem</th><th class="d">Parado</th></tr></thead>
  <tbody>${linhas}</tbody></table>
  <div class="dica" style="margin-top:12px">Pelo WhatsApp: <code class="cmd">chegaram 20 camisetas</code> soma · <code class="cmd">contei 42 camisetas</code> corrige · <code class="cmd">mínimo de camiseta 10</code> define o aviso.</div></div>`;
}

// ---------------------------------------------------- resultado, ABC, margem

function corpoDre(d) {
  const a = d.atual, ant = d.anterior;
  const variacao = (agora, antes) => {
    if (!antes) return '<span class="cinza">sem comparação</span>';
    const v = Math.round(((agora - antes) / Math.abs(antes)) * 1000) / 10;
    return `<span class="${v >= 0 ? 'verde' : 'barro'}">${v >= 0 ? '+' : ''}${String(v).replace('.', ',')}%</span> <span class="cinza">vs ${esc(d.periodo.rotuloAnterior ?? 'período anterior')}</span>`;
  };
  const linha = (rot, valor, extra = '') => `<tr>${td('Linha', rot)}${td('Valor', `<b class="n">${reais(valor)}</b>`, 'd')}${td('', extra)}</tr>`;
  const grupo = (titulo, itens) => !itens.length ? '' : `
    <div class="grupo"><span>${titulo}</span><span class="n">${reais(itens.reduce((x, i) => x + i.total, 0))}</span></div>
    <table class="rel"><tbody>${itens.map((i) => `<tr>${td('Categoria', esc(i.rotulo))}${td('Valor', `<span class="n">${reais(i.total)}</span>`, 'd')}${td('Fatia', a.faturamento > 0 ? `<span class="cinza">${String(Math.round((i.total / a.faturamento) * 1000) / 10).replace('.', ',')}% do faturamento</span>` : '')}</tr>`).join('')}</tbody></table>`;
  const maior = Math.max(1, ...d.meses.map((m) => Math.abs(m.total ?? 0)));
  return `<div class="tiles">
    ${tile('Faturamento', reais0(a.faturamento), variacao(a.faturamento, ant.faturamento))}
    ${tile('Lucro bruto', reais0(a.lucroBruto), a.margemBruta === null ? 'sem vendas' : `margem ${String(a.margemBruta).replace('.', ',')}%`)}
    ${tile('Contas do negócio', reais0(a.despesas), variacao(a.despesas, ant.despesas))}
    ${tile('Resultado', reais0(a.resultado), a.margem === null ? '' : `${String(a.margem).replace('.', ',')}% do que vendeu`, a.resultado < 0 ? 'barro' : 'verde')}
  </div>
  <div class="cx tab" style="padding-top:4px">
    <table class="rel"><tbody>
      ${linha('Faturamento (vendas do período)', a.faturamento)}
      ${a.devolucoes ? linha('− Devoluções de venda', a.devolucoes, '<span class="cinza">saem da receita no mês em que voltaram</span>') : ''}
      ${a.devolucoes ? linha('= Receita líquida', a.receitaLiquida) : ''}
      ${linha('− Custo do que foi vendido', a.custos, a.cmv !== null && a.cmv !== undefined ? '<span class="cinza">pelo custo médio de cada item vendido</span>' : '')}
      ${linha('= Lucro bruto', a.lucroBruto, a.margemBruta === null ? '' : `<span class="cinza">margem bruta ${String(a.margemBruta).replace('.', ',')}%</span>`)}
      ${linha('− Contas do negócio', a.despesas)}
      ${linha('= Resultado do período', a.resultado, a.resultado < 0 ? '<span class="barro">no vermelho</span>' : '<span class="verde">no azul</span>')}
      ${a.distribuicao ? `${linha('− Retirada do dono (pró-labore)', a.distribuicao, '<span class="cinza">o que o dono tirou do que o negócio gerou</span>')}
      ${linha('= Sobra no negócio', a.sobra)}` : ''}
    </tbody></table>
    ${grupo('Custo do que foi vendido', d.custos)}
    ${a.compraParaEstoque ? `<div class="dica" style="margin-top:6px">Compras de mercadoria no período: ${reais(a.compraParaEstoque)}. Elas viram estoque e entram no custo quando a mercadoria é vendida.</div>` : ''}
    ${grupo('Contas do negócio, por categoria', d.despesas)}
    <div class="grupo"><span>Últimos meses</span><span class="cinza">resultado de cada mês</span></div>
    <table class="rel"><tbody>${d.meses.map((m) => `<tr>
      ${td('Mês', esc(m.mes ?? m.competencia ?? ''))}
      ${td('Resultado', `<b class="n${(m.total ?? 0) < 0 ? ' barro' : ''}">${reais(m.total ?? 0)}</b>`, 'd')}
      ${td('Proporção', `<span style="display:inline-block;height:8px;width:${Math.max(2, Math.round((Math.abs(m.total ?? 0) / maior) * 100))}%;background:${(m.total ?? 0) < 0 ? '#C2410C' : '#0F7A57'};border-radius:2px"></span>`)}
    </tr>`).join('')}</tbody></table>
  </div>`;
}

function corpoAbc(d) {
  const t = d.total;
  if (!d.linhas.length) return vazio('Nenhuma venda no período.');
  const classe = (c) => ({ A: 'bom', B: 'med', C: 'alto' })[c];
  return `<div class="tiles">
    ${tile('Faturamento', reais0(t.faturamento), `${t.clientes} clientes no período`)}
    ${tile('Classe A', t.a, 'fazem os primeiros 80%')}
    ${tile('Classe B', t.b, 'os 15% seguintes')}
    ${tile('Maior cliente', t.maior ? esc(t.maior) : '—', `${String(t.fatiaDoMaior).replace('.', ',')}% do faturamento`, t.fatiaDoMaior >= 30 ? 'barro' : '')}
  </div>
  <div class="cx tab">
    <div class="dica" style="margin-bottom:8px">Classe A são os clientes que somam os primeiros 80% do faturamento — os que não dá para perder. ${t.fatiaDoMaior >= 30 ? '<b>Atenção:</b> um só cliente passa de 30% do seu faturamento.' : ''}</div>
    <table class="rel"><thead><tr><th>Classe</th><th>Cliente</th><th class="d">No período</th><th class="d">Fatia</th><th class="d">Acumulado</th><th class="d">Compras</th><th class="d">Ticket médio</th><th class="d">Última</th></tr></thead>
    <tbody>${d.linhas.map((l) => `<tr>
      ${td('Classe', `<span class="selo ${classe(l.classe)}">${l.classe}</span>`)}
      ${td('Cliente', l.balcao ? '<span class="cinza">Balcão (sem cliente)</span>' : `<b>${esc(l.nome)}</b>`)}
      ${td('No período', `<span class="n">${reais(l.total)}</span>`, 'd')}
      ${td('Fatia', `<span class="n">${String(l.fatia).replace('.', ',')}%</span>`, 'd')}
      ${td('Acumulado', `<span class="n cinza">${String(l.acumulado).replace('.', ',')}%</span>`, 'd')}
      ${td('Compras', `<span class="n">${l.compras}</span>`, 'd')}
      ${td('Ticket médio', `<span class="n">${reais(l.ticket)}</span>`, 'd')}
      ${td('Última', data(l.ultima), 'd')}
    </tr>`).join('')}</tbody></table></div>`;
}

function corpoMargem(d) {
  const t = d.total;
  if (!d.linhas.length) return vazio('Nenhum item vendido no período. Produtos aparecem aqui quando a venda diz o que foi vendido — <code class="cmd">vendi 3 camisetas pro João</code>.');
  return `<div class="tiles">
    ${tile('Receita dos itens', reais0(t.receita), `${t.itens} itens diferentes`)}
    ${tile('Custo do que saiu', reais0(t.custo))}
    ${tile('Lucro', reais0(t.lucro), t.margem === null ? '' : `margem ${String(t.margem).replace('.', ',')}%`, t.lucro < 0 ? 'barro' : 'verde')}
    ${tile('Sem custo cadastrado', t.semCusto, t.semCusto ? 'a margem desses é ilusão' : 'todos com custo', t.semCusto ? 'barro' : '')}
  </div>
  <div class="cx tab"><table class="rel">
    <thead><tr><th>Item</th><th class="d">Vendidos</th><th class="d">Preço médio</th><th class="d">Receita</th><th class="d">Custo</th><th class="d">Lucro</th><th class="d">Margem</th><th class="d">Em estoque</th></tr></thead>
    <tbody>${d.linhas.map((l) => `<tr>
      ${td('Item', `<b>${esc(l.nome)}</b>${l.cadastrado ? '' : ' <span class="cinza">(não cadastrado)</span>'}`)}
      ${td('Vendidos', `<span class="n">${qtd(l.quantidade)}</span>`, 'd')}
      ${td('Preço médio', l.precoMedio === null ? '—' : `<span class="n">${reais(l.precoMedio)}</span>`, 'd')}
      ${td('Receita', `<span class="n">${reais(l.receita)}</span>`, 'd')}
      ${td('Custo', l.semCusto ? '<span class="cinza">não cadastrado</span>' : `<span class="n">${reais(l.custo)}</span>`, 'd')}
      ${td('Lucro', `<b class="n${l.lucro < 0 ? ' barro' : ''}">${reais(l.lucro)}</b>`, 'd')}
      ${td('Margem', l.margem === null || l.semCusto ? '<span class="cinza">—</span>' : `<span class="n">${String(l.margem).replace('.', ',')}%</span>`, 'd')}
      ${td('Em estoque', l.estoque === null ? '<span class="cinza">—</span>' : `<span class="n">${qtd(l.estoque)}</span>`, 'd')}
    </tr>`).join('')}</tbody></table></div>`;
}

function corpoCategorias(d) {
  const t = d.total;
  if (!d.linhas.length) return vazio('Nenhum gasto lançado no período.');
  const maior = Math.max(1, ...d.linhas.map((l) => l.total));
  return `<div class="tiles">
    ${tile('Gasto no período', reais0(t.gasto), t.passado ? `mês anterior ${reais0(t.passado)}` : '')}
    ${tile('Categorias com gasto', t.categorias)}
    ${tile('Subiram mais de 20%', t.subiram, t.subiram ? 'olhe essas primeiro' : 'nada disparou', t.subiram ? 'barro' : '')}
    ${tile('Maior categoria', d.linhas[0] ? esc(d.linhas[0].rotulo) : '—', d.linhas[0] ? `${String(d.linhas[0].fatia).replace('.', ',')}% do gasto` : '')}
  </div>
  <div class="cx tab"><table class="rel">
    <thead><tr><th>Categoria</th><th class="d">No período</th><th class="d">Fatia</th><th class="d">Mês anterior</th><th class="d">Variação</th><th>Peso</th></tr></thead>
    <tbody>${d.linhas.map((l) => `<tr>
      ${td('Categoria', `<b>${esc(l.rotulo)}</b> <span class="cinza">· ${l.lancamentos} ${l.lancamentos === 1 ? 'lançamento' : 'lançamentos'}</span>`)}
      ${td('No período', `<span class="n">${reais(l.total)}</span>`, 'd')}
      ${td('Fatia', `<span class="n">${String(l.fatia).replace('.', ',')}%</span>`, 'd')}
      ${td('Mês anterior', l.passado ? `<span class="n cinza">${reais(l.passado)}</span>` : '<span class="cinza">—</span>', 'd')}
      ${td('Variação', l.variacao === null ? '<span class="cinza">novo</span>' : `<span class="${l.subiu ? 'barro' : l.variacao <= 0 ? 'verde' : ''}">${l.variacao >= 0 ? '+' : ''}${String(l.variacao).replace('.', ',')}%</span>`, 'd')}
      ${td('Peso', `<span style="display:inline-block;height:8px;width:${Math.max(2, Math.round((l.total / maior) * 100))}%;background:#2A78D6;border-radius:2px"></span>`)}
    </tr>`).join('')}</tbody></table>
    ${d.fornecedores.length ? `<div class="grupo"><span>Para quem foi</span><span class="cinza">maiores fornecedores do período</span></div>
    <table class="rel"><tbody>${d.fornecedores.map((f) => `<tr>${td('Fornecedor', esc(f.nome))}${td('Total', `<span class="n">${reais(f.total)}</span>`, 'd')}</tr>`).join('')}</tbody></table>` : ''}
  </div>`;
}

function corpoProdutos(d, semCusto = false) {
  const t = d.total;
  if (!d.linhas.length) {
    return vazio('Nenhum produto cadastrado. No WhatsApp: <code class="cmd">cadastrar camiseta preço 50 custo 20 mínimo 10</code>.');
  }
  return `<div class="tiles">
    ${tile('Produtos', t.produtos, t.servicos ? `e ${t.servicos} serviços` : '')}
    ${tile('Receita no período', reais0(t.receita))}
    ${semCusto ? tile('Parados', t.parados ?? 0, 'sem vender no período') : tile('Parado em estoque', reais0(t.valorParado), t.parados ? `${t.parados} sem vender no período` : 'tudo girando')}
    ${tile('Para repor', t.repor, t.repor ? 'abaixo do mínimo' : 'nada abaixo do mínimo', t.repor ? 'barro' : '')}
  </div>
  <div class="cx tab"><table class="rel">
    <thead><tr><th>Produto</th><th>Tipo</th><th class="d">Preço</th>${semCusto ? '' : '<th class="d">Custo</th><th class="d">Margem</th>'}<th class="d">Estoque</th><th class="d">Vendidos</th><th class="d">Receita</th><th class="d">Última venda</th></tr></thead>
    <tbody>${d.linhas.map((l) => `<tr>
      ${td('Produto', `<b>${esc(l.nome)}</b>${l.abaixoDoMinimo ? ' <span class="selo alto">repor</span>' : ''}${l.parado && l.estoque > 0 ? ' <span class="selo med">parado</span>' : ''}`)}
      ${td('Tipo', l.tipo === 'servico' ? 'serviço' : 'produto')}
      ${td('Preço', `<span class="n">${reais(l.preco)}</span>`, 'd')}
      ${semCusto ? '' : td('Custo', l.custo ? `<span class="n">${reais(l.custo)}</span>` : '<span class="cinza">—</span>', 'd')}
      ${semCusto ? '' : td('Margem', l.margem === null || !l.custo ? '<span class="cinza">—</span>' : `<span class="n">${String(l.margem).replace('.', ',')}%</span>`, 'd')}
      ${td('Estoque', l.estoque === null ? '<span class="cinza">—</span>' : `<b class="n${l.abaixoDoMinimo ? ' barro' : ''}">${qtd(l.estoque)}</b>${l.minimo !== null ? ` <span class="cinza">mín. ${qtd(l.minimo)}</span>` : ''}`, 'd')}
      ${td('Vendidos', `<span class="n">${qtd(l.vendidos)}</span>`, 'd')}
      ${td('Receita', `<span class="n">${reais(l.receita)}</span>`, 'd')}
      ${td('Última venda', data(l.ultima), 'd')}
    </tr>`).join('')}</tbody></table>
    <div class="dica" style="margin-top:10px">Cadastrar ou mudar preço é no WhatsApp: <code class="cmd">cadastrar camiseta preço 50 custo 20 mínimo 10</code>. Entrada de mercadoria: <code class="cmd">chegaram 30 camisetas</code>.</div>
  </div>`;
}

/** Minha Equipe mora em html-equipe.js; o nome continua exportado daqui. */
export { paginaEquipe } from './html-equipe.js';

// ------------------------------------------------------------------ páginas

export function paginaRelatorio({ dono, qual, dados, codigo = 'mes', nonce = null, plano = null, form = null, aviso = null, ativo = 'relatorios', importar = null, importado = null, cadastro = null, venda = null, semCusto = false, soProprias = false }) {
  const corpo = {
    clientes: () => corpoClientes(dados),
    vendas: () => corpoVendas(dados, soProprias),
    receber: () => corpoContas(dados, 'receber'),
    pagar: () => corpoContas(dados, 'pagar'),
    fornecedores: () => corpoFornecedores(dados, form, aviso),
    dre: () => corpoDre(dados),
    abc: () => corpoAbc(dados),
    margem: () => corpoMargem(dados),
    categorias: () => corpoCategorias(dados),
    produtos: () => corpoProdutos(dados, semCusto),
    inadimplentes: () => corpoInadimplentes(dados, dono),
    estoque: () => corpoEstoque(dados),
  }[qual]();
  // Importar só nas abas do menu (Clientes, Produtos, Fornecedores), não no
  // relatório de mesmo nome: é ali que a pessoa está quando quer cadastrar.
  const bloco = importar ? blocoImportar(qual, importar) : '';
  // + Cadastrar vem antes de importar: é o caminho de um de cada vez, o mais comum
  const cad = cadastro ? blocoCadastro(qual, cadastro) : venda ? blocoVenda(venda) : '';
  const html = `${topo(dono, ativo, '', plano)}
${bloco ? `<style>${ESTILO_IMPORTAR}</style>` : ''}${cad ? `<style>${ESTILO_CADASTRO}${venda ? ESTILO_LANCAR : ''}</style>` : ''}
<main class="env">
  ${cabecalho(qual, dados, codigo, plano, ativo)}
  ${caixaDoResultado(importado)}
  ${cad}
  ${bloco}
  ${corpo}
</main>
<footer class="pe"><span>Os números vêm do que você registrou no WhatsApp.</span><span style="display:flex;gap:14px;flex-wrap:wrap"><a href="/exportar">Exportar meus dados</a><a href="/termos">Termos</a><a href="/privacidade">Privacidade</a><a href="/sair?tudo=1">Sair de todos os aparelhos</a></span></footer>`;
  return moldura(`${RELATORIOS[qual].titulo} · ${dono.negocio ?? dono.nome}`, html, nonce, SCRIPT + (bloco ? SCRIPT_IMPORTAR : '') + (cadastro && (qual === 'clientes' || qual === 'fornecedores') ? SCRIPT_CIDADES : '') + (venda ? SCRIPT_VENDA : ''));
}

/** A página de entrada: a caixa de busca e um cartão por relatório, com o número que importa. */
const GRUPOS = [
  ['Dinheiro', ['dre', 'categorias', 'receber', 'pagar']],
  ['Clientes e vendas', ['abc', 'clientes', 'vendas', 'inadimplentes']],
  ['Produtos e fornecedores', ['margem', 'produtos', 'estoque', 'fornecedores']],
];

export function paginaRelatorios({ dono, resumo, busca = '', naoAchei = false, nonce = null, plano = null }) {
  const num = {
    clientes: `${resumo.clientes.total.clientes} clientes · ${reais0(resumo.clientes.total.faturamento)} no mês`,
    vendas: `${resumo.vendas.total.vendas} vendas · ${reais0(resumo.vendas.total.faturamento)} no mês`,
    receber: `${reais0(resumo.receber.total.aberto)} em aberto`,
    pagar: `${reais0(resumo.pagar.total.aberto)} em aberto`,
    fornecedores: resumo.fornecedores.total.fornecedores
      ? `você deve ${reais0(resumo.fornecedores.total.aberto)} a ${resumo.fornecedores.total.devendo}`
      : 'nenhum fornecedor ainda',
    inadimplentes: resumo.inadimplentes.total.vencido > 0
      ? `<span class="barro">${reais0(resumo.inadimplentes.total.vencido)} atrasados</span>` : 'ninguém atrasado',
    dre: resumo.dre ? `${reais0(resumo.dre.atual.resultado)} de resultado no mês` : '',
    abc: resumo.abc ? (() => {
      const t = resumo.abc.total, n = t.a - (t.balcaoNaA ? 1 : 0);
      const cli = `${n} cliente${n === 1 ? '' : 's'}`;
      return t.balcaoNaA ? (n ? `o balcão e ${cli} fazem 80%` : 'o balcão faz 80% da venda') : `${cli} fazem 80%`;
    })() : '',
    margem: resumo.margem ? `${reais0(resumo.margem.total.lucro)} de lucro nos itens` : '',
    categorias: resumo.categorias ? `${reais0(resumo.categorias.total.gasto)} gastos no mês` : '',
    produtos: resumo.produtos ? `${resumo.produtos.total.produtos} produtos · ${resumo.produtos.total.repor} abaixo do mínimo` : '',
    estoque: resumo.estoque.total.produtos
      ? `${resumo.estoque.total.produtos} produtos${resumo.estoque.total.repor ? ` · <span class="barro">${resumo.estoque.total.repor} para repor</span>` : ''}`
      : 'nenhum produto ainda',
  };
  const exemplo = { clientes: 'relatório clientes', vendas: 'vendas da semana', receber: 'contas a receber', pagar: 'contas a pagar', fornecedores: 'fornecedores', inadimplentes: 'inadimplentes', estoque: 'estoque',
    dre: 'qual foi meu lucro?', abc: 'quais são meus maiores clientes?', margem: 'quanto vendi este mês?', categorias: 'quanto saiu este mês?', produtos: 'estoque' };
  const trancado = (k) => plano && !pode(plano, RECURSO_DO_RELATORIO[k] ?? 'relatorio_basico');
  const cards = (chaves) => chaves.filter((k) => RELATORIOS[k]).map((k) => { const r = RELATORIOS[k]; return `<a class="card" href="/relatorios/${k}">
    <div class="t">${trancado(k) ? '🔒 ' : ''}${r.titulo}</div><div class="f">${r.frase}</div>
    <div class="num n">${trancado(k) ? `<span class="cinza" style="font-size:13px;font-family:inherit">no ${(planoQueTem(RECURSO_DO_RELATORIO[k])?.nome ?? 'outro plano')}</span>` : num[k]}</div>
    <div class="cmd cinza" style="font-size:11.5px">no WhatsApp: <code class="cmd">${exemplo[k] ?? 'relatórios'}</code></div>
  </a>`; }).join('');
  const html = `${topo(dono, 'relatorios', busca, plano)}
<main class="env">
  <div class="secao" style="margin-top:0"><div><h1>Relatórios</h1><div class="dica">Digite o que quer ver na caixa lá em cima — as mesmas palavras funcionam no WhatsApp.</div></div></div>
  ${naoAchei ? `<div class="aviso">Não achei um relatório para “${esc(busca)}”. Tente: <i>clientes</i>, <i>vendas</i>, <i>contas a receber</i>, <i>contas a pagar</i>, <i>fornecedores</i>, <i>inadimplentes</i> ou <i>estoque</i>.</div>` : ''}
  ${GRUPOS.map(([titulo, chaves]) => `<div class="secao" style="margin-top:6px"><div><h1 style="font-size:15px">${titulo}</h1></div></div>
  <div class="cards">${cards(chaves)}</div>`).join('')}
  <div class="cx">
    <h2>Também no menu</h2>
    <div class="dica" style="line-height:1.8">
      · <a href="/financeiro/contas">Financeiro</a> — contas do mês, a pagar, a receber, fluxo de caixa, extrato e livro caixa<br>
      · <a href="/historico">Histórico</a> — cada lançamento, de onde veio e como foi entendido, com Desfazer<br>
      · <a href="/perguntar">Perguntar</a> — pergunta em português sobre os seus números
    </div>
  </div>
</main>
<footer class="pe"><span>Os números vêm do que você registrou no WhatsApp.</span><span style="display:flex;gap:14px;flex-wrap:wrap"><a href="/exportar">Exportar meus dados</a><a href="/termos">Termos</a><a href="/privacidade">Privacidade</a><a href="/sair?tudo=1">Sair de todos os aparelhos</a></span></footer>`;
  return moldura(`Relatórios · ${dono.negocio ?? dono.nome}`, html, nonce, SCRIPT);
}

// ------------------------------------------------------------ planilhas

/**
 * A tabela de cada relatório, com o tipo de cada coluna. Dela saem o CSV e o
 * Excel (planilha.js). Coluna com `soma` entra na linha de total do Excel.
 */
export function tabelaDoRelatorio(qual, d) {
  let colunas, linhas;
  switch (qual) {
    case 'clientes':
      colunas = [col('Cliente'), col('No período', 'r', true), col('Fatia %', 'p'), col('Compras no período', 'n', true), col('Compras total', 'n', true), col('Valor médio', 'r'), col('Última compra', 'd'), col('A receber', 'r', true), col('Em atraso', 'r', true), col('Dias de atraso', 'n')];
      linhas = d.linhas.map((c) => [c.nome, c.noPeriodo, c.fatia, c.comprasPeriodo, c.compras, c.ticket, c.ultima, c.aberto, c.vencido, c.diasAtraso]);
      break;
    case 'vendas':
      colunas = [col('Venda', 'n'), col('Data', 'd'), col('Cliente'), col('Vendedor'), col('Itens'), col('Valor', 'r', true), col('Forma'), col('Recebido', 'r', true), col('Falta', 'r', true), col('Situação')];
      linhas = d.linhas.map((v) => [v.numero, v.data, v.cliente ?? 'balcão', v.vendedor ?? '', v.itens ?? '', v.total, v.forma, v.recebido, v.falta, v.situacao]);
      break;
    case 'receber':
    case 'pagar':
      colunas = [col('Vencimento', 'd'), col(qual === 'receber' ? 'Cliente' : 'Conta'), col(qual === 'receber' ? 'Venda' : 'Fornecedor'), col('Parcela'), col('Valor', 'r', true), col('Já pago', 'r', true), col('Em aberto', 'r', true), col('Dias de atraso', 'n'), col('Faixa')];
      linhas = d.linhas.map((l) => [l.vencimento, qual === 'receber' ? l.cliente ?? '' : (l.descricao ? `${l.descricao} (${l.categoria})` : l.categoria), qual === 'receber' ? l.venda ?? '' : l.fornecedor ?? '', l.parcela ?? 'única', l.valor, l.pago, l.aberto, l.diasAtraso, l.faixa]);
      break;
    case 'dre':
      colunas = [col('Linha'), col('Valor', 'r')];
      linhas = [['Faturamento', d.atual.faturamento], ['Devoluções de venda', d.atual.devolucoes ?? 0], ['Receita líquida', d.atual.receitaLiquida ?? d.atual.faturamento],
        ['Custo do que foi vendido', d.atual.custos], ['Lucro bruto', d.atual.lucroBruto],
        ['Contas do negócio', d.atual.despesas], ['Resultado', d.atual.resultado],
        ...d.custos.map((c) => [`Custo · ${c.rotulo}`, c.total]), ...d.despesas.map((c) => [`Conta · ${c.rotulo}`, c.total])];
      break;
    case 'abc':
      colunas = [col('Classe'), col('Cliente'), col('No período', 'r', true), col('Fatia %', 'p'), col('Acumulado %', 'p'), col('Compras', 'n', true), col('Ticket médio', 'r'), col('Última compra', 'd')];
      linhas = d.linhas.map((l) => [l.classe, l.nome, l.total, l.fatia, l.acumulado, l.compras, l.ticket, l.ultima ?? '']);
      break;
    case 'margem':
      colunas = [col('Item'), col('Vendidos', 'q', true), col('Preço médio', 'r'), col('Receita', 'r', true), col('Custo', 'r', true), col('Lucro', 'r', true), col('Margem %', 'p'), col('Em estoque', 'q')];
      linhas = d.linhas.map((l) => [l.nome, l.quantidade, l.precoMedio ?? '', l.receita, l.custo, l.lucro, l.margem ?? '', l.estoque ?? '']);
      break;
    case 'categorias':
      colunas = [col('Categoria'), col('No período', 'r', true), col('Fatia %', 'p'), col('Mês anterior', 'r', true), col('Variação %', 'p'), col('Lançamentos', 'n', true)];
      linhas = d.linhas.map((l) => [l.rotulo, l.total, l.fatia, l.passado, l.variacao ?? '', l.lancamentos]);
      break;
    case 'produtos':
      colunas = [col('Produto'), col('Tipo'), col('Preço', 'r'), col('Custo', 'r'), col('Margem %', 'p'), col('Estoque', 'q'), col('Mínimo', 'q'), col('Vendidos no período', 'q', true), col('Receita', 'r', true), col('Última venda', 'd')];
      linhas = d.linhas.map((l) => [l.nome, l.tipo, l.preco, l.custo, l.margem ?? '', l.estoque ?? '', l.minimo ?? '', l.vendidos, l.receita, l.ultima ?? '']);
      break;
    case 'fornecedores':
      colunas = [col('Fornecedor'), col('Cidade'), col('UF'), col('Você deve', 'r', true), col('Vencido', 'r', true), col('Contas em aberto', 'n', true), col('Vence primeiro', 'd'), col('Comprado no período', 'r', true), col('Pago no período', 'r', true), col('Última compra', 'd')];
      linhas = d.linhas.map((l) => [l.nome, l.cidade ?? '', l.uf ?? '', l.aberto, l.vencido, l.contas, l.primeiro ?? '', l.comprado, l.pago, l.ultimo ?? '']);
      break;
    case 'inadimplentes':
      colunas = [col('Cliente'), col('Venda'), col('Parcela'), col('Vencimento', 'd'), col('Dias de atraso', 'n'), col('Em aberto', 'r', true)];
      linhas = d.clientes.flatMap((c) => c.contas.map((l) => [c.nome, l.venda ?? '', l.parcela ?? 'única', l.vencimento, l.diasAtraso, l.aberto]));
      break;
    case 'estoque':
      colunas = [col('Produto'), col('Estoque', 'q'), col('Mínimo', 'q'), col('Situação'), col('Saiu em 30 dias', 'q', true), col('Dias de estoque', 'n'), col('Custo', 'r'), col('Preço', 'r'), col('Margem %', 'p'), col('Valor parado', 'r', true)];
      linhas = d.linhas.map((l) => [l.nome, l.estoque, l.minimo, l.situacao, l.saiu30, l.diasDeEstoque, l.custo, l.preco, l.margem, l.valorEmEstoque]);
      break;
    default:
      return null;
  }
  return { titulo: RELATORIOS[qual]?.titulo ?? qual, colunas, linhas };
}

export function csvDoRelatorio(qual, d) {
  const t = tabelaDoRelatorio(qual, d);
  return t ? csvDaTabela(t) : null;
}

/**
 * Recurso fora do plano: diz o que é, em que plano está, quanto custa. Nunca
 * um "sem permissão" seco. O servidor é quem decide mostrar esta página — o
 * botão escondido na tela é só conforto.
 */
/** O que cada recurso resolve, em 3 frases (a tela de recurso trancado vende pelo problema, não pelo nome). */
const BENEFICIO = {
  pdv: ['Venda no balcão com leitor de código de barras, troco e caderneta', 'Maquininha integrada: o valor vai para ela e a aprovação volta sozinha', 'Fechamento de caixa às cegas e o resumo no seu WhatsApp'],
  crm: ['Saiba quem está sumindo pelo ritmo de compra de cada cliente', 'Funil de vendas ligado aos orçamentos, com o motivo das perdas', 'Campanhas pelo WhatsApp com o retorno medido em vendas'],
  estoque: ['Cada venda baixa o estoque sozinha e avisa o que acabar', 'Entrada pela nota do fornecedor (XML): custo real e código de barras', 'O que dá mais lucro e o dinheiro parado em estoque'],
  equipe: ['Cada pessoa entra com o próprio WhatsApp', 'Perfis: vendedor vê só as vendas dele; salários só com o dono', 'Vendas por vendedor, a base da comissão'],
  projecao: ['O caixa das próximas 13 semanas, com o que entra e o que sai', '"O que fazer agora", em linguagem de gente', 'Quanto tempo o caixa aguenta se nada mudar'],
  inadimplencia: ['Quem atrasou e há quantos dias, do maior para o menor', 'A mensagem de cobrança com o Pix, pronta para mandar', 'Quanto da receita está preso em atraso'],
  comparativo: ['Este mês contra o anterior e contra o ano passado', 'O que subiu e o que caiu, em reais e em %', 'Sazonalidade: os seus meses fortes e fracos'],
  planilha: ['Todo relatório em Excel, com o seu logo', 'Pronto para o contador ou para o banco', 'Sem copiar e colar'],
};

export function paginaTrancada({ dono, recurso, plano, nonce = null, aba = 'relatorios' }) {
  const alvo = planoQueTem(recurso);
  const real = (v) => `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  // o que mais vem junto: os recursos do plano que libera e que o plano de hoje não tem
  const junto = alvo ? [...alvo.recursos].filter((r) => r !== recurso && !pode(plano, r) && RECURSOS[r]).slice(0, 5) : [];
  const titular = !dono.acesso || dono.acesso.titular;
  const beneficios = BENEFICIO[recurso] ?? [];
  // a aba que a pessoa clicou continua acesa (PDV, CRM, Equipe…); relatório trancado acende Relatórios
  const html = `${topo(dono, aba, '', plano)}
<style>
.tranca{max-width:720px}
.tranca .cab{display:flex;gap:16px;align-items:flex-start}
.tranca .cad{font-size:26px;width:52px;height:52px;border-radius:14px;background:#F1F4F9;display:grid;place-items:center;flex:none}
.tranca ul{list-style:none;margin:16px 0 0;padding:0;display:grid;gap:9px}
.tranca li{display:flex;gap:9px;font-size:14.5px;line-height:1.5}
.tranca li::before{content:'✓';color:#16805C;font-weight:800}
.tranca .junto{margin-top:18px;padding-top:16px;border-top:1px solid var(--linha)}
.tranca .junto span{display:inline-block;margin:4px 6px 0 0;font-size:12.5px;border:1px solid var(--borda);border-radius:99px;padding:3px 10px;background:#fff}
.tranca .preco{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin-top:18px}
.tranca .preco b{font-size:26px}
.tranca .acoes{display:flex;gap:10px;flex-wrap:wrap;margin-top:16px}
</style>
<main class="env tranca">
  ${aba === 'relatorios' ? '<a class="volta" href="/relatorios">← todos os relatórios</a>' : ''}
  <div class="cx" style="padding:28px">
    <div class="cab"><div class="cad" aria-hidden="true">🔒</div><div>
      <div class="cinza" style="font-size:12.5px;font-weight:600;letter-spacing:.04em;text-transform:uppercase">No ${esc(alvo?.nome ?? 'plano acima')}</div>
      <h1 style="font-size:21px;margin:4px 0 0">${esc(RECURSOS[recurso] ?? 'Este recurso')}</h1></div></div>
    ${beneficios.length ? `<ul>${beneficios.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}
    ${junto.length ? `<div class="junto"><div class="cinza" style="font-size:13px">E junto com ele, no ${esc(alvo.nome)}:</div>${junto.map((r) => `<span>${esc(RECURSOS[r].split(':')[0])}</span>`).join('')}</div>` : ''}
    ${alvo ? `<div class="preco"><b>${real(alvo.mensal)}</b><span class="cinza">/mês · ou ${real(alvo.anual)} no anual (2 meses grátis)</span></div>` : ''}
    <div class="acoes">
      ${titular && alvo ? `<a class="bt" href="/assinatura?plano=${encodeURIComponent(alvo.codigo)}">Mudar para o ${esc(alvo.nome)}</a>` : ''}
      <a class="bt2" href="/planos">Comparar os planos</a>
    </div>
    <div class="cinza" style="margin-top:14px;font-size:12.5px">${titular ? `Seu plano hoje: <b style="color:var(--tinta)">${esc(plano.nome)}</b>. A troca vale na hora, e nada do que você já lançou muda.`
      : `Quem muda o plano é o dono da conta. Seu plano hoje: <b style="color:var(--tinta)">${esc(plano.nome)}</b>.`}</div>
  </div>
</main>`;
  return moldura(`${RECURSOS[recurso] ?? 'Recurso'} · ${dono.negocio ?? dono.nome}`, html, nonce, SCRIPT);
}
