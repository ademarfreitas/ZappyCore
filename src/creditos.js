/**
 * Créditos de campanha: a mensagem de marketing que sai pelo número do Zappy
 * é paga à parte, em pacotes, porque é a mais cara da Meta (R$ 0,32 cada, dez
 * vezes a resposta do bot). Assim a campanha nunca sai do bolso do plano.
 *
 *   · a campanha continua de graça pelo WhatsApp do próprio dono (o botão de
 *     cada cliente, link wa.me — crm/campanhas.js); o crédito é para quem quer
 *     que saia sozinha, para muitos clientes de uma vez;
 *   · o pacote é uma cobrança avulsa no Asaas (externalReference
 *     "pacote:<empresa>:<código>"); o aviso de pagamento põe os créditos
 *     (aplicaPacote, chamado pelo processaAviso da assinatura). Estorno ou
 *     contestação tira o que entrou — o saldo pode ficar negativo, e aí nada sai;
 *   · cada mensagem gasta 1 crédito. O crédito é reservado ANTES de mandar
 *     (dois cliques não gastam duas vezes) e devolvido se a Meta recusar;
 *   · sai só para quem aceitou receber ofertas (LGPD e regra da Meta para
 *     marketing) e não respondeu SAIR, em horário comercial, pela
 *     mensagem-modelo de marketing aprovada (WHATSAPP_MODELO_CAMPANHA:
 *     {{1}} primeiro nome, {{2}} empresa, {{3}} o texto da campanha).
 *
 * Preço dos pacotes: com o custo da Meta (R$ 0,3217), o imposto (6%) e a
 * cobrança (2,5%), sobra de 20% a 30% por mensagem.
 */
import { consulta, transacao } from './banco.js';
import * as asaas from './pagamento/asaas.js';
import { comRemetente } from './envios.js';
import { campanhaDaCasa, filaDaCampanha } from './crm/campanhas.js';
import { clientesComMedidas } from './crm/metricas.js';
import { horaComercial } from './cobranca/regua.js';
import { paraWhats } from './telefone.js';

export const PACOTES = {
  c100: { mensagens: 100, preco: 54.90 },
  c500: { mensagens: 500, preco: 249.00 },
  c1000: { mensagens: 1000, preco: 449.00 },
};
/** O máximo que uma campanha manda de uma vez (o resto sai no próximo clique). */
export const POR_VEZ = 500;

export const precoPorMensagem = (codigo) => (PACOTES[codigo] ? Math.round((PACOTES[codigo].preco / PACOTES[codigo].mensagens) * 1000) / 1000 : null);

/** O saldo de créditos da empresa. `c` = cliente da transação (para ler dentro dela). */
export async function saldoDeCreditos(casaId, c = null) {
  const sql = 'SELECT COALESCE(SUM(quantidade), 0)::int AS n FROM credito_campanha WHERE casa_id = $1';
  return (c ? await c.query(sql, [casaId]) : await consulta(sql, [casaId])).rows[0].n;
}

/** As últimas entradas e saídas (para a tela). */
export async function extratoDeCreditos(casaId, limite = 30) {
  return (await consulta(
    `SELECT quantidade, motivo, referencia, criado_em FROM credito_campanha WHERE casa_id = $1 ORDER BY criado_em DESC LIMIT $2`, [casaId, limite])).rows;
}

export async function comprasDePacote(casaId, limite = 10) {
  return (await consulta(
    `SELECT id, pacote, mensagens, valor::float AS valor, status, link, creditado_em, estornado_em, criado_em
       FROM pacote_compra WHERE casa_id = $1 ORDER BY criado_em DESC LIMIT $2`, [casaId, limite])).rows;
}

