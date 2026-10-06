/**
 * Gráficos em SVG, gerados no servidor. Sem biblioteca e sem script: o site
 * só roda script com nonce e não carrega nada de fora, e SVG pronto é leve,
 * imprime e funciona sem JavaScript. Cada ponto e cada barra tem <title> (o
 * navegador mostra o valor ao passar o mouse) e cada gráfico vem com a tabela
 * dos dados logo abaixo ("Ver dados") — para leitor de tela e para conferir.
 *
 * Tudo em viewBox: o gráfico estica na largura do painel e mantém a proporção.
 */
const escapa = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const CORES = {
  pagante: '#16805C', teste: '#C89211', sem_plano: '#A7B1C2', total: '#0E1B2E',
  novo: '#2E5584', reativacao: '#5B8FC9', expansao: '#16805C', contracao: '#E0915B', churn: '#C4501B',
  mrr: '#16805C', neutro: '#8A97AB',
};

/** Passo "bonito" para o eixo: 1, 2, 5 × 10^n. */
function escala(max, marcas = 4) {
  if (!(max > 0)) return { max: 1, passo: 1 };
  const bruto = max / marcas;
  const mag = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 5, 10].map((m) => m * mag).find((p) => p >= bruto) ?? 10 * mag;
  return { max: Math.ceil(max / passo) * passo, passo };
}

/** Mostra só alguns rótulos do eixo X quando são muitos. */
const salto = (n, cabe = 10) => Math.max(1, Math.ceil(n / cabe));

const L = 760, A = 250, M = { e: 52, d: 14, t: 14, b: 34 };
const larguraUtil = L - M.e - M.d, alturaUtil = A - M.t - M.b;

function eixoY(maxV, formato, { min = 0 } = {}) {
  // um passo só para os dois lados do zero, e os extremos alinhados nele
  const passo = escala(Math.max(maxV, -min, 0)).passo;
  const topo = Math.max(passo, Math.ceil(Math.max(maxV, 0) / passo) * passo);
  const base = min < 0 ? -Math.ceil(-min / passo) * passo : 0;
  const y = (v) => M.t + alturaUtil - ((v - base) / (topo - base || 1)) * alturaUtil;
  let marcas = '';
  for (let v = base; v <= topo + 1e-9; v += passo) {
    marcas += `<line x1="${M.e}" x2="${L - M.d}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="${v === 0 ? '#9AA6B8' : '#E6EAF0'}" stroke-width="1"/>`
      + `<text x="${M.e - 8}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#6B778C">${escapa(formato(v))}</text>`;
  }
  return { y, marcas };
}

function eixoX(rotulos, xDe) {
  const s = salto(rotulos.length);
  return rotulos.map((r, i) => (i % s === 0 || i === rotulos.length - 1
    ? `<text x="${xDe(i).toFixed(1)}" y="${A - 12}" text-anchor="middle" font-size="11" fill="#6B778C">${escapa(r)}</text>` : '')).join('');
}

const legenda = (series) => `<div class="leg">${series.map((s) => `<span><i style="background:${s.cor}"></i>${escapa(s.nome)}</span>`).join('')}</div>`;
const moldura = (titulo, svg) => `<svg viewBox="0 0 ${L} ${A}" role="img" aria-label="${escapa(titulo)}" preserveAspectRatio="xMidYMid meet" style="width:100%;height:auto;display:block">${svg}</svg>`;

