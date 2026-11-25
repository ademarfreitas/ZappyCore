import { createHmac, timingSafeEqual } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { contaEnvio, remetente } from './envios.js';

const APP_SECRET = process.env.META_APP_SECRET;
const TOKEN = process.env.WHATSAPP_TOKEN;
const PHONE_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;
const GRAPH = process.env.GRAPH_VERSAO ?? 'v25.0';
const MODO_TESTE = process.env.MODO === 'teste';

/** Comparação de tempo constante: não vaza o segredo pelo tempo de resposta. */
export function igualSeguro(a, b) {
  const x = Buffer.from(String(a ?? ''), 'utf8');
  const y = Buffer.from(String(b ?? ''), 'utf8');
  if (x.length !== y.length) return false;
  return timingSafeEqual(x, y);
}

/**
 * Confere o X-Hub-Signature-256 sobre o corpo CRU.
 * Sem isso, quem descobrir a URL consegue inventar lançamento na conta de alguém.
 */
export function confereAssinatura(corpoCru, cabecalho) {
  if (!APP_SECRET) {
    // Sem segredo só passa com MODO=teste declarado de propósito.
    if (!MODO_TESTE) return false;
    console.warn('AVISO: META_APP_SECRET ausente — assinatura NÃO conferida (MODO=teste)');
    return true;
  }
  if (typeof cabecalho !== 'string' || !cabecalho.startsWith('sha256=')) return false;
  const esperado = createHmac('sha256', APP_SECRET).update(corpoCru).digest('hex');
  return igualSeguro(cabecalho.slice(7), esperado);
}

export function confereTokenDeVerificacao(recebido) {
  const esperado = process.env.WHATSAPP_VERIFY_TOKEN;
  if (!esperado) return false;
  return igualSeguro(recebido, esperado);
}

async function envia(corpo) {
  // 55 + DDD 00 não existe: são os telefones da demonstração (demo.js). Nada
  // sai para eles — resumo, agente, campanha e lembrete da empresa de exemplo
  // param aqui, sem custo e sem contar envio.
  if (/^5500\d+$/.test(String(corpo?.to ?? ''))) return true;
  const numeroId = PHONE_ID;
  if (!TOKEN || !numeroId) {
    console.warn('WHATSAPP_TOKEN ou WHATSAPP_PHONE_NUMBER_ID ausente — resposta não enviada');
    return false;
  }
  const resposta = await fetch(`https://graph.facebook.com/${GRAPH}/${numeroId}/messages`, {
    method: 'POST',
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', ...corpo }),
  });
  if (!resposta.ok) {
    // Só o código do erro da Meta: o corpo pode citar o número de quem recebe.
    let e = {};
    try { e = (await resposta.json())?.error ?? {}; } catch { /* corpo não é JSON */ }
    console.error('Meta recusou o envio:', resposta.status, [e.type, e.code, e.error_subcode].filter(Boolean).join(' · ') || 'sem código');
    return false;
  }
  // cada mensagem entregue à Meta é cobrada (serviço) ou é modelo: conta por empresa (envios.js).
  // O envio proativo e a campanha dizem de qual empresa são (quem recebe pode ser o cliente da loja).
  const r = remetente.getStore();
  await contaEnvio(numeroId, corpo.to, r?.tipo ?? (corpo.type === 'template' ? 'modelo' : 'servico'), r?.casaId ?? null)
    .catch((e2) => console.error('contagem de envio falhou:', e2.message));
  return true;
}

/**
 * Resposta a um áudio começa mostrando o que foi entendido ("🎤 vendi 500 pro
 * João") — na PRIMEIRA mensagem que sair, sem mandar uma mensagem a mais (cada
 * mensagem é cobrada). O contexto segue a chamada inteira sem passar parâmetro
 * por todas as funções que respondem.
 */
const contexto = new AsyncLocalStorage();
export function comPrefixo(prefixo, fn) {
  // dentro de outro prefixo ainda não usado (áudio + correção): junta os dois
  const fora = contexto.getStore();
  const antes = fora?.prefixo ?? '';
  if (fora) fora.prefixo = null;
  return contexto.run({ prefixo: antes + prefixo }, fn);
}
function prefixa(texto) {
  const c = contexto.getStore();
  if (!c?.prefixo) return texto;
  const p = c.prefixo;
  c.prefixo = null;
  return p + texto;
}

