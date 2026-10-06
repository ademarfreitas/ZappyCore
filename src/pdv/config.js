/**
 * A configuração do PDV de cada empresa (casa.pdv_config) e as contas do caixa.
 *
 *   · taxas da maquininha e o prazo do depósito (débito, crédito à vista,
 *     crédito parcelado) — sem integração com a operadora, é o que a loja
 *     informa; com elas o caixa e a projeção mostram o dinheiro de verdade;
 *   · limite de desconto sem aprovação e o PIN do gerente (só o hash);
 *   · etiqueta de balança (código de barras que traz o preço ou o peso);
 *   · validade do vale-troca.
 *
 * As CONTAS do PDV (carteira.papel): gaveta, banco (Pix), maquininha (a
 * receber da operadora), vales (crédito de troca dos clientes) e cofre (para
 * onde vai a sangria). São criadas na primeira vez que o PDV precisa delas.
 */
import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { consulta } from '../banco.js';

export const PADRAO = {
  taxas: {
    debito: { pct: 1.99, dias: 1 },
    credito: { pct: 3.49, dias: 30 },
    parcelado: { pct: 4.99, dias: 30 },
  },
  descontoMax: 10,          // % do total sem precisar do gerente
  exigeGerente: { desconto: true, cancelar: true, devolver: true },
  pinHash: null,
  balanca: { prefixo: '2', digitosCodigo: 5, tipo: 'preco' },   // 2 CCCCC VVVVVV D — preço em centavos (ou peso em gramas)
  valeDias: 90,
  // impressão depois da venda (pdv/cupom.js): automática, perguntar ou não imprimir; o documento é a
  // NFC-e quando houver, senão o recibo (se recibo = true); gaveta: 'dinheiro' (só venda com dinheiro), 'sempre' ou 'nunca'
  impressao: { modo: 'automatica', vias: 1, recibo: true, largura: 80, gaveta: 'dinheiro', qrNativo: true },
  // alerta de sangria: dinheiro na gaveta acima disto (null = sem alerta)
  limiteGaveta: null,
};

/** A parte de impressão do formulário (pura). */
export function impressaoDoForm(f) {
  return {
    modo: ['automatica', 'perguntar', 'nao'].includes(f.imp_modo) ? f.imp_modo : 'automatica',
    vias: [1, 2].includes(Number(f.imp_vias)) ? Number(f.imp_vias) : 1,
    recibo: f.imp_recibo === '1',
    largura: Number(f.imp_largura) === 58 ? 58 : 80,
    gaveta: ['dinheiro', 'sempre', 'nunca'].includes(f.imp_gaveta) ? f.imp_gaveta : 'dinheiro',
    qrNativo: f.imp_qr !== 'texto',
  };
}

const num = (v, min, max, padrao) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) && n >= min && n <= max ? n : padrao; };

/** A configuração da empresa, completa (o que não foi definido vem do padrão). */
export async function configPdv(casaId) {
  const salvo = (await consulta('SELECT pdv_config FROM casa WHERE id = $1', [casaId])).rows[0]?.pdv_config ?? {};
  return {
    ...PADRAO, ...salvo,
    taxas: { debito: { ...PADRAO.taxas.debito, ...salvo.taxas?.debito }, credito: { ...PADRAO.taxas.credito, ...salvo.taxas?.credito }, parcelado: { ...PADRAO.taxas.parcelado, ...salvo.taxas?.parcelado } },
    exigeGerente: { ...PADRAO.exigeGerente, ...salvo.exigeGerente },
    balanca: { ...PADRAO.balanca, ...salvo.balanca },
    impressao: { ...PADRAO.impressao, ...salvo.impressao },
    temPin: !!salvo.pinHash,
  };
}

/** Salva o formulário de configuração (sem o PIN, que tem rota própria). */
export async function salvaConfigPdv(casaId, f) {
  const atual = (await consulta('SELECT pdv_config FROM casa WHERE id = $1', [casaId])).rows[0]?.pdv_config ?? {};
  const t = (k) => ({ pct: num(f[`${k}_pct`], 0, 30, PADRAO.taxas[k].pct), dias: Math.trunc(num(f[`${k}_dias`], 0, 60, PADRAO.taxas[k].dias)) });
  const novo = {
    ...atual,
    taxas: { debito: t('debito'), credito: t('credito'), parcelado: t('parcelado') },
    descontoMax: num(f.desconto_max, 0, 100, PADRAO.descontoMax),
    exigeGerente: { desconto: f.exige_desconto === '1', cancelar: f.exige_cancelar === '1', devolver: f.exige_devolver === '1' },
    balanca: { prefixo: /^2[0-9]?$/.test(f.balanca_prefixo ?? '') ? f.balanca_prefixo : '2', digitosCodigo: [4, 5, 6].includes(Number(f.balanca_digitos)) ? Number(f.balanca_digitos) : 5,
      tipo: f.balanca_tipo === 'peso' ? 'peso' : 'preco' },
    valeDias: Math.trunc(num(f.vale_dias, 0, 3650, PADRAO.valeDias)),
  };
  await consulta('UPDATE casa SET pdv_config = $2 WHERE id = $1', [casaId, JSON.stringify(novo)]);
  return { ok: true };
}

