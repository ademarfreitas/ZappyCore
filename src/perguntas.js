/**
 * "Pergunte à sua empresa" — a parte que ENTENDE a pergunta.
 *
 * Regras, não modelo: a pergunta vira { tipo, periodo, filtros } e cada tipo
 * tem uma consulta fixa em perguntas-dados.js. A resposta sai do banco — não
 * existe caminho em que um número seja escrito por IA. Pergunta que as regras
 * não entendem recebe "não entendi" com exemplos, nunca um chute.
 *
 * Função pura (recebe `hoje`), testada em testes/perguntas.test.mjs.
 */
import { somaMeses } from './negocio.js';

const semAcento = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '');
const norm = (t) => semAcento(String(t ?? '')).toLowerCase().replace(/[?!.]+/g, ' ').replace(/\s+/g, ' ').trim();
const DIA = 86400000;
export const emDias = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * DIA).toISOString().slice(0, 10);
const fimDoMes = (iso) => { const [a, m] = iso.split('-').map(Number); return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10); };
const inicioDoMes = (iso) => `${iso.slice(0, 7)}-01`;

export const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const NOME_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const NUMERO = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, doze: 12, quinze: 15, trinta: 30, sessenta: 60, noventa: 90 };
const n = (s) => (NUMERO[s] ?? Number(s));

/** Mês pelo nome: o mais recente que já começou, a não ser que a frase olhe para frente. */
function mesNomeado(sem, hoje, futuro) {
  const m = sem.match(new RegExp(`\\b(${MESES.join('|')})\\b(?:\\s+de\\s+(\\d{4}))?`));
  if (!m) return null;
  const mes = MESES.indexOf(m[1]) + 1;
  let ano = m[2] ? Number(m[2]) : Number(hoje.slice(0, 4));
  const atual = Number(hoje.slice(5, 7));
  if (!m[2]) {
    if (futuro && mes < atual) ano += 1;          // "contas de janeiro", dito em setembro, é o próximo
    if (!futuro && mes > atual) ano -= 1;         // "quanto entrou em novembro", dito em setembro, foi o passado
  }
  const de = `${ano}-${String(mes).padStart(2, '0')}-01`;
  return { de, ate: fimDoMes(de), rotulo: `${NOME_MES[mes - 1]}${m[2] || ano !== Number(hoje.slice(0, 4)) ? ` de ${ano}` : ''}` };
}

/**
 * O período que a frase pede. `padrao`: 'mes' (o que já aconteceu) ou
 * 'proximos7' (o que vem). `futuro`: a frase é sobre o que vai vencer.
 */
export function periodoDa(sem, hoje, padrao = 'mes', futuro = false) {
  const semana0 = emDias(hoje, -((new Date(Date.parse(`${hoje}T12:00:00Z`)).getUTCDay() + 6) % 7));
  let m;
  if ((m = sem.match(/\bentre (?:o )?dia (\d{1,2}) e (?:o )?(?:dia )?(\d{1,2}) de (\w+)/)) || (m = sem.match(/\bentre (\d{1,2}) e (\d{1,2}) de (\w+)/))) {
    const mes = mesNomeado(m[3], hoje, futuro);
    if (mes) {
      const p = (d) => `${mes.de.slice(0, 8)}${String(Math.min(Number(d), Number(mes.ate.slice(8)))).padStart(2, '0')}`;
      return { de: p(m[1]), ate: p(m[2]), rotulo: `de ${m[1]} a ${m[2]} de ${mes.rotulo}` };
    }
  }
  if (/\bhoje\b/.test(sem)) return { de: hoje, ate: hoje, rotulo: 'hoje' };
  if (/\bontem\b/.test(sem)) return { de: emDias(hoje, -1), ate: emDias(hoje, -1), rotulo: 'ontem' };
  if (/\bamanha\b/.test(sem)) return { de: emDias(hoje, 1), ate: emDias(hoje, 1), rotulo: 'amanhã' };
  if ((m = sem.match(/\bproxim[oa]s? (\d+|\w+) dias\b/)) && n(m[1])) return { de: hoje, ate: emDias(hoje, n(m[1])), rotulo: `nos próximos ${n(m[1])} dias` };
  if ((m = sem.match(/\bultim[oa]s? (\d+|\w+) dias\b/)) && n(m[1])) return { de: emDias(hoje, -n(m[1]) + 1), ate: hoje, rotulo: `nos últimos ${n(m[1])} dias` };
  if ((m = sem.match(/\bultim[oa]s? (\d+|\w+) mes(es)?\b/)) && n(m[1])) {
    const de = inicioDoMes(somaMeses(inicioDoMes(hoje), -(n(m[1]) - 1)));
    return { de, ate: hoje, rotulo: `nos últimos ${n(m[1])} meses` };
  }
  if (/\b(semana passada|ultima semana)\b/.test(sem)) return { de: emDias(semana0, -7), ate: emDias(semana0, -1), rotulo: 'na semana passada' };
  if (/\b(proxima semana|semana que vem)\b/.test(sem)) return { de: emDias(semana0, 7), ate: emDias(semana0, 13), rotulo: 'na próxima semana' };
  if (/\b(esta|essa|nesta|nessa|da) semana\b|\bsemana\b/.test(sem)) return { de: futuro ? hoje : semana0, ate: emDias(semana0, 6), rotulo: 'esta semana' };
  if (/\b(mes passado|ultimo mes|mes anterior)\b/.test(sem)) {
    const de = inicioDoMes(somaMeses(inicioDoMes(hoje), -1));
    return { de, ate: fimDoMes(de), rotulo: 'no mês passado' };
  }
  if (/\b(proximo mes|mes que vem)\b/.test(sem)) {
    const de = inicioDoMes(somaMeses(inicioDoMes(hoje), 1));
    return { de, ate: fimDoMes(de), rotulo: 'no mês que vem' };
  }
  const nomeado = mesNomeado(sem, hoje, futuro);
  if (nomeado) return { ...nomeado, rotulo: `em ${nomeado.rotulo}` };
  if (/\b(este|esse|neste|nesse) ano\b|\bno ano\b/.test(sem)) return { de: `${hoje.slice(0, 4)}-01-01`, ate: hoje, rotulo: 'este ano' };
  if (/\b(este|esse|neste|nesse|do|no) mes\b/.test(sem) || padrao === 'mes') {
    return futuro
      ? { de: hoje, ate: fimDoMes(hoje), rotulo: 'até o fim do mês' }
      : { de: inicioDoMes(hoje), ate: hoje, rotulo: 'este mês' };
  }
  return { de: hoje, ate: emDias(hoje, 7), rotulo: 'nos próximos 7 dias' };
}