/** A tabela "Ver dados" de um gráfico. */
export function tabelaDosDados(rotulos, series, formato = (v) => v) {
  return `<details class="dados"><summary>Ver dados</summary><div class="rolar"><table class="adm-t"><thead><tr><th>Período</th>${series.map((s) => `<th class="d">${escapa(s.nome)}</th>`).join('')}</tr></thead>
    <tbody>${rotulos.map((r, i) => `<tr><td>${escapa(r)}</td>${series.map((s) => `<td class="d">${escapa(formato(s.valores[i]))}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
}

/**
 * Linhas ou áreas (empilhadas, se `empilhado`). series: [{ nome, cor, valores[] }].
 * `linhaTotal`: desenha o total por cima das áreas empilhadas.
 */
export function graficoArea({ titulo, rotulos, series, empilhado = false, area = true, formato = (v) => v, linhaTotal = null }) {
  const n = rotulos.length;
  if (!n) return '<div class="vazio">Sem dados no período.</div>';
  const acum = rotulos.map((_, i) => series.reduce((s, x) => s + (x.valores[i] ?? 0), 0));
  const maxV = empilhado ? Math.max(...acum) : Math.max(...series.flatMap((s) => s.valores));
  const { y, marcas } = eixoY(maxV, formato);
  const xDe = (i) => M.e + (n === 1 ? larguraUtil / 2 : (i / (n - 1)) * larguraUtil);
  let base = rotulos.map(() => 0);
  let desenho = '';
  for (const s of series) {
    const topo = s.valores.map((v, i) => (empilhado ? base[i] : 0) + (v ?? 0));
    const pts = topo.map((v, i) => `${xDe(i).toFixed(1)},${y(v).toFixed(1)}`);
    if (area) {
      const baixo = (empilhado ? base : rotulos.map(() => 0)).map((v, i) => `${xDe(i).toFixed(1)},${y(v).toFixed(1)}`).reverse();
      desenho += `<polygon points="${[...pts, ...baixo].join(' ')}" fill="${s.cor}" fill-opacity="${empilhado ? 0.85 : 0.15}" stroke="none"/>`;
    }
    desenho += `<polyline points="${pts.join(' ')}" fill="none" stroke="${s.cor}" stroke-width="${area && empilhado ? 1 : 2.2}"/>`;
    if (n <= 40) {
      desenho += topo.map((v, i) => `<circle cx="${xDe(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="${area && empilhado ? 2 : 3}" fill="${s.cor}"><title>${escapa(`${rotulos[i]} · ${s.nome}: ${formato(s.valores[i] ?? 0)}`)}</title></circle>`).join('');
    }
    if (empilhado) base = topo;
  }
  if (linhaTotal) {
    const pts = acum.map((v, i) => `${xDe(i).toFixed(1)},${y(v).toFixed(1)}`);
    desenho += `<polyline points="${pts.join(' ')}" fill="none" stroke="${CORES.total}" stroke-width="2" stroke-dasharray="4 3"/>`
      + acum.map((v, i) => `<circle cx="${xDe(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="0" ><title>${escapa(`${rotulos[i]} · ${linhaTotal}: ${formato(v)}`)}</title></circle>`).join('');
  }
  const leg = linhaTotal ? [...series, { nome: linhaTotal, cor: CORES.total }] : series;
  return legenda(leg) + moldura(titulo, marcas + desenho + eixoX(rotulos, xDe));
}

/**
 * Barras agrupadas ou empilhadas, com valores negativos para baixo (movimentos
 * de receita: entra para cima, sai para baixo). `liquido`: marca o saldo de
 * cada período com um losango.
 */