/** O admin dá (ou tira) créditos à mão: cortesia, acerto. */
export async function ajustaCreditos(casaId, quantidade, referencia = null) {
  const n = Math.trunc(Number(quantidade));
  if (!Number.isFinite(n) || n === 0 || Math.abs(n) > 100000) return { erro: 'Quantidade inválida.' };
  await consulta(`INSERT INTO credito_campanha (casa_id, quantidade, motivo, referencia) VALUES ($1, $2, 'ajuste', $3)`,
    [casaId, n, referencia ? String(referencia).slice(0, 120) : null]);
  return { ok: true, saldo: await saldoDeCreditos(casaId) };
}

/** O cliente da empresa no provedor: o da assinatura, o de um pacote anterior, ou um novo. */
async function clienteNoProvedor(casaId) {
  const a = (await consulta('SELECT cliente_ext, ambiente FROM assinatura WHERE casa_id = $1', [casaId])).rows[0];
  if (a?.cliente_ext && a.ambiente === asaas.ambiente()) return { id: a.cliente_ext };
  // import na hora: assinaturas.js importa este arquivo (o aviso de pagamento do pacote)
  const { dadosParaCobrar } = await import('./pagamento/assinaturas.js');
  const d = await dadosParaCobrar(casaId);
  if (!d) return { erro: 'Empresa não encontrada.' };
  if (!d.documento) return { falta: 'documento' };
  const c = await asaas.criaCliente({
    name: d.nome.slice(0, 100), cpfCnpj: d.documento, email: d.email ?? undefined,
    mobilePhone: d.celular ?? undefined, externalReference: casaId, notificationDisabled: false,
  });
  return { id: c.id };
}

/** Compra um pacote: abre a cobrança avulsa e devolve { link } para pagar (Pix, boleto ou cartão). */
export async function compraPacote(casaId, codigo, hoje) {
  const p = PACOTES[codigo];
  if (!p) return { erro: 'Pacote desconhecido.' };
  if (!asaas.cobrancaLigada()) return { erro: 'O pagamento online ainda não está ligado. Fale com a gente pelo WhatsApp.' };
  try {
    const cli = await clienteNoProvedor(casaId);
    if (!cli.id) return cli;
    const cob = await asaas.criaCobranca({
      customer: cli.id, billingType: 'UNDEFINED', value: p.preco, dueDate: hoje, externalReference: `pacote:${casaId}:${codigo}`,
      description: `Zappy Core · ${p.mensagens} mensagens de campanha no WhatsApp`,
    });
    await consulta(
      `INSERT INTO pacote_compra (id, casa_id, pacote, mensagens, valor, status, link) VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (id) DO NOTHING`, [cob.id, casaId, codigo, p.mensagens, p.preco, cob.status ?? 'PENDING', cob.invoiceUrl ?? null]);
    return { ok: true, link: cob.invoiceUrl ?? null };
  } catch (e) {
    if (e instanceof asaas.FalhaDaCobranca) return { erro: `Não consegui abrir a cobrança: ${e.message}.` };
    throw e;
  }
}

/** É cobrança de pacote? (externalReference "pacote:<empresa>:<código>"). Pura. */
export function ehPacote(p) {
  const m = String(p?.externalReference ?? '').match(/^pacote:([0-9a-f-]{36}):(\w+)$/i);
  return m && PACOTES[m[2]] ? { casaId: m[1], codigo: m[2] } : null;
}

/**
 * A cobrança do pacote lida no provedor → os créditos. Paga: entra uma vez
 * (índice único por referência). Estornada depois de entrar: sai o mesmo tanto.
 */
