/**
 * Boleto: código de barras, linha digitável e nosso número (padrão FEBRABAN).
 * Tudo puro — o banco e o arquivo CNAB ficam em cnab.js e boletos.js.
 *
 * O código de barras tem 44 posições:
 *   1–3 banco · 4 moeda (9 = real) · 5 DV geral (módulo 11) · 6–9 fator de
 *   vencimento · 10–19 valor (centavos) · 20–44 campo livre (cada banco o seu)
 *
 * A linha digitável é o mesmo código em outra ordem, em 5 campos, os 3
 * primeiros com DV módulo 10 — é o que a pessoa digita no app do banco.
 *
 * Fator de vencimento: dias desde 07/10/1997. Ele chegou a 9999 em
 * 21/02/2025 e recomeçou em 1000 no dia 22/02/2025 (a "nova base" da
 * FEBRABAN). Boleto com vencimento antes disso usa a base antiga.
 *
 * Campo livre: é do banco, não da FEBRABAN. Aqui estão Banco do Brasil
 * (convênio de 7 dígitos), Bradesco e Itaú; os outros ficam listados em
 * COBRANCA.md, e a remessa CNAB funciona para eles mesmo sem o código de
 * barras (o banco registra e devolve o boleto pronto).
 */

const so = (s) => String(s ?? '').replace(/\D/g, '');
const zeros = (v, n) => so(v).padStart(n, '0').slice(-n);

/** Módulo 10 (pesos 2 e 1 da direita para a esquerda; soma os dígitos do produto). */
export function modulo10(numero) {
  let soma = 0, peso = 2;
  for (const d of [...so(numero)].reverse()) {
    let p = Number(d) * peso;
    if (p > 9) p = Math.floor(p / 10) + (p % 10);
    soma += p;
    peso = peso === 2 ? 1 : 2;
  }
  const r = soma % 10;
  return r === 0 ? 0 : 10 - r;
}

/**
 * Módulo 11 com pesos 2 a `base` (9) da direita para a esquerda. Devolve o
 * resto e o DV "cru" (11 − resto); cada uso decide o que fazer com 0, 10 e 11.
 */
export function modulo11(numero, base = 9) {
  let soma = 0, peso = 2;
  for (const d of [...so(numero)].reverse()) {
    soma += Number(d) * peso;
    peso = peso === base ? 2 : peso + 1;
  }
  const resto = soma % 11;
  return { resto, dv: 11 - resto };
}

/** DV geral do código de barras: 0, 10 e 11 viram 1. */
export function dvCodigoDeBarras(codigo43) {
  const { dv } = modulo11(codigo43);
  return dv === 0 || dv === 10 || dv === 11 ? 1 : dv;
}

const DIA = 86400000;
const BASE_ANTIGA = Date.UTC(1997, 9, 7);
const BASE_NOVA = Date.UTC(2025, 1, 22);

/** O fator de vencimento (4 dígitos) de uma data ISO. */
export function fatorVencimento(iso) {
  const t = Date.parse(`${iso}T00:00:00Z`);
  if (Number.isNaN(t)) throw new Error(`data inválida: ${iso}`);
  if (t >= BASE_NOVA) {
    const f = 1000 + Math.round((t - BASE_NOVA) / DIA);
    if (f > 9999) throw new Error('vencimento depois de 2049: fora do fator');
    return f;
  }
  const f = Math.round((t - BASE_ANTIGA) / DIA);
  if (f < 1000) throw new Error('vencimento antes de 03/07/2000: fora do fator');
  return f;
}

/** A data de um fator. `perto` = uma data perto do vencimento, para escolher a base (o fator se repete). */
export function dataDoFator(fator, perto = new Date().toISOString().slice(0, 10)) {
  const f = Number(fator);
  if (!f) return null;
  const nova = new Date(BASE_NOVA + (f - 1000) * DIA).toISOString().slice(0, 10);
  const antiga = new Date(BASE_ANTIGA + f * DIA).toISOString().slice(0, 10);
  const d = (x) => Math.abs(Date.parse(x) - Date.parse(perto));
  return d(nova) <= d(antiga) ? nova : antiga;
}

/** Monta os 44 dígitos. `valor` em reais. */
export function codigoDeBarras({ banco, vencimento, valor, campoLivre, moeda = '9' }) {
  const livre = so(campoLivre);
  if (livre.length !== 25) throw new Error(`campo livre com ${livre.length} dígitos (precisa de 25)`);
  const centavos = Math.round(Number(valor) * 100);
  if (!(centavos > 0) || centavos > 99999999_99) throw new Error('valor do boleto fora do limite');
  const sem = `${zeros(banco, 3)}${moeda}${String(fatorVencimento(vencimento)).padStart(4, '0')}${String(centavos).padStart(10, '0')}${livre}`;
  return `${sem.slice(0, 4)}${dvCodigoDeBarras(sem)}${sem.slice(4)}`;
}

/** Confere o DV de um código de barras de 44 dígitos. */
export function codigoValido(codigo) {
  const c = so(codigo);
  return c.length === 44 && Number(c[4]) === dvCodigoDeBarras(c.slice(0, 4) + c.slice(5));
}

