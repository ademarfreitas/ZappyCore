/**
 * De frase para registro.
 *
 * Determinístico primeiro, modelo como exceção — é a decisão de custo da seção
 * 9 do PRODUTO.md. Aqui não há IA: o que este arquivo não entender sai com
 * `intencao: 'desconhecido'` e vira pergunta, nunca chute.
 *
 * Função pura, sem banco e sem rede.
 */
import {
  achaValor, achaQuantidade, achaParcelas, achaDiaDeVencimento,
  parcelasPedidas, MAX_PARCELAS, MAX_PARCELAS_VENDA, VALOR_MAXIMO,
} from './numero.js';
import { ehPergunta, qualPergunta } from './perguntas.js';
import { TIPOS_DE_GESTAO } from './perguntas-gestao.js';
import { qualCenario } from './cenario.js';
import { hoje as hojeNoBrasil } from './data.js';

/**
 * Valor que não dá para registrar. Devolve o motivo em português — o usuário
 * precisa saber o que aconteceu, não receber "erro ao registrar".
 */
function recusaDoValor(valor) {
  if (valor === null) return null;
  if (valor < 0) return 'Não dá para registrar valor negativo. Se foi devolução, me diga assim: _devolvi 100 pro Carlos_.';
  if (valor === 0) return 'Valor zero eu não registro. Quanto foi de verdade?';
  if (valor >= VALOR_MAXIMO) return 'Esse valor é grande demais pra ser um lançamento. Confere pra mim?';
  return null;
}

/**
 * Venda acima de 12x não é gravada: o chat recusa como o site recusa, em vez de
 * "parcelar em 1 vez" uma venda que a pessoa disse que era em 24.
 */
function recusaDeParcelasDeVenda(texto) {
  const pedido = parcelasPedidas(texto);
  return pedido !== null && pedido > MAX_PARCELAS_VENDA
    ? `Venda parcelada vai até ${MAX_PARCELAS_VENDA}x. Manda de novo com até ${MAX_PARCELAS_VENDA} parcelas, ex.: _vendi 1200 em ${MAX_PARCELAS_VENDA}x pro João_.`
    : null;
}

/** O parcelamento pedido foi aceito? Senão, diz por quê. */
function avisoDeParcelas(texto, usado) {
  const pedido = parcelasPedidas(texto);
  if (pedido === null || usado !== null) return null;
  if (pedido === 1) return null;
  return `Parcelei em 1 vez: ${pedido}x está fora do que eu consigo (até ${MAX_PARCELAS}x).`;
}

const semAcento = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '');
const limpa = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();

const VENDA = /^(vendi|vendeu|venda de|fiz|prestei|cobrei)\b/;
const GASTO = /^(paguei|gastei|comprei|compra de|gasto de)\b/;
const RECEBIMENTO = /\b(me pagou|pagou|recebi|caiu|entrou|chegou|chegaram)\b|^entrada de\b/;

const RELATORIO = /^(relat[oó]rio|resumo|como estou|fechar o dia|como foi o m[eê]s)\??$/;
const PAINEL = /^(painel|meu painel|abrir painel)$/;
const SENHA = /^(senha|minha senha|criar senha|nova senha|trocar (a )?senha|mudar (a )?senha|esqueci (a |minha )?senha|redefinir (a )?senha)$/;
// Nota fiscal: "emitir nota", "emite a nota da venda 12", "nota da última venda", "notas do mês".
// Vem antes da venda: "emitir nota da venda 12" tem número e não é venda de 12.
const NOTA_EMITIR = /^(emit[ea]|emitir|gera|gerar|tira|tirar|faz|fazer|faca|solta|soltar|manda|mandar)( a| uma)? (nota|nf|nfe|nf-e|nfse|nfs-e|nfce|nfc-e)( fiscal)?\b(.*)$|^(nota|nf|nfe|nfse|nota fiscal) (da|na|pra|para a) (ultima )?venda\b(.*)$/;
const NOTA_LISTA = /^(minhas |as )?(notas|notas fiscais|nfs|nfes)( fiscais)?( do mes| emitidas| deste mes)?\??$/;
// "cobrar" é a carteira de cobrança do painel, respondida também no chat: o
// site não pode ter nada que o WhatsApp não tenha
const COBRAR = /^(cobrar|cobran[cç]as?|quem (eu )?(tenho que |preciso )?cobrar|a cobrar|lista de cobran[cç]a)$/;
// Dados da empresa. Frases fechadas de propósito: "meus dados" sozinho é perto
// demais de "apagar meus dados", que é direito do titular e não pode ser
// confundido com um formulário.
const EMPRESA = /^(minha empresa|dados da empresa|dados d[ao] (meu )?neg[oó]cio|cadastro da empresa)$/;
const EMPRESA_COMPLETAR = /^(completar|preencher|editar|atualizar|mudar|alterar) (os )?(dados d[ae] )?(minha |a )?empresa$|^completar cadastro( da empresa)?$/;
// LGPD, art. 18: exclusão, acesso/portabilidade e o canal de contato
const APAGAR = /^(quero )?(apagar|excluir|deletar|remover|eliminar) (todos os )?(meus dados|minha conta|meu cadastro|tudo)\b|^(quero )?(cancelar|encerrar|sair d[ao]) (minha conta|servico|conta)\b(?! (fixa|a pagar|a receber|de |do |da ))/;
const EXPORTAR = /^(quero )?(exportar|baixar|me (manda|envia|passa)) (todos os )?(meus dados|tudo que (voce )?tem de mim)\b/;
const PRIVACIDADE = /^(privacidade|lgpd|termos( de uso)?|politica de privacidade|meus direitos|falar com (o )?responsavel|encarregado)\??$/;
const PEDIDO = /^(pedido|solicitacao|duvida sobre (meus )?dados)\s*:/;
const PLANOS_RE = /^(planos?|meu plano|qual (e |eh )?(o )?meu plano|assinar|assinatura|minha assinatura|contratar( (o )?plano)?|mudar de plano|trocar de plano|upgrade|precos?|pagar (o )?plano|pagar (a )?assinatura)\??$/;
// contador e impostos: o fechamento do mês, o relatório do MEI, a DASN, o IR
// CRM (plano +Empresa CRM): perguntas sobre clientes e o funil, e anotar oportunidade
const CRM_HOJE = /^(crm|meu crm|quem (eu )?(devo|tenho que|preciso|vou) (chamar|ligar|contatar|procurar)( hoje)?|quem (eu )?(chamar|chamo|ligar|ligo|procuro)( hoje)?|contatos de hoje|meus contatos( de hoje)?)\??$/;
const CRM_SUMINDO = /^(quem (esta |ta )?sumi(ndo|u)|quem sumiu|(os )?clientes? sumid[oa]s?|(os )?clientes? sumindo|quem (nao|parou de) (volta|voltou|aparece|apareceu|comprar)( mais)?)\??$/;
const CRM_ANIVERSARIO = /^(aniversariantes?( da semana| do mes| de hoje)?|quem faz aniversario( (essa|esta|nesta) semana| hoje)?|aniversarios?( da semana| de hoje)?)\??$/;
const CRM_FUNIL = /^(funil|meu funil|funil de vendas|como (esta|ta|vai) (o |meu )?funil|oportunidades|minhas oportunidades|pipeline)\??$/;
const CRM_PERFIL = /^o que (?:o |a |seu |dona )?(.{2,60}?) (?:costuma|mais|sempre) (?:compra|comprar|leva|levar)\??$/i;
const CRM_OPORTUNIDADE = /^(?:anota|anotar|anote|nova|novo|registra|registrar|cria|criar)\s+(?:uma\s+|um\s+)?(?:oportunidade|lead|negocio|negócio)\s*[:\-–]?\s*(.+)$/i;

const CONTADOR_RE =/^(contador|meu contador|contabilidade|impostos?|fechamento( do mes)?|fechar (o )?mes|pacote do contador|relatorio (do|pro|para o) contador|mandar (pro|para o) contador|relatorio mensal( do mei)?|relatorio de receitas|dasn|dasn simei|declaracao (anual )?(do )?mei|imposto de renda|ir do mei|carne[ -]?leao)\??$/;
// indique e ganhe: o link e o código para mandar a outra empresa
const INDICAR_RE = /^(indicar|indique|indicacao|indicar (um |uma )?(amigo|amiga|empresa|cliente)|meu (link|codigo)( de indicacao)?|indique e ganhe|ganhar (um )?mes( gratis)?)\??$/;
// "João não pagou", "ainda não recebi do Carlos": é conta ATRASADA, não
// recebimento. Sem isto o "pagou" da frase registrava o contrário do que houve.
// "desfazer", "cancela o último", "apaga o último lançamento"
const DESFAZER = /^(desfaz\w*|desfazer( o ultimo( lancamento)?)?|(cancela|cancelar|apaga|apagar|anula|anular|exclui|excluir|remove|remover) (o |esse |este )?(ultimo|lancamento|registro)( lancamento| registro)?( que (eu )?(fiz|mandei))?)$/;
// "errei, era 900" · "corrige: era pro Pedro" · "na verdade foi 450"
const CORRIGE = /^(corrig\w*|correcao|errei|errado|opa|ops|na verdade|nao,|nao era|era pra ser|o certo (e|era))\b/;
const NAO_PAGOU = /\bnao (me )?(pagou|pagaram|quitou|acertou)\b|\bainda nao (pagou|me pagou|recebi)\b|\bnao recebi (d[oa]s?|de)\b|\besta me devendo\b|\bme deve\b/;
// "meu caixa tem 5000", "saldo 3.200", "tenho 1500 no banco"
const CAIXA = /^(meu |o )?(saldo|caixa)\b|\btenho\b.*\bn[oa] (caixa|banco|conta)\b|\bn[oa] (caixa|banco|conta) (tem|tenho)\b/;
// Conta a pagar dita sem "comprei": "tenho que pagar 300 de luz dia 15",
// "conta de luz 180 vence dia 10", "devo 1200 pra Distribuidora", "chegou o
// boleto de 450". "chegou boleto" é conta, não dinheiro entrando.
const A_PAGAR = /^(tenho (que|de) pagar|preciso pagar|vou (ter (que|de) )?pagar|estou devendo|to devendo|devo|contas? a pagar|a pagar|pagar|anota\w* (uma )?conta|lanca\w* (uma )?conta|nova conta|boletos?|faturas?|contas? d[aeo]|chegou (o |a |um |uma )?(boleto|conta|fatura)|chegaram (os |as )?(boletos|contas|faturas))\b/;
// Conta a receber: "vou receber 500 do João dia 10", "João vai me pagar 800"
const A_RECEBER = /^(vou receber|tenho (a|pra|para) receber|contas? a receber|a receber|lanca\w* (uma )?conta a receber)\b|\b(vai|ficou de|combinou de) me pagar\b/;
// Conta fixa: "aluguel de 1200 todo dia 10", "internet 99,90 todo mês dia 5",
// "salário da ajudante 1500 todo dia 5", "conta fixa: contador 300 dia 10".
const FIXA = /\btodo(s)? (o )?(dia|mes|os meses)\b|\bde cada mes\b|\btodo mes\b|\bmensal(mente)?\b|\bconta fixa\b|\bdespesa fixa\b|\bfixo (todo|por) mes\b/;
const LISTA_FIXAS = /^(minhas |as )?(contas|despesas|receitas) fixas\??$|^(ver |listar )?(contas|despesas) fixas\??$|^recorrentes\??$/;
const FIM_FIXA = /^(cancela\w*|para\w*|encerra\w*|tira\w*|apaga\w*|remove\w*|excluir|exclui)\s+(a |o )?(conta|despesa|receita)s? fixas?\b|^nao (pago|tenho) mais\b/;
// "meu email é ana@x.com": serve para entrar no site pelo computador
const EMAIL = /^(meu |o meu )?e-?mail\b|^(cadastr\w*|anot\w*|salv\w*|guard\w*) (o )?(meu )?e-?mail\b/;
// "cadastrar fornecedor X" não é produto chamado "fornecedor X"
const CADASTRO_NOME = /^(cadastr\w*|novo|nova|adicion\w*|inclu\w*|registr\w*)\s+(o |a |um |uma |novo |nova )?(fornecedor|cliente)(es|s)?\b/;

