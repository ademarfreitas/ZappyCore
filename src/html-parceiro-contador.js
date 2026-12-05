/**
 * Landing page do Programa Parceiro Contábil.
 * Servida em GET /parceiro/contador (pública, sem login).
 * Usa o mesmo sistema de design do painel (html.js) para consistência visual.
 */
import { logotipo } from './marca.js';

export function paginaParceiroContador({ nonce }) {
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Zappy Core para Contadores | Programa Parceiro</title>
<meta name="description" content="Seus clientes organizados, seu trabalho mais fácil. ERP que opera pelo WhatsApp com pacote contábil automático.">
<style nonce="${nonce}">
/* Mesmas variáveis do painel (html.js) — qualquer mudança aqui deve ser espelhada lá */
:root{
  --fundo:#F4F6F9;--papel:#fff;--suave:#F8FAFC;
  --tinta:#0F1B2D;--meio:#475467;--fraco:#667085;--apagado:#A6B0BF;
  --borda:#E4E7EC;--linha:#EEF0F4;
  --realce:#EEF3FB;
  --marinho:#12263F;--marinho-2:#1D3A5F;--marinho-3:#2E5584;
  --menta:#3FD39B;
  --entra:#0F7A57;--entra-forte:#0B5C42;--entra-fundo:#EEF7F3;
  --sai:#2A78D6;--barro:#C2410C;--barro-fundo:#FDF1EB;--ambar:#946200;--ambar-fundo:#FEF7E6;
  --r:10px;--r-g:14px;
  --sombra:0 1px 2px rgba(16,24,40,.04);
  --largura:1180px;--rua:24px;
}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Inter,system-ui,-apple-system,'Segoe UI',sans-serif;color:var(--tinta);background:var(--fundo);line-height:1.6;font-size:14px;-webkit-font-smoothing:antialiased;font-feature-settings:'cv11' 1,'ss01' 1}
a{color:var(--marinho-3);text-decoration:none}
a:hover{color:var(--marinho-2)}
:focus-visible{outline:2px solid var(--marinho-3);outline-offset:2px;border-radius:4px}

