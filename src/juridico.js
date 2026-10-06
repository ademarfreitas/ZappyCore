/**
 * Termos de uso e política de privacidade.
 *
 * O texto descreve o que o sistema FAZ hoje — cada afirmação aqui tem que ser
 * verdade no código. Mudou o tratamento de dados, muda o texto E a VERSAO, e
 * todo mundo aceita de novo (o portão está em servidor.js).
 *
 * Os dados de quem responde pelo serviço vêm do ambiente, porque não são do
 * código: CONTROLADOR_NOME, CONTROLADOR_DOCUMENTO, CONTATO_EMAIL. Enquanto
 * faltarem, a página diz que é versão preliminar — não inventa um responsável.
 *
 * Não é parecer jurídico. É um ponto de partida fiel ao sistema, para revisar
 * com advogado antes de abrir para clientes.
 */
import { esc, moldura } from './html.js';
import { NOME } from './marca.js';

export const VERSAO_TERMOS = '2026-09-21';

const cfg = () => ({
  controlador: process.env.CONTROLADOR_NOME || null,
  documento: process.env.CONTROLADOR_DOCUMENTO || null,
  email: process.env.CONTATO_EMAIL || null,
  produto: process.env.PRODUTO_NOME || NOME,
  backupDias: Number(process.env.RETENCAO_BACKUP_DIAS || 7),
  logDias: Number(process.env.RETENCAO_LOG_DIAS || 30),
});

export const completo = () => { const c = cfg(); return !!(c.controlador && c.documento && c.email); };

function quem(c) {
  if (c.controlador) return `${esc(c.controlador)}${c.documento ? `, ${esc(c.documento)}` : ''}`;
  return '<mark>[responsável a definir]</mark>';
}
function contato(c) {
  const email = c.email ? `pelo e-mail <a href="mailto:${esc(c.email)}">${esc(c.email)}</a> ou ` : '';
  return `${email}pelo próprio WhatsApp do serviço, mandando <b>privacidade</b>`;
}

const ESTILO_DOC = `
.doc{max-width:760px;margin:0 auto;padding:28px 24px 64px}
.doc h1{font-size:24px;letter-spacing:-.02em;margin:0 0 4px}
.doc .ver{font-size:12.5px;color:#7A818A;margin-bottom:22px}
.doc h2{font-size:15.5px;margin:28px 0 8px}
.doc p,.doc li{font-size:14.5px;line-height:1.65;color:#2B3036}
.doc ul{padding-left:20px}
.doc table{width:100%;border-collapse:collapse;font-size:13.5px;margin:10px 0}
.doc th,.doc td{text-align:left;padding:8px 10px;border-bottom:1px solid #E7E9EC;vertical-align:top}
.doc th{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#7A818A}
.doc .resumo{background:#fff;border:1px solid #E2E5E9;border-radius:11px;padding:16px 20px;margin:12px 0 8px}
.doc mark{background:#FEF3C7;padding:0 3px;border-radius:3px}
.doc .prelim{background:#FEF7E6;border:1px solid #EBD9AE;color:#6B4E00;border-radius:10px;padding:12px 16px;font-size:13.5px;margin-bottom:18px}
.doc nav{font-size:13px;margin-bottom:18px}
`;

function pagina(titulo, corpo) {
  const c = cfg();
  const prelim = completo() ? '' : '<div class="prelim"><b>Versão preliminar.</b> Os dados de quem responde pelo serviço ainda não foram preenchidos. Este texto será completado antes da abertura para clientes.</div>';
  return moldura(titulo, `<style>${ESTILO_DOC}</style><main class="doc">
    <nav><a href="/termos">Termos de uso</a> · <a href="/privacidade">Política de privacidade</a></nav>
    ${prelim}${corpo(c)}</main>`);
}

