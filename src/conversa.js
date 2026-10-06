/**
 * Máquina de estados do onboarding.
 *
 * Começa pelo NEGÓCIO: o produto é para microempresário e autônomo. O
 * acompanhamento pessoal existe, mas é opcional e vem no fim.
 *
 * É uma função pura: recebe o estado e o que a pessoa mandou, devolve o estado
 * novo e o que responder. Não fala com a rede, não lê ambiente — por isso dá
 * para testar a conversa inteira sem a Meta.
 */

import { VERSAO_TERMOS, textoDoAceite, BOTOES_ACEITE } from './juridico.js';
import { PLANOS, ORDEM } from './planos.js';

export const TIPOS_NEGOCIO = [
  { id: 'produto', titulo: 'Vendo produtos', rotulo: 'produtos' },
  { id: 'servico', titulo: 'Presto serviço', rotulo: 'serviços' },
  { id: 'ambos', titulo: 'Os dois', rotulo: 'produtos e serviços' },
];

export const TETO_MEI = 81000;

const botoes = (corpo, lista) => ({ tipo: 'botoes', corpo, botoes: lista });

const perguntaTipo = () =>
  botoes('E o que você faz?', TIPOS_NEGOCIO.map(({ id, titulo }) => ({ id, titulo })));

const perguntaMei = () =>
  botoes('Você é MEI?', [
    { id: 'mei_sim', titulo: 'Sou MEI' },
    { id: 'mei_nao', titulo: 'Não sou' },
    { id: 'mei_talvez', titulo: 'Não sei' },
  ]);

const perguntaPessoal = () =>
  botoes(
    'Quer que eu acompanhe também os seus gastos pessoais, separados dos do negócio?',
    [
      { id: 'pessoal_sim', titulo: 'Sim, também' },
      { id: 'pessoal_nao', titulo: 'Só o negócio' },
    ],
  );

function resumo(conta) {
  const tipo = TIPOS_NEGOCIO.find((t) => t.id === conta.negocioTipo);
  const linhas = [
    `*${conta.titular}*, tudo pronto no *Zappy Core*.`,
    '',
    `Negócio: ${conta.negocioNome}`,
    `Vende: ${tipo ? tipo.rotulo : '—'}`,
  ];

  if (conta.mei === true) {
    linhas.push(`MEI: sim — eu aviso quando você chegar perto dos R$ ${TETO_MEI.toLocaleString('pt-BR')}`);
  } else if (conta.mei === false) {
    linhas.push('MEI: não');
  }

  if (conta.usaPessoal) linhas.push('Gastos pessoais: separados, só você vê');

  // sem teste grátis: a conta libera quando o primeiro pagamento é confirmado
  const entrada = PLANOS[ORDEM[0]];
  linhas.push('', `🔑 Para liberar o sistema, escolha o seu plano — a partir de R$ ${entrada.mensal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}/mês. ` +
    'Mande _planos_ que eu te mando o link. Pagou, libera na hora.',
  '', 'Depois, mande _senha_ para criar o seu login no computador.');
  linhas.push(
    '',
    'Com o plano ativo é só mandar. Tipo:',
    '_vendi 500 pro João_',
    '_paguei 120 de material_',
  );
  return { tipo: 'texto', corpo: linhas.join('\n') };
}

/**
 * O cadastro começa pelo aceite. Até o nome é dado pessoal: sem aceite, nada é
 * perguntado e nada é gravado (SEGURANCA.md: "aceite dos termos como portão").
 */
export function inicia() {
  return {
    passo: 'termos',
    conta: {
      termosVersao: null,
      termosEm: null,
      titular: null,
      negocioNome: null,
      negocioTipo: null,
      mei: null,
      usaPessoal: false,
    },
  };
}

/** A primeira mensagem: o que é o serviço e o pedido de aceite, com os botões. */
export function saudacao(base = '') {
  return botoes(
    'Oi! Aqui é o *Zappy Core*. Eu cuido da gestão do seu negócio aqui pelo WhatsApp — venda, gasto, estoque, quem te deve.\n\n' + textoDoAceite(base),
    BOTOES_ACEITE,
  );
}

const pedeNome = () => msg('Combinado. Pra começar: como você quer ser chamado?');
const aceitou = (texto, id) => id === 'termos_aceito' || /^(aceito|concordo|sim,? aceito)\b/i.test(texto);
const recusou = (texto, id) => id === 'termos_recuso' || /^(nao|não|agora nao|agora não|recuso)\b/i.test(texto);

/**
 * @param estado  o estado atual
 * @param entrada { tipo: 'texto'|'escolha', texto?, id? }
 * @returns { estado, saidas: [] }
 */
