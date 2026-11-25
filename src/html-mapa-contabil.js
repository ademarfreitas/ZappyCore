/**
 * A tela do mapa de contas (contabil/mapa.js): o plano referencial, com a
 * conta de cada categoria, para o contador trocar pelo plano dele. A mesma
 * tela serve ao dono (/contador/mapa) e ao contador pelo link (/c/…/mapa) —
 * é a única coisa que o link do contador pode mudar: o plano de contas é
 * trabalho dele, e não mexe em nenhum número da empresa.
 */
import { esc, moldura, topo } from './html.js';
import { PLANO_REFERENCIAL, rotuloDaChave } from './contabil/mapa.js';

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const data = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

const ESTILO = `
.mp-t{width:100%;border-collapse:collapse;font-size:13px}
.mp-t th{text-align:left;font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--fraco);padding:7px 8px;border-bottom:1px solid var(--borda)}
.mp-t td{padding:6px 8px;border-bottom:1px solid var(--linha);vertical-align:middle}
.mp-t input{width:100%;min-height:34px;border:1px solid var(--borda);border-radius:8px;padding:0 8px;font-size:13px}
.mp-t input.cod{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;max-width:130px}
.mp-t .g{font-size:11px;color:var(--fraco)}
.mp-t .d{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.mp-t .e{color:#A8380A;font-size:12px}
.mp-rolar{overflow-x:auto}
@media(max-width:700px){.mp-t thead{display:none}.mp-t tr{display:block;padding:8px 0;border-bottom:1px solid var(--borda)}.mp-t td{display:block;border:0;padding:3px 0}}
`;

export function paginaMapaContabil({ dono = null, plano = null, mapa, amostra = [], form = '', nonce = null, publico = false, base = '/contador', empresa = null, erros = {}, aviso = null, mes = '', antes = '' }) {
  let grupo = '';
  const linhas = PLANO_REFERENCIAL.map((p) => {
    const m = mapa[p.chave];
    const cab = p.grupo !== grupo ? `<tr><td colspan="4" class="g" style="padding-top:14px"><b>${esc(p.grupo)}</b></td></tr>` : '';
    grupo = p.grupo;
    return `${cab}<tr>
      <td>${esc(rotuloDaChave(p.chave))}${m.mudou ? ' <span class="g">(trocada)</span>' : ''}</td>
      <td><input class="cod" name="conta_${p.chave}" value="${esc(m.conta)}" maxlength="30" aria-label="Código da conta de ${esc(rotuloDaChave(p.chave))}">${erros[p.chave] ? `<div class="e">${esc(erros[p.chave])}</div>` : ''}</td>
      <td><input name="nome_${p.chave}" value="${esc(m.nome)}" maxlength="120" aria-label="Nome da conta"></td>
      <td class="g">padrão ${esc(p.conta)}</td></tr>`;
  }).join('');
  const lanc = amostra.length ? `<div class="mp-rolar"><table class="mp-t"><thead><tr><th>Dia</th><th>Débito</th><th>Crédito</th><th class="d">Valor</th><th>Histórico</th></tr></thead><tbody>
    ${amostra.slice(0, 15).map((l) => `<tr><td>${data(l.data)}</td><td>${esc(l.debito)} ${esc(l.nomeDebito)}</td><td>${esc(l.credito)} ${esc(l.nomeCredito)}</td><td class="d">${reais(l.valor)}</td><td>${esc(l.historico)}</td></tr>`).join('')}
    </tbody></table></div>${amostra.length > 15 ? `<div class="dica">…e mais ${amostra.length - 15} no arquivo do pacote.</div>` : ''}` : '<div class="dica">Nenhum lançamento neste mês ainda.</div>';
  const corpo = `${publico ? '' : topo(dono, 'contador', '', plano)}<style>${ESTILO}</style>${antes ? `<main class="env" style="padding-bottom:0">${antes}</main>` : ''}
<main class="env" style="display:flex;flex-direction:column;gap:14px">
  <a class="volta" href="${esc(base)}">← Contador e impostos</a>
  <div><h1 style="margin:0">Plano de contas</h1>
    <div class="dica">${publico ? `${esc(empresa?.negocio_nome ?? '')} · ` : ''}Cada categoria do Zappy cai numa conta contábil. O pacote do mês sai com a conta débito e a conta crédito de cada lançamento (arquivo 06), pronto para importar. Troque o código e o nome pelos do seu plano: daí em diante o arquivo sai com eles.</div></div>
  ${aviso ? `<div class="tudo-ok" role="status">${esc(aviso)}</div>` : ''}
  <form method="post" action="${esc(base)}/mapa" class="cx">
    <input type="hidden" name="form" value="${esc(form)}">
    <div class="mp-rolar"><table class="mp-t"><thead><tr><th>No Zappy</th><th>Conta</th><th>Nome da conta</th><th></th></tr></thead><tbody>${linhas}</tbody></table></div>
    <div style="display:flex;gap:10px;align-items:center;margin-top:12px;flex-wrap:wrap"><button class="bt" type="submit">Salvar o plano</button>
      <span class="dica">Deixar igual ao padrão volta a usar o padrão.</span></div>
  </form>
  <section class="cx"><h2 style="margin-top:0">Como os lançamentos de ${esc(mes)} saem</h2>
    <div class="dica" style="margin-bottom:8px">Venda à vista: débito no caixa, crédito na receita. A prazo: débito em clientes e, quando o cliente paga, caixa contra clientes. Gasto: a despesa contra o caixa, ou contra fornecedores até ser pago.</div>
    ${lanc}</section>
</main>`;
  return moldura(`Plano de contas · ${publico ? empresa?.negocio_nome ?? '' : dono?.negocio ?? dono?.nome ?? ''}`, corpo, nonce);
}