// Estoque. "entrada"/"chegou" nunca colidem com recebimento ("entrou 300").
// "chegou" serve para mercadoria E para dinheiro: "chegaram 50 camisetas" é
// estoque, "chegou 300 do João" é recebimento. Decide pelo que vem depois do
// número: nome de produto é estoque, "do João"/"reais"/"pix" é dinheiro.
const ENTRADA_ESTOQUE = /^(chegou|chegaram|entrada( de| no estoque)?|repus|repor|reposi[cç][aã]o( de)?|adicion\w*|coloquei|botei|estoque \+|\+)(\s|\d|$)/;
const CONTAGEM = /^(contei|conferi|contagem( de)?|estoque (de |do |da )?.+ (e|é|esta|está|tem) \d)/;
const CADASTRO = /^(cadastr\w*|novo produto|produto novo)\b/;
const MINIMO = /\bm[ií]nimo\b|\bavis\w* quando\b/;

/**
 * Qual relatório a frase pede, ou null. As mesmas palavras valem no WhatsApp e
 * na caixa de busca do site — é uma função só para os dois.
 */
export function qualRelatorio(texto) {
  const sem = semAcento(limpa(texto)).toLowerCase().replace(/[?!.]+$/, '');
  if (!sem) return null;
  let qual = null;
  if (/\b(inadimplen\w*|devedor\w*|quem (me )?deve\w*|atrasad\w*|caloteir\w*|em atraso)\b/.test(sem)) qual = 'inadimplentes';
  else if (/\bfornecedor(es)?\b/.test(sem)) qual = 'fornecedores';
  else if (/\b(a receber|receber|recebiveis)\b/.test(sem)) qual = 'receber';
  else if (/\b(a pagar|pagar|boletos?)\b/.test(sem)) qual = 'pagar';
  else if (/\b(estoque|produtos?)\b/.test(sem)) qual = 'estoque';
  else if (/\bclientes?\b/.test(sem)) qual = 'clientes';
  else if (/\bvendas?\b/.test(sem)) qual = 'vendas';
  if (!qual) return null;

  // Pedido explícito ("relatório de vendas", "ver estoque") ou frase curta
  // que é só o nome do relatório ("inadimplentes", "contas a pagar").
  const pedido = /^(relat\w*|ver|veja|mostr\w*|list\w*|me (manda|mostra|passa)|quero (ver )?(o |a |os |as )?)\b/.test(sem);
  const curta = sem.split(' ').length <= 4 && !/\d/.test(sem);
  if (!pedido && !curta) return null;

  let periodo = 'mes';
  if (/\bhoje\b/.test(sem)) periodo = 'hoje';
  else if (/\b(semana|7 dias)\b/.test(sem)) periodo = 'semana';
  else if (/\bmes (passado|anterior)\b/.test(sem)) periodo = 'mes-anterior';
  else if (/\b(ano|anual)\b/.test(sem)) periodo = 'ano';
  return { qual, periodo };
}

/** "cadastrar produto camiseta preço 50 custo 20 mínimo 10" */
function cadastro(t) {
  const sem = semAcento(t).toLowerCase();
  const num = (re) => {
    const m = sem.match(re);
    return m ? achaValor(m[1])?.valor ?? null : null;
  };
  const preco = num(/\b(?:preco|vendo a|vendo por|venda)\s*(?:de|a|por)?\s*((?:r\$\s*)?[\d.,]+)/);
  const custo = num(/\b(?:custo|custa|paguei|compro a|compro por)\s*(?:de|a|por)?\s*((?:r\$\s*)?[\d.,]+)/);
  const minimo = num(/\bminimo\s*(?:de)?\s*([\d.,]+)/);
  const servico = /\bservi[cç]o\b/.test(sem);
  // o nome é o que sobra entre o comando e o primeiro campo
  const semComando = t.replace(/^(cadastr\w*|novo produto|produto novo)\s*(o |a |um |uma )?(produto|servi[cç]o)?\s*:?\s*/i, '');
  const corte = semAcento(semComando).toLowerCase().search(/\b(preco|preço|vendo|venda|custo|custa|paguei|compro|minimo|mínimo|por|a r\$|r\$|\d)/);
  const nome = limpa(corte > 0 ? semComando.slice(0, corte) : semComando).replace(/[,;:-]+$/, '').trim();
  return {
    intencao: 'produto',
    nome: nome || null,
    preco, custo, minimo,
    tipo: servico ? 'servico' : 'produto',
    faltando: nome ? [] : ['produto'],
  };
}

function entradaEstoque(t) {
  const qtd = achaQuantidade(t.replace(/^\+\s*/, ''));
  const base = t.replace(/^\+\s*/, '');
  const produto = qtd ? produtoEntre(base, qtd)?.replace(/\s+(no|pro|pra|para o|ao) estoque$/i, '') : null;
  const unitario = precoUnitario(base);
  return {
    intencao: 'entrada_estoque',
    quantidade: qtd?.quantidade ?? null,
    produto: produto || null,
    custoUnitario: unitario,
    faltando: !qtd ? ['quantidade'] : !produto ? ['produto'] : [],
  };
}

function contagem(t) {
  const sem = semAcento(t).toLowerCase();
  let quantidade = null, produto = null;
  const direto = t.replace(/^(contei|conferi|contagem( de)?)\s*/i, '');
  const q = achaQuantidade(direto);
  if (q && /^(contei|conferi|contagem)/.test(sem)) {
    quantidade = q.quantidade;
    produto = produtoEntre(direto, q);
  } else {
    // "estoque de camiseta é 42"
    const m = t.match(/^estoque\s+(?:de |do |da )?(.+?)\s+(?:e|é|esta|está|tem)\s+(\d+)/i);
    if (m) { produto = limpa(m[1]); quantidade = Number(m[2]); }
  }
  return {
    intencao: 'contagem',
    quantidade, produto,
    faltando: quantidade === null ? ['quantidade'] : !produto ? ['produto'] : [],
  };
}

function minimo(t) {
  // "mínimo de camiseta 10", "estoque mínimo camiseta 10", "avisa quando camiseta tiver menos de 10"
  const sem = semAcento(t).toLowerCase();
  const n = sem.match(/(\d+)\s*(unidades?)?\s*$/) ?? sem.match(/menos de (\d+)/);
  const quantidade = n ? Number(n[1]) : null;
  let nome = t
    .replace(/^(estoque\s+)?m[ií]nimo\s*(de|do|da|para|pra|pro)?\s*/i, '')
    .replace(/^(me\s+)?avis\w*\s+quando\s+(o |a |os |as )?/i, '')
    .replace(/\s+(tiver|ficar|estiver|chegar)\b.*$/i, '')
    .replace(/\s*(é|e|=|:)?\s*\d+\s*(unidades?)?\s*$/i, '');
  nome = limpa(nome);
  return {
    intencao: 'minimo',
    produto: nome || null,
    quantidade,
    faltando: quantidade === null ? ['quantidade'] : !nome ? ['produto'] : [],
  };
}

/** Palavras que encerram um nome próprio. */
const PARA_AQUI = new Set([
  'por', 'a', 'em', 'no', 'na', 'com', 'que', 'cada',
  'reais', 'real', 'pila', 'conto', 'parcelas', 'vezes', 'dia', 'ate', 'até',
  // "pra Distribuidora amanhã", "pro João vence dia 10": data não é nome
  'amanha', 'hoje', 'ontem', 'depois', 'vence', 'venceu', 'vencimento', 'fiado', 'pra', 'para', 'pro',
  // "pro Salão da Rita pra pagar dia 10": verbo depois de "pra" não é nome —
  // sem isto o cliente virava "pagar" (o "pra" é procurado antes do "pro")
  'pagar', 'receber', 'entregar', 'retirar', 'buscar', 'quitar',
]);

/**
 * Ligações que ficam DENTRO do nome quando vem outro nome próprio depois:
 * "Loja do Bairro", "Salão da Rita", "Casa de Carnes".
 * Sozinhas, encerram — "João de bicicleta" para no "de".
 */
const LIGACOES = new Set(['de', 'do', 'da', 'dos', 'das', 'e']);
const comecaMaiuscula = (p) => /^[A-ZÀ-Ú]/.test(p ?? '');

