/**
 * O analista: o dono pergunta qualquer coisa sobre a empresa ("por que vendi
 * menos esta semana?", "qual vendedor dá mais desconto?", "o que repor antes
 * do fim de semana?") e o Claude responde CONSULTANDO o sistema.
 *
 * Como fica confiável:
 *   · o modelo só lê por ferramentas (ferramentas.js) — consultas fixas,
 *     filtradas pela empresa, pelo perfil de quem pergunta e pelo plano;
 *   · conta só pela `calcular`; e todo R$ e % da resposta é conferido contra
 *     o que as ferramentas devolveram (confere.js). Número sem origem volta
 *     para o modelo refazer; se insistir, a resposta sai com aviso;
 *   · cota por empresa e mês (limite do plano, ou ANALISTA_LIMITE), e os
 *     tokens entram no uso de IA da casa.
 *
 * Sem ANTHROPIC_API_KEY, cota estourada ou erro da API: devolve null e quem
 * chamou segue com as respostas por regra (perguntas-dados.js).
 *
 * MODELO_ANALISTA troca o modelo (padrão claude-sonnet-5-5).
 */
import Anthropic from '@anthropic-ai/sdk';
import { ferramentasPara, usa } from './ferramentas.js';
import { confere } from './confere.js';
import { usoDoMes, contaUso, tokensDe } from '../uso-ia.js';
import { pode as planoPode } from '../planos.js';
import { DIAS_SEMANA } from '../crm/metricas.js';

export const MODELO_ANALISTA = process.env.MODELO_ANALISTA ?? 'claude-sonnet-5-5';
const RODADAS = 8;
const MAX_SAIDA = 14000; // caracteres de JSON por ferramenta

let cliente = null;
const api = () => (cliente ??= new Anthropic());

export const temAnalista = () => !!process.env.ANTHROPIC_API_KEY && process.env.ANALISTA !== '0';

/** O limite do mês: ANALISTA_LIMITE manda; senão o do plano. */
export const limiteDoMes = (plano) => (process.env.ANALISTA_LIMITE ? Number(process.env.ANALISTA_LIMITE) : plano?.limites?.perguntas ?? 0);

/**
 * Pergunta que pede raciocínio (por quê, comparação, ranking, conselho): vai
 * para o analista mesmo quando a regra fixa acharia um tipo parecido.
 */
export function pedeAnalise(texto) {
  const t = String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return /\b(por ?que|pq|porque|versus|vs|devo|deveria|vale a pena|melhor|pior|qual (o |a )?(vendedor|produto|cliente|dia|hora|horario|categoria|forma)|quem (mais|menos|vende|compra)|caiu|cairam|subiu|subiram|o que (fazer|faco|eu faco|devo)|ranking|top \d+|mais vendid\w*|menos vendid\w*|voltar|repor|acabando|quanto (vou|vai)|ritmo|media)\b/.test(t)
    || /\b(compar|tendenc|cresc|aument|diminu|analis|explic|sugest|previs|projet|cancel|sumi|descont|margem|parad|lucrativ)\w*/.test(t);
}

function instrucoes({ negocio, hoje, ferramentas, quem }) {
  const dia = DIAS_SEMANA[new Date(`${hoje}T12:00:00Z`).getUTCDay()];
  return `Você é o analista de negócios da empresa "${negocio || 'do usuário'}" dentro do ZappyCore (ERP, PDV, CRM e financeiro para pequenas empresas brasileiras). Quem pergunta: ${quem}. Hoje é ${dia}, ${hoje}.

Seu trabalho: responder perguntas sobre o que acontece na empresa — vendas, clientes, produtos, estoque, caixa, contas, equipe, frente de caixa — CONSULTANDO as ferramentas. Investigue como um bom analista: para "por quê", compare períodos, abra por produto, cliente, vendedor, dia e hora até achar a causa. Use várias ferramentas quando ajudar (pode chamar mais de uma ao mesmo tempo).

Regras que não se quebram:
1. Todo número da resposta vem de uma ferramenta. Qualquer conta (diferença, soma, média, variação %, projeção, quanto falta) é feita pela ferramenta calcular — nunca de cabeça.
2. Não estime nem invente. Se o dado não existe (custo não cadastrado, saldo nunca informado, período sem venda), diga isso e o que cadastrar para ter a resposta.
3. Você só lê. Se pedirem para lançar, alterar ou enviar algo, diga como fazer (ex.: mandar "vendi 500 pro João" no WhatsApp, ou o caminho no sistema).
4. Só assuntos da empresa. Para outra coisa, diga com gentileza que você cuida dos números do negócio.
5. Ferramentas disponíveis para este perfil e plano: ${ferramentas.join(', ')}. Se a pergunta precisa de algo fora disso, diga que o perfil ou o plano não dá acesso.

Datas: "este mês" = dia 1 até hoje; "mês passado" = o mês anterior inteiro; "semana" = últimos 7 dias. Para comparar o mês em andamento, compare com o mesmo número de dias do período anterior (vendas_resumo já faz isso por padrão).

Formato (vai para o WhatsApp e para o site):
- Comece com a resposta direta em uma frase, com o número principal em *negrito* (um asterisco de cada lado).
- Depois, no máximo 6 linhas começando com "• " com os números que explicam.
- Valores sempre como R$ 1.234,56; percentuais como 12,5%.
- Feche, quando fizer sentido, com uma linha "📌 " com a ação prática que os números sugerem (cobrar alguém, repor um item, falar com um vendedor, chamar clientes sumindo).
- Sem títulos, sem tabelas, sem markdown de dois asteriscos. Português do Brasil, simples, como um gerente experiente falaria com o dono.`;
}

