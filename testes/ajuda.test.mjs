/**
 * Menos suporte, sem IA: a central de ajuda ("como faço…?") e os primeiros
 * passos por tipo de negócio e plano. Sem banco.
 */
process.env.DATABASE_URL = '';
const { pedeAjuda, achaAjuda, textoDaAjuda, ARTIGOS } = await import('../src/ajuda.js');
const { listaDePassos } = await import('../src/passos.js');
const { PLANOS } = await import('../src/planos.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 300)}`); }
};

console.log('\najuda: o que é pedido de "como fazer"');
for (const q of ['como ligo a maquininha?', 'onde coloco a chave pix', 'como faço sangria', 'como eu faço pra devolver uma venda', 'tem como vender fiado?', 'ajuda com a balança'])
  confere(`"${q}" é pedido de ajuda`, pedeAjuda(q));
for (const q of ['quanto vendi hoje?', 'como foi o mês?', 'como estão as vendas', 'vendi 50 pra Ana no pix', 'paguei 100 de luz'])
  confere(`"${q}" não é (vai para os números ou para o lançamento)`, !pedeAjuda(q));

console.log('\najuda: acha o artigo certo');
const casos = { 'como ligo a maquininha?': 'maquininha', 'como faço para emitir nota fiscal': 'nota_fiscal', 'onde coloco a chave pix': 'pix',
  'como dou entrada na nota do fornecedor em xml': 'nota_compra', 'como faço sangria': 'fechar_caixa', 'como configuro a balança': 'balanca',
  'como coloco meu vendedor': 'equipe', 'tem como vender fiado?': 'caderneta', 'como eu faço pra devolver uma venda': 'devolucao',
  'onde vejo o fechamento do caixa': 'fechar_caixa', 'como imprimo etiqueta com código de barras': 'codigo', 'como mudo de plano': 'plano' };
for (const [q, chave] of Object.entries(casos)) {
  const [a] = achaAjuda(q);
  confere(`"${q}" → ${chave}`, a?.chave === chave, a?.chave);
}
confere('assunto que não existe: nenhum artigo (não inventa)', achaAjuda('como faço bolo de cenoura').length === 0);
confere('cada artigo tem título, passos e link interno', ARTIGOS.every((a) => a.titulo && a.passos.length && /^\/[a-z]/.test(a.link) && a.rotulo));
confere('chaves únicas', new Set(ARTIGOS.map((a) => a.chave)).size === ARTIGOS.length);
const t = textoDaAjuda(ARTIGOS.find((a) => a.chave === 'pix'), 'https://app/entrar?t=x');
confere('no WhatsApp: título em negrito, passos numerados e o link', /^💡 \*Cadastrar a chave Pix\*/.test(t) && /\n1\. /.test(t) && /Abrir Minha empresa: https:\/\/app\/entrar\?t=x$/.test(t), t);

console.log('\nprimeiros passos por negócio e plano');
const nada = { negocio_tipo: 'produto' };
const loja = listaDePassos(nada, PLANOS.premium ?? PLANOS.pro);
const chavesLoja = loja.itens.map((i) => i.chave);
confere('loja com PDV: começa pela primeira venda no caixa', loja.itens[0].chave === 'venda' && loja.itens[0].link === '/pdv', chavesLoja);
confere('loja: produtos pela nota do fornecedor, código de barras e maquininha', loja.itens.find((i) => i.chave === 'produto')?.link === '/estoque/nota'
  && chavesLoja.includes('codigo') && chavesLoja.includes('maquininha'), chavesLoja);
confere('loja: sem serviço nem orçamento', !chavesLoja.includes('servico') && !chavesLoja.includes('orcamento'));
confere('a lista é curta (no máximo 8)', loja.total <= 8 && loja.total === loja.itens.length);
const ambos = listaDePassos({ negocio_tipo: 'ambos' }, PLANOS.premium ?? PLANOS.pro).itens.map((i) => i.chave);
confere('produto e serviço com tudo: os essenciais nunca saem da lista', ['venda', 'produto', 'servico', 'pix', 'empresa'].every((c) => ambos.includes(c)) && ambos.length <= 8, ambos);

const salao = listaDePassos({ negocio_tipo: 'servico' }, PLANOS.essencial);
const chavesSalao = salao.itens.map((i) => i.chave);
confere('serviço: catálogo de serviços e primeiro orçamento', chavesSalao.includes('servico') && chavesSalao.includes('orcamento'), chavesSalao);
confere('serviço: nada de PDV, código de barras ou maquininha', !chavesSalao.some((c) => ['codigo', 'maquininha', 'produto'].includes(c)) && salao.itens[0].link === '/vendas', chavesSalao);

const basico = listaDePassos({ negocio_tipo: 'produto' }, { recursos: new Set(['whatsapp', 'contas']) });
confere('plano sem o recurso: o passo não aparece (a lista ensina, não vende)', !basico.itens.some((i) => ['codigo', 'maquininha', 'fiscal', 'orcamento'].includes(i.chave)), basico.itens.map((i) => i.chave));
const feito = listaDePassos({ negocio_tipo: 'servico', venda: true, servico: true, pix: true }, PLANOS.essencial);
confere('o que está feito no banco conta como feito', feito.feitos === 3 && feito.itens.filter((i) => i.feito).map((i) => i.chave).sort().join() === 'pix,servico,venda');
confere('sem tipo de negócio: os dois lados', listaDePassos({}, PLANOS.essencial).itens.some((i) => i.chave === 'servico'));

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
