/**
 * "Quem chamar hoje": o que o CRM sabe porque é um ERP — e nenhum CRM de fora
 * sabe. Cada item já vem com a mensagem pronta para o WhatsApp do dono (um
 * clique, sem custo da Meta, com a voz da empresa).
 *
 *   · próximos contatos marcados (hoje ou atrasados) e oportunidades paradas;
 *   · aniversários dos próximos 7 dias;
 *   · quem passou do ritmo de compra (sumindo), os que mais compram primeiro;
 *   · reconquista: quem sumiu há mais tempo (perdido), com o bônus de volta;
 *   · cashback vencendo: lembrar o cliente de usar o crédito;
 *   · cliente novo: o pós-venda da 1ª compra;
 *   · orçamento enviado perto de vencer, sem resposta;
 *   · CHEGOU MERCADORIA: entrou estoque de um produto → quem costuma comprá-lo.
 */
import { consulta } from '../banco.js';
import { paraWhats } from '../telefone.js';
import { compradoresDe, somaDias, diasEntre } from './metricas.js';

const primeiroNome = (n) => String(n ?? '').trim().split(/\s+/)[0] || '';

/** As mensagens prontas. `{nome}` é o primeiro nome do cliente; `{empresa}` o nome do negócio. */
export const MODELOS = {
  sumindo: 'Oi {nome}, tudo bem? Aqui é da {empresa}. Faz um tempinho que você não aparece — sentimos sua falta! Chegou coisa nova por aqui, quer que eu te mostre?',
  perdido: 'Oi {nome}! Aqui é da {empresa}. Preparamos uma condição especial para você voltar: me chama aqui que eu te conto. 😊',
  aniversario: 'Feliz aniversário, {nome}! 🎉 Toda a equipe da {empresa} deseja um dia incrível. Passa aqui que tem um mimo te esperando!',
  novo: 'Oi {nome}, aqui é da {empresa}. Obrigado pela compra! Deu tudo certo? Qualquer coisa, é só chamar por aqui.',
  chegou: 'Oi {nome}! Aqui é da {empresa}. Chegou {produto}, que você costuma levar. Quer que eu separe para você?',
  orcamento: 'Oi {nome}, aqui é da {empresa}. Conseguiu ver o orçamento nº {numero}? Ele vale até {validade}. Posso ajudar em alguma dúvida?',
  contato: 'Oi {nome}, aqui é da {empresa}. Tudo bem?',
  // com cashback: o saldo que ele tem é o motivo para voltar
  cashback: 'Oi {nome}, tudo bem? Aqui é da {empresa}. Faz um tempinho que você não aparece! Você tem {saldo} de cashback para usar aqui até {validade}. É só falar seu nome no caixa. 😊',
  volta: 'Oi {nome}! Aqui é da {empresa}. Sentimos sua falta! Deixamos {saldo} de crédito para você usar aqui até {validade}. É só falar seu nome no caixa. 😊',
  vencendo: 'Oi {nome}! Aqui é da {empresa}. Passando para lembrar: seus {saldo} de cashback vencem em {validade}. Aproveita! 😊',
  fiel: 'Oi {nome}! Aqui é da {empresa}. Você é um dos nossos clientes mais especiais — obrigado pela confiança! Se tiver um amigo que gostaria de conhecer a gente, indica? 💚',
};

/** Troca {nome}, {empresa}, {produto}… no texto. Variável que não veio some sem deixar chave. */
export function preenche(texto, vars) {
  return String(texto ?? '').replace(/\{(\w+)\}/g, (_, k) => (k === 'nome' ? primeiroNome(vars.nome) : vars[k] ?? '')).replace(/[ \t]{2,}/g, ' ').trim();
}

export const linkZap = (telefone, mensagem) => {
  const destino = paraWhats(telefone);
  return destino ? `https://wa.me/${destino}?text=${encodeURIComponent(mensagem)}` : null;
};

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dataBr = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');

/** A mensagem de cashback/bônus para um cliente (pura). */
export function mensagemDeCashback(tipo, { nome, empresa, saldo, validade }) {
  return preenche(MODELOS[tipo], { nome, empresa, saldo: reais(saldo), validade: dataBr(validade) });
}

/**
 * As ações do dia. `medidas` vem de clientesComMedidas (já carregado pela
 * tela). `empresa` é o nome que assina as mensagens. `cashback`: os saldos
 * válidos (Map) e quem tem crédito vencendo — quando a empresa usa cashback.
 */
