/**
 * Venda guiada no WhatsApp: o rascunho da venda preenchido CONTRA OS DADOS DA
 * EMPRESA, e perguntado só no que faltar.
 *
 * O parser lê a frase sem conhecer a empresa e, na dúvida, completava calado:
 * criava cliente novo com o nome mal cortado ("Ademar Freitas um corte
 * masculino"), dava a venda como recebida na hora, perguntava o preço de um
 * serviço cadastrado. Os totais fechavam — com o dado errado, o pior erro de
 * um ERP, porque nenhum relatório o denuncia.
 *
 * Aqui cada campo passa por um resolvedor que devolve uma de três coisas:
 *   resolvido   → segue sem perguntar;
 *   parecido    → pergunta com a lista das opções (toque, não digitação);
 *   desconhecido→ pergunta o que fazer (cadastrar o cliente, dizer o valor).
 * E nada que importa ganha valor padrão em silêncio: cliente não é criado sem
 * a pessoa confirmar, e pagamento não dito é perguntado — Pix, dinheiro,
 * cartão, fiado ou parcelado —, com as opções na ordem do que a empresa usa.
 *
 * Ordem: itens (e o preço) → cliente → pagamento → para quem, se fiado →
 * parcelas → vencimento. Os campos de valor e vencimento continuam com o
 * parser (completa/perguntaDoQueFalta); os daqui são os SLOTS abaixo.
 */
import { consulta } from './banco.js';
import { itensDaFrase } from './itens-da-venda.js';
import { cadastraNome } from './registro.js';
import { paraWhats } from './telefone.js';
import { MAX_PARCELAS_VENDA } from './numero.js';

export const SLOTS = new Set(['pag', 'cli', 'cli_novo', 'cli_tel', 'cli_nome', 'parc']);

export const MEIOS = [
  ['pix', 'Pix'],
  ['dinheiro', 'Dinheiro'],
  ['debito', 'Cartão de débito'],
  ['credito', 'Cartão de crédito'],
  ['prazo', 'Fiado / a prazo'],
  ['parcelado', 'Parcelado'],
];
export const MEIO = Object.fromEntries(MEIOS);
const A_VISTA = new Set(['pix', 'dinheiro', 'debito', 'credito', 'vista']);