/**
 * Quem DIGITA a resposta em vez de tocar no botão ("Os dois", "sou MEI")
 * ficava preso na mesma pergunta. O texto vira o botão equivalente; o que não
 * for claramente uma das opções continua repetindo a pergunta.
 */
function botaoPeloTexto(passo, texto) {
  const t = texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[.!]+$/, '').trim();
  if (passo === 'tipo_negocio') {
    if (/^(os dois|ambos|as duas coisas|os 2|dois|produtos? e servicos?)$/.test(t)) return 'ambos';
    if (/^(vendo produtos?|produtos?|vendo)$/.test(t)) return 'produto';
    if (/^(presto servicos?|servicos?|presto)$/.test(t)) return 'servico';
  }
  if (passo === 'mei') {
    if (/^(nao sei|sei nao|talvez)$/.test(t)) return 'mei_talvez';
    if (/^(sou mei|sim|sou|sim,? sou( mei)?|mei)$/.test(t)) return 'mei_sim';
    if (/^(nao sou|nao|nao sou mei)$/.test(t)) return 'mei_nao';
  }
  if (passo === 'pessoal') {
    if (/^(sim,? tambem|sim|tambem|quero)$/.test(t)) return 'pessoal_sim';
    if (/^(so o negocio|nao|so negocio|nao quero)$/.test(t)) return 'pessoal_nao';
  }
  return null;
}

export function responde(estado, entrada) {
  const e = clonado(estado);
  const texto = (entrada.texto ?? '').trim();
  const id = entrada.id ?? botaoPeloTexto(estado.passo, texto);

  switch (e.passo) {
    case 'termos': {
      if (aceitou(texto, id)) {
        e.conta.termosVersao = VERSAO_TERMOS;
        e.conta.termosEm = new Date().toISOString();
        e.passo = 'nome';
        return { estado: e, saidas: [pedeNome()] };
      }
      if (recusou(texto, id)) {
        return {
          estado: e,
          saidas: [msg('Tudo bem. Sem o aceite eu não guardo nada seu — nem o nome. Se mudar de ideia, é só mandar *aceito*.')],
        };
      }
      return { estado: e, saidas: [botoes('Para começar eu preciso do seu aceite nos termos e na política de privacidade.', BOTOES_ACEITE)] };
    }

    case 'nome': {
      if (!texto) return { estado: e, saidas: [msg('Não peguei o nome. Como quer ser chamado?')] };
      e.conta.titular = limpo(texto);
      e.passo = 'nome_negocio';
      return {
        estado: e,
        saidas: [msg(`Prazer, ${e.conta.titular}. E o seu negócio, como chama?`)],
      };
    }

    case 'nome_negocio': {
      if (!texto) return { estado: e, saidas: [msg('Qual o nome do negócio?')] };
      e.conta.negocioNome = limpo(texto, 60);
      e.passo = 'tipo_negocio';
      return { estado: e, saidas: [perguntaTipo()] };
    }

    case 'tipo_negocio': {
      const t = TIPOS_NEGOCIO.find((x) => x.id === id);
      if (!t) return { estado: e, saidas: [perguntaTipo()] };
      e.conta.negocioTipo = t.id;
      e.passo = 'mei';
      return { estado: e, saidas: [perguntaMei()] };
    }

    case 'mei': {
      if (id === 'mei_sim') e.conta.mei = true;
      else if (id === 'mei_nao') e.conta.mei = false;
      else if (id === 'mei_talvez') e.conta.mei = null;
      else return { estado: e, saidas: [perguntaMei()] };

      e.passo = 'pessoal';
      const saidas = [];
      if (e.conta.mei === null) {
        saidas.push(msg('Sem problema — dá para acertar isso depois.'));
      }
      saidas.push(perguntaPessoal());
      return { estado: e, saidas };
    }

    case 'pessoal': {
      if (id === 'pessoal_sim') e.conta.usaPessoal = true;
      else if (id === 'pessoal_nao') e.conta.usaPessoal = false;
      else return { estado: e, saidas: [perguntaPessoal()] };

      e.passo = 'pronto';
      return { estado: e, saidas: [resumo(e.conta)] };
    }

    default:
      return { estado: e, saidas: [] };
  }
}

export function terminou(estado) {
  return estado.passo === 'pronto';
}

const msg = (corpo) => ({ tipo: 'texto', corpo });

function limpo(texto, max = 40) {
  const t = texto.replace(/\s+/g, ' ').trim().slice(0, max);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function clonado(estado) {
  return JSON.parse(JSON.stringify(estado));
}