/** Nome depois de uma preposição, sem os artigos. */
function nomeDepoisDe(texto, preposicoes) {
  const t = limpa(texto);
  const sem = semAcento(t).toLowerCase();
  for (const p of preposicoes) {
    const re = new RegExp(`\\b${p}\\s+`, 'g');
    let m;
    while ((m = re.exec(sem)) !== null) {
      let resto = t.slice(m.index + m[0].length);
      resto = resto.replace(/^(o|a|os|as|sr|sra|seu|dona)\s+/i, '');
      const partes = resto.split(/\s+/);
      const palavras = [];
      for (let i = 0; i < partes.length; i++) {
        const palavra = partes[i].replace(/[.,!?;:]$/, '');
        const nu = semAcento(palavra).toLowerCase();
        if (!nu || /\d/.test(nu)) break;

        if (LIGACOES.has(nu)) {
          // só continua se o nome já começou e vem outro nome próprio depois
          const proxima = (partes[i + 1] ?? '').replace(/[.,!?;:]$/, '');
          if (!palavras.length || !comecaMaiuscula(proxima)) break;
          palavras.push(palavra);
          continue;
        }
        if (PARA_AQUI.has(nu)) break;

        palavras.push(palavra);
        if (palavras.length >= 5) break;
      }
      // um nome não termina em ligação: "Loja do" vira "Loja"
      while (palavras.length && LIGACOES.has(semAcento(palavras[palavras.length - 1]).toLowerCase())) {
        palavras.pop();
      }
      if (palavras.length) return palavras.join(' ');
    }
  }
  return null;
}

/** "a 10 cada", "por 10 cada", "a 10 a unidade" — preço por unidade. */
function precoUnitario(texto) {
  const sem = semAcento(limpa(texto)).toLowerCase();
  const m = sem.match(/\b(?:a|por|de)\s+((?:r\$\s*)?[\d.,]+)\s*(?:reais?\s*)?(cada|a unidade|por unidade)\b/);
  if (m) return achaValor(m[1])?.valor ?? null;
  const n = sem.match(/\b([\d.,]+)\s*reais?\s+cada\b/);
  if (n) return achaValor(n[1])?.valor ?? null;
  return null;
}

/** O que foi vendido: entre a quantidade e a preposição do cliente. */
/**
 * O nome do produto depois da quantidade.
 *
 * "de" só encerra o nome quando vem preço depois: "2 pães de queijo" é um
 * produto, "3 kits de 50" é kit a 50. Cortar em todo "de" fazia "caixas de ovo"
 * virar "caixas" — e com estoque isso baixaria o produto errado.
 */
const FIM_DO_PRODUTO = new Set(['pra', 'para', 'pro', 'p/', 'em', 'no', 'na', 'ao', 'cada', 'e', 'fiado', 'parcelado', 'pix', 'avista', 'dinheiro', 'cartao', 'debito', 'credito']);
const FIM_SE_VALOR = new Set(['a', 'por', 'de', 'do', 'da', 'custando', 'valor']);
// depois de "de 12": se vem um nome ("de 12 ovos"), o número é do produto
const NAO_CONTINUA = new Set([...FIM_DO_PRODUTO, ...FIM_SE_VALOR, 'reais', 'real', 'conto', 'contos', 'pila', 'mil', 'k', 'x', 'vezes',
  'hoje', 'ontem', 'cada', 'unidade', 'menos', 'com', 'desconto', 'total', 'tudo', 'dia', 'vence']);
const ehLoteDoProduto = (w, proxima, depois) => w === 'de' && /^\d+$/.test(proxima) && !!depois
  && /^[a-zà-ú]{2,}$/i.test(depois.replace(/[.,!?;:]$/, '')) && !comecaMaiuscula(depois)
  && !NAO_CONTINUA.has(semAcento(depois).toLowerCase().replace(/[.,!?;:]$/, ''));
// tira a quantidade do começo: "12", "1,5", "1/2", "1.000"
const SEM_QUANTIDADE = /^[\d.,/]+\s*/;
function produtoEntre(texto, qtd) {
  if (!qtd) return null;
  const t = limpa(texto);
  const partes = t.slice(qtd.indice).replace(SEM_QUANTIDADE, '').split(' ');
  const nome = [];
  for (let i = 0; i < partes.length; i++) {
    const w = semAcento(partes[i]).toLowerCase().replace(/[.,!?;:]$/, '');
    const proxima = partes[i + 1] ?? '';
    if (FIM_DO_PRODUTO.has(w)) break;
    // "5 caixas de 12 ovos por 70": "de 12 ovos" é o produto, não R$ 12 cada
    if (ehLoteDoProduto(w, proxima, partes[i + 2])) { nome.push(partes[i], proxima); i++; continue; }
    if (FIM_SE_VALOR.has(w) && (/^(r\$)?\s*\d/i.test(proxima) || comecaMaiuscula(proxima))) break;
    if (/^\d/.test(w) || w === 'r$') break;
    nome.push(partes[i].replace(/[.,!?;:]$/, ''));
    if (/[.,!?;:]$/.test(partes[i])) break;
  }
  const n = limpa(nome.join(' '));
  return n.length >= 2 ? n : null;
}

/** Valor escrito depois do produto: "3 camisetas por 150" → 150. */
function valorDepoisDoProduto(texto, qtd, produto = null) {
  let resto = limpa(texto).slice(qtd.indice).replace(SEM_QUANTIDADE, '');
  // o número que é parte do nome ("caixas de 12 ovos") não é o valor
  if (produto && resto.startsWith(produto)) resto = resto.slice(produto.length);
  return achaValor(resto)?.valor ?? null;
}

/**
 * "3 kits de 50" e "3 kits a 50" são R$ 50 CADA — é assim que se fala no
 * balcão. "3 kits por 150" é o total. Só olha o que vem logo depois do nome.
 */
function unitarioLogoDepois(texto, qtd, produto) {
  if (!produto) return null;
  const t = limpa(texto);
  const i = t.indexOf(produto, qtd.indice);
  if (i < 0) return null;
  const depois = semAcento(t.slice(i + produto.length)).toLowerCase();
  const m = depois.match(/^\s*(?:de|a)\s+((?:r\$\s*)?\d[\d.,]*)(?!\s*(?:x|vezes|parcelas|dias))\b/);
  return m ? achaValor(m[1])?.valor ?? null : null;
}

/** O que o gasto foi: "paguei 120 de material" → material. */
function descricaoDoGasto(texto) {
  const t = limpa(texto);
  const sem = semAcento(t).toLowerCase();
  const m = sem.match(/\b(?:de|com|no|na|em)\s+(.+)$/);
  if (!m) return null;
  let d = t.slice(m.index + m[0].length - m[1].length);
  d = d.replace(/\s+(pra|para|pro|p\/)\s+.*$/i, '');
  // vencimento e parcelas já são gravados à parte: "aluguel dia 10" é "aluguel"
  d = d.replace(/\s+(dia|todo dia|vence|vencimento|com vencimento)\s+\d.*$/i, '');
  d = d.replace(/\s+(em|de)\s+\d+\s*(x|vezes|parcelas)\b.*$/i, '');
  d = d.replace(/^(o|a|os|as|um|uma)\s+/i, '');
  return limpa(d) || null;
}

/**
 * "paguei 1200 aluguel", "comprei 1500 fiado", "paguei 300 boleto": o número é
 * DINHEIRO, não quantidade — conta não é mercadoria. Sem isto, 1200 virava
 * quantidade de "aluguel" e o sistema oferecia dar entrada no estoque.
 */
const PALAVRA_DE_CONTA = /\b(contas?|boletos?|faturas?|parcelas?|prestac\w*|mensalidades?|fiado|fornecedor\w*|divida\w*|pagar|aluguel|luz|agua|energia|internet|telefone|celular|imposto\w*|taxas?|salario\w*|juros|multa|dia|vence\w*)\b/;
function ehConta(produto) {
  const p = semAcento(String(produto ?? '')).toLowerCase();
  return PALAVRA_DE_CONTA.test(p) || !['outros_neg', 'mercadoria'].includes(categoriaDoGasto(p));
}

// "pra pagar", "pra amanhã": depois de "pra" isso não é nome de fornecedor
const NAO_E_NOME = /^(pagar|receber|vencer|amanha|hoje|depois|mim|semana|mes|dia|o dia|daqui)\b/;

/**
 * Nome próprio depois de "da/do/na/no/com": "comprei 800 da Distribuidora
 * Silva". Só vale com maiúscula — "gastei 80 no mercado" não tem fornecedor —
 * e não vale para sigla de imposto ("paguei 60 do DAS").
 */
function nomeProprioDepoisDe(texto, preposicoes) {
  const t = limpa(texto);
  const re = new RegExp(`(?:^|\\s)(?:${preposicoes.join('|')})\\s+((?:[A-ZÀ-Ú][\\wÀ-ú&'.-]*)(?:\\s+(?:(?:d[aeo]s?|e|&)\\s+)?[A-ZÀ-Ú][\\wÀ-ú&'.-]*){0,4})`, 'g');
  let m;
  while ((m = re.exec(t)) !== null) {
    const nome = m[1].replace(/[.,!?;:]+$/, '');
    if (categoriaDoGasto(nome.split(' ')[0]) !== 'outros_neg') continue;
    if (/^(Pix|PIX|Real|Reais|R\$)$/.test(nome)) continue;
    return nome;
  }
  return null;
}

/** A quem é o gasto: "pra Distribuidora", "pro Carlos", "da Distribuidora Silva". */
const FUNCAO_GENERICA = /^(contador|contadora|advogad[oa]|pedreiro|eletricista|encanador|pintor|mecanico|motoboy|entregador|funcionari[oa]|ajudante|diarista|faxineira|fornecedor|banco|governo|prefeitura|receita|mercado|posto|farmacia|padaria|dono|dona|moco|moca|cara|menino|menina)$/;
function fornecedorDe(texto) {
  const pra = nomeDepoisDe(texto, ['pra', 'para', 'pro', 'p\\/', 'ao', 'à']);
  if (pra && !NAO_E_NOME.test(semAcento(pra).toLowerCase()) && !FUNCAO_GENERICA.test(semAcento(pra).toLowerCase())) return pra;
  return nomeProprioDepoisDe(texto, ['da', 'do', 'de', 'na', 'no', 'com', 'dos', 'das']);
}

/** Tira do texto o que já virou campo: valor, datas, vencimento, parcelas, o fornecedor. */
function semOQueJaVirouCampo(texto, fornecedor) {
  let d = limpa(texto);
  if (fornecedor) {
    const f = fornecedor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    d = d.replace(new RegExp(`(^|\\s)(pra|para|pro|p/|ao|à|da|do|de|na|no|com|dos|das)\\s+(o |a )?${f}(?=\\s|$|[.,!?])`, 'i'), ' ');
  }
  d = d
    .replace(/\s+(pra|para)\s+pagar\b.*$/i, '')
    .replace(/\s+(que\s+)?(vence\w*|vencimento|com vencimento)\b.*$/i, '')
    .replace(/\s+(todo\s+)?dia\s+\d{1,2}\b.*$/i, '')
    .replace(/\s+(em|de)\s+\d+\s*(x|vezes|parcelas)\b.*$/i, '')
    .replace(/\s+\d+\s*x\b.*$/i, '')
    .replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, ' ')
    .replace(/\s+(depois de amanh[aã]|amanh[aã]|hoje|fiado|a prazo|no boleto)(?=\s|$|[.,!?])/gi, ' ')
    .replace(/(^|\s)(r\$\s*)?\d[\d.,]*\s*(mil|k|reais|real)?(?=\s|$)/gi, ' ');
  return limpa(d);
}

