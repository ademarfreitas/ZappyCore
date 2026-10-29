/**
 * Agentes: o Zappy olha os números, SUGERE o que fazer e o dono aprova com um
 * "sim 1" no WhatsApp (ou um clique em /sugestoes). Nada que mexe em dinheiro,
 * estoque ou cliente acontece sem esse "sim". Para o usuário são "sugestões"
 * ("proposta" no Zappy é orçamento); aqui dentro, "proposta" (agente_proposta).
 *
 *   1. Cobrança — com a régua ligada no modo "aprovar", manda pelo Zappy as
 *      cobranças que estão esperando; com ela desligada e gente devendo,
 *      propõe ligar (no modo "aprovar");
 *   2. Compras — os produtos que acabam antes do próximo pedido chegar viram
 *      pedidos de compra em rascunho, um por fornecedor (reposicao.js);
 *   3. Recuperar clientes (CRM) — os que mais compravam e sumiram viram uma
 *      campanha de "volta": de graça pelo WhatsApp do dono, ou pelo Zappy com
 *      créditos de campanha (creditos.js);
 *   4. Conciliação — as linhas do extrato com nota ≥ 90 são aceitas de uma vez.
 *
 * O custo fica sob controle:
 *   · as propostas vão DENTRO do resumo diário (diario.js): nenhuma mensagem a
 *     mais. Fora da janela de 24 h, o resumo-modelo só diz quantas são, e o dono
 *     responde "sugestões" (a resposta dele abre a janela);
 *   · uma proposta por tipo e por dia, numeradas no dia; a de ontem que ninguém
 *     decidiu expira (o número mudou, ela é refeita hoje);
 *   · o que sai pelo número do Zappy (cobrança) passa pelo teto do mês da
 *     empresa (envios.js → proativo); campanha só com crédito comprado.
 *
 * Regras por tipo: o plano precisa ter o recurso e quem aprova precisa da
 * permissão (perfis.js). Tudo calculado por regra, sem IA.
 */
import { consulta, transacao } from './banco.js';
import { pode } from './planos.js';
import { configDaCasa as configDaRegua, salvaConfig as salvaRegua, listaParaAprovar, decideGrupo } from './cobranca/regua.js';
import { sugestoes, criaPedido } from './reposicao.js';
import { clientesComMedidas } from './crm/metricas.js';
import { criaCampanha } from './crm/campanhas.js';
import { previaDoLote, aceitaEmLote } from './conciliacao-regras.js';
import { saldoDeCreditos, enviaCampanhaPeloZappy, textoDoEnvio } from './creditos.js';
import { precos } from './envios.js';
import { paraWhats } from './telefone.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const lista = (nomes, max = 3) => (nomes.length <= max ? nomes.join(', ') : `${nomes.slice(0, max).join(', ')} e mais ${nomes.length - max}`);

export const TIPOS = {
  cobranca: { rotulo: 'Cobrança', recurso: 'inadimplencia', permissao: 'cobrar', explica: 'Manda as cobranças que estão esperando você ou propõe ligar a cobrança automática.' },
  compra: { rotulo: 'Compras', recurso: 'reposicao', permissao: 'estoque.movimentar', explica: 'Monta os pedidos de compra (rascunho) do que vai acabar antes de chegar.' },
  reconquista: { rotulo: 'Recuperar clientes', recurso: 'crm', permissao: 'clientes.editar', explica: 'Chama de volta quem mais comprava e sumiu.' },
  conciliacao: { rotulo: 'Conciliação do extrato', recurso: 'conciliacao', permissao: 'financeiro.lancar', explica: 'Aceita as linhas do extrato com nota 90 ou mais.' },
};
export const ORDEM = ['cobranca', 'compra', 'reconquista', 'conciliacao'];

/** A mensagem da campanha de volta (crm/acoes.js → preenche). */
export const MENSAGEM_VOLTA = 'Oi {nome}! Aqui é da {empresa}. Faz um tempinho que você não aparece e sentimos sua falta. Passa aqui para ver as novidades! 😊';
/** Quantos clientes a proposta de volta escolhe (os que mais compravam). */
export const QUANTOS_VOLTA = 10;
/** Pedido "urgente": acaba antes de o fornecedor entregar, com esta folga em dias. */
export const FOLGA_COMPRA = 3;

