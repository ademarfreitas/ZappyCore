/**
 * O bloco "Importar planilha" das abas Clientes, Produtos e Fornecedores.
 *
 * Sem multipart. O navegador lê o arquivo, decide a codificação e põe o TEXTO
 * num campo escondido; o formulário vai como um POST comum. Isso poupa um
 * parser de multipart (superfície nova de ataque, para um formulário só) e
 * funciona com o CSP como está — sem abrir `connect-src` para fetch.
 *
 * A codificação é decidida aqui porque é aqui que estão os BYTES: o "CSV" do
 * Excel brasileiro sai em Windows-1252, e lido como UTF-8 vira "Jo�o" — e
 * "Jo�o" vira um cliente novo ao lado do João que já existia.
 *
 * Sem JavaScript, o campo de colar continua funcionando: é o mesmo formulário.
 * E colar é, na prática, o caminho mais rápido de quem já tem a lista numa
 * planilha — copiar as células e colar dá texto separado por TAB, que o
 * importador aceita.
 */
import { esc } from './html.js';
import { MODELOS } from './importar.js';

export const ESTILO_IMPORTAR = `
details.imp-det{background:var(--papel);border:1px solid var(--borda);border-radius:var(--r-g);box-shadow:var(--sombra)}
details.imp-det>summary{list-style:none;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px}
details.imp-det>summary::-webkit-details-marker{display:none}
details.imp-det>summary .t{font-size:13.5px;font-weight:600}
details.imp-det>summary .t small{display:block;font-weight:400;font-size:12px;color:var(--fraco);margin-top:2px}
details.imp-det>summary .bt3{pointer-events:none}
details.imp-det[open]>summary{border-bottom:1px solid var(--linha)}
details.imp-det .imp{padding:16px 18px 18px}
.imp{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:14px 20px;align-items:center}
.imp h2{margin:0}
.imp .acoes{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.imp .bt3{display:inline-flex;align-items:center;gap:7px;min-height:38px;padding:0 14px;border-radius:9px;font-size:13px;font-weight:600;cursor:pointer;border:1px solid var(--borda);background:#fff;color:var(--tinta);white-space:nowrap}
.imp .bt3:hover{border-color:var(--marinho-3);color:var(--marinho)}
.imp .bt3.forte{background:var(--marinho);border-color:var(--marinho);color:#fff}
.imp .bt3.forte:hover{background:var(--marinho-2);color:#fff}
.imp input[type=file]{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
.imp .zap2{grid-column:1 / -1;display:flex;gap:9px;align-items:flex-start;font-size:12.5px;color:var(--meio);background:#F3F8F5;border:1px solid #D6EADF;border-radius:9px;padding:9px 12px;line-height:1.5}
.imp .zap2 b{color:var(--tinta)}
.imp details{grid-column:1 / -1;font-size:12.5px}
.imp details summary{cursor:pointer;color:var(--meio)}
.imp textarea{width:100%;min-height:110px;margin-top:8px;font:12.5px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;padding:10px;border:1px solid var(--borda);border-radius:9px;resize:vertical}
.imp .lendo{grid-column:1 / -1;font-size:12.5px;color:var(--marinho-3);display:none}
.imp.ocupado .lendo{display:block}
.resultado{border-radius:11px;padding:14px 18px;font-size:13.5px;line-height:1.55;white-space:pre-line}
.resultado.ok{background:var(--entra-fundo);border:1px solid #CFE6DC;color:var(--entra-forte)}
.resultado.ruim{background:var(--barro-fundo);border:1px solid #F2D2C2;color:#8A2E08}
@media(max-width:700px){.imp{grid-template-columns:1fr}.imp .acoes{justify-content:flex-start}}
`;

/**
 * @param qual     'clientes' | 'produtos' | 'fornecedores'
 * @param form     o token de formulário da sessão (anti-CSRF)
 * @param trancado texto do cadeado quando o plano não tem o recurso
 */
