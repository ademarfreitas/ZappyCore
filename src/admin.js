/**
 * Console do Zappy Core: quem são os clientes, quanto rendem, quanto custam e
 * quem precisa de atenção hoje. Só para os telefones em ADMIN_TELEFONES.
 *
 * Três ideias de gestão de SaaS, aplicadas aos dados que o produto já grava:
 *
 *   1. RECEITA RECORRENTE (MRR): o mensal conta o preço; o anual, 1/12 do ano.
 *      Teste grátis não é receita. Plano contratado sem ciclo conta como mensal.
 *
 *   2. SAÚDE (0–100): recência + frequência de uso + amplitude (quantos
 *      módulos usa) + situação da conta. Cliente que some antes de cancelar
 *      avisa pela frequência, não pelo pagamento — é o sinal que chega primeiro.
 *
 *   3. TRIAGEM: uma fila de "o que fazer hoje", com motivo, prioridade e a
 *      mensagem pronta para o WhatsApp do cliente. Converter o teste, fazer o
 *      onboarding de quem não começou, renovar antes de vencer, recuperar quem
 *      venceu, segurar quem sumiu, rever quem custa mais do que paga, oferecer
 *      o plano de cima para quem encostou no limite.
 *
 * Custo por cliente (o que se consegue medir hoje, sem infraestrutura fixa):
 *   · WhatsApp: a parte dele no custo real do mês (a franquia de 1.000 é do
 *     número, então o custo acima dela é rateado pelo uso) + as mensagens-modelo;
 *   · IA: tokens de leitura de foto (Claude) e minutos de áudio (Groq);
 *   · notas fiscais de produção (provedor, ≈ R$ 0,14 cada).
 * Os preços são constantes aqui, com o câmbio em ADMIN_CAMBIO (padrão 5,50).
 *
 * Contas de teste (telefones 5500000…, 55349000… — scripts e suítes) ficam
 * fora dos números, a não ser que se peça para incluir.
 */
import { consulta } from './banco.js';
import { PLANOS, planoEfetivo, diasAte } from './planos.js';
import { FRANQUIA, PRECO_MENSAGEM, PRECO_MARKETING, USO_JUSTO_PCT } from './envios.js';

// ------------------------------------------------------------ acesso

/** Os telefones com acesso ao console (só dígitos). Vazio = ninguém. */
export function telefonesAdmin() {
  return String(process.env.ADMIN_TELEFONES ?? '').split(/[\s,;]+/).map((t) => t.replace(/\D/g, '')).filter((t) => t.length >= 10);
}
export const ehAdmin = (telefone) => !!telefone && telefonesAdmin().includes(String(telefone).replace(/\D/g, ''));
/** Sessão mais velha que isto pede um link novo (comando "admin" no WhatsApp). */
export const HORAS_DA_SESSAO_ADMIN = 12;

export const ehContaDeTeste = (telefone) => /^55(00000|349000)/.test(String(telefone ?? ''));

// ------------------------------------------------------------ custos

/**
 * As premissas de preço (tabela admin_parametro, editáveis no console). Estes
 * são os valores de quando o banco ainda não tem a linha.
 */
export const PARAMETROS_PADRAO = {
  cambio_usd: 5.5,
  meta_preco_mensagem: PRECO_MENSAGEM,   // R$ por resposta do bot (mensagem de serviço), Brasil
  meta_franquia: FRANQUIA,               // respostas grátis por mês, por número
  meta_cobra_desde: '2026-10-01',        // antes disso a Meta não cobrava a resposta
  meta_preco_marketing: PRECO_MARKETING, // R$ por mensagem de marketing (campanha com crédito)
  whatsapp_uso_justo_pct: USO_JUSTO_PCT, // % do preço do plano que as respostas podem custar no mês
  claude_entrada_usd_milhao: 4,         // Claude Opus 5.5 (o principal da leitura; o rápido entra convertido a este preço)
  claude_saida_usd_milhao: 20,
  groq_audio_usd_hora: 0.04,             // Whisper large-v3-turbo, transcrição de áudio
  nota_fiscal_reais: 0.14,               // Focus NFe, por nota de produção
};
export const PARAMETROS = {
  cambio_usd: { rotulo: 'Câmbio (R$ por US$)', min: 1, max: 20 },
  meta_preco_mensagem: { rotulo: 'Meta: R$ por resposta do bot', min: 0, max: 5 },
  meta_franquia: { rotulo: 'Meta: respostas grátis por mês', min: 0, max: 1000000, inteiro: true },
  meta_cobra_desde: { rotulo: 'Meta: cobra as respostas a partir de', data: true },
  meta_preco_marketing: { rotulo: 'Meta: R$ por mensagem de marketing (campanha)', min: 0, max: 5 },
  whatsapp_uso_justo_pct: { rotulo: 'Uso justo: % do plano que as respostas podem custar no mês (0 = sem trava)', min: 0, max: 100 },
  claude_entrada_usd_milhao: { rotulo: 'Claude: US$ por milhão de tokens de entrada', min: 0, max: 1000 },
  claude_saida_usd_milhao: { rotulo: 'Claude: US$ por milhão de tokens de saída', min: 0, max: 1000 },
  groq_audio_usd_hora: { rotulo: 'Groq: US$ por hora de áudio', min: 0, max: 100 },
  nota_fiscal_reais: { rotulo: 'Focus NFe: R$ por nota fiscal', min: 0, max: 100 },
};
const cent = (v) => Math.round(Number(v) * 100) / 100;

export async function parametros() {
  const r = await consulta('SELECT chave, valor FROM admin_parametro').catch(() => ({ rows: [] }));
  const p = { ...PARAMETROS_PADRAO };
  for (const x of r.rows) {
    if (!(x.chave in p)) continue;
    p[x.chave] = PARAMETROS[x.chave].data ? x.valor : Number(x.valor);
  }
  return p;
}