/**
 * LOTE: tudo o que o bot fala ao responder UMA mensagem sai numa mensagem só
 * (a Meta cobra cada uma). Dentro de comLote, enviaTexto junta; o que já foi
 * juntado vai no corpo dos botões quando cabe (1.024 letras), senão sai antes;
 * o resto sai no fim. enviaSaidas (a conversa guiada) descarrega e envia na
 * hora — ela precisa saber se a pergunta chegou antes de avançar.
 */
const lote = new AsyncLocalStorage();
const LIMITE_TEXTO = 4000;     // a Meta aceita 4.096
const LIMITE_CORPO = 1024;     // corpo de botões e listas
export function comLote(fn) {
  const l = { pend: new Map() };
  return lote.run(l, async () => {
    try { return await fn(); } finally { await descarrega(l); }
  });
}
function textoJunto(textos) { return textos.join('\n\n'); }
async function enviaTextoAgora(para, corpo) {
  // texto longo demais para uma mensagem: parte nos parágrafos
  if (corpo.length <= LIMITE_TEXTO) return envia({ to: para, type: 'text', text: { body: corpo, preview_url: false } });
  let ok = true, parte = '';
  for (const p of corpo.split('\n\n')) {
    if (parte && (parte.length + p.length + 2) > LIMITE_TEXTO) { ok = (await envia({ to: para, type: 'text', text: { body: parte, preview_url: false } })) && ok; parte = ''; }
    parte = parte ? `${parte}\n\n${p}` : p.slice(0, LIMITE_TEXTO);
  }
  if (parte) ok = (await envia({ to: para, type: 'text', text: { body: parte, preview_url: false } })) && ok;
  return ok;
}
/** Manda o que estava juntado (de uma pessoa, ou de todas). */
async function descarrega(l, para = null) {
  if (!l) return true;
  let ok = true;
  for (const [p, textos] of [...l.pend]) {
    if (para && p !== para) continue;
    l.pend.delete(p);
    if (textos.length) ok = (await enviaTextoAgora(p, textoJunto(textos))) && ok;
  }
  return ok;
}
/** Tira o texto juntado para ir no corpo de botões/lista (se couber). */
function juntadoNoCorpo(para, corpo) {
  const l = lote.getStore();
  const textos = l?.pend.get(para);
  if (!textos?.length) return { corpo, cabe: true };
  const junto = `${textoJunto(textos)}\n\n${corpo}`;
  if (junto.length > LIMITE_CORPO) return { corpo, cabe: false };
  l.pend.delete(para);
  return { corpo: junto, cabe: true };
}

export function enviaTexto(para, texto) {
  const corpo = prefixa(texto);
  const l = lote.getStore();
  if (l) {
    if (!l.pend.has(para)) l.pend.set(para, []);
    l.pend.get(para).push(corpo);
    return Promise.resolve(true);
  }
  return enviaTextoAgora(para, corpo);
}

/**
 * Código de acesso ao site.
 *
 * Mensagem livre só sai dentro da janela de 24 horas depois de a pessoa
 * escrever. Quem está no computador e não falou com o bot hoje está FORA
 * dessa janela — para esse caso a Meta exige um modelo de autenticação
 * aprovado (categoria Authentication, com botão de copiar código). Com o
 * modelo configurado em `WHATSAPP_MODELO_CODIGO`, é ele que vai; sem o
 * modelo, tenta a mensagem livre (funciona só dentro da janela).
 */
export async function enviaCodigo(para, codigo, minutos) {
  await descarrega(lote.getStore(), para);
  const modelo = process.env.WHATSAPP_MODELO_CODIGO;
  if (modelo) {
    const idioma = process.env.WHATSAPP_MODELO_IDIOMA ?? 'pt_BR';
    const saiu = await envia({
      to: para,
      type: 'template',
      template: {
        name: modelo,
        language: { code: idioma },
        components: [
          { type: 'body', parameters: [{ type: 'text', text: codigo }] },
          { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: codigo }] },
        ],
      },
    });
    if (saiu) return true;
    console.warn('modelo do código não saiu; tentando mensagem livre (só vale na janela de 24h)');
  }
  return envia({
    to: para,
    type: 'text',
    text: {
      body: `Seu código para entrar no *Zappy Core*: *${codigo}*\n\nVale por ${minutos} minutos e serve uma vez só. Se não foi você que pediu, ignore esta mensagem — ninguém entra sem o código.`,
      preview_url: false,
    },
  });
}