// ------------------------------------------------------------ configuração

/** Quais agentes a empresa quer (casa.agentes). Padrão: todos. Pura. */
export function configDosAgentes(bruta) {
  const b = bruta && typeof bruta === 'object' ? bruta : {};
  const tipos = {};
  for (const t of ORDEM) tipos[t] = b.tipos?.[t] !== false;
  return { ligado: b.ligado !== false, tipos };
}

export async function agentesDaCasa(casaId) {
  return configDosAgentes((await consulta('SELECT agentes FROM casa WHERE id = $1', [casaId])).rows[0]?.agentes);
}

/** O formulário da tela → a configuração. */
export async function salvaAgentes(casaId, f) {
  const cfg = configDosAgentes({ ligado: f.get('ligado') === '1', tipos: Object.fromEntries(ORDEM.map((t) => [t, f.get(`tipo_${t}`) === '1'])) });
  await consulta('UPDATE casa SET agentes = $2 WHERE id = $1', [casaId, JSON.stringify(cfg)]);
  return cfg;
}

/** Os tipos que valem para a empresa: ligados e no plano. Pura. */
export const tiposAtivos = (cfg, plano) => (cfg.ligado ? ORDEM.filter((t) => cfg.tipos[t] && pode(plano, TIPOS[t].recurso)) : []);

// ------------------------------------------------------------ as propostas (puras)

/**
 * Cobrança. `regua` = configuração; `aprovar` = a lista esperando o dono
 * (listaParaAprovar); `vencido` = { clientes, valor } dos que devem com
 * telefone; `modelo` = se o envio pelo Zappy está ligado.
 */
export function propostaDeCobranca({ regua, aprovar = [], vencido = { clientes: 0, valor: 0 }, modelo = false, preco = 0.035 }) {
  if (regua.ligada && aprovar.length && modelo) {
    const total = cent(aprovar.reduce((s, g) => s + g.total, 0));
    return {
      tipo: 'cobranca',
      titulo: `Mandar ${plural(aprovar.length, 'cobrança', 'cobranças')} pelo Zappy (${reais(total)} em aberto)`,
      detalhe: `Para ${lista(aprovar.map((g) => g.cliente))}. Sai a mensagem que você já conhece, com o seu Pix.`,
      dados: { acao: 'enviar', grupos: aprovar.map((g) => g.grupo) },
      custo: cent(aprovar.length * preco),
    };
  }
  if (!regua.ligada && vencido.clientes > 0) {
    return {
      tipo: 'cobranca',
      titulo: `Ligar a cobrança automática: ${plural(vencido.clientes, 'cliente deve', 'clientes devem')} ${reais(vencido.valor)} vencido`,
      detalhe: 'No modo "aprovar antes": a cada dia a lista de quem cobrar chega aqui, e só sai o que você aprovar.',
      dados: { acao: 'ligar' },
      custo: 0,
    };
  }
  return null;
}

/** Compras: só os fornecedores com algum item que acaba antes de chegar. `porFornecedor` = sugestoes(). Pura. */
export function propostaDeCompra(porFornecedor = []) {
  const urgentes = porFornecedor.filter((g) => g.fornecedorId && g.itens.some((i) => i.diasDeEstoque !== null && i.diasDeEstoque <= Number(i.prazo ?? 7) + FOLGA_COMPRA))
    .slice(0, 5);
  if (!urgentes.length) return null;
  const itens = urgentes.reduce((s, g) => s + g.itens.length, 0);
  const total = cent(urgentes.reduce((s, g) => s + g.total, 0));
  const primeiro = urgentes.flatMap((g) => g.itens).filter((i) => i.diasDeEstoque !== null).sort((a, b) => a.diasDeEstoque - b.diasDeEstoque)[0];
  return {
    tipo: 'compra',
    titulo: `Fazer ${plural(urgentes.length, 'pedido de compra', 'pedidos de compra')}: ${plural(itens, 'item', 'itens')}, ${reais(total)}`,
    detalhe: `${lista(urgentes.map((g) => g.fornecedor))}.${primeiro ? ` ${primeiro.nome} acaba em ${plural(primeiro.diasDeEstoque, 'dia', 'dias')}.` : ''} Os pedidos ficam em rascunho para você conferir e mandar.`,
    dados: { pedidos: urgentes.map((g) => ({ fornecedorId: g.fornecedorId, itens: g.itens.map((i) => ({ produtoId: i.id, nome: i.nome, quantidade: i.quantidade, custo: cent(i.custo ?? 0) })) })) },
    custo: 0,
  };
}