export function graficoBarras({ titulo, rotulos, series, empilhado = true, formato = (v) => v, liquido = null }) {
  const n = rotulos.length;
  if (!n) return '<div class="vazio">Sem dados no período.</div>';
  const pos = rotulos.map((_, i) => series.reduce((s, x) => s + Math.max(0, x.valores[i] ?? 0), 0));
  const neg = rotulos.map((_, i) => series.reduce((s, x) => s + Math.min(0, x.valores[i] ?? 0), 0));
  const maxV = empilhado ? Math.max(0, ...pos) : Math.max(0, ...series.flatMap((s) => s.valores));
  const minV = empilhado ? Math.min(0, ...neg) : Math.min(0, ...series.flatMap((s) => s.valores));
  const { y, marcas } = eixoY(maxV, formato, { min: minV });
  const faixa = larguraUtil / n;
  const larg = Math.max(3, Math.min(46, faixa * (empilhado ? 0.62 : 0.8)));
  const xDe = (i) => M.e + faixa * i + faixa / 2;
  let desenho = '';
  rotulos.forEach((r, i) => {
    let subindo = 0, descendo = 0;
    series.forEach((s, k) => {
      const v = s.valores[i] ?? 0;
      if (!v) return;
      let x0, y0, y1;
      if (empilhado) {
        x0 = xDe(i) - larg / 2;
        if (v > 0) { y0 = y(subindo + v); y1 = y(subindo); subindo += v; } else { y0 = y(descendo); y1 = y(descendo + v); descendo += v; }
      } else {
        const w = larg / series.length;
        x0 = xDe(i) - larg / 2 + k * w;
        y0 = y(Math.max(0, v)); y1 = y(Math.min(0, v));
      }
      const w = empilhado ? larg : larg / series.length;
      desenho += `<rect x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${Math.max(1, w - (empilhado ? 0 : 1)).toFixed(1)}" height="${Math.max(0.5, y1 - y0).toFixed(1)}" fill="${s.cor}" rx="1.5"><title>${escapa(`${r} · ${s.nome}: ${formato(v)}`)}</title></rect>`;
    });
    if (liquido) {
      const v = series.reduce((s, x) => s + (x.valores[i] ?? 0), 0);
      const cx = xDe(i), cy = y(v);
      desenho += `<path d="M${cx} ${cy - 5} L${cx + 5} ${cy} L${cx} ${cy + 5} L${cx - 5} ${cy} Z" fill="${CORES.total}"><title>${escapa(`${r} · ${liquido}: ${formato(v)}`)}</title></path>`;
    }
  });
  const leg = liquido ? [...series, { nome: liquido, cor: CORES.total }] : series;
  return legenda(leg) + moldura(titulo, marcas + desenho + eixoX(rotulos, xDe));
}

/** Funil em barras horizontais, com a taxa de passagem entre etapas. */
export function graficoFunil(etapas) {
  const max = Math.max(1, ...etapas.map((e) => e.valor));
  return `<div class="funil">${etapas.map((e, i) => {
    const pct = Math.round((e.valor / max) * 100);
    const passa = i > 0 && etapas[i - 1].valor ? Math.round((e.valor / etapas[i - 1].valor) * 100) : null;
    return `<div class="etapa"><span class="nome">${escapa(e.nome)}</span>
      <span class="barra-f"><i style="width:${Math.max(pct, e.valor ? 2 : 0)}%;background:${e.cor}"></i></span>
      <b>${e.valor.toLocaleString('pt-BR')}</b><span class="taxa">${passa === null ? '' : `${passa}% da etapa anterior`}</span></div>`;
  }).join('')}</div>`;
}

/** Mapa de calor de coortes: linhas = mês de cadastro, colunas = meses depois. */
export function mapaDeCoortes(coortes, meses) {
  if (!coortes.length) return '<div class="vazio">Sem cadastros para formar coortes.</div>';
  const cor = (p) => (p === null ? '#F6F8FB' : `rgba(22,128,92,${(0.08 + (p / 100) * 0.82).toFixed(2)})`);
  const cab = Array.from({ length: meses }, (_, k) => `<th class="d">${k === 0 ? 'Mês 0' : `+${k}`}</th>`).join('');
  const linhas = coortes.map((c) => `<tr><td><b>${escapa(c.rotulo)}</b></td><td class="d">${c.tamanho}</td>${Array.from({ length: meses }, (_, k) => {
    const p = c.retencao[k] ?? null;
    return `<td class="d coorte" style="background:${cor(p)};color:${p !== null && p >= 55 ? '#fff' : 'inherit'}" title="${p === null ? '' : `${escapa(c.rotulo)}, mês ${k}: ${p}% (${c.ativos[k]} de ${c.tamanho})`}">${p === null ? '' : `${p}%`}</td>`;
  }).join('')}</tr>`).join('');
  return `<div class="rolar"><table class="adm-t coortes"><thead><tr><th>Cadastro</th><th class="d">Empresas</th>${cab}</tr></thead><tbody>${linhas}</tbody></table></div>`;
}