/** Parece pergunta? (para não confundir "quanto entrou" com "entrou 300 do João") */
export function ehPergunta(texto) {
  const sem = norm(texto);
  return /\?\s*$/.test(String(texto ?? '').trim())
    || /^(quanto|quantos|quantas|quem|qual|quais|como|onde|quando|me (mostra|mostre|diz|diga|fala)|mostr[ae]|lista|liste|ha quanto|tem alguem|tenho (conta|algo))\b/.test(sem)
    || /^se eu\b/.test(sem);
}

/**
 * { tipo, periodo, ... } ou null. Só classifica o que parece pergunta.
 * `tipo` é um de TIPOS; o resto são filtros.
 */
export function qualPergunta(texto, hoje) {
  if (!ehPergunta(texto)) return null;
  const sem = norm(texto);
  const per = (padrao, futuro) => periodoDa(sem, hoje, padrao, futuro);
  let m;

  if (/^se eu pagar (todas |todos )?(as |os )?(minhas )?(contas|boletos)/.test(sem) || /\bpagar (todas )?(as )?contas\b.*\b(sobra|sobrar|fica|ficar)\b/.test(sem)) {
    return { tipo: 'sobra_se_pagar', periodo: per('mes', true) };
  }
  if (/^se eu\b/.test(sem)) return null; // simulação: cenario.js

  // "quanto o João me deve?", "quanto a Maria Souza deve?", "o Pedro me deve
  // quanto?" — o nome sai do texto original (com maiúscula e acento)
  const orig = String(texto ?? '').replace(/[?!.]+/g, ' ').replace(/\s+/g, ' ').trim();
  const NOME = '([A-ZÀ-Ú][\\wÀ-ú]*(?:\\s+(?:d[aeo]s?\\s+)?[A-ZÀ-Ú][\\wÀ-ú]*)*)';
  // sem /i: é a maiúscula que diz onde o nome acaba ("João me deve")
  m = orig.match(new RegExp(`^[Qq]uanto (?:(?:que|é que) )?(?:o |a |os |as )?${NOME} (?:ainda )?(?:me )?(?:deve|t[aá] me devendo|est[aá] me devendo|tem (?:pra|para|a) (?:me )?pagar)\\b`))
    ?? orig.match(new RegExp(`^(?:[OoAa] )?${NOME} (?:ainda )?me deve quanto\\b`))
    // em minúscula ("quanto o joão me deve"): o artigo marca o começo, o verbo o fim
    ?? orig.match(/^[Qq]uanto (?:o|a) ((?:(?!me\b|deve\b|t[aá]\b|est[aá]\b|ainda\b)[\wÀ-ú]+ ?){1,4}) (?:ainda )?(?:me )?(?:deve|t[aá] me devendo|est[aá] me devendo)\b/);
  if (m && !/^(eu|ele|ela|voce|você|cada|todo|todos|pessoal|povo|galera|clientes?|mundo|gente)$/i.test(m[1].trim())) return { tipo: 'a_receber', cliente: m[1].trim() };

  // inadimplência
  if (/\b(ha|a) mais tempo\b|\bmais antig|\bdevendo faz mais|\bmais velh/.test(sem) && /\bdev|atras|inadimpl/.test(sem)) return { tipo: 'mais_antigo' };
  if (/\bmais atras\w*|\bquem mais atrasa|\bpiores? pagador|\batrasam mais\b|\bmais demora\w* (pra|para) pagar/.test(sem)) return { tipo: 'mais_atrasam' };
  if (/\btaxa de (recebimento|inadimplencia)|\bem dia\b.*\b(recebo|pagam|pagaram)|\b(recebo|pagam) em dia/.test(sem)) return { tipo: 'taxa_recebimento' };
  if (/\bvencido por cliente|\bpor cliente\b.*\bvencid|\bvencid\w* de cada cliente/.test(sem)) return { tipo: 'inadimplentes', porCliente: true };
  if (/\binadimpl|\b(esta|estao|ta|tao|anda|andam) (me )?devendo\b|\bme deve(m)?\b|\batrasad[oa]s?\b|\bem atraso\b|\bdevedor/.test(sem)
      && !/\bcontas? (atrasad|em atraso)|\bboleto/.test(sem)) {
    if (/\bquanto\b/.test(sem) && !/\bpor cliente|\bcada\b/.test(sem)) return { tipo: 'vencido_total' };
    const f = { tipo: 'inadimplentes' };
    if ((m = sem.match(/\b(ha )?mais de (\d+|\w+) dias?\b/)) && n(m[2])) f.minDias = n(m[2]);
    if (/\bentre\b/.test(sem)) { const p = per('mes'); if (p.rotulo.startsWith('de ')) f.periodo = p; }
    return f;
  }

  // contas e vencimentos
  if (/\b(cobrancas?|recebimentos?|parcelas?) (que )?(vencem|vence|vao vencer|a vencer|pra vencer)|\bvai (me )?entrar\b|\bvou receber\b/.test(sem)) {
    return { tipo: 'vencimentos', lado: 'entrada', periodo: per('proximos7', true) };
  }
  if (/\b(contas?|boletos?|pagamentos?) (que )?(vencem|vence|vao vencer|a vencer|pra vencer)|\bo que vence\b|\bvence (hoje|amanha|esta semana)/.test(sem)) {
    return { tipo: 'vencimentos', lado: /\bcontas?|boletos?|pagamentos?/.test(sem) ? 'saida' : 'ambos', periodo: per('proximos7', true) };
  }
  if (/\bquanto (eu )?(tenho|tem|falta|vou|ainda tenho) (pra |para |a )?receber\b|\btotal a receber\b|\bquanto (me )?devem\b|\ba receber\b/.test(sem)) {
    return { tipo: 'a_receber' };
  }
  // a quem eu devo: "quanto devo pra cada fornecedor?", "a quem eu devo?"
  const devo = /\b(devo|devendo|a pagar|falta pagar|tenho (que|de|pra|para) pagar|em aberto)\b/.test(sem);
  if ((devo && /\b(cada|por|todos os|meus) fornecedor|\bfornecedores\b/.test(sem)) || /^(a )?quem (eu )?(devo|estou devendo|to devendo)\b/.test(sem)) {
    return { tipo: 'a_pagar_fornecedores' };
  }
  // "quanto devo pra Distribuidora Silva?": o nome sai do texto com acento
  if (devo && /\bquanto\b/.test(sem)) {
    // o nome vem depois do verbo, e fica como foi escrito ("Enel", não "enel")
    const escrito = String(texto ?? '').replace(/[?!.]+/g, ' ').replace(/\s+/g, ' ').trim();
    const resto = escrito.replace(/^.*\b(devo|devendo|pagar|aberto)\b\s*/i, '');
    const m2 = resto.match(/^(?:pra|para|pro|ao|à|a|com|da|do|de|na|no)\s+(?:o |a )?([a-z0-9à-ú&'.-]+(?:\s+[a-z0-9à-ú&'.-]+){0,5})$/i);
    const nome = m2?.[1]?.trim();
    const PALAVRA = /^(pagar|mim|este|esse|esta|essa|semana|mes|mês|hoje|amanha|amanhã|todos|todo|tudo|ele|ela|eles|elas|fornecedores?|contas?|boletos?|proxim\w*|próxim\w*)\b/;
    if (nome && !PALAVRA.test(nome) && !/\b(semana|mes|mês|dias?|hoje|amanha|amanhã)\b/.test(nome)) return { tipo: 'a_pagar', fornecedor: nome, periodo: null };
  }
  if (/\bcomprometid/.test(sem)) return { tipo: 'a_pagar', periodo: /\bmes que vem|proximo mes/.test(sem) || !/\bmes\b|semana/.test(sem) ? periodoDa('proximo mes', hoje) : per('mes', true) };
  if (/\bquanto (eu )?(tenho|preciso|vou|devo|falta)( ainda)? (pra |para |a )?pagar\b|\bquanto devo\b|\bcontas a pagar\b|\ba pagar\b/.test(sem)) {
    const temPeriodo = /\b(hoje|amanha|semana|mes|dias|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/.test(sem);
    return { tipo: 'a_pagar', periodo: temPeriodo ? per('mes', true) : null };
  }

  // caixa
  if (/\bse eu pagar\b/.test(sem)) return { tipo: 'sobra_se_pagar', periodo: per('mes', true) };
  if (/\bcomo (esta|ta|fica|vai|vai estar|vai ficar) (o |meu )?caixa\b|\bcaixa (pr[oa]s?|nos|para os|dos) proxim|\bvai faltar (dinheiro|caixa)\b|\bvou ter dinheiro\b|\bprevisao de caixa\b|\bfluxo de caixa\b/.test(sem)) {
    m = sem.match(/\bproxim[oa]s? (\d+|\w+) dias\b/);
    return { tipo: 'caixa_futuro', dias: m && n(m[1]) ? n(m[1]) : 30 };
  }
  if (/\b(qual|quanto) (e |eh )?(o )?(meu )?saldo\b|\bquanto tenho (no|em) caixa\b|\bquanto (tenho|tem) (no banco|na conta)\b/.test(sem)) return { tipo: 'saldo' };

  // resultado do período
  if (/\blucr|\bresultado\b|\bsobrou\b|\bdeu lucro\b|\bganhei de verdade\b/.test(sem)) return { tipo: 'lucro', periodo: per('mes') };
  if (/\bmaior (despesa|gasto|conta|saida)\b|\bonde (eu )?(mais )?gastei\b|\bgastei mais\b|\bmais gastei\b/.test(sem)) return { tipo: 'maior_despesa', periodo: per('mes') };
  if (/\bmaior(es)? cliente|\bquem (mais )?(me )?compr|\bcliente que mais\b/.test(sem)) return { tipo: 'maiores_clientes', periodo: per('mes') };
  if (/\bfornecedor/.test(sem) && /\bquanto|\bgast|\bpaguei/.test(sem)) return { tipo: 'fornecedores', periodo: per('mes') };
  if (/\bquanto (eu )?(vendi|faturei)\b|\bfaturamento\b|\bquanto (foi|deu) (de )?venda|\bquantas vendas\b/.test(sem)) return { tipo: 'vendas', periodo: per('mes') };
  if (/\bquanto (dinheiro )?(entrou|recebi|eu recebi|ganhei|caiu)\b|\bentradas?\b/.test(sem)) return { tipo: 'entrou', periodo: per('mes') };
  if (/\bquanto (dinheiro )?(saiu|gastei|eu gastei|paguei|eu paguei)\b|\bsaidas?\b|\bdespesas?\b|\bgastos?\b/.test(sem)) {
    m = sem.match(/\b(?:com|de|em) (?!fornecedor)([a-z ]{3,30}?)(?: (?:este|esse|nest|ness|no|na|em|do|da|mes|semana|hoje|ontem|ultim)|$)/);
    return { tipo: 'saiu', periodo: per('mes'), com: m ? m[1].trim() : null };
  }
  return null;
}

/** Tipos que dependem do plano (os demais são de todo plano). */
export const RECURSO_DA_PERGUNTA = {
  inadimplentes: 'inadimplencia', mais_antigo: 'inadimplencia', mais_atrasam: 'inadimplencia',
  taxa_recebimento: 'inadimplencia', caixa_futuro: 'projecao', sobra_se_pagar: 'projecao',
};

export const EXEMPLOS = [
  'Quem está me devendo?',
  'Quanto tenho para pagar esta semana?',
  'Como está meu caixa para os próximos 30 dias?',
  'Quanto vendi este mês?',
  'Qual foi meu lucro no mês passado?',
  'Quais contas vencem nos próximos 7 dias?',
  'Quem está inadimplente há mais de 30 dias?',
  'Se eu contratar alguém por 4 mil por mês, como fica o caixa?',
];

export const textoNaoEntendi = () =>
  'Não entendi a pergunta. Eu respondo coisas assim:\n' + EXEMPLOS.slice(0, 6).map((e) => `• _${e}_`).join('\n');
