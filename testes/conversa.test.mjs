/**
 * Testa o onboarding inteiro sem rede: a máquina de estados é função pura.
 * Rodar com: npm run teste
 */
import { inicia, responde, terminou, saudacao, TIPOS_NEGOCIO, TETO_MEI } from '../src/conversa.js';
import { VERSAO_TERMOS } from '../src/juridico.js';

let passou = 0;
let falhou = 0;
const confere = (nome, cond, det = '') => {
  if (cond) { passou++; console.log(`  ok   ${nome}`); }
  else { falhou++; console.log(`  FALHOU ${nome} ${det}`); }
};

const texto = (t) => ({ tipo: 'texto', texto: t });
const toque = (id) => ({ tipo: 'escolha', id });

// Todo cadastro começa pelo aceite. As conversas abaixo já partem dele;
// o portão em si é testado no bloco "aceite dos termos".
function conversa(entradas, { semAceite = false } = {}) {
  let estado = inicia();
  let saidas = [];
  if (!semAceite) estado = responde(estado, { tipo: 'escolha', id: 'termos_aceito' }).estado;
  for (const entrada of entradas) {
    const r = responde(estado, entrada);
    estado = r.estado;
    saidas = r.saidas;
  }
  return { estado, saidas };
}

const completo = (extra = {}) => [
  texto(extra.nome ?? 'Ademar'),
  texto(extra.negocio ?? 'Oficina do Ademar'),
  toque(extra.tipo ?? 'servico'),
  toque(extra.mei ?? 'mei_sim'),
  toque(extra.pessoal ?? 'pessoal_nao'),
];

console.log('\naceite dos termos');
{
  const s = saudacao('https://exemplo.test');
  confere('a primeira mensagem já pede o aceite, com botões', s.tipo === 'botoes' && s.botoes.some((b) => b.id === 'termos_aceito'));
  confere('e traz o link dos termos e da privacidade', s.corpo.includes('https://exemplo.test/termos') && s.corpo.includes('https://exemplo.test/privacidade'));
  confere('os botões cabem no limite de 20 caracteres', s.botoes.every((b) => b.titulo.length <= 20));
  confere('a mensagem cabe no limite de 1.024 caracteres do botão', s.corpo.length <= 1024, String(s.corpo.length));

  const nada = conversa([texto('Ademar')], { semAceite: true });
  confere('sem aceite, o nome NÃO é guardado', nada.estado.conta.titular === null && nada.estado.passo === 'termos');
  const recusa = conversa([toque('termos_recuso')], { semAceite: true });
  confere('recusar não avança e explica', recusa.estado.passo === 'termos' && /não guardo nada/.test(recusa.saidas[0].corpo));
  const depois = conversa([toque('termos_recuso'), texto('aceito')], { semAceite: true });
  confere('mudar de ideia digitando "aceito" funciona', depois.estado.passo === 'nome');
  const ok = conversa([]);
  confere('o aceite grava a versão e a hora', ok.estado.conta.termosVersao === VERSAO_TERMOS && !Number.isNaN(Date.parse(ok.estado.conta.termosEm)));
  confere('e só então pergunta o nome', /como você quer ser chamado/.test(conversa([toque('termos_aceito')], { semAceite: true }).saidas[0].corpo));
}

console.log('\nonboarding do negócio');
{
  const { estado, saidas } = conversa(completo());
  confere('termina em cinco respostas', terminou(estado));
  confere('guarda o nome da pessoa', estado.conta.titular === 'Ademar', estado.conta.titular);
  confere('guarda o nome do negócio', estado.conta.negocioNome === 'Oficina do Ademar');
  confere('guarda o tipo', estado.conta.negocioTipo === 'servico');
  confere('guarda que é MEI', estado.conta.mei === true);
  confere('pessoal fica desligado por padrão', estado.conta.usaPessoal === false);
  confere('o resumo mostra o negócio', saidas[0]?.corpo?.includes('Oficina do Ademar'), saidas[0]?.corpo);
  confere('e promete vigiar o teto', saidas[0]?.corpo?.includes('81.000'), saidas[0]?.corpo);
  confere('sem linha de pessoal quando recusado', !saidas[0]?.corpo?.includes('pessoais'));
}

console.log('\nnegócio primeiro, pessoal opcional');
{
  const { estado, saidas } = conversa(completo({ pessoal: 'pessoal_sim' }));
  confere('liga o acompanhamento pessoal', estado.conta.usaPessoal === true);
  confere('e diz que só ele vê', saidas[0]?.corpo?.includes('só você vê'), saidas[0]?.corpo);
}
{
  const { estado } = conversa([texto('Ana')]);
  confere('a segunda pergunta é o nome do negócio', estado.passo === 'nome_negocio');
}

console.log('\nos três tipos de negócio');
for (const t of TIPOS_NEGOCIO) {
  const { estado, saidas } = conversa(completo({ tipo: t.id }));
  confere(`aceita "${t.titulo}"`, estado.conta.negocioTipo === t.id);
  confere(`  e o resumo diz "${t.rotulo}"`, saidas[0]?.corpo?.includes(t.rotulo));
}

console.log('\nMEI');
{
  const { estado, saidas } = conversa(completo({ mei: 'mei_nao' }));
  confere('não MEI fica false', estado.conta.mei === false);
  confere('e o resumo não promete o teto', !saidas[0]?.corpo?.includes('81.000'));
}
{
  const { estado } = conversa([
    texto('Ana'), texto('Doces da Ana'), toque('produto'), toque('mei_talvez'),
  ]);
  confere('"não sei" deixa indefinido', estado.conta.mei === null);
  confere('e segue para a pergunta do pessoal', estado.passo === 'pessoal');
}
{
  const r = responde(
    conversa([texto('Ana'), texto('Doces'), toque('produto')]).estado,
    toque('mei_talvez'),
  );
  confere('"não sei" tranquiliza antes de seguir', r.saidas[0]?.corpo?.includes('depois'), r.saidas[0]?.corpo);
}

console.log('\nbordas');
{
  const { estado, saidas } = conversa([texto('   ')]);
  confere('nome vazio não avança', estado.passo === 'nome');
  confere('e pergunta de novo', saidas[0]?.corpo?.includes('nome'));
}
{
  const { estado } = conversa([texto('Ana'), texto('  ')]);
  confere('nome do negócio vazio não avança', estado.passo === 'nome_negocio');
}
{
  const { estado } = conversa([texto('Ana'), texto('Doces'), texto('sei lá')]);
  confere('texto solto no lugar de botão repete a pergunta', estado.passo === 'tipo_negocio');
}
{
  const { estado } = conversa([texto('Ana'), texto('Doces'), toque('inexistente')]);
  confere('escolha inválida não grava tipo', estado.conta.negocioTipo === null);
}

console.log('\nformato das mensagens');
{
  const { saidas } = conversa([texto('Ana'), texto('Doces')]);
  const b = saidas[0]?.botoes ?? [];
  confere('três botões no máximo', b.length <= 3, String(b.length));
  confere('nenhum título passa de 20 caracteres', b.every((x) => x.titulo.length <= 20));
}
confere('o teto do MEI é o valor vigente', TETO_MEI === 81000, String(TETO_MEI));

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