/**
 * Salva só uma parte da configuração (Minha Empresa tem uma tela para cada):
 * 'taxas' (o contrato com a maquininha) ou 'balanca'. O resto fica como está.
 */
export async function salvaParteDoPdv(casaId, parte, f) {
  const atual = (await consulta('SELECT pdv_config FROM casa WHERE id = $1', [casaId])).rows[0]?.pdv_config ?? {};
  const novo = { ...atual };
  if (parte === 'taxas') {
    const t = (k) => ({ pct: num(f[`${k}_pct`], 0, 30, PADRAO.taxas[k].pct), dias: Math.trunc(num(f[`${k}_dias`], 0, 60, PADRAO.taxas[k].dias)) });
    novo.taxas = { debito: t('debito'), credito: t('credito'), parcelado: t('parcelado') };
  } else if (parte === 'balanca') {
    novo.balanca = { prefixo: /^2[0-9]?$/.test(f.balanca_prefixo ?? '') ? f.balanca_prefixo : '2',
      digitosCodigo: [4, 5, 6].includes(Number(f.balanca_digitos)) ? Number(f.balanca_digitos) : 5, tipo: f.balanca_tipo === 'peso' ? 'peso' : 'preco' };
  } else if (parte === 'impressao') {
    // a tela "Impressora e gaveta" (/pdv/impressora): como imprimir depois da venda e o alerta de sangria
    novo.impressao = impressaoDoForm(f);
    novo.limiteGaveta = String(f.limite_gaveta ?? '').trim() === '' ? null : num(String(f.limite_gaveta).replace(/\./g, ''), 0, 1000000, null);
  } else return { erro: 'Parte desconhecida.' };
  await consulta('UPDATE casa SET pdv_config = $2 WHERE id = $1', [casaId, JSON.stringify(novo)]);
  return { ok: true };
}

// ------------------------------------------------------------------ PIN do gerente