export async function aplicaPacote(p) {
  const ref = ehPacote(p);
  if (!ref) return { nossa: false };
  const casa = (await consulta('SELECT id FROM casa WHERE id = $1', [ref.casaId])).rows[0];
  if (!casa) return { nossa: false };
  const pacote = PACOTES[ref.codigo];
  return transacao(async (c) => {
    await c.query(
      `INSERT INTO pacote_compra (id, casa_id, pacote, mensagens, valor, status, link) VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (id) DO UPDATE SET status = $6, link = COALESCE($7, pacote_compra.link), atualizado_em = now()`,
      [p.id, ref.casaId, ref.codigo, pacote.mensagens, p.value ?? pacote.preco, p.status, p.invoiceUrl ?? null]);
    const row = (await c.query('SELECT mensagens, creditado_em, estornado_em FROM pacote_compra WHERE id = $1 FOR UPDATE', [p.id])).rows[0];
    if (asaas.PAGA.has(p.status) && !row.creditado_em) {
      await c.query(`INSERT INTO credito_campanha (casa_id, quantidade, motivo, referencia) VALUES ($1, $2, 'compra', $3) ON CONFLICT DO NOTHING`,
        [ref.casaId, row.mensagens, p.id]);
      await c.query('UPDATE pacote_compra SET creditado_em = now() WHERE id = $1', [p.id]);
      return { nossa: true, casaId: ref.casaId, creditou: row.mensagens };
    }
    if (asaas.TIRA_O_PLANO.has(p.status) && row.creditado_em && !row.estornado_em) {
      await c.query(`INSERT INTO credito_campanha (casa_id, quantidade, motivo, referencia) VALUES ($1, $2, 'estorno', $3) ON CONFLICT DO NOTHING`,
        [ref.casaId, -row.mensagens, p.id]);
      await c.query('UPDATE pacote_compra SET estornado_em = now() WHERE id = $1', [p.id]);
      return { nossa: true, casaId: ref.casaId, estornou: row.mensagens };
    }
    return { nossa: true, casaId: ref.casaId, mudou: false };
  });
}

/** O texto da campanha numa linha (parâmetro de modelo não aceita quebra de linha nem 4 espaços seguidos). Pura. */
export const umaLinha = (t) => String(t ?? '').replace(/\s*\n+\s*/g, ' · ').replace(/[\t ]{2,}/g, ' ').trim().slice(0, 900);

/**
 * Quem a campanha alcança pelo Zappy agora: da fila da campanha, os que
 * ainda não receberam e aceitaram ofertas. `apenas` = Set de ids (a proposta
 * do agente manda só para os escolhidos).
 */
export async function alvosPeloZappy(casaId, campanha, { hoje, empresa = '', apenas = null } = {}) {
  const medidas = await clientesComMedidas(casaId, hoje);
  const aceitou = new Set(medidas.clientes.filter((c) => c.ofertas && !c.descadastrado).map((c) => c.id));
  const { fila } = await filaDaCampanha(casaId, campanha, medidas, { empresa });
  return fila.filter((x) => !x.enviado && aceitou.has(x.id) && paraWhats(x.telefone) && (!apenas || apenas.has(x.id)));
}

/**
 * Manda a campanha pelo número do Zappy, gastando créditos. `envia` =
 * { modelo(para, nome, params) }. Devolve { enviadas, falharam, faltou } ou { erro }.
 */