const textoDe = (msg) => msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();

/**
 * Responde uma pergunta. `ctx` = { casaId, hoje, plano, acesso, negocio, nome }.
 * `historico` = [{ pergunta, resposta }] das últimas trocas (memória curta).
 * Devolve { texto, conferido, ferramentas, cota } ou { cota: 'cheia' } ou null.
 */
export async function pergunta(ctx, texto, { historico = [], clienteApi = null, contaNoBanco = true } = {}) {
  if (!clienteApi && !temAnalista()) return null;
  if (!planoPode(ctx.plano, 'analista')) return null;
  const limite = limiteDoMes(ctx.plano);
  if (contaNoBanco) {
    const usadas = (await usoDoMes(ctx.casaId, ctx.hoje).catch(() => ({ perguntas: 0 }))).perguntas;
    if (usadas >= limite) return { cota: 'cheia', limite };
  }
  const lista = ferramentasPara(ctx);
  const tools = lista.map((f) => ({ name: f.nome, description: f.descricao, input_schema: f.esquema }));
  const system = instrucoes({ negocio: ctx.negocio, hoje: ctx.hoje, ferramentas: lista.map((f) => f.nome), quem: ctx.acesso.titular ? 'o dono' : `alguém da equipe (${ctx.nome || 'perfil com acesso a relatórios'})` });
  const mensagens = [];
  for (const h of historico.slice(-3)) {
    mensagens.push({ role: 'user', content: String(h.pergunta).slice(0, 500) }, { role: 'assistant', content: String(h.resposta).slice(0, 1500) });
  }
  mensagens.push({ role: 'user', content: String(texto).slice(0, 1000) });

  const fontes = [];
  const usadas = [];
  let tokens = { entrada: 0, saida: 0 };
  let refez = false;
  let final = null, conferido = false;
  const cli = clienteApi ?? api();
  try {
    for (let rodada = 0; rodada < RODADAS + 1; rodada++) {
      const ultima = rodada === RODADAS;
      const r = await cli.messages.create({
        model: MODELO_ANALISTA, max_tokens: 2500, system, messages: mensagens, tools,
        // última rodada: chega de consultar, responda com o que tem
        tool_choice: { type: ultima ? 'none' : 'auto' },
      });
      const t = tokensDe(r.usage);
      tokens = { entrada: tokens.entrada + t.entrada, saida: tokens.saida + t.saida };
      mensagens.push({ role: 'assistant', content: r.content });
      if (r.stop_reason === 'tool_use') {
        const chamadas = r.content.filter((b) => b.type === 'tool_use');
        const resultados = await Promise.all(chamadas.map(async (b) => {
          usadas.push(b.name);
          const saida = await usa(lista, b.name, ctx, b.input);
          fontes.push(saida);
          let json = JSON.stringify(saida);
          if (json.length > MAX_SAIDA) json = `${json.slice(0, MAX_SAIDA)}…(cortado)`;
          return { type: 'tool_result', tool_use_id: b.id, content: json, ...(saida?.erro ? { is_error: true } : {}) };
        }));
        mensagens.push({ role: 'user', content: resultados });
        continue;
      }
      const resposta = textoDe(r);
      const c = confere(resposta, fontes);
      if (c.ok) { final = resposta; conferido = true; break; }
      if (!refez && !ultima) {
        refez = true;
        mensagens.push({ role: 'user', content: `Conferência automática: estes números da sua resposta não aparecem em nenhum resultado de ferramenta: ${c.soltos.join(', ')}. Refaça usando só números das ferramentas — se precisar de conta, use calcular — ou tire esses números.` });
        continue;
      }
      final = `${resposta}\n\n_⚠️ Não consegui conferir ${c.soltos.length === 1 ? 'este número' : 'estes números'} nos seus dados: ${c.soltos.join(', ')}._`;
      break;
    }
  } catch (e) {
    console.error('analista: falhou:', e.status ?? '', e.message);
    if (contaNoBanco && (tokens.entrada || tokens.saida)) await contaUso(ctx.casaId, ctx.hoje, { ...tokens }).catch(() => {});
    return null;
  }
  if (contaNoBanco) await contaUso(ctx.casaId, ctx.hoje, { perguntas: 1, ...tokens }).catch((e) => console.error('analista: uso não contado:', e.message));
  if (!final) return null;
  return { texto: final, conferido, ferramentas: [...new Set(usadas)], tokens, limite };
}

export const textoCotaCheia = (limite) =>
  `Você já usou as ${limite} perguntas ao analista deste mês. As respostas prontas continuam valendo (_quanto vendi este mês?_, _quem está me devendo?_), e a cota renova no dia 1. Para mais perguntas, veja os planos: _planos_.`;