/* Marca reutilizada do painel */
.marca-barra{background:var(--marinho);padding:16px 0}
.marca-barra .env{display:flex;justify-content:space-between;align-items:center}
.marca-barra a{color:rgba(255,255,255,.85);font-size:13px;font-weight:500}
.marca-barra a:hover{color:#fff}

.env{max-width:var(--largura);margin:0 auto;padding:0 var(--rua)}

/* Hero — fundo suave do painel, não areia */
.hero{background:var(--suave);border-bottom:1px solid var(--borda);padding:72px 0;text-align:center}
.hero h2{font-size:clamp(26px,3.8vw,40px);font-weight:700;line-height:1.15;margin-bottom:14px;color:var(--tinta);letter-spacing:-.02em}
.hero p{font-size:17px;color:var(--meio);max-width:580px;margin:0 auto 28px;line-height:1.55}
.bt{display:inline-block;background:var(--marinho);color:#fff;padding:14px 32px;border-radius:var(--r);font-weight:600;font-size:15px;text-decoration:none;transition:background .15s}
.bt:hover{background:var(--marinho-2);color:#fff}

/* Seções — mesmo espaçamento e tipografia do painel */
.secao{padding:56px 0}
.secao.alt{background:var(--suave);border-top:1px solid var(--borda);border-bottom:1px solid var(--borda)}
.secao h3{font-size:22px;font-weight:700;margin-bottom:20px;color:var(--tinta);letter-spacing:-.015em}

/* Cards — mesma classe .cx do painel */
.grade{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px}
.cx{background:var(--papel);border:1px solid var(--borda);border-radius:var(--r-g);padding:22px 24px;box-shadow:var(--sombra)}
.cx h4{font-size:15px;font-weight:600;margin-bottom:6px;color:var(--tinta)}
.cx p{font-size:13.5px;color:var(--meio);line-height:1.55}

/* Números de destaque */
.numeros{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:16px;text-align:center;margin:32px 0}
.numero strong{display:block;font-size:32px;font-weight:700;color:var(--marinho);font-variant-numeric:tabular-nums lining-nums;letter-spacing:-.02em}
.numero span{font-size:13px;color:var(--fraco);margin-top:2px;display:block}

/* Passos numerados */
.passo{display:flex;gap:16px;align-items:flex-start;margin-bottom:20px}
.passo-n{flex-shrink:0;width:32px;height:32px;background:var(--marinho);color:#fff;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px}
.passo-texto h4{font-size:15px;font-weight:600;margin-bottom:3px;color:var(--tinta)}
.passo-texto p{font-size:13.5px;color:var(--meio);line-height:1.5}

/* FAQ — detalhes nativos, estilo limpo */
.faq{margin-top:32px}
.faq details{border-bottom:1px solid var(--linha);padding:14px 0}
.faq summary{font-weight:600;cursor:pointer;font-size:14px;list-style:none;display:flex;justify-content:space-between;color:var(--tinta)}
.faq summary::after{content:'+';font-weight:700;color:var(--marinho-3);font-size:16px}
.faq details[open] summary::after{content:'−'}
.faq p{margin-top:8px;font-size:13.5px;color:var(--meio);line-height:1.55}

/* CTA final — marinho do painel, não verde */
.cta-final{background:var(--marinho);color:#fff;padding:56px 0;text-align:center}
.cta-final h3{color:#fff;margin-bottom:10px;font-size:22px;font-weight:700}
.cta-final p{color:rgba(255,255,255,.75);margin-bottom:24px;font-size:16px}
.cta-final .bt{background:#fff;color:var(--marinho)}
.cta-final .bt:hover{background:var(--suave);color:var(--marinho)}

footer{padding:28px 0;text-align:center;font-size:12.5px;color:var(--fraco);border-top:1px solid var(--borda)}
footer a{color:var(--fraco)}
footer a:hover{color:var(--marinho-3)}

@media(max-width:600px){.hero{padding:44px 0}.secao{padding:36px 0}.grade{grid-template-columns:1fr}}
</style></head><body>

<header class="marca-barra"><div class="env">
  ${logotipo({ tamanho: 26, fundo: false })}
  <a href="/demo">Ver demonstração</a>
</div></header>

<section class="hero"><div class="env">
  <h2>Seus clientes organizados.<br>Seu trabalho mais fácil.</h2>
  <p>O ERP que seus clientes <strong>realmente usam</strong> porque opera pelo WhatsApp. Dados organizados, conciliados e prontos para o fechamento contábil — todo mês, sem cobrar documento.</p>
  <a class="bt" href="#cadastro">Quero ser parceiro</a>
</div></section>

<section class="secao"><div class="env">
  <h3>O problema que resolvemos para você</h3>
  <div class="grade">
    <div class="cx"><h4>Foto de recibo no WhatsApp</h4><p>Cliente manda comprovante por foto. Você perde horas decifrando e lançando manualmente. Com o Zappy, ele lança mandando mensagem — e o dado chega organizado.</p></div>
    <div class="cx"><h4>Planilha desatualizada</h4><p>A planilha nunca bate com o extrato. O Zappy concilia OFX automaticamente com scoring de confiança. O extrato já vem reconciliado no pacote mensal.</p></div>
    <div class="cx"><h4>Cobrando documentos</h4><p>Dias perdidos cobrando nota fiscal, extrato, comprovante. O pacote contábil do Zappy fica pronto dia 5 automaticamente. Sem cobrança, sem atraso.</p></div>
  </div>
</div></section>

<section class="secao alt"><div class="env">
  <h3>O que o escritório parceiro recebe</h3>
  <div class="numeros">
    <div class="numero"><strong>10</strong><span>Empresas grátis</span></div>
    <div class="numero"><strong>R$ 0</strong><span>Taxa de adesão</span></div>
    <div class="numero"><strong>Dia 5</strong><span>Pacote automático</span></div>
    <div class="numero"><strong>2 min</strong><span>Vínculo por cliente</span></div>
  </div>
  <div class="grade">
    <div class="cx"><h4>Ambiente do contador</h4><p>Login individual com TOTP obrigatório. Painel consolidado de todos os clientes vinculados. Acesso somente leitura — segurança garantida.</p></div>
    <div class="cx"><h4>Pacote mensal automático</h4><p>Excel + XMLs fiscais + livro-caixa + lançamentos contábeis mapeados. Pronto para importar no Domínio, Contmatic, Alterdata ou qualquer software.</p></div>
    <div class="cx"><h4>Mapa contábil personalizável</h4><p>Mapeie uma vez por cliente e o sistema lembra nas próximas vezes. Plano de contas referencial brasileiro incluso.</p></div>
    <div class="cx"><h4>Suporte prioritário</h4><p>Canal direto via WhatsApp com a equipe de produto. Treinamento inicial de 30 minutos. Grupo exclusivo de parceiros.</p></div>
  </div>
</div></section>

<section class="secao"><div class="env">
  <h3>Como funciona</h3>
  <div class="passo"><div class="passo-n">1</div><div class="passo-texto"><h4>Cadastre-se como parceiro</h4><p>Acesse o formulário abaixo e crie sua conta profissional. Você recebe um link de ativação por e-mail em até 5 minutos.</p></div></div>
  <div class="passo"><div class="passo-n">2</div><div class="passo-texto"><h4>Vincule seus clientes</h4><p>No painel do escritório, gere um link de convite para cada cliente. Ele acessa, faz login no Zappy e autoriza o vínculo em 2 cliques.</p></div></div>
  <div class="passo"><div class="passo-n">3</div><div class="passo-texto"><h4>Baixe o pacote mensal</h4><p>Todo dia 5, o pacote do mês anterior fica disponível automaticamente. ZIP com tudo pronto para importação no seu software contábil.</p></div></div>
  <div class="passo"><div class="passo-n">4</div><div class="passo-texto"><h4>Indique e cresça</h4><p>Seu link de indicação rastreia conversões. Cada empresa que entra pelo seu link conta no seu painel. Até 10 empresas são gratuitas.</p></div></div>
</div></section>

<section class="secao alt"><div class="env">
  <h3>Por que seus clientes vão usar de verdade</h3>
  <div class="grade">
    <div class="cx"><h4>WhatsApp operacional</h4><p>Lança vendas, despesas e recebimentos mandando mensagem. Não precisa abrir computador nem app separado.</p></div>
    <div class="cx"><h4>Perguntas inteligentes</h4><p>"Quanto vendi esse mês?" responde em segundos. Seu cliente para de ligar perguntando saldo.</p></div>
    <div class="cx"><h4>DRE gerencial</h4><p>EBITDA, margem de contribuição, orçamento × realizado. Você entrega valor estratégico, não só obrigação fiscal.</p></div>
    <div class="cx"><h4>NF-e integrada</h4><p>NFC-e/NFS-e emitida dentro do sistema. XMLs fiscais já no pacote mensal, sem busca manual.</p></div>
  </div>
</div></section>

<section class="secao"><div class="env">
  <h3>Perguntas frequentes</h3>
  <div class="faq">
    <details><summary>Meus clientes precisam trocar de sistema?</summary><p>Não necessariamente. Mas se eles reclamam da complexidade do ERP atual, o Zappy é a alternativa. Se não usam nada, melhor ainda: começam organizados desde o início.</p></details>
    <details><summary>Tenho acesso aos dados financeiros dos meus clientes?</summary><p>Sim, em modo somente leitura. Você vê tudo que o cliente lança, mas não altera nada. Segurança garantida por tokens selados e isolamento por empresa.</p></details>
    <details><summary>E se meu cliente cancelar o plano Zappy?</summary><p>O vínculo é desativado automaticamente. Os dados históricos ficam disponíveis por 90 dias para exportação.</p></details>
    <details><summary>Existe comissão por indicação?</summary><p>O programa é gratuito e sem comissão. Acreditamos que o valor está na facilidade do seu trabalho. Se quiser um modelo com revenue share, fale conosco.</p></details>
    <details><summary>Funciona para Simples Nacional e MEI?</summary><p>Sim. O pacote inclui apuração do DAS estimado, classificação de receitas por natureza, e relatório MEI quando aplicável.</p></details>
    <details><summary>Quantas empresas posso vincular gratuitamente?</summary><p>Até 10 empresas por escritório parceiro. A partir da 11ª, R$ 19,90/mês por empresa adicional. Sem contrato, sem fidelidade.</p></details>
  </div>
</div></section>

<section class="cta-final" id="cadastro"><div class="env">
  <h3>Comece agora — é grátis</h3>
  <p>Sem contrato, sem taxa de adesão, sem fidelidade. Cadastre-se e vincule seu primeiro cliente em menos de 5 minutos.</p>
  <a class="bt" href="/escritorio/cadastro">Cadastrar meu escritório</a>
</div></section>

<footer><div class="env">Zappy Core © 2026 · <a href="/termos">Termos de uso</a> · <a href="/privacidade">Privacidade</a></div></footer>
</body></html>`;
}