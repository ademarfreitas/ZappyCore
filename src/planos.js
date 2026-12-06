/**
 * Os planos — a fonte da verdade. PLANOS.md explica o porquê.
 *
 * Três regras que o resto do sistema segue:
 *   1. Plano tranca RECURSO, nunca dado: nenhum lançamento se perde por causa
 *      do plano. Limite de clientes estourado grava a venda e avisa.
 *   2. O plano é lido do banco a cada mensagem e a cada página: mudou o plano,
 *      mudou o acesso na hora.
 *   3. Exportar e apagar os próprios dados não são recursos, são direitos
 *      (LGPD) — não aparecem aqui e nunca são trancados.
 *
 * Função pura, sem banco: `planoEfetivo` recebe a linha da casa e a data.
 */

// Planos de out/2026 (PLANOS.md): quatro, um contém o anterior. Sem teste
// grátis: a conta nasce SOMENTE LEITURA e libera tudo do plano assim que o
// primeiro pagamento é confirmado (assinaturas.js → definePlano). Os códigos
// antigos (plus, pro, premium) foram migrados para "empresa" (migração 045).
const BASE = ['whatsapp', 'contas', 'painel_mes', 'relatorio_basico', 'servicos', 'orcamentos', 'faturas', 'estoque', 'inadimplencia', 'equipe', 'tarefas', 'comissoes', 'analista'];
const EMPRESA = [...BASE, 'contador', 'fiscal', 'multiempresa', 'comparativo', 'projecao', 'meta', 'saude', 'relatorio_clientes', 'planilha',
  'contratos', 'aprovacoes', 'conciliacao', 'reposicao'];
// Enterprise (dez/2026): tudo do CRM + recursos exclusivos para competir com Omie R$900+
const ENTERPRISE_RECURSOS = [...EMPRESA, 'pdv', 'crm', 'api',
  'open_finance', 'iva_dual', 'marketplace_ml', 'marketplace_shopee', 'marketplace_magalu',
  'multi_currency', 'accountant_portal', 'priority_support', 'unlimited_nf', 'unlimited_whatsapp'];
const SEM_LIMITE = { clientes: Infinity, fornecedores: Infinity, produtos: Infinity };

export const PLANOS = {
  essencial: {
    nome: 'Essencial',
    mensal: 89.90,
    anual: 899,
    frase: 'Vendas, financeiro, catálogo e equipe de até 3 pessoas, com relatórios simples.',
    recursos: new Set(BASE),
    limites: { ...SEM_LIMITE, pessoas: 3, fotos: 30, audios: 50, perguntas: 40, notas: 0, whatsapp: 50, empresas: 1 },
  },
  empresa: {
    nome: 'Empresa+',
    mensal: 199.00,
    anual: 1990,
    recomendado: true,
    frase: 'Tudo do Essencial, com contador e impostos, notas fiscais, até 8 pessoas, várias empresas e relatórios estratégicos.',
    recursos: new Set(EMPRESA),
    limites: { ...SEM_LIMITE, pessoas: 8, fotos: 200, audios: 300, perguntas: 300, notas: 300, whatsapp: Infinity, empresas: 3 },
  },
  pdv: {
    nome: 'Empresa+ PDV',
    mensal: 259.00,
    anual: 2590,
    frase: 'Tudo do Empresa+ e o PDV: frente de caixa com leitor, maquininha integrada, Pix e caderneta.',
    recursos: new Set([...EMPRESA, 'pdv']),
    limites: { ...SEM_LIMITE, pessoas: 8, fotos: 200, audios: 300, perguntas: 400, notas: 1000, whatsapp: Infinity, empresas: 3 },
  },
  crm: {
    nome: 'Empresa+ CRM',
    mensal: 299.00,
    anual: 2990,
    frase: 'Tudo do Empresa+ PDV e o CRM: quem está sumindo, o que cada cliente compra, funil de vendas e campanhas.',
    recursos: new Set([...EMPRESA, 'pdv', 'crm', 'api']),
    limites: { ...SEM_LIMITE, pessoas: 15, fotos: 200, audios: 300, perguntas: 600, notas: 1000, whatsapp: Infinity, empresas: 3 },
  },
  enterprise: {
    nome: 'Enterprise',
    mensal: 699.00,
    anual: 6990,
    frase: 'Omie’s depth, Bling’s automation, Zappy’s WhatsApp. Open Finance, IVA Dual, marketplaces, multi-currency e suporte prioritário.',
    recursos: new Set(ENTERPRISE_RECURSOS),
    limites: { ...SEM_LIMITE, pessoas: 20, fotos: 500, audios: 500, perguntas: 1000, notas: Infinity, whatsapp: Infinity, empresas: 10 },
  },
};

