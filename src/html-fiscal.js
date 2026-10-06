/**
 * Telas do módulo fiscal: a lista de notas, a configuração, as naturezas de
 * operação, a nota (em digitação e emitida), a inutilização e a página
 * pública da nota para o cliente.
 *
 * A nota em digitação segue o Bling: tudo o que falta aparece no topo, em
 * português, e cada campo se corrige ali mesmo — sem ir e voltar entre
 * cadastro de cliente, produto e configuração. "Atualizar o cadastro" leva a
 * correção para a ficha, e a próxima nota já sai certa.
 */
import { esc, moldura, topo, SCRIPT } from './html.js';
import { ESTILO_CADASTRO, SCRIPT_CIDADES } from './html-cadastro.js';
import { ESTADOS, VERSAO_MUNICIPIOS } from './municipios.js';
import { MODELOS, REGIMES, ORIGENS, UNIDADES, STATUS, SITUACOES_ICMS, SITUACOES_PIS_COFINS, MEIOS_FISCAIS, simples, digitos } from './fiscal/regras.js';
import { totaisDaNota, valoresDoItem, discriminacao } from './fiscal/montagem.js';
import { podeDireto as podeNfceDireto } from './fiscal/sefaz.js';

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (v, casas = 2) => (v === null || v === undefined || v === '' ? '' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: casas }));
const dataHora = (d) => (d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '—');
const dataCurta = (d) => (d ? new Date(d).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—');
const td = (rot, v, cls = '') => `<td data-r="${esc(rot)}"${cls ? ` class="${cls}"` : ''}>${v}</td>`;
const tile = (rot, val, sub = '') => `<div class="tile"><div class="rot">${rot}</div><div class="val n">${val}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
export const seloDaNota = (s) => `<span class="selo ${STATUS[s]?.selo ?? 'neutro'}">${esc(STATUS[s]?.rotulo ?? s)}</span>`;
const nomeDoMes = (mes) => new Date(`${mes}-15T12:00:00Z`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const mesAoLado = (mes, passo) => { const [a, m] = mes.split('-').map(Number); const d = new Date(Date.UTC(a, m - 1 + passo, 1)); return d.toISOString().slice(0, 7); };
const cep = (v) => (digitos(v).length === 8 ? `${digitos(v).slice(0, 5)}-${digitos(v).slice(5)}` : v ?? '');
const documento = (v) => {
  const d = digitos(v);
  if (d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  if (d.length === 11) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  return v ?? '';
};
const chaveBonita = (c) => (c ? String(c).replace(/(\d{4})(?=\d)/g, '$1 ') : '');

const ESTILO_FISCAL = `
.faixa-amb{border-radius:10px;padding:10px 14px;font-size:13.5px;border:1px solid #EFDFB8;background:var(--ambar-fundo);color:#6B4E00}
.faixa-amb b{font-weight:700}
.faixa-ok{background:var(--entra-fundo);border:1px solid #CFE6DC;color:var(--entra-forte);border-radius:10px;padding:12px 16px;font-size:14px}
.faixa-ruim{background:var(--barro-fundo);border:1px solid #F2D2C2;color:#8A2E07;border-radius:10px;padding:12px 16px;font-size:14px;white-space:pre-line}
.pend{background:#FFF9EC;border:1px solid #EFDFB8;border-radius:12px;padding:14px 18px}
.pend h2{margin:0 0 8px;font-size:15px;color:#6B4E00}
.pend ul{margin:0;padding-left:18px;font-size:13.5px;line-height:1.65}
.pend li span{font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:#946200;margin-right:6px}
.acoes-nota{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.acoes-nota form{margin:0}
.dados-nota{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.dados-nota div .r{font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--fraco)}
.dados-nota div .v{margin-top:3px;font-weight:600;font-size:14px;word-break:break-all}
.itens-fiscais{width:100%;border-collapse:collapse;font-size:13px}
.itens-fiscais th{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--fraco);text-align:left;padding:6px 6px;border-bottom:1px solid var(--linha)}
.itens-fiscais td{padding:6px;border-bottom:1px solid var(--linha);vertical-align:top}
.itens-fiscais input,.itens-fiscais select{width:100%;font:inherit;font-size:13px;padding:6px 8px;border:1px solid var(--borda);border-radius:7px;background:#fff}
.itens-fiscais input.erro{border-color:var(--barro);background:#FEFAF8}
.itens-fiscais .desc{min-width:180px}
.eventos{list-style:none;margin:0;padding:0;font-size:13px}
.eventos li{padding:8px 0;border-bottom:1px solid var(--linha);display:grid;grid-template-columns:130px 1fr;gap:10px}
.eventos li .q{color:var(--fraco);font-size:12px}
.eventos li.ruim .t{color:#8A2E07}
.passos{counter-reset:p;list-style:none;margin:12px 0 0;padding:0}
.passos li{counter-increment:p;position:relative;padding:10px 0 10px 40px;border-bottom:1px solid var(--linha);font-size:14px}
.passos li::before{content:counter(p);position:absolute;left:0;top:9px;width:26px;height:26px;border-radius:50%;background:var(--marinho);color:#fff;display:grid;place-items:center;font-size:13px;font-weight:700}
.passos li.feito::before{content:'✓';background:#0B5C42}
.mes-nav{display:flex;gap:8px;align-items:center}
.mes-nav a{padding:6px 12px;border:1px solid var(--borda);border-radius:999px;font-size:12.5px;background:#fff}
.caixa-acao{border:1px solid var(--borda);border-radius:12px;padding:14px 16px;background:#fff}
.caixa-acao summary{cursor:pointer;font-weight:600;font-size:13.5px}
.caixa-acao textarea,.caixa-acao input[type=text],.caixa-acao input[type=email]{width:100%;font:inherit;font-size:14px;padding:9px 12px;border:1px solid var(--borda);border-radius:9px;margin-top:10px}
.caixa-acao textarea{min-height:70px}
.rolagem{overflow-x:auto;max-width:100%}
.cad label.marca,.cad .c label.marca{display:flex;gap:9px;align-items:flex-start;margin:6px 0;font-size:14px;font-weight:400;letter-spacing:0;text-transform:none;color:var(--tinta)}
.cad label.marca input{width:auto;margin-top:3px;padding:0}
main.env>*{min-width:0}
@media(max-width:800px){.dados-nota{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;

const pagina = (dono, plano, titulo, corpo, nonce, script = '') => moldura(titulo === 'Notas Fiscais' ? titulo : `${titulo} · Notas Fiscais`,
  `${topo(dono, 'fiscal', '', plano)}<style>${ESTILO_CADASTRO}${ESTILO_FISCAL}</style><main class="env">${corpo}</main>`, nonce, SCRIPT + script);

const faixaAmbiente = (ambiente) => (ambiente === 'producao' ? ''
  : '<div class="faixa-amb"><b>Modo de teste (homologação).</b> As notas saem sem valor fiscal — servem para conferir tudo antes de ligar a produção em <a href="/fiscal/configurar">Configurar</a>.</div>');

const campo = ({ nome, rotulo, valor = '', erro = null, dica = '', tipo = 'text', max = 80, largo = false, obrig = false, extra = '', placeholder = '' }) => `
  <div class="c${erro ? ' erro' : ''}${largo ? ' largo' : ''}"><label for="f_${nome}">${esc(rotulo)}${obrig ? ' <b>*</b>' : ''}</label>
    <input id="f_${nome}" name="${nome}" type="${tipo}" value="${esc(valor ?? '')}" maxlength="${max}" placeholder="${esc(placeholder)}" autocomplete="off" ${extra}>
    ${erro ? `<div class="e">${esc(erro)}</div>` : dica ? `<div class="d">${dica}</div>` : ''}</div>`;
const selecao = ({ nome, rotulo, valor, opcoes, erro = null, dica = '', largo = false }) => `
  <div class="c${erro ? ' erro' : ''}${largo ? ' largo' : ''}"><label for="f_${nome}">${esc(rotulo)}</label>
    <select id="f_${nome}" name="${nome}">${opcoes.map(([v, t]) => `<option value="${esc(v)}"${String(valor ?? '') === String(v) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>
    ${erro ? `<div class="e">${esc(erro)}</div>` : dica ? `<div class="d">${dica}</div>` : ''}</div>`;
const marca = (nome, rotulo, ligado, dica = '') => `<label class="marca">
  <input type="checkbox" name="${nome}" value="1"${ligado ? ' checked' : ''} style="margin-top:3px"><span>${rotulo}${dica ? `<span class="dica" style="display:block">${dica}</span>` : ''}</span></label>`;
const cidadeEUf = (municipio, uf, erros = {}) => `
  <div class="c${erros.municipio ? ' erro' : ''}"><datalist id="f_municipio_lista"></datalist><label for="f_municipio">Cidade</label>
    <input id="f_municipio" name="municipio" value="${esc(municipio ?? '')}" maxlength="80" autocomplete="off" list="f_municipio_lista" data-municipios="/municipios.js?v=${VERSAO_MUNICIPIOS}" placeholder="Comece a digitar…">
    ${erros.municipio ? `<div class="e">${esc(erros.municipio)}</div>` : ''}</div>
  <div class="c${erros.uf ? ' erro' : ''}"><label for="f_uf">Estado</label>
    <select id="f_uf" name="uf"><option value="">Selecione</option>${Object.entries(ESTADOS).map(([k, n]) => `<option value="${k}"${uf === k ? ' selected' : ''}>${k} — ${esc(n)}</option>`).join('')}</select>
    ${erros.uf ? `<div class="e">${esc(erros.uf)}</div>` : ''}</div>`;

// ------------------------------------------------------------ lista

export function paginaFiscal({ dono, plano, cfg, dados, mes, uso, nonce, form = '', pode = {}, aviso = null }) {
  if (!cfg?.existe) {
    const corpo = `<div><h1>Notas Fiscais</h1><div class="dica">NF-e, NFC-e e NFS-e direto da venda, com envio ao cliente pelo WhatsApp.</div></div>
    <div class="cx" style="padding:20px 22px">
      <h2 style="margin:0">Para começar</h2>
      <ol class="passos">
        <li${cfg?.documento ? ' class="feito"' : ''}>CNPJ (ou CPF, para autônomo) em <a href="/empresa">Minha Empresa</a>.</li>
        <li>Dados fiscais: regime, inscrições, endereço e o que você emite.</li>
        <li>Conectar ao emissor, com o certificado digital A1.</li>
        <li>Emitir uma nota de teste (homologação) e conferir.</li>
        <li>Ligar a produção: a partir daí, a nota tem valor fiscal.</li>
      </ol>
      ${pode.configurar ? '<div style="margin-top:16px"><a class="bt" href="/fiscal/configurar">Configurar notas fiscais</a></div>'
    : '<div class="dica" style="margin-top:14px">A configuração é feita pelo proprietário da conta.</div>'}
    </div>`;
    return pagina(dono, plano, 'Notas Fiscais', corpo, nonce);
  }
  const t = dados.total;
  const cota = plano?.limites?.notas;
  const linhas = dados.linhas.map((n) => `<tr>
    ${td('Nota', `<a class="nome-cli" href="/fiscal/notas/${esc(n.id)}"><b>${esc(MODELOS[n.modelo].nome)}${n.numero ? ` nº ${esc(n.numero)}` : ''}</b></a>${n.nota_origem_id ? ' <span class="cinza">(devolução)</span>' : ''}`)}
    ${td('Data', dataCurta(n.emitida_em ?? n.criado_em))}
    ${td('Cliente', n.dados?.destinatario?.nome ? esc(n.dados.destinatario.nome) : '<span class="cinza">consumidor</span>')}
    ${td('Venda', n.venda_numero ? `#${esc(n.venda_numero)}` : '<span class="cinza">—</span>')}
    ${td('Valor', `<span class="n">${reais(n.valor_total)}</span>`, 'd')}
    ${td('Situação', `${seloDaNota(n.status)}${n.ambiente === 'homologacao' ? ' <span class="cinza" style="font-size:11px">teste</span>' : ''}`)}
  </tr>`).join('');
  const corpo = `
  <div class="secao" style="margin-top:0">
    <div><h1>Notas Fiscais</h1><div class="dica">As notas de ${esc(nomeDoMes(mes))}. A nota nasce da venda: em Minhas Vendas, “Emitir nota”.</div></div>
    <nav class="mes-nav" aria-label="Mês"><a href="/fiscal?mes=${mesAoLado(mes, -1)}">‹ ${esc(nomeDoMes(mesAoLado(mes, -1)))}</a><a href="/fiscal?mes=${mesAoLado(mes, 1)}">${esc(nomeDoMes(mesAoLado(mes, 1)))} ›</a></nav>
  </div>
  ${faixaAmbiente(cfg.ambiente)}
  ${aviso ? `<div class="faixa-ok">${esc(aviso)}</div>` : ''}
  <div class="tiles">
    ${tile('Autorizadas no mês', t.autorizadas, reais(t.valorAutorizado))}
    ${tile('Pendentes', t.pendentes, 'em digitação, processando ou rejeitadas')}
    ${tile('Canceladas', t.canceladas)}
    ${tile('Do plano', cota === undefined ? '—' : cota === Infinity ? `${uso}` : `${uso} de ${cota}`, 'notas de produção no mês')}
  </div>
  <div class="acoes-nota">
    ${pode.configurar ? '<a class="bt3" href="/fiscal/configurar">Configurar</a><a class="bt3" href="/fiscal/naturezas">Naturezas de operação</a>' : ''}
    ${pode.emitir ? '<a class="bt3" href="/fiscal/inutilizar">Inutilizar numeração</a>' : ''}
    <a class="bt3" href="/fiscal/contador?mes=${esc(mes)}">Pacote do contador (XML do mês)</a>
    <a class="bt3 forte" href="/vendas">Emitir a partir de uma venda</a>
  </div>
  <div class="cx tab">${linhas ? `<table class="rel"><thead><tr><th>Nota</th><th>Data</th><th>Cliente</th><th>Venda</th><th class="d">Valor</th><th>Situação</th></tr></thead><tbody>${linhas}</tbody></table>`
    : `<div class="dica" style="padding:8px 2px">Nenhuma nota em ${esc(nomeDoMes(mes))}. Em <a href="/vendas">Minhas Vendas</a>, clique em “Emitir nota” na venda. No WhatsApp: <i>emitir nota da última venda</i>.</div>`}</div>`;
  return pagina(dono, plano, 'Notas Fiscais', corpo, nonce);
}

// ------------------------------------------------------------ configuração

/**
 * NFS-e direto no emissor nacional (sem provedor): aqui o certificado FICA
 * guardado (cifrado) — é ele que assina cada DPS. Diz isso com todas as letras.
 */
function blocoDireto(cfg, form) {
  const nfse = !!cfg.emite_nfse && (cfg.nfse_padrao ?? 'nacional') === 'nacional';
  const ligado = nfse ? cfg.emissor_nfse === 'nacional' && cfg.tem_certificado_direto : cfg.tem_certificado_direto;
  return `<form class="cx cad" method="post" action="/fiscal/direto" id="direto" style="padding:18px 20px;margin-top:14px">
    <input type="hidden" name="form" value="${esc(form)}"><input type="hidden" name="certificado" id="direto-dados"><input type="hidden" name="para_nfse" value="${nfse ? '1' : '0'}">
    <h2 style="margin:0 0 6px">Emissão direta (sem intermediário)</h2>
    <div class="dica">${nfse ? 'A NFS-e sai direto no sistema do governo (Sefin Nacional)' : 'A NFC-e pode sair direto na SEFAZ (seção abaixo)'}, sem intermediário e sem custo por nota. Para isso o Zappy Core <b>guarda o certificado A1 cifrado</b> e assina cada nota com ele.</div>
    ${ligado ? `<div class="faixa-ok" style="margin-top:12px">${nfse ? 'Ligado: a NFS-e sai direto' : 'Certificado guardado'}${cfg.certificado_validade ? ` · válido até <b>${dataCurta(cfg.certificado_validade)}</b>` : ''}.</div>` : ''}
    <div class="grade2" style="margin-top:14px">
      <div class="c"><label for="direto-arquivo">Certificado A1 (.pfx ou .p12)</label><input type="file" id="direto-arquivo" accept=".pfx,.p12,application/x-pkcs12"></div>
      <div class="c"><label for="f_dsenha">Senha do certificado</label><input id="f_dsenha" name="senha" type="password" autocomplete="new-password" maxlength="100"></div>
    </div>
    <div class="fim"><button class="bt3 forte" type="submit" name="acao" value="ligar">${ligado ? 'Trocar certificado' : nfse ? 'Emitir direto' : 'Guardar certificado'}</button>
      ${ligado ? '<button class="bt3" type="submit" name="acao" value="desligar">Voltar ao emissor e apagar o certificado</button>' : ''}</div>
  </form>`;
}

/**
 * NFC-e direto na SEFAZ (sefaz.js): qualquer UF, Simples e MEI. Precisa
 * do certificado guardado (acima) e do CSC do ambiente — o código que a SEFAZ dá
 * para o QR Code do cupom. Série própria, para não cruzar com a do emissor.
 */
function blocoNfceDireto(cfg, form) {
  const ambiente = cfg.ambiente === 'producao' ? 'producao' : 'homologacao';
  const temCsc = ambiente === 'producao' ? cfg.tem_csc_producao : cfg.tem_csc_homologacao;
  const ligado = cfg.emissor_nfce === 'sefaz';
  const piloto = podeNfceDireto(cfg);
  if (!piloto) {
    return `<div class="cx" style="padding:16px 20px;margin-top:14px" id="nfce-direta"><h2 style="margin:0 0 6px">NFC-e direto na SEFAZ</h2>
      <div class="dica">É para empresas do <b>Simples Nacional e MEI</b> (com a UF preenchida). A sua NFC-e continua pelo emissor acima — nada muda para você.</div></div>`;
  }
  return `<form class="cx cad" method="post" action="/fiscal/nfce-direta" id="nfce-direta" style="padding:18px 20px;margin-top:14px">
    <input type="hidden" name="form" value="${esc(form)}">
    <h2 style="margin:0 0 6px">NFC-e direto na SEFAZ</h2>
    <div class="dica">O cupom do PDV sai direto na SEFAZ de ${esc(String(cfg.uf).toUpperCase())}, <b>sem custo por nota</b>. Sem internet com a SEFAZ, sai em <b>contingência</b> (a venda não para) e é transmitido sozinho depois. Usa a <b>série ${esc(String(cfg.nfce_serie_direta ?? 10))}</b>, só dela.</div>
    ${ligado ? `<div class="faixa-ok" style="margin-top:12px">Ligado: a NFC-e sai direto na SEFAZ (${ambiente === 'producao' ? 'produção' : 'homologação'}). Próximo número: <b>${esc(String(cfg.proximo_nfce ?? 1))}</b>.</div>` : ''}
    ${!cfg.tem_certificado_direto ? '<div class="faixa-ruim" style="margin-top:12px">Guarde antes o certificado A1 na seção "Emissão direta".</div>' : ''}
    <div class="grade2" style="margin-top:14px">
      <div class="c"><label for="f_cscid">Identificador do CSC (${ambiente === 'producao' ? 'produção' : 'homologação'})</label><input id="f_cscid" name="csc_id" inputmode="numeric" maxlength="6" placeholder="${temCsc ? 'guardado — preencha só para trocar' : 'ex.: 000001'}"></div>
      <div class="c"><label for="f_csc">CSC (código da SEFAZ para o QR Code)</label><input id="f_csc" name="csc" type="password" autocomplete="off" maxlength="36" placeholder="${temCsc ? '••••••••' : ''}"></div>
      <div class="c"><label for="f_serie">Série da NFC-e direta</label><input id="f_serie" name="serie" inputmode="numeric" maxlength="3" value="${esc(String(cfg.nfce_serie_direta ?? 10))}"></div>
    </div>
    <div class="dica" style="margin-top:6px">O CSC é gerado no portal da SEFAZ (um para homologação, outro para produção) e fica guardado cifrado.</div>
    <div class="fim"><button class="bt3 forte" type="submit" name="acao" value="ligar">${ligado ? 'Salvar' : 'Emitir NFC-e direto'}</button>
      ${ligado ? '<button class="bt3" type="submit" name="acao" value="desligar">Voltar a NFC-e para o emissor</button>' : ''}</div>
  </form>`;
}

export function paginaConfigFiscal({ dono, plano, cfg, valores = null, erros = {}, nonce, form = '', aviso = null, erroConexao = null, revenda = false, direto = false }) {
  const v = valores ?? cfg ?? {};
  const regime = Number(v.regime ?? 0);
  const conexao = revenda ? `
    <form class="cx cad" method="post" action="/fiscal/conectar" id="form-cert" style="padding:18px 20px">
      <input type="hidden" name="form" value="${esc(form)}"><input type="hidden" name="certificado" id="cert-dados">
      <h2 style="margin:0 0 6px">Conexão com o emissor</h2>
      <div class="dica">O certificado digital A1 (arquivo .pfx) assina as notas. Ele vai direto para o emissor e <b>não fica guardado no Zappy Core</b> — nem ele, nem a senha.</div>
      ${cfg?.conectado_em ? `<div class="faixa-ok" style="margin-top:12px">Conectada em ${dataHora(cfg.conectado_em)}${cfg.certificado_validade ? ` · certificado válido até <b>${dataCurta(cfg.certificado_validade)}</b>` : ''}${cfg.csc_informado ? ' · CSC da NFC-e informado' : ''}.</div>` : ''}
      ${erroConexao ? `<div class="faixa-ruim" style="margin-top:12px">${esc(erroConexao)}</div>` : ''}
      <div class="grade2" style="margin-top:14px">
        <div class="c"><label for="cert-arquivo">Certificado A1 (.pfx ou .p12)</label><input type="file" id="cert-arquivo" accept=".pfx,.p12,application/x-pkcs12">
          <div class="d">${cfg?.certificado_em ? 'Envie de novo só para trocar (renovação).' : 'Obrigatório na primeira conexão.'}</div></div>
        <div class="c"><label for="f_senha">Senha do certificado</label><input id="f_senha" name="senha" type="password" autocomplete="new-password" maxlength="100"></div>
        ${v.emite_nfce ? `<div class="c"><label for="f_csc_id">ID do CSC (NFC-e)</label><input id="f_csc_id" name="csc_id" inputmode="numeric" maxlength="6" autocomplete="off">
          <div class="d">Gerado no site da SEFAZ do seu estado — um para teste e outro para produção.</div></div>
        <div class="c"><label for="f_csc">CSC (código de segurança)</label><input id="f_csc" name="csc" type="password" maxlength="40" autocomplete="off"></div>` : ''}
      </div>
      <div class="fim"><button class="bt3 forte" type="submit">${cfg?.conectado_em ? 'Atualizar conexão' : 'Conectar'}</button>
        <span class="dica">Salve os dados fiscais acima antes de conectar.</span></div>
    </form>` : `
    <form class="cx cad" method="post" action="/fiscal/conectar" style="padding:18px 20px">
      <input type="hidden" name="form" value="${esc(form)}">
      <h2 style="margin:0 0 6px">Conexão com o emissor (Focus NFe)</h2>
      <div class="dica">Cadastre a empresa e o certificado no painel da Focus NFe e cole aqui os tokens da empresa. Eles ficam cifrados; em branco, o que já está guardado continua.</div>
      ${erroConexao ? `<div class="faixa-ruim" style="margin-top:12px">${esc(erroConexao)}</div>` : ''}
      <div class="grade2" style="margin-top:14px">
        <div class="c"><label for="f_th">Token de homologação</label><input id="f_th" name="token_homologacao" type="password" maxlength="128" autocomplete="off" placeholder="${cfg?.tem_token_homologacao ? '•••••• guardado' : ''}"></div>
        <div class="c"><label for="f_tp">Token de produção</label><input id="f_tp" name="token_producao" type="password" maxlength="128" autocomplete="off" placeholder="${cfg?.tem_token_producao ? '•••••• guardado' : ''}"></div>
      </div>
      <div class="fim"><button class="bt3 forte" type="submit">Guardar tokens</button></div>
    </form>`;
  const corpo = `
  <div><a class="volta" href="/fiscal">← Notas Fiscais</a><h1 style="margin:4px 0 2px">Configurar notas fiscais</h1>
    <div class="dica">Confira com o seu contador: regime, inscrições e códigos do serviço decidem o imposto da nota.</div></div>
  ${aviso ? `<div class="faixa-ok">${esc(aviso)}</div>` : ''}
  ${erros._ || erros.emite ? `<div class="faixa-ruim">${esc(erros._ ?? erros.emite)}</div>` : ''}
  <form class="cx cad" method="post" action="/fiscal/configurar" style="padding:18px 20px">
    <input type="hidden" name="form" value="${esc(form)}">
    <h2 style="margin:0 0 4px">A empresa</h2>
    <div class="dica" style="margin-bottom:14px">CNPJ: <b>${cfg?.documento ? esc(documento(cfg.documento)) : 'não informado'}</b> (muda em <a href="/empresa">Minha Empresa</a>).</div>
    <div class="grade2">
      ${campo({ nome: 'razao_social', rotulo: 'Razão social', valor: v.razao_social, erro: erros.razao_social, max: 120, largo: true, obrig: true, placeholder: 'Como está no cartão do CNPJ' })}
      ${selecao({ nome: 'regime', rotulo: 'Regime tributário', valor: v.regime ?? '', erro: erros.regime, opcoes: [['', 'Selecione'], ...Object.entries(REGIMES)] })}
      ${campo({ nome: 'cnae', rotulo: 'CNAE principal', valor: v.cnae, erro: erros.cnae, max: 9, placeholder: '9602501' })}
      ${campo({ nome: 'inscricao_estadual', rotulo: 'Inscrição estadual', valor: v.inscricao_estadual, erro: erros.inscricao_estadual, max: 20, dica: 'Para nota de produto. Sem IE: escreva ISENTO.' })}
      ${campo({ nome: 'inscricao_municipal', rotulo: 'Inscrição municipal', valor: v.inscricao_municipal, erro: erros.inscricao_municipal, max: 20, dica: 'Para nota de serviço.' })}
      ${campo({ nome: 'logradouro', rotulo: 'Rua', valor: v.logradouro, erro: erros.logradouro, max: 120, largo: true, obrig: true })}
      ${campo({ nome: 'numero', rotulo: 'Número', valor: v.numero, max: 20, obrig: true })}
      ${campo({ nome: 'complemento', rotulo: 'Complemento', valor: v.complemento, max: 60 })}
      ${campo({ nome: 'bairro', rotulo: 'Bairro', valor: v.bairro, max: 60, obrig: true })}
      ${campo({ nome: 'cep', rotulo: 'CEP', valor: cep(v.cep), erro: erros.cep, max: 9, obrig: true, extra: 'inputmode="numeric"' })}
      ${cidadeEUf(v.municipio, v.uf, erros)}
    </div>
    <h2 style="margin:22px 0 8px">O que você emite</h2>
    ${marca('emite_nfse', 'NFS-e — nota de serviço', v.emite_nfse, 'Para quem presta serviço. MEI emite pelo padrão nacional.')}
    ${marca('emite_nfe', 'NF-e — nota de produto', v.emite_nfe, 'Venda de mercadoria para empresa, para outro estado, ou quando o cliente pede.')}
    ${marca('emite_nfce', 'NFC-e — nota do consumidor', v.emite_nfce, 'Venda no balcão para o consumidor final. Pede o CSC da SEFAZ.')}
    <div class="grade2" style="margin-top:10px">
      ${selecao({ nome: 'nfse_padrao', rotulo: 'NFS-e pelo', valor: v.nfse_padrao ?? 'nacional', opcoes: [['nacional', 'Padrão nacional (Emissor Nacional)'], ['municipal', 'Sistema da prefeitura']],
    dica: 'Na dúvida, o nacional: é obrigatório para MEI e já é o padrão na maioria das cidades.' })}
      ${selecao({ nome: 'ambiente', rotulo: 'Ambiente', valor: v.ambiente ?? 'homologacao', erro: erros.ambiente, opcoes: [['homologacao', 'Homologação — teste, sem valor fiscal'], ['producao', 'Produção — nota com valor fiscal']] })}
    </div>
    <h2 style="margin:22px 0 4px">Serviço (padrão da empresa)</h2>
    <div class="dica" style="margin-bottom:12px">Vale para todo serviço que não tiver o código próprio no catálogo.</div>
    <div class="grade2">
      ${campo({ nome: 'servico_codigo_nacional', rotulo: 'Código de tributação nacional', valor: v.servico_codigo_nacional, erro: erros.servico_codigo_nacional, max: 8, placeholder: '010701', dica: '6 dígitos — NFS-e nacional.' })}
      ${campo({ nome: 'servico_item_lista', rotulo: 'Item da lista (LC 116)', valor: v.servico_item_lista, erro: erros.servico_item_lista, max: 6, placeholder: '01.07', dica: 'Sistema da prefeitura.' })}
      ${campo({ nome: 'servico_codigo_municipal', rotulo: 'Código do município', valor: v.servico_codigo_municipal, max: 20, dica: 'Se a prefeitura pedir.' })}
      ${campo({ nome: 'servico_nbs', rotulo: 'NBS', valor: v.servico_nbs, erro: erros.servico_nbs, max: 12, placeholder: '9 dígitos', dica: 'Exigido com a reforma tributária (IBS/CBS).' })}
      ${campo({ nome: 'iss_aliquota', rotulo: 'Alíquota do ISS (%)', valor: num(v.iss_aliquota), erro: erros.iss_aliquota, max: 6, placeholder: '2,00', dica: regime === 4 ? 'MEI: deixe em branco (o ISS vai no DAS).' : '' })}
      <div class="c">${marca('iss_retido', 'ISS retido pelo cliente', v.iss_retido)}</div>
    </div>
    ${regime === 3 ? `<h2 style="margin:22px 0 8px">Regime normal</h2><div class="grade2">
      ${campo({ nome: 'pis_aliquota', rotulo: 'PIS (%)', valor: num(v.pis_aliquota ?? 0.65), erro: erros.pis_aliquota, max: 6 })}
      ${campo({ nome: 'cofins_aliquota', rotulo: 'COFINS (%)', valor: num(v.cofins_aliquota ?? 3), erro: erros.cofins_aliquota, max: 6 })}</div>` : ''}
    <h2 style="margin:22px 0 8px">Na nota e depois dela</h2>
    <div class="c largo"><label for="f_info">Informações complementares</label>
      <textarea id="f_info" name="informacoes_complementares" maxlength="2000" style="width:100%;min-height:70px;font:inherit;padding:9px 12px;border:1px solid var(--borda);border-radius:9px">${esc(v.informacoes_complementares ?? '')}</textarea>
      <div class="d">O texto do Simples Nacional já entra sozinho.</div></div>
    ${marca('envia_email_cliente', 'Mandar a nota por e-mail ao cliente (quando ele tem e-mail)', v.envia_email_cliente ?? true)}
    ${marca('emite_ao_vender', 'Emitir a nota sozinho ao registrar a venda', v.emite_ao_vender, 'Só quando não falta nada; se faltar, você é avisado no WhatsApp.')}
    <div class="fim"><button class="bt3 forte" type="submit">Salvar configuração</button></div>
  </form>
  ${conexao}
  ${direto && ((cfg?.emite_nfse && (cfg?.nfse_padrao ?? 'nacional') === 'nacional') || cfg?.emite_nfce) ? blocoDireto(cfg, form) : ''}
  ${direto && cfg?.emite_nfce ? blocoNfceDireto(cfg, form) : ''}`;
  return pagina(dono, plano, 'Configurar', corpo, nonce, SCRIPT_CIDADES + SCRIPT_CERTIFICADO);
}

const SCRIPT_CERTIFICADO = `
(function(){function liga(a,d){if(!a||!d)return;
a.addEventListener('change',function(){var f=a.files&&a.files[0];if(!f){d.value='';return;}
if(f.size>150000){alert('Arquivo grande demais para um certificado A1.');a.value='';return;}
var r=new FileReader();r.onload=function(){var s=String(r.result);d.value=s.slice(s.indexOf(',')+1);};r.readAsDataURL(f);});}
liga(document.getElementById('cert-arquivo'),document.getElementById('cert-dados'));
liga(document.getElementById('direto-arquivo'),document.getElementById('direto-dados'));})();`;

// ------------------------------------------------------------ naturezas

export function paginaNaturezas({ dono, plano, cfg, naturezas, editando = null, valores = {}, erros = {}, nonce, form = '', aviso = null }) {
  const sn = simples(cfg?.regime);
  const listaIcms = sn ? SITUACOES_ICMS.simples : SITUACOES_ICMS.normal;
  const v = { finalidade: 1, tipo_documento: 1, ...valores };
  const linhas = naturezas.map((n) => `<tr>
    ${td('Natureza', `<a class="nome-cli" href="/fiscal/naturezas?editar=${esc(n.id)}"><b>${esc(n.nome)}</b></a>${n.padrao ? ' <span class="selo bom">padrão</span>' : ''}`)}
    ${td('CFOP', `<span class="n">${esc(n.cfop_estadual)} / ${esc(n.cfop_interestadual)}</span>`)}
    ${td(sn ? 'CSOSN' : 'CST ICMS', `${esc(n.icms_situacao)}${n.icms_aliquota !== null ? ` · ${num(n.icms_aliquota)}%` : ''}`)}
    ${td('PIS/COFINS', esc(n.pis_cofins_situacao))}
    ${td('Finalidade', esc({ 1: 'Normal', 2: 'Complementar', 3: 'Ajuste', 4: 'Devolução' }[n.finalidade]))}
  </tr>`).join('');
  const corpo = `
  <div><a class="volta" href="/fiscal">← Notas Fiscais</a><h1 style="margin:4px 0 2px">Naturezas de operação</h1>
    <div class="dica">Cada natureza dá à nota o nome da operação, o CFOP e a tributação dos itens. ${sn ? 'Simples Nacional: CSOSN.' : 'Regime normal: CST e alíquota do ICMS — defina com o contador.'}</div></div>
  ${aviso ? `<div class="faixa-ok">${esc(aviso)}</div>` : ''}
  <div class="cx tab"><table class="rel"><thead><tr><th>Natureza</th><th>CFOP (estado / fora)</th><th>${sn ? 'CSOSN' : 'CST ICMS'}</th><th>PIS/COFINS</th><th>Finalidade</th></tr></thead><tbody>${linhas}</tbody></table></div>
  <form class="cx cad" method="post" action="/fiscal/naturezas${editando ? `/${esc(editando)}` : ''}" style="padding:18px 20px">
    <input type="hidden" name="form" value="${esc(form)}">
    <h2 style="margin:0 0 14px">${editando ? 'Alterar natureza' : 'Nova natureza'}</h2>
    ${erros._ ? `<div class="faixa-ruim" style="margin-bottom:12px">${esc(erros._)}</div>` : ''}
    <div class="grade2">
      ${campo({ nome: 'nome', rotulo: 'Nome (vai na nota)', valor: v.nome, erro: erros.nome, max: 60, largo: true, obrig: true, placeholder: 'Venda de mercadoria' })}
      ${selecao({ nome: 'tipo_documento', rotulo: 'Tipo', valor: v.tipo_documento, erro: erros.tipo_documento, opcoes: [[1, 'Saída'], [0, 'Entrada']] })}
      ${selecao({ nome: 'finalidade', rotulo: 'Finalidade', valor: v.finalidade, erro: erros.finalidade, opcoes: [[1, 'Normal'], [2, 'Complementar'], [3, 'Ajuste'], [4, 'Devolução']] })}
      ${campo({ nome: 'cfop_estadual', rotulo: 'CFOP dentro do estado', valor: v.cfop_estadual, erro: erros.cfop_estadual, max: 4, obrig: true, placeholder: '5102' })}
      ${campo({ nome: 'cfop_interestadual', rotulo: 'CFOP para outro estado', valor: v.cfop_interestadual, erro: erros.cfop_interestadual, max: 4, obrig: true, placeholder: '6102' })}
      ${selecao({ nome: 'icms_situacao', rotulo: sn ? 'CSOSN' : 'CST do ICMS', valor: v.icms_situacao, erro: erros.icms_situacao, opcoes: [['', 'Selecione'], ...Object.entries(listaIcms).map(([k, t]) => [k, `${k} — ${t}`])] })}
      ${sn ? '' : campo({ nome: 'icms_aliquota', rotulo: 'Alíquota do ICMS (%)', valor: num(v.icms_aliquota), erro: erros.icms_aliquota, max: 6, placeholder: '18' })}
      ${selecao({ nome: 'pis_cofins_situacao', rotulo: 'PIS e COFINS', valor: v.pis_cofins_situacao, erro: erros.pis_cofins_situacao, opcoes: [['', 'Selecione'], ...Object.entries(SITUACOES_PIS_COFINS).map(([k, t]) => [k, `${k} — ${t}`])] })}
    </div>
    ${marca('padrao', 'Usar como padrão nas notas de produto', v.padrao)}
    <div class="fim"><button class="bt3 forte" type="submit">Salvar natureza</button>${editando ? '<a class="bt3" href="/fiscal/naturezas">Nova</a>' : ''}</div>
  </form>`;
  return pagina(dono, plano, 'Naturezas', corpo, nonce);
}

// ------------------------------------------------------------ a nota

function blocoPendencias(pend) {
  if (!pend?.length) return '';
  const onde = { empresa: 'Empresa', destinatario: 'Cliente', item: 'Item', natureza: 'Natureza', servico: 'Serviço', conexao: 'Conexão' };
  return `<div class="pend"><h2>Falta ${pend.length === 1 ? '1 coisa' : `${pend.length} coisas`} para emitir</h2><ul>
    ${pend.map((p) => `<li><span>${esc(onde[p.onde] ?? p.onde)}</span>${esc(p.texto)}${p.onde === 'empresa' || p.onde === 'conexao' ? ' <a href="/fiscal/configurar">Configurar</a>' : ''}</li>`).join('')}</ul></div>`;
}

function formularioDaNota(n, { naturezas, form, pend, cfg }) {
  const d = n.dados.destinatario ?? {};
  const produto = MODELOS[n.modelo].produto;
  const itemRuim = new Set(pend.filter((p) => p.onde === 'item').map((p) => `${p.item}:${p.campo}`));
  const linhasItens = n.dados.itens.map((it, i) => {
    const r = (c) => (itemRuim.has(`${i}:${c}`) ? ' class="erro"' : '');
    const v = valoresDoItem(it);
    const comum = `<td><input name="item_${i}_descricao" aria-label="Descrição do item ${i + 1}" value="${esc(it.descricao)}" maxlength="120" class="desc${itemRuim.has(`${i}:descricao`) ? ' erro' : ''}"></td>
      <td><input name="item_${i}_quantidade" aria-label="Quantidade do item ${i + 1}" value="${esc(num(it.quantidade, 3))}" inputmode="decimal" style="width:70px"${r('quantidade')}></td>
      <td><input name="item_${i}_valor_unitario" aria-label="Valor unitário do item ${i + 1}" value="${esc(num(it.valor_unitario))}" inputmode="decimal" style="width:90px"${r('valor_unitario')}></td>
      <td><input name="item_${i}_desconto" aria-label="Desconto do item ${i + 1}" value="${esc(num(it.desconto))}" inputmode="decimal" style="width:80px"></td>`;
    if (!produto) {
      const s = it.servico ?? {};
      return `<tr>${comum}
        <td><input name="item_${i}_codigo_nacional" aria-label="Código nacional do serviço do item ${i + 1}" value="${esc(s.codigo_nacional ?? '')}" maxlength="8" style="width:90px" placeholder="010701"></td>
        <td><input name="item_${i}_item_lista" aria-label="Item da lista LC 116 do item ${i + 1}" value="${esc(s.item_lista ?? '')}" maxlength="6" style="width:70px" placeholder="01.07"></td>
        <td><input name="item_${i}_codigo_municipal" aria-label="Código do município do item ${i + 1}" value="${esc(s.codigo_municipal ?? '')}" maxlength="20" style="width:80px"></td>
        <td><input name="item_${i}_nbs" aria-label="NBS do item ${i + 1}" value="${esc(s.nbs ?? '')}" maxlength="12" style="width:100px"></td>
        <td><input name="item_${i}_iss_aliquota" aria-label="Alíquota do ISS do item ${i + 1}" value="${esc(num(s.iss_aliquota))}" maxlength="6" style="width:60px" placeholder="—"></td>
        <td class="d n">${reais(v.liquido)}</td></tr>`;
    }
    return `<tr>${comum}
      <td><input name="item_${i}_ncm" aria-label="NCM do item ${i + 1}" value="${esc(it.ncm ?? '')}" maxlength="10" style="width:95px" placeholder="8 dígitos"${r('ncm')}></td>
      <td><input name="item_${i}_cest" aria-label="CEST do item ${i + 1}" value="${esc(it.cest ?? '')}" maxlength="9" style="width:80px"${r('cest')}></td>
      <td><input name="item_${i}_cfop" aria-label="CFOP do item ${i + 1}" value="${esc(it.cfop ?? '')}" maxlength="4" style="width:60px" placeholder="auto"></td>
      <td><select name="item_${i}_unidade" aria-label="Unidade do item ${i + 1}">${UNIDADES.map((u) => `<option${u === (it.unidade ?? 'UN') ? ' selected' : ''}>${u}</option>`).join('')}</select></td>
      <td><select name="item_${i}_origem" aria-label="Origem do item ${i + 1}">${Object.keys(ORIGENS).map((o) => `<option value="${o}"${Number(o) === Number(it.origem ?? 0) ? ' selected' : ''} title="${esc(ORIGENS[o])}">${o}</option>`).join('')}</select></td>
      <td><input name="item_${i}_gtin" aria-label="GTIN do item ${i + 1}" value="${esc(it.gtin ?? '')}" maxlength="14" style="width:110px" placeholder="sem GTIN"${r('gtin')}></td>
      <td class="d n">${reais(v.liquido)}</td></tr>`;
  }).join('');
  const t = totaisDaNota(n.dados);
  const cab = produto
    ? '<th>Descrição</th><th>Qtd</th><th>Valor un.</th><th>Desconto</th><th>NCM</th><th>CEST</th><th>CFOP</th><th>Un.</th><th>Origem</th><th>GTIN</th><th class="d">Total</th>'
    : '<th>Descrição</th><th>Qtd</th><th>Valor un.</th><th>Desconto</th><th>Cód. nacional</th><th>Item LC 116</th><th>Cód. município</th><th>NBS</th><th>ISS %</th><th class="d">Total</th>';
  const s = n.dados.servico ?? {};
  return `<form class="cx cad" method="post" action="/fiscal/notas/${esc(n.id)}" style="padding:18px 20px">
    <input type="hidden" name="form" value="${esc(form)}">
    <h2 style="margin:0 0 4px">${n.modelo === 'nfce' ? 'Consumidor (opcional)' : produto ? 'Destinatário' : 'Tomador do serviço'}</h2>
    <div class="dica" style="margin-bottom:12px">${n.modelo === 'nfce' ? 'CPF na nota só se o cliente pedir.' : 'Tem CNPJ? Use “Preencher pelo CNPJ” e o endereço vem da Receita.'}</div>
    <div class="grade2">
      ${campo({ nome: 'dest_nome', rotulo: 'Nome / razão social', valor: d.nome, max: 120, largo: true })}
      ${campo({ nome: 'dest_documento', rotulo: 'CPF ou CNPJ', valor: documento(d.documento), max: 18 })}
      ${n.modelo !== 'nfce' ? `${campo({ nome: 'dest_ie', rotulo: 'Inscrição estadual', valor: d.ie, max: 20, dica: 'Só se o cliente for contribuinte de ICMS. Pessoa física: em branco.' })}
      ${campo({ nome: 'dest_email', rotulo: 'E-mail', valor: d.email, max: 120, tipo: 'email' })}
      ${campo({ nome: 'dest_cep', rotulo: 'CEP', valor: cep(d.cep), max: 9, extra: 'inputmode="numeric"' })}
      ${campo({ nome: 'dest_logradouro', rotulo: 'Rua', valor: d.logradouro, max: 120 })}
      ${campo({ nome: 'dest_numero', rotulo: 'Número', valor: d.numero, max: 20 })}
      ${campo({ nome: 'dest_complemento', rotulo: 'Complemento', valor: d.complemento, max: 60 })}
      ${campo({ nome: 'dest_bairro', rotulo: 'Bairro', valor: d.bairro, max: 60 })}
      ${cidadeEUf(d.municipio, d.uf)}` : ''}
    </div>
    <h2 style="margin:22px 0 8px">Itens</h2>
    <div class="rolagem"><table class="itens-fiscais"><thead><tr>${cab}</tr></thead><tbody>${linhasItens}</tbody></table></div>
    <div style="text-align:right;margin-top:8px;font-size:14px">Produtos ${reais(t.produtos)}${t.desconto ? ` − desconto ${reais(t.desconto)}` : ''} = <b>${reais(t.total)}</b></div>
    ${produto ? `<div class="grade2" style="margin-top:16px">
      ${selecao({ nome: 'natureza_id', rotulo: 'Natureza de operação', valor: n.natureza_id ?? '', opcoes: [['', 'Selecione'], ...naturezas.map((x) => [x.id, `${x.nome} (${x.cfop_estadual}/${x.cfop_interestadual})`])],
    dica: '<a href="/fiscal/naturezas">Gerenciar naturezas</a>' })}
      <div class="c"><label>Pagamento</label><div style="padding:10px 0;font-size:14px">${esc(MEIOS_FISCAIS[n.dados.pagamento?.meio]?.rotulo ?? '—')}${n.dados.pagamento?.parcelas?.length > 1 ? ` · ${n.dados.pagamento.parcelas.length} parcelas (vão como duplicatas)` : ''}</div></div>
    </div>` : `<h2 style="margin:22px 0 8px">Serviço</h2><div class="grade2">
      <div class="c largo"><label for="f_disc">Discriminação do serviço</label>
        <textarea id="f_disc" name="servico_discriminacao" maxlength="1000" style="width:100%;min-height:70px;font:inherit;padding:9px 12px;border:1px solid var(--borda);border-radius:9px" placeholder="${esc(discriminacao({ itens: n.dados.itens }))}">${esc(s.discriminacao ?? '')}</textarea>
        <div class="d">Em branco, vai a lista dos itens (como no exemplo).</div></div>
      ${campo({ nome: 'servico_iss_aliquota', rotulo: 'Alíquota do ISS (%)', valor: num(s.iss_aliquota), max: 6, placeholder: cfg?.iss_aliquota !== null && cfg?.iss_aliquota !== undefined ? `${num(cfg.iss_aliquota)} (padrão)` : '' })}
      <div class="c">${marca('servico_iss_retido', 'ISS retido pelo cliente', s.iss_retido)}</div></div>`}
    <div class="c largo" style="margin-top:14px"><label for="f_obs">Observações na nota</label>
      <input id="f_obs" name="observacoes" value="${esc(n.dados.observacoes ?? '')}" maxlength="1000" style="width:100%"></div>
    ${marca('atualiza_cadastro', 'Levar as correções para o cadastro do cliente e dos produtos', true)}
    <div class="fim">
      <button class="bt3 forte" type="submit" name="acao" value="emitir">Salvar e emitir</button>
      <button class="bt3" type="submit" name="acao" value="salvar">Só salvar</button>
      ${n.modelo !== 'nfce' ? '<button class="bt3" type="submit" name="acao" value="cnpj">Preencher pelo CNPJ</button><button class="bt3" type="submit" name="acao" value="cep">Preencher pelo CEP</button>' : ''}
    </div>
  </form>`;
}

export function paginaNota({ dono, plano, n, pend = [], naturezas = [], cfg, nonce, form = '', aviso = null, erro = null, pode = {}, agora = new Date() }) {
  const m = MODELOS[n.modelo];
  const editavel = ['rascunho', 'rejeitada'].includes(n.status) && pode.emitir;
  const botao = (acao, rotulo, forte = false, confirma = null) => `<form method="post" action="/fiscal/notas/${esc(n.id)}/${acao}"${confirma ? ` data-confirma="${esc(confirma)}"` : ''}>
    <input type="hidden" name="form" value="${esc(form)}"><button class="bt3${forte ? ' forte' : ''}" type="submit">${rotulo}</button></form>`;
  const titulo = `${m.nome}${n.numero ? ` nº ${n.numero}` : ''}`;
  const trocaModelo = editavel && n.venda_id && !n.nota_origem_id ? `<form method="post" action="/fiscal/venda/${esc(n.venda_id)}" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;max-width:100%">
    <input type="hidden" name="form" value="${esc(form)}"><input type="hidden" name="trocar" value="${esc(n.id)}">
    <select name="modelo" style="height:38px;border:1px solid var(--borda);border-radius:9px;padding:0 8px;max-width:100%">${Object.entries(MODELOS).map(([k, x]) => `<option value="${k}"${k === n.modelo ? ' selected' : ''}>${esc(x.longo)}</option>`).join('')}</select>
    <button class="bt3" type="submit">Trocar tipo de nota</button></form>` : '';

  let principal = '';
  if (n.status === 'autorizada' || n.status === 'cancelada') {
    const prazo = n.modelo === 'nfce' ? 'até 30 minutos' : n.modelo === 'nfe' ? 'até 24 horas' : 'no prazo do município';
    principal = `
    <div class="cx" style="padding:18px 20px"><div class="dados-nota">
      <div><div class="r">Número / série</div><div class="v">${esc(n.numero ?? '—')}${n.serie ? ` / ${esc(n.serie)}` : ''}</div></div>
      <div><div class="r">Emitida em</div><div class="v">${dataHora(n.emitida_em)}</div></div>
      <div><div class="r">Valor</div><div class="v">${reais(n.valor_total)}</div></div>
      <div><div class="r">${n.modelo.startsWith('nfs') ? 'Código de verificação' : 'Protocolo'}</div><div class="v">${esc(n.codigo_verificacao ?? n.protocolo ?? '—')}</div></div>
      ${n.chave ? `<div style="grid-column:1/-1"><div class="r">Chave de acesso</div><div class="v n">${esc(chaveBonita(n.chave))}</div></div>` : ''}
    </div></div>
    <div class="acoes-nota">
      <a class="bt3 forte" href="/fiscal/notas/${esc(n.id)}/pdf" target="_blank" rel="noopener">${n.modelo.startsWith('nfs') ? 'DANFSe (PDF)' : n.modelo === 'nfce' ? 'DANFC-e' : 'DANFE (PDF)'}</a>
      <a class="bt3" href="/fiscal/notas/${esc(n.id)}/xml">Baixar XML</a>
      ${n.status === 'autorizada' && pode.emitir ? botao('link', 'Mandar ao cliente (WhatsApp)') : ''}
      ${n.url_consulta ? `<a class="bt3" href="${esc(n.url_consulta)}" target="_blank" rel="noopener noreferrer">Consultar na ${n.modelo.startsWith('nfs') ? 'prefeitura' : 'SEFAZ'}</a>` : ''}
    </div>
    ${n.status === 'autorizada' && pode.emitir ? `<div class="grade2" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">
      <details class="caixa-acao"><summary>Enviar por e-mail</summary><form method="post" action="/fiscal/notas/${esc(n.id)}/email">
        <input type="hidden" name="form" value="${esc(form)}"><input type="text" name="emails" value="${esc(n.dados.destinatario?.email ?? '')}" placeholder="cliente@empresa.com.br, financeiro@…">
        <div style="margin-top:10px"><button class="bt3" type="submit">Enviar</button></div></form></details>
      ${n.modelo === 'nfe' ? `<details class="caixa-acao"><summary>Carta de correção${n.cce_sequencia ? ` (${n.cce_sequencia} emitida${n.cce_sequencia > 1 ? 's' : ''})` : ''}</summary><form method="post" action="/fiscal/notas/${esc(n.id)}/cce">
        <input type="hidden" name="form" value="${esc(form)}"><textarea name="correcao" maxlength="1000" placeholder="Ex.: Onde se lê bairro Centro, leia-se bairro Jardim América."></textarea>
        <div class="dica">Não corrige valor, imposto, quantidade, data nem troca o cliente — para isso, cancele ou faça devolução. Vale a última carta.</div>
        <div style="margin-top:10px"><button class="bt3" type="submit">Emitir carta de correção</button></div></form></details>` : ''}
      <details class="caixa-acao"><summary>Cancelar a nota</summary><form method="post" action="/fiscal/notas/${esc(n.id)}/cancelar" data-confirma="Cancelar esta nota? Não dá para desfazer.">
        <input type="hidden" name="form" value="${esc(form)}"><textarea name="justificativa" maxlength="255" minlength="15" placeholder="Motivo (mínimo 15 letras). Ex.: Nota emitida com o valor errado."></textarea>
        <div class="dica">Prazo: ${prazo} depois da autorização. A venda não é desfeita — se for o caso, desfaça no Histórico.</div>
        <div style="margin-top:10px"><button class="bt3" type="submit">Cancelar nota</button></div></form></details>
      ${['nfe', 'nfce'].includes(n.modelo) ? `<details class="caixa-acao"><summary>Devolução</summary><div class="dica" style="margin-top:8px">Cria uma NF-e de devolução com os itens desta nota, que você ajusta antes de emitir.</div>
        <div style="margin-top:10px">${botao('devolucao', 'Criar nota de devolução')}</div></details>` : ''}
    </div>` : ''}
    ${n.status === 'cancelada' ? `<div class="faixa-ruim">Cancelada em ${dataHora(n.cancelada_em)}${n.justificativa ? `: “${esc(n.justificativa)}”` : ''}.</div>` : ''}`;
  } else if (n.status === 'processando') {
    principal = `<div class="faixa-amb">A nota está com ${n.modelo.startsWith('nfs') ? 'a prefeitura' : 'a SEFAZ'}. Esta página se atualiza sozinha.${n.mensagem ? `<br>${esc(n.mensagem)}` : ''}</div>
      <div class="acoes-nota">${botao('atualizar', 'Atualizar agora')}</div>`;
  } else if (n.status === 'denegada') {
    principal = `<div class="faixa-ruim">${esc(n.mensagem ?? 'Uso denegado.')}</div>`;
  } else if (editavel) {
    principal = `${n.status === 'rejeitada' && n.mensagem ? `<div class="faixa-ruim"><b>Rejeitada.</b> ${esc(n.mensagem)}</div>` : ''}
      ${blocoPendencias(pend)}
      ${formularioDaNota(n, { naturezas, form, pend, cfg })}
      <div class="acoes-nota">${trocaModelo}${botao('descartar', 'Descartar nota', false, 'Descartar esta nota em digitação?')}</div>`;
  } else {
    principal = `${n.mensagem ? `<div class="faixa-ruim">${esc(n.mensagem)}</div>` : ''}<div class="dica">Seu perfil não emite notas.</div>`;
  }

  const eventos = (n.eventos ?? []).map((e) => `<li class="${e.sucesso ? '' : 'ruim'}"><span class="q">${dataHora(e.criado_em)}</span><span class="t">${esc(e.texto ?? e.tipo)}</span></li>`).join('');
  const corpo = `
  <div><a class="volta" href="/fiscal">← Notas Fiscais</a>
    <h1 style="margin:4px 0 2px">${esc(titulo)} ${seloDaNota(n.status)}</h1>
    <div class="dica">${esc(m.longo)}${n.venda_numero ? ` · venda #${esc(n.venda_numero)}` : ''}${n.origem_numero ? ` · devolução da nota nº ${esc(n.origem_numero)}` : ''}${n.ambiente === 'homologacao' ? ' · <b>homologação (teste)</b>' : ''}</div></div>
  ${aviso ? `<div class="faixa-ok">${esc(aviso)}</div>` : ''}
  ${erro ? `<div class="faixa-ruim">${esc(erro)}</div>` : ''}
  ${principal}
  ${eventos ? `<div class="cx"><h2 style="margin:0 0 6px">Histórico da nota</h2><ul class="eventos">${eventos}</ul></div>` : ''}`;
  const refresh = n.status === 'processando' ? `setTimeout(function(){location.reload();},4000);` : '';
  return pagina(dono, plano, titulo, corpo, nonce, `${SCRIPT_CIDADES}
document.addEventListener('submit',function(e){var f=e.target.closest('[data-confirma]');if(f&&!confirm(f.getAttribute('data-confirma')))e.preventDefault();});${refresh}`);
}

// ------------------------------------------------------------ inutilização

export function paginaInutilizar({ dono, plano, cfg, historico, nonce, form = '', erro = null, aviso = null, valores = {} }) {
  const linhas = historico.map((h) => `<tr>${td('Data', dataHora(h.criado_em))}${td('Modelo', h.modelo === 'nfce' ? 'NFC-e' : 'NF-e')}
    ${td('Série', h.serie)}${td('Números', `${h.numero_inicial}${h.numero_final !== h.numero_inicial ? ` a ${h.numero_final}` : ''}`)}
    ${td('Situação', h.sucesso ? '<span class="selo bom">homologada</span>' : `<span class="selo alto">recusada</span> <span class="cinza">${esc(h.mensagem ?? '')}</span>`)}</tr>`).join('');
  const corpo = `
  <div><a class="volta" href="/fiscal">← Notas Fiscais</a><h1 style="margin:4px 0 2px">Inutilizar numeração</h1>
    <div class="dica">Para número de NF-e/NFC-e que foi pulado e nunca vai ser usado (ex.: nota rejeitada que não foi reenviada). Nota autorizada não se inutiliza: cancela-se.</div></div>
  ${faixaAmbiente(cfg.ambiente)}
  ${aviso ? `<div class="faixa-ok">${esc(aviso)}</div>` : ''}${erro ? `<div class="faixa-ruim">${esc(erro)}</div>` : ''}
  <form class="cx cad" method="post" action="/fiscal/inutilizar" style="padding:18px 20px" data-confirma="Inutilizar esta faixa de números? Não dá para desfazer.">
    <input type="hidden" name="form" value="${esc(form)}">
    <div class="grade2">
      ${selecao({ nome: 'modelo', rotulo: 'Modelo', valor: valores.modelo ?? 'nfe', opcoes: [['nfe', 'NF-e (55)'], ['nfce', 'NFC-e (65)']] })}
      ${campo({ nome: 'serie', rotulo: 'Série', valor: valores.serie ?? '1', max: 3 })}
      ${campo({ nome: 'numero_inicial', rotulo: 'Do número', valor: valores.numero_inicial, max: 9 })}
      ${campo({ nome: 'numero_final', rotulo: 'Até o número', valor: valores.numero_final, max: 9, dica: 'Em branco: só o primeiro.' })}
      <div class="c largo"><label for="f_just">Justificativa</label><input id="f_just" name="justificativa" value="${esc(valores.justificativa ?? '')}" maxlength="255" placeholder="Ex.: Numeração pulada por falha no envio" style="width:100%"></div>
    </div>
    <div class="fim"><button class="bt3 forte" type="submit">Inutilizar</button></div>
  </form>
  ${linhas ? `<div class="cx tab"><table class="rel"><thead><tr><th>Data</th><th>Modelo</th><th>Série</th><th>Números</th><th>Situação</th></tr></thead><tbody>${linhas}</tbody></table></div>` : ''}`;
  return pagina(dono, plano, 'Inutilizar', corpo, nonce, `document.addEventListener('submit',function(e){var f=e.target.closest('[data-confirma]');if(f&&!confirm(f.getAttribute('data-confirma')))e.preventDefault();});`);
}

// ------------------------------------------------------------ pública

export function paginaNotaPublica({ n, empresa, token, nonce = null }) {
  const m = MODELOS[n.modelo];
  const corpo = `<main class="env" style="max-width:620px">
  <div class="cx" style="padding:24px 26px">
    <div class="dica">${esc(empresa?.negocio_nome ?? '')}</div>
    <h1 style="margin:4px 0 6px">${esc(m.nome)} nº ${esc(n.numero)}</h1>
    <div style="font-size:15px">${reais(n.valor_total)} · emitida em ${dataCurta(n.emitida_em)}</div>
    ${n.status === 'cancelada' ? '<div class="faixa-ruim" style="margin-top:12px">Esta nota foi cancelada.</div>' : ''}
    ${n.ambiente === 'homologacao' ? '<div class="faixa-amb" style="margin-top:12px">Nota de teste, sem valor fiscal.</div>' : ''}
    ${n.chave ? `<div class="dica" style="margin-top:12px">Chave de acesso<br><span class="n" style="font-size:13px;color:var(--tinta)">${esc(chaveBonita(n.chave))}</span></div>` : ''}
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:18px">
      <a class="bt" href="/n/${esc(token)}/pdf">Baixar ${n.modelo.startsWith('nfs') ? 'a nota (PDF)' : 'o DANFE (PDF)'}</a>
      <a class="bt3" href="/n/${esc(token)}/xml">Baixar o XML</a>
    </div>
  </div></main>`;
  return moldura(`${m.nome} nº ${n.numero}`, `<style>${ESTILO_CADASTRO}${ESTILO_FISCAL}</style>${corpo}`, nonce);
}