export function paginaTermos() {
  return pagina('Termos de uso', (c) => `
<h1>Termos de uso</h1>
<div class="ver">Versão ${VERSAO_TERMOS}</div>

<div class="resumo"><b>Em poucas palavras:</b> você registra pelo WhatsApp as vendas, gastos e recebimentos do seu negócio, e o serviço organiza isso em relatórios e num painel. Os números são os que você informa. Isto não é contabilidade nem orientação fiscal. Você pode apagar tudo a qualquer momento mandando <b>apagar meus dados</b>.</div>

<h2>1. Quem oferece o serviço</h2>
<p>${esc(c.produto[0].toUpperCase() + c.produto.slice(1))} é oferecido por ${quem(c)}. Fale com a gente ${contato(c)}.</p>

<h2>2. O que o serviço faz</h2>
<p>Você manda mensagens como <i>"vendi 500 pro João"</i> ou <i>"paguei 120 de material"</i>. O serviço entende a frase, registra o lançamento e devolve relatórios, avisos e um painel web com projeção de caixa, contas a receber e a pagar, inadimplentes e estoque.</p>
<p>O serviço <b>não</b> substitui contador, não emite nota fiscal, não faz declaração de imposto e não movimenta dinheiro. O acompanhamento do limite do MEI e as projeções são estimativas feitas com os números que você registrou — não são garantia nem orientação fiscal.</p>

<h2>3. Quem pode usar</h2>
<p>Pessoas maiores de 18 anos, para organizar o próprio negócio ou atividade. Você responde pela veracidade do que registra.</p>

<h2>4. Seu acesso</h2>
<p>O número de WhatsApp é a sua chave. Quem tiver acesso ao seu WhatsApp consegue lançar e pedir o link do painel — proteja o aparelho. O link do painel abre uma única vez, vale 10 minutos e é pessoal: não repasse. A sessão no navegador dura 7 dias; você pode encerrar em todos os aparelhos pelo próprio painel.</p>

<h2>5. Nomes de clientes e fornecedores</h2>
<p>Quando você registra o nome de um cliente ou fornecedor, esse dado é seu: você decide o que registra e deve ter motivo legítimo para isso (por exemplo, controlar quem te deve). Nós guardamos esses nomes só para prestar o serviço a você, e nunca os usamos para outra finalidade nem os mostramos a outro usuário.</p>

<h2>6. Uso aceitável</h2>
<p>Não use o serviço para registrar atividade ilegal, para enviar conteúdo ofensivo ou para sobrecarregar o sistema. Há um limite de mensagens por dia por número, para proteger o serviço de abuso.</p>

<h2>7. Planos e preço</h2>
<p>Há quatro planos — Essencial, Empresa+, Empresa+ PDV e Empresa+ CRM —, descritos com preço e recursos em <a href="/planos">/planos</a>. Não há teste grátis: a conta nova fica <b>somente leitura</b> até o primeiro pagamento ser confirmado, e então libera os recursos do plano contratado. Vencido o plano contratado, a conta volta a ficar <b>somente leitura</b>: você continua vendo o painel e os relatórios e pode exportar ou apagar seus dados, mas lançamentos novos dependem de um plano ativo.</p>
<p>Mudar de plano muda os <b>recursos</b> disponíveis, nunca os seus <b>dados</b>: nenhum lançamento é apagado ao trocar de plano ou quando um plano vence, e exportar ou apagar os seus dados vale em qualquer plano.</p>
<p>Durante o período de testes do serviço nenhum plano é cobrado. Antes de começar qualquer cobrança avisaremos com pelo menos 30 dias de antecedência, e você poderá sair e apagar seus dados antes dela começar.</p>

<h2>8. Disponibilidade e responsabilidade</h2>
<p>Trabalhamos para o serviço funcionar sempre, mas ele pode ficar fora do ar por manutenção ou falha de terceiros (WhatsApp, provedores de nuvem). As decisões que você toma com base nos relatórios são suas. Nada nestes termos afasta os direitos que a lei garante a você.</p>

<h2>9. Encerramento</h2>
<p>Você pode encerrar quando quiser mandando <b>apagar meus dados</b>. Podemos encerrar contas que violem estes termos, avisando pelo WhatsApp e dando a você a chance de exportar seus dados antes.</p>

<h2>10. Mudanças nestes termos</h2>
<p>Se estes termos mudarem, avisaremos pelo WhatsApp e pediremos um novo aceite antes de você continuar lançando.</p>

<h2>11. Lei aplicável</h2>
<p>Valem as leis do Brasil, incluindo a Lei Geral de Proteção de Dados (Lei nº 13.709/2018). Fica eleito o foro do seu domicílio.</p>
`);
}

