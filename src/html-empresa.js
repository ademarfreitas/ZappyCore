/**
 * A aba Minha Empresa: os dados que vão em documento e na cobrança.
 *
 * Formulário comum, POST e recarrega — sem JavaScript para salvar. A página
 * inteira do sistema funciona assim, e um formulário de cinco campos não
 * justifica inventar outro jeito.
 *
 * Os campos vêm de `empresa.js`, os mesmos que o WhatsApp pergunta. A tela não
 * valida nada por conta própria: manda para `valida()` e mostra o que voltar.
 * Duas validações diferentes para o mesmo campo é como o chat acaba aceitando
 * um CNPJ que a tela recusa.
 */
import { esc, moldura, topo, SCRIPT } from './html.js';
import { CAMPOS, mostra, quantosFaltam } from './empresa.js';

export const ESTILO_EMP = `
.form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px 20px}
.form .largo{grid-column:1 / -1}
.campo label{display:block;font-size:12px;font-weight:600;letter-spacing:.03em;text-transform:uppercase;color:var(--fraco);margin-bottom:6px}
.campo input{width:100%;font:inherit;font-size:15px;padding:10px 12px;border:1px solid var(--borda);border-radius:9px;background:#fff;color:var(--tinta)}
.campo input:focus{outline:none;border-color:var(--marinho-3);box-shadow:0 0 0 3px rgba(46,85,132,.12)}
.campo .dica2{margin-top:5px;font-size:11.5px;color:var(--fraco)}
.campo.erro input{border-color:var(--barro);background:#FEFAF8}
.campo .ruim{margin-top:5px;font-size:12px;color:var(--barro);font-weight:500}
.salvar{display:flex;align-items:center;gap:14px;margin-top:20px;flex-wrap:wrap}
.salvar button{min-height:42px;padding:0 20px;border:0;border-radius:9px;background:var(--marinho);color:#fff;font-size:14px;font-weight:600;cursor:pointer}
.salvar button:hover{background:var(--marinho-2)}
.logo-emp{display:grid;grid-template-columns:auto 1fr;gap:20px;align-items:center}
.logo-emp .quadro{width:168px;height:104px;border:1px dashed var(--borda);border-radius:12px;display:grid;place-items:center;background:
  repeating-conic-gradient(#F3F5F8 0 25%,#fff 0 50%) 0 0/16px 16px;overflow:hidden}
.logo-emp .quadro img{max-width:148px;max-height:84px;object-fit:contain;display:block}
.logo-emp .quadro span{font-size:12px;color:var(--fraco);text-align:center;padding:0 10px;background:#fff;border-radius:6px}
.logo-emp .acoes{display:flex;gap:10px;flex-wrap:wrap;margin-top:12px}
.logo-emp .bt-arq{display:inline-flex;align-items:center;min-height:40px;padding:0 16px;border-radius:9px;background:var(--marinho);color:#fff;font-size:13.5px;font-weight:600;cursor:pointer}
.logo-emp .bt-arq:hover{background:var(--marinho-2)}
.logo-emp .bt-arq:focus-within{outline:2px solid var(--marinho-3);outline-offset:2px}
.logo-emp input[type=file]{position:absolute;width:1px;height:1px;opacity:0}
.logo-emp .tirar{min-height:40px;padding:0 14px;border-radius:9px;border:1px solid var(--borda);background:#fff;color:var(--tinta);font-size:13.5px;font-weight:600;cursor:pointer}
.logo-emp .ruim{margin-top:8px;font-size:12.5px;color:var(--barro);font-weight:500}
@media(max-width:600px){.logo-emp{grid-template-columns:1fr}}
.feito{background:var(--entra-fundo);border:1px solid #CFE6DC;color:var(--entra-forte);border-radius:9px;padding:10px 14px;font-size:13.5px}
.emp-nav{display:flex;gap:4px;flex-wrap:wrap;margin:2px 0 14px;border-bottom:1px solid var(--borda)}
.emp-nav a{padding:9px 14px;font-size:13.5px;font-weight:600;color:var(--meio);border-bottom:2px solid transparent;margin-bottom:-1px}
.emp-nav a.on{color:var(--marinho);border-color:var(--menta)}
.cfg-g{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.cfg-g .todo{grid-column:1/-1}
.cfg label{display:flex;flex-direction:column;gap:5px;font-size:12px;font-weight:600;letter-spacing:.03em;text-transform:uppercase;color:var(--fraco)}
.cfg input,.cfg select{font:inherit;font-size:15px;font-weight:400;letter-spacing:0;text-transform:none;padding:10px 12px;border:1px solid var(--borda);border-radius:9px;background:#fff;color:var(--tinta)}
.cfg .bt{border:0;cursor:pointer}
.estado{display:flex;gap:12px;align-items:flex-start;padding:12px 14px;border-radius:12px;border:1px solid var(--borda);background:#F7F9FC;font-size:13.5px}
.estado.ok{background:var(--entra-fundo);border-color:#CFE6DC}.estado.falta{background:#FEF7E6;border-color:#EBD9AE}
.estado b{display:block;font-size:14px}.estado .ic{font-size:22px;line-height:1}
.passos{margin:6px 0 0 18px;padding:0;font-size:13.5px;line-height:1.7;color:var(--meio)}
.taxas{display:grid;grid-template-columns:1.2fr 1fr 1fr;gap:8px 12px;align-items:end}
.taxas .t{font-size:13.5px;font-weight:600;padding-bottom:10px}
.nums{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:10px 0}
.nums div{background:#F7F9FC;border:1px solid var(--linha);border-radius:10px;padding:10px 12px}
.nums small{display:block;font-size:10.5px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--fraco)}
.nums b{display:block;font-size:20px;margin-top:3px}
.leitura{font-size:22px!important;letter-spacing:.06em}
@media(max-width:700px){.cfg-g,.taxas,.nums{grid-template-columns:1fr}}
@media(max-width:700px){.form{grid-template-columns:1fr}}
`;