/** Recuperar clientes: os que mais compravam entre os que sumiram. `saldo` de créditos; `modelo` de campanha ligado. Pura. */
export function propostaDeReconquista(clientes = [], { saldo = 0, modelo = false } = {}) {
  const alvo = clientes.filter((c) => c.segmento === 'sumindo' && paraWhats(c.telefone) && !c.descadastrado)
    .sort((a, b) => b.total - a.total).slice(0, QUANTOS_VOLTA);
  if (!alvo.length) return null;
  const aceitaram = alvo.filter((c) => c.ofertas).length;
  const viaZappy = !!modelo && aceitaram > 0 && saldo >= aceitaram;
  const total = cent(alvo.reduce((s, c) => s + c.total, 0));
  return {
    tipo: 'reconquista',
    titulo: `Chamar de volta ${plural(alvo.length, 'cliente que sumiu', 'clientes que sumiram')} (já compraram ${reais(total)})`,
    detalhe: viaZappy
      ? `${lista(alvo.map((c) => c.nome))}. Sai pelo Zappy para os ${aceitaram} que aceitaram ofertas, usando ${plural(aceitaram, 'crédito', 'créditos')} de campanha.`
      : `${lista(alvo.map((c) => c.nome))}. Crio a campanha com a mensagem pronta e você manda pelo seu WhatsApp, sem custo.`,
    dados: { clientes: alvo.map((c) => c.id), viaZappy },
    custo: 0,
  };
}

/** Conciliação: as linhas com nota alta. `lote` = previaDoLote(). Pura. */
export function propostaDeConciliacao(lote) {
  if (!lote?.quantas) return null;
  return {
    tipo: 'conciliacao',
    titulo: `Conciliar ${plural(lote.quantas, 'linha', 'linhas')} do extrato (${reais(lote.valor)})`,
    detalhe: 'Só as de nota 90 ou mais: valor igual, mesma data e um lançamento só que serve.',
    dados: {},
    custo: 0,
  };
}

/** O bloco das propostas no resumo diário (mensagem livre). Puro. */
export function textoDasPropostas(props) {
  if (!props.length) return '';
  const l = ['🤖 *Sugestões de hoje*'];
  for (const p of props) l.push(`*${p.numero}.* ${p.titulo}${p.custo > 0 ? ` _(≈ ${reais(p.custo)} de WhatsApp)_` : ''}`);
  l.push('', props.length === 1 ? 'Para aprovar, responda _sim 1_ (ou _não 1_).' : 'Responda _sim 1_, _sim 1 2_ ou _sim todas_ (ou _não 2_).');
  return l.join('\n');
}

/** A lista quando o dono pede "sugestões": com o detalhe de cada uma. Pura. */
export function textoDaLista(props) {
  if (!props.length) return '✅ Nenhuma sugestão esperando você hoje.';
  const l = ['🤖 *Sugestões esperando você*', ''];
  for (const p of props) l.push(`*${p.numero}. ${p.titulo}*${p.detalhe ? `\n${p.detalhe}` : ''}`, '');
  l.push(props.length === 1 ? 'Responda _sim 1_ para aprovar ou _não 1_.' : 'Responda _sim 1_, _sim 1 2_ ou _sim todas_ (ou _não 2_).');
  return l.join('\n');
}

/**
 * "sim 1", "sim 1 e 3", "ok 2,3", "sim todas", "não 2", "nao todas" →
 * { sim, numeros (null = todas) } ou null. Pura.
 */
export function leResposta(texto) {
  const t = String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/[.!]+$/, '');
  const m = t.match(/^(sim|ok|pode|aprovo|manda|nao|recuso)\s+(?:a\s+|as\s+)?(todas|tudo|todos|\d{1,2}(?:\s*(?:,|e|\s)\s*\d{1,2})*)$/);
  if (!m) return null;
  const sim = !['nao', 'recuso'].includes(m[1]);
  if (/^tod|^tudo/.test(m[2])) return { sim, numeros: null };
  return { sim, numeros: [...new Set(m[2].split(/\s*(?:,|e|\s)\s*/).map(Number).filter((n) => n > 0))] };
}

