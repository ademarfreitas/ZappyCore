/**
 * A tela da migração (migracao.js): escolher o arquivo, ver a prévia, gravar
 * e ver o relatório. O arquivo é lido no navegador e vai como texto, igual à
 * importação de sempre (html-importar.js): sem multipart e sem fetch.
 */
import { esc, moldura, topo } from './html.js';
import { ESTILO_IMPORTAR, SCRIPT_IMPORTAR } from './html-importar.js';
import { SISTEMAS, TIPOS } from './migracao.js';

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const data = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');

const ESTILO = `
.mg-t{width:100%;border-collapse:collapse;font-size:13px}
.mg-t th{text-align:left;font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--fraco);padding:7px 9px;border-bottom:1px solid var(--borda)}
.mg-t td{padding:7px 9px;border-bottom:1px solid var(--linha);vertical-align:top}
.mg-t .d{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.mg-rolar{overflow-x:auto;max-height:420px;overflow-y:auto}
.mg-n{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.mg-n div{background:#fff;border:1px solid var(--borda);border-radius:11px;padding:12px 14px}
.mg-n b{display:block;font-size:22px}
.mg-n span{font-size:12px;color:var(--fraco)}
.mg-f{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 14px}
.mg-f label{display:flex;flex-direction:column;gap:5px;font-size:13px;font-weight:600}
.mg-f select{min-height:40px;border:1px solid var(--borda);border-radius:9px;padding:0 10px;font-size:14px;background:#fff}
@media(max-width:640px){.mg-n,.mg-f{grid-template-columns:1fr}}
`;