export function blocoImportar(qual, { form, trancado = null } = {}) {
  const m = MODELOS[qual];
  if (!m) return '';
  const colunas = m.colunas.map((c) => c.rotulo + (c.obrigatorio ? '*' : '')).join(' · ');
  if (trancado) {
    return `<div class="cx"><div class="imp"><div><h2>Importar ${esc(m.titulo.toLowerCase())}</h2>
      <div class="dica">${esc(trancado)} <a href="/planos">Ver planos</a></div></div></div></div>`;
  }
  // fechado por padrão: importar é de vez em quando; a lista é o que se olha todo dia
  return `<details class="imp-det">
    <summary><span class="t">Importar de uma planilha<small>Excel ou CSV · importar de novo não duplica</small></span><span class="bt3">Importar planilha</span></summary>
    <form class="imp" method="post" action="/importar/${qual}" data-importar>
    <input type="hidden" name="form" value="${esc(form ?? '')}">
    <input type="hidden" name="xlsx" data-xlsx>
    <div>
      <h2>Importar ${esc(m.titulo.toLowerCase())} de uma planilha</h2>
      <div class="dica">Colunas: ${esc(colunas)}. Importar de novo não duplica: quem já existe é atualizado, e coluna vazia não apaga nada.</div>
    </div>
    <div class="acoes">
      <a class="bt3" href="/importar/modelo/${qual}.xlsx" download>Baixar modelo (Excel)</a>
      <label class="bt3 forte">Importar planilha
        <input type="file" accept=".xlsx,.csv,.txt,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" data-arquivo>
      </label>
    </div>
    <div class="lendo">Lendo o arquivo…</div>
    <div class="zap2"><span>💬</span><span>Prefere pelo celular? <b>Mande a planilha no WhatsApp</b> com a palavra <b>${esc(m.titulo.toLowerCase())}</b> na mensagem, e eu importo por lá.</span></div>
    <details>
      <summary>Ou copie as células da sua planilha e cole aqui</summary>
      <textarea name="csv" placeholder="${esc(m.colunas.map((c) => c.rotulo).join('\t'))}" data-texto></textarea>
      <button class="bt3 forte" type="submit" style="margin-top:8px">Importar o que colei</button>
    </details>
    <div class="dica" style="grid-column:1 / -1">Preencha o modelo no Excel e importe o próprio arquivo (.xlsx) — uma coluna por campo, com a aba "Como preencher". CSV também vale: <a href="/importar/modelo/${qual}.csv" download>modelo em CSV</a>. Vindo do Bling, do MarketUP ou do GestãoClick? <a href="/migrar">Migre a planilha deles como está</a>.</div>
  </form></details>`;
}

/**
 * Lê o arquivo escolhido e envia. UTF-8 primeiro, com `fatal`: se algum byte
 * não fechar, é Windows-1252 — o "CSV" normal do Excel no Brasil.
 */
export const SCRIPT_IMPORTAR = `
document.querySelectorAll('form[data-importar]').forEach(function (f) {
  var arq = f.querySelector('[data-arquivo]');
  var txt = f.querySelector('[data-texto]');
  if (!arq || !txt) return;
  arq.addEventListener('change', function () {
    var a = arq.files && arq.files[0];
    if (!a) return;
    if (/\\.xls$/i.test(a.name)) {
      alert('Esse arquivo é do Excel antigo (.xls). No Excel, use "Salvar como" → Pasta de Trabalho do Excel (.xlsx).');
      arq.value = '';
      return;
    }
    // .xlsx vai inteiro, em base64, e o servidor lê as colunas
    if (/\\.xlsx$/i.test(a.name)) {
      if (a.size > 600000) { alert('Planilha grande demais (máximo ~600 KB). Divida em duas.'); arq.value = ''; return; }
      f.classList.add('ocupado');
      var rx = new FileReader();
      rx.onload = function () { f.querySelector('[data-xlsx]').value = rx.result; f.submit(); };
      rx.onerror = function () { f.classList.remove('ocupado'); alert('Não consegui ler o arquivo.'); };
      rx.readAsDataURL(a);
      return;
    }
    if (a.size > 900000) { alert('Arquivo grande demais (máximo ~900 KB).'); arq.value = ''; return; }
    f.classList.add('ocupado');
    var r = new FileReader();
    r.onload = function () {
      var b = new Uint8Array(r.result), t;
      try { t = new TextDecoder('utf-8', { fatal: true }).decode(b); }
      catch (e) { t = new TextDecoder('windows-1252').decode(b); }
      txt.value = t.replace(/^\\uFEFF/, '');
      f.submit();
    };
    r.onerror = function () { f.classList.remove('ocupado'); alert('Não consegui ler o arquivo.'); };
    r.readAsArrayBuffer(a);
  });
});
`;

/** A caixa com o resultado, no topo da aba, depois de importar. */
export function caixaDoResultado(res) {
  if (!res) return '';
  // o texto é o mesmo do WhatsApp: na tela, sem o *negrito* e o _itálico_ de lá
  const limpo = String(res.texto).replace(/\*/g, '').replace(/(^|\s)_([^_\n]+)_(?=\s|$|[.,:;])/g, '$1$2');
  return `<div class="resultado ${res.ok ? 'ok' : 'ruim'}" role="status">${esc(limpo)}</div>`;
}