const sem = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const norm = (t) => sem(t).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const cent = (v) => Math.round(Number(v) * 100) / 100;
const dinheiro = (v) => `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// ------------------------------------------------------------ pagamento

/** O meio de pagamento dito na frase, ou null. "vista" = à vista, sem dizer qual. */
export function meioDito(texto) {
  const t = ` ${norm(texto)} `;
  if (/\s(\d{1,2}\s?x|\d{1,2} vezes|parcelad[oa]s?)\s/.test(t)) return 'parcelado';
  if (/\s(fiado|a prazo|pagar depois|paga depois|pagara depois|vai pagar|vai me pagar|ainda nao pagou|nao pagou|no boleto|boleto|pendurad[oa]|na conta|na caderneta)\s/.test(t)) return 'prazo';
  if (/\spix\s/.test(t)) return 'pix';
  if (/\s(dinheiro|especie|em maos|cash|notinha)\s/.test(t)) return 'dinheiro';
  if (/\sdebito\s/.test(t)) return 'debito';
  if (/\s(credito|cartao|maquininha)\s/.test(t)) return 'credito';
  if (/\s(a vista|recebi na hora|na hora|ja pagou|pagou na hora|ja recebi)\s/.test(t)) return 'vista';
  return null;
}

/** A resposta à pergunta do pagamento: o toque na lista, o número ou a palavra. */
export function respostaDoMeio(texto) {
  const t = String(texto ?? '').trim();
  const id = t.match(/^__pag_([a-z]+)$/);
  if (id && (MEIO[id[1]])) return id[1];
  const n = t.match(/^(\d)$/);
  if (n && MEIOS[Number(n[1]) - 1]) return MEIOS[Number(n[1]) - 1][0];
  const m = meioDito(t);
  if (m) return m === 'vista' ? 'dinheiro' : m;
  if (/^(fiado|prazo|depois)$/.test(norm(t))) return 'prazo';
  return null;
}

function aplicaMeio(r, meio) {
  if (!meio) return r;
  const x = { ...r, meio: meio === 'vista' ? null : meio };
  if (A_VISTA.has(meio)) { x.aVista = true; x.aPrazo = false; x.pagamentoDito = true; }
  if (meio === 'prazo') { x.aVista = false; x.aPrazo = true; x.pagamentoDito = true; }
  if (meio === 'parcelado') { x.aVista = false; x.pagamentoDito = true; }
  return x;
}
const pagamentoResolvido = (r) => !!(r.pagamentoDito || r.aVista || r.aPrazo || r.parcelas);

/** As opções na ordem do que ESTA empresa mais usa (à vista primeiro; fiado e parcelado no fim). */
async function meiosNaOrdem(casaId) {
  let uso = {};
  try {
    uso = Object.fromEntries((await consulta(
      `SELECT forma_pagamento AS f, count(*) AS n FROM venda WHERE casa_id = $1 AND forma_pagamento IS NOT NULL
          AND criado_em > now() - interval '90 days' GROUP BY 1`, [casaId])).rows.map((x) => [x.f, Number(x.n)]));
  } catch { /* sem histórico: a ordem padrão */ }
  const vista = MEIOS.filter(([k]) => A_VISTA.has(k)).sort((a, b) => (uso[b[0]] ?? 0) - (uso[a[0]] ?? 0));
  return [...vista, ...MEIOS.filter(([k]) => !A_VISTA.has(k))];
}

// ------------------------------------------------------------ cliente

// palavras que não são nome: aqui o nome do cliente acabou ("pro Ademar, ele vai pagar…")
const NAO_E_NOME = new Set(['ele', 'ela', 'eles', 'elas', 'que', 'vai', 'paga', 'pagou', 'pagar', 'pagara', 'um', 'uma', 'uns', 'umas',
  'dois', 'duas', 'tres', 'no', 'na', 'em', 'com', 'hoje', 'ontem', 'amanha', 'semana', 'mes', 'dia', 'por', 'pelo', 'pela', 'e', 'mais',
  'fiado', 'pix', 'dinheiro', 'cartao', 'debito', 'credito', 'parcelado', 'depois', 'ja', 'reais', 'real', 'vista']);

/** "Ademar Freitas, ele vai pagar" → { nome: "Ademar Freitas", resto: "ele vai pagar" }. */
export function separaNome(mencao) {
  const palavras = String(mencao ?? '').replace(/[,;.!?]/g, ' ').split(/\s+/).filter(Boolean);
  const i = palavras.findIndex((p, k) => k > 0 && (NAO_E_NOME.has(sem(p)) || /^\d/.test(p)));
  return i < 0 ? { nome: palavras.join(' '), resto: '' } : { nome: palavras.slice(0, i).join(' '), resto: palavras.slice(i).join(' ') };
}

/** Jaro-Winkler: 1 = igual. Pega erro de digitação e de transcrição ("Ademir" × "Ademar"). */
export function jaroWinkler(a, b) {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const alcance = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const ma = new Array(a.length).fill(false), mb = new Array(b.length).fill(false);
  let iguais = 0;
  for (let i = 0; i < a.length; i++) {
    for (let j = Math.max(0, i - alcance); j < Math.min(b.length, i + alcance + 1); j++) {
      if (mb[j] || a[i] !== b[j]) continue;
      ma[i] = mb[j] = true; iguais++; break;
    }
  }
  if (!iguais) return 0;
  let trocas = 0, k = 0;
  for (let i = 0; i < a.length; i++) {
    if (!ma[i]) continue;
    while (!mb[k]) k++;
    if (a[i] !== b[k]) trocas++;
    k++;
  }
  const jaro = (iguais / a.length + iguais / b.length + (iguais - trocas / 2) / iguais) / 3;
  let prefixo = 0;
  while (prefixo < 4 && a[prefixo] === b[prefixo]) prefixo++;
  return jaro + prefixo * 0.1 * (1 - jaro);
}

/** Quão parecido o nome dito é do nome cadastrado (0 a 1). */
export function parecenca(dito, cadastrado) {
  const a = norm(dito), b = norm(cadastrado);
  if (!a || !b) return 0;
  if (a === b) return 1;
  const ta = a.split(' '), tb = b.split(' ');
  // "Ademar" → "Ademar Freitas"; "Adem Frei" → "Ademar Freitas": cada palavra dita é começo de uma cadastrada, em ordem
  let j = 0;
  const emOrdem = ta.every((p) => { while (j < tb.length && !tb[j].startsWith(p)) j++; return j++ < tb.length; });
  if (emOrdem) return 0.95;
  // erro de digitação: compara com o mesmo número de palavras do cadastro
  return Math.max(jaroWinkler(a, b), jaroWinkler(a, tb.slice(0, ta.length).join(' ')));
}

/**
 * O cliente dito, contra os clientes da empresa:
 *   { exato: {id, nome}, resto } · { opcoes: [{id, nome}], nome, resto } · { novo: nome, resto }
 * `resto`: o que veio depois do nome ("um corte masculino") — volta para os itens.
 */
export async function resolveCliente(casaId, mencao, { comItens = null } = {}) {
  const { nome, resto } = separaNome(mencao);
  if (!nome) return { novo: null, resto };
  const clientes = (await consulta('SELECT id, nome FROM cliente WHERE casa_id = $1 ORDER BY criado_em LIMIT 5000', [casaId])).rows;
  const exatos = clientes.filter((c) => norm(c.nome) === norm(nome));
  if (exatos.length === 1) return { exato: exatos[0], resto };
  if (exatos.length > 1) return { opcoes: exatos.slice(0, 8), nome, resto };
  // "Ademar Freitas corte masculino" (sem vírgula nem "um"): o começo é um cliente e
  // o resto são itens do catálogo? O banco separa o que a frase não separou.
  if (comItens) {
    const palavras = nome.split(' ');
    for (let k = palavras.length - 1; k >= 1; k--) {
      const cabeca = palavras.slice(0, k).join(' ');
      const achado = clientes.filter((c) => norm(c.nome) === norm(cabeca));
      const cauda = [palavras.slice(k).join(' '), resto].filter(Boolean).join(' ');
      if (achado.length === 1 && await comItens(cauda)) return { exato: achado[0], resto: cauda };
    }
  }
  const parecidos = clientes
    .map((c) => ({ ...c, nota: parecenca(nome, c.nome) }))
    .filter((c) => c.nota >= 0.86)
    .sort((a, b) => b.nota - a.nota)
    .slice(0, 7);
  if (parecidos.length) return { opcoes: parecidos.map(({ id, nome: n }) => ({ id, nome: n })), nome, resto };
  return { novo: nome, resto };
}

async function criaCliente(casaId, nome, telefone = null) {
  await cadastraNome(casaId, 'cliente', nome, telefone);
  return (await consulta(
    `SELECT id, nome FROM cliente WHERE casa_id = $1 AND lower(nome) = lower($2) ORDER BY criado_em DESC LIMIT 1`, [casaId, nome])).rows[0];
}

// ------------------------------------------------------------ as perguntas

const lista = (corpo, botao, titulo, linhas) => ({ tipo: 'lista', corpo, botao, secoes: [{ titulo, linhas }] });
const botoes = (corpo, bs) => ({ tipo: 'botoes', corpo, botoes: bs });
const primeiro = (nome) => String(nome ?? '').split(' ')[0];

function resumo(r) {
  const oque = r.itens?.length ? r.itens.map((i) => `${String(i.quantidade).replace('.', ',')} ${i.produto}`).join(' + ')
    : r.produto ? `${r.quantidade ?? 1} ${r.produto}` : 'venda';
  return `*${oque}*${r.valor ? ` · ${dinheiro(r.valor)}` : ''}${r.cliente && r.clienteId ? ` · ${r.cliente}` : ''}`;
}

async function perguntaPagamento(casaId, r) {
  const meios = await meiosNaOrdem(casaId);
  return lista(`${resumo(r)}\nComo foi o pagamento?`, 'Forma de pagamento', 'Pagamento',
    meios.map(([k, t]) => ({ id: `pag_${k}`, titulo: t })));
}

function perguntaQualCliente(r) {
  const linhas = r.clienteOpcoes.map((c, i) => ({ id: `cli_${i}`, titulo: c.nome }));
  linhas.push({ id: 'cli_novo', titulo: `Cadastrar ${primeiro(r.clienteDito)} (novo)` });
  if (!r.aPrazo && !r.parcelas) linhas.push({ id: 'cli_nenhum', titulo: 'Venda sem cliente' });
  return lista(`Qual cliente? Achei nomes parecidos com *${r.clienteDito}*.`, 'Escolher cliente', 'Clientes', linhas.slice(0, 10));
}

function perguntaClienteNovo(r) {
  const bs = [{ id: 'cli_cadastrar', titulo: 'Cadastrar cliente' }];
  if (!r.aPrazo && !r.parcelas) bs.push({ id: 'cli_nenhum', titulo: 'Venda sem cliente' });
  bs.push({ id: 'cli_outro', titulo: 'Escrevi errado' });
  return botoes(`*${r.clienteDito}* não está nos seus clientes. Cadastro agora?`, bs);
}

const perguntaTelefone = (r) => botoes(
  `Qual o WhatsApp de *${r.clienteDito}*? Com ele a cobrança abre direto na conversa.\nMande o número (ex.: 34 99999-8888) ou toque em Pular.`,
  [{ id: 'cli_pular', titulo: 'Pular' }]);

const perguntaNome = (r) => ({ tipo: 'texto', corpo: `${r.aPrazo || r.parcelas ? 'Fiado' : 'Venda'} para qual cliente? Mande o nome.` });

function perguntaParcelas(r) {
  const ns = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12].filter((n) => n <= MAX_PARCELAS_VENDA);
  return lista(`${resumo(r)}\nEm quantas vezes?`, 'Parcelas', 'Parcelas',
    ns.map((n) => ({ id: `parc_${n}`, titulo: `${n}x de ${dinheiro(cent((r.valor ?? 0) / n))}` })));
}

/** Refaz a pergunta do slot em aberto (resposta que não serviu). */
export async function perguntaDoSlot(casaId, r) {
  switch (r.faltando?.[0]) {
    case 'pag': return perguntaPagamento(casaId, r);
    case 'cli': return perguntaQualCliente(r);
    case 'cli_novo': return perguntaClienteNovo(r);
    case 'cli_tel': return perguntaTelefone(r);
    case 'cli_nome': return perguntaNome(r);
    case 'parc': return perguntaParcelas(r);
    default: return null;
  }
}

// ------------------------------------------------------------ o motor

/**
 * O próximo passo do rascunho. Devolve:
 *   { r, pergunta }  — falta um slot daqui (r.faltando = [slot]);
 *   { r, texto }     — não dá para seguir (item não cadastrado, sem preço…);
 *   { r }            — pronto, ou falta algo do parser (valor, vencimento…) em r.faltando.
 * `daFrase`: a mensagem é uma venda nova (não a resposta a uma pergunta) —
 * só aí se lê a frase atrás de itens, cliente e pagamento.
 */
export async function proximoPasso(casaId, r0, { texto = '', daFrase = false } = {}) {
  let r = { ...r0, faltando: (r0.faltando ?? []).filter((f) => f !== 'forma') };

  if (daFrase) {
    r = aplicaMeio(r, meioDito(texto));
    // cliente dito: resolvido contra a base, e o que sobrou do nome volta para os itens
    let restoItens = null;
    if (r.cliente && !r.clienteId) {
      const temItens = async (t) => (await itensDaFrase(casaId, `vendi ${t}`))?.itens?.length > 0;
      const c = await resolveCliente(casaId, r.cliente, { comItens: temItens });
      restoItens = c.resto || null;
      if (c.exato) { r.clienteId = c.exato.id; r.cliente = c.exato.nome; }
      else if (c.opcoes) { r.clienteOpcoes = c.opcoes; r.clienteDito = c.nome; r.clientePendente = 'cli'; }
      else if (c.novo) { r.clienteDito = c.novo; r.clientePendente = 'cli_novo'; }
      else r.cliente = null;
    }
    // itens pelo catálogo — da frase inteira, ou do que sobrou depois do nome do cliente
    if (!r.itens?.length) {
      const m = await itensDaFrase(casaId, restoItens ? `vendi ${restoItens}` : texto);
      if (m && (m.itens.length || m.ambiguos.length)) {
        if (m.ambiguos.length === 1 && !m.itens.length && !m.faltam.length) {
          const a = m.ambiguos[0];
          r = { ...r, produto: a.nome, quantidade: a.quantidade, precoUnitario: r.valor ? cent(r.valor / a.quantidade) : null,
            candidatosProduto: a.opcoes.slice(0, 10), faltando: ['qual_produto'] };
          return { r, pergunta: {
            tipo: 'lista', corpo: `Qual *${a.nome}*?`, botao: 'Escolher', secoes: [{ titulo: 'No seu cadastro',
              linhas: r.candidatosProduto.map((p, i) => ({ id: `prod_${i}`, titulo: p.nome })) }],
          } };
        }
        if (m.ambiguos.length || m.faltam.length) {
          const partes = [];
          if (m.itens.length) partes.push(`Achei no cadastro: ${m.itens.map((i) => `*${i.produto}* (${dinheiro(i.preco)})`).join(', ')}.`);
          for (const a of m.ambiguos) partes.push(`*${a.nome}* pode ser: ${a.opcoes.map((o) => o.nome).join(', ')}.`);
          if (m.faltam.length) partes.push(`Não achei no cadastro: *${m.faltam.join('*, *')}*.`);
          partes.push(r.valor
            ? 'Mande de novo com os nomes como estão no cadastro, ou cadastre o que falta em Serviços/Produtos.'
            : `Mande de novo com os nomes do cadastro — ou com o valor total, ex.: _vendi ${[...m.itens.map((i) => i.produto.toLowerCase()), ...m.faltam].join(' e ')} por 90_.`);
          return { r, texto: partes.join('\n') };
        }
        const semPreco = m.itens.filter((i) => !(i.preco > 0));
        if (semPreco.length && !r.valor) {
          return { r, texto: `*${semPreco.map((i) => i.produto).join('*, *')}* está no cadastro sem preço. Mande com o valor: _vendi ${semPreco[0].produto.toLowerCase()} por 50_ — ou ponha o preço no cadastro.` };
        }
        const soma = cent(m.itens.reduce((s, i) => s + i.quantidade * i.preco, 0));
        const total = cent(r.valor ?? soma);
        const um = m.itens.length === 1 ? m.itens[0] : null;
        r = { ...r, itens: m.itens, valor: total, doCadastro: !r.valor,
          produto: um ? um.produto : null, quantidade: um ? um.quantidade : null, precoUnitario: um ? cent(total / um.quantidade) : null };
        r.faltando = r.faltando.filter((f) => !['valor', 'precoUnitario', 'qual_produto'].includes(f));
      }
    }
  }

  // o que o parser ainda precisa (valor, vencimento…) vem primeiro: ele pergunta
  if (r.faltando.some((f) => ['valor', 'precoUnitario', 'qual_produto'].includes(f))) return { r };

  // cliente dito e não resolvido
  if (r.clientePendente === 'cli') return { r: { ...r, faltando: ['cli'] }, pergunta: perguntaQualCliente(r) };
  if (r.clientePendente === 'cli_novo') return { r: { ...r, faltando: ['cli_novo'] }, pergunta: perguntaClienteNovo(r) };
  if (r.clientePendente === 'cli_tel') return { r: { ...r, faltando: ['cli_tel'] }, pergunta: perguntaTelefone(r) };
  if (r.clientePendente === 'cli_nome') return { r: { ...r, faltando: ['cli_nome'] }, pergunta: perguntaNome(r) };

  // pagamento: nunca "recebido na hora" por falta de pergunta
  if (!pagamentoResolvido(r)) return { r: { ...r, faltando: ['pag'] }, pergunta: await perguntaPagamento(casaId, r) };

  // fiado e parcelado precisam de alguém para cobrar
  if ((r.aPrazo || r.parcelas || r.meio === 'parcelado') && !r.clienteId) {
    return { r: { ...r, faltando: ['cli_nome'] }, pergunta: perguntaNome(r) };
  }
  if (r.meio === 'parcelado' && !r.parcelas) return { r: { ...r, faltando: ['parc'] }, pergunta: perguntaParcelas(r) };

  // fiado sem data: o parser pergunta o vencimento
  if (r.aPrazo && !r.parcelas && !r.vencimentoEm && !r.diaVencimento && !r.semData) {
    return { r: { ...r, faltando: ['vencimento'] } };
  }
  return { r };
}

/**
 * A resposta a um slot daqui. Devolve `{ ok: true, r }` (slot resolvido — o
 * motor decide o próximo) ou `{ ok: false }` (não é resposta: pergunta de novo).
 */
export async function respondeSlot(casaId, rascunho, texto) {
  const r = { ...rascunho };
  const slot = r.faltando?.[0];
  const t = String(texto ?? '').trim();
  const limpa = (x) => { const y = { ...x, faltando: [] }; delete y.clientePendente; return y; };

  if (slot === 'pag') {
    const meio = respostaDoMeio(t);
    return meio ? { ok: true, r: aplicaMeio({ ...r, faltando: [] }, meio) } : { ok: false };
  }
  if (slot === 'parc') {
    const n = Number((t.match(/^__parc_(\d{1,2})$/) ?? t.match(/^(\d{1,2})\s*x?$/i) ?? [])[1]);
    if (!(n >= 2 && n <= MAX_PARCELAS_VENDA)) return { ok: false };
    return { ok: true, r: { ...r, parcelas: n, faltando: [] } };
  }
  if (slot === 'cli') {
    const ops = r.clienteOpcoes ?? [];
    if (t === '__cli_novo') return { ok: true, r: { ...r, clientePendente: 'cli_tel', faltando: [] } };
    if (t === '__cli_nenhum') return { ok: true, r: limpa({ ...r, cliente: null, clienteId: null }) };
    const i = Number((t.match(/^__cli_(\d{1,2})$/) ?? t.match(/^(\d{1,2})$/) ?? [])[1]);
    let achado = Number.isInteger(i) && !Number.isNaN(i) ? ops[t.startsWith('__') ? i : i - 1] : null;
    if (!achado) {
      const alvo = norm(t);
      const bate = ops.filter((c) => norm(c.nome) === alvo || (alvo.length >= 3 && norm(c.nome).includes(alvo)));
      if (bate.length === 1) [achado] = bate;
    }
    if (!achado) return { ok: false };
    const x = limpa({ ...r, cliente: achado.nome, clienteId: achado.id });
    delete x.clienteOpcoes;
    return { ok: true, r: x };
  }
  if (slot === 'cli_novo') {
    const s = norm(t);
    if (t === '__cli_cadastrar' || /^(sim|s|cadastrar|cadastra|pode|ok)$/.test(s)) return { ok: true, r: { ...r, clientePendente: 'cli_tel', faltando: [] } };
    if (t === '__cli_nenhum' || /^(nao|n|sem cliente)$/.test(s)) return { ok: true, r: limpa({ ...r, cliente: null, clienteId: null }) };
    if (t === '__cli_outro') return { ok: true, r: { ...r, cliente: null, clienteId: null, clientePendente: 'cli_nome', faltando: [] } };
    return { ok: false };
  }
  if (slot === 'cli_tel') {
    const pular = t === '__cli_pular' || /^(pular|nao|n|nao tem|sem)$/.test(norm(t));
    const tel = pular ? null : paraWhats(t);
    if (!pular && !tel) return { ok: false };
    const c = await criaCliente(casaId, r.clienteDito, tel);
    return { ok: true, r: limpa({ ...r, cliente: c.nome, clienteId: c.id, clienteNovo: true }) };
  }
  if (slot === 'cli_nome') {
    if (!t || t.startsWith('__') || t.length < 2) return { ok: false };
    const c = await resolveCliente(casaId, t);
    const x = { ...r, faltando: [] };
    if (c.exato) return { ok: true, r: limpa({ ...x, cliente: c.exato.nome, clienteId: c.exato.id }) };
    if (c.opcoes) return { ok: true, r: { ...x, clienteOpcoes: c.opcoes, clienteDito: c.nome, clientePendente: 'cli' } };
    return { ok: true, r: { ...x, clienteDito: c.novo, clientePendente: 'cli_novo' } };
  }
  return { ok: false };
}
