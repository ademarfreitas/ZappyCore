/**
 * Erro para o log, sem dado de ninguém.
 *
 * O objeto de erro do Postgres traz `detail` com os valores da linha ("Key
 * (casa_id, nome)=(…, João)"), e até a mensagem curta pode citar o valor
 * digitado ('invalid input syntax for type integer: "1.8"'). O log do Cloud
 * Logging fica 30 dias e a política de privacidade promete que ele não tem
 * conteúdo — então sai só o que serve para depurar: código, tipo, restrição
 * e o ponto do código onde aconteceu.
 */
export function erroSemDados(erro) {
  if (!erro || typeof erro !== 'object') return String(typeof erro);
  const partes = [erro.name ?? 'Error'];
  if (erro.code) partes.push(`código ${erro.code}`);
  if (erro.constraint) partes.push(`restrição ${erro.constraint}`);
  if (erro.table) partes.push(`tabela ${erro.table}`);
  if (erro.routine) partes.push(`rotina ${erro.routine}`);
  // primeira linha da pilha que é do nosso código: arquivo e linha, sem mensagem
  const onde = String(erro.stack ?? '').split('\n').slice(1)
    .map((l) => l.trim()).find((l) => /[/\\]src[/\\]/.test(l));
  if (onde) partes.push(onde.replace(/^at\s+/, 'em ').replace(/\(?file:\/\/\/?[^)]*?([/\\]src[/\\][^)]+)\)?/, '$1'));
  return partes.join(' · ');
}
