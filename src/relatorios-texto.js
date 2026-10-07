/**
 * Os relatórios em texto de WhatsApp.
 *
 * O WhatsApp corta mensagem acima de 4.096 caracteres, e ninguém lê uma lista
 * de 40 linhas no celular. Cada relatório mostra o resumo e as primeiras
 * linhas; o completo está no link do site, que o servidor põe no fim.
 */
import { FAIXAS, IDADES, RELATORIOS } from './relatorios.js';

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const qtd = (v) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const ddmm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
const dias = (d) => `${d} ${d === 1 ? 'dia' : 'dias'}`;
const MAX_LINHAS = 10;

function lista(itens, fmt) {
  const linhas = itens.slice(0, MAX_LINHAS).map(fmt);
  if (itens.length > MAX_LINHAS) linhas.push(`_…e mais ${itens.length - MAX_LINHAS}._`);
  return linhas.join('\n');
}

export function textoClientes(r) {
  // no WhatsApp a lista é de quem compra ou deve: cliente só cadastrado fica no site
  r = { ...r, linhas: r.linhas.filter((c) => c.compras > 0 || c.aberto > 0) };
  if (!r.linhas.length) return '*Clientes*\n\nAinda não tem venda com nome de cliente. Mande assim: _vendi 500 pro João_.';
  const t = r.total;
  return [
    `*Clientes — ${r.periodo.rotulo}*`,
    `${t.compraramNoPeriodo} de ${t.clientes} compraram · ${reais(t.faturamento)}`,
    t.vencido > 0 ? `Em atraso: *${reais(t.vencido)}*` : 'Ninguém em atraso.',
    '',
    lista(r.linhas, (c) => {
      const extra = c.vencido > 0 ? ` · ⚠️ deve ${reais(c.vencido)} há ${dias(c.diasAtraso)}` : c.aberto > 0 ? ` · a receber ${reais(c.aberto)}` : '';
      return `• *${c.nome}* — ${reais(c.noPeriodo)} (${String(c.fatia).replace('.', ',')}%)${extra}`;
    }),
  ].join('\n');
}

export function textoVendas(r) {
  const t = r.total;
  if (!t.vendas) return `*Vendas — ${r.periodo.rotulo}*\n\nNenhuma venda neste período.`;
  const p = [
    `*Vendas — ${r.periodo.rotulo}*`,
    `${t.vendas} ${t.vendas === 1 ? 'venda' : 'vendas'} · ${reais(t.faturamento)}`,
    `Valor médio: ${reais(t.ticket)}`,
    `Já entrou: ${reais(t.recebido)} · Falta entrar: ${reais(t.aReceber)}`,
    '',
    lista(r.linhas, (v) => {
      const quem = v.cliente ?? 'balcão';
      const oque = v.itens ? ` · ${v.itens}` : '';
      const sit = v.situacao === 'recebida' ? '✓' : v.situacao === 'parcial' ? `falta ${reais(v.falta)}` : v.situacao === 'no cartão' || v.situacao === 'devolvida' ? v.situacao : 'em aberto';
      return `#${v.numero} ${ddmm(v.data)} · ${quem}${oque} · *${reais(v.total)}* · ${v.forma} · ${sit}`;
    }),
  ];
  if (r.produtos.length) {
    p.push('', '*Mais vendidos*', r.produtos.slice(0, 5).map((x) => `• ${x.nome}: ${qtd(x.quantidade)} · ${reais(x.total)}`).join('\n'));
  }
  return p.join('\n');
}

function textoContas(r, titulo, quem) {
  if (!r.linhas.length) return `*${titulo}*\n\nNada em aberto.`;
  const p = [`*${titulo}*`, `${r.total.contas} ${r.total.contas === 1 ? 'conta' : 'contas'} · *${reais(r.total.aberto)}*`, ''];
  for (const [k, rot] of FAIXAS) if (r.porFaixa[k] > 0) p.push(`${k === 'vencida' ? '⚠️ ' : ''}${rot}: ${reais(r.porFaixa[k])}`);
  p.push('', lista(r.linhas, (l) => {
    const venc = l.diasAtraso > 0 ? `venceu ${ddmm(l.vencimento)} (${dias(l.diasAtraso)})` : l.diasAteVencer === 0 ? 'vence *hoje*' : `vence ${ddmm(l.vencimento)}`;
    const parc = l.parcela ? ` · parcela ${l.parcela}` : '';
    return `• ${quem(l)}${parc} · *${reais(l.aberto)}* · ${venc}`;
  }));
  return p.join('\n');
}

