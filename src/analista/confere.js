/**
 * O que impede o analista de inventar número — puro, sem banco e sem API.
 *
 * `calcula`: a única conta que o modelo pode fazer. Diferença, variação,
 * média, projeção: tudo passa por aqui, e o resultado volta como saída de
 * ferramenta. Assim a conta fica registrada e o número entra no "conferível".
 *
 * `confere`: todo valor em R$ e todo percentual da resposta precisa aparecer
 * em alguma saída de ferramenta (com a tolerância do arredondamento que a
 * resposta mostrou). O que não aparece é número sem origem — a resposta volta
 * para o modelo refazer, e se insistir sai com aviso.
 */

// ------------------------------------------------------------ calculadora

/**
 * Aritmética segura: números, + - * / ( ) e menos unário. Aceita vírgula
 * decimal ("1234,5") e ignora "R$" e separador de milhar com ponto quando
 * vier no formato brasileiro ("1.234,56"). Nada de eval.
 */
export function calcula(expressao) {
  const texto = String(expressao ?? '').replace(/R\$\s?/g, '').trim();
  if (!texto || texto.length > 300) return { erro: 'Expressão vazia ou longa demais.' };
  // número brasileiro com milhar (1.234,56) vira 1234.56; vírgula solta vira ponto
  const norm = texto
    // milhar sem centavos (1.234 ou 1.000.000): o ponto é de milhar, não decimal
    .replace(/\b\d{1,3}(?:\.\d{3})+(?![\d,])/g, (m) => m.replace(/\./g, ''))
    .replace(/\d{1,3}(?:\.\d{3})+,\d+/g, (m) => m.replace(/\./g, '').replace(',', '.'))
    .replace(/(\d),(\d)/g, '$1.$2');
  if (/[^0-9.+\-*/()\s%]/.test(norm)) return { erro: 'Só números e + - * / ( ) %.' };
  const tokens = norm.match(/\d+(?:\.\d+)?|[+\-*/()%]/g) ?? [];
  let i = 0;
  const olha = () => tokens[i];
  const anda = () => tokens[i++];
  function fator() {
    const t = anda();
    if (t === '-') return -fator();
    if (t === '+') return fator();
    if (t === '(') {
      const v = soma();
      if (anda() !== ')') throw new Error('parêntese aberto');
      return pct(v);
    }
    if (t !== undefined && /^\d/.test(t)) return pct(Number(t));
    throw new Error('expressão incompleta');
  }
  // "15%" = 0,15
  const pct = (v) => (olha() === '%' ? (anda(), v / 100) : v);
  function produto() {
    let v = fator();
    while (olha() === '*' || olha() === '/') {
      const op = anda();
      const d = fator();
      if (op === '/' && d === 0) throw new Error('divisão por zero');
      v = op === '*' ? v * d : v / d;
    }
    return v;
  }
  function soma() {
    let v = produto();
    while (olha() === '+' || olha() === '-') v = anda() === '+' ? v + produto() : v - produto();
    return v;
  }
  try {
    const v = soma();
    if (i !== tokens.length) throw new Error('sobrou algo no fim');
    if (!Number.isFinite(v)) throw new Error('resultado inválido');
    return { expressao: texto, resultado: Math.round(v * 10000) / 10000 };
  } catch (e) {
    return { erro: `Não deu para calcular: ${e.message}.` };
  }
}

// ------------------------------------------------------------ conferência

/** "1.234,56" → 1234.56; "1234.56" → 1234.56; "12,5" → 12.5. Devolve também as casas mostradas. */
function lerNumero(s) {
  let t = String(s).trim().replace(/\.+$/, '');
  let casas = 0;
  if (/,\d+$/.test(t)) { casas = t.split(',').pop().length; t = t.replace(/\./g, '').replace(',', '.'); }
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  else if (/\.\d+$/.test(t)) casas = t.split('.').pop().length;
  const v = Number(t);
  return Number.isFinite(v) ? { v, casas } : null;
}

const MULT = { mil: 1e3, milhao: 1e6, 'milhão': 1e6, milhoes: 1e6, 'milhões': 1e6, mi: 1e6 };

/**
 * Os números que a resposta afirma: valores em R$ (com "mil"/"milhões") e
 * percentuais. Contagens, datas e horas ficam de fora (ruído demais).
 */
export function numerosDaResposta(texto) {
  const achados = [];
  const s = String(texto ?? '');
  const reDinheiro = /R\$\s?(-?\d[\d.]*(?:,\d+)?)(?:\s?(mil|milh(?:ão|ao|ões|oes)|mi)\b)?/gi;
  for (const m of s.matchAll(reDinheiro)) {
    const n = lerNumero(m[1]);
    if (!n) continue;
    const mult = m[2] ? MULT[m[2].toLowerCase()] ?? 1 : 1;
    // tolerância: meia unidade da última casa mostrada ("R$ 12,3 mil" = ±50)
    achados.push({ texto: m[0], valor: n.v * mult, tol: (0.5 * 10 ** -n.casas) * mult + 1e-6, tipo: 'reais' });
  }
  for (const m of s.matchAll(/(-?\d+(?:[.,]\d+)?)\s?%/g)) {
    const n = lerNumero(m[1]);
    if (!n) continue;
    achados.push({ texto: m[0], valor: n.v, tol: Math.max(0.5 * 10 ** -n.casas, 0.05) + 1e-6, tipo: 'pct' });
  }
  return achados;
}

/** Todos os números presentes nas saídas das ferramentas (inclusive dentro de textos). */
export function numerosDasFontes(fontes) {
  const nums = [];
  const anda = (x) => {
    if (x === null || x === undefined) return;
    if (typeof x === 'number') { if (Number.isFinite(x)) nums.push(x); return; }
    if (typeof x === 'string') {
      for (const m of x.matchAll(/-?\d[\d.]*(?:,\d+)?/g)) { const n = lerNumero(m[0]); if (n) nums.push(n.v); }
      return;
    }
    if (Array.isArray(x)) { x.forEach(anda); return; }
    if (typeof x === 'object') Object.values(x).forEach(anda);
  };
  anda(fontes);
  return nums;
}

/**
 * Confere a resposta contra as fontes. Um número passa se algum número das
 * fontes bate (em módulo — "prejuízo de R$ 500" com resultado -500) dentro da
 * tolerância. Percentual também passa se for fração das fontes ×100 (0,23 → 23%).
 * Zero e 100% sempre passam.
 */
export function confere(texto, fontes) {
  const base = numerosDasFontes(fontes).map(Math.abs);
  const soltos = [];
  for (const n of numerosDaResposta(texto)) {
    const v = Math.abs(n.valor);
    if (v === 0 || (n.tipo === 'pct' && v === 100)) continue;
    const bate = base.some((b) => Math.abs(b - v) <= n.tol || (n.tipo === 'pct' && Math.abs(b * 100 - v) <= n.tol));
    if (!bate) soltos.push(n.texto);
  }
  return { ok: soltos.length === 0, soltos: [...new Set(soltos)] };
}