/** A linha digitável (47 dígitos), formatada como no boleto. */
export function linhaDigitavel(codigo) {
  const c = so(codigo);
  if (c.length !== 44) throw new Error('código de barras precisa de 44 dígitos');
  const livre = c.slice(19);
  const c1 = `${c.slice(0, 4)}${livre.slice(0, 5)}`;
  const c2 = livre.slice(5, 15);
  const c3 = livre.slice(15, 25);
  const f1 = `${c1}${modulo10(c1)}`, f2 = `${c2}${modulo10(c2)}`, f3 = `${c3}${modulo10(c3)}`;
  return `${f1.slice(0, 5)}.${f1.slice(5)} ${f2.slice(0, 5)}.${f2.slice(5)} ${f3.slice(0, 5)}.${f3.slice(5)} ${c[4]} ${c.slice(5, 19)}`;
}

/** De volta: a linha digitável (com ou sem pontos) → o código de barras, conferindo os 3 DVs. */
export function codigoDaLinha(linha) {
  const l = so(linha);
  if (l.length !== 47) return null;
  const f1 = l.slice(0, 10), f2 = l.slice(10, 21), f3 = l.slice(21, 32);
  for (const f of [f1, f2, f3]) if (modulo10(f.slice(0, -1)) !== Number(f.slice(-1))) return null;
  const codigo = `${f1.slice(0, 4)}${l[32]}${l.slice(33, 47)}${f1.slice(4, 9)}${f2.slice(0, 10)}${f3.slice(0, 10)}`;
  return codigoValido(codigo) ? codigo : null;
}

// ------------------------------------------------------------------ bancos

/**
 * O que cada banco põe no campo livre e como mostra o nosso número.
 * `cfg` = { agencia, conta, carteira, convenio } (só dígitos); `n` = o
 * sequencial do nosso número da empresa.
 */
export const BANCOS = {
  '001': {
    nome: 'Banco do Brasil',
    // convênio de 7 dígitos: nosso número = convênio + 10 dígitos do sequencial (17, sem DV)
    nossoNumero: (cfg, n) => `${zeros(cfg.convenio, 7)}${zeros(n, 10)}`,
    campoLivre: (cfg, n) => `000000${zeros(cfg.convenio, 7)}${zeros(n, 10)}${zeros(cfg.carteira, 2)}`,
    confere: (cfg) => (so(cfg.convenio).length === 7 ? null : 'No Banco do Brasil o convênio precisa ter 7 dígitos (os de 4 e 6 ainda não estão aqui).'),
  },
  '237': {
    nome: 'Bradesco',
    // nosso número: carteira + 11 dígitos, DV módulo 11 base 7 ("P" quando o resto dá 1, 0 quando dá 0)
    nossoNumero: (cfg, n) => {
      const base = `${zeros(cfg.carteira, 2)}${zeros(n, 11)}`;
      const { resto } = modulo11(base, 7);
      const dv = resto === 0 ? '0' : resto === 1 ? 'P' : String(11 - resto);
      return `${zeros(cfg.carteira, 2)}/${zeros(n, 11)}-${dv}`;
    },
    campoLivre: (cfg, n) => `${zeros(cfg.agencia, 4)}${zeros(cfg.carteira, 2)}${zeros(n, 11)}${zeros(cfg.conta, 7)}0`,
    confere: () => null,
  },
  '341': {
    nome: 'Itaú',
    // DAC do nosso número: módulo 10 de agência + conta + carteira + nosso número
    nossoNumero: (cfg, n) => `${zeros(cfg.carteira, 3)}/${zeros(n, 8)}-${modulo10(`${zeros(cfg.agencia, 4)}${zeros(cfg.conta, 5)}${zeros(cfg.carteira, 3)}${zeros(n, 8)}`)}`,
    campoLivre: (cfg, n) => {
      const ag = zeros(cfg.agencia, 4), ct = zeros(cfg.conta, 5), car = zeros(cfg.carteira, 3), nn = zeros(n, 8);
      return `${car}${nn}${modulo10(`${ag}${ct}${car}${nn}`)}${ag}${ct}${modulo10(`${ag}${ct}`)}000`;
    },
    confere: () => null,
  },
};

/** Os bancos que a remessa aceita (o layout FEBRABAN é o mesmo); só os de BANCOS têm código de barras aqui. */
export const NOMES_DOS_BANCOS = {
  '001': 'Banco do Brasil', '033': 'Santander', '104': 'Caixa', '237': 'Bradesco', '341': 'Itaú',
  '748': 'Sicredi', '756': 'Sicoob', '077': 'Inter', '260': 'Nubank', '336': 'C6', '422': 'Safra', '041': 'Banrisul',
};

/**
 * O boleto inteiro de uma conta: nosso número, código de barras e linha.
 * Banco sem campo livre aqui → `{ semCodigo: true }` (a remessa ainda vai).
 */
export function montaBoleto(cfg, { sequencial, vencimento, valor }) {
  const b = BANCOS[cfg.banco];
  if (!b) return { semCodigo: true, nossoNumero: zeros(sequencial, 10) };
  const erro = b.confere(cfg);
  if (erro) return { erro };
  const codigo = codigoDeBarras({ banco: cfg.banco, vencimento, valor, campoLivre: b.campoLivre(cfg, sequencial) });
  return { nossoNumero: b.nossoNumero(cfg, sequencial), codigo, linha: linhaDigitavel(codigo) };
}