const hashPin = (pin, sal = randomBytes(12).toString('hex')) => `${sal}:${scryptSync(String(pin), sal, 32).toString('hex')}`;
export async function definePin(casaId, pin) {
  if (!/^\d{4,8}$/.test(String(pin ?? ''))) return { erro: 'O PIN tem de 4 a 8 números.' };
  await consulta(`UPDATE casa SET pdv_config = jsonb_set(pdv_config, '{pinHash}', to_jsonb($2::text)) WHERE id = $1`, [casaId, hashPin(pin)]);
  return { ok: true };
}
function confere(pin, guardado) {
  if (!guardado || !/^\d{4,8}$/.test(String(pin ?? ''))) return false;
  const [sal, h] = guardado.split(':');
  const a = Buffer.from(scryptSync(String(pin), sal, 32).toString('hex'));
  const b = Buffer.from(h);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Quem não precisa de aprovação: o dono e o gerente. */
export const ehSupervisor = (acesso) => !acesso || acesso.titular || acesso.perfil === 'proprietario' || acesso.perfil === 'gerente';

/**
 * A ação precisa do gerente? Se precisa e veio o PIN certo, aprovada.
 * Devolve { ok, por } ou { precisa: true, motivo } ou { erro }.
 */
export const PIN_MAX_ERROS = 5;
export async function aprovacao(casaId, acesso, { acao, pin = null, detalhe = '' }) {
  const cfg = await configPdv(casaId);
  if (ehSupervisor(acesso)) return { ok: true, por: null };
  if (!cfg.exigeGerente[acao]) return { ok: true, por: null };
  const motivo = { desconto: `Desconto acima de ${cfg.descontoMax}%`, cancelar: 'Cancelar venda', devolver: 'Devolução ou troca' }[acao] + (detalhe ? ` — ${detalhe}` : '');
  if (!cfg.pinHash) return { erro: `${motivo}: precisa do gerente. Peça ao dono para criar o PIN do gerente em PDV → Configurar.` };
  if (pin === null || pin === undefined || pin === '') return { precisa: true, motivo };
  // 5 PINs errados travam por 15 minutos (sem isso, 10 mil tentativas acham um PIN de 4 dígitos)
  const t = (await consulta(`SELECT COALESCE((pdv_config->>'pinErros')::int, 0) AS erros, (pdv_config->>'pinTravadoAte')::timestamptz > now() AS travado FROM casa WHERE id = $1`, [casaId])).rows[0];
  if (t?.travado) return { erro: 'PIN do gerente travado por 15 minutos depois de 5 erros. Chame o gerente ou o dono.' };
  if (!confere(pin, cfg.pinHash)) {
    const erros = (t?.erros ?? 0) + 1;
    const trava = erros >= PIN_MAX_ERROS;
    await consulta(`UPDATE casa SET pdv_config = pdv_config || jsonb_build_object('pinErros', $2::int, 'pinTravadoAte', CASE WHEN $3 THEN to_jsonb(now() + interval '15 minutes') ELSE pdv_config->'pinTravadoAte' END) WHERE id = $1`, [casaId, trava ? 0 : erros, trava]);
    if (trava) return { erro: 'PIN do gerente errado 5 vezes: travado por 15 minutos.' };
    return { precisa: true, motivo, errado: true };
  }
  if (t?.erros) await consulta(`UPDATE casa SET pdv_config = pdv_config - 'pinErros' WHERE id = $1`, [casaId]);
  return { ok: true, por: 'gerente (PIN)' };
}

// ------------------------------------------------------------------ as contas do caixa

const CONTAS = {
  gaveta: { nome: 'PDV · Gaveta do caixa', tipo: 'dinheiro' },
  banco: { nome: 'PDV · Banco (Pix)', tipo: 'conta' },
  maquininha: { nome: 'PDV · Maquininha (a receber)', tipo: 'conta' },
  vales: { nome: 'PDV · Vales-troca (crédito de clientes)', tipo: 'conta' },
  cofre: { nome: 'PDV · Cofre', tipo: 'dinheiro' },
};

/** As contas do PDV desta empresa (cria as que faltam). `c` = a transação de quem chama. */
export async function contasPdv(c, casaId) {
  const r = await c.query(`SELECT id, papel FROM carteira WHERE casa_id = $1 AND papel IS NOT NULL`, [casaId]);
  const mapa = Object.fromEntries(r.rows.map((x) => [x.papel, x.id]));
  for (const [papel, d] of Object.entries(CONTAS)) {
    if (mapa[papel]) continue;
    mapa[papel] = (await c.query(
      `INSERT INTO carteira (casa_id, nome, tipo, bolso, papel) VALUES ($1, $2, $3, 'negocio', $4)
       ON CONFLICT (casa_id, papel) WHERE papel IS NOT NULL DO UPDATE SET nome = EXCLUDED.nome RETURNING id`,
      [casaId, d.nome, d.tipo, papel])).rows[0].id;
  }
  return mapa;
}

// ------------------------------------------------------------------ taxas e prazos da maquininha

const cent = (v) => Math.round((Number(v) || 0) * 100) / 100;
const somaDias = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/**
 * Como um pagamento em cartão vira dinheiro: as parcelas que a operadora
 * deposita (bruto, taxa e o dia). Crédito parcelado: uma por mês.
 */
export function recebiveisDoCartao(cfg, { forma, valor, parcelas = 1 }, hoje) {
  const t = forma === 'debito' ? cfg.taxas.debito : (parcelas > 1 ? cfg.taxas.parcelado : cfg.taxas.credito);
  const n = forma === 'credito' ? Math.max(1, parcelas) : 1;
  const taxaTotal = cent(valor * (t.pct / 100));
  const out = [];
  let restoBruto = cent(valor), restoTaxa = taxaTotal;
  for (let i = 1; i <= n; i++) {
    const bruto = i === n ? restoBruto : cent(valor / n);
    const taxa = i === n ? restoTaxa : cent(taxaTotal / n);
    restoBruto = cent(restoBruto - bruto); restoTaxa = cent(restoTaxa - taxa);
    out.push({ bruto, taxa, dia: somaDias(hoje, t.dias + (i - 1) * 30) });
  }
  return { parcelas: out, taxa: taxaTotal, pct: t.pct };
}

/** Dá baixa nos recebíveis de cartão (e nas taxas) que já caíram — de uma empresa ou de todas. */
export async function liquidaRecebiveis(hoje, casaId = null) {
  const r = await consulta(
    `UPDATE movimento SET situacao = 'baixado', valor_baixado = valor, baixado_em = data_caixa
      WHERE auto_liquida AND situacao = 'pendente' AND data_caixa <= $1::date AND ($2::uuid IS NULL OR casa_id = $2) RETURNING id`, [hoje, casaId]);
  return r.rowCount;
}

/** Etiqueta de balança: 2 + código + valor (preço em centavos ou peso em gramas) + dígito. */
export function leEtiquetaBalanca(codigo, balanca) {
  const d = String(codigo ?? '');
  if (!/^\d{13}$/.test(d) || !d.startsWith(balanca.prefixo)) return null;
  const ini = balanca.prefixo.length;
  const cod = d.slice(ini, ini + balanca.digitosCodigo);
  const valor = Number(d.slice(ini + balanca.digitosCodigo, 12));
  if (!valor) return null;
  return balanca.tipo === 'peso' ? { codigo: cod, peso: valor / 1000 } : { codigo: cod, preco: valor / 100 };
}
