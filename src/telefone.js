/**
 * Telefone, num lugar só.
 *
 * A normalização morava dentro de `login.js`, onde servia para achar a pessoa
 * dona de um número. Agora o cliente também tem telefone (para a cobrança
 * abrir no WhatsApp), e a regra do nono dígito é chata demais para existir em
 * duas cópias: um dia uma das duas é corrigida e a outra não.
 *
 * Duas funções com públicos diferentes, de propósito:
 *
 *   · `nacional`  — SÓ Brasil, DDD + número. É a chave de busca do login, que
 *                   procura a pessoa pelo fim do telefone.
 *   · `paraWhats` — E.164, qualquer país. O wa.me é internacional, e o número
 *                   de teste desta conta é da Itália (+39): tratar telefone
 *                   como se todo mundo fosse brasileiro descarta cliente
 *                   estrangeiro em silêncio, que é o pior tipo de bug.
 *
 * Funções puras, sem banco — dá para testar offline.
 */

const so = (t) => String(t ?? '').replace(/\D/g, '');

/** DDD brasileiro válido: 11 a 99, nenhum tem 0 no segundo dígito. */
const dddBR = (d) => /^[1-9][1-9]/.test(d);

/**
 * Qualquer forma que a pessoa escreva → DDD + número, sem país. SÓ BRASIL.
 *   "(11) 99999-8888" · "+55 11 99999 8888" · "5511999998888" → "11999998888"
 * Devolve null quando não é telefone brasileiro — inclusive quando é de outro
 * país, porque quem chama isto quer a chave de busca nacional.
 */
export function nacional(texto) {
  const d = so(texto).replace(/^0+/, '');
  // 55 na frente só é código de país se o resto tiver tamanho de telefone:
  // "5511999998888" é país+DDD, mas "5533334444" é o DDD 55 com 8 dígitos.
  const sem = d.startsWith('55') && d.length >= 12 ? d.slice(2) : d;
  if (sem.length < 10 || sem.length > 11) return null;
  return dddBR(sem) ? sem : null;
}

/**
 * As duas formas do mesmo celular: com o nono dígito e sem. Quem cadastrou de
 * um jeito e digita do outro tem que achar o mesmo cadastro.
 */
export function variacoes(n) {
  const ddd = n.slice(0, 2);
  const resto = n.slice(2);
  const fim = resto.length === 9 && resto.startsWith('9') ? [resto, resto.slice(1)] : [resto, `9${resto}`];
  return [...new Set(fim.map((f) => `${ddd}${f}`))];
}

/**
 * O nono dígito, só onde ele existe.
 *
 * Celular no Brasil começa com 6, 7, 8 ou 9 e ganhou o nono dígito em 2016.
 * Fixo começa com 2, 3, 4 ou 5 e NUNCA teve. Pôr o 9 num fixo transforma um
 * número certo em número que não existe.
 */
function comNono(local) {
  if (local.length === 9) return local;
  return /^[6-9]/.test(local) ? `9${local}` : local;
}

/**
 * O formato que o wa.me exige: código do país junto, só dígitos, sem "+".
 *
 * O "+" escrito pela pessoa é o que desfaz a ambiguidade, e por isso é lido
 * do texto original, não dos dígitos: "+1 415 555 2671" (EUA) e
 * "14 15555-2671" (DDD 14 do interior de SP) são os MESMOS onze dígitos.
 * Com "+", vale o código de país; sem "+", vale o Brasil.
 *
 *   1. tem "+"                        → E.164, não se mexe
 *   2. 55 + tamanho de brasileiro     → Brasil com país, arruma o nono dígito
 *   3. 10 ou 11 dígitos com DDD certo → Brasil sem país, põe o 55
 *   4. 11 a 15 dígitos                → já tem código de país (o +39 da Itália)
 *   5. o resto é lixo — e lixo devolve null, não abre conversa errada
 */
export function paraWhats(texto) {
  const bruto = String(texto ?? '');
  const d = so(bruto).replace(/^0+/, '');
  if (d.length < 10 || d.length > 15) return null;
  if (bruto.includes('+')) return d;

  if (d.startsWith('55') && d.length >= 12 && d.length <= 13 && dddBR(d.slice(2))) {
    const n = d.slice(2);
    return `55${n.slice(0, 2)}${comNono(n.slice(2))}`;
  }
  const br = d.length <= 11 ? nacional(d) : null;
  if (br) return `55${br.slice(0, 2)}${comNono(br.slice(2))}`;
  // estrangeiro sem "+": já veio com o código do país, vai como está
  return d.length >= 11 ? d : null;
}

/**
 * Para mostrar na tela. Brasileiro sai "(11) 99999-8888"; estrangeiro sai
 * "+39 ..." — sem fingir que cabe no formato de cá.
 */
export function bonito(texto) {
  const e164 = paraWhats(texto);
  if (!e164) return null;
  if (e164.startsWith('55') && (e164.length === 12 || e164.length === 13)) {
    const n = e164.slice(2);
    const ddd = n.slice(0, 2);
    const resto = n.slice(2);
    const corte = resto.length === 9 ? 5 : 4;
    return `(${ddd}) ${resto.slice(0, corte)}-${resto.slice(corte)}`;
  }
  return `+${e164}`;
}
