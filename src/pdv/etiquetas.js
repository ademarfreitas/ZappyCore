/**
 * Etiquetas de código de barras para a prateleira e para o produto.
 *
 * Produto que veio sem código (artesanato, roupa da confecção, granel) ganha
 * um CÓDIGO INTERNO de 13 dígitos começando com 29 — a faixa que o GS1 Brasil
 * reserva para uso dentro da loja, então nunca colide com um código de
 * fábrica. O dígito verificador é o do EAN-13: o leitor aceita como qualquer
 * outro.
 *
 * O desenho é SVG puro (EAN-13 e EAN-8; UPC-A vira EAN-13 com 0 na frente):
 * imprime nítido em qualquer impressora, inclusive a térmica de etiqueta.
 */
import { consulta, transacao } from '../banco.js';

const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const R = L.map((p) => p.split('').map((b) => (b === '1' ? '0' : '1')).join(''));
const G = R.map((p) => p.split('').reverse().join(''));
const PARIDADE = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

/** O dígito verificador (GTIN) do corpo sem ele. */
export function digitoGtin(corpo) {
  const soma = String(corpo).split('').reverse().map(Number).reduce((s, n, i) => s + n * (i % 2 === 0 ? 3 : 1), 0);
  return String((10 - (soma % 10)) % 10);
}

/** As barras (string de 0 e 1) de um EAN-13 ou EAN-8 — null se o código não é um dos dois. */
export function barrasEan(codigo) {
  let d = String(codigo ?? '').replace(/\D/g, '');
  if (d.length === 12) d = `0${d}`;
  if (d.length === 13) {
    const p = PARIDADE[Number(d[0])];
    const esq = d.slice(1, 7).split('').map((n, i) => (p[i] === 'L' ? L : G)[Number(n)]).join('');
    const dir = d.slice(7).split('').map((n) => R[Number(n)]).join('');
    return { digitos: d, barras: `101${esq}01010${dir}101` };
  }
  if (d.length === 8) {
    const esq = d.slice(0, 4).split('').map((n) => L[Number(n)]).join('');
    const dir = d.slice(4).split('').map((n) => R[Number(n)]).join('');
    return { digitos: d, barras: `101${esq}01010${dir}101` };
  }
  return null;
}

/** O SVG do código (com os números embaixo). Largura em módulos; a altura em proporção. */
export function svgEan(codigo, { modulo = 2, altura = 60 } = {}) {
  const b = barrasEan(codigo);
  if (!b) return null;
  const margem = 9 * modulo;
  const larg = b.barras.length * modulo + margem * 2;
  const guarda = (i) => i < 3 || i >= b.barras.length - 3 || (i >= (b.barras.length - 5) / 2 && i < (b.barras.length + 5) / 2);
  const rets = [];
  for (let i = 0; i < b.barras.length; i++) {
    if (b.barras[i] !== '1') continue;
    rets.push(`<rect x="${margem + i * modulo}" y="0" width="${modulo}" height="${guarda(i) ? altura + 8 : altura}"/>`);
  }
  const fonte = 7 * modulo;
  const texto = b.digitos.length === 13
    ? `<text x="${margem - 2 * modulo}" y="${altura + fonte + 2}" text-anchor="end">${b.digitos[0]}</text>`
      + `<text x="${margem + 24 * modulo}" y="${altura + fonte + 2}" text-anchor="middle">${b.digitos.slice(1, 7)}</text>`
      + `<text x="${margem + 71 * modulo}" y="${altura + fonte + 2}" text-anchor="middle">${b.digitos.slice(7)}</text>`
    : `<text x="${margem + 17 * modulo}" y="${altura + fonte + 2}" text-anchor="middle">${b.digitos.slice(0, 4)}</text>`
      + `<text x="${margem + 50 * modulo}" y="${altura + fonte + 2}" text-anchor="middle">${b.digitos.slice(4)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${larg} ${altura + fonte + 6}" role="img" aria-label="Código de barras ${b.digitos}">`
    + `<rect width="100%" height="100%" fill="#fff"/><g fill="#000">${rets.join('')}</g>`
    + `<g font-family="ui-monospace,Consolas,monospace" font-size="${fonte}" fill="#000">${texto}</g></svg>`;
}

/** Os produtos para a tela de etiquetas. */
export async function produtosParaEtiqueta(casaId) {
  return (await consulta(
    `SELECT id, nome, preco::float AS preco, codigo_barras AS cb, sku, estoque::float AS estoque, tipo
       FROM produto WHERE casa_id = $1 AND ativo AND tipo = 'produto' ORDER BY nome LIMIT 3000`, [casaId])).rows;
}

/**
 * Dá um código interno (29 + sequência + dígito) aos produtos escolhidos que
 * ainda não têm código. Devolve quantos ganharam.
 */
export async function geraCodigosInternos(casaId, ids) {
  const lista = (Array.isArray(ids) ? ids : []).filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 500);
  if (!lista.length) return { ok: true, gerados: 0 };
  return transacao(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 29))', [casaId]);
    const maior = (await c.query(
      `SELECT COALESCE(max(substr(codigo_barras, 3, 10)::bigint), 0) AS n FROM produto
        WHERE casa_id = $1 AND codigo_barras ~ '^29[0-9]{11}$'`, [casaId])).rows[0].n;
    let seq = Number(maior);
    let gerados = 0;
    for (const id of lista) {
      const p = (await c.query(`SELECT id FROM produto WHERE id = $1 AND casa_id = $2 AND codigo_barras IS NULL`, [id, casaId])).rows[0];
      if (!p) continue;
      seq += 1;
      const corpo = `29${String(seq).padStart(10, '0')}`;
      await c.query('UPDATE produto SET codigo_barras = $3, atualizado_em = now() WHERE id = $1 AND casa_id = $2', [id, casaId, corpo + digitoGtin(corpo)]);
      gerados++;
    }
    return { ok: true, gerados };
  });
}