/** O que é a conta: "conta de luz 180 vence dia 10" → "conta de luz". */
function descricaoDaConta(texto, fornecedor) {
  let d = semOQueJaVirouCampo(texto, fornecedor)
    .replace(/^(comprei|compra de|gasto de|paguei|gastei)\s*/i, '')
    .replace(/^(tenho (que|de) pagar|preciso pagar|vou (ter (que|de) )?pagar|estou devendo|t[oô] devendo|devo|contas? a pagar|a pagar|pagar|anota\w*( uma)?( conta)?|lan[cç]a\w*( uma)?( conta)?|nova conta|chegou|chegaram)\s*/i, '')
    .replace(/^(o|a|os|as|um|uma)\s+/i, '')
    .replace(/^(de|do|da|em|com|no|na|nos|nas|pro|pra|para|ao)\s+/i, '')
    .replace(/^(o|a|os|as|um|uma)\s+/i, '')
    .replace(/\s+(a )?cada\b/gi, ' ')
    .replace(/\s+(por|a|de|do|da|pra|para|pro|no|na|em|com)(\s+(por|a|de|do|da|pra|para|pro|no|na|em|com))*$/i, '');
  d = limpa(d);
  return d && !/^\d/.test(d) ? d : null;
}

/**
 * @returns {{intencao:string, faltando:string[], ...campos}}
 */
// "50 reais e 30 centavos" → "50,30 reais": o resto do parser lê vírgula
// decimal; sem isto o valor ficava R$ 50 e "e 30 centavos" ia para a descrição.
const CENTAVOS = /\b(\d{1,3}(?:\.\d{3})*|\d+)\s*(reais|real)?\s+e\s+(\d{1,2})\s*centavos?\b/gi;
const juntaCentavos = (t) => t.replace(CENTAVOS, (_, inteiro, palavra, cents) =>
  `${inteiro},${String(cents).padStart(2, '0')}${palavra ? ' reais' : ''}`);

export function interpreta(texto, hoje = hojeNoBrasil()) {
  const t = juntaCentavos(limpa(texto));
  if (!t) return { intencao: 'desconhecido', faltando: [] };
  const sem = semAcento(t).toLowerCase();

  // Direitos do titular vêm antes de tudo: "apagar meus dados" nunca pode
  // cair em outro lugar.
  if (APAGAR.test(sem)) return { intencao: 'apagar_dados', faltando: [] };
  if (EXPORTAR.test(sem)) return { intencao: 'exportar_dados', faltando: [] };
  if (PEDIDO.test(sem)) return { intencao: 'pedido', texto: t.replace(/^[^:]*:\s*/, '').slice(0, 1000), faltando: [] };
  if (PRIVACIDADE.test(sem)) return { intencao: 'privacidade', faltando: [] };
  if (PLANOS_RE.test(sem)) return { intencao: 'planos', faltando: [] };
  if (INDICAR_RE.test(sem)) return { intencao: 'indicar', faltando: [] };
  if (CONTADOR_RE.test(sem)) return { intencao: 'contador', faltando: [] };
  {
    const op = t.match(CRM_OPORTUNIDADE);
    if (op) return { intencao: 'crm', acao: 'oportunidade', texto: op[1].slice(0, 300), faltando: [] };
    const so = sem.replace(/[.!]+$/, '');
    if (CRM_HOJE.test(so)) return { intencao: 'crm', acao: 'hoje', faltando: [] };
    if (CRM_SUMINDO.test(so)) return { intencao: 'crm', acao: 'sumindo', faltando: [] };
    if (CRM_ANIVERSARIO.test(so)) return { intencao: 'crm', acao: 'aniversarios', faltando: [] };
    if (CRM_FUNIL.test(so)) return { intencao: 'crm', acao: 'funil', faltando: [] };
    const pf = t.replace(/[.!]+$/, '').match(CRM_PERFIL);
    if (pf) return { intencao: 'crm', acao: 'perfil', nome: pf[1].trim(), faltando: [] };
  }
  if (PAINEL.test(sem)) return { intencao: 'painel', faltando: [] };
  if (SENHA.test(sem)) return { intencao: 'senha', faltando: [] };
  if (COBRAR.test(sem)) return { intencao: 'cobrancas', faltando: [] };
  if (EMPRESA_COMPLETAR.test(sem)) return { intencao: 'empresa', completar: true, faltando: [] };
  if (EMPRESA.test(sem)) return { intencao: 'empresa', completar: false, faltando: [] };
  if (RELATORIO.test(sem)) return { intencao: 'relatorio', faltando: [] };
  if (NOTA_LISTA.test(sem.replace(/[.!]+$/, ''))) return { intencao: 'nota_fiscal', acao: 'lista', faltando: [] };
  const nota = sem.replace(/[.!]+$/, '').match(NOTA_EMITIR);
  if (nota) {
    const numero = sem.match(/venda\s*(?:n[ºo°]?\s*|#\s*)?(\d{1,7})\b/);
    return { intencao: 'nota_fiscal', acao: 'emitir', venda: numero ? Number(numero[1]) : null, faltando: [] };
  }

  if (DESFAZER.test(sem.replace(/[.!?]+$/, ''))) return { intencao: 'desfazer', faltando: [] };
  if (CORRIGE.test(sem)) return correcao(t);

  // "se eu contratar alguém por 4 mil…" — simulação, nada é gravado
  const cenario = qualCenario(t);
  if (cenario) return { intencao: 'simulacao', cenario, faltando: [] };
  // "se eu contratar alguém" sem valor: é simulação, falta o quanto
  if (/^(e )?se eu (contratar|cortar|reduzir|economizar|comprar|investir|gastar|aumentar|vender)\b/.test(sem) && !/\d/.test(sem)) {
    return { intencao: 'simulacao', cenario: null, faltando: [] };
  }
  // pergunta ANTES dos lançamentos: "quanto entrou este mês?" não é "entrou 300"
  // "qual produto preciso repor?" é pergunta (a resposta é a lista do que repor),
  // não o nome do relatório de estoque — o tipo de gestão ganha do relatório
  if (ehPergunta(t)) {
    const relatorioComNome = /^(clientes|vendas|estoque)$/.test(qualRelatorio(t)?.qual ?? '');
    const pergunta = qualPergunta(t, hoje);
    if (pergunta && (!relatorioComNome || TIPOS_DE_GESTAO.has(pergunta.tipo))) return { intencao: 'pergunta', pergunta, faltando: [] };
    if (!relatorioComNome && (!/\d/.test(sem) || /\?\s*$/.test(t))) return { intencao: 'pergunta', pergunta: null, faltando: [] };
  }

  // Antes do recebimento: "não pagou" tem "pagou" dentro.
  if (NAO_PAGOU.test(sem)) {
    // "João não pagou…", "o Zé me deve…" (sujeito) ou "não recebi do Carlos" (depois de "do")
    const sujeito = limpa(t).replace(/^(o|a)\s+/i, '')
      .match(/^([A-ZÀ-Ú][\wÀ-ú]*(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Ú][\wÀ-ú]*)*)\s+(?:ainda\s+)?(?:n[aã]o|me\s+deve|est[aá]\s+me\s+devendo)\b/);
    const cliente = sujeito ? limpa(sujeito[1]) : (/\bnao recebi\b/.test(sem) ? nomeDepoisDe(t, ['do', 'da', 'de', 'dos', 'das']) : null);
    const v = achaValor(t.replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, ' '))?.valor ?? null;
    const dia = achaDiaDeVencimento(t);
    const vencimentoEm = dataDita(t, hoje);
    // Nunca supor o vencimento: com valor e sem data, pergunta.
    const faltando = !cliente ? ['cliente'] : (v !== null && !dia && !vencimentoEm ? ['vencimento'] : []);
    return {
      intencao: 'nao_pagou',
      cliente,
      valor: v,
      diaVencimento: dia,
      vencimentoEm,
      referencia: referenciaDe(t),
      recusa: recusaDoValor(v),
      faltando,
    };
  }

  if (/^(relat[oó]rios|menu de relat[oó]rios|quais relat[oó]rios\??)$/.test(sem)) return { intencao: 'relatorio', qual: 'menu', faltando: [] };
  if (EMAIL.test(sem)) {
    const m = t.match(/([^\s<>()]+@[^\s<>()]+\.[^\s<>()]+)/);
    return { intencao: 'email', email: m ? m[1].replace(/[.,;:]+$/, '') : null, faltando: m ? [] : ['email'] };
  }
  const cadastroNome = sem.match(CADASTRO_NOME);
  if (cadastroNome) return cadastroDeNome(t, cadastroNome[3]);
  // Conta fixa antes de conta a pagar: "tenho que pagar 1200 de aluguel todo
  // dia 10" é TODO mês, não uma conta só.
  if (LISTA_FIXAS.test(sem.replace(/[.!]+$/, ''))) return { intencao: 'fixas', faltando: [] };
  if (FIM_FIXA.test(sem)) {
    const oque = limpa(t.replace(/^\S+\s+(a |o )?(conta|despesa|receita)s? fixas?\s*(d[aeo]s?\s+)?/i, '').replace(/^n[aã]o (pago|tenho) mais\s*(o |a )?/i, '').replace(/[.!?]+$/, ''));
    return { intencao: 'fixa_fim', descricao: oque || null, faltando: [] };
  }
  // "relatório mensal" não é conta fixa: precisa de número ou dizer "conta fixa"
  if (FIXA.test(sem) && !VENDA.test(sem) && !qualRelatorio(t) && (/\d/.test(sem) || /\b(conta|despesa) fixa\b/.test(sem))) return fixa(t, sem);
  // Conta a pagar e a receber antes de estoque e de recebimento: "chegou o
  // boleto de 450" não é dinheiro entrando nem mercadoria chegando.
  if (A_RECEBER.test(sem) && /\d/.test(sem)) return contaAReceber(t, hoje);
  if (A_PAGAR.test(sem) && (/\d/.test(sem) || /^(tenho (que|de) pagar|preciso pagar|vou (ter (que|de) )?pagar|devo)\b/.test(sem))) {
    return gasto(t, hoje, { aPagar: true });
  }
  // Estoque antes de dinheiro: "entrada de 50 camisetas" não é recebimento.
  if (CADASTRO.test(sem)) return cadastro(t);
  if (ENTRADA_ESTOQUE.test(sem) && !/\b(pix|reais|real|r\$)\b|r\$/.test(sem)) {
    const e = entradaEstoque(t);
    if (e.quantidade && e.produto) return e;                 // "chegaram 50 camisetas"
    if (!/\d/.test(sem)) {                                    // "chegaram camisetas": falta quanto
      const produto = limpa(t.replace(/^\S+(\s+(de|no estoque))?\s*/i, '').replace(/\s+(no|pro|pra|ao) estoque$/i, ''));
      return { ...e, produto: produto || null, faltando: ['quantidade'] };
    }
    // tem número mas não é "N produto": é dinheiro — segue para recebimento
  }
  if (CONTAGEM.test(sem) && !CAIXA.test(sem)) return contagem(t);
  if (MINIMO.test(sem) && !VENDA.test(sem) && !GASTO.test(sem)) return minimo(t);

  const rel = !VENDA.test(sem) && !GASTO.test(sem) ? qualRelatorio(t) : null;
  if (rel) return { intencao: 'relatorio', ...rel, faltando: [] };

  // Saldo informado: é o que ancora a projeção de caixa do painel.
  if (CAIXA.test(sem) && !VENDA.test(sem) && !GASTO.test(sem) && !RECEBIMENTO.test(sem)) {
    const valor = achaValor(t)?.valor ?? null;
    // Negativo pode: conta no cheque especial é saldo de verdade.
    if (valor !== null && Math.abs(valor) > VALOR_MAXIMO) {
      return { intencao: 'caixa', valor, faltando: [], recusa: 'Esse valor é grande demais pra ser saldo de caixa. Confere pra mim?' };
    }
    return { intencao: 'caixa', valor, faltando: valor === null ? ['valor'] : [] };
  }

  // Recebimento vem antes de venda: "o João me pagou 300" não é venda.
  if (RECEBIMENTO.test(sem) && !VENDA.test(sem)) {
    const valor = achaValor(t)?.valor ?? null;
    // "recebi 5 mil de uma venda": é venda à vista, não cliente chamado "uma venda"
    if (/\bd[ae] (uma |um )?(venda|servico|trabalho|cliente)\b/.test(sem) && !nomeProprioDepoisDe(t, ['do', 'da', 'de'])) {
      return { intencao: 'venda', valor, quantidade: null, precoUnitario: null, produto: null, cliente: null, parcelas: null,
        diaVencimento: null, recusa: recusaDoValor(valor), aviso: null, faltando: valor === null ? ['valor'] : [] };
    }
    const cliente =
      nomeDepoisDe(t, ['do', 'da', 'de']) ?? nomePrimeiroSujeito(t);
    return {
      intencao: 'recebimento',
      valor,
      cliente,
      faltando: [...(valor === null ? ['valor'] : []), ...(cliente ? [] : ['cliente'])],
    };
  }

  if (VENDA.test(sem)) return venda(t, sem, hoje);
  if (GASTO.test(sem)) return gasto(t, hoje);

  return { intencao: 'desconhecido', faltando: [] };
}