/** Os códigos que existiram e hoje valem como outro plano (conta antiga que ainda não foi migrada). */
export const LEGADO = { plus: 'empresa', pro: 'empresa', premium: 'empresa' };

/**
 * Sem plano ativo: SOMENTE LEITURA. Vê o painel e os relatórios, exporta tudo
 * (exportar é direito, não recurso), mas não lança nada novo até contratar.
 * Nada é apagado — contratou, volta tudo como estava.
 */
export const SEM_PLANO = {
  nome: 'Sem plano ativo',
  mensal: 0,
  anual: 0,
  frase: 'Somente leitura: veja e exporte seus dados; para lançar, contrate um plano.',
  leitura: true,
  recursos: new Set(['whatsapp', 'contas', 'painel_mes', 'relatorio_basico']),
  limites: { clientes: 0, fornecedores: 0, produtos: 0, pessoas: Infinity, fotos: 0, audios: 0, perguntas: 0, notas: 0, whatsapp: Infinity, empresas: 1 },
};

export const ORDEM = ['essencial', 'empresa', 'pdv', 'crm', 'enterprise'];
/** Sem teste grátis (out/2026): a conta libera quando o primeiro pagamento é confirmado. */
export const DIAS_DE_TESTE = 0;
export const PLANO_DO_TESTE = 'empresa';
/**
 * Atraso da assinatura: por quantos dias depois do vencimento a conta segue
 * funcionando (com o aviso e o Pix na tela) antes de ficar somente leitura.
 * Boleto compensa em até 3 dias úteis e o Pix do fim de semana cai na segunda:
 * cortar no dia seguinte trancava quem já tinha pago — a reclamação mais comum
 * contra o Bling. Só vale para quem tem assinatura viva (ativa ou atrasada):
 * cancelou, estornou ou nunca pagou, não tem tolerância.
 */
export const DIAS_DE_TOLERANCIA = 5;

/**
 * Como o cliente paga. `meses` é o passo do vencimento: contratou hoje no
 * anual, vence daqui a 12 meses. `campo` é onde está o preço em PLANOS.
 */
export const CICLOS = {
  mensal: { nome: 'Mensal', meses: 1, campo: 'mensal', por: '/mês' },
  anual: { nome: 'Anual', meses: 12, campo: 'anual', por: '/ano' },
};