/**
 * Mensagem-modelo aprovada na Meta (fora da janela de 24 h só sai assim).
 * `parametros` preenchem {{1}}, {{2}}… do corpo, na ordem.
 */
export async function enviaModelo(para, nome, parametros = [], idioma = process.env.WHATSAPP_MODELO_IDIOMA ?? 'pt_BR') {
  await descarrega(lote.getStore(), para);
  return envia({
    to: para,
    type: 'template',
    template: {
      name: nome,
      language: { code: idioma },
      components: parametros.length ? [{ type: 'body', parameters: parametros.map((t) => ({ type: 'text', text: String(t) })) }] : [],
    },
  });
}

/** Até 3 botões; o título aceita 20 caracteres. */
export async function enviaBotoes(para, corpo0, botoes) {
  // o que estava juntado vai junto, no corpo dos botões (uma mensagem só) — ou sai antes
  const j = juntadoNoCorpo(para, corpo0);
  if (!j.cabe) await descarrega(lote.getStore(), para);
  const corpo = j.corpo;
  return envia({
    to: para,
    type: 'interactive',
    interactive: {
      type: 'button',
      body: { text: prefixa(corpo) },
      action: {
        buttons: botoes.slice(0, 3).map((b) => ({
          type: 'reply',
          reply: { id: b.id, title: b.titulo.slice(0, 20) },
        })),
      },
    },
  });
}

/** Até 10 linhas somando todas as seções; o título da linha aceita 24. */
export async function enviaLista(para, corpo0, textoBotao, secoes) {
  const j = juntadoNoCorpo(para, corpo0);
  if (!j.cabe) await descarrega(lote.getStore(), para);
  const corpo = j.corpo;
  return envia({
    to: para,
    type: 'interactive',
    interactive: {
      type: 'list',
      body: { text: prefixa(corpo) },
      action: {
        button: textoBotao.slice(0, 20),
        sections: secoes.map((s) => ({
          title: s.titulo.slice(0, 24),
          rows: s.linhas.map((l) => ({ id: l.id, title: l.titulo.slice(0, 24) })),
        })),
      },
    },
  });
}

/**
 * Manda o que a máquina de estados produziu, na ordem.
 * Devolve false se qualquer envio falhar — quem chama precisa saber, porque
 * avançar a conversa sem a pessoa ter visto a pergunta desencontra tudo.
 */
export async function enviaSaidas(para, saidas) {
  // textos seguidos viram um só (e entram no corpo dos botões/lista que vem depois, se couber)
  const juntas = [];
  for (const s of saidas) {
    const ant = juntas[juntas.length - 1];
    if (ant?.tipo === 'texto' && s.tipo === 'texto') ant.corpo = `${ant.corpo}\n\n${s.corpo}`;
    else if (ant?.tipo === 'texto' && (s.tipo === 'botoes' || s.tipo === 'lista') && `${ant.corpo}\n\n${s.corpo}`.length <= LIMITE_CORPO) juntas[juntas.length - 1] = { ...s, corpo: `${ant.corpo}\n\n${s.corpo}` };
    else juntas.push({ ...s });
  }
  // a conversa guiada precisa saber se chegou: fora do lote, na hora (o que estava juntado sai antes, na ordem)
  const l = lote.getStore();
  const juntado = l?.pend.get(para)?.length ? textoJunto(l.pend.get(para)) : null;
  if (l) l.pend.delete(para);
  if (juntado) {
    if (juntas[0]?.tipo === 'texto') juntas[0].corpo = `${juntado}\n\n${juntas[0].corpo}`;
    else if (juntas[0] && `${juntado}\n\n${juntas[0].corpo}`.length <= LIMITE_CORPO) juntas[0].corpo = `${juntado}\n\n${juntas[0].corpo}`;
    else juntas.unshift({ tipo: 'texto', corpo: juntado });
  }
  return lote.exit(async () => {
    for (const s of juntas) {
      let saiu = false;
      if (s.tipo === 'texto') saiu = await enviaTexto(para, s.corpo);
      else if (s.tipo === 'botoes') saiu = await enviaBotoes(para, s.corpo, s.botoes);
      else if (s.tipo === 'lista') saiu = await enviaLista(para, s.corpo, s.botao, s.secoes);
      if (!saiu) return false;
    }
    return true;
  });
}
