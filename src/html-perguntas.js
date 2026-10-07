/**
 * Telas de "Pergunte à sua empresa" e do Histórico (diário de operações).
 * A resposta é o mesmo texto do WhatsApp, convertido com cuidado: tudo passa
 * por esc() ANTES de virar negrito/itálico — nada do que o usuário digitou
 * vira HTML.
 */
import { esc, moldura, topo } from './html.js';
import { EXEMPLOS } from './perguntas.js';
import { EXEMPLOS_POR_ASSUNTO } from './perguntas-gestao.js';
import { RECURSOS, planoQueTem } from './planos.js';

export const ESTILO = `
.perg{max-width:760px;margin:0 auto;padding:28px 20px 60px}
.perg h1{font-size:24px;letter-spacing:-.02em;margin:0 0 14px}
.campo{display:flex;gap:8px}
.campo input{flex:1;min-width:0;font:inherit;font-size:16px;padding:13px 15px;border:1.5px solid #C9CED4;border-radius:11px;background:#fff}
.campo input:focus{outline:none;border-color:var(--marinho-3);box-shadow:0 0 0 3px rgba(46,85,132,.12)}
.campo button{font:inherit;font-weight:600;padding:0 18px;border:0;border-radius:11px;background:#0F7A57;color:#fff;cursor:pointer}
.exemplos{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.exemplos a{font-size:12.5px;padding:6px 10px;border-radius:99px;background:#F1F3F5;color:#3F454C;text-decoration:none}
.exemplos a:hover{background:#E4F2EC;color:#0B5C42}
.resp{margin-top:18px;background:#fff;border:1px solid var(--borda);border-radius:12px;padding:18px 20px;font-size:15px;line-height:1.65}
.resp .q{font-size:12.5px;color:var(--fraco);margin-bottom:8px}
.resp .leitura{display:block;margin-top:6px;padding:8px 10px;background:#FFF8E6;border-radius:8px}
.resp em{color:#6C737B}
.tranca{margin-top:18px;background:#F4FAF7;border:1px solid #CFE6DC;border-radius:12px;padding:16px 18px;font-size:14px}
.hist{margin-top:14px;display:flex;flex-direction:column;gap:8px}
.op{background:#fff;border:1px solid var(--borda);border-radius:11px;padding:12px 14px;display:flex;gap:12px;align-items:flex-start;justify-content:space-between}
.op.desfeita{opacity:.55}
.op .quando{font-size:12px;color:var(--fraco)}
.op .oque{font-weight:600;font-size:14.5px;margin:2px 0}
.op .msg{font-size:13px;color:var(--meio)}
.op .tag{font-size:11px;padding:2px 7px;border-radius:99px;background:#F1F3F5;color:var(--meio);margin-left:6px;font-weight:500}
.op form button{font:inherit;font-size:12.5px;padding:7px 11px;border:1px solid #D5D9DE;border-radius:8px;background:#fff;cursor:pointer}
.guia{margin-top:22px;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}
.guia div{background:#fff;border:1px solid var(--borda);border-radius:11px;padding:12px 14px}
.guia b{display:block;font-size:13px;margin-bottom:6px}
.guia a{display:block;font-size:13px;color:#3F454C;text-decoration:none;padding:3px 0}
.guia a:hover{color:#0B5C42;text-decoration:underline}
.aviso{margin-top:12px;padding:10px 14px;border-radius:10px;background:#E4F2EC;color:#0B5C42;font-size:14px}
@media(max-width:600px){.perg h1{font-size:21px}.op{flex-direction:column}}
`;

/** Texto do WhatsApp (*negrito*, _itálico_, • listas, 📌 leitura) → HTML seguro. */
export function textoParaHtml(t) {
  return esc(t ?? '')
    .replace(/\*([^*\n]+)\*/g, '<b>$1</b>')
    .replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,!?:]|$)/gm, '$1<em>$2</em>')
    .split('\n')
    .map((l) => (l.startsWith('📌') ? `<span class="leitura">${l}</span>` : l))
    .join('<br>');
}

export function campoDePergunta(valor = '', autofoco = false) {
  return `<form class="campo" action="/perguntar" method="get" role="search">
    <input name="q" value="${esc(valor)}" placeholder="Pergunte qualquer coisa sobre sua empresa…" aria-label="Pergunte qualquer coisa sobre sua empresa" autocomplete="off" maxlength="300"${autofoco ? ' autofocus' : ''}>
    <button type="submit">Perguntar</button>
  </form>
  <div class="exemplos">${EXEMPLOS.slice(0, 6).map((e) => `<a href="/perguntar?q=${encodeURIComponent(e)}">${esc(e)}</a>`).join('')}</div>`;
}

const SIMULACAO = EXEMPLOS.find((e) => /^se eu/i.test(e)) ?? EXEMPLOS.at(-1);