export async function acoesDoDia(casaId, hoje, medidas, { empresa = '', responsavelId = null, cashback = null } = {}) {
  const porId = new Map(medidas.clientes.map((c) => [c.id, c]));
  const item = (c, tipo, extra = {}) => {
    const msg = preenche(MODELOS[tipo], { nome: c.nome, empresa, ...extra });
    return { id: c.id, nome: c.nome, telefone: c.telefone, segmento: c.segmento, total: c.total, compras: c.compras, ofertas: c.ofertas, parado: c.parado, atraso: c.atraso, ritmo: c.ritmo, msg, zap: linkZap(c.telefone, msg), ...extra };
  };

  const contatos = medidas.clientes.filter((c) => c.proximo_contato && c.proximo_contato <= hoje)
    .sort((a, b) => a.proximo_contato.localeCompare(b.proximo_contato))
    .map((c) => item(c, 'contato', { passo: c.proximo_passo, quando: c.proximo_contato, atrasado: c.proximo_contato < hoje }));
  const aniversarios = medidas.clientes.filter((c) => c.aniversarioEm !== null && c.aniversarioEm <= 7)
    .sort((a, b) => a.aniversarioEm - b.aniversarioEm).map((c) => item(c, 'aniversario', { em: c.aniversarioEm }));
  // sumindo com saldo de cashback: a mensagem lembra o crédito (o motivo para voltar)
  const comSaldo = (c, tipo) => {
    const cb = cashback?.saldos?.get(c.id);
    if (!cb) return { ...item(c, tipo), cashback: null };
    const msg = mensagemDeCashback('cashback', { nome: c.nome, empresa, saldo: cb.saldo, validade: cb.validade });
    return { ...item(c, tipo), cashback: cb, msg, zap: linkZap(c.telefone, msg) };
  };
  const sumindo = medidas.clientes.filter((c) => c.segmento === 'sumindo').sort((a, b) => b.total - a.total).slice(0, 12).map((c) => comSaldo(c, 'sumindo'));
  // reconquista: os perdidos que mais compravam (até 1 ano parados)
  const perdidos = medidas.clientes.filter((c) => c.segmento === 'perdido' && c.parado <= 365 && c.compras >= 2).sort((a, b) => b.total - a.total).slice(0, 8).map((c) => comSaldo(c, 'perdido'));
  const porIdC = new Map(medidas.clientes.map((c) => [c.id, c]));
  const vencendo = (cashback?.vencendo ?? []).filter((x) => x.telefone).map((x) => {
    const msg = mensagemDeCashback('vencendo', { nome: x.nome, empresa, saldo: x.saldo, validade: x.validade });
    return { id: x.id, nome: x.nome, telefone: x.telefone, saldo: x.saldo, validade: x.validade, segmento: porIdC.get(x.id)?.segmento ?? null, msg, zap: linkZap(x.telefone, msg) };
  });
  const novos = medidas.clientes.filter((c) => c.segmento === 'novo' && c.parado >= 2 && c.parado <= 20).sort((a, b) => a.parado - b.parado).slice(0, 10).map((c) => item(c, 'novo'));

  const [ops, orcs, chegadas] = await Promise.all([
    consulta(
      `SELECT o.id, o.numero, o.titulo, o.valor::float AS valor, o.etapa, o.proxima_acao, o.proxima_data::text AS proxima_data,
              COALESCE(c.nome, o.contato_nome) AS nome, COALESCE(c.telefone, o.contato_tel) AS telefone
         FROM oportunidade o LEFT JOIN cliente c ON c.id = o.cliente_id
        WHERE o.casa_id = $1 AND o.etapa IN ('contato', 'qualificado', 'orcamento', 'negociacao')
          AND ($3::uuid IS NULL OR o.responsavel_id = $3)
          AND (o.proxima_data <= $2::date OR (o.proxima_data IS NULL AND o.etapa_desde < now() - interval '5 days'))
        ORDER BY o.proxima_data NULLS FIRST LIMIT 20`, [casaId, hoje, responsavelId]),
    consulta(
      `SELECT p.id, p.numero, p.total::float AS total, p.validade::text AS validade, c.id AS cliente_id, c.nome, c.telefone
         FROM proposta p JOIN cliente c ON c.id = p.cliente_id
        WHERE p.casa_id = $1 AND p.status = 'enviado' AND p.validade BETWEEN $2::date - 3 AND $2::date + 3
        ORDER BY p.validade LIMIT 10`, [casaId, hoje]),
    consulta(
      `SELECT DISTINCT ON (e.produto_id) e.produto_id, p.nome, e.criado_em::date::text AS dia, e.quantidade::float AS quantidade
         FROM estoque_movimento e JOIN produto p ON p.id = e.produto_id
        WHERE e.casa_id = $1 AND e.tipo = 'entrada' AND e.quantidade > 0 AND e.criado_em >= $2::date - 7 AND p.ativo
          AND COALESCE(e.motivo, '') NOT ILIKE 'devolu%' AND COALESCE(e.motivo, '') NOT ILIKE 'cancel%'
        ORDER BY e.produto_id, e.criado_em DESC`, [casaId, hoje]),
  ]);

  const oportunidades = ops.rows.map((o) => {
    const msg = preenche(MODELOS.contato, { nome: o.nome, empresa });
    return { ...o, atrasada: !!o.proxima_data && o.proxima_data < hoje, msg, zap: linkZap(o.telefone, msg) };
  });
  const orcamentos = orcs.rows.map((p) => {
    const validade = p.validade.split('-').reverse().join('/');
    const msg = preenche(MODELOS.orcamento, { nome: p.nome, empresa, numero: p.numero, validade });
    return { ...p, vencido: p.validade < hoje, msg, zap: linkZap(p.telefone, msg) };
  });

  // chegou mercadoria: quem compra o produto (e não comprou depois da chegada)
  const compras = await compradoresDe(casaId, chegadas.rows.map((x) => x.produto_id));
  const chegou = chegadas.rows.map((x) => {
    const clientes = compras.filter((b) => b.produto_id === x.produto_id && b.ultima < x.dia)
      .map((b) => porId.get(b.cliente_id)).filter((c) => c && c.telefone)
      .sort((a, b) => b.total - a.total).slice(0, 15)
      .map((c) => item(c, 'chegou', { produto: x.nome, ofertas: c.ofertas }));
    return { produtoId: x.produto_id, produto: x.nome, dia: x.dia, quantidade: x.quantidade, clientes };
  }).filter((x) => x.clientes.length);

  return {
    contatos, oportunidades, aniversarios, sumindo, perdidos, vencendo, novos, orcamentos, chegou,
    total: contatos.length + oportunidades.length + aniversarios.length + sumindo.length + perdidos.length + vencendo.length + novos.length + orcamentos.length + chegou.reduce((s, x) => s + x.clientes.length, 0),
  };
}

