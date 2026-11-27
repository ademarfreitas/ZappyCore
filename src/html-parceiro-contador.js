/**
 * Landing page do Programa Parceiro Contábil.
 * Servida em GET /parceiro/contador (pública, sem login).
 * Link de indicação: /parceiro/r/<codigo> → redireciona para /demo com tracking.
 */
import { esc } from './html.js';

export function paginaParceiroContador({ nonce }) {
 return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Zappy Core para Contadores | Programa Parceiro</title>
<meta name="description" content="Seus clientes organizados, seu trabalho mais fácil. ERP que opera pelo WhatsApp com pacote contábil automático.">
<style>
:root{--marinho:#0B5C42;--marinho-2:#147A5A;--marinho-3:#1A9E74;--areia:#F5F0E8;--barro:#A8380A;--texto:#1C1F26;--cinza:#6C737B;--branco:#fff;--rua:24px;--largura:960px}
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:'Inter',system-ui,sans-serif;color:var(--texto);background:var(--branco);line-height:1.6;font-size:16px}
.env{max-width:var(--largura);margin:0 auto;padding:0 var(--rua)}
header{background:var(--marinho);color:var(--branco);padding:20px 0}
header .env{display:flex;justify-content:space-between;align-items:center}
header h1{font-size:20px;font-weight:700;letter-spacing:-0.3px}
header a{color:var(--branco);text-decoration:none;font-size:14px;opacity:.85}
header a:hover{opacity:1}
.hero{background:var(--areia);padding:80px 0;text-align:center}
.hero h2{font-size:clamp(28px,4vw,42px);font-weight:800;line-height:1.15;margin-bottom:16px;color:var(--marinho)}
.hero p{font-size:18px;color:var(--cinza);max-width:600px;margin:0 auto 32px}
.hero .bt{display:inline-block;background:var(--marinho);color:var(--branco);padding:16px 36px;border-radius:8px;font-weight:600;font-size:17px;text-decoration:none;transition:background .2s}
.hero .bt:hover{background:var(--marinho-2)}
.secao{padding:64px 0}
.secao h3{font-size:24px;font-weight:700;margin-bottom:24px;color:var(--marinho)}
.grade{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:24px}
.card{background:var(--areia);border-radius:12px;padding:28px 24px}
.card h4{font-size:17px;font-weight:700;margin-bottom:8px;color:var(--marinho)}
.card p{font-size:14.5px;color:var(--cinza);line-height:1.55}
.numeros{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:20px;text-align:center;margin:40px 0}
.numero strong{display:block;font-size:36px;font-weight:800;color:var(--marinho)}
.numero span{font-size:14px;color:var(--cinza)}
.passo{display:flex;gap:20px;align-items:flex-start;margin-bottom:24px}
.passo-n{flex-shrink:0;width:36px;height:36px;background:var(--marinho);color:var(--branco);border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:15px}
.passo-texto h4{font-size:16px;font-weight:700;margin-bottom:4px}
.passo-texto p{font-size:14.5px;color:var(--cinza)}
.faq{margin-top:40px}
.faq details{border-bottom:1px solid #E5E7EB;padding:16px 0}
.faq summary{font-weight:600;cursor:pointer;font-size:15px;list-style:none;display:flex;justify-content:space-between}
.faq summary::after{content:'+';font-weight:700;color:var(--marinho)}
.faq details[open] summary::after{content:'−'}
.faq p{margin-top:8px;font-size:14.5px;color:var(--cinza);line-height:1.55}
.cta-final{background:var(--marinho);color:var(--branco);padding:64px 0;text-align:center;border-radius:0}
.cta-final h3{color:var(--branco);margin-bottom:12px}
.cta-final p{color:rgba(255,255,255,.8);margin-bottom:28px;font-size:17px}
.cta-final .bt{background:var(--branco);color:var(--marinho);padding:16px 36px;border-radius:8px;font-weight:700;font-size:17px;text-decoration:none;display:inline-block}
footer{padding:32px 0;text-align:center;font-size:13px;color:var(--cinza);border-top:1px solid #E5E7EB}
@media(max-width:600px){.hero{padding:48px 0}.secao{padding:40px 0}.grade{grid-template-columns:1fr}}
</style></head><body>
<header><div class="env"><h1>Zappy Core</h1><a href="/demo">Ver demonstração</a></div></header>

<section class="hero"><div class="env">
<h2>Seus clientes organizados.<br>Seu trabalho mais fácil.</h2>
<p>O ERP que seus clientes <strong>realmente usam</strong> porque opera pelo WhatsApp. Dados organizados, conciliados e prontos para o fechamento contábil — todo mês, sem cobrar documento.</p>
<a class="bt" href="#cadastro">Quero ser parceiro</a>
</div></section>

<section class="secao"><div class="env">
<h3>O problema que resolvemos para você</h3>
<div class="grade">
<div class="card"><h4>📸 Foto de recibo no WhatsApp</h4><p>Cliente manda comprovante por foto. Você perde horas decifrando e lançando manualmente. Com o Zappy, ele lança mandando mensagem — e o dado chega organizado.</p></div>
<div class="card"><h4>📋 Planilha desatualizada</h4><p>A planilha nunca bate com o extrato. O Zappy concilia OFX automaticamente com scoring de confiança. O extrato já vem reconciliado no pacote mensal.</p></div>
<div class="card"><h4>⏰ Cobrando documentos</h4><p>Dias perdidos cobrando nota fiscal, extrato, comprovante. O pacote contábil do Zappy fica pronto dia 5 automaticamente. Sem cobrança, sem atraso.</p></div>
</div>
</div></section>

<section class="secao" style="background:var(--areia)"><div class="env">
<h3>O que o escritório parceiro recebe</h3>
<div class="numeros">
<div class="numero"><strong>10</strong><span>Empresas grátis</span></div>
<div class="numero"><strong>R$ 0</strong><span>Taxa de adesão</span></div>
<div class="numero"><strong>Dia 5</strong><span>Pacote automático</span></div>
<div class="numero"><strong>2 min</strong><span>Vínculo por cliente</span></div>
</div>
<div class="grade">
<div class="card"><h4>🔐 Ambiente do contador</h4><p>Login individual com TOTP obrigatório. Painel consolidado de todos os clientes vinculados. Acesso somente leitura — segurança garantida.</p></div>
<div class="card"><h4>📦 Pacote mensal automático</h4><p>Excel + XMLs fiscais + livro-caixa + lançamentos contábeis mapeados. Pronto para importar no Domínio, Contmatic, Alterdata ou qualquer software.</p></div>
<div class="card"><h4>🗺️ Mapa contábil personalizável</h4><p>Mapeie uma vez por cliente e o sistema lembra nas próximas vezes. Plano de contas referencial brasileiro incluso.</p></div>
<div class="card"><h4>💬 Suporte prioritário</h4><p>Canal direto via WhatsApp com a equipe de produto. Treinamento inicial de 30 minutos. Grupo exclusivo de parceiros.</p></div>
</div>
</div></section>

<section class="secao"><div class="env">
<h3>Como funciona</h3>
<div class="passo"><div class="passo-n">1</div><div class="passo-texto"><h4>Cadastre-se como parceiro</h4><p>Acesse o formulário abaixo e crie sua conta profissional. Você recebe um link de ativação por e-mail em até 5 minutos.</p></div></div>
<div class="passo"><div class="passo-n">2</div><div class="passo-texto"><h4>Vincule seus clientes</h4><p>No painel do escritório, gere um link de convite para cada cliente. Ele acessa, faz login no Zappy e autoriza o vínculo em 2 cliques.</p></div></div>
<div class="passo"><div class="passo-n">3</div><div class="passo-texto"><h4>Baixe o pacote mensal</h4><p>Todo dia 5, o pacote do mês anterior fica disponível automaticamente. ZIP com tudo pronto para importação no seu software contábil.</p></div></div>
<div class="passo"><div class="passo-n">4</div><div class="passo-texto"><h4>Indique e cresça</h4><p>Seu link de indicação rastreia conversões. Cada empresa que entra pelo seu link conta no seu painel. Até 10 empresas são gratuitas.</p></div></div>
</div></section>

<section class="secao" style="background:var(--areia)"><div class="env">
<h3>Por que seus clientes vão usar de verdade</h3>
<div class="grade">
<div class="card"><h4>WhatsApp operacional</h4><p>Lança vendas, despesas e recebimentos mandando mensagem. Não precisa abrir computador nem app separado.</p></div>
<div class="card"><h4>Perguntas inteligentes</h4><p>"Quanto vendi esse mês?" responde em segundos. Seu cliente para de ligar perguntando saldo.</p></div>
<div class="card"><h4>DRE gerencial</h4><p>EBITDA, margem de contribuição, orçamento × realizado. Você entrega valor estratégico, não só obrigação fiscal.</p></div>
<div class="card"><h4>NF-e integrada</h4><p>NFC-e/NFS-e emitida dentro do sistema. XMLs fiscais já no pacote mensal, sem busca manual.</p></div>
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

<footer><div class="env">Zappy Core © 2026 · <a href="/termos" style="color:var(--cinza)">Termos de uso</a> · <a href="/privacidade" style="color:var(--cinza)">Privacidade</a></div></footer>
</body></html>`;
}