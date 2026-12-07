/**
 * O site de venda: a página inicial, as páginas por segmento (/para/…) e a
 * página de começar (/comecar).
 *
 * Posicionamento (out/2026): o Zappy Core é um SISTEMA DE GESTÃO completo —
 * vendas, PDV, estoque, financeiro, notas fiscais, CRM e relatórios
 * integrados, no computador e no celular. O WhatsApp é uma integração (uma
 * porta a mais para registrar, consultar e receber avisos), não o centro.
 *
 * Princípios de site de ERP/CRM para pequena e média empresa:
 *   · em 5 segundos: o que é (gestão completa), para quem e quanto custa;
 *   · o produto aparece de verdade (telas do sistema), não adjetivo;
 *   · um botão só, repetido: "Assinar agora" (sem teste grátis: libera quando o pagamento é confirmado);
 *   · só o que existe: nota fiscal aparece como "em breve" até estar ligada;
 *     depoimento só de cliente de verdade (console);
 *   · confiança explícita: LGPD, exportar tudo, cancelar quando quiser.
 *
 * Sem script: HTML e CSS puros (o site tem CSP fechado). Abas e mensal/anual
 * com rádio + CSS; dúvidas com <details>. Celular primeiro.
 */
import { esc, moldura, ic, ICONE } from './html.js';
import { logotipo, simbolo, NOME, FRASE } from './marca.js';
import { PLANOS, ORDEM, planoQueTem } from './planos.js';