/**
 * "o João me pagou 300" — o nome vem antes do verbo.
 * Sem /i de propósito: a segunda palavra só entra no nome se vier com
 * maiúscula, senão "João me pagou" viraria o cliente "João me".
 */
/** "da nota de agosto", "da parcela de setembro", "do serviço de pintura" → a referência. */
export function referenciaDe(texto) {
  const m = String(texto ?? '').match(/\b(?:d[aeo]s?\s+)?((?:nota|parcela|fatura|servi[cç]o|pedido|conta|or[cç]amento|boleto|obra|reforma|entrega)\s+(?:d[aeo]s?\s+)?[\wÀ-ú]+(?:\s+de\s+\d{4})?)/i);
  return m ? m[1].replace(/\s+/g, ' ').trim().slice(0, 60) : null;
}

const MES_NOME = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/**
 * Data dita por extenso ou com barra: "15/08", "15/08/2026", "10 de agosto",
 * "hoje", "ontem". Sem ano, é deste ano — a não ser que caia mais de 60 dias no
 * futuro (aí é do ano passado: ninguém diz "não pagou o que vence em dezembro").
 *
 * `futuro`: a frase é sobre o que VAI vencer (conta a pagar ou a receber).
 * Aí "15/01" dito em setembro é o próximo janeiro, e vale "amanhã" e "em 10 dias".
 */
export function dataDita(texto, hoje, { futuro = false } = {}) {
  const sem = semAcento(String(texto ?? '')).toLowerCase();
  const DIA = 86400000;
  const iso = (a, m, d) => {
    const x = new Date(Date.UTC(a, m - 1, d));
    return x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? x.toISOString().slice(0, 10) : null;
  };
  const emDias = (n) => new Date(Date.parse(`${hoje}T12:00:00Z`) + n * DIA).toISOString().slice(0, 10);
  const semAno = (m, d) => {
    const a = Number(hoje.slice(0, 4));
    const esta = iso(a, m, d);
    if (!esta) return null;
    if (futuro) return Date.parse(hoje) - Date.parse(esta) > 30 * DIA ? iso(a + 1, m, d) : esta;
    return Date.parse(esta) - Date.parse(hoje) > 60 * DIA ? iso(a - 1, m, d) : esta;
  };
  if (/\bhoje\b/.test(sem)) return hoje;
  if (/\bontem\b/.test(sem)) return emDias(-1);
  if (futuro) {
    if (/\bdepois de amanha\b/.test(sem)) return emDias(2);
    if (/\bamanha\b/.test(sem)) return emDias(1);
    const n = sem.match(/\b(?:em|daqui(?: a)?|dentro de)\s+(\d{1,3})\s+dias\b/);
    if (n && Number(n[1]) > 0) return emDias(Number(n[1]));
  }
  // "1/2 kg", "3/4 de litro" é fração, não 01/02
  let m = sem.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b(?!\s*(?:de\s+)?(?:kg|kgs|g|gr|gramas?|quilos?|kilos?|l|lt|litros?|ml|m|metros?|cm|duzias?|horas?|xicaras?|copos?)\b)/);
  if (m) {
    const a = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : null;
    return a ? iso(a, Number(m[2]), Number(m[1])) : semAno(Number(m[2]), Number(m[1]));
  }
  m = sem.match(new RegExp(`\\b(\\d{1,2}) de (${MES_NOME.join('|')})(?: de (\\d{4}))?\\b`));
  if (m) return m[3] ? iso(Number(m[3]), MES_NOME.indexOf(m[2]) + 1, Number(m[1])) : semAno(MES_NOME.indexOf(m[2]) + 1, Number(m[1]));
  return null;
}

/** "errei, era 900" · "era pro Pedro" · "na verdade foi 450 do Zé". */
function correcao(t) {
  // "errei, venceu 15/08": a data não pode virar valor
  const vencimentoEm = dataDita(t, hojeNoBrasil());
  const semData = t.replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b|\b\d{1,2} de [a-zç]+\b/gi, ' ');
  const valor = achaValor(semData)?.valor ?? null;
  // o nome vem depois de pro/pra/para/do/da/com e começa com maiúscula
  const m = t.match(/\b(?:pr[oa]|pra|para|d[oa]|com)\s+(?:o\s+|a\s+)?([A-ZÀ-Ú][\wÀ-ú]*(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Ú][\wÀ-ú]*)*)/);
  const nome = m ? limpa(m[1]) : null;
  const vencimentoFuturo = dataDita(t, hojeNoBrasil(), { futuro: true });
  return { intencao: 'corrigir', valor, nome, vencimentoEm, vencimentoFuturo, recusa: recusaDoValor(valor), faltando: valor === null && !nome && !vencimentoEm ? ['correcao'] : [] };
}

function nomePrimeiroSujeito(texto) {
  const t = limpa(texto).replace(/^(o|a)\s+/i, '');
  const m = t.match(/^([\wÀ-ú]+(?:\s+[A-ZÀ-Ú][\wÀ-ú]+)?)\s+(?:me\s+)?pagou\b/);
  return m ? limpa(m[1]) : null;
}

// "vendi 500 pro João" não diz se o João pagou: perguntar é melhor que supor
// 30 dias (o prazo inventado inchava a previsão de caixa).
const A_VISTA = /\b(a vista|no pix|pix|em dinheiro|dinheiro|no cartao|cartao|no debito|debito|na hora|ja (me )?pagou|ja recebi|pago na hora|recebido)\b/;
const A_PRAZO = /\b(fiado|a prazo|pra pagar|para pagar|vai (me )?pagar|paga depois|pagar depois|no boleto|boleto|pendurad\w*|na conta dele|na conta dela)\b/;

/** Resposta à pergunta "recebeu na hora ou depois?". 'vista' | 'prazo' | null. */
export function respostaDaForma(texto) {
  const sem = semAcento(limpa(texto)).toLowerCase().replace(/[.!?]+$/, '');
  if (sem === '__forma_vista' || /^(recebi( na hora| agora)?|ja recebi|na hora|agora|a vista|pix|no pix|dinheiro|cartao|pagou( na hora)?|ja pagou|pago|recebido)\b/.test(sem)) return 'vista';
  if (sem === '__forma_prazo' || /^(vai pagar( depois)?|depois|fiado|a prazo|prazo|vai me pagar|paga depois|no boleto|boleto|ainda nao|nao pagou|nao)\b/.test(sem)) return 'prazo';
  return null;
}

/**
 * "vendi 100 menos 10 de desconto", "vendi 3 camisetas por 150 com 10% de
 * desconto": o desconto sai da frase e do valor. Antes, "100 menos 10 de
 * desconto" gravava R$ 10 (o "menos" virava produto). Devolve o texto sem o
 * trecho do desconto e o desconto (em reais ou em %), ou null.
 */
function descontoDito(t) {
  const m = t.match(/\s*(?:,\s*)?\b(?:menos|com|c\/|dando|dei|e dei)\s+((?:r\$\s*)?\d[\d.,]*)\s*(%|por ?cento|reais?)?\s*(?:de\s+)?desconto\b/i)
    ?? t.match(/\s*(?:,\s*)?\b(?:com\s+)?desconto\s+de\s+((?:r\$\s*)?\d[\d.,]*)\s*(%|por ?cento|reais?)?/i);
  if (!m) return null;
  const n = achaValor(m[1])?.valor ?? null;
  if (!(n > 0)) return null;
  return { texto: limpa(t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length)), valor: /%|cento/i.test(m[2] ?? '') ? null : n, pct: /%|cento/i.test(m[2] ?? '') ? n : null };
}