/** Valida e grava as premissas. Devolve { ok } ou { erros }. */
export async function salvaParametros(entrada) {
  const erros = {}; const valores = {};
  for (const [k, def] of Object.entries(PARAMETROS)) {
    const t = String(entrada[k] ?? '').trim().replace(',', '.');
    if (!t) continue;
    if (def.data) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) erros[k] = 'Data no formato AAAA-MM-DD.';
      else valores[k] = t;
      continue;
    }
    const n = Number(t);
    if (!Number.isFinite(n) || n < def.min || n > def.max || (def.inteiro && !Number.isInteger(n))) erros[k] = `Entre ${def.min} e ${def.max}.`;
    else valores[k] = String(n);
  }
  if (Object.keys(erros).length) return { erros };
  for (const [k, v] of Object.entries(valores)) {
    await consulta(`INSERT INTO admin_parametro (chave, valor) VALUES ($1, $2)
      ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`, [k, v]);
  }
  return { ok: true };
}

export async function custosFixos() {
  const r = await consulta('SELECT id, nome, fornecedor, valor_mensal, ativo FROM admin_custo_fixo ORDER BY ativo DESC, valor_mensal DESC, nome')
    .catch(() => ({ rows: [] }));
  return r.rows.map((x) => ({ ...x, valor_mensal: Number(x.valor_mensal) }));
}