const opcoes = (lista, atual, auto) => `${auto ? `<option value="auto">${esc(auto)}</option>` : ''}${Object.entries(lista).map(([k, n]) => `<option value="${k}"${atual === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}`;

function escolhas({ sistema = 'auto', tipo = 'auto' } = {}) {
  return `<div class="mg-f">
    <label>De qual sistema<select name="sistema">${opcoes(SISTEMAS, sistema, 'Descobrir pelo arquivo')}</select></label>
    <label>O que tem no arquivo<select name="tipo">${opcoes(TIPOS, tipo, 'Descobrir pelo arquivo')}</select></label>
  </div>`;
}

function tabela(itens, contas) {
  if (!itens.length) return '<div class="dica">Nada.</div>';
  const linhas = itens.slice(0, 300).map((i) => contas
    ? `<tr><td>${i.linha}</td><td>${esc(i.nome)}</td><td>${data(i.l.vencimento)}</td><td class="d">${reais(i.l.valor)}</td><td>${esc(i.motivo ?? '')}</td></tr>`
    : `<tr><td>${i.linha}</td><td>${esc(i.nome)}</td><td>${esc(i.motivo ?? '')}</td></tr>`).join('');
  const mais = itens.length > 300 ? `<div class="dica">…e mais ${itens.length - 300}.</div>` : '';
  return `<div class="mg-rolar"><table class="mg-t"><thead><tr><th>Linha</th><th>${contas ? 'Quem' : 'Nome'}</th>${contas ? '<th>Vence</th><th class="d">Em aberto</th>' : ''}<th>Detalhe</th></tr></thead><tbody>${linhas}</tbody></table></div>${mais}`;
}

function relatorio(r, { feito = false } = {}) {
  const contas = r.qual === 'contas';
  const fora = r.ignorados.map((x) => `<li>linha ${x.linha}: ${esc(x.motivo)}</li>`).join('');
  const avisos = (r.avisos ?? []).map((x) => `<li>${x.linha ? `linha ${x.linha}: ` : ''}${esc(x.motivo)}</li>`).join('');
  return `<section class="cx">
    <div class="dica">${esc(SISTEMAS[r.sistema])} · ${esc(TIPOS[r.tipo] ?? r.tipo)}${contas && r.totalEmAberto !== null ? ` · ${reais(r.totalEmAberto)} em aberto` : ''}</div>
    <div class="mg-n" style="margin-top:10px">
      <div><b>${r.novos.length}</b><span>${feito ? 'entraram' : 'vão entrar'}</span></div>
      <div><b>${r.atualizados.length}</b><span>${feito ? 'foram atualizados' : 'vão ser atualizados'}</span></div>
      <div><b>${r.ignorados.length}</b><span>${feito ? 'ficaram de fora' : 'vão ficar de fora'}</span></div>
    </div></section>
  <section class="cx"><h2 style="margin-top:0">${feito ? 'Entraram' : 'Vão entrar'}</h2>${tabela(r.novos, contas)}</section>
  ${contas ? '' : `<section class="cx"><h2 style="margin-top:0">${feito ? 'Atualizados' : 'Vão ser atualizados'}</h2>
    <div class="dica" style="margin-bottom:8px">Coluna vazia não apaga o que já estava. Produto que já existe não tem o estoque mexido.</div>${tabela(r.atualizados, false)}</section>`}
  ${fora ? `<section class="cx"><h2 style="margin-top:0">${feito ? 'Ficaram de fora' : 'Vão ficar de fora'}</h2><ul style="margin:0;padding-left:18px;font-size:13px">${fora}</ul></section>` : ''}
  ${avisos ? `<section class="cx"><h2 style="margin-top:0">Avisos</h2><div class="dica">A linha entra, o campo não.</div><ul style="margin:6px 0 0;padding-left:18px;font-size:13px">${avisos}</ul></section>` : ''}`;
}

/**
 * @param etapa 'escolher' | 'previa' | 'feito'
 */
export function paginaMigracao({ dono, plano = null, form, nonce = null, etapa = 'escolher', erro = null, r = null, texto = '', sistema = 'auto', tipo = 'auto' }) {
  let corpo;
  if (etapa === 'previa' && r) {
    corpo = `<div class="resultado ok" role="status">Prévia: nada foi gravado ainda. Confira e grave.</div>
    ${relatorio(r)}
    <form method="post" action="/migrar" class="cx">
      <input type="hidden" name="form" value="${esc(form)}"><input type="hidden" name="acao" value="gravar">
      <input type="hidden" name="sistema" value="${esc(r.sistema)}"><input type="hidden" name="tipo" value="${esc(r.tipo)}">
      <textarea name="csv" hidden>${esc(texto)}</textarea>
      <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="bt" type="submit"${r.novos.length + r.atualizados.length ? '' : ' disabled'}>Gravar ${r.novos.length + r.atualizados.length} ${r.qual === 'contas' ? 'contas' : 'cadastros'}</button>
      <a class="bt2" href="/migrar">Escolher outro arquivo</a></div>
    </form>`;
  } else if (etapa === 'feito' && r) {
    corpo = `<div class="resultado ok" role="status">Pronto. Este é o relatório do que foi gravado.</div>
    ${relatorio(r, { feito: true })}
    <div style="display:flex;gap:10px;flex-wrap:wrap"><a class="bt" href="/migrar">Migrar outro arquivo</a>
      <a class="bt2" href="${r.qual === 'contas' ? (r.tipo === 'receber' ? '/financeiro/receber' : '/financeiro/pagar') : `/${r.qual}`}">Ver no Zappy</a></div>`;
  } else {
    corpo = `${erro ? `<div class="resultado ruim" role="alert">${esc(erro)}</div>` : ''}
    <section class="cx">
      <h2 style="margin-top:0">Traga os seus dados do sistema antigo</h2>
      <div class="dica">Exporte do Bling, do MarketUP ou do GestãoClick a planilha de clientes, fornecedores, produtos (com o estoque) ou das contas a receber e a pagar, e escolha o arquivo aqui. O Zappy reconhece as colunas sozinho, mostra o que vai entrar e só grava quando você confirmar. Qualquer outra planilha com títulos nas colunas também serve.</div>
      <ul class="dica" style="margin:8px 0 0;padding-left:18px">
        <li>Cliente é reconhecido pelo CPF/CNPJ, depois pelo telefone e só então pelo nome. Dois com o mesmo nome e CPFs diferentes continuam dois.</li>
        <li>Das contas, entra só o que está em aberto (o saldo que falta). Conta paga ou cancelada fica de fora.</li>
        <li>Migrar o mesmo arquivo de novo não duplica.</li>
      </ul>
    </section>
    <form class="imp cx" method="post" action="/migrar" data-importar style="display:block">
      <input type="hidden" name="form" value="${esc(form)}"><input type="hidden" name="acao" value="previa">
      <input type="hidden" name="xlsx" data-xlsx>
      ${escolhas({ sistema, tipo })}
      <div class="acoes" style="justify-content:flex-start;margin-top:14px">
        <label class="bt3 forte">Escolher o arquivo (.xlsx ou .csv)
          <input type="file" accept=".xlsx,.csv,.txt,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" data-arquivo>
        </label>
      </div>
      <div class="lendo">Lendo o arquivo…</div>
      <details style="margin-top:12px">
        <summary>Ou copie as células da planilha e cole aqui</summary>
        <textarea name="csv" data-texto>${esc(texto)}</textarea>
        <button class="bt3 forte" type="submit" style="margin-top:8px">Ver a prévia</button>
      </details>
    </form>`;
  }
  const html = `${topo(dono, 'relatorios', '', plano)}<style>${ESTILO_IMPORTAR}${ESTILO}</style>
<main class="env" style="display:flex;flex-direction:column;gap:14px">
  <div><h1 style="margin:0">Migrar de outro sistema</h1><div class="dica">Bling, MarketUP, GestãoClick ou planilha</div></div>
  ${corpo}
</main>`;
  return moldura(`Migrar de outro sistema · ${dono?.negocio ?? dono?.nome ?? ''}`, html, nonce, etapa === 'escolher' ? SCRIPT_IMPORTAR : '');
}