// ------------------------------------------------------------ banco

/** As propostas de um dia (ou as pendentes de hoje). */
export async function propostasDoDia(casaId, dia, { situacao = null } = {}) {
  return (await consulta(
    `SELECT id, numero, tipo, titulo, detalhe, dados, custo::float AS custo, situacao, resultado, criado_em, decidido_em
       FROM agente_proposta WHERE casa_id = $1 AND dia = $2 AND ($3::text IS NULL OR situacao = $3) ORDER BY numero`,
    [casaId, dia, situacao])).rows;
}

/** As últimas (para a tela), com quem decidiu. */
export async function historicoDePropostas(casaId, limite = 40) {
  return (await consulta(
    `SELECT a.numero, a.dia::text AS dia, a.tipo, a.titulo, a.situacao, a.resultado, a.decidido_em, p.nome AS decidido_por
       FROM agente_proposta a LEFT JOIN pessoa p ON p.id = a.decidido_por
      WHERE a.casa_id = $1 ORDER BY a.dia DESC, a.numero LIMIT $2`, [casaId, limite])).rows;
}

/** Quanto os clientes com telefone devem vencido (a proposta de ligar a régua). */
async function vencidoComTelefone(casaId, hoje) {
  const r = (await consulta(
    `SELECT count(DISTINCT m.cliente_id)::int AS clientes, COALESCE(sum(m.valor - m.valor_baixado), 0)::float AS valor
       FROM movimento m JOIN cliente cl ON cl.id = m.cliente_id AND cl.casa_id = m.casa_id
      WHERE m.casa_id = $1 AND m.tipo = 'entrada' AND m.bolso = 'negocio' AND m.situacao = 'pendente' AND m.cancelado_em IS NULL
        AND m.valor > m.valor_baixado AND m.auto_liquida IS NOT TRUE AND cl.descadastrado_em IS NULL AND cl.telefone IS NOT NULL
        AND m.data_caixa < $2::date`, [casaId, hoje])).rows[0];
  return { clientes: r.clientes, valor: cent(r.valor) };
}

/** Monta as propostas de um tipo (lendo o banco). Falha num tipo não derruba os outros. */
async function montaDoTipo(tipo, casaId, hoje, ctx) {
  if (tipo === 'cobranca') {
    const regua = await configDaRegua(casaId);
    const modelo = !!(ctx.modeloCobranca ?? process.env.WHATSAPP_MODELO_COBRANCA);
    const [aprovar, vencido] = await Promise.all([
      regua.ligada && modelo ? listaParaAprovar(casaId, hoje) : [],
      regua.ligada ? { clientes: 0, valor: 0 } : vencidoComTelefone(casaId, hoje),
    ]);
    return propostaDeCobranca({ regua, aprovar, vencido, modelo, preco: ctx.preco });
  }
  if (tipo === 'compra') return propostaDeCompra((await sugestoes(casaId, hoje)).porFornecedor);
  if (tipo === 'reconquista') {
    const [medidas, saldo] = await Promise.all([clientesComMedidas(casaId, hoje), saldoDeCreditos(casaId)]);
    return propostaDeReconquista(medidas.clientes, { saldo, modelo: !!(ctx.modeloCampanha ?? process.env.WHATSAPP_MODELO_CAMPANHA) });
  }
  if (tipo === 'conciliacao') return propostaDeConciliacao(await previaDoLote(casaId));
  return null;
}

/**
 * As propostas de hoje: monta uma vez por dia (o que já existe hoje volta
 * como está) e expira as pendentes dos dias anteriores. Devolve as pendentes.
 * `ctx` = { plano, modeloCobranca, modeloCampanha } (os modelos: para testes).
 */