export function paginaPrivacidade() {
  return pagina('Política de privacidade', (c) => `
<h1>Política de privacidade</h1>
<div class="ver">Versão ${VERSAO_TERMOS}</div>

<div class="resumo"><b>Em poucas palavras:</b> guardamos o que você lança e o mínimo para o serviço funcionar. Não guardamos o texto das suas mensagens, não vendemos dados, não usamos para publicidade e não mostramos nada seu a outra pessoa. Você pode baixar tudo (<b>exportar meus dados</b>) ou apagar tudo (<b>apagar meus dados</b>) pelo WhatsApp.</div>

<h2>1. Quem é o responsável</h2>
<p>O controlador dos seus dados é ${quem(c)}. Canal de contato para qualquer pedido sobre seus dados: ${contato(c)}. Respondemos em até 15 dias.</p>

<h2>2. Que dados tratamos, e para quê</h2>
<table>
<tr><th>Dado</th><th>Para quê</th><th>Base legal (LGPD)</th></tr>
<tr><td>Número de WhatsApp, nome que você informou</td><td>identificar sua conta e responder você</td><td>execução de contrato (art. 7º, V)</td></tr>
<tr><td>Nome e tipo do negócio, se é MEI</td><td>organizar os relatórios e acompanhar o limite do MEI</td><td>execução de contrato</td></tr>
<tr><td>Vendas, gastos, recebimentos, valores, datas, categorias, parcelas, saldo de caixa informado</td><td>o serviço em si: relatórios, painel, projeções, avisos</td><td>execução de contrato</td></tr>
<tr><td>A mensagem que gerou cada lançamento e como o sistema a entendeu</td><td>histórico: conferir, corrigir e desfazer o que foi registrado</td><td>execução de contrato — mensagem guardada <b>cifrada</b> e apagada em 90 dias; o registro estruturado fica</td></tr>
<tr><td>Descrição do gasto (ex.: "aluguel")</td><td>mostrar o que é cada conta a pagar</td><td>execução de contrato — guardada <b>cifrada</b></td></tr>
<tr><td>Nomes de clientes e fornecedores que você registra</td><td>controlar quem te deve e a quem você deve</td><td>você é o controlador desses dados; nós tratamos em seu nome</td></tr>
<tr><td>Produtos, preços, custos e estoque</td><td>controle de estoque e margem</td><td>execução de contrato</td></tr>
<tr><td>Áudios, fotos e PDFs que você manda (nota, boleto, comprovante, fatura)</td><td>transformar em lançamento: o áudio vira texto, o documento vira valor, data e tipo</td><td>execução de contrato — <b>lidos e descartados na hora, nunca guardados</b></td></tr>
<tr><td>Quantas fotos e áudios você mandou no mês</td><td>cota do plano e custo do serviço</td><td>execução de contrato — só a contagem, nenhum conteúdo</td></tr>
<tr><td>Aceite destes termos (data e versão)</td><td>comprovar o aceite</td><td>cumprimento de obrigação legal (art. 7º, II)</td></tr>
<tr><td>Registro técnico de acesso ao painel (tipo de aparelho, data)</td><td>segurança da sua conta</td><td>legítimo interesse (art. 7º, IX)</td></tr>
</table>
<p><b>O que não guardamos:</b> conversa que não vira lançamento (perguntas, agradecimentos), fotos, áudios e documentos (lidos na hora e descartados). A mensagem que gera um lançamento fica cifrada por até 90 dias, para você poder conferir e desfazer no histórico. Os registros técnicos do servidor não trazem o conteúdo das mensagens e mostram só os 4 últimos dígitos do número.</p>

<h2>3. Com quem compartilhamos</h2>
<p>Só com os fornecedores sem os quais o serviço não funciona, que tratam os dados em nosso nome:</p>
<table>
<tr><th>Fornecedor</th><th>O que faz</th><th>Onde</th></tr>
<tr><td>Meta (WhatsApp Business Platform)</td><td>transporta as mensagens entre você e o serviço</td><td>infraestrutura global da Meta</td></tr>
<tr><td>Google Cloud</td><td>roda o servidor do serviço</td><td>São Paulo, Brasil</td></tr>
<tr><td>Neon</td><td>banco de dados</td><td>São Paulo, Brasil (infraestrutura AWS)</td></tr>
<tr><td>Anthropic (Claude)</td><td>lê as fotos e PDFs que você manda (nota, boleto, comprovante, fatura)</td><td>Estados Unidos</td></tr>
<tr><td>Groq</td><td>transforma em texto os áudios que você manda</td><td>Estados Unidos</td></tr>
</table>
<p>Esses fornecedores têm sede fora do Brasil; o tratamento segue os contratos e salvaguardas de cada um (LGPD, art. 33). <b>Mensagens escritas não passam por inteligência artificial de terceiros</b>: o próprio sistema interpreta as frases. <b>Só o que você manda como áudio, foto ou PDF</b> vai para a Anthropic ou para a Groq, e só para ser lido — o arquivo não fica guardado aqui, e pelos termos comerciais desses fornecedores não é usado para treinar modelos. Do documento, guardamos só o lançamento: valor, data, tipo, fornecedor ou cliente e a descrição curta (cifrada). Número de cartão, CPF, chave Pix e código de barras não são lidos para o sistema nem guardados. Não quer que um arquivo passe por eles? Escreva o lançamento em vez de mandar a foto ou o áudio.</p>
<p>Não vendemos, não alugamos e não usamos seus dados para publicidade. Só entregamos dados a autoridades quando a lei obrigar.</p>

<h2>4. Por quanto tempo</h2>
<ul>
<li>Enquanto sua conta existir.</li>
<li>Ao mandar <b>apagar meus dados</b>, tudo é apagado do banco na hora. As cópias de segurança automáticas do provedor se renovam e somem em até ${c.backupDias} dias.</li>
<li>Registros técnicos do servidor (sem conteúdo): até ${c.logDias} dias.</li>
<li>O registro de que você pediu a exclusão (data e os 4 últimos dígitos do número, sem nenhum dado financeiro) é mantido como prova de que o pedido foi atendido.</li>
</ul>

<h2>5. Seus direitos</h2>
<p>A LGPD (art. 18) garante que você pode, a qualquer momento:</p>
<ul>
<li><b>saber e acessar</b> o que temos — mande <b>exportar meus dados</b> e receba um arquivo com tudo;</li>
<li><b>corrigir</b> dados — lançando de novo ou falando com a gente;</li>
<li><b>apagar</b> tudo — mande <b>apagar meus dados</b>;</li>
<li><b>levar seus dados</b> para outro serviço (portabilidade) — o arquivo exportado serve para isso;</li>
<li><b>saber com quem compartilhamos</b> — está na seção 3;</li>
<li><b>reclamar à ANPD</b> (Autoridade Nacional de Proteção de Dados) em <a href="https://www.gov.br/anpd">gov.br/anpd</a>.</li>
</ul>

<h2>6. Segurança</h2>
<p>Toda comunicação é cifrada (HTTPS/TLS). O painel abre só por link de uso único que expira em 10 minutos. A descrição dos gastos é guardada cifrada. Os dados de cada conta ficam separados e o sistema é testado contra vazamento entre contas. O acesso administrativo ao banco é restrito.</p>
<p>Se acontecer um incidente de segurança que possa causar risco ou dano relevante a você, avisaremos você e a ANPD em até 3 dias úteis (Resolução CD/ANPD nº 15/2024).</p>

<h2>7. Menores de idade</h2>
<p>O serviço é para maiores de 18 anos.</p>

<h2>8. Mudanças nesta política</h2>
<p>Se esta política mudar, avisaremos pelo WhatsApp e pediremos um novo aceite antes de você continuar lançando.</p>
`);
}

/** Texto do pedido de aceite no WhatsApp. */
export function textoDoAceite(base, jaTinhaConta = false) {
  const intro = jaTinhaConta
    ? 'Antes de continuar: preciso do seu aceite nos termos de uso e na política de privacidade.'
    : 'Antes de começar: para guardar os seus lançamentos eu preciso do seu aceite nos termos de uso e na política de privacidade.';
  return `${intro}\n\n` +
    'Em resumo: guardo só o que você lança, não guardo o texto das mensagens, não vendo nem compartilho seus dados para publicidade, e você pode apagar tudo quando quiser mandando _apagar meus dados_.\n\n' +
    `Termos: ${base}/termos\nPrivacidade: ${base}/privacidade`;
}

export const BOTOES_ACEITE = [
  { id: 'termos_aceito', titulo: 'Aceito' },
  { id: 'termos_recuso', titulo: 'Agora não' },
];