export function paginaPergunta({ dono, plano, pergunta, resposta, trancadoEm, ajuda = null, analise = null }) {
  const tranca = trancadoEm ? (() => {
    const alvo = planoQueTem(trancadoEm);
    return `<div class="tranca">🔒 <b>${esc(RECURSOS[trancadoEm] ?? 'Este recurso')}</b> está no <b>${esc(alvo?.nome ?? '+Empresa Plus')}</b>. Seu plano hoje é o ${esc(plano?.nome ?? '')}. <a href="/planos">Ver planos</a></div>`;
  })() : '';
  const corpo = `${topo(dono, 'perguntar', '', plano)}
<main class="perg">
  <h1>Pergunte à sua empresa</h1>
  ${campoDePergunta(pergunta, !pergunta)}
  ${resposta ? `<div class="resp"><div class="q">${esc(pergunta)}</div>${textoParaHtml(resposta)}${analise ? notaDoAnalista(analise) : ''}</div>` : ''}
  ${tranca}
  ${ajuda?.length ? blocoAjuda(ajuda) : ''}
  ${!pergunta ? `<div class="guia">${EXEMPLOS_POR_ASSUNTO.map((g) => `<div><b>${esc(g.titulo)}</b>${g.exemplos.map((e) => `<a href="/perguntar?q=${encodeURIComponent(e)}">${esc(e)}</a>`).join('')}</div>`).join('')}</div>
  <p style="margin-top:18px;font-size:13.5px;color:#6C737B;line-height:1.6">As respostas saem só do que você lançou — nenhum número é inventado. Quando faltar dado, eu digo. Pode perguntar do seu jeito, com as suas palavras: <i>o que mais sai?</i>, <i>qual meu carro-chefe?</i>, <i>o que tá acabando?</i>, <i>qual vendedor dá mais desconto?</i> Também dá para simular: <a href="/perguntar?q=${encodeURIComponent(SIMULACAO)}">${esc(SIMULACAO)}</a></p>` : ''}
</main>`;
  return moldura('Perguntar', `<style>${ESTILO}</style>${corpo}`);
}

const NOMES_DAS_CONSULTAS = {
  vendas_resumo: 'vendas', vendas_por: 'vendas por grupo', produto: 'produtos', cliente: 'clientes', contas: 'contas em aberto',
  caixa: 'caixa', resultado: 'resultado', resultado_mensal: 'resultado mês a mês', estoque: 'estoque', alertas: 'alertas',
  pdv: 'frente de caixa', clientes: 'CRM', maquininha: 'maquininha', calcular: 'calculadora',
  compras: 'reposição e compras', equipe_vendas: 'comissões e metas', orcamentos: 'orçamentos', funil: 'funil de vendas',
  notas_fiscais: 'notas fiscais', contratos: 'contratos', fornecedores: 'fornecedores', estoque_lojas: 'estoque entre lojas', ajuda: 'central de ajuda',
};
/** De onde saiu a resposta do analista: as consultas feitas e se os números foram conferidos. */
function notaDoAnalista(a) {
  const fontes = (a.ferramentas ?? []).map((f) => NOMES_DAS_CONSULTAS[f] ?? f);
  return `<p style="margin:12px 0 0;font-size:12.5px;color:#6C737B">🤖 Analista com IA${fontes.length ? ` · consultou: ${esc(fontes.join(', '))}` : ''}${a.conferido ? ' · números conferidos com os seus dados' : ''}</p>`;
}

/** A central de ajuda: o passo a passo e o botão para ir direto (o primeiro aberto, os outros recolhidos). */
function blocoAjuda(artigos) {
  return artigos.map((a, i) => `<details class="resp ajuda"${i === 0 ? ' open' : ''} style="margin-top:14px"><summary style="cursor:pointer;font-weight:700">💡 ${esc(a.titulo)}</summary>
    <ol style="margin:10px 0 12px 20px;line-height:1.6">${a.passos.map((p) => `<li>${esc(p)}</li>`).join('')}</ol>
    <a class="bt" href="${esc(a.link)}">${esc(a.rotulo)} →</a></details>`).join('');
}

const ORIGEM = { texto: 'escrito', audio: 'áudio', foto: 'foto', web: 'site' };
const quando = (d) => new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function paginaHistorico({ dono, plano, ops, form, aviso, desfazTodos = true }) {
  const linhas = ops.map((op) => `
    <div class="op${op.situacao === 'desfeita' ? ' desfeita' : ''}">
      <div>
        <div class="quando">${quando(op.criada_em)}<span class="tag">${esc(ORIGEM[op.origem] ?? op.origem)}</span>${op.corrige_id ? '<span class="tag">correção</span>' : ''}${op.situacao === 'desfeita' ? `<span class="tag">desfeito ${quando(op.desfeita_em)}</span>` : ''}</div>
        <div class="oque">${esc(op.resumo)}</div>
        ${op.mensagem ? `<div class="msg">Você mandou: “${esc(op.mensagem)}”</div>` : ''}
      </div>
      ${op.situacao === 'aplicada' && (desfazTodos || op.pessoa_id === dono.pessoaId) ? `<form method="post" action="/historico/desfazer">
        <input type="hidden" name="form" value="${esc(form)}"><input type="hidden" name="id" value="${esc(op.id)}">
        <button type="submit">Desfazer</button></form>` : ''}
    </div>`).join('');
  const corpo = `${topo(dono, 'historico', '', plano)}
<main class="perg">
  <h1>Histórico</h1>
  <div style="font-size:13.5px;color:#6C737B">Tudo que entrou pelo WhatsApp: o que você mandou e o que eu registrei. Desfazer apaga o que aquele lançamento criou.</div>
  ${aviso ? `<div class="aviso">${esc(aviso)}</div>` : ''}
  <div class="hist">${linhas || '<div class="op"><div>Nada registrado ainda.</div></div>'}</div>
</main>`;
  return moldura('Histórico', `<style>${ESTILO}</style>${corpo}`);
}