export async function salvaCustoFixo(e, id = null) {
  const nome = String(e.nome ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const fornecedor = String(e.fornecedor ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) || null;
  const valor = Number(String(e.valor_mensal ?? '').replace(/\./g, '').replace(',', '.'));
  const erros = {};
  if (nome.length < 2) erros.nome = 'Dê um nome (ex.: Cloud Run).';
  if (!Number.isFinite(valor) || valor < 0 || valor > 1000000) erros.valor_mensal = 'Valor mensal em reais (ex.: 120,00).';
  if (Object.keys(erros).length) return { erros };
  if (id) {
    const r = await consulta(`UPDATE admin_custo_fixo SET nome = $2, fornecedor = $3, valor_mensal = $4, ativo = $5, atualizado_em = now() WHERE id = $1`,
      [id, nome, fornecedor, cent(valor), e.ativo !== '0']);
    return r.rowCount ? { ok: true } : { erros: { _: 'Custo não encontrado.' } };
  }
  await consulta('INSERT INTO admin_custo_fixo (nome, fornecedor, valor_mensal) VALUES ($1, $2, $3)', [nome, fornecedor, cent(valor)]);
  return { ok: true };
}

export async function removeCustoFixo(id) {
  return (await consulta('DELETE FROM admin_custo_fixo WHERE id = $1', [id])).rowCount > 0;
}

/**
 * O custo variável de um cliente no mês, por item.
 *   · WhatsApp: a Meta cobra as RESPOSTAS DO BOT (mensagens enviadas pelo Zappy
 *     Core) a partir de `meta_cobra_desde`, com uma franquia mensal POR NÚMERO —
 *     o que passou da franquia é rateado pelo uso de cada cliente. As mensagens
 *     que o cliente manda ao bot são grátis. Mensagem-modelo (código de login)
 *     é cobrada sempre.
 *   · IA: tokens do Claude (foto e PDF) e horas de áudio na Groq, no câmbio.
 *   · Notas fiscais de produção.
 * `opcoes`: { totalServico (respostas de todos no mês), par (premissas), mes ('YYYY-MM') }.
 * Aceita só o número (totalServico), com as premissas padrão.
 */
export function custoDoCliente({ servico = 0, modelo = 0, proativo = 0, marketing = 0, tokensEntrada = 0, tokensSaida = 0, segundosAudio = 0, notas = 0 }, opcoes = {}) {
  const o = typeof opcoes === 'number' ? { totalServico: opcoes } : opcoes;
  const par = o.par ?? PARAMETROS_PADRAO;
  const total = o.totalServico ?? servico;
  const cobra = !o.mes || `${o.mes}-01` >= String(par.meta_cobra_desde);
  const pagas = cobra ? Math.max(0, total - par.meta_franquia) : 0;
  const respostas = total > 0 ? servico * (pagas / total) * par.meta_preco_mensagem : 0;
  // o que o Zappy manda por conta própria (resumo, alerta, proposta, régua) conta inteiro; a
  // campanha paga com crédito, pelo preço de marketing (o crédito vendido cobre — creditos.js)
  const modelos = (modelo + proativo) * par.meta_preco_mensagem + marketing * (par.meta_preco_marketing ?? PRECO_MARKETING);
  const iaFoto = ((tokensEntrada / 1e6) * par.claude_entrada_usd_milhao + (tokensSaida / 1e6) * par.claude_saida_usd_milhao) * par.cambio_usd;
  const iaAudio = (segundosAudio / 3600) * par.groq_audio_usd_hora * par.cambio_usd;
  const fiscal = notas * par.nota_fiscal_reais;
  const variavel = respostas + modelos + iaFoto + iaAudio + fiscal;
  return {
    whatsappRespostas: cent(respostas), whatsappModelos: cent(modelos), whatsapp: cent(respostas + modelos),
    iaFoto: cent(iaFoto), iaAudio: cent(iaAudio), ia: cent(iaFoto + iaAudio),
    fiscal: cent(fiscal), variavel: cent(variavel), fixo: 0, total: cent(variavel),
  };
}

/** Receita recorrente mensal de um cliente (MRR). Teste e sem plano: zero. */
export function receitaMensal(plano) {
  if (!plano || plano.leitura || plano.emTeste || !PLANOS[plano.codigo] || plano.codigo !== plano.contratado) return 0;
  const p = PLANOS[plano.codigo];
  return cent(plano.ciclo === 'anual' ? p.anual / 12 : p.mensal);
}

// ------------------------------------------------------------ saúde e fase

/**
 * Saúde de 0 a 100 e a faixa. Pesos (documentados porque decidem a triagem):
 *   recência 30 · frequência (dias com uso nos últimos 14) 30 ·
 *   amplitude (módulos usados em 30 dias) 20 · situação da conta 20.
 */
export function saude({ diasSemUso, dias14, modulos, situacao }) {
  const recencia = diasSemUso === null ? 0 : diasSemUso <= 1 ? 30 : diasSemUso <= 3 ? 25 : diasSemUso <= 7 ? 18 : diasSemUso <= 14 ? 8 : 0;
  const frequencia = Math.min(30, Math.round((dias14 / 10) * 30));
  const amplitude = Math.min(20, modulos * 5);
  const conta = { pagante: 20, renovando: 12, teste: 10, vencido: 0, sem_plano: 0 }[situacao] ?? 0;
  const nota = recencia + frequencia + amplitude + conta;
  return { nota, faixa: nota >= 70 ? 'saudavel' : nota >= 40 ? 'atencao' : 'risco', partes: { recencia, frequencia, amplitude, conta } };
}

/**
 * A fase do cliente no ciclo de vida — a primeira pergunta de qualquer
 * conversa com ele. Ordem importa: quem nunca usou é "nunca usou" mesmo em teste.
 */
export function fase({ plano, diasSemUso, notaSaude, pagoHaDias }) {
  if (plano.emTeste) return diasSemUso === null ? 'nunca_usou' : 'teste';
  if (plano.venceu) return 'vencido';
  if (plano.leitura) return diasSemUso === null ? 'nunca_usou' : 'sem_plano';
  if (notaSaude < 40) return 'risco';
  if (pagoHaDias !== null && pagoHaDias <= 30) return 'novo';
  return 'ativo';
}

export const FASES = {
  teste: { rotulo: 'Em teste', selo: 'med', ordem: 1 },
  nunca_usou: { rotulo: 'Nunca usou', selo: 'alto', ordem: 2 },
  novo: { rotulo: 'Novo pagante', selo: 'bom', ordem: 3 },
  ativo: { rotulo: 'Ativo', selo: 'bom', ordem: 4 },
  risco: { rotulo: 'Em risco', selo: 'alto', ordem: 5 },
  vencido: { rotulo: 'Vencido', selo: 'alto', ordem: 6 },
  sem_plano: { rotulo: 'Teste acabou', selo: 'neutro', ordem: 7 },
};
export const FAIXAS = {
  saudavel: { rotulo: 'Saudável', selo: 'bom' },
  atencao: { rotulo: 'Atenção', selo: 'med' },
  risco: { rotulo: 'Risco', selo: 'alto' },
};

// ------------------------------------------------------------ triagem

const primeiroNome = (n) => String(n ?? '').trim().split(/\s+/)[0] || '';
const reais = (v) => `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * O que fazer com este cliente hoje: [{ tipo, prioridade (1 alta · 3 baixa),
 * motivo, acao, mensagem }]. A mensagem é o rascunho para o WhatsApp dele.
 */
export function triagem(c) {
  const itens = [];
  const oi = `Oi, ${primeiroNome(c.titular)}! Aqui é do Zappy Core.`;
  const add = (tipo, prioridade, motivo, acao, mensagem) => itens.push({ tipo, prioridade, motivo, acao, mensagem });
  const p = c.plano;

  if (p.emTeste && p.testeRestam !== null && p.testeRestam <= 2) {
    add('converter', 1, `Teste grátis acaba ${p.testeRestam <= 0 ? 'hoje' : `em ${p.testeRestam} dia${p.testeRestam === 1 ? '' : 's'}`}.`,
      'Converter: mostrar o que ele já registrou e oferecer o plano.',
      `${oi} Seu teste grátis termina ${p.testeRestam <= 0 ? 'hoje' : 'em breve'}. Quer que eu te ajude a escolher o plano? Você não perde nada do que já registrou.`);
  }
  if ((p.emTeste || c.fase === 'nunca_usou') && (c.diasSemUso === null ? c.diasDeConta >= 2 : c.diasSemUso >= 3)) {
    add('onboarding', 1, c.diasSemUso === null ? `Criou a conta há ${c.diasDeConta} dias e nunca usou.` : `Em teste e parado há ${c.diasSemUso} dias.`,
      'Onboarding: ajudar a fazer o primeiro lançamento.',
      `${oi} Vi que você começou a usar e queria te ajudar a tirar o máximo. Experimente mandar: "vendi 150 pro João no pix". Posso te ajudar em algo?`);
  }
  if (!p.emTeste && !p.leitura && p.restam !== null && p.restam <= 7) {
    add('renovar', p.restam <= 2 ? 1 : 2, `Plano ${p.cicloNome?.toLowerCase() ?? ''} vence ${p.restam <= 0 ? 'hoje' : `em ${p.restam} dia${p.restam === 1 ? '' : 's'}`}.`,
      'Renovar antes de vencer (e oferecer o anual, se é mensal).',
      `${oi} Seu plano ${PLANOS[p.codigo]?.nome ?? ''} vence em ${p.ate?.split('-').reverse().join('/')}. Quer renovar${p.ciclo === 'mensal' ? ' — ou passar para o anual, que sai por 10 mensalidades' : ''}?`);
  }
  if (p.venceu && p.restam !== null && p.restam >= -30) {
    add('recuperar', 1, `Plano venceu há ${-p.restam} dia${p.restam === -1 ? '' : 's'}; a conta está somente leitura.`,
      'Recuperar: renovar com o histórico intacto.',
      `${oi} Seu plano venceu e a conta ficou só para consulta — nada foi apagado. Quer renovar para voltar a lançar?`);
  }
  if (c.fase === 'sem_plano' && c.testeFim && diasAte(c.testeFim, c.hoje) >= -14) {
    add('recuperar_teste', 2, `Teste acabou há ${-diasAte(c.testeFim, c.hoje)} dias sem contratar${c.diasSemUso !== null ? `; usou em ${c.dias30} dia${c.dias30 === 1 ? '' : 's'} do último mês` : ''}.`,
      'Entender o motivo e oferecer ajuda ou condição.',
      `${oi} Seu teste terminou. Posso saber o que faltou para você continuar? Se quiser, te ajudo a configurar.`);
  }
  if ((c.fase === 'ativo' || c.fase === 'novo' || c.fase === 'risco') && c.diasSemUso !== null && c.diasSemUso >= 14) {
    add('reengajar', 2, `Pagante sem usar há ${c.diasSemUso} dias.`,
      'Risco de cancelamento: perguntar o que travou.',
      `${oi} Faz um tempinho que você não lança nada. Aconteceu alguma coisa? Posso te ajudar a retomar.`);
  }
  if (p.contratado && !p.venceu && !p.emTeste && (!p.ciclo || !p.ate)) {
    add('assinatura', 2, `Plano ${PLANOS[p.codigo]?.nome ?? ''} sem ${!p.ciclo ? 'ciclo (mensal ou anual)' : ''}${!p.ciclo && !p.ate ? ' nem ' : ''}${!p.ate ? 'vencimento' : ''} definido.`,
      'Ajustar a assinatura na ficha: mensal ou anual e a data de vencimento.', null);
  }
  if (c.receita > 0 && c.custo.total > c.receita) {
    add('margem', 2, `Custa ${reais(c.custo.total)} no mês e paga ${reais(c.receita)}.`,
      'Rever: uso muito acima do plano (fotos, áudios, mensagens).', null);
  } else if (c.receita > 0 && c.custo.whatsapp > c.receita * 0.15) {
    // o WhatsApp sozinho passou de 15% do que a empresa paga: o uso justo trava em 30% (envios.js)
    add('margem', 2, `WhatsApp custou ${reais(c.custo.whatsapp)} no mês (${Math.round((c.custo.whatsapp / c.receita) * 100)}% do que paga).`,
      'Acompanhar: muitas respostas do bot ou muito envio proativo. O uso justo trava as respostas em 30% do plano.', null);
  } else if (c.receita === 0 && c.custo.total >= 5) {
    add('margem', 3, `Sem receita e já custou ${reais(c.custo.total)} no mês.`, 'Acompanhar: uso alto em teste ou sem plano.', null);
  }
  const perto = c.limites.filter((l) => l.max !== Infinity && l.max > 0 && l.usado / l.max >= 0.8);
  if (!p.leitura && perto.length && c.proximoPlano) {
    add('upsell', 3, `Perto do limite: ${perto.map((l) => `${l.nome} ${l.usado}/${l.max}`).join(', ')}.`,
      `Oferecer o ${c.proximoPlano.nome}.`,
      `${oi} Vi que você está chegando no limite do seu plano (${perto.map((l) => l.nome).join(', ')}). O ${c.proximoPlano.nome} tem mais espaço — quer que eu te conte?`);
  }
  return itens.sort((a, b) => a.prioridade - b.prioridade);
}

// ------------------------------------------------------------ consultas

const MODULOS = ['vendas', 'financeiro', 'estoque', 'orcamentos', 'fiscal', 'fotos', 'audios'];
export const NOMES_DOS_MODULOS = { vendas: 'Vendas', financeiro: 'Financeiro', estoque: 'Estoque', orcamentos: 'Orçamentos', fiscal: 'Notas fiscais', fotos: 'Fotos', audios: 'Áudios' };

/**
 * Todos os clientes com o que o console mostra. `mes` = 'YYYY-MM' (uso e custo
 * daquele mês); receita, saúde e triagem são sempre de hoje.
 */
export async function clientes(hoje, { mes = hoje.slice(0, 7), incluiTeste = false } = {}) {
  const ini = `${mes}-01`;
  const r = await consulta(
    `WITH tit AS (
        SELECT DISTINCT ON (casa_id) casa_id, nome, telefone FROM pessoa WHERE papel = 'titular' ORDER BY casa_id, criada_em),
      pes AS (SELECT casa_id, count(*) AS n, array_agg(telefone) FILTER (WHERE telefone IS NOT NULL) AS tels FROM pessoa GROUP BY 1),
      -- dia de uso = mensagem no WhatsApp OU lançamento pelo site (venda, movimento)
      ativ AS (
        SELECT p.casa_id, u.dia FROM uso u JOIN pessoa p ON p.telefone = u.telefone
        UNION SELECT casa_id, (criado_em AT TIME ZONE 'America/Sao_Paulo')::date FROM venda WHERE criado_em > now() - interval '180 days'
        UNION SELECT casa_id, (criado_em AT TIME ZONE 'America/Sao_Paulo')::date FROM movimento WHERE criado_em > now() - interval '180 days'),
      u AS (
        SELECT a.casa_id,
               (SELECT SUM(x.mensagens) FROM uso x JOIN pessoa px ON px.telefone = x.telefone
                 WHERE px.casa_id = a.casa_id AND x.dia >= $1::date AND x.dia < ($1::date + interval '1 month')) AS recebidas,
               COUNT(DISTINCT a.dia) FILTER (WHERE a.dia > $2::date - 14) AS dias14,
               COUNT(DISTINCT a.dia) FILTER (WHERE a.dia > $2::date - 30) AS dias30,
               MAX(a.dia)::text AS ultimo
          FROM ativ a WHERE a.dia <= $2::date GROUP BY 1),
      e AS (SELECT casa_id, SUM(enviadas) FILTER (WHERE tipo = 'servico') AS servico, SUM(enviadas) FILTER (WHERE tipo = 'modelo') AS modelo,
                   SUM(enviadas) FILTER (WHERE tipo = 'proativo') AS proativo, SUM(enviadas) FILTER (WHERE tipo = 'marketing') AS marketing
              FROM envio_mes WHERE mes = $1::date GROUP BY 1),
      ia AS (SELECT casa_id, fotos, audios, segundos_audio, tokens_entrada, tokens_saida FROM uso_ia WHERE mes = $1::date),
      nf AS (SELECT casa_id,
                    count(*) FILTER (WHERE ambiente = 'producao' AND status IN ('autorizada', 'cancelada') AND emitida_em >= $1::date AND emitida_em < $1::date + interval '1 month') AS notas,
                    count(*) FILTER (WHERE criado_em > now() - interval '30 days') AS notas30
               FROM nota_fiscal GROUP BY 1),
      v AS (SELECT casa_id, count(*) FILTER (WHERE criado_em > now() - interval '30 days') AS vendas30,
                   COALESCE(SUM(total) FILTER (WHERE status = 'confirmada' AND data >= $1::date AND data < $1::date + interval '1 month'), 0) AS faturamento
              FROM venda GROUP BY 1),
      m AS (SELECT casa_id, count(*) AS mov30 FROM movimento WHERE criado_em > now() - interval '30 days' AND venda_id IS NULL GROUP BY 1),
      es AS (SELECT casa_id, count(*) AS est30 FROM estoque_movimento WHERE criado_em > now() - interval '30 days' AND venda_id IS NULL GROUP BY 1),
      pr AS (SELECT casa_id, count(*) AS orc30 FROM proposta WHERE criado_em > now() - interval '30 days' GROUP BY 1),
      ia30 AS (SELECT casa_id, SUM(fotos) AS fotos30, SUM(audios) AS audios30 FROM uso_ia WHERE mes >= date_trunc('month', $2::date - 30) GROUP BY 1),
      cad AS (SELECT c.id AS casa_id,
                     (SELECT count(*) FROM cliente x WHERE x.casa_id = c.id) AS clientes,
                     (SELECT count(*) FROM fornecedor x WHERE x.casa_id = c.id) AS fornecedores,
                     (SELECT count(*) FROM produto x WHERE x.casa_id = c.id AND x.tipo = 'produto' AND x.ativo) AS produtos
                FROM casa c)
     SELECT c.id, c.negocio_nome, c.nome, c.cnpj, c.criada_em::date::text AS criada, c.plano, c.plano_ate, c.plano_ciclo, c.plano_desde, c.teste_ate,
            tit.nome AS titular, tit.telefone, pes.n AS pessoas,
            u.recebidas, u.dias14, u.dias30, u.ultimo,
            e.servico, e.modelo, ia.fotos, ia.audios, ia.segundos_audio, ia.tokens_entrada, ia.tokens_saida,
            nf.notas, nf.notas30, v.vendas30, v.faturamento, m.mov30, es.est30, pr.orc30, ia30.fotos30, ia30.audios30,
            cad.clientes, cad.fornecedores, cad.produtos,
            (SELECT min(criado_em)::date::text FROM plano_historico h WHERE h.casa_id = c.id AND h.para <> 'nenhum' AND h.origem <> 'cadastro') AS primeiro_pagamento
       FROM casa c
       LEFT JOIN tit ON tit.casa_id = c.id LEFT JOIN pes ON pes.casa_id = c.id LEFT JOIN u ON u.casa_id = c.id
       LEFT JOIN e ON e.casa_id = c.id LEFT JOIN ia ON ia.casa_id = c.id LEFT JOIN nf ON nf.casa_id = c.id
       LEFT JOIN v ON v.casa_id = c.id LEFT JOIN m ON m.casa_id = c.id LEFT JOIN es ON es.casa_id = c.id
       LEFT JOIN pr ON pr.casa_id = c.id LEFT JOIN ia30 ON ia30.casa_id = c.id LEFT JOIN cad ON cad.casa_id = c.id`,
    [ini, hoje]);

  const [par, fixos] = await Promise.all([parametros(), custosFixos()]);
  // o rateio da franquia usa TODO o envio do mês (inclusive teste): a franquia é do número
  const servicoDoNumero = r.rows.reduce((s, x) => s + Number(x.servico ?? 0), 0);
  const todos = r.rows.map((x) => montaCliente(x, hoje, servicoDoNumero, par, mes));
  // custo fixo: rateado igualmente entre os clientes PAGANTES de verdade (conta de teste não entra)
  const fixoMensal = cent(fixos.filter((f) => f.ativo).reduce((s, f) => s + f.valor_mensal, 0));
  const pagantes = todos.filter((c) => c.receita > 0 && !c.teste);
  const fixoPorPagante = pagantes.length ? fixoMensal / pagantes.length : 0;
  for (const c of pagantes) {
    c.custo.fixo = cent(fixoPorPagante);
    c.custo.total = cent(c.custo.variavel + c.custo.fixo);
  }
  for (const c of todos) {
    c.margem = cent(c.receita - c.custo.total);
    c.margemPct = c.receita > 0 ? Math.round((c.margem / c.receita) * 100) : null;
    c.triagem = triagem(c);
  }
  return {
    mes, hoje, servicoDoNumero, par, fixos, fixoMensal, fixoSemRateio: pagantes.length ? 0 : fixoMensal,
    lista: todos.filter((c) => incluiTeste || !c.teste),
  };
}

const num = (v) => Number(v ?? 0);

/** Como o cliente paga: mensal, anual, não definido (contratado sem ciclo), teste ou sem plano. */
export function cobranca(plano) {
  if (plano.emTeste) return 'teste';
  if (plano.leitura) return plano.venceu ? 'vencido' : 'sem_plano';
  return plano.ciclo ?? 'nao_definido';
}

function montaCliente(x, hoje, servicoDoNumero, par, mes) {
  const plano = planoEfetivo(x, hoje);
  const diasSemUso = x.ultimo ? -diasAte(x.ultimo, hoje) : null;
  const usados = {
    vendas: num(x.vendas30) > 0, financeiro: num(x.mov30) > 0, estoque: num(x.est30) > 0, orcamentos: num(x.orc30) > 0,
    fiscal: num(x.notas30) > 0, fotos: num(x.fotos30) > 0, audios: num(x.audios30) > 0,
  };
  const modulos = MODULOS.filter((k) => usados[k]);
  const situacao = plano.emTeste ? 'teste' : plano.venceu ? 'vencido' : plano.leitura ? 'sem_plano'
    : plano.restam !== null && plano.restam <= 7 ? 'renovando' : 'pagante';
  const s = saude({ diasSemUso, dias14: num(x.dias14), modulos: modulos.length, situacao });
  const pagoDesde = x.primeiro_pagamento ?? (plano.contratado && plano.desde ? plano.desde : null);
  const receita = receitaMensal(plano);
  const uso = { servico: num(x.servico), modelo: num(x.modelo), proativo: num(x.proativo), marketing: num(x.marketing), tokensEntrada: num(x.tokens_entrada), tokensSaida: num(x.tokens_saida),
    segundosAudio: num(x.segundos_audio), notas: num(x.notas) };
  const custo = custoDoCliente(uso, { totalServico: servicoDoNumero, par, mes });
  const lim = plano.limites ?? {};
  const limites = [
    { nome: 'clientes', usado: num(x.clientes), max: lim.clientes ?? Infinity },
    { nome: 'fornecedores', usado: num(x.fornecedores), max: lim.fornecedores ?? Infinity },
    { nome: 'produtos', usado: num(x.produtos), max: lim.produtos ?? Infinity },
    { nome: 'pessoas', usado: num(x.pessoas), max: lim.pessoas ?? Infinity },
    { nome: 'fotos', usado: num(x.fotos), max: lim.fotos ?? Infinity },
    { nome: 'notas fiscais', usado: num(x.notas), max: lim.notas ?? Infinity },
  ];
  const ordem = ['essencial', 'empresa', 'pdv', 'crm'];
  const i = ordem.indexOf(plano.codigo);
  const proximoPlano = i >= 0 && i < ordem.length - 1 ? PLANOS[ordem[i + 1]] : null;
  const c = {
    id: x.id, empresa: x.negocio_nome || x.nome || '(sem nome)', titular: x.titular, telefone: x.telefone, cnpj: x.cnpj,
    criada: x.criada, diasDeConta: -diasAte(x.criada, hoje), pessoas: num(x.pessoas), hoje,
    testeFim: x.teste_ate ?? null,
    plano, cobranca: cobranca(plano), receita, custo, margem: cent(receita - custo.total), margemPct: null, uso,
    recebidas: num(x.recebidas), enviadas: num(x.servico), modelos: num(x.modelo), fotos: num(x.fotos), audios: num(x.audios), notas: num(x.notas),
    minutosAudio: Math.round(num(x.segundos_audio) / 60),
    faturamento: num(x.faturamento),
    ultimo: x.ultimo, diasSemUso, dias14: num(x.dias14), dias30: num(x.dias30), modulos,
    saude: s, limites, proximoPlano, teste: ehContaDeTeste(x.telefone),
  };
  c.fase = fase({ plano, diasSemUso, notaSaude: s.nota, pagoHaDias: pagoDesde ? -diasAte(pagoDesde, hoje) : null });
  c.triagem = [];   // depois do rateio do custo fixo (a margem entra na triagem)
  return c;
}

/** Os números do topo: receita, base, conversão, uso, custo e margem. */
export function indicadores(dados) {
  const l = dados.lista;
  const par = dados.par ?? PARAMETROS_PADRAO;
  const pagantes = l.filter((c) => c.receita > 0);
  const mrr = cent(pagantes.reduce((s, c) => s + c.receita, 0));
  const custoVariavel = cent(l.reduce((s, c) => s + c.custo.variavel, 0));
  const custoFixo = dados.fixoMensal ?? 0;
  const custo = cent(custoVariavel + custoFixo);
  const porPlano = {};
  for (const c of pagantes) {
    const k = c.plano.codigo;
    porPlano[k] ??= { clientes: 0, mrr: 0, mensal: 0, anual: 0, nao_definido: 0 };
    porPlano[k].clientes++;
    porPlano[k].mrr = cent(porPlano[k].mrr + c.receita);
    porPlano[k][c.cobranca] = (porPlano[k][c.cobranca] ?? 0) + 1;
  }
  const porFase = Object.fromEntries(Object.keys(FASES).map((k) => [k, l.filter((c) => c.fase === k).length]));
  const porFaixa = Object.fromEntries(Object.keys(FAIXAS).map((k) => [k, pagantes.filter((c) => c.saude.faixa === k).length]));
  // conversão: dos testes que ACABARAM nos últimos 90 dias, quantos contrataram
  const acabaram = l.filter((c) => c.testeFim && c.testeFim < dados.hoje && diasAte(c.testeFim, dados.hoje) >= -90);
  const converteram = acabaram.filter((c) => c.plano.contratado);
  const emRisco = cent(l.filter((c) => c.receita > 0 && (c.fase === 'risco' || (c.plano.restam !== null && c.plano.restam <= 7))).reduce((s, c) => s + c.receita, 0));
  const soma = (f) => cent(l.reduce((s, c) => s + f(c), 0));
  return {
    mrr, arr: cent(mrr * 12), pagantes: pagantes.length, arpa: pagantes.length ? cent(mrr / pagantes.length) : 0,
    clientes: l.length, emTeste: l.filter((c) => c.plano.emTeste).length,
    novosNoMes: l.filter((c) => c.criada?.startsWith(dados.mes)).length,
    conversao: acabaram.length ? Math.round((converteram.length / acabaram.length) * 100) : null, testesAcabados: acabaram.length,
    receitaEmRisco: emRisco,
    anuais: pagantes.filter((c) => c.cobranca === 'anual').length, mensais: pagantes.filter((c) => c.cobranca === 'mensal').length,
    naoDefinidos: pagantes.filter((c) => c.cobranca === 'nao_definido').length,
    recebidas: l.reduce((s, c) => s + c.recebidas, 0), enviadas: l.reduce((s, c) => s + c.enviadas, 0),
    franquiaSobra: Math.max(0, par.meta_franquia - dados.servicoDoNumero),
    custo, custoVariavel, custoFixo,
    custoWhatsapp: soma((c) => c.custo.whatsapp), custoIa: soma((c) => c.custo.ia), custoFiscal: soma((c) => c.custo.fiscal),
    margem: cent(mrr - custo), margemPct: mrr ? Math.round(((mrr - custo) / mrr) * 100) : null,
    notas: l.reduce((s, c) => s + c.notas, 0),
    porPlano, porFase, porFaixa,
    fila: l.flatMap((c) => c.triagem.map((t) => ({ ...t, cliente: c }))).sort((a, b) => a.prioridade - b.prioridade || b.cliente.receita - a.cliente.receita),
  };
}

/**
 * A aba Custos: quanto cada plano rende e quanto custa, e quanto se paga a
 * cada fornecedor no mês — com volume, preço unitário e total.
 *
 * Grupos: os quatro planos (só quem paga), "Teste grátis" (custo de aquisição:
 * custa e ainda não paga) e "Sem plano" (somente leitura ou vencido).
 */
export function relatorioDeCustos(dados) {
  const par = dados.par ?? PARAMETROS_PADRAO;
  const grupos = [...Object.keys(PLANOS).map((k) => [k, PLANOS[k].nome]), ['teste', 'Teste grátis'], ['sem_plano', 'Sem plano / vencido']];
  const grupoDe = (c) => (c.receita > 0 ? c.plano.codigo : c.plano.emTeste ? 'teste' : 'sem_plano');
  const porPlano = grupos.map(([k, nome]) => {
    const cs = dados.lista.filter((c) => grupoDe(c) === k);
    const s = (f) => cent(cs.reduce((t, c) => t + f(c), 0));
    const receita = s((c) => c.receita);
    const custo = s((c) => c.custo.total);
    return {
      grupo: k, nome, clientes: cs.length,
      mensal: cs.filter((c) => c.cobranca === 'mensal').length, anual: cs.filter((c) => c.cobranca === 'anual').length,
      naoDefinido: cs.filter((c) => c.cobranca === 'nao_definido').length,
      precoMensal: PLANOS[k]?.mensal ?? null, precoAnual: PLANOS[k]?.anual ?? null,
      receita, whatsapp: s((c) => c.custo.whatsapp), iaFoto: s((c) => c.custo.iaFoto), iaAudio: s((c) => c.custo.iaAudio),
      fiscal: s((c) => c.custo.fiscal), fixo: s((c) => c.custo.fixo), custo,
      margem: cent(receita - custo), margemPct: receita ? Math.round(((receita - custo) / receita) * 100) : null,
      custoMedio: cs.length ? cent(custo / cs.length) : 0, receitaMedia: cs.length ? cent(receita / cs.length) : 0,
    };
  });
  const l = dados.lista;
  const somaUso = (k) => l.reduce((t, c) => t + (c.uso?.[k] ?? 0), 0);
  const cobra = `${dados.mes}-01` >= String(par.meta_cobra_desde);
  const pagas = cobra ? Math.max(0, dados.servicoDoNumero - par.meta_franquia) : 0;
  const s = (f) => cent(l.reduce((t, c) => t + f(c), 0));
  const fornecedores = [
    { fornecedor: 'Meta (WhatsApp)', item: 'Respostas do bot acima da franquia',
      volume: `${somaUso('servico').toLocaleString('pt-BR')} respostas · ${pagas.toLocaleString('pt-BR')} cobradas`,
      unitario: cobra ? `R$ ${par.meta_preco_mensagem.toLocaleString('pt-BR', { minimumFractionDigits: 3 })} por resposta` : `grátis até ${String(par.meta_cobra_desde).split('-').reverse().join('/')}`,
      total: s((c) => c.custo.whatsappRespostas) },
    { fornecedor: 'Meta (WhatsApp)', item: 'Mensagens-modelo (código de login)', volume: `${somaUso('modelo').toLocaleString('pt-BR')} mensagens`,
      unitario: `R$ ${par.meta_preco_mensagem.toLocaleString('pt-BR', { minimumFractionDigits: 3 })} cada`, total: s((c) => c.custo.whatsappModelos) },
    { fornecedor: 'Anthropic (Claude)', item: 'Leitura de foto e PDF',
      volume: `${(somaUso('tokensEntrada') / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} mi de tokens de entrada · ${(somaUso('tokensSaida') / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} mi de saída`,
      unitario: `US$ ${par.claude_entrada_usd_milhao} / US$ ${par.claude_saida_usd_milhao} por milhão · câmbio ${par.cambio_usd}`, total: s((c) => c.custo.iaFoto) },
    { fornecedor: 'Groq (Whisper)', item: 'Transcrição de áudio', volume: `${Math.round(somaUso('segundosAudio') / 60).toLocaleString('pt-BR')} minutos`,
      unitario: `US$ ${par.groq_audio_usd_hora} por hora · câmbio ${par.cambio_usd}`, total: s((c) => c.custo.iaAudio) },
    { fornecedor: 'Focus NFe', item: 'Notas fiscais de produção', volume: `${somaUso('notas').toLocaleString('pt-BR')} notas`,
      unitario: `R$ ${par.nota_fiscal_reais.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} por nota`, total: s((c) => c.custo.fiscal) },
    ...(dados.fixos ?? []).filter((f) => f.ativo).map((f) => ({ fornecedor: f.fornecedor ?? f.nome, item: `${f.nome} (fixo)`, volume: 'mensal',
      unitario: 'rateado entre os pagantes', total: f.valor_mensal, fixo: true })),
  ];
  const totalVariavel = cent(fornecedores.filter((f) => !f.fixo).reduce((t, f) => t + f.total, 0));
  const receita = cent(l.reduce((t, c) => t + c.receita, 0));
  const custo = cent(totalVariavel + (dados.fixoMensal ?? 0));
  const pagantes = l.filter((c) => c.receita > 0).length;
  return {
    porPlano, fornecedores, receita, custo, totalVariavel, totalFixo: dados.fixoMensal ?? 0, fixoSemRateio: dados.fixoSemRateio ?? 0,
    margem: cent(receita - custo), margemPct: receita ? Math.round(((receita - custo) / receita) * 100) : null,
    custoPorPagante: pagantes ? cent(custo / pagantes) : null,
    custoPorResposta: somaUso('servico') ? cent((s((c) => c.custo.whatsappRespostas)) / somaUso('servico') * 100) / 100 : null,
    // quanto os fixos pedem de cada pagante para empatar
    empate: pagantes ? cent((dados.fixoMensal ?? 0) / pagantes) : null,
  };
}

/** Os custos variáveis dos últimos 6 meses, por fornecedor (o uso já medido, com as premissas de hoje). */
export async function historicoDeCustos(hoje, par) {
  const meses = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)) - 1 - i, 1));
    meses.push(d.toISOString().slice(0, 7));
  }
  const ini = `${meses[0]}-01`;
  const [env, ia, nf] = await Promise.all([
    consulta(`SELECT to_char(mes, 'YYYY-MM') AS mes, tipo, SUM(enviadas) AS n FROM envio_mes WHERE mes >= $1::date GROUP BY 1, 2`, [ini]),
    consulta(`SELECT to_char(mes, 'YYYY-MM') AS mes, SUM(tokens_entrada) AS te, SUM(tokens_saida) AS ts, SUM(segundos_audio) AS sa, SUM(fotos) AS fotos, SUM(audios) AS audios
                FROM uso_ia WHERE mes >= $1::date GROUP BY 1`, [ini]),
    consulta(`SELECT to_char(emitida_em AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM') AS mes, count(*) AS n FROM nota_fiscal
               WHERE ambiente = 'producao' AND status IN ('autorizada', 'cancelada') AND emitida_em >= $1::date GROUP BY 1`, [ini]),
  ]);
  return meses.map((m) => {
    const servico = Number(env.rows.find((x) => x.mes === m && x.tipo === 'servico')?.n ?? 0);
    const modelo = Number(env.rows.find((x) => x.mes === m && x.tipo === 'modelo')?.n ?? 0);
    const proativo = Number(env.rows.find((x) => x.mes === m && x.tipo === 'proativo')?.n ?? 0);
    const marketing = Number(env.rows.find((x) => x.mes === m && x.tipo === 'marketing')?.n ?? 0);
    const i = ia.rows.find((x) => x.mes === m) ?? {};
    const notas = Number(nf.rows.find((x) => x.mes === m)?.n ?? 0);
    const c = custoDoCliente({ servico, modelo, proativo, marketing, tokensEntrada: Number(i.te ?? 0), tokensSaida: Number(i.ts ?? 0), segundosAudio: Number(i.sa ?? 0), notas },
      { totalServico: servico, par, mes: m });
    return { mes: m, respostas: servico, modelos: modelo, fotos: Number(i.fotos ?? 0), audios: Number(i.audios ?? 0), notas, ...c };
  });
}

/** A ficha: o cliente de hoje e os últimos 6 meses de uso, custo e plano. */
export async function fichaDoCliente(casaId, hoje) {
  if (!/^[0-9a-f-]{36}$/i.test(String(casaId ?? ''))) return null;
  const tudo = await clientes(hoje, { incluiTeste: true });
  const c = tudo.lista.find((x) => x.id === casaId);
  if (!c) return null;
  const meses = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)) - 1 - i, 1));
    meses.push(d.toISOString().slice(0, 10));
  }
  const [uso, env, ia, nf, hist, pessoas, vendas] = await Promise.all([
    consulta(`SELECT date_trunc('month', u.dia)::date::text AS mes, SUM(u.mensagens) AS n, count(DISTINCT u.dia) AS dias
                FROM uso u JOIN pessoa p ON p.telefone = u.telefone WHERE p.casa_id = $1 AND u.dia >= $2::date GROUP BY 1`, [casaId, meses[0]]),
    consulta(`SELECT mes::text, tipo, SUM(enviadas) AS n FROM envio_mes WHERE casa_id = $1 AND mes >= $2::date GROUP BY 1, 2`, [casaId, meses[0]]),
    consulta(`SELECT mes::text, fotos, audios FROM uso_ia WHERE casa_id = $1 AND mes >= $2::date`, [casaId, meses[0]]),
    consulta(`SELECT date_trunc('month', emitida_em AT TIME ZONE 'America/Sao_Paulo')::date::text AS mes, count(*) AS n FROM nota_fiscal
               WHERE casa_id = $1 AND ambiente = 'producao' AND status IN ('autorizada', 'cancelada') AND emitida_em >= $2::date GROUP BY 1`, [casaId, meses[0]]),
    consulta(`SELECT de, para, ate::text, ciclo, origem, criado_em FROM plano_historico WHERE casa_id = $1 ORDER BY criado_em DESC LIMIT 20`, [casaId]),
    consulta(`SELECT p.nome, p.papel, p.telefone, f.cargo, p.entrou_em FROM pessoa p LEFT JOIN funcionario f ON f.pessoa_id = p.id WHERE p.casa_id = $1 ORDER BY p.criada_em`, [casaId]),
    consulta(`SELECT date_trunc('month', data)::date::text AS mes, count(*) AS n, SUM(total) AS total FROM venda
               WHERE casa_id = $1 AND status = 'confirmada' AND data >= $2::date GROUP BY 1`, [casaId, meses[0]]),
  ]);
  const por = (rows, k = 'n') => Object.fromEntries(rows.map((x) => [x.mes, Number(x[k])]));
  const rec = por(uso.rows), dias = por(uso.rows, 'dias');
  const serv = Object.fromEntries(env.rows.filter((x) => x.tipo === 'servico').map((x) => [x.mes, Number(x.n)]));
  const fotos = Object.fromEntries(ia.rows.map((x) => [x.mes, Number(x.fotos)])), audios = Object.fromEntries(ia.rows.map((x) => [x.mes, Number(x.audios)]));
  const notas = por(nf.rows), nv = por(vendas.rows), fat = por(vendas.rows, 'total');
  return {
    ...c,
    historico: meses.map((m) => ({ mes: m.slice(0, 7), recebidas: rec[m] ?? 0, dias: dias[m] ?? 0, enviadas: serv[m] ?? 0, fotos: fotos[m] ?? 0,
      audios: audios[m] ?? 0, notas: notas[m] ?? 0, vendas: nv[m] ?? 0, faturamento: fat[m] ?? 0 })),
    planos: hist.rows,
    equipe: pessoas.rows,
  };
}