export async function geraPropostas(casaId, hoje, ctx = {}) {
  await consulta(`UPDATE agente_proposta SET situacao = 'expirada' WHERE casa_id = $1 AND dia < $2 AND situacao = 'pendente'`, [casaId, hoje]);
  const cfg = await agentesDaCasa(casaId);
  const tipos = tiposAtivos(cfg, ctx.plano);
  if (!tipos.length) return [];
  const ja = new Set((await propostasDoDia(casaId, hoje)).map((p) => p.tipo));
  const faltam = tipos.filter((t) => !ja.has(t));
  if (faltam.length) {
    const preco = (await precos()).servico;
    const novas = [];
    for (const t of faltam) {
      const p = await montaDoTipo(t, casaId, hoje, { ...ctx, preco }).catch((e) => { console.error(`agente ${t}:`, e.message); return null; });
      if (p) novas.push(p);
    }
    if (novas.length) {
      await transacao(async (c) => {
        await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 919))', [`${casaId}:${hoje}`]);
        let n = (await c.query('SELECT COALESCE(MAX(numero), 0) AS n FROM agente_proposta WHERE casa_id = $1 AND dia = $2', [casaId, hoje])).rows[0].n;
        for (const p of novas) {
          await c.query(
            `INSERT INTO agente_proposta (casa_id, dia, numero, tipo, titulo, detalhe, dados, custo) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
             ON CONFLICT (casa_id, dia, tipo) DO NOTHING`,
            [casaId, hoje, n + 1, p.tipo, p.titulo.slice(0, 300), p.detalhe?.slice(0, 1000) ?? null, JSON.stringify(p.dados ?? {}), p.custo ?? 0]);
          n++;
        }
      });
    }
  }
  return propostasDoDia(casaId, hoje, { situacao: 'pendente' });
}

/** Executa uma proposta aprovada. Devolve { ok, texto } ou { erro }. `ctx` = { hoje, pessoaId, envia, appUrl }. */
async function executa(casaId, p, ctx) {
  const link = (c) => `${ctx.appUrl ?? ''}${c}`;
  if (p.tipo === 'cobranca' && p.dados.acao === 'ligar') {
    const atual = await configDaRegua(casaId);
    await salvaRegua(casaId, { ligada: true, modo: 'aprovar', etapas: atual.etapas });
    return { ok: true, texto: `Cobrança automática ligada no modo "aprovar antes". Amanhã a lista chega aqui. Ajustes: ${link('/cobranca/regua')}` };
  }
  if (p.tipo === 'cobranca') {
    let ok = 0, falhou = 0, teto = false;
    for (const g of p.dados.grupos ?? []) {
      const r = await decideGrupo(casaId, g, 'aprovado', ctx.hoje, { envia: ctx.envia });
      if (r.ok) ok++; else { falhou++; teto = teto || !!r.teto; }
    }
    if (!ok && falhou) return { erro: teto ? 'As mensagens pelo número do Zappy deste mês acabaram. As cobranças continuam na lista para você mandar pelo seu WhatsApp.' : 'Nenhuma cobrança saiu (foram pagas ou o WhatsApp recusou).' };
    return { ok: true, texto: `${plural(ok, 'cobrança enviada', 'cobranças enviadas')}${falhou ? `; ${falhou} não ${falhou === 1 ? 'saiu' : 'saíram'}${teto ? ' (acabaram as mensagens do mês: estão na lista para o seu WhatsApp)' : ''}` : ''}.` };
  }
  if (p.tipo === 'compra') {
    const numeros = [];
    for (const ped of p.dados.pedidos ?? []) {
      const r = await criaPedido(casaId, ped);
      if (r.ok) numeros.push(r.numero);
    }
    if (!numeros.length) return { erro: 'Não consegui criar os pedidos.' };
    return { ok: true, texto: `${numeros.length === 1 ? `Pedido nº ${numeros[0]} criado` : `Pedidos nº ${numeros.join(', ')} criados`} em rascunho. Confira e mande ao fornecedor: ${link('/compras/reposicao')}` };
  }
  if (p.tipo === 'reconquista') {
    const ddmm = ctx.hoje.slice(8, 10) + '/' + ctx.hoje.slice(5, 7);
    const c = await criaCampanha(casaId, { nome: `Volta dos sumidos (${ddmm})`, mensagem: MENSAGEM_VOLTA, tipo: 'relacionamento', filtro: { segmento: 'sumindo' } }, { pessoaId: ctx.pessoaId ?? null });
    const pagina = link(`/crm/campanhas/${c.id}`);
    if (p.dados.viaZappy && ctx.envia?.modelo) {
      const r = await enviaCampanhaPeloZappy(casaId, c.id, ctx.envia, { hoje: ctx.hoje, agora: ctx.agora, apenas: new Set(p.dados.clientes ?? []) });
      if (!r.erro) return { ok: true, texto: `Campanha nº ${c.numero}: ${textoDoEnvio(r)} Os outros estão com o botão do WhatsApp em ${pagina}` };
      return { ok: true, texto: `Campanha nº ${c.numero} criada, mas não saiu pelo Zappy: ${r.erro} Mande pelo seu WhatsApp em ${pagina}` };
    }
    return { ok: true, texto: `Campanha nº ${c.numero} criada com a mensagem pronta. Abra e mande pelo seu WhatsApp, um toque por cliente: ${pagina}` };
  }
  if (p.tipo === 'conciliacao') {
    const r = await aceitaEmLote(casaId, { pessoaId: ctx.pessoaId ?? null });
    return { ok: true, texto: `${plural(r.feitas, 'linha conciliada', 'linhas conciliadas')}${r.criadas ? ` (${plural(r.criadas, 'lançamento novo', 'lançamentos novos')})` : ''}.` };
  }
  return { erro: 'Sugestão desconhecida.' };
}