/**
 * "vendi 2 pizzas e 1 refri por 95": vários itens com quantidade na mesma frase.
 * O valor era o primeiro número depois do primeiro produto — o "1" do refri, e a
 * venda ia gravada por R$ 1. Regra: só "por N" (ou "total N", "tudo por N")
 * DEPOIS dos itens é o total; sem ele, soma dos itens que têm preço dito
 * ("2 pizzas a 40 e 1 refri a 8" = 88); sem preço em algum, falta o valor
 * (a venda guiada ainda acha o preço no cadastro).
 * Devolve { itens: [{ quantidade, produto, preco|null }], total|null } ou null
 * se a frase não tem pelo menos dois itens com quantidade.
 */
const NUM = '(?:r\\$\\s*)?\\d[\\d.,]*(?:\\s*(?:mil|k)\\b)?';
function itensDitos(t) {
  const v = t.match(/^(?:eu\s+|hoje\s+)?(?:vendi|vendemos|vende|fiz|cobrei|saiu|sairam|saíram)\s+/i);
  if (!v) return null;
  let corpo = t.slice(v[0].length);
  // o total: "por 95" que não seja "por 10 cada" — o ÚLTIMO dito
  let total = null, corte = corpo.length;
  const reTotal = new RegExp(`\\s*(?:,\\s*)?\\b(?:tudo\\s+por|no\\s+total\\s+de|total\\s+de|total|deu|por)\\s+(${NUM})(?!\\s*(?:reais?\\s+)?(?:cada|a unidade|por unidade|x\\b|vezes|parcelas|dias))`, 'gi');
  for (const m of corpo.matchAll(reTotal)) {
    // só vale depois de pelo menos um item com quantidade
    if (!/\d\s+[a-zà-ú]/i.test(corpo.slice(0, m.index))) continue;
    total = achaValor(m[1])?.valor ?? null; corte = m.index;
  }
  corpo = corpo.slice(0, corte);
  // daqui em diante não é mais item: cliente, forma de pagamento, data
  const fim = corpo.search(/\s+(?:pro|pra|para|p\/|ao|à)\s|\s+(?:no|na|em|com)\s+(?:pix|dinheiro|cart[aã]o|d[eé]bito|cr[eé]dito|boleto)\b|\s+(?:fiado|a prazo|parcelad[oa]|[àa] vista|hoje|ontem|agora)\b|\s+\d+\s*x\b/i);
  if (fim >= 0) corpo = corpo.slice(0, fim);
  const partes = corpo.replace(/[.!?]+$/, '').split(/\s*(?:,|;|\s+e\s+|\s+mais\s+|\s*\+\s*)\s*/i).map((x) => x.trim()).filter(Boolean);
  if (partes.length < 2) return null;
  const itens = [];
  for (const p of partes) {
    const q = achaQuantidade(p);
    if (!q || q.indice !== 0) return null;
    const resto = p.replace(SEM_QUANTIDADE, '');
    const preco = resto.match(new RegExp(`^(.+?)\\s+(?:a|de|por)\\s+(${NUM})\\s*(?:reais?)?\\s*(?:cada|a unidade|por unidade)?$`, 'i'));
    const nome = limpa(preco ? preco[1] : resto);
    if (nome.length < 2) return null;
    itens.push({ quantidade: q.quantidade, produto: nome, preco: preco ? achaValor(preco[2])?.valor ?? null : null });
  }
  return { itens, total };
}

function venda(t0, sem0, hoje = hojeNoBrasil()) {
  // o desconto dito sai da frase antes de ler valor e itens, e é abatido no fim
  const desc = descontoDito(t0);
  const t = desc ? desc.texto : t0;
  const sem = desc ? semAcento(t).toLowerCase() : sem0;
  // "cobrei 250 do Pedro": o cliente vem depois de "do/da"
  const cliente = nomeDepoisDe(t, ['pra', 'para', 'pro', 'p\\/'])
    ?? (/^cobrei\b/.test(sem) ? nomeDepoisDe(t, ['do', 'da', 'de']) : null);
  // "vendi 500 fiado": 500 é o VALOR, não quinhentas unidades de um produto
  // chamado "fiado". Forma de pagamento logo depois do número não é produto.
  const qtdDita = achaQuantidade(t);
  const produtoDito = produtoEntre(t, qtdDita);
  // (número sem produto depois dele é valor, não quantidade)
  const soPagamento = qtdDita && (!produtoDito
    || /^(fiado|parcelado|a vista|avista|vista|pix|no pix|dinheiro|cartao|no cartao|debito|credito|a prazo|prazo|no boleto|boleto)\b/.test(semAcento(produtoDito).toLowerCase()));
  const qtd = soPagamento ? null : qtdDita;
  const produto = soPagamento ? null : produtoDito;
  const unitario = precoUnitario(t) ?? (qtd ? unitarioLogoDepois(t, qtd, produto) : null);
  const parcelas = achaParcelas(t, MAX_PARCELAS_VENDA);
  const dia = achaDiaDeVencimento(t);
  const vencimentoEm = dataDita(t, hoje, { futuro: true });
  const aVista = A_VISTA.test(sem) && !A_PRAZO.test(sem);
  const aPrazo = A_PRAZO.test(sem);

  let valor = null;
  let quantidade = null;

  if (qtd && unitario !== null) {
    quantidade = qtd.quantidade;
    valor = Math.round(qtd.quantidade * unitario * 100) / 100;
  } else if (qtd) {
    // "vendi 3 camisetas por 150": 150 é o total. "vendi 500 cervejas": falta o preço.
    quantidade = qtd.quantidade;
    const total = valorDepoisDoProduto(t, qtd, produto);
    if (total !== null) valor = total;
  } else {
    valor = achaValor(t)?.valor ?? null;
  }

  // vários itens com quantidade: o total é o "por N" dito, ou a soma dos preços
  const multi = itensDitos(t);
  let itens;
  if (multi) {
    const todosComPreco = multi.itens.every((i) => i.preco !== null);
    const soma = todosComPreco ? Math.round(multi.itens.reduce((s, i) => s + i.quantidade * i.preco, 0) * 100) / 100 : null;
    valor = multi.total ?? soma;
    quantidade = null;
    // com preço em todos, os itens vão para a venda (uma linha cada, estoque de cada um)
    if (todosComPreco) itens = multi.itens.map((i) => ({ produto: i.produto, quantidade: i.quantidade, preco: i.preco }));
  }

  // desconto: abate do valor (o desconto em reais nunca passa do valor)
  let desconto;
  if (desc && valor !== null) {
    desconto = Math.min(valor, desc.valor ?? Math.round(valor * desc.pct) / 100);
    desconto = Math.round(desconto * 100) / 100;
    valor = Math.round((valor - desconto) * 100) / 100;
  }

  return {
    intencao: 'venda',
    valor,
    quantidade,
    precoUnitario: multi ? null : unitario,
    produto: multi ? multi.itens.map((i) => `${String(i.quantidade).replace('.', ',')} ${i.produto}`).join(' e ') : produto,
    ...(itens ? { itens } : {}),
    ...(desconto ? { desconto } : {}),
    cliente,
    parcelas,
    diaVencimento: dia,
    vencimentoEm: aVista ? null : vencimentoEm,
    aVista: aVista || undefined,
    aPrazo: aPrazo || undefined,
    recusa: recusaDoValor(valor) ?? recusaDeParcelasDeVenda(t),
    aviso: avisoDeParcelas(t, parcelas),
    // sem cliente é venda à vista; sem valor não dá para registrar; com
    // cliente e sem dizer como pagou, pergunta; fiado sem data, pergunta a data
    faltando: valor === null ? (quantidade ? ['precoUnitario'] : ['valor']) : faltaNaVenda({ cliente, aVista, aPrazo, parcelas, dia, vencimentoEm }),
  };
}

export function faltaNaVenda({ cliente, aVista, aPrazo, parcelas, dia, vencimentoEm }) {
  if (!cliente || aVista || parcelas || dia || vencimentoEm) return [];
  return aPrazo ? ['vencimento'] : ['forma'];
}

/**
 * Categoria do gasto a partir do que a pessoa escreveu.
 *
 * Sem isto tudo virava "outros", e aí o bloco "para onde foi o dinheiro" ficava
 * sem sentido: mercadoria é CUSTO do que se vendeu, aluguel é DESPESA. A
 * classificação mora aqui, não no colo do usuário.
 */
const PISTAS = [
  ['mercadoria', /\b(mercadorias?|produtos?|insumos?|materia prima|materia-prima|estoque|revenda|pecas?|reposicao)\b/],
  ['servico_terceiro', /\b(terceiro|freelancer|freela|prestador|servico de|contador|despachante)\b/],
  // o "salário" do dono: despesa da empresa, rendimento tributável dele — antes de "salario"
  ['prolabore', /\b(pro[\s-]?labore|prolabore|meu salario|retirada do dono|minha retirada)\b/],
  ['pessoal_neg', /\b(salario|funcionario|diarista|ajudante|folha|vale|13|ferias)\b/],
  ['estrutura', /\b(aluguel|condominio|energia|luz|agua|internet|telefone|celular|iptu|seguro|software|assinatura)\b/],
  ['impostos', /\b(imposto|das|simples|taxa|tarifa|inss|multa)\b/],
  ['transporte_neg', /\b(combustivel|gasolina|alcool|diesel|frete|entrega|uber|pedagio|estacionamento|manutencao)\b/],
  ['marketing', /\b(marketing|anuncio|anuncios|propaganda|impulsionar|panfleto|brinde)\b/],
];

export function categoriaDoGasto(texto) {
  const t = semAcento(String(texto ?? '')).toLowerCase();
  for (const [id, re] of PISTAS) if (re.test(t)) return id;
  return 'outros_neg';
}

// "comprei … pra pagar dia 30", "comprei fiado", "vence dia 10": ainda não saiu
const MARCA_A_PAGAR = /\bvence\w*\b|\bvencimento\b|\b(pra|para|a) pagar\b|\bfiado\b|\ba prazo\b|\bno boleto\b/;
// "paguei 500 pra Distribuidora" (sem dizer o quê) ou "paguei o boleto da…":
// é pagamento de conta que já estava anotada, se houver uma em aberto
const PAGA_CONTA = /\b(contas?|boletos?|faturas?|parcelas?|prestac\w*|divida|o que (eu )?devia|o que (eu )?devo)\b/;

/**
 * Gasto pago ou conta a pagar. `aPagar`: a frase diz que ainda não saiu
 * ("tenho que pagar", "vence dia 10") — sem data de vencimento, pergunta.
 */