export const textoReceber = (r) => textoContas(r, 'Contas a receber',
  (l) => `${l.cliente ?? 'Sem cliente'}${l.venda ? ` (venda #${l.venda})` : ''}`);

// O que é a conta: a descrição (cifrada no banco) quando existe; senão a categoria.
export const textoPagar = (r) => textoContas(r, 'Contas a pagar',
  (l) => `${l.descricao ? l.descricao[0].toUpperCase() + l.descricao.slice(1) : l.categoria}${l.fornecedor ? ` — ${l.fornecedor}` : ''}`);

/** Quanto se deve a cada fornecedor. Quem não tem nada em aberto vem depois. */
export function textoFornecedores(r) {
  if (!r.linhas.length) {
    return '*Fornecedores*\n\nNenhum fornecedor ainda. Para cadastrar: _cadastrar fornecedor Distribuidora Silva_\n' +
      'Ou lance direto: _comprei 2000 de mercadoria da Distribuidora Silva pra pagar dia 30_';
  }
  const t = r.total;
  const p = ['*Fornecedores*', `${t.fornecedores} cadastrados · você deve *${reais(t.aberto)}*${t.devendo ? ` a ${t.devendo}` : ''}`];
  if (t.vencido > 0) p.push(`⚠️ Vencido: ${reais(t.vencido)}`);
  p.push(`Pago ${r.periodo.rotulo}: ${reais(t.pago)}`, '');
  p.push(lista(r.linhas, (l) => l.aberto > 0
    ? `• ${l.nome}: *${reais(l.aberto)}*${l.vencido > 0 ? ` (${reais(l.vencido)} vencido)` : ` · vence ${ddmm(l.primeiro)}`}`
    : `• ${l.nome}: nada em aberto`));
  if (r.semFornecedor.aberto > 0) p.push('', `_Contas a pagar sem fornecedor: ${reais(r.semFornecedor.aberto)}._`);
  p.push('', 'De um só: _quanto devo pra <nome>?_');
  return p.join('\n');
}

export function textoInadimplentes(r) {
  if (!r.clientes.length) return '*Inadimplentes*\n\nNinguém com conta atrasada. 👏';
  const t = r.total;
  const p = [
    '*Inadimplentes*',
    `${t.clientes} ${t.clientes === 1 ? 'cliente' : 'clientes'} · ${t.contas} ${t.contas === 1 ? 'conta' : 'contas'} · *${reais(t.vencido)}*`,
    `${t.fatiaDoAReceber}% do que você tem a receber já venceu.`,
    '',
    'Há quanto tempo:',
    IDADES.filter(([k]) => r.idades[k] > 0).map(([k, rot]) => `• ${rot}: ${reais(r.idades[k])}`).join('\n'),
    '',
  ];
  for (const c of r.clientes.slice(0, MAX_LINHAS)) {
    p.push(`*${c.nome}* — ${reais(c.total)}`);
    for (const l of c.contas.slice(0, 4)) {
      const o = [l.venda ? `venda #${l.venda}` : null, l.parcela ? `parcela ${l.parcela}` : null].filter(Boolean).join(', ');
      p.push(`   ${o ? `${o} · ` : ''}${reais(l.aberto)} · venceu ${ddmm(l.vencimento)} (${dias(l.diasAtraso)})`);
    }
    if (c.contas.length > 4) p.push(`   _…e mais ${c.contas.length - 4} parcelas._`);
  }
  if (r.clientes.length > MAX_LINHAS) p.push(`_…e mais ${r.clientes.length - MAX_LINHAS} clientes._`);
  return p.join('\n');
}

export function textoEstoque(r) {
  if (!r.linhas.length) {
    return '*Estoque*\n\nNenhum produto cadastrado ainda. Mande assim:\n' +
      '_cadastrar camiseta preço 50 custo 20 mínimo 10_\n_chegaram 30 camisetas_\n\n' +
      'Depois disso, cada _vendi 3 camisetas_ baixa do estoque sozinho.';
  }
  const t = r.total;
  const marca = { negativo: '⚠️ ', zerado: '⛔ ', baixo: '🔻 ', ok: '' };
  const p = [
    '*Estoque*',
    `${t.produtos} ${t.produtos === 1 ? 'produto' : 'produtos'} · ${reais(t.valor)} parados em mercadoria (pelo custo)`,
    t.repor ? `*${t.repor} para repor ou conferir*` : 'Nada abaixo do mínimo.',
    '',
    lista(r.linhas, (l) => {
      const min = l.minimo !== null ? ` (mín. ${qtd(l.minimo)})` : '';
      const dura = l.diasDeEstoque !== null ? ` · dá p/ ~${dias(l.diasDeEstoque)}` : '';
      return `${marca[l.situacao]}${l.nome}: *${qtd(l.estoque)}*${min}${dura}`;
    }),
  ];
  if (t.semCusto) p.push('', `_${t.semCusto} sem custo cadastrado — o valor parado não conta esses._`);
  return p.join('\n');
}

/**
 * A carteira de cobrança no WhatsApp — a mesma do painel.
 *
 * O painel é a mesma informação com mais espaço, não um sistema à parte: o que
 * está lá tem que caber aqui. O que não cabe é o botão, então vai o link.
 */
export function textoParaCobrar(c, base = '') {
  if (!c || (!c.vencidas.length && !c.aVencer.length)) {
    return '*Cobrar*\n\nNinguém em atraso e nada vencendo nos próximos dias. 👏';
  }
  const linha = (x, vencida) => {
    const quando = vencida
      ? `venceu ${ddmm(x.vencimento)}, há ${dias(x.diasAtraso)}`
      : x.diasAteVencer === 0 ? 'vence *hoje*' : `vence ${ddmm(x.vencimento)}, em ${dias(x.diasAteVencer)}`;
    return `• *${x.nome ?? x.cliente}* — ${reais(x.total)}\n   ${quando}${x.contas > 1 ? ` · ${x.contas} contas` : ''}`;
  };
  const p = ['*Cobrar*'];
  if (c.vencidas.length) {
    p.push('', `⚠️ *Vencidas* — ${reais(c.totalVencido)}`, lista(c.vencidas, (x) => linha(x, true)));
  }
  if (c.aVencer.length) {
    p.push('', `*Vencem em até ${c.dias} dias* — ${reais(c.totalAVencer)}`, lista(c.aVencer, (x) => linha(x, false)));
  }
  p.push('', `A mensagem de cobrança já vai pronta no painel, é só conferir e enviar: ${base}/painel`);
  if (c.semTelefone > 0) {
    p.push('', `_${c.semTelefone} ${c.semTelefone === 1 ? 'cliente está' : 'clientes estão'} sem telefone. Para a cobrança abrir direto na conversa: "cadastrar cliente NOME telefone 11 99999-8888"._`);
  }
  return p.join('\n');
}

export function textoDoRelatorioPedido(qual, r) {
  const f = { clientes: textoClientes, vendas: textoVendas, receber: textoReceber, pagar: textoPagar, fornecedores: textoFornecedores, inadimplentes: textoInadimplentes, estoque: textoEstoque }[qual];
  return f ? f(r) : null;
}

/** A lista que aparece quando a pessoa pede "relatórios". */
export function textoMenuRelatorios() {
  // os de gestão (DRE, curva ABC, margem, categorias) são do site: não cabem
  // numa mensagem de WhatsApp sem virar parede de número
  return '*Relatórios*\n\n' + Object.entries(RELATORIOS)
    .filter(([, v]) => !v.soWeb)
    .map(([k, v]) => `• _${{ clientes: 'relatório clientes', vendas: 'relatório vendas', receber: 'contas a receber', pagar: 'contas a pagar', fornecedores: 'fornecedores', inadimplentes: 'inadimplentes', estoque: 'estoque' }[k]}_ — ${v.frase}`)
    .join('\n') + '\n\nNo site tem mais: resultado (DRE), curva ABC de clientes, margem por produto e gastos por categoria.'
    + '\n\nVendas, clientes e fornecedores aceitam período: _relatório vendas semana_, _mês passado_, _ano_.';
}