/** O resumo curto (painel e WhatsApp do dono). */
export function textoDasAcoes(a) {
  const partes = [];
  if (a.contatos.length) partes.push(`${a.contatos.length} ${a.contatos.length === 1 ? 'contato marcado' : 'contatos marcados'}`);
  if (a.oportunidades.length) partes.push(`${a.oportunidades.length} ${a.oportunidades.length === 1 ? 'oportunidade' : 'oportunidades'} esperando você`);
  if (a.aniversarios.length) partes.push(`${a.aniversarios.length} ${a.aniversarios.length === 1 ? 'aniversário' : 'aniversários'} na semana`);
  if (a.sumindo.length) partes.push(`${a.sumindo.length} ${a.sumindo.length === 1 ? 'cliente sumindo' : 'clientes sumindo'}`);
  if (a.perdidos?.length) partes.push(`${a.perdidos.length} ${a.perdidos.length === 1 ? 'cliente para reconquistar' : 'clientes para reconquistar'}`);
  if (a.vencendo?.length) partes.push(`${a.vencendo.length} ${a.vencendo.length === 1 ? 'cashback vencendo' : 'cashbacks vencendo'}`);
  if (a.orcamentos.length) partes.push(`${a.orcamentos.length} ${a.orcamentos.length === 1 ? 'orçamento vencendo' : 'orçamentos vencendo'}`);
  const ch = a.chegou.reduce((s, x) => s + x.clientes.length, 0);
  if (ch) partes.push(`${ch} ${ch === 1 ? 'cliente' : 'clientes'} para avisar da mercadoria nova`);
  return partes;
}

export { somaDias, diasEntre };