/**
 * @param erros  { campo: 'motivo' } do que voltou inválido
 * @param valores o que a pessoa digitou, para não perder o que ela escreveu
 */
/** As abas de Minha Empresa. */
export function navEmpresa(ativa) {
  const a = (k, href, rot) => `<a href="${href}"${ativa === k ? ' class="on" aria-current="page"' : ''}>${rot}</a>`;
  return `<nav class="emp-nav" aria-label="Minha empresa">${a('dados', '/empresa', 'Dados e Pix')}${a('certificado', '/empresa/certificado', 'Certificado digital (A1)')}${a('recebimentos', '/empresa/recebimentos', 'Recebimentos e maquininha')}${a('codigos', '/empresa/codigos', 'Código de barras e balança')}${a('parceiro', '/empresa/parceiro', 'Parceiro')}</nav>`;
}

/**
 * Minha Empresa → Certificado Digital (A1): upload do .pfx + senha para emissão
 * direta na SEFAZ (sem provedor). O arquivo e a senha ficam CIFRADOS no banco
 * (AES-256-GCM via cifra.js); a senha nunca é mostrada de novo.
 *
 * `r` = { tem: bool, cnpj: string|null, validade: Date|null, nome: string|null, ambiente: string }
 */
export function paginaCertificado({ dono, plano, nonce, form, r, aviso = null, erro = null }) {
  const hid = `<input type="hidden" name="form" value="${esc(form)}">`;
  const estado = r.tem
    ? `<div class="estado ok"><span class="ic">✅</span><div><b>Certificado válido até ${esc(r.validade ? r.validade.toLocaleDateString('pt-BR') : '—')}</b>${r.cnpj ? ` · CNPJ ${esc(r.cnpj.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5'))}` : ''}${r.nome ? ` · ${esc(r.nome)}` : ''}. Para trocar, envie outro arquivo abaixo.</div></div>`
    : '<div class="estado falta"><span class="ic">⚠️</span><div><b>Sem certificado digital</b>Envie o arquivo .pfx do certificado A1 da empresa para emitir notas fiscais direto na SEFAZ, sem pagar por nota.</div></div>';

  const corpo = `${topo(dono, 'empresa', '', plano)}
<style>${ESTILO_EMP}</style>
<main class="env">
  <div class="secao" style="margin-top:0"><div><h1>Minha empresa</h1><div class="dica">O certificado digital A1 permite emitir NFC-e e NF-e direto na SEFAZ, sem provedor no meio.</div></div></div>
  ${navEmpresa('certificado')}
  ${aviso ? `<div class="feito" style="margin-bottom:12px">${esc(aviso)}</div>` : ''}${erro ? `<div class="aviso" style="margin-bottom:12px">${esc(erro)}</div>` : ''}

  <section class="cx"><h2>Certificado digital A1</h2>
    ${estado}
    <form class="cfg" method="post" action="/empresa/certificado" enctype="multipart/form-data" style="margin-top:14px">${hid}
      <div class="cfg-g">
        <label class="todo">Arquivo do certificado (.pfx)<input type="file" name="pfx" accept=".pfx,.p12,application/x-pkcs12"></label>
        <label class="todo">Senha do certificado<input type="password" name="senha" autocomplete="off" placeholder="A senha que protege o arquivo .pfx"></label>
        <div class="todo dica">A senha é usada apenas para abrir o arquivo e assinar as notas. Ela fica cifrada no banco e nunca aparece de novo na tela. Para trocar o certificado, envie o novo arquivo com a nova senha.</div>
        <div class="todo"><button class="bt" type="submit">Salvar certificado</button></div>
      </div>
    </form>
    <details style="margin-top:14px"><summary style="cursor:pointer;font-weight:600;font-size:13.5px">Onde consigo o certificado A1?</summary>
      <ol class="passos">
        <li>Compre um certificado A1 (e-CNPJ ou e-CPF) em uma Autoridade Certificadora credenciada pelo ICP-Brasil (Certisign, Serasa, AC Digital, entre outras). Custa entre R$ 150 e R$ 300 por ano.</li>
        <li>Agende a validação presencial ou por videoconferência e apresente os documentos da empresa.</li>
        <li>Após a validação, baixe o arquivo .pfx (PKCS#12) — ele contém a chave privada e o certificado.</li>
        <li>Faça upload aqui com a senha que você definiu na hora da exportação.</li>
      </ol>
      <div class="dica">O certificado A1 é diferente do A3 (token USB/cartão): o A1 é um arquivo, o A3 é um dispositivo físico. O Zappy Core usa apenas o A1.</div>
    </details>
  </section>
</main>`;
  return moldura(`Certificado digital · ${dono.negocio ?? dono.nome}`, corpo, nonce, SCRIPT);
}

export function paginaEmpresa({ dono, dados, plano = null, salvou = false, erros = {}, valores = null, nonce = null, form = '', logo = null, logoAviso = null, avisos = null, resumo = null }) {
  const faltam = quantosFaltam(dados);
  const campo = (c) => {
    const bruto = valores && Object.hasOwn(valores, c.campo) ? valores[c.campo] : mostra(c.campo, dados?.[c.campo]);
    const ruim = erros[c.campo];
    const largo = ['endereco', 'negocio_nome'].includes(c.campo);
    return `<div class="campo${ruim ? ' erro' : ''}${largo ? ' largo' : ''}">
      <label for="f_${c.campo}">${esc(c.rotulo)}</label>
      <input id="f_${c.campo}" name="${c.campo}" value="${esc(bruto ?? '')}"
        placeholder="${esc(c.exemplo)}" maxlength="${c.max ?? 120}" autocomplete="off"
        ${ruim ? 'aria-invalid="true"' : ''}>
      ${ruim ? `<div class="ruim">${esc(ruim)}</div>` : `<div class="dica2">${esc(c.exemplo)}</div>`}
    </div>`;
  };

  const corpo = `${topo(dono, 'empresa', '', plano)}
<style>${ESTILO_EMP}</style>
<main class="env">
  <div class="secao" style="margin-top:0">
    <div><h1>Minha empresa</h1>
      <div class="dica">Estes dados assinam a sua cobrança — é por eles que o cliente sabe como te responder.</div></div>
  </div>
  ${navEmpresa('dados')}

  ${salvou ? '<div class="feito">Dados salvos.</div>' : ''}
  ${faltam && !salvou ? `<div class="aviso">Falta${faltam === 1 ? '' : 'm'} ${faltam} ${faltam === 1 ? 'campo' : 'campos'}. Dá para preencher aqui ou pelo WhatsApp, mandando <code class="cmd">completar empresa</code>.</div>` : ''}

  <form class="cx" method="post" action="/empresa">
    <input type="hidden" name="form" value="${esc(form)}">
    <div class="form">${CAMPOS.map(campo).join('')}</div>
    <div class="salvar">
      <button type="submit">Salvar</button>
      <span class="dica">Nenhum campo é obrigatório. Campo vazio apaga o que estava lá.</span>
    </div>
  </form>

  <form class="cx" method="post" action="/empresa/logo" id="form-logo" style="margin-top:14px">
    <input type="hidden" name="form" value="${esc(form)}">
    <input type="hidden" name="logo" id="logo-dados">
    <h2>Logo da empresa</h2>
    <div class="dica" style="margin:4px 0 14px">Vai no cabeçalho das planilhas em Excel, ao lado dos dados acima.</div>
    <div class="logo-emp">
      <div class="quadro">${logo
        ? `<img src="data:image/${logo.tipo};base64,${logo.bytes.toString('base64')}" alt="Logo de ${esc(dados?.negocio_nome ?? dono.negocio ?? '')}">`
        : '<span>Sem logo ainda</span>'}</div>
      <div>
        <div class="dica">PNG ou JPG. Fundo transparente fica melhor. A imagem é reduzida antes de enviar, então pode mandar o arquivo original.</div>
        <div class="acoes">
          <label class="bt-arq">${logo ? 'Trocar logo' : 'Enviar logo'}<input type="file" id="logo-arquivo" accept="image/png,image/jpeg,image/webp"></label>
          ${logo ? '<button class="tirar" type="submit" name="remover" value="1">Remover</button>' : ''}
        </div>
        <div class="ruim" id="logo-erro" role="alert"${logoAviso ? '' : ' hidden'}>${esc(logoAviso ?? '')}</div>
      </div>
    </div>
  </form>

  ${avisos ? `<form class="cx cfg" method="post" action="/empresa/avisos" id="avisos" style="margin-top:14px">
    <input type="hidden" name="form" value="${esc(form)}">
    <h2>Avisos no WhatsApp</h2>
    <div class="dica" style="margin:4px 0 12px">Nota autorizada ou rejeitada, caixa fechado, orçamento respondido: todos os avisos ficam no painel. Aqui você escolhe quais também chegam no seu WhatsApp.</div>
    ${avisos.salvo ? '<div class="feito" style="margin-bottom:10px">Preferência salva.</div>' : ''}
    <div style="display:flex;flex-direction:column;gap:8px">${Object.entries(avisos.opcoes).map(([k, rot]) => `<label style="flex-direction:row;align-items:center;gap:8px;text-transform:none;letter-spacing:0;font-size:14px;color:var(--tinta)"><input type="radio" name="avisos" value="${k}"${avisos.atual === k ? ' checked' : ''}> ${esc(rot)}</label>`).join('')}</div>
    <div class="salvar"><button type="submit">Salvar</button><span class="dica">"Pede ação" = nota rejeitada ou que não saiu sozinha, orçamento aprovado, caixa com diferença de R$ 50 ou mais.</span></div>
  </form>` : ''}

  ${resumo ? `<form class="cx cfg" method="post" action="/empresa/resumo" id="resumo" style="margin-top:14px">
    <input type="hidden" name="form" value="${esc(form)}">
    <h2>Resumo diário no WhatsApp</h2>
    <div class="dica" style="margin:4px 0 12px">Toda manhã: vendas de ontem e do mês, ticket, margem, a receber, vencido, a pagar hoje, estoque crítico, o caixa e os pontos de atenção que o Zappy encontrou. A qualquer hora, mande <code class="cmd">resumo do dia</code>.</div>
    ${resumo.salvo ? '<div class="feito" style="margin-bottom:10px">Preferência salva.</div>' : ''}
    <label style="flex-direction:row;align-items:center;gap:8px;text-transform:none;letter-spacing:0;font-size:14px;color:var(--tinta)"><input type="checkbox" name="ligado" value="1"${resumo.ligado ? ' checked' : ''}> Mandar o resumo todo dia</label>
    <div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:10px">
      <label>Horário<select name="hora">${[5, 6, 7, 8, 9, 10, 11, 12].map((h) => `<option value="${h}"${resumo.hora === h ? ' selected' : ''}>${h}h</option>`).join('')}</select></label>
      <label>Quem recebe<select name="para">${Object.entries(resumo.destinos).map(([k, rot]) => `<option value="${k}"${resumo.para === k ? ' selected' : ''}>${esc(rot)}</option>`).join('')}</select></label>
    </div>
    <div class="salvar"><button type="submit">Salvar</button><span class="dica">Alertas urgentes (vendas despencando, cliente grande sumindo, caixa fora do padrão) chegam na hora, conforme os avisos acima.</span></div>
  </form>` : ''}

  <div class="cx" style="margin-top:14px">
    <h2>Também dá para fazer pelo WhatsApp</h2>
    <div class="dica" style="margin-top:6px">Mande <code class="cmd">completar empresa</code> e eu pergunto um campo por vez.
      Para só conferir o que está guardado: <code class="cmd">minha empresa</code>.</div>
  </div>
</main>
<footer class="pe"><span>Os números vêm do que você registrou no WhatsApp.</span><span style="display:flex;gap:14px;flex-wrap:wrap"><a href="/exportar">Exportar meus dados</a><a href="/termos">Termos</a><a href="/privacidade">Privacidade</a><a href="/sair?tudo=1">Sair de todos os aparelhos</a></span></footer>`;
  return moldura(`Minha empresa · ${dono.negocio ?? dono.nome}`, corpo, nonce, SCRIPT + SCRIPT_LOGO);
}

/**
 * O logo: o navegador lê o arquivo, reduz para no máximo 480 px no lado
 * maior e manda como PNG (ou JPG, se a foto ficar pesada demais em PNG). A
 * imagem passa pelo canvas, então o que chega ao servidor é sempre um bitmap
 * redesenhado — nunca o arquivo original, com o que mais ele tiver dentro.
 */
const SCRIPT_LOGO = `
(function(){
  var arq=document.getElementById('logo-arquivo'), dados=document.getElementById('logo-dados'),
      form=document.getElementById('form-logo'), erro=document.getElementById('logo-erro');
  if(!arq||!dados||!form)return;
  function falha(t){erro.textContent=t;erro.hidden=false;}
  arq.addEventListener('change',function(){
    var f=arq.files&&arq.files[0]; if(!f)return;
    if(['image/png','image/jpeg','image/webp'].indexOf(f.type)<0){falha('Escolha uma imagem PNG ou JPG.');return;}
    if(f.size>15*1024*1024){falha('Arquivo grande demais. Tente um de até 15 MB.');return;}
    var leitor=new FileReader();
    leitor.onload=function(){
      var img=new Image();
      img.onload=function(){
        var lado=480, k=Math.min(1,lado/Math.max(img.width,img.height));
        var c=document.createElement('canvas'); c.width=Math.max(1,Math.round(img.width*k)); c.height=Math.max(1,Math.round(img.height*k));
        c.getContext('2d').drawImage(img,0,0,c.width,c.height);
        var url=c.toDataURL('image/png');
        if(url.length>600000){var ctx=c.getContext('2d');ctx.globalCompositeOperation='destination-over';ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);url=c.toDataURL('image/jpeg',0.9);}
        dados.value=url; form.submit();
      };
      img.onerror=function(){falha('Não consegui abrir essa imagem. Tente outro arquivo.');};
      img.src=leitor.result;
    };
    leitor.readAsDataURL(f);
  });
})();
`;

// =================================================================== recebimentos e maquininha

const PROVEDORES_TELA = [
  ['nenhum', 'Sem integração', 'Qualquer maquininha (PagBank, Getnet, Rede…). O operador cobra nela e digita a bandeira e a autorização no PDV.'],
  ['mercadopago', 'Mercado Pago Point + Pix', 'O PDV manda o valor para a maquininha Point e a aprovação volta sozinha. O Pix sai com QR do Mercado Pago e conclui a venda quando cai.'],
  ['stone', 'Stone (Smart POS)', 'O PDV manda o pedido para a maquininha Stone pelo Stone Connect e ela abre a tela de pagamento sozinha. Precisa da Secret Key, do código de parceiro e do número de série.'],
  ['cielo', 'Cielo LIO', 'O PDV cria o pedido na Cielo e ele aparece na LIO da loja: o operador abre o pedido e o cliente paga. Precisa do Client-Id, Access-Token e Merchant-Id.'],
  ['simulada', 'Maquininha simulada', 'Para treinar a equipe sem cobrar ninguém: aprova em 3 segundos; valor terminado em ,13 é recusado.'],
];

/**
 * Minha Empresa → Recebimentos e maquininha: onde o dono configura como recebe.
 * `r` = { pix: {chave, cidade}, maq: resumoMaquininha, cfg, dispositivos, erroDispositivos, temPdv, planoPdv }
 */
export function paginaRecebimentos({ dono, plano, nonce, form, r, aviso = null, erro = null, teste = null }) {
  const pixOk = !!r.pix.chave;
  const m = r.maq;
  const hid = `<input type="hidden" name="form" value="${esc(form)}">`;
  const taxa = (k, rot) => `<div class="t">${rot}</div>
    <label>Taxa (%)<input name="${k}_pct" inputmode="decimal" value="${esc(String(r.cfg.taxas[k].pct).replace('.', ','))}"></label>
    <label>Cai em (dias)<input name="${k}_dias" inputmode="numeric" value="${esc(r.cfg.taxas[k].dias)}"></label>`;
  const estadoMaq = m.provedor === 'nenhum'
    ? '<div class="estado"><span class="ic">💳</span><div><b>Sem integração</b>Funciona com qualquer maquininha: o operador digita a bandeira e a autorização no PDV.</div></div>'
    : m.integrada
      ? `<div class="estado ok"><span class="ic">✅</span><div><b>${esc({ simulada: 'Maquininha simulada ligada', mercadopago: 'Mercado Pago Point integrado', stone: 'Stone integrada', cielo: 'Cielo LIO integrada' }[m.provedor])}</b>${m.provedor === 'simulada' ? 'Use para treinar. Nada é cobrado de verdade.'
        : m.provedor === 'stone' ? `Maquininha ${esc(m.deviceId)}: débito e crédito com aprovação automática.` : m.provedor === 'cielo' ? `Estabelecimento ${esc(m.merchantId ?? '')}${m.ambiente === 'sandbox' ? ' (sandbox)' : ''}: débito e crédito com aprovação automática.`
        : `Maquininha ${esc(m.deviceId)} no modo PDV. Débito, crédito e Pix com confirmação automática.`}</div></div>`
      : `<div class="estado falta"><span class="ic">⚠️</span><div><b>Falta ${!m.temToken ? 'o token' : 'escolher a maquininha'}</b>${m.pixIntegrado ? 'O Pix com confirmação já funciona; o cartão, ainda não.' : 'Sem o token, nada é integrado ainda.'}</div></div>`;

  const corpo = `${topo(dono, 'empresa', '', plano)}
<style>${ESTILO_EMP}</style>
<main class="env">
  <div class="secao" style="margin-top:0"><div><h1>Minha empresa</h1><div class="dica">Como você recebe: Pix, maquininha de cartão e quanto ela cobra.</div></div></div>
  ${navEmpresa('recebimentos')}
  ${aviso ? `<div class="feito" style="margin-bottom:12px">${esc(aviso)}</div>` : ''}${erro ? `<div class="aviso" style="margin-bottom:12px">${esc(erro)}</div>` : ''}

  <section class="cx"><h2>1. Pix</h2>
    ${pixOk ? `<div class="estado ok"><span class="ic">✅</span><div><b>Chave Pix: ${esc(r.pix.chave)}</b>Vai no QR do PDV, na fatura e na cobrança pelo WhatsApp${r.pix.cidade ? ` · cidade ${esc(r.pix.cidade)}` : ''}.</div></div>`
      : '<div class="estado falta"><span class="ic">⚠️</span><div><b>Sem chave Pix</b>Sem ela não sai QR no PDV nem na fatura. <a href="/empresa#f_pix_chave">Cadastrar a chave em Dados e Pix</a>.</div></div>'}
    <div class="dica" style="margin-top:8px">Com o Mercado Pago integrado (abaixo), o Pix do PDV passa a ter <b>confirmação automática</b>: a venda conclui sozinha quando o dinheiro cai.</div>
  </section>

  ${!r.temPdv ? `<section class="cx" style="margin-top:14px"><h2>2. Maquininha de cartão</h2><div class="estado falta"><span class="ic">🔒</span><div><b>A maquininha integrada é do PDV</b>Está no ${esc(r.planoPdv)}. <a href="/planos">Comparar os planos</a>.</div></div></section>` : `
  <section class="cx" style="margin-top:14px"><h2>2. Maquininha de cartão</h2>
    ${estadoMaq}
    <form class="cfg" method="post" action="/empresa/recebimentos" style="margin-top:14px">${hid}<input type="hidden" name="acao" value="maquininha">
      <div class="cfg-g">
        <div class="todo" style="display:flex;flex-direction:column;gap:8px">${PROVEDORES_TELA.map(([k, rot, d]) => `<label style="flex-direction:row;align-items:flex-start;gap:10px;text-transform:none;letter-spacing:0;font-size:14px;color:var(--tinta);border:1px solid var(--borda);border-radius:10px;padding:10px 12px">
          <input type="radio" name="provedor" value="${k}"${m.provedor === k ? ' checked' : ''} style="margin-top:3px"><span><b>${esc(rot)}</b><br><span class="dica" style="font-weight:400">${esc(d)}</span></span></label>`).join('')}</div>
        <label>Access token do Mercado Pago${m.temToken ? ' — guardado, cifrado' : ''}<input name="token" type="password" autocomplete="off" placeholder="${m.temToken ? 'deixe em branco para manter' : 'APP_USR-…'}"></label>
        <label>E-mail do pagador no Pix<input name="pix_email" type="email" value="${esc(r.cfg.maquininha?.pixEmail ?? '')}" placeholder="vendas@sualoja.com.br"></label>
        <label class="todo">Maquininha Point${r.dispositivos ? `<select name="device"><option value="">— escolha —</option>${r.dispositivos.map((d) => `<option value="${esc(d.id)}"${m.deviceId === d.id ? ' selected' : ''}>${esc(d.id)}${d.modo === 'PDV' ? ' · modo PDV' : ''}</option>`).join('')}</select>`
          : `<input name="device" value="${esc(m.deviceId ?? '')}" placeholder="salve o token: as maquininhas da conta aparecem aqui">`}</label>
        ${r.erroDispositivos ? `<div class="aviso todo">${esc(r.erroDispositivos)}</div>` : ''}
        <div class="todo t">Stone</div>
        <label>Secret Key (Pagar.me)${m.provedor === 'stone' && m.temToken ? ' — guardada, cifrada' : ''}<input name="stone_chave" type="password" autocomplete="off" placeholder="${m.provedor === 'stone' && m.temToken ? 'deixe em branco para manter' : 'sk_…'}"></label>
        <label>Código de parceiro (ServiceRefererName)<input name="stone_parceiro" value="${esc(m.parceiro ?? '')}" autocomplete="off"></label>
        <label>Número de série da maquininha<input name="stone_serial" value="${esc(m.provedor === 'stone' ? m.deviceId ?? '' : '')}" placeholder="6C582505"></label>
        <div class="todo t">Cielo LIO</div>
        <label>Client-Id${m.provedor === 'cielo' && m.temToken ? ' — guardado, cifrado' : ''}<input name="cielo_client" type="password" autocomplete="off"></label>
        <label>Access-Token<input name="cielo_token" type="password" autocomplete="off"></label>
        <label>Merchant-Id<input name="cielo_merchant" value="${esc(m.merchantId ?? '')}" autocomplete="off"></label>
        <label>Ambiente<select name="cielo_ambiente"><option value="producao">Produção</option><option value="sandbox"${m.ambiente === 'sandbox' ? ' selected' : ''}>Sandbox (teste)</option></select></label>
        <div class="todo"><button class="bt" type="submit">Salvar a maquininha</button></div>
      </div>
    </form>
    ${m.provedor === 'mercadopago' && m.temToken ? `<form method="post" action="/empresa/recebimentos" style="margin-top:10px">${hid}<input type="hidden" name="acao" value="testar">
      <button class="bt2" type="submit">Testar a conexão com o Mercado Pago</button> <span class="dica">Confere o token e lista as maquininhas. Não cobra nada.</span></form>` : ''}
    ${teste ? `<div class="${teste.ok ? 'feito' : 'aviso'}" style="margin-top:10px">${esc(teste.texto)}</div>` : ''}
    <details style="margin-top:14px"><summary style="cursor:pointer;font-weight:600;font-size:13.5px">Passo a passo: ligar o Mercado Pago Point</summary>
      <ol class="passos">
        <li>Tenha uma maquininha <b>Point</b> (Smart, Pro 2, Mini…) ligada à sua conta do Mercado Pago.</li>
        <li>No site do Mercado Pago: <b>Seu negócio → Configurações → Credenciais</b> (ou "Suas integrações" → criar aplicação) e copie o <b>Access token de produção</b> (começa com APP_USR-).</li>
        <li>Cole aqui, escolha "Mercado Pago Point + Pix" e salve. As maquininhas da conta aparecem na lista.</li>
        <li>Escolha a maquininha e salve de novo: ela vai para o <b>modo PDV</b> e passa a receber as cobranças do Zappy.</li>
        <li>No PDV, em Débito ou Crédito, aperte <b>Cobrar na maquininha</b> (ou F9). O cliente passa o cartão e a venda conclui sozinha.</li>
      </ol>
      <div class="dica">O token fica <b>cifrado</b> no banco e nunca aparece de novo na tela. Para trocar, cole outro. Para desligar, escolha "Sem integração".</div>
    </details>
  </section>

  <section class="cx" style="margin-top:14px"><h2>3. Taxas e prazos da maquininha</h2>
    <div class="dica" style="margin-bottom:12px">Os do seu contrato. Com eles o caixa mostra o dinheiro de verdade (já sem a taxa) e o dia em que ele cai na conta — o crédito parcelado cai uma parcela por mês.</div>
    <form class="cfg" method="post" action="/empresa/recebimentos">${hid}<input type="hidden" name="acao" value="taxas">
      <div class="taxas">${taxa('debito', 'Débito')}${taxa('credito', 'Crédito à vista')}${taxa('parcelado', 'Crédito parcelado')}</div>
      <div style="margin-top:14px"><button class="bt" type="submit">Salvar as taxas</button></div>
    </form>
  </section>`}
  <p class="dica" style="margin-top:14px">Desconto máximo, PIN do gerente e vale-troca ficam em <a href="/pdv/config">PDV → Configurar</a>.</p>
</main>`;
  return moldura(`Recebimentos · ${dono.negocio ?? dono.nome}`, corpo, nonce, SCRIPT);
}

// =================================================================== código de barras e balança

/**
 * Minha Empresa → Código de barras e balança.
 * `r` = { total, comCodigo, internos, semCodigo: [{id, nome}], balanca, lido: {codigo, produto?|erro?}, temPdv, planoPdv }
 */
export function paginaCodigos({ dono, plano, nonce, form, r, aviso = null, erro = null, podeEditar = true }) {
  const hid = `<input type="hidden" name="form" value="${esc(form)}">`;
  const b = r.balanca;
  const lido = r.lido;
  const corpo = `${topo(dono, 'empresa', '', plano)}
<style>${ESTILO_EMP}</style>
<main class="env">
  <div class="secao" style="margin-top:0"><div><h1>Minha empresa</h1><div class="dica">O código de barras é o que o leitor do PDV "bipa". Aqui você vê quem tem, gera para quem não tem e testa o leitor.</div></div></div>
  ${navEmpresa('codigos')}
  ${aviso ? `<div class="feito" style="margin-bottom:12px">${esc(aviso)}</div>` : ''}${erro ? `<div class="aviso" style="margin-bottom:12px">${esc(erro)}</div>` : ''}

  <section class="cx"><h2>1. Seus produtos</h2>
    <div class="nums"><div><small>Produtos</small><b>${r.total}</b></div><div><small>Com código</small><b>${r.comCodigo}</b></div><div><small>Sem código</small><b style="color:${r.semCodigo.length ? 'var(--barro)' : 'inherit'}">${r.semCodigo.length}</b></div></div>
    <ol class="passos">
      <li><b>Produto de fábrica</b> já vem com o código (EAN, começa com 789 no Brasil): cadastre no produto — em Produtos, no campo "Código de barras", ou passando o leitor no PDV, que oferece cadastrar o código novo.</li>
      <li><b>Produto sem código</b> (feito por você, a granel, roupa sem etiqueta): gere um <b>código interno</b> (começa com 29, a faixa que o padrão GS1 reserva para uso da loja) e imprima a etiqueta.</li>
      <li><b>Comprou de fornecedor com NF-e</b>: mande o XML em <a href="/estoque/nota">Entrada por nota (XML)</a> — o código de barras de cada produto vem da própria nota.</li>
      <li><b>Muitos produtos</b>: importe a planilha com a coluna "Código de barras" em <a href="/produtos">Produtos → Importar</a>.</li>
    </ol>
    ${r.semCodigo.length && podeEditar ? `<form method="post" action="/empresa/codigos" style="margin-top:12px">${hid}<input type="hidden" name="acao" value="gerar">
      <button class="bt" type="submit">Gerar código interno para os ${r.semCodigo.length} sem código</button>
      <span class="dica">${r.semCodigo.slice(0, 6).map((p) => esc(p.nome)).join(', ')}${r.semCodigo.length > 6 ? '…' : ''}</span></form>` : ''}
    <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap">${r.temPdv ? '<a class="bt2" href="/pdv/etiquetas">Imprimir etiquetas</a>' : ''}<a class="bt2" href="/produtos">Ver os produtos</a></div>
  </section>

  <section class="cx" style="margin-top:14px"><h2>2. Testar o leitor</h2>
    <div class="dica" style="margin-bottom:10px">Leitor USB ou Bluetooth funciona como um teclado: não precisa instalar nada. Clique no campo e passe um produto — ele "digita" o número e aperta Enter.</div>
    <form class="cfg" method="get" action="/empresa/codigos"><label>Passe o leitor aqui<input class="leitura" name="ler" value="${esc(lido?.codigo ?? '')}" autocomplete="off" inputmode="numeric" autofocus></label></form>
    ${lido ? (lido.produto ? `<div class="estado ok" style="margin-top:10px"><span class="ic">✅</span><div><b>${esc(lido.produto.nome)}</b>${lido.balanca ? `Etiqueta de balança · ${lido.balanca}` : `R$ ${Number(lido.produto.preco).toFixed(2).replace('.', ',')} · estoque ${String(lido.produto.estoque ?? '—').replace('.', ',')}`}. O leitor está funcionando.</div></div>`
      : `<div class="estado falta" style="margin-top:10px"><span class="ic">⚠️</span><div><b>${esc(lido.erro)}</b>${lido.dica ? esc(lido.dica) : ''}</div></div>`) : ''}
    <details style="margin-top:12px"><summary style="cursor:pointer;font-weight:600;font-size:13.5px">O leitor não lê?</summary>
      <ul class="passos"><li>O leitor precisa estar em modo <b>teclado (HID)</b> e mandar <b>Enter</b> no fim — é o padrão de fábrica. Se o número aparece sem pular a linha, ligue o "sufixo Enter" (código no manual do leitor).</li>
        <li>Número aparecendo trocado (ç no lugar de ;, letras estranhas): o leitor está em teclado americano — escaneie no manual o código "Brazil ABNT" ou "US" conforme o seu teclado.</li>
        <li>No celular: o PDV tem o botão 📷 que lê pela câmera.</li></ul></details>
  </section>

  ${!r.temPdv ? '' : `<section class="cx" style="margin-top:14px"><h2>3. Balança (etiqueta de peso ou preço)</h2>
    <div class="dica" style="margin-bottom:12px">A balança imprime um código de 13 dígitos que começa com 2: o código do produto e o preço (ou o peso) dentro dele. Cadastre no produto, como SKU ou código de barras, o código que a balança usa (ex.: 00123).</div>
    <form class="cfg" method="post" action="/empresa/codigos">${hid}<input type="hidden" name="acao" value="balanca">
      <div class="cfg-g">
        <label>Prefixo<input name="balanca_prefixo" value="${esc(b.prefixo)}" maxlength="2"></label>
        <label>Dígitos do código do produto<select name="balanca_digitos">${[4, 5, 6].map((n) => `<option${n === b.digitosCodigo ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="todo">O código traz<select name="balanca_tipo"><option value="preco"${b.tipo === 'preco' ? ' selected' : ''}>o preço (em centavos) — mais comum</option><option value="peso"${b.tipo === 'peso' ? ' selected' : ''}>o peso (em gramas)</option></select></label>
        <div class="todo dica">Exemplo com estes ajustes: <code>${esc(b.prefixo)}${'0'.repeat(Math.max(0, b.digitosCodigo - 3))}123${b.tipo === 'peso' ? '000750' : '001590'}X</code> = produto ${'0'.repeat(Math.max(0, b.digitosCodigo - 3))}123, ${b.tipo === 'peso' ? '0,750 kg' : 'R$ 15,90'}.</div>
        <div class="todo"><button class="bt" type="submit">Salvar a balança</button></div>
      </div>
    </form>
  </section>`}
</main>`;
  return moldura(`Código de barras · ${dono.negocio ?? dono.nome}`, corpo, nonce, SCRIPT);
}