function gasto(t, hoje, { aPagar: pedido = false } = {}) {
  const sem = semAcento(t).toLowerCase();
  const pagou = /^(paguei|gastei)\b/.test(sem);
  const aPagar = pedido || (!pagou && MARCA_A_PAGAR.test(sem));
  // datas não podem virar valor nem quantidade
  const base = t.replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, ' ').replace(/\b(em|daqui( a)?)\s+\d+\s+dias\b/gi, ' ');

  // "comprei 50 camisetas a 20 cada" é R$ 1.000, não R$ 50: o primeiro número é
  // quantidade. Mas "paguei 1200 aluguel" é R$ 1.200: aluguel não é produto.
  const qtd = achaQuantidade(base);
  const produto = qtd ? produtoEntre(base, qtd) : null;
  const unitario = qtd && produto ? precoUnitario(base) ?? unitarioLogoDepois(base, qtd, produto) : null;
  const depois = qtd && produto ? valorDepoisDoProduto(base, qtd, produto) : null;
  const conta = produto && ehConta(produto);
  let valor, quantidade = null, item = null;
  if (qtd && produto && unitario !== null) {
    valor = Math.round(qtd.quantidade * unitario * 100) / 100;       // "2 boletos de 300" = 600
    if (!conta) { quantidade = qtd.quantidade; item = produto; }
  } else if (qtd && produto && !conta && depois !== null) {
    valor = depois; quantidade = qtd.quantidade; item = produto;    // "comprei 3 kits por 150"
  } else if (qtd && produto && !conta && !pagou && !aPagar) {
    valor = null; quantidade = qtd.quantidade; item = produto;      // "comprei 50 camisetas": falta o preço
  } else {
    valor = achaValor(base)?.valor ?? null;
  }

  let fornecedor = fornecedorDe(t);
  const parcelas = achaParcelas(t);
  // "paguei 1200 de aluguel dia 10": pagou. O dia é o do pagamento (se já
  // passou neste mês), nunca vencimento — antes virava conta em aberto.
  const diaDito = achaDiaDeVencimento(t);
  const diaVencimento = pagou && !parcelas ? null : diaDito;
  const dataPagamento = pagou && !parcelas && diaDito && diaDito <= Number(hoje.slice(8, 10))
    ? `${hoje.slice(0, 8)}${String(diaDito).padStart(2, '0')}` : null;
  const vencimentoEm = aPagar ? dataDita(t, hoje, { futuro: true }) : null;
  let descricao = aPagar
    ? descricaoDaConta(t, fornecedor)
    : descricaoDaConta(t, fornecedor);
  // "a pagar 900 Distribuidora em 3x": o que sobrou é nome próprio — é o fornecedor
  if (aPagar && !fornecedor && descricao && /^[A-ZÀ-Ú][\wÀ-ú]*(\s+[A-ZÀ-Ú][\wÀ-ú]*)*$/.test(descricao) && categoriaDoGasto(descricao) === 'outros_neg') {
    fornecedor = descricao;
    descricao = null;
  }
  let categoria = categoriaDoGasto(fornecedor ? semOQueJaVirouCampo(t, fornecedor) : t);
  // comprar produto contado em unidade é comprar mercadoria
  if (item && categoria === 'outros_neg') categoria = 'mercadoria';

  // Conta a pagar sem data: pergunta. Nunca supor o vencimento.
  const faltando = valor === null ? [item ? 'precoUnitario' : 'valor']
    : (aPagar && !diaVencimento && !vencimentoEm ? ['vencimento'] : []);
  return {
    intencao: 'gasto',
    valor,
    quantidade,
    produto: item,
    precoUnitario: item ? (unitario ?? (valor ? Math.round((valor / quantidade) * 100) / 100 : null)) : null,
    descricao,
    categoria,
    fornecedor,
    parcelas,
    diaVencimento,
    vencimentoEm,
    aPagar,
    pagou,
    dataPagamento,
    // pagamento de conta já anotada: o servidor confere se o fornecedor tem conta em aberto
    pagaConta: pagou && !!fornecedor && !parcelas && !diaVencimento && (!descricao || PAGA_CONTA.test(sem)),
    recusa: recusaDoValor(valor),
    aviso: avisoDeParcelas(t, parcelas),
    faltando,
  };
}

/**
 * "vou receber 500 do João dia 10", "João vai me pagar 800 dia 15", "tenho a
 * receber 1200 da Maria": conta a receber. Sem data de vencimento, pergunta.
 */
function contaAReceber(t, hoje) {
  const base = t.replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, ' ');
  const valor = achaValor(base)?.valor ?? null;
  const sujeito = limpa(t).replace(/^(o|a)\s+/i, '')
    .match(/^([A-ZÀ-Ú][\wÀ-ú]*(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Ú][\wÀ-ú]*)*)\s+(?:vai|ficou de|combinou de)\s+me\s+pagar\b/);
  const cliente = sujeito ? limpa(sujeito[1]) : (nomeProprioDepoisDe(t, ['do', 'da', 'de', 'dos', 'das']) ?? nomeDepoisDe(t, ['do', 'da']));
  const diaVencimento = achaDiaDeVencimento(t);
  const vencimentoEm = dataDita(t, hoje, { futuro: true });
  const parcelas = achaParcelas(t, MAX_PARCELAS_VENDA);
  const faltando = valor === null ? ['valor'] : !cliente ? ['cliente'] : (!diaVencimento && !vencimentoEm ? ['vencimento'] : []);
  return {
    intencao: 'venda',
    aReceber: true,
    valor,
    quantidade: null,
    precoUnitario: null,
    produto: null,
    referencia: referenciaDe(t),
    cliente,
    parcelas,
    diaVencimento,
    vencimentoEm,
    recusa: recusaDoValor(valor) ?? recusaDeParcelasDeVenda(t),
    aviso: avisoDeParcelas(t, parcelas),
    faltando,
  };
}

/**
 * "aluguel de 1200 todo dia 10" → conta fixa mensal. Sem o dia, pergunta.
 * "paguei 1200 de aluguel todo mês dia 10" → fixa, e a deste mês já paga.
 * "recebo 800 do Carlos todo dia 5" → fixa a receber.
 */
function fixa(t, sem) {
  const entrada = /\b(recebo|receber|cobro|me paga|me pagam|mensalidade d[eo] cliente|entra)\b/.test(sem) && !/\b(pago|paguei|pagar)\b/.test(sem);
  const jaPagou = /^(paguei|gastei)\b/.test(sem);
  const base = t.replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, ' ')
    .replace(/\b(todo(s)?( o)? dia|dia)\s+\d{1,2}\b/gi, ' ');
  const valor = achaValor(base)?.valor ?? null;
  const m = sem.match(/\b(?:todo(?:s)?(?: o)? dia|dia)\s+(\d{1,2})\b/);
  const dia = m && Number(m[1]) >= 1 && Number(m[1]) <= 31 ? Number(m[1]) : null;
  const fornecedor = entrada ? null : fornecedorDe(t);
  const cliente = entrada ? (nomeProprioDepoisDe(t, ['do', 'da', 'de']) ?? nomeDepoisDe(t, ['do', 'da'])) : null;
  const semFixa = t.replace(/\b(todo(s)?( o)?( dia| mes| mês| os meses)|de cada m[eê]s|mensal(mente)?|conta fixa|despesa fixa|fixo)\b:?/gi, ' ')
    .replace(/\b(recebo|cobro|pago)\b/gi, ' ');
  let descricao = descricaoDaConta(semFixa, entrada ? cliente : fornecedor);
  if (descricao && cliente && descricao.includes(cliente)) descricao = limpa(descricao.replace(cliente, '').replace(/\s+(d[aeo])$/i, ''));
  const categoria = entrada ? 'venda' : categoriaDoGasto(semFixa);
  return {
    intencao: 'fixa',
    tipo: entrada ? 'entrada' : 'saida',
    valor,
    dia,
    descricao: descricao || null,
    categoria,
    fornecedor,
    cliente,
    jaPagou,
    recusa: recusaDoValor(valor),
    faltando: valor === null ? ['valor'] : dia === null ? ['dia_mes'] : [],
  };
}

/** "cadastrar fornecedor Distribuidora Silva" · "novo cliente Maria Souza" */
/**
 * "cadastrar cliente Ademar Freitas telefone 11 99999-8888"
 *
 * O telefone sai da frase ANTES do nome ser recortado, senão ele vira parte do
 * nome. Só vale para cliente: é dele que se cobra pelo WhatsApp.
 */
function cadastroDeNome(t, qual) {
  const tel = telefoneDito(t);
  const semTel = tel ? t.replace(tel.trecho, ' ') : t;
  const nome = limpa(semTel.replace(/^\S+\s+(o |a |um |uma |novo |nova )?(fornecedor|cliente)(es|s)?\s*:?\s*/i, ''))
    .replace(/[.!?;,-]+$/, '').slice(0, 80);
  return {
    intencao: qual === 'fornecedor' ? 'cadastro_fornecedor' : 'cadastro_cliente',
    nome: nome || null,
    telefone: qual === 'fornecedor' ? null : (tel?.numero ?? null),
    faltando: nome ? [] : ['nome'],
  };
}

/**
 * O telefone dentro de uma frase. Devolve o trecho exato (para recortar) e só
 * os dígitos. Exige a palavra "telefone/whatsapp/celular/fone/zap" ou o "+55"
 * na frente: sem isso, "cadastrar cliente Loja 2000" viraria telefone, e valor
 * solto é muito mais comum que número de telefone numa frase.
 */
function telefoneDito(t) {
  const m = String(t).match(
    /(?:\b(?:telefone|whatsapp|whats|zap|celular|fone|tel|contato)\b\s*(?:é|eh|:|=|-)?\s*|\+55\s*)((?:\+?55\s*)?(?:\(?\d{2}\)?[\s.-]*)?\d{4,5}[\s.-]*\d{4})\b/i);
  if (!m) return null;
  const numero = m[1].replace(/\D/g, '');
  if (numero.length < 10 || numero.length > 13) return null;
  return { trecho: m[0], numero };
}

/**
 * Junta a resposta curta ("10 reais cada") ao rascunho que estava esperando.
 * É o que faz a conversa ter memória sem precisar de modelo.
 */