/** O que cada recurso é, em português — usado na tabela e na mensagem de "trancado". */
export const RECURSOS = {
  whatsapp: 'Registro e consulta pelo WhatsApp',
  contas: 'Contas a pagar e a receber, com vencimento e parcelas',
  painel_mes: 'Painel: como foi o mês',
  relatorio_basico: 'Relatórios simples: vendas, contas a receber e contas a pagar',
  comparativo: 'Relatórios estratégicos: comparativo de períodos, DRE, curva ABC e margem',
  projecao: 'Projeção de caixa (13 semanas) e "o que fazer agora"',
  meta: 'Meta do mês (ponto de equilíbrio)',
  saude: 'Saúde financeira: dependência de clientes e ritmo de vendas',
  inadimplencia: 'Inadimplentes, por idade da dívida, com cobrança pronta',
  relatorio_clientes: 'Relatório de clientes',
  estoque: 'Estoque com baixa automática na venda',
  planilha: 'Exportação em Excel (planilha de cada relatório)',
  servicos: 'Catálogo de serviços',
  orcamentos: 'Orçamento com aprovação online, que vira venda',
  faturas: 'Fatura com Pix (QR Code e link para o cliente)',
  equipe: 'Minha Equipe: funcionários, salários, vendedores e perfis de acesso',
  fiscal: 'Notas fiscais: NFS-e, NF-e e NFC-e, direto da venda',
  pdv: 'PDV: frente de caixa com leitor de código de barras, troco, Pix, cartão e caderneta',
  crm: 'CRM: ficha completa do cliente, quem está sumindo, funil de vendas e campanhas pelo WhatsApp',
  contador: 'Contador e impostos: fechamento do mês, pacote do contador e impostos',
  multiempresa: 'Gestão multiempresas: várias empresas na mesma conta, com painel consolidado',
  tarefas: 'Tarefas: alertas que viram ação com dono e prazo, enviadas pelo WhatsApp',
  comissoes: 'Comissões e metas por vendedor',
  contratos: 'Contratos com reajuste automático (IPCA/IGP-M) e receita recorrente',
  aprovacoes: 'Alçadas e aprovações (pagamento, desconto, cancelamento) e trilha de auditoria',
  conciliacao: 'Conciliação bancária por extrato OFX',
  reposicao: 'Reposição sugerida e pedido de compra',
  api: 'API pública e webhooks para integrar outros sistemas',
  analista: 'Analista com IA: responde qualquer pergunta sobre vendas, clientes, estoque, caixa e equipe, só com os números do sistema',
  open_finance: 'Conciliação bancária automática via Open Finance (Pluggy/Belvo)',
  iva_dual: 'IVA Dual compliance: CBS + IBS split, crédito automático, transição 2026–2032',
  marketplace_ml: 'Integração nativa Mercado Livre: pedidos, estoque e envios sincronizados',
  marketplace_shopee: 'Integração nativa Shopee: pedidos e estoque em tempo real',
  marketplace_magalu: 'Integração nativa Magazine Luiza: pedidos e estoque centralizados',
  multi_currency: 'Multi-moeda: USD, EUR, ARS com conversão automática',
  accountant_portal: 'Portal do contador white-label: domínio e logo personalizados',
  priority_support: 'Suporte prioritário: SLA de 2 horas para Enterprise',
  unlimited_nf: 'Notas fiscais ilimitadas (NF-e, NFC-e, NFS-e)',
  unlimited_whatsapp: 'Mensagens WhatsApp ilimitadas sem limite mensal',
};

const dia = 86400000;
const soma = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * dia).toISOString().slice(0, 10);
export const fimDoTeste = (hoje) => soma(hoje, DIAS_DE_TESTE);