const reais = (v) => `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const fiscalDisponivel = () => process.env.FISCAL_DISPONIVEL === '1';

// ------------------------------------------------------------ estilo

const ESTILO = `
body{background:#fff}
:root{--s-noite:#0B1626;--s-noite-2:#12263F;--s-menta:#3FD39B;--s-verde:#127A56;--s-verde-2:#0E6447;--s-linha:#E6EBF2;--s-suave:#F6F8FB;--s-largura:1200px}
.d{max-width:var(--s-largura);margin:0 auto;padding:0 24px}

/* topo */
.s-topo{position:sticky;top:0;z-index:20;background:rgba(11,22,38,.92);-webkit-backdrop-filter:saturate(1.4) blur(10px);backdrop-filter:saturate(1.4) blur(10px);border-bottom:1px solid rgba(255,255,255,.06)}
.s-topo .d{height:66px;display:flex;align-items:center;gap:28px}
.s-topo .logo{color:#fff}.s-topo .logo-nome{display:inline!important;color:#fff}.s-topo .logo-nome span{color:var(--s-menta)}
.s-topo nav{display:flex;gap:4px}
.s-topo nav a{color:#B9C6D8;font-size:14px;font-weight:500;padding:8px 12px;border-radius:9px}
.s-topo nav a:hover{color:#fff;background:rgba(255,255,255,.06)}
.s-topo .acoes{margin-left:auto;display:flex;gap:10px;align-items:center}
.s-topo .entrar{font-size:14px;font-weight:600;color:#fff;padding:9px 14px;border-radius:10px;border:1px solid rgba(255,255,255,.18)}
.s-topo .entrar:hover{background:rgba(255,255,255,.08);color:#fff}

/* botões */
.cta{display:inline-flex;align-items:center;justify-content:center;gap:8px;background:var(--s-menta);color:#05261A;border-radius:12px;padding:14px 24px;font-weight:700;font-size:15.5px;text-decoration:none;box-shadow:0 10px 28px -12px rgba(63,211,155,.65);transition:transform .15s,background .15s}
.cta:hover{color:#05261A;background:#5BE0AC;transform:translateY(-1px)}
.cta.peq{padding:9px 16px;font-size:14px;border-radius:10px;box-shadow:none}
.cta2{display:inline-flex;align-items:center;justify-content:center;gap:8px;border:1.5px solid #CBD3DE;border-radius:12px;padding:13px 22px;font-weight:600;font-size:15px;color:var(--marinho);background:#fff}
.cta2:hover{border-color:var(--marinho-3);color:var(--marinho)}
.escuro .cta2{background:transparent;color:#fff;border-color:rgba(255,255,255,.28)}
.escuro .cta2:hover{background:rgba(255,255,255,.08);color:#fff}
.claro .cta{background:var(--s-verde);color:#fff;box-shadow:0 10px 24px -12px rgba(18,122,86,.7)}
.claro .cta:hover{background:var(--s-verde-2);color:#fff}

/* seções */
.sec{max-width:var(--s-largura);margin:0 auto;padding:88px 24px}
.sec h2{font-size:38px;letter-spacing:-.03em;line-height:1.12;margin:0 0 14px}
.sec .lead{font-size:17.5px;color:var(--meio);line-height:1.65;max-width:64ch;margin:0 0 40px}
.eyebrow{display:inline-flex;align-items:center;gap:8px;font-size:12.5px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--s-verde);margin-bottom:14px}
.centro{text-align:center}.centro .lead{margin-left:auto;margin-right:auto}

/* hero */
.hero{background:radial-gradient(900px 480px at 80% -10%,rgba(63,211,155,.16) 0,transparent 60%),radial-gradient(800px 500px at 0% 0%,rgba(46,85,132,.45) 0,transparent 60%),linear-gradient(180deg,var(--s-noite) 0,var(--s-noite-2) 100%);color:#fff;position:relative}
.hero::before{content:'';position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.035) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.035) 1px,transparent 1px);background-size:48px 48px;mask-image:linear-gradient(180deg,#000 0,transparent 75%);-webkit-mask-image:linear-gradient(180deg,#000 0,transparent 75%);pointer-events:none}
.hero .sec{position:relative;padding:84px 24px 0;text-align:center}
.hero .eyebrow{color:var(--s-menta);background:rgba(63,211,155,.1);border:1px solid rgba(63,211,155,.25);padding:6px 12px;border-radius:99px;letter-spacing:.06em}
.hero h1{font-size:58px;line-height:1.04;letter-spacing:-.04em;margin:6px auto 20px;max-width:17ch}
.hero h1 em{font-style:normal;background:linear-gradient(90deg,#3FD39B,#8BE8C4);-webkit-background-clip:text;background-clip:text;color:transparent}
.hero .lead{font-size:19px;color:#C3CFDF;margin:0 auto 30px;max-width:60ch}
.hero .botoes{display:flex;gap:12px;flex-wrap:wrap;justify-content:center}
.hero .garantias{display:flex;gap:22px;flex-wrap:wrap;justify-content:center;margin-top:20px;font-size:13.5px;color:#A9B8CC}
.hero .garantias span::before{content:'✓ ';color:var(--s-menta);font-weight:700}
.hero .ja{margin-top:12px;font-size:14px;color:#A9B8CC}.hero .ja a{font-weight:600;color:#fff}
.hero .vitrine{margin:56px auto -160px;max-width:1080px;position:relative;z-index:2}
.depois-hero{padding-top:200px!important}

/* faixa dos módulos */
.modulos{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin-top:8px}
.modulos span{display:inline-flex;align-items:center;gap:8px;padding:9px 14px;border:1px solid var(--s-linha);border-radius:99px;font-size:14px;font-weight:600;color:var(--tinta);background:#fff}
.modulos span svg{color:var(--marinho-3)}

/* a janela do sistema (telas de exemplo, sem script) */
.janela{border-radius:16px;background:#fff;box-shadow:0 40px 90px -30px rgba(3,10,20,.65),0 0 0 1px rgba(16,27,45,.08);overflow:hidden;text-align:left;color:var(--tinta)}
.janela .jb{display:flex;align-items:center;gap:6px;height:34px;padding:0 14px;background:#EEF1F5;border-bottom:1px solid #E1E6ED}
.janela .jb i{width:10px;height:10px;border-radius:50%;background:#D5DBE3}
.janela .jb span{margin-left:12px;font-size:11.5px;color:#7D8898;background:#fff;border-radius:6px;padding:3px 12px}
.mk-topo{background:var(--marinho);color:#fff;display:flex;align-items:center;gap:12px;padding:10px 16px;font-size:12px}
.mk-topo b{display:flex;align-items:center;gap:7px;font-size:13px}.mk-topo b span{color:var(--s-menta)}
.mk-busca{flex:1;max-width:360px;margin:0 auto;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.12);border-radius:8px;padding:6px 10px;color:#9FB2CC}
.mk-novo{background:var(--s-menta);color:#05261A;border-radius:7px;padding:5px 10px;font-weight:700}
.mk-areas{background:var(--marinho);display:flex;gap:2px;padding:0 10px;border-top:1px solid rgba(255,255,255,.07)}
.mk-areas span{color:#9FB2CC;font-size:12px;font-weight:600;padding:9px 11px;position:relative}
.mk-areas span.on{color:#fff}.mk-areas span.on::after{content:'';position:absolute;left:8px;right:8px;bottom:0;height:2px;border-radius:2px;background:var(--s-menta)}
.mk-sub{display:flex;gap:2px;padding:0 14px;border-bottom:1px solid var(--s-linha);background:#fff}
.mk-sub span{font-size:11.5px;color:var(--meio);padding:8px 9px;border-bottom:2px solid transparent}
.mk-sub span.on{color:var(--marinho);font-weight:600;border-bottom-color:var(--marinho-3)}
.mk-cor{background:#F4F6F9;padding:18px;display:flex;flex-direction:column;gap:12px;min-height:330px}
.mk-t{font-weight:700;font-size:15px;display:flex;justify-content:space-between;align-items:center}
.mk-t small{font-weight:500;color:var(--fraco);font-size:12px}
.k4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.k{background:#fff;border:1px solid var(--s-linha);border-radius:12px;padding:11px 13px}
.k small{display:block;font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--fraco)}
.k b{font-size:19px;letter-spacing:-.01em}.k b.v{color:#0F7A57}.k em{display:block;font-style:normal;font-size:11px;color:#0F7A57;margin-top:2px}
.duas{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:12px}
.caixa{background:#fff;border:1px solid var(--s-linha);border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:8px;min-width:0}
.caixa h4{margin:0;font-size:12.5px}
.barras{display:flex;align-items:flex-end;gap:7px;height:120px;padding-top:6px}
.barras div{flex:1;display:flex;gap:2px;align-items:flex-end;height:100%}
.barras i{flex:1;border-radius:4px 4px 0 0;background:#2E5584}.barras i+i{background:#9DB4D3}
.leg{display:flex;gap:12px;font-size:10.5px;color:var(--fraco)}.leg span::before{content:'';display:inline-block;width:8px;height:8px;border-radius:2px;background:#2E5584;margin-right:5px}.leg span+span::before{background:#9DB4D3}
.lin{background:#fff;border:1px solid var(--s-linha);border-radius:10px;padding:9px 11px;display:flex;justify-content:space-between;gap:10px;font-size:12.5px;align-items:center}
.caixa .lin{border:0;border-bottom:1px solid #EEF1F5;border-radius:0;padding:7px 0}
.caixa .lin:last-child{border-bottom:0}
.tag{font-style:normal;font-size:10.5px;font-weight:700;border-radius:99px;padding:2px 8px;background:#FEF3D6;color:#7A5200;white-space:nowrap}
.tag.v{background:#E8F7F0;color:#0B5C42}.tag.a{background:#EEF3FB;color:#2E4A6E}
.pdv{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:12px}
.prods{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.prods div{background:#fff;border:1px solid var(--s-linha);border-radius:10px;padding:10px;font-size:11.5px;color:var(--meio)}.prods b{display:block;font-size:12.5px;color:var(--tinta)}
.car{background:#fff;border:1px solid var(--s-linha);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:8px;font-size:12.5px}
.car .tot{display:flex;justify-content:space-between;font-weight:800;font-size:18px;border-top:1px solid #EEF1F5;padding-top:8px}
.pagar{background:var(--marinho);color:#fff;border-radius:9px;padding:9px;text-align:center;font-weight:700}
.formas{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.formas span{border:1px solid var(--s-linha);border-radius:8px;padding:6px;text-align:center;font-size:11px;font-weight:600;background:#fff}
.formas span.on{border-color:var(--marinho-3);background:#EEF3FB;color:var(--marinho)}
.kan{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.kan div{background:#E9EDF3;border-radius:10px;padding:8px;font-size:11px;display:flex;flex-direction:column;gap:6px}
.kan p{margin:0;background:#fff;border:1px solid var(--s-linha);border-radius:8px;padding:7px 8px;line-height:1.35}.kan b{font-size:10.5px;color:var(--meio);text-transform:uppercase;letter-spacing:.04em}
.zap{font-size:10.5px;font-weight:700;color:#0B5C42;background:#F1FAF6;border:1px solid #BFE3D2;border-radius:7px;padding:3px 8px;white-space:nowrap}

/* como funciona */
.passos{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:22px}
.passo{background:var(--s-suave);border:1px solid var(--s-linha);border-radius:18px;padding:26px}
.passo .n{width:36px;height:36px;border-radius:11px;background:var(--marinho);color:#fff;display:grid;place-items:center;font-weight:700;margin-bottom:16px}
.passo h3,.rec h3,.seg h3{margin:0 0 6px;font-size:17px;letter-spacing:-.01em}
.passo p,.rec p,.seg p{margin:0;color:var(--meio);font-size:14.5px;line-height:1.6}

/* módulos */
.recursos{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}
.rec{border:1px solid var(--s-linha);border-radius:16px;padding:22px;background:#fff;transition:border-color .15s,box-shadow .15s}
.rec:hover{border-color:#CFDCF0;box-shadow:0 16px 36px -24px rgba(16,27,45,.35)}
.rec .ic{width:42px;height:42px;border-radius:12px;display:grid;place-items:center;background:#EEF3FB;color:var(--marinho-3);margin-bottom:14px}
.rec .ic.z{background:#E9F8EF;color:#16A34A}
.rec .breve{display:inline-block;font-size:11px;font-weight:700;background:#FEF3D6;color:#7A5200;border-radius:99px;padding:2px 8px;margin-left:6px;vertical-align:middle}
.rec .pl{display:inline-block;margin-top:12px;font-size:11.5px;font-weight:700;border-radius:99px;padding:2px 9px;background:#EEF3FA;color:#2E4A6E}
.rec .pl.todos{background:#E8F7F0;color:#0B5C42}.rec .pl.top{background:var(--s-noite);color:#fff}

/* por dentro: abas em CSS puro */
.cinza{background:var(--s-suave);border-top:1px solid var(--s-linha);border-bottom:1px solid var(--s-linha)}
.dentro input{position:absolute;opacity:0;pointer-events:none}
.dentro .abas{display:inline-flex;gap:4px;background:#fff;border:1px solid var(--s-linha);border-radius:12px;padding:4px;margin-bottom:24px;flex-wrap:wrap}
.dentro .abas label{display:inline-flex;align-items:center;gap:7px;padding:9px 16px;border-radius:9px;font-weight:600;font-size:14px;color:var(--meio);cursor:pointer}
.dentro .tela{display:none}
#ab-painel:checked~.abas label[for=ab-painel],#ab-pdv:checked~.abas label[for=ab-pdv],#ab-crm:checked~.abas label[for=ab-crm]{background:var(--marinho);color:#fff}
#ab-painel:checked~.telas .t-painel,#ab-pdv:checked~.telas .t-pdv,#ab-crm:checked~.telas .t-crm{display:block}
.dentro input:focus-visible~.abas{outline:2px solid var(--s-verde);outline-offset:3px}

/* integração WhatsApp */
.integra{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);gap:56px;align-items:center}
.integra .eyebrow{color:#16A34A}
.lista-z{list-style:none;padding:0;margin:0 0 26px;display:grid;gap:14px}
.lista-z li{display:flex;gap:12px;font-size:15.5px;line-height:1.5}
.lista-z li b{display:block}
.lista-z .ic{flex:none;width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:#E9F8EF;color:#16A34A}
.lista-z small{color:var(--meio);font-size:14px}
.nota-z{font-size:13.5px;color:var(--fraco);border-left:3px solid #BFE3D2;padding-left:12px}
.celular{background:#ECE5DD;border-radius:26px;padding:16px;box-shadow:0 30px 60px -30px rgba(16,27,45,.45);border:8px solid #fff;outline:1px solid var(--s-linha);max-width:400px;margin-left:auto}
.celular .cab{display:flex;align-items:center;gap:10px;background:#075E54;color:#fff;margin:-16px -16px 14px;padding:12px 16px;border-radius:18px 18px 0 0;font-weight:600;font-size:14px}
.celular .cab i{width:30px;height:30px;border-radius:50%;background:#fff;display:grid;place-items:center}
.celular .cab small{display:block;font-weight:400;opacity:.8;font-size:11.5px}
.bolha{max-width:84%;padding:9px 12px 7px;border-radius:12px;font-size:14px;line-height:1.45;margin:8px 0;box-shadow:0 1px 1px rgba(0,0,0,.08);white-space:pre-line}
.bolha.eu{background:#DCF8C6;margin-left:auto;border-top-right-radius:3px}
.bolha.bot{background:#fff;border-top-left-radius:3px}
.bolha small{display:block;text-align:right;font-size:10.5px;color:#7A8A99;margin-top:2px}
.bolha.audio{display:flex;align-items:center;gap:8px}
.bolha.audio .onda{flex:1;height:18px;background:repeating-linear-gradient(90deg,#8FA89A 0 2px,transparent 2px 5px);border-radius:4px;min-width:120px}

/* para quem */
.faixa-escura{background:linear-gradient(135deg,var(--s-noite),var(--s-noite-2));color:#fff}
.faixa-escura h2{color:#fff}.faixa-escura .lead{color:#C3CFDF}.faixa-escura .eyebrow{color:var(--s-menta)}
.segs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:18px}
.seg{display:block;border-radius:16px;padding:24px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);color:#fff;transition:background .15s}
.seg:hover{background:rgba(255,255,255,.09);color:#fff}
.seg p{color:#C3CFDF}.seg .ic{width:42px;height:42px;border-radius:12px;display:grid;place-items:center;background:rgba(63,211,155,.12);color:var(--s-menta);margin-bottom:14px}
.seg .mais{display:inline-block;margin-top:14px;font-weight:600;color:var(--s-menta);font-size:14px}

/* planos */
.precos{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:16px;align-items:stretch}
.preco{border:1px solid #E1E7EF;border-radius:18px;padding:24px;display:flex;flex-direction:column;gap:10px;background:#fff;position:relative}
.preco.rec{border:2px solid var(--s-verde);box-shadow:0 24px 48px -28px rgba(18,122,86,.55)}
.preco .selo-r{position:absolute;top:-12px;left:22px;background:var(--s-verde);color:#fff;font-size:11.5px;font-weight:700;border-radius:99px;padding:3px 10px}
.preco h3{margin:0;font-size:17px}
.preco .v{font-size:32px;font-weight:800;letter-spacing:-.02em}.preco .v small{font-size:14px;font-weight:500;color:var(--fraco)}
.preco .an{font-size:12.5px;color:var(--fraco)}
.preco ul{list-style:none;margin:4px 0 8px;padding:0;display:grid;gap:8px;font-size:14px;color:#2B3138}
.preco li::before{content:'✓ ';color:var(--s-verde);font-weight:700}
.preco .cta,.preco .cta2{margin-top:auto}
.preco .cta{background:var(--s-verde);color:#fff;box-shadow:none}.preco .cta:hover{background:var(--s-verde-2);color:#fff}
.ciclo input{position:absolute;opacity:0;pointer-events:none}
.ciclo .tog{display:inline-flex;background:#F1F4F9;border-radius:99px;padding:4px;margin-bottom:28px}
.ciclo .tog label{padding:8px 18px;border-radius:99px;font-weight:600;font-size:14px;color:var(--meio);cursor:pointer}
.ciclo .tog label small{color:var(--s-verde);font-weight:700;margin-left:4px}
#ci-mensal:checked~.tog label[for=ci-mensal],#ci-anual:checked~.tog label[for=ci-anual]{background:#fff;color:var(--marinho);box-shadow:0 1px 3px rgba(16,27,45,.12)}
.ciclo .anual{display:none}#ci-anual:checked~.niveis .anual{display:block}#ci-anual:checked~.niveis .mensal{display:none}
.ciclo input:focus-visible~.tog{outline:2px solid var(--s-verde);outline-offset:3px}
.nivel{margin-bottom:30px}.nivel>h3{font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:var(--fraco);margin:0 0 14px}
.precos.p4{grid-template-columns:repeat(4,minmax(0,1fr))}
.precos.p5{grid-template-columns:repeat(5,minmax(0,1fr))}
.qual{border:1px solid #E1E7EF;border-radius:18px;padding:24px;background:var(--s-suave);margin-top:6px}
.qual h3{margin:0 0 12px;font-size:18px}
.qual ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 24px}
.qual li{font-size:14.5px;line-height:1.5;display:flex;gap:8px}.qual li b{white-space:nowrap}

/* confiança, depoimentos, dúvidas, final */
.confia{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:18px}
.dep{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}
.dep blockquote{margin:0;border:1px solid var(--s-linha);border-radius:16px;padding:22px;background:#FBFCFE;font-size:15px;line-height:1.6}
.dep cite{display:block;margin-top:12px;font-style:normal;font-weight:600;font-size:13.5px}
.dep cite span{display:block;font-weight:400;color:var(--fraco)}
.faq{max-width:840px}
.faq details{border-bottom:1px solid var(--s-linha);padding:18px 0}
.faq summary{cursor:pointer;font-weight:600;font-size:16px;list-style:none;display:flex;justify-content:space-between;gap:12px}
.faq summary::-webkit-details-marker{display:none}
.faq summary::after{content:'+';font-size:22px;color:var(--fraco);line-height:1}
.faq details[open] summary::after{content:'–'}
.faq p{color:var(--meio);line-height:1.65;margin:10px 0 0}
.final{border-radius:24px;background:linear-gradient(135deg,var(--s-noite),var(--s-noite-2));color:#fff;padding:64px 32px;text-align:center;position:relative;overflow:hidden}
.final h2{color:#fff}.final .lead{color:#C3CFDF;margin-left:auto;margin-right:auto}

/* rodapé */
.s-rodape{background:var(--s-noite);color:#8FA0B8;font-size:14px}
.s-rodape .d{display:grid;grid-template-columns:1.4fr repeat(3,minmax(0,1fr));gap:32px;padding-top:56px;padding-bottom:40px}
.s-rodape .logo{color:#fff}.s-rodape .logo-nome{display:inline!important;color:#fff}.s-rodape .logo-nome span{color:var(--s-menta)}
.s-rodape h4{color:#fff;font-size:13px;letter-spacing:.06em;text-transform:uppercase;margin:4px 0 12px}
.s-rodape a{display:block;color:#B9C6D8;padding:4px 0}.s-rodape a:hover{color:#fff}
.s-rodape .base{border-top:1px solid rgba(255,255,255,.08);padding:18px 24px;max-width:var(--s-largura);margin:0 auto;font-size:12.5px}

/* começar */
.comecar{max-width:900px;margin:0 auto;padding:64px 24px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:40px;align-items:center}
.comecar h1{font-size:36px;letter-spacing:-.025em;margin:0 0 12px}
.comecar .cta{background:var(--s-verde);color:#fff}
.qr{background:#fff;border:1px solid #E1E7EF;border-radius:18px;padding:16px;text-align:center}
.qr svg{width:220px;height:220px;display:block}
.qr small{display:block;margin-top:8px;color:var(--fraco);font-size:12.5px}
.passos-c{list-style:none;padding:0;margin:22px 0;display:grid;gap:12px}
.passos-c li{display:flex;gap:12px;font-size:15px;line-height:1.5}
.passos-c b{flex:none;width:26px;height:26px;border-radius:8px;background:#E8F7F0;color:#0B5C42;display:grid;place-items:center;font-size:13px}

@media(max-width:1080px){.s-topo nav{display:none}.recursos,.segs,.confia{grid-template-columns:repeat(2,minmax(0,1fr))}.precos,.precos.p4,.precos.p5{grid-template-columns:repeat(2,minmax(0,1fr))}.dep{grid-template-columns:1fr}
  .integra{grid-template-columns:1fr;gap:40px}.celular{margin:0 auto}.s-rodape .d{grid-template-columns:1fr 1fr}}
@media(max-width:820px){.hero h1{font-size:40px}.hero .sec{padding-top:56px}.hero .vitrine{margin-bottom:-60px}.depois-hero{padding-top:100px!important}
  .k4{grid-template-columns:repeat(2,minmax(0,1fr))}.duas,.pdv{grid-template-columns:1fr}.kan{grid-template-columns:repeat(2,minmax(0,1fr))}.mk-busca{display:none}
  .passos{grid-template-columns:1fr}.sec{padding:64px 18px}.sec h2{font-size:29px}.qual ul{grid-template-columns:1fr}
  .comecar{grid-template-columns:1fr}.qr{justify-self:center}.final{padding:48px 20px}}
@media(max-width:560px){.recursos,.segs,.confia,.precos,.precos.p4,.precos.p5{grid-template-columns:1fr}.hero h1{font-size:34px}.hero .lead{font-size:17px}
  .s-topo .d{gap:10px;padding:0 14px}.s-topo .entrar{padding:8px 10px}.s-topo .cta.peq{padding:8px 12px;font-size:13px}
  .mk-areas span:nth-child(n+4),.mk-sub span:nth-child(n+4){display:none}.s-rodape .d{grid-template-columns:1fr}}
`;

// ------------------------------------------------------------ peças

const comecarUrl = (plano = null, ref = null, origem = null) => {
  const p = new URLSearchParams();
  if (plano) p.set('plano', plano);
  if (ref) p.set('ref', ref);
  if (origem) p.set('de', origem);
  const q = p.toString();
  return `/comecar${q ? `?${q}` : ''}`;
};

function topo(ref) {
  return `<header class="s-topo"><div class="d">
    <a href="/" aria-label="${esc(NOME)}, início">${logotipo({ tamanho: 28, fundo: true })}</a>
    <nav aria-label="Seções"><a href="/#recursos">Módulos</a><a href="/#por-dentro">O sistema</a><a href="/#whatsapp">Integração WhatsApp</a><a href="/#para-quem">Para quem</a><a href="/#planos">Planos</a><a href="/#duvidas">Dúvidas</a></nav>
    <div class="acoes"><a class="entrar" href="/entrar">Entrar</a><a class="cta peq" href="${esc(comecarUrl(null, ref, 'topo'))}">Assinar agora</a></div>
  </div></header>`;
}

function rodape() {
  const contato = process.env.CONTATO_EMAIL;
  const empresa = [process.env.CONTROLADOR_NOME, process.env.CONTROLADOR_DOCUMENTO].filter(Boolean).join(' · ');
  return `<footer class="s-rodape"><div class="d">
    <div>${logotipo({ tamanho: 24, fundo: true })}<p style="margin:14px 0 0;line-height:1.6;max-width:34ch">Sistema de gestão para pequenas e médias empresas: vendas, PDV, estoque, financeiro, notas fiscais e CRM — integrados.</p>${empresa ? `<p style="margin:10px 0 0">${esc(empresa)}</p>` : ''}</div>
    <div><h4>Produto</h4><a href="/#recursos">Módulos</a><a href="/#por-dentro">O sistema por dentro</a><a href="/#whatsapp">Integração WhatsApp</a><a href="/planos">Planos e preços</a></div>
    <div><h4>Para quem</h4><a href="/para/loja">Loja e comércio</a><a href="/para/prestador-de-servico">Prestador de serviço</a><a href="/para/beleza">Beleza e estética</a><a href="/para/mei">MEI</a></div>
    <div><h4>Empresa</h4><a href="/entrar">Entrar</a><a href="/termos">Termos de uso</a><a href="/privacidade">Privacidade</a>${contato ? `<a href="mailto:${esc(contato)}">${esc(contato)}</a>` : ''}</div>
  </div><div class="base">© ${new Date().getFullYear()} ${esc(NOME)} · ${esc(FRASE)}</div></footer>`;
}

/** A conversa de exemplo do WhatsApp (a integração funcionando). */
function conversa(msgs) {
  return `<div class="celular" role="img" aria-label="Exemplo de conversa com o Zappy Core no WhatsApp">
    <div class="cab"><i>${simbolo({ tamanho: 22, fundo: true })}</i><span>${esc(NOME)}<small>online</small></span></div>
    ${msgs.map(([quem, t, hora = '09:41']) => (quem === 'audio'
    ? `<div class="bolha eu audio">▶<span class="onda"></span><span>0:07</span></div><div class="bolha eu" style="font-size:12.5px;color:#4B6B5A">🎤 “${esc(t)}”<small>${hora}</small></div>`
    : `<div class="bolha ${quem}">${esc(t)}<small>${hora}</small></div>`)).join('')}
  </div>`;
}

/** A janela do sistema: o cabeçalho de verdade (áreas no topo, sem menu lateral) e o conteúdo da tela. */
const AREAS_MOCK = ['Painel', 'Vender', 'Dinheiro', 'Catálogo', 'Análise', 'Empresa'];
function janela({ area, subs = [], sub = null, caminho, corpo }) {
  return `<div class="janela"><div class="jb"><i></i><i></i><i></i><span>zappy core · ${esc(caminho)}</span></div>
    <div class="mk-topo"><b>${simbolo({ tamanho: 18, fundo: true })} Zappy <span>Core</span></b><span class="mk-busca">Pergunte à sua empresa… ex.: quem me deve?</span><span class="mk-novo">+ Novo</span></div>
    <div class="mk-areas">${AREAS_MOCK.map((a) => `<span${a === area ? ' class="on"' : ''}>${a}</span>`).join('')}</div>
    ${subs.length ? `<div class="mk-sub">${subs.map((s) => `<span${s === sub ? ' class="on"' : ''}>${s}</span>`).join('')}</div>` : ''}
    <div class="mk-cor">${corpo}</div></div>`;
}

const TELA_PAINEL = () => janela({ area: 'Painel', caminho: 'painel', corpo: `
  <div class="mk-t">Bom dia, Carla <small>sexta, 9 de outubro · Estilo Moda</small></div>
  <div class="k4"><div class="k"><small>Vendas no mês</small><b>R$ 48.320</b><em>↑ 12% sobre setembro</em></div><div class="k"><small>A receber</small><b>R$ 9.640</b></div><div class="k"><small>A pagar (7 dias)</small><b>R$ 6.180</b></div><div class="k"><small>Caixa aguenta</small><b class="v">11 semanas</b></div></div>
  <div class="duas"><div class="caixa"><h4>Entradas e saídas — próximas semanas</h4>
    <div class="barras">${[[70, 52], [64, 58], [82, 49], [58, 61], [90, 55], [76, 47], [86, 60], [94, 52]].map(([a, b]) => `<div><i style="height:${a}%"></i><i style="height:${b}%"></i></div>`).join('')}</div>
    <div class="leg"><span>Entradas</span><span>Saídas</span></div></div>
  <div class="caixa"><h4>O que fazer agora</h4>
    <div class="lin"><span>Loja Estrela deve R$ 400 há 9 dias</span><span class="zap">Cobrar</span></div>
    <div class="lin"><span>Calça jeans: 3 no estoque (mín. 8)</span><i class="tag">repor</i></div>
    <div class="lin"><span>NF-e nº 1.204 autorizada</span><i class="tag v">ok</i></div>
    <div class="lin"><span>Aluguel R$ 1.800 vence sexta</span><i class="tag a">tem caixa</i></div></div></div>` });

const TELA_PDV = () => janela({ area: 'Vender', subs: ['PDV · Caixa', 'Vendas', 'Orçamentos', 'Notas Fiscais', 'Clientes', 'CRM'], sub: 'PDV · Caixa', caminho: 'pdv', corpo: `
  <div class="mk-t">Caixa nº 3 <small>leitor pronto · F9 paga · F10 nova venda</small></div>
  <div class="pdv"><div class="prods"><div><b>Camiseta</b>R$ 49,90</div><div><b>Calça jeans</b>R$ 139,90</div><div><b>Boné</b>R$ 59,90</div><div><b>Jaqueta</b>R$ 219,90</div><div><b>Meia</b>R$ 19,90</div><div><b>Cinto</b>R$ 79,90</div></div>
  <div class="car"><div>2 × Camiseta · R$ 99,80</div><div>1 × Boné · R$ 59,90</div><div class="tot"><span>Total</span><span>R$ 159,70</span></div>
    <div class="formas"><span>Dinheiro</span><span class="on">Pix</span><span>Débito</span><span>Crédito</span><span>Caderneta</span><span>Vale</span></div><div class="pagar">Cobrar na maquininha · F9</div></div></div>` });

const TELA_CRM = () => janela({ area: 'Vender', subs: ['PDV · Caixa', 'Vendas', 'Orçamentos', 'Notas Fiscais', 'Clientes', 'CRM'], sub: 'CRM', caminho: 'crm', corpo: `
  <div class="mk-t">Quem chamar hoje <small>4 contatos sugeridos</small></div>
  <div class="caixa"><div class="lin"><span>Rogério sumiu: compra a cada 30 dias, está há 70</span><span class="zap">Chamar</span></div>
    <div class="lin"><span>Chegou antipulgas: 2 clientes costumam levar</span><span class="zap">Avisar</span></div>
    <div class="lin"><span>Marta faz aniversário em 2 dias</span><span class="zap">Parabéns</span></div></div>
  <div class="kan"><div><b>Contato</b><p>Banho e tosa · R$ 320</p></div><div><b>Orçamento</b><p>Orçamento nº 12 · R$ 450</p></div><div><b>Negociando</b><p>10 sacos de ração · R$ 1.700</p></div><div><b>Ganho</b><p>Festa · R$ 900</p></div></div>` });

/** "O sistema por dentro": painel, PDV e CRM — abas em CSS puro. */
function porDentro() {
  return `<div class="dentro"><input type="radio" name="dentro" id="ab-painel" checked><input type="radio" name="dentro" id="ab-pdv"><input type="radio" name="dentro" id="ab-crm">
    <div class="abas" role="group" aria-label="Telas do sistema"><label for="ab-painel">${ic('painel', 16)} Painel</label><label for="ab-pdv">${ic('pdv', 16)} PDV de balcão</label><label for="ab-crm">${ic('crm', 16)} CRM</label></div>
    <div class="telas">
      <div class="tela t-painel" role="img" aria-label="Exemplo do painel">${TELA_PAINEL()}</div>
      <div class="tela t-pdv" role="img" aria-label="Exemplo do PDV">${TELA_PDV()}</div>
      <div class="tela t-crm" role="img" aria-label="Exemplo do CRM">${TELA_CRM()}</div>
    </div></div>`;
}

// [ícone, título, texto, marca ('fiscal' = "em breve" até ligar), recurso do plano (planos.js) que libera]
const RECURSOS = [
  ['vendas', 'Vendas e orçamentos', 'Venda com baixa automática de estoque, orçamento que o cliente aprova pelo link e vira venda, e fatura com QR Code do Pix.', null, 'orcamentos'],
  ['pdv', 'PDV com maquininha integrada', 'Frente de caixa com leitor de código de barras, atalhos de teclado, troco, caderneta e vale-troca. Débito, crédito e Pix com a aprovação voltando sozinha.', null, 'pdv'],
  ['estoque', 'Estoque e compras pela NF-e', 'Importe o XML da nota do fornecedor: produtos, código de barras, custo real (frete, IPI e ST) e contas a pagar entram de uma vez.', null, 'estoque'],
  ['financeiro', 'Financeiro completo', 'Contas a pagar e receber, parcelas, contas fixas, fechamento de caixa e a projeção das próximas 12 semanas.', null, 'contas'],
  ['fiscal', 'Nota fiscal e contador', 'NFS-e, NF-e e NFC-e direto da venda. No fim do mês, o pacote do contador com XMLs e planilhas.', 'fiscal', 'fiscal'],
  ['crm', 'CRM e funil de vendas', 'O que cada cliente compra e quando volta, quem está sumindo, funil ligado aos orçamentos e campanhas com o retorno em vendas.', null, 'crm'],
  ['relatorios', 'Relatórios e indicadores', 'DRE, curva ABC, margem por produto, inadimplência e comparativos — tudo exportável para Excel.', null, 'comparativo'],
  ['receber', 'Cobrança e inadimplência', 'Quem atrasou, há quantos dias, e a cobrança com o Pix pronta para enviar.', null, 'inadimplencia'],
  ['equipe', 'Equipe e permissões', 'Cada pessoa com o próprio login. Vendedor vê só as vendas dele; escritório, o financeiro; salários, só o dono.', null, 'equipe'],
  ['perguntar', 'Pergunte à sua empresa', '“Quem está me devendo?” “Quanto vendi este mês?” A resposta vem dos seus números, na hora.', null, 'whatsapp'],
  ['zap', 'Gestão também pelo WhatsApp', 'Registre vendas e contas por texto, áudio ou foto, peça relatórios e receba os avisos que pedem ação.', null, 'whatsapp'],
  ['baixar', 'Importação e exportação', 'Clientes, produtos e fornecedores por planilha. Seus dados saem quando você quiser, em Excel.', null, 'whatsapp'],
  ['open_finance', 'Open Finance e IVA Dual', 'Em breve: conciliação bancária automática via Open Finance e compliance com IVA Dual (CBS + IBS).', null, 'open_finance'],
];
const icone = (k, tam = 20) => (k === 'zap' ? ICONE.zap : ic(k, tam));

/** O selo do plano: "Todos os planos", "A partir do +Empresa Plus" ou "No +Empresa CRM". */
function seloDoRecurso(recurso) {
  const p = planoQueTem(recurso);
  if (!p) return '';
  if (p.codigo === ORDEM[0]) return '<span class="pl todos">Todos os planos</span>';
  if (p.codigo === ORDEM[ORDEM.length - 1]) return `<span class="pl top">No ${esc(p.nome)}</span>`;
  return `<span class="pl">A partir do ${esc(p.nome)}</span>`;
}

const FAQ = [
  ['Preciso instalar alguma coisa?', 'Não. O Zappy Core funciona no navegador, no computador e no celular. Cada pessoa entra com o próprio e-mail e senha.'],
  ['Preciso usar o WhatsApp?', 'Não. O sistema é completo no computador e no celular. O WhatsApp é uma integração opcional: quem quiser registra vendas e contas por mensagem, pede relatórios e recebe os avisos importantes por lá.'],
  ['Como eu contrato?', 'Escolha o plano, crie a conta numa conversa rápida no WhatsApp e pague por Pix, boleto ou cartão. Assim que o pagamento é confirmado, o sistema libera tudo do plano — sozinho, na hora. Antes disso a conta fica somente leitura.'],
  ['Tem teste grátis?', 'Não. Em vez de teste, não tem fidelidade: no plano mensal você cancela quando quiser, sem multa, e seus dados continuam disponíveis para consulta e exportação.'],
  ['Posso cancelar quando quiser?', 'Pode. Sem multa e sem fidelidade no plano mensal. Seus dados continuam disponíveis para consulta e exportação.'],
  ['Meus dados estão seguros?', 'Os dados ficam em servidores no Brasil, com a descrição dos lançamentos cifrada e senhas guardadas só como hash. Você exporta tudo quando quiser e pode pedir para apagar (LGPD). Ninguém da equipe vê o que o perfil dela não permite.'],
  ['Emite nota fiscal?', () => (fiscalDisponivel() ? 'Sim: NFS-e (serviço), NF-e (produto) e NFC-e (consumidor), direto da venda, com a quantidade de notas do seu plano.' : 'Está chegando: a emissão de NFS-e, NF-e e NFC-e direto da venda está em fase final de testes e entra nos planos sem custo extra.')],
  ['Funciona com a minha maquininha?', 'Funciona com qualquer uma: o operador cobra nela e registra a bandeira. Com o Mercado Pago Point, é integrada — o valor vai para a maquininha e a aprovação volta sozinha. O Pix pode ter confirmação automática.'],
  ['Dá para dar entrada pela nota do fornecedor?', 'Sim, em todos os planos: importe o XML da NF-e de compra e os produtos entram no estoque com o código de barras, o custo real e as contas a pagar.'],
  ['Minha equipe pode usar?', 'Pode: até 3 pessoas no Essencial e até 8 nos planos Empresa+. Cada pessoa tem o próprio login, e o proprietário define o que cada cargo vê e faz.'],
  ['Tenho mais de uma empresa. Funciona?', 'Funciona, nos planos Empresa+: até 3 empresas na mesma conta, cada uma com os próprios dados, um painel consolidado e troca de empresa com um clique. Paga um plano só.'],
  ['O WhatsApp tem limite?', 'No Essencial, 50 mensagens por mês para o bot (o sistema no computador e no celular não tem limite). Nos planos Empresa+, sem limite.'],
  ['Funciona para quem é MEI?', 'Sim — e o painel acompanha o limite de faturamento do MEI no ano, avisando antes de você passar dele.'],
  ['O que muda de um plano para o outro?', 'Cada módulo mostra a partir de qual plano está liberado. No sistema, o que o seu plano não tem aparece com o cadeado e o plano que libera — nada some, e você troca de plano quando quiser.'],
  ['E se eu já uso planilha ou outro sistema?', 'Você importa clientes, produtos e fornecedores por planilha (Excel ou CSV) e começa com tudo cadastrado.'],
];

function precos(ref, origem) {
  const itens = {
    essencial: ['Minhas vendas, orçamentos e fatura com Pix', 'Financeiro: contas a pagar e a receber', 'Catálogo: produtos, serviços, estoque e fornecedores', 'Minha Empresa e equipe de até 3 pessoas', 'Relatórios simples', '50 mensagens por mês no WhatsApp'],
    empresa: ['Tudo do Essencial', 'Contador e impostos', 'Notas fiscais (NF-e, NFC-e e NFS-e)', 'Equipe de até 8 pessoas', 'Gestão multiempresas (até 3)', 'Dashboards e relatórios estratégicos', 'WhatsApp sem limite'],
    pdv: ['Tudo do Empresa+', 'PDV: frente de caixa com leitor de código de barras', 'Maquininha integrada e Pix com confirmação', 'Caderneta, vale-troca e fechamento de caixa'],
    crm: ['Tudo do Empresa+ PDV', 'CRM: o que cada cliente compra e quando volta', 'Quem está sumindo, aniversários e próximos contatos', 'Funil de vendas ligado aos orçamentos', 'Campanhas com o retorno em vendas'],
    enterprise: ['Tudo do Empresa+ CRM', 'Open Finance: conciliação bancária automática (em breve)', 'IVA Dual compliance: CBS + IBS (em breve)', 'Portal do contador white-label (em breve)', '20 pessoas e 10 empresas na conta', 'Notas fiscais ilimitadas', 'WhatsApp ilimitado', 'Suporte prioritário'],
  };
  const cartao = (k) => {
    const p = PLANOS[k];
    const mesAnual = Math.floor((p.anual / 12) * 100) / 100;
    return `<div class="preco${p.recomendado ? ' rec' : ''}">${p.recomendado ? '<span class="selo-r">Mais escolhido</span>' : ''}
      <h3>${esc(p.nome)}</h3>
      <div class="mensal"><div class="v">${reais(p.mensal).replace(',00', '')}<small>/mês</small></div><div class="an">no mensal · cancele quando quiser</div></div>
      <div class="anual"><div class="v">${reais(mesAnual)}<small>/mês</small></div><div class="an">${reais(p.anual)} por ano — 2 meses grátis</div></div>
      <div style="font-size:13.5px;color:var(--meio)">${esc(p.frase)}</div>
      <ul>${itens[k].map((i) => `<li>${esc(i).split('(em breve)').join('<span style="display:inline-block;font-size:11px;font-weight:700;background:#FEF3D6;color:#7A5200;border-radius:99px;padding:2px 8px;margin-left:6px">em breve</span>')}</li>`).join('')}</ul>
      <a class="${p.recomendado ? 'cta' : 'cta2'}" href="${esc(comecarUrl(k, ref, origem))}">Assinar o ${esc(p.nome)}</a>
    </div>`;
  };
  const guia = [['Sou autônomo, vendo serviço e quero orçamento, cobrança e caixa', 'essencial'], ['Tenho contador, notas fiscais, equipe ou mais de uma empresa', 'empresa'], ['Tenho loja e vendo no balcão', 'pdv'],
    ['Quero vender mais para quem já comprou de mim', 'crm'], ['Preciso de 20 pessoas, 10 empresas e notas e WhatsApp ilimitados', 'enterprise']].filter(([, k]) => PLANOS[k]);
  return `<div class="ciclo"><input type="radio" name="ciclo" id="ci-mensal" checked><input type="radio" name="ciclo" id="ci-anual">
    <div class="tog" role="group" aria-label="Forma de pagamento"><label for="ci-mensal">Mensal</label><label for="ci-anual">Anual <small>2 meses grátis</small></label></div>
    <div class="niveis"><div class="precos p5">${ORDEM.map(cartao).join('')}</div></div></div>
  <div class="qual"><h3>Qual plano é para mim?</h3><ul>${guia.map(([t, k]) => `<li><span>→</span><span>${esc(t)}: <b>${esc(PLANOS[k].nome)}</b></span></li>`).join('')}</ul>
    <div style="margin-top:12px;font-size:14px">Você muda de plano quando quiser, e a diferença é acertada na próxima cobrança. <a href="/planos">Comparar todos os recursos, lado a lado →</a></div></div>`;
}

// ------------------------------------------------------------ segmentos

export const SEGMENTOS = {
  'prestador-de-servico': {
    titulo: 'Para prestador de serviço', ic: 'servicos', nome: 'Prestador de serviço',
    h1: 'Orçamento, cobrança e financeiro do seu serviço, <em>num só sistema.</em>',
    lead: 'Orçamento que o cliente aprova pelo link, fatura com Pix, NFS-e e o caixa em dia — no computador, no celular ou pelo WhatsApp.',
    conversa: [['eu', 'fiz a manutenção do ar da Clínica Sorriso, 450 no boleto dia 10'], ['bot', '✅ Anotei: serviço de R$ 450,00 para Clínica Sorriso.\nA receber em 10/10, no boleto.'], ['eu', 'quem tá me devendo?'], ['bot', '3 clientes, R$ 1.280,00 no total.\nO mais atrasado: Padaria Central, R$ 380 (12 dias).\nA cobrança já está pronta no sistema.']],
    dores: ['Orçamento aprovado pelo link, com nome e data de quem aprovou', 'Fatura com QR Code do Pix e cobrança pronta para enviar', 'Catálogo de serviços com preço por hora, visita ou projeto'],
  },
  loja: {
    titulo: 'Para loja e comércio', ic: 'pdv', nome: 'Loja e comércio',
    h1: 'PDV, estoque e financeiro da sua loja, <em>integrados.</em>',
    lead: 'Frente de caixa com leitor e maquininha, estoque que baixa sozinho, entrada pela nota do fornecedor e o que dá mais lucro — num só lugar.',
    conversa: [['eu', 'vendi 3 camisetas pretas M e 1 boné pra Carla no cartão'], ['bot', '✅ Venda de R$ 189,60 para Carla (cartão).\nEstoque: camiseta preta M ficou com 4 — abaixo do mínimo.'], ['audio', 'chegaram 30 camisetas pretas M a 22 reais cada'], ['bot', '📦 Entrada de 30 camisetas preta M (R$ 22,00 cada).\nEstoque agora: 34.']],
    dores: ['PDV com leitor, atalhos e maquininha integrada', 'Estoque que baixa a cada venda e entra pela nota do fornecedor', 'Margem por produto e fiado com cobrança pronta'],
  },
  beleza: {
    titulo: 'Para salão, barbearia e estética', ic: 'clientes', nome: 'Beleza e estética',
    h1: 'A gestão do seu salão ou barbearia, <em>do atendimento ao lucro.</em>',
    lead: 'Cada atendimento vira venda com o preço do catálogo. Veja o dia, quem vende mais, quem não volta há tempo e quanto sobra no fim do mês.',
    conversa: [['eu', 'vendi corte masculino e barba pro Ademar no pix'], ['bot', '✅ Venda de R$ 85,00 para Ademar (Pix):\n• Corte masculino — R$ 50,00\n• Barba — R$ 35,00'], ['eu', 'quanto vendi hoje?'], ['bot', 'Hoje: R$ 1.140,00 em 17 atendimentos.\nValor médio: R$ 67,06.']],
    dores: ['Serviços com preço do catálogo: não precisa digitar valor', 'Vendas por profissional, para calcular comissão', 'CRM: quem sumiu e quem faz aniversário, com a mensagem pronta'],
  },
  mei: {
    titulo: 'Para MEI', ic: 'contador', nome: 'MEI',
    h1: 'Seu MEI organizado, <em>sem planilha.</em>',
    lead: 'Separe o dinheiro da empresa do seu, acompanhe o limite de faturamento do MEI e tenha o relatório pronto para o contador.',
    conversa: [['eu', 'paguei o DAS de 75,90'], ['bot', '✅ Conta paga: DAS, R$ 75,90 (impostos).'], ['eu', 'quanto vendi este ano?'], ['bot', 'Em 2026: R$ 52.300,00 em 214 vendas.\nNo painel, o limite do MEI: 65% usado.']],
    dores: ['Acompanha o limite anual do MEI e avisa antes de passar', 'Pessoal separado do negócio, sem misturar', 'Relatórios em Excel para o contador'],
  },
};

// ------------------------------------------------------------ páginas

const CONVERSA_INICIO = [
  ['eu', 'vendi 2 cortes pro Ademar no pix'],
  ['bot', '✅ Anotei: venda de R$ 100,00 para Ademar Freitas (Pix).\n2 × Corte masculino, do seu catálogo.'],
  ['audio', 'paguei a conta de luz de 280'],
  ['bot', '✅ Conta paga: energia, R$ 280,00.\nCaixa hoje: R$ 4.915,00.'],
  ['eu', 'quem tá me devendo?'],
  ['bot', '2 clientes, R$ 640,00.\nMais atrasado: Loja Estrela, R$ 400 (9 dias).\nA cobrança já está pronta no sistema.'],
];

const MODULOS = [['vendas', 'Vendas'], ['pdv', 'PDV'], ['estoque', 'Estoque'], ['financeiro', 'Financeiro'], ['fiscal', 'Notas fiscais'], ['crm', 'CRM'], ['relatorios', 'Relatórios'], ['equipe', 'Equipe']];

function corpoDaPagina({ ref, h1, lead, conversaMsgs, origem, segmento = null, depoimentos = [] }) {
  const recursos = RECURSOS.map(([k, t, d, marca, rec]) => `<div class="rec"><div class="ic${k === 'zap' ? ' z' : ''}">${icone(k)}</div><h3>${esc(t)}${marca === 'fiscal' && !fiscalDisponivel() ? '<span class="breve">em breve</span>' : ''}</h3><p>${esc(d)}</p>${seloDoRecurso(rec)}</div>`).join('');
  const faq = FAQ.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(typeof a === 'function' ? a() : a)}</p></details>`).join('');
  const deps = depoimentos.length ? `<section class="sec" aria-label="Depoimentos"><div class="eyebrow">Quem usa</div><h2>O que dizem os clientes</h2><div class="dep">
    ${depoimentos.slice(0, 6).map((d) => `<blockquote>“${esc(d.texto)}”<cite>${esc(d.nome)}<span>${esc([d.empresa, d.cidade].filter(Boolean).join(' · '))}</span></cite></blockquote>`).join('')}</div></section>` : '';
  const seg = segmento ? `<section class="sec" aria-label="Feito para ${esc(segmento.nome)}"><div class="eyebrow">${esc(segmento.titulo)}</div><h2>O que muda no seu dia</h2>
    <div class="passos">${segmento.dores.map((d, i) => `<div class="passo"><div class="n">${i + 1}</div><p style="color:var(--tinta);font-size:15.5px">${esc(d)}</p></div>`).join('')}</div></section>` : '';
  const botao = (de) => `<a class="cta" href="${esc(comecarUrl('empresa', ref, de))}">Assinar agora</a>`;
  return `${topo(ref)}
<main>
  <section class="hero escuro"><div class="sec">
    <div class="eyebrow">${esc(segmento ? segmento.titulo : 'ERP · PDV · CRM · Notas fiscais')}</div>
    <h1>${h1}</h1>
    <p class="lead">${esc(lead)}</p>
    <div class="botoes">${botao(origem)}${process.env.DEMO_ABERTA === '1'
      // sem teste grátis: a demonstração aberta (demo.js) é como o visitante vê o sistema antes de pagar
      ? '<a class="cta2" href="/demo">Ver a demonstração</a>' : '<a class="cta2" href="#por-dentro">Ver o sistema por dentro</a>'}</div>
    <div class="garantias"><span>Libera na hora do pagamento</span><span>Sem instalar nada</span><span>Sem fidelidade</span></div>
    <div class="ja">Já é cliente? <a href="/entrar">Entrar no sistema →</a></div>
    <div class="vitrine">${TELA_PAINEL()}</div>
  </div></section>

  <section class="sec centro depois-hero claro" aria-label="Módulos integrados"><div class="eyebrow">Tudo integrado</div>
    <h2>Um sistema só, do balcão ao fechamento do mês</h2>
    <p class="lead">Cada venda baixa o estoque, entra no caixa, atualiza o cliente e vira nota. Sem retrabalho, sem planilha paralela.</p>
    <div class="modulos">${MODULOS.map(([k, t]) => `<span>${ic(k, 16)}${esc(t)}</span>`).join('')}</div></section>
  ${seg}
  <section class="sec" id="como-funciona" style="padding-top:20px"><div class="eyebrow">Como funciona</div><h2>Pronto para usar no mesmo dia</h2>
    <p class="lead">Sem implantação demorada nem consultoria: o próprio sistema guia os primeiros passos para o seu tipo de negócio.</p>
    <div class="passos">
      <div class="passo"><div class="n">1</div><h3>Traga seus dados</h3><p>Importe clientes e produtos de planilha, ou dê entrada pelo XML da nota do fornecedor — com código de barras e custo real.</p></div>
      <div class="passo"><div class="n">2</div><h3>Opere o dia a dia</h3><p>PDV, vendas, orçamentos, notas e cobranças. Cada lançamento atualiza estoque, caixa e cliente ao mesmo tempo.</p></div>
      <div class="passo"><div class="n">3</div><h3>Decida com números</h3><p>Painel do que fazer agora, caixa das próximas 12 semanas, DRE, curva ABC — e respostas em português para o que você perguntar.</p></div>
    </div></section>
  <section class="sec" id="recursos" style="padding-top:20px"><div class="eyebrow">Módulos</div><h2>Tudo o que a sua empresa precisa para crescer</h2>
    <p class="lead">Do primeiro orçamento ao relatório do contador — sem trocar de sistema quando o negócio crescer. Cada módulo mostra a partir de qual plano está liberado.</p>
    <div class="recursos">${recursos}</div></section>
  <section class="cinza" id="por-dentro"><div class="sec"><div class="eyebrow">O sistema por dentro</div><h2>Feito para o trabalho de verdade</h2>
    <p class="lead">Áreas no topo, telas limpas e o que importa primeiro. O painel diz o que fazer agora, o PDV atende o balcão com atalhos de teclado e o CRM mostra quem chamar hoje.</p>
    ${porDentro()}</div></section>
  <section class="sec" id="whatsapp"><div class="integra">
    <div><div class="eyebrow">${ICONE.zap} Integração WhatsApp</div><h2>Sua gestão também no WhatsApp</h2>
      <p class="lead" style="margin-bottom:28px">Uma porta a mais para o sistema, não um substituto: registre, consulte e acompanhe a empresa por mensagem — tudo cai no mesmo lugar.</p>
      <ul class="lista-z">
        <li><span class="ic">${ic('vendas', 17)}</span><span><b>Registros por texto, áudio ou foto</b><small>“Vendi 2 cortes pro João no Pix” vira venda, conta a receber e cliente cadastrado.</small></span></li>
        <li><span class="ic">${ic('relatorios', 17)}</span><span><b>Relatórios na hora</b><small>“Vendas da semana”, “quem me deve?”, “contas a pagar” — a resposta vem dos seus números.</small></span></li>
        <li><span class="ic">${ic('alerta', 17)}</span><span><b>Avisos que pedem ação</b><small>Nota rejeitada, orçamento aprovado, caixa com diferença. O resto fica no painel.</small></span></li>
        <li><span class="ic">${ic('receber', 17)}</span><span><b>Cobrança com Pix pronta</b><small>A mensagem e o QR Code do Pix saem prontos para o cliente.</small></span></li>
      </ul>
      <div class="nota-z">Opcional e incluído em todos os planos. Quem não usa WhatsApp tem o sistema completo no computador e no celular.</div></div>
    ${conversa(conversaMsgs)}
  </div></section>
  <section class="faixa-escura" id="para-quem"><div class="sec"><div class="eyebrow">Para quem é</div><h2>Feito para pequenas e médias empresas</h2>
    <p class="lead">Comércio, prestadores de serviço, beleza e MEI — do negócio de uma pessoa à empresa com equipe.</p>
    <div class="segs">${Object.entries(SEGMENTOS).map(([k, s]) => `<a class="seg" href="/para/${k}"><div class="ic">${ic(s.ic, 20)}</div><h3>${esc(s.nome)}</h3><p>${esc(s.lead.split('.')[0])}.</p><span class="mais">Ver como fica →</span></a>`).join('')}</div></div></section>
  <section class="sec" id="planos"><div class="eyebrow">Planos</div><h2>Um plano para cada momento da sua empresa</h2>
    <p class="lead">Cada plano tem tudo do anterior. Pague por Pix, boleto ou cartão: o sistema libera sozinho assim que o pagamento é confirmado — e você muda de plano quando quiser.</p>
    ${precos(ref, origem)}</section>
  <section class="sec" style="padding-top:0" aria-label="Segurança e confiança"><div class="confia">
    <div class="rec"><div class="ic">${ic('empresa', 20)}</div><h3>Seus dados protegidos</h3><p>Servidores no Brasil, dados sensíveis cifrados, login com senha e acesso por perfil. De acordo com a LGPD.</p></div>
    <div class="rec"><div class="ic">${ic('baixar', 20)}</div><h3>Seus dados são seus</h3><p>Exporte tudo em planilha quando quiser. Nada fica preso aqui.</p></div>
    <div class="rec"><div class="ic">${ic('historico', 20)}</div><h3>Histórico e desfazer</h3><p>Tudo o que foi lançado fica registrado, com quem fez e quando — e desfaz com um clique.</p></div>
    <div class="rec"><div class="ic">${ic('assinatura', 20)}</div><h3>Sem fidelidade</h3><p>Cancele quando quiser. Terminou o plano, sua conta continua para consulta.</p></div>
  </div></section>
  ${deps}
  <section class="sec faq" id="duvidas" style="padding-top:20px"><div class="eyebrow">Dúvidas</div><h2>Perguntas frequentes</h2>${faq}</section>
  <section class="sec" style="padding-top:0"><div class="final escuro"><h2>Coloque sua empresa no controle hoje</h2>
    <p class="lead">Escolha o plano, pague como preferir e o sistema libera na hora. Sem instalar nada, sem fidelidade.</p>
    <div class="botoes" style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap">${botao(`${origem}-fim`)}${process.env.DEMO_ABERTA === '1' ? '<a class="cta2" href="/demo">Ver a demonstração</a>' : ''}<a class="cta2" href="/planos">Comparar planos</a></div></div></section>
</main>
${rodape()}`;
}

const base = () => (process.env.APP_URL ?? '').replace(/\/$/, '');

export function paginaInicio({ ref = null, depoimentos = [] } = {}) {
  return moldura(`${NOME} — sistema de gestão completo: vendas, PDV, estoque, financeiro, notas e CRM`,
    `<style>${ESTILO}</style>${corpoDaPagina({ ref, depoimentos, origem: 'inicio',
      h1: 'Gestão completa para sua empresa <em>vender mais e decidir melhor.</em>',
      lead: 'Vendas, PDV, estoque, financeiro, notas fiscais, CRM e relatórios integrados num só sistema — no computador e no celular. E, quando for prático, também pelo WhatsApp.',
      conversaMsgs: CONVERSA_INICIO })}`, null, '',
    { indexar: true, url: `${base()}/`, descricao: 'Sistema de gestão para pequenas e médias empresas: vendas, PDV com maquininha, estoque, financeiro, notas fiscais, CRM e relatórios integrados — com gestão também pelo WhatsApp. Planos a partir de R$ 89,90/mês.' });
}

export function paginaSegmento(chave, { ref = null, depoimentos = [] } = {}) {
  const s = SEGMENTOS[chave];
  if (!s) return null;
  return moldura(`${NOME} ${s.titulo.toLowerCase()}`,
    `<style>${ESTILO}</style>${corpoDaPagina({ ref, depoimentos, origem: chave, segmento: s, h1: s.h1, lead: s.lead, conversaMsgs: s.conversa })}`, null, '',
    { indexar: true, url: `${base()}/para/${chave}`, descricao: `${s.lead} Planos a partir de ${reais(PLANOS[ORDEM[0]].mensal)}/mês.` });
}

/**
 * /comecar: o botão do site leva aqui. A conta nasce numa conversa rápida no
 * WhatsApp (três perguntas); depois, o login é com e-mail e senha. No
 * celular, "Abrir o WhatsApp"; no computador, o QR Code para escanear.
 */
export function paginaComecar({ link = null, qr = null, plano = null }) {
  const p = PLANOS[plano];
  const corpo = `${topo(null)}<main>
  ${link ? `<div class="comecar">
    <div>
      <div class="eyebrow">${p ? `Plano ${esc(p.nome)}` : 'Assinar o Zappy Core'}</div>
      <h1>Crie sua conta em um minuto</h1>
      <p style="font-size:17px;color:var(--meio);line-height:1.6;margin:0">A conta é criada numa conversa rápida no WhatsApp: três perguntas e pronto. Depois, você usa o sistema no computador e no celular, com e-mail e senha.${p ? ` O plano escolhido é o <b>${esc(p.nome)}</b> (${reais(p.mensal)}/mês); dá para trocar antes de pagar.` : ''}</p>
      <ol class="passos-c"><li><b>1</b>Toque em “Abrir o WhatsApp” (ou escaneie o código ao lado)</li><li><b>2</b>Envie a mensagem que aparece pronta e responda as três perguntas</li><li><b>3</b>Mande <i>planos</i>, pague pelo link (Pix, boleto ou cartão) — libera na hora — e mande <i>senha</i> para criar o seu login. Entre no sistema</li></ol>
      <a class="cta" href="${esc(link)}" rel="noopener">Abrir o WhatsApp</a>
      <div style="margin-top:14px;font-size:13.5px;color:var(--fraco)">Sem fidelidade. Ao continuar, você concorda com os <a href="/termos">termos de uso</a> e a <a href="/privacidade">política de privacidade</a>.</div>
    </div>
    ${qr ? `<div class="qr">${qr}<small>Escaneie com a câmera do celular</small></div>` : ''}
  </div>` : `<div class="comecar"><div><div class="eyebrow">Em breve</div><h1>Estamos abrindo as vagas</h1>
    <p style="font-size:17px;color:var(--meio);line-height:1.6">O ${esc(NOME)} está em fase final de testes. ${process.env.CONTATO_EMAIL ? `Quer ser avisado? Escreva para <a href="mailto:${esc(process.env.CONTATO_EMAIL)}">${esc(process.env.CONTATO_EMAIL)}</a>.` : 'Volte em alguns dias.'}</p></div></div>`}
</main>${rodape()}`;
  return moldura('Assinar o Zappy Core', `<style>${ESTILO}</style>${corpo}`);
}

/** robots.txt e sitemap.xml: o site de venda aberto aos buscadores; o resto, não. */
export function robots() {
  return `User-agent: *\nAllow: /$\nAllow: /para/\nAllow: /planos\nAllow: /termos\nAllow: /privacidade\nDisallow: /\nSitemap: ${base()}/sitemap.xml\n`;
}
export function sitemap(hoje) {
  const urls = ['/', '/planos', ...Object.keys(SEGMENTOS).map((k) => `/para/${k}`), '/termos', '/privacidade'];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${esc(base() + u)}</loc><lastmod>${hoje}</lastmod></url>`).join('\n')}\n</urlset>\n`;
}