export function completa(rascunho, resposta) {
  const r = { ...rascunho };
  const faltava = r.faltando?.[0];
  if (!faltava) return r;

  // Qual dos clientes com o mesmo nome. Aceita o número da lista ("2") ou o
  // nome escrito por extenso — as duas coisas que a pessoa faz naturalmente.
  if (faltava === 'qual_cliente') {
    const lista = r.candidatos ?? [];
    const t = limpa(resposta).replace(/[.!?)]+$/, '');
    const so = t.match(/^(\d{1,2})$/);
    let achado = so ? lista[Number(so[1]) - 1] : null;
    if (!achado) {
      const alvo = semAcento(t).toLowerCase();
      achado = lista.find((x) => semAcento(x.nome).toLowerCase() === alvo)
        ?? lista.filter((x) => semAcento(x.nome).toLowerCase().includes(alvo) && alvo.length >= 3);
      if (Array.isArray(achado)) achado = achado.length === 1 ? achado[0] : null;
    }
    if (!achado) return r;          // resposta que não resolve: a pergunta fica de pé
    r.cliente = achado.nome;
    r.clienteId = achado.id;
    delete r.candidatos;
    r.faltando = [];
    return r;
  }

  // Qual dos produtos que começam com o nome dito ("camisetas" → preta ou
  // branca). Escolhido, o preço vem do cadastro — perguntar o preço de um
  // produto que tem preço seria pedir o que o sistema já sabe.
  if (faltava === 'qual_produto') {
    const lista = r.candidatosProduto ?? [];
    const t = limpa(resposta).replace(/[.!?)]+$/, '');
    const so = t.match(/^(\d{1,2})$/);
    let achado = so ? lista[Number(so[1]) - 1] : null;
    if (!achado) {
      const alvo = semAcento(t).toLowerCase();
      achado = lista.find((x) => semAcento(x.nome).toLowerCase() === alvo)
        ?? lista.filter((x) => semAcento(x.nome).toLowerCase().includes(alvo) && alvo.length >= 3);
      if (Array.isArray(achado)) achado = achado.length === 1 ? achado[0] : null;
    }
    if (!achado) return r;
    r.produto = achado.nome;
    if ((r.precoUnitario === null || r.precoUnitario === undefined) && achado.preco > 0 && r.quantidade) {
      r.precoUnitario = achado.preco;
      r.valor = Math.round(r.quantidade * achado.preco * 100) / 100;
      r.doCadastro = true;
    }
    delete r.candidatosProduto;
    r.faltando = r.valor === null || r.valor === undefined ? ['precoUnitario'] : faltaNaVenda({ ...r, dia: r.diaVencimento });
    return r;
  }

  if (faltava === 'precoUnitario') {
    const unit = precoUnitario(resposta) ?? achaValor(resposta)?.valor ?? null;
    if (unit === null) return r;
    r.precoUnitario = unit;
    r.valor = Math.round((r.quantidade ?? 1) * unit * 100) / 100;
    r.faltando = r.intencao === 'venda' ? faltaNaVenda({ ...r, dia: r.diaVencimento }) : [];
    return r;
  }

  if (faltava === 'forma') {
    const f = respostaDaForma(resposta);
    if (!f) return r;
    if (f === 'vista') { r.aVista = true; r.faltando = []; }
    else { r.aPrazo = true; r.faltando = ['vencimento']; }
    return r;
  }

  if (faltava === 'valor') {
    const valor = achaValor(resposta)?.valor ?? null;
    if (valor === null) return r;
    r.valor = valor;
    r.recusa = recusaDoValor(valor);
    r.faltando = r.aReceber && !r.cliente ? ['cliente']
      : r.intencao === 'venda' && !r.aReceber ? faltaNaVenda({ ...r, dia: r.diaVencimento })
      : r.intencao === 'fixa' && !r.dia ? ['dia_mes']
        : (r.aPagar || r.aReceber) && !r.diaVencimento && !r.vencimentoEm ? ['vencimento'] : [];
    return r;
  }

  if (faltava === 'quantidade') {
    const m = semAcento(limpa(resposta)).match(/^\D{0,12}?(\d{1,6}(?:[.,]\d{1,3})?)\b/);
    if (!m) return r;
    r.quantidade = Number(m[1].replace(',', '.'));
    r.faltando = r.produto ? [] : ['produto'];
    return r;
  }

  if (faltava === 'produto') {
    const nome = limpa(resposta).replace(/^(o|a|os|as)\s+/i, '').replace(/[.!?]+$/, '');
    if (!nome || /^\d+$/.test(nome) || nome.length > 60) return r;
    r.produto = nome;
    if (r.intencao === 'produto') r.nome = nome;
    r.faltando = [];
    return r;
  }

  if (faltava === 'vencimento') {
    const sem = semAcento(limpa(resposta)).toLowerCase();
    if (/\b(nao sei|nao lembro|sei la|nao tem|sem data|nao tinha)\b/.test(sem)) {
      r.semData = true;
      r.faltando = [];
      return r;
    }
    const futuro = r.intencao === 'gasto' || r.intencao === 'venda' || r.aReceber === true;
    const data = dataDita(resposta, r.hoje ?? hojeNoBrasil(), { futuro });
    const dia = achaDiaDeVencimento(resposta) ?? (/^\s*\d{1,2}\s*$/.test(sem) ? Number(sem.trim()) : null);
    if (data) r.vencimentoEm = data;
    else if (dia && dia >= 1 && dia <= 31) r.diaVencimento = dia;
    else return r;
    r.faltando = [];
    return r;
  }

  if (faltava === 'dia_mes') {
    const m = semAcento(limpa(resposta)).toLowerCase().match(/^(?:todo\s+)?(?:dia\s+)?(\d{1,2})\b/);
    const d = m ? Number(m[1]) : null;
    if (!d || d < 1 || d > 31) return r;
    r.dia = d;
    r.faltando = [];
    return r;
  }

  if (faltava === 'email') {
    const m = String(resposta ?? '').match(/([^\s<>()]+@[^\s<>()]+\.[^\s<>()]+)/);
    if (!m) return r;
    r.email = m[1].replace(/[.,;:]+$/, '');
    r.faltando = [];
    return r;
  }

  if (faltava === 'nome') {
    const nome = limpa(resposta).replace(/[.!?]+$/, '');
    if (!nome || /^\d+$/.test(nome) || nome.length > 80) return r;
    r.nome = nome;
    r.faltando = [];
    return r;
  }

  if (faltava === 'cliente') {
    const nome = limpa(resposta).replace(/^(o|a)\s+/i, '');
    if (!nome || /\d/.test(nome)) return r;
    r.cliente = nome.split(/\s+/).slice(0, 3).join(' ');
    r.faltando = r.aReceber && !r.diaVencimento && !r.vencimentoEm ? ['vencimento'] : [];
    return r;
  }

  return r;
}

const dinheiroCurto = (v) => `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** A pergunta que falta fazer, em português de gente. */
export function perguntaDoQueFalta(rascunho) {
  switch (rascunho.faltando?.[0]) {
    case 'precoUnitario':
      if (rascunho.intencao === 'gasto') return rascunho.produto ? `Quanto custou cada ${rascunho.produto.replace(/s$/, '')}?` : 'Quanto foi?';
      return rascunho.produto
        ? `Por quanto você vendeu cada ${rascunho.produto.replace(/s$/, '')}?`
        : 'Por quanto cada um?';
    case 'valor':
      if (rascunho.intencao === 'caixa') return 'Quanto tem no caixa hoje?';
      if (rascunho.intencao === 'recebimento') return rascunho.cliente ? `Quanto ${rascunho.cliente} pagou?` : 'Quanto você recebeu?';
      if (rascunho.aReceber) return 'Quanto você vai receber?';
      if (rascunho.aPagar) return 'De quanto é a conta?';
      if (rascunho.intencao === 'fixa') return `De quanto é${rascunho.descricao ? ` ${rascunho.descricao}` : ' a conta fixa'}?`;
      return rascunho.intencao === 'gasto' ? 'Quanto foi?' : 'Por quanto você vendeu?';
    case 'cliente':
      if (rascunho.aReceber) return 'De quem você vai receber?';
      return rascunho.intencao === 'nao_pagou' ? 'Quem não pagou?' : 'Quem te pagou?';
    case 'qual_produto': {
      const lista = (rascunho.candidatosProduto ?? []).map((p, i) => `${i + 1}. ${p.nome}`).join('\n');
      return `Qual produto?\n\n${lista}\n\nResponda com o número ou o nome.`;
    }
    case 'qual_cliente': {
      // a resposta anterior não resolveu: repete a lista em vez de repetir
      // "qual deles?" sem as opções, que obrigaria a pessoa a rolar a conversa
      const lista = (rascunho.candidatos ?? []).map((c, i) => `${i + 1}. ${c.nome}`).join('\n');
      return `Qual deles?\n\n${lista}\n\nResponda com o número ou o nome completo.`;
    }
    case 'forma':
      return `${rascunho.cliente} já te pagou os ${dinheiroCurto(rascunho.valor)} ou vai pagar depois?`;
    case 'dia_mes':
      return `Que dia do mês ela vence${rascunho.descricao ? ` (${rascunho.descricao})` : ''}? Ex.: _dia 10_`;
    case 'nome':
      return rascunho.intencao === 'cadastro_fornecedor' ? 'Qual o nome do fornecedor?' : 'Qual o nome do cliente?';
    case 'email':
      return 'Qual é o e-mail? Ex.: _meu email é ana@gmail.com_';
    case 'vencimento':
      if (rascunho.intencao === 'gasto' || rascunho.aReceber || (rascunho.intencao === 'venda' && rascunho.aPrazo)) {
        const receber = rascunho.aReceber || rascunho.intencao === 'venda';
        const qual = receber ? 'o recebimento' : 'a conta';
        const valor = rascunho.valor ? ` de ${dinheiroCurto(rascunho.valor)}` : '';
        const oque = rascunho.descricao ? ` (${rascunho.descricao})` : '';
        const quem = receber
          ? (rascunho.cliente ? ` de ${rascunho.cliente}` : '')
          : (rascunho.fornecedor ? ` para ${rascunho.fornecedor}` : '');
        return `Quando vence ${rascunho.parcelas ? `a primeira parcela ${receber ? 'do recebimento' : 'da conta'}` : qual}${valor}${oque}${quem}? ` +
          'Ex.: _dia 10_, _15/10_, _amanhã_ — ou _não sei_.';
      }
      return `Qual era a data de vencimento${rascunho.valor ? ` dos ${dinheiroCurto(rascunho.valor)}` : ''}${rascunho.cliente ? ` de ${rascunho.cliente}` : ''}? ` +
        'Ex.: _dia 10_, _15/08_ — ou _não sei_.';
    case 'correcao':
      return 'O que eu corrijo no último lançamento? Ex.: _era 900_ · _era pro Pedro_';
    case 'quantidade':
      return rascunho.intencao === 'minimo'
        ? 'Com quantas unidades eu te aviso?'
        : 'Quantas unidades?';
    case 'produto':
      return 'Qual produto?';
    default:
      return null;
  }
}