/** Dias de `hoje` até `ate`. Vence hoje = 0 (ainda vale hoje); ontem = -1. */
export function diasAte(ate, hoje) {
  if (!ate) return null;
  const a = Date.parse(`${String(ate).slice(0, 10)}T12:00:00Z`);
  const b = Date.parse(`${String(hoje).slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((a - b) / dia);
}

/**
 * A data do próximo vencimento a partir de `desde`, andando um ciclo.
 * Mês com dia que não existe no seguinte (31/01 → fevereiro) cai no último
 * dia do mês, que é como toda cobrança recorrente trata.
 */
export function vencimentoDoCiclo(desde, ciclo) {
  const passo = CICLOS[ciclo]?.meses;
  if (!passo) return null;
  const [ano, mes, d] = String(desde).slice(0, 10).split('-').map(Number);
  const alvo = new Date(Date.UTC(ano, mes - 1 + passo, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  const iso = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth(), Math.min(d, ultimo)));
  return iso.toISOString().slice(0, 10);
}

/**
 * O plano que vale HOJE para esta casa.
 *
 * casa: { plano, plano_ate, plano_ciclo, plano_desde, teste_ate } — do banco.
 *   · plano contratado vale até plano_ate (null = sem vencimento);
 *   · vencido (ou nunca contratado), a conta fica SOMENTE LEITURA — nada é apagado;
 *   · durante o teste vale o maior entre o contratado e o do teste.
 *
 * Devolve também quanto falta para vencer. Quem paga é quem quer ver isso, e
 * ver o número de dias na tela é o que evita o corte por esquecimento.
 */
export function planoEfetivo(casa, hoje) {
  const contratado = PLANOS[casa?.plano] ? casa.plano : LEGADO[casa?.plano] ?? null;
  const ate = casa?.plano_ate ? String(casa.plano_ate).slice(0, 10) : null;
  // venceu há poucos dias e a assinatura está viva: segue liberado, em atraso.
  // `tolerancia` vem do banco (planoDaCasa): assinatura ativa ou atrasada, e o
  // último passo do plano não foi um estorno — estorno corta na hora.
  const atraso = contratado && ate && ate < hoje && casa?.tolerancia ? -diasAte(ate, hoje) : 0;
  const emAtraso = atraso > 0 && atraso <= DIAS_DE_TOLERANCIA;
  const valendo = contratado && (!ate || ate >= hoje || emAtraso) ? contratado : null;
  const emTeste = !!casa?.teste_ate && String(casa.teste_ate).slice(0, 10) >= hoje;
  // durante o teste vale o maior entre o contratado e o do teste; sem nenhum dos dois, leitura
  const codigo = emTeste && ORDEM.indexOf(PLANO_DO_TESTE) > ORDEM.indexOf(valendo ?? '') ? PLANO_DO_TESTE : (valendo ?? 'nenhum');
  const ciclo = CICLOS[casa?.plano_ciclo] ? casa.plano_ciclo : null;
  const testeAte = emTeste ? String(casa.teste_ate).slice(0, 10) : null;
  const desde = casa?.plano_desde ? String(casa.plano_desde).slice(0, 10) : null;

  // Quanto do período já passou: do vencimento anterior (um ciclo atrás) até
  // hoje. Sem ciclo não há barra — não se inventa um período que não existe.
  const inicioDoPeriodo = ate && ciclo ? recuaCiclo(ate, ciclo) : null;
  const totalDoPeriodo = inicioDoPeriodo ? diasAte(ate, inicioDoPeriodo) : null;
  const restam = diasAte(ate, hoje);

  return {
    codigo,
    ...(PLANOS[codigo] ?? SEM_PLANO),
    leitura: codigo === 'nenhum',
    emTeste: emTeste && codigo === PLANO_DO_TESTE && valendo !== PLANO_DO_TESTE,
    testeAte,
    testeRestam: testeAte ? diasAte(testeAte, hoje) : null,
    contratado,
    venceu: !!contratado && contratado !== valendo,
    // pagamento atrasado, dentro da tolerância: funciona, e avisa em toda tela (com o Pix)
    emAtraso,
    diasDeAtraso: emAtraso ? atraso : null,
    toleranciaAte: emAtraso ? soma(ate, DIAS_DE_TOLERANCIA) : null,
    toleranciaRestam: emAtraso ? DIAS_DE_TOLERANCIA - atraso : null,
    // assinatura: o que foi contratado, como paga e quando vence
    ciclo,
    cicloNome: ciclo ? CICLOS[ciclo].nome : null,
    preco: ciclo && contratado ? PLANOS[contratado][CICLOS[ciclo].campo] : null,
    desde,
    ate,
    restam,
    // avisa quando falta pouco: uma semana no mensal, um mês no anual
    perto: restam !== null && restam >= 0 && restam <= (ciclo === 'anual' ? 30 : 7),
    inicioDoPeriodo,
    totalDoPeriodo: totalDoPeriodo > 0 ? totalDoPeriodo : null,
    passouDoPeriodo: totalDoPeriodo > 0 ? Math.min(totalDoPeriodo, Math.max(0, totalDoPeriodo - restam)) : null,
  };
}

/** Um ciclo para trás — o começo do período que termina em `ate`. */
function recuaCiclo(ate, ciclo) {
  const passo = CICLOS[ciclo]?.meses;
  if (!passo) return null;
  const [ano, mes, d] = String(ate).slice(0, 10).split('-').map(Number);
  const alvo = new Date(Date.UTC(ano, mes - 1 - passo, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth(), Math.min(d, ultimo))).toISOString().slice(0, 10);
}

export const pode = (plano, recurso) => !!plano?.recursos?.has(recurso);

/** O menor plano que tem o recurso — para dizer "está no +Empresa Plus". */
export function planoQueTem(recurso) {
  const c = ORDEM.find((k) => PLANOS[k].recursos.has(recurso));
  return c ? { codigo: c, ...PLANOS[c] } : null;
}

/** Passou (ou vai passar com +1) do limite? */
export function noLimite(plano, tipo, quantosJaTem) {
  const max = plano?.limites?.[tipo] ?? 0;
  return { max, cheio: quantosJaTem >= max, restam: Math.max(0, max - quantosJaTem) };
}

const reais = (v) => `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** A resposta de "recurso trancado" no WhatsApp: o que é, onde está, como ter. */
export function textoTrancado(recurso, plano) {
  const alvo = planoQueTem(recurso);
  const oque = RECURSOS[recurso] ?? 'Este recurso';
  if (plano?.leitura) return textoSemPlano(plano);
  return `🔒 *${oque}* está no *${alvo?.nome ?? PLANOS.empresa.nome}* (${reais(alvo?.mensal ?? PLANOS.empresa.mensal)}/mês).\n` +
    `Seu plano hoje é o *${plano.nome}*.\n\nPara contratar, mande _planos_.`;
}

/** Pode lançar algo novo? Sem plano ativo, não (somente leitura). */
export const podeLancar = (plano) => !plano?.leitura;

/** O "não" de quem está sem plano: o porquê, o que ainda pode e como voltar. */
export function textoSemPlano(plano) {
  const porque = plano?.venceu ? `O ${PLANOS[plano.contratado]?.nome ?? 'seu plano'} venceu` : 'Sua conta ainda não tem um plano ativo';
  return `🔒 ${porque}, e a conta está *somente leitura*: nada foi apagado, você ainda vê o painel, os relatórios e exporta tudo.\n\n` +
    `Para lançar, contrate um plano — a partir de ${reais(PLANOS.essencial.mensal)}/mês. Libera na hora em que o pagamento é confirmado. Mande _planos_.`;
}

/**
 * O aviso do atraso, igual no site e no WhatsApp: há quantos dias, até quando
 * a conta segue funcionando e que pagar libera na hora. Firme e sem susto.
 */
export function textoDoAtraso(plano) {
  if (!plano?.emAtraso) return null;
  const d = plano.diasDeAtraso;
  const ultimo = plano.toleranciaRestam === 0;
  return `O pagamento do ${PLANOS[plano.contratado]?.nome ?? 'plano'} está atrasado há ${d} ${d === 1 ? 'dia' : 'dias'}. ` +
    `${ultimo ? 'Hoje é o último dia' : `A conta segue funcionando até ${plano.toleranciaAte.slice(8, 10)}/${plano.toleranciaAte.slice(5, 7)}`}; ` +
    'depois fica somente leitura (nada é apagado). Pague com Pix: libera na hora em que o pagamento é confirmado.';
}

/** "vence em 12 dias" / "vence hoje" / "venceu há 3 dias" */
export function frasePrazo(restam) {
  if (restam === null || restam === undefined) return null;
  if (restam < 0) return `venceu há ${-restam} ${-restam === 1 ? 'dia' : 'dias'}`;
  if (restam === 0) return 'vence hoje';
  if (restam === 1) return 'vence amanhã';
  return `vence em ${restam} dias`;
}

/** A resposta de "planos"/"meu plano" no WhatsApp. */
export function textoDosPlanos(plano, base = '') {
  const linhas = [`*Seu plano: ${plano.nome}*`];
  if (plano.ciclo && plano.ate) {
    linhas.push(`${plano.cicloNome} · ${reais(plano.preco)}${CICLOS[plano.ciclo].por} · ${frasePrazo(plano.restam)} (${plano.ate.slice(8, 10)}/${plano.ate.slice(5, 7)}/${plano.ate.slice(0, 4)}).`);
  }
  if (plano.emTeste) linhas.push(`Você está no teste grátis do ${PLANOS[PLANO_DO_TESTE].nome} até ${plano.testeAte.slice(8, 10)}/${plano.testeAte.slice(5, 7)} — ${frasePrazo(plano.testeRestam)}.`);
  if (plano.emAtraso) linhas.push(`⚠️ ${textoDoAtraso(plano)}`);
  if (plano.venceu) linhas.push(`O ${PLANOS[plano.contratado].nome} venceu — a conta está *somente leitura* até renovar. Nada foi apagado.`);
  else if (plano.leitura) linhas.push('Sua conta está *somente leitura*: você vê e exporta tudo, mas para lançar precisa de um plano. Nada foi apagado.');
  linhas.push('');
  for (const k of ORDEM) {
    const p = PLANOS[k];
    linhas.push(`${k === plano.codigo ? '▶' : '•'} *${p.nome}* — ${reais(p.mensal)}/mês ou ${reais(p.anual)}/ano${p.recomendado ? ' ⭐' : ''}`);
    linhas.push(`   ${p.frase}`);
  }
  linhas.push('', `Comparar tudo: ${base}/planos`);
  return linhas.join('\n');
}