export async function enviaCampanhaPeloZappy(casaId, campanhaId, envia, {
  hoje, agora = new Date(), modelo = process.env.WHATSAPP_MODELO_CAMPANHA || null, apenas = null, porVez = POR_VEZ,
} = {}) {
  const falha = (codigo) => ({ erro: ERROS_DO_ENVIO[codigo], codigo });
  if (!modelo) return falha('modelo');
  if (!horaComercial(agora)) return falha('horario');
  const campanha = await campanhaDaCasa(casaId, campanhaId);
  if (!campanha) return falha('campanha');
  const empresa = (await consulta('SELECT COALESCE(negocio_nome, nome) AS n FROM casa WHERE id = $1', [casaId])).rows[0]?.n ?? '';
  const alvos = await alvosPeloZappy(casaId, campanha, { hoje, empresa, apenas });
  if (!alvos.length) return falha('ninguem');

  // reserva: o crédito sai e a linha de envio nasce ANTES de mandar (dois cliques não gastam duas vezes)
  const reservados = await transacao(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 731))', [casaId]);
    const saldo = await saldoDeCreditos(casaId, c);
    const ok = [];
    for (const x of alvos.slice(0, Math.max(0, Math.min(saldo, porVez)))) {
      const n = (await c.query(
        `INSERT INTO campanha_envio (campanha_id, casa_id, cliente_id, canal, telefone) VALUES ($1, $2, $3, 'zappy', $4)
         ON CONFLICT DO NOTHING RETURNING cliente_id`, [campanhaId, casaId, x.id, paraWhats(x.telefone)])).rowCount;
      if (n) ok.push(x);
    }
    if (ok.length) {
      await c.query(`INSERT INTO credito_campanha (casa_id, quantidade, motivo, referencia) VALUES ($1, $2, 'envio', $3)`,
        [casaId, -ok.length, `campanha:${campanha.numero}`]);
    }
    return ok;
  });
  if (!reservados.length) return falha('credito');

  let enviadas = 0, falharam = 0;
  for (const x of reservados) {
    let saiu = false;
    try {
      saiu = !!(await comRemetente(casaId, 'marketing', () => envia.modelo(paraWhats(x.telefone), modelo,
        [String(x.nome).split(' ')[0] || 'tudo bem', empresa, umaLinha(x.msg)])));
    } catch { saiu = false; }
    if (saiu) enviadas++;
    else {
      falharam++;
      await consulta('DELETE FROM campanha_envio WHERE campanha_id = $1 AND cliente_id = $2', [campanhaId, x.id]);
    }
  }
  if (falharam) {
    await consulta(`INSERT INTO credito_campanha (casa_id, quantidade, motivo, referencia) VALUES ($1, $2, 'devolucao', $3)`,
      [casaId, falharam, `campanha:${campanha.numero}`]);
  }
  return { ok: true, enviadas, falharam, faltou: Math.max(0, alvos.length - reservados.length) };
}

/** Por que a campanha não saiu pelo Zappy (o código vai na volta da tela, o texto fica aqui). */
export const ERROS_DO_ENVIO = {
  modelo: 'O envio de campanha pelo Zappy ainda não está ligado (falta o modelo de mensagem aprovado na Meta). Use o botão de cada cliente.',
  horario: 'Campanha pelo Zappy só sai de segunda a sábado, das 9h às 19h.',
  campanha: 'Campanha não encontrada.',
  ninguem: 'Ninguém para receber: todos já receberam, ou ninguém desta campanha aceitou receber ofertas.',
  credito: 'Sem créditos de campanha. Compre um pacote para mandar pelo Zappy.',
};

/** O resultado em parâmetros de volta (só números e um código: a tela não mostra texto vindo da URL). Pura. */
export const resultadoNaUrl = (r) => (r.erro ? `zappy=${r.codigo ?? 'campanha'}` : `zappy=ok&n=${r.enviadas}&f=${r.falharam}&x=${r.faltou}`);

/** …e de volta. `q` = URLSearchParams. Pura. */
export function resultadoDaUrl(q) {
  const z = q?.get('zappy');
  if (!z) return null;
  if (z !== 'ok') return ERROS_DO_ENVIO[z] ? { erro: ERROS_DO_ENVIO[z] } : null;
  const n = (k) => Math.max(0, Math.trunc(Number(q.get(k)) || 0));
  return { ok: true, enviadas: n('n'), falharam: n('f'), faltou: n('x') };
}

/** A frase do resultado, para a tela e o WhatsApp. Pura. */
export function textoDoEnvio(r) {
  if (r.erro) return r.erro;
  const p = [`${r.enviadas} ${r.enviadas === 1 ? 'mensagem enviada' : 'mensagens enviadas'} pelo Zappy`];
  if (r.falharam) p.push(`${r.falharam} não ${r.falharam === 1 ? 'saiu' : 'saíram'} (o crédito voltou)`);
  if (r.faltou) p.push(`${r.faltou} ${r.faltou === 1 ? 'ficou' : 'ficaram'} para depois (crédito ou limite por vez)`);
  return `${p.join('; ')}.`;
}