/**
 * O dono decidiu: `numeros` (null = todas as pendentes de hoje), `sim`.
 * Cada proposta é reservada antes de executar (UPDATE … WHERE pendente):
 * dois "sim" não fazem duas vezes. `acesso` (perfis.js) confere a permissão
 * de cada tipo. Devolve [{ numero, titulo, ok, texto | erro }].
 */
export async function decide(casaId, { numeros = null, sim }, ctx) {
  const pend = await propostasDoDia(casaId, ctx.hoje, { situacao: 'pendente' });
  const alvo = numeros ? pend.filter((p) => numeros.includes(p.numero)) : pend;
  const res = [];
  for (const n of numeros ?? []) if (!pend.some((p) => p.numero === n)) res.push({ numero: n, erro: 'não está esperando decisão (já foi decidida ou não existe hoje)' });
  for (const p of alvo) {
    if (ctx.acesso && !ctx.acesso.pode(TIPOS[p.tipo].permissao)) { res.push({ numero: p.numero, titulo: p.titulo, erro: 'seu cargo não tem permissão para isso' }); continue; }
    const reservou = (await consulta(
      `UPDATE agente_proposta SET situacao = $3, decidido_em = now(), decidido_por = $4 WHERE id = $1 AND casa_id = $2 AND situacao = 'pendente' RETURNING id`,
      [p.id, casaId, sim ? 'aprovada' : 'recusada', ctx.pessoaId ?? null])).rowCount;
    if (!reservou) { res.push({ numero: p.numero, titulo: p.titulo, erro: 'já foi decidida' }); continue; }
    if (!sim) { res.push({ numero: p.numero, titulo: p.titulo, ok: true, texto: 'recusada' }); continue; }
    let r;
    try { r = await executa(casaId, p, ctx); } catch (e) { console.error(`agente ${p.tipo} (executar):`, e.message); r = { erro: 'deu um erro ao executar' }; }
    await consulta(`UPDATE agente_proposta SET situacao = $2, resultado = $3 WHERE id = $1`, [p.id, r.ok ? 'aprovada' : 'falhou', (r.texto ?? r.erro ?? '').slice(0, 1000)]);
    res.push({ numero: p.numero, titulo: p.titulo, ...r });
  }
  return res.sort((a, b) => a.numero - b.numero);
}

/** A resposta ao "sim"/"não" (uma mensagem só). Pura. */
export function textoDaDecisao(res) {
  if (!res.length) return 'Não há sugestões esperando você hoje. Mande _sugestões_ para ver.';
  return res.map((r) => (r.ok ? `${r.texto === 'recusada' ? '✖️' : '✅'} *${r.numero}.* ${r.texto === 'recusada' ? `Recusada: ${r.titulo}` : r.texto}` : `⚠️ *${r.numero}.* ${r.erro}`)).join('\n\n');
}
