/**
 * CRM sem banco: ritmo de compra, segmentos, aniversário, etiquetas (LGPD),
 * oportunidade, números do funil, filtros de campanha, mensagens prontas,
 * quem pode o quê e as telas.
 */
import { ritmoDe, ritmoDaLoja, classifica, diasParaAniversario, mede, rotuloForma } from '../src/crm/metricas.js';
import { etiquetaLimpa, etiquetaSensivel, validaRelacionamento } from '../src/crm/cliente.js';
import { validaOportunidade, resumoDoFunil } from '../src/crm/funil.js';
import { filtroLimpo, filtraClientes, validaCampanha } from '../src/crm/campanhas.js';
import { preenche, linkZap, MODELOS, textoDasAcoes } from '../src/crm/acoes.js';
import { permissaoDaRota, acessoDoPerfil, permissaoDaIntencao } from '../src/perfis.js';
import { interpreta } from '../src/parser.js';
import { leOportunidade } from '../src/crm/zap.js';
import { PLANOS } from '../src/planos.js';
import { paginaCrmHoje, paginaCrmClientes, paginaFunil, paginaOportunidade, paginaCampanhas, paginaNovaCampanha, paginaCampanha, blocoCrmDaFicha } from '../src/html-crm.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 400)}`); }
};
const HOJE = '2026-10-02';

console.log('\nritmo de compra');
confere('4 dias de compra em 90 dias: a cada 30', ritmoDe({ primeira: '2026-06-01', ultima: '2026-08-30', dias: 4 }) === 30);
confere('uma compra só: sem ritmo', ritmoDe({ primeira: '2026-06-01', ultima: '2026-06-01', dias: 1 }) === null);
confere('ritmo da loja = mediana (e 30 com pouca gente)', ritmoDaLoja([10, 20, 90]) === 20 && ritmoDaLoja([10, 20, 30, 40]) === 25 && ritmoDaLoja([7]) === 30);

console.log('\nsegmentos (pelo ritmo de cada um)');
const m = (compras, primeira, ultima, ritmo) => ({ compras, primeira, ultima, ritmo });
confere('nunca comprou', classifica(m(0, null, null, null), HOJE) === 'nunca');
confere('1ª compra há 10 dias: novo', classifica(m(1, '2026-09-22', '2026-09-22', null), HOJE) === 'novo');
confere('compra a cada 30, última há 20: fiel (3+ compras)', classifica(m(5, '2026-05-01', '2026-09-12', 30), HOJE) === 'fiel');
confere('compra a cada 30, última há 50: sumindo', classifica(m(5, '2026-04-01', '2026-08-13', 30), HOJE) === 'sumindo');
confere('compra a cada 30, última há 100: perdido', classifica(m(5, '2026-01-01', '2026-06-24', 30), HOJE) === 'perdido');
confere('compra a cada 365 (móveis), última há 200: não sumiu — o ritmo é dele', classifica(m(3, '2024-03-01', '2026-03-16', 365), HOJE) === 'fiel'
  && classifica(m(2, '2025-03-01', '2026-03-16', 365), HOJE) === 'ativo');
confere('compra a cada 7 (padaria), última há 15: sumindo cedo, mas não antes de 21 dias', classifica(m(9, '2026-07-01', '2026-09-17', 7), HOJE) === 'ativo' && classifica(m(9, '2026-07-01', '2026-09-10', 7), HOJE) === 'sumindo');

console.log('\naniversário');
confere('hoje = 0, amanhã = 1', diasParaAniversario('1990-10-02', HOJE) === 0 && diasParaAniversario('1985-10-03', HOJE) === 1);
confere('já passou este ano: conta para o ano que vem', diasParaAniversario('1990-10-01', HOJE) === 364);
confere('29/02 em ano comum vira 28/02', diasParaAniversario('2000-02-29', '2027-02-27') === 1);
confere('sem data: null', diasParaAniversario(null, HOJE) === null);

console.log('\nas medidas de todos');
const linhas = [
  { id: 'a', nome: 'Ana Souza', compras: 6, total: 1200, primeira: '2026-04-01', ultima: '2026-09-25', dias: 6, deve: 0, aniversario: '1990-10-05', etiquetas: ['noiva'], ofertas_aceite_em: '2026-01-01', telefone: '34999990001', cidade: 'Uberlândia' },
  { id: 'b', nome: 'Bruno', compras: 4, total: 300, primeira: '2026-01-01', ultima: '2026-05-01', dias: 4, deve: 50, aniversario: null, etiquetas: [], telefone: '34999990002', cidade: 'Uberlandia' },
  { id: 'c', nome: 'Carla', compras: 1, total: 80, primeira: '2026-09-28', ultima: '2026-09-28', dias: 1, deve: 0, etiquetas: [], telefone: null },
  { id: 'd', nome: 'Davi', compras: 0, total: 0, primeira: null, ultima: null, dias: 0, deve: 0, etiquetas: [], telefone: '34999990004' },
  { id: 'e', nome: 'Eva', compras: 3, total: 150, primeira: '2026-07-01', ultima: '2026-08-20', dias: 3, deve: 0, etiquetas: ['revenda'], telefone: '34999990005' },
];
const md = mede(linhas, HOJE);
const por = Object.fromEntries(md.clientes.map((c) => [c.id, c]));
confere('Ana: fiel, ritmo, próxima compra e maior', por.a.segmento === 'fiel' && por.a.ritmo === 35 && por.a.proxima === '2026-10-30' && por.a.maior && !por.b.maior, JSON.stringify(por.a));
confere('Bruno: perdido, com atraso e o que deve', por.b.segmento === 'perdido' && por.b.atraso > 0 && por.b.deve === 50);
confere('Carla: nova; Davi: nunca comprou; ticket médio', por.c.segmento === 'novo' && por.d.segmento === 'nunca' && por.a.ticket === 200);
confere('aniversário da Ana em 3 dias e o aceite de ofertas', por.a.aniversarioEm === 3 && por.a.ofertas && !por.b.ofertas);
confere('formas de pagamento com nome', rotuloForma('pix') === 'Pix' && rotuloForma('debito') === 'Débito' && rotuloForma('cheque') === 'Cheque' && rotuloForma(null) === null);

console.log('\netiquetas e LGPD');
confere('etiqueta limpa: minúscula, sem símbolo, até 30', etiquetaLimpa('  Noiva!! ') === 'noiva' && etiquetaLimpa('Prefere   entrega') === 'prefere entrega' && etiquetaLimpa('##') === null);
confere('etiqueta de saúde, religião ou política é recusada', etiquetaSensivel('diabético') && etiquetaSensivel('evangélica') && etiquetaSensivel('petista') && !etiquetaSensivel('noiva') && !etiquetaSensivel('revenda'));
let r = validaRelacionamento({ aniversario: '1990-05-10', origem: 'instagram', ofertas: '1', proximo_contato: '2026-10-10', proximo_passo: 'mostrar coleção' }, HOJE);
confere('relacionamento válido', r.ok && r.dados.ofertas && r.dados.origem === 'instagram');
confere('aniversário no futuro e próximo passo sem data: recusa', !validaRelacionamento({ aniversario: '2030-01-01' }, HOJE).ok && !validaRelacionamento({ proximo_passo: 'ligar' }, HOJE).ok);
confere('origem desconhecida vira nula; sem marcar = não aceita', validaRelacionamento({ origem: 'tiktokzz' }, HOJE).dados.origem === null && validaRelacionamento({}, HOJE).dados.ofertas === false);

console.log('\noportunidade');
let o = validaOportunidade({ titulo: '3 bolos para sábado', contato_nome: 'Carla', contato_tel: '(34) 99999-0000', valor: '300,00' });
confere('lead: nome, telefone com 55, valor', o.ok && o.dados.contatoTel === '5534999990000' && o.dados.valor === 300 && o.dados.etapa === 'contato', JSON.stringify(o));
confere('sem título e sem ninguém: recusa os dois', !validaOportunidade({}).ok && Object.keys(validaOportunidade({}).erros).length === 2);
o = validaOportunidade({ titulo: 'x', cliente_id: '00000000-0000-4000-8000-000000000001', contato_nome: 'ignorado', etapa: 'ganho' });
confere('cliente escolhido ignora o lead; não nasce ganha', o.ok && o.dados.contatoNome === null && o.dados.etapa === 'contato');
confere('valor "R$ 1.250,50"', validaOportunidade({ titulo: 'x', contato_nome: 'y', valor: 'R$ 1.250,50' }).dados.valor === 1250.5);

console.log('\nnúmeros do funil');
const ts = (d) => new Date(`${d}T15:00:00Z`).toISOString();
const ops = [
  { etapa: 'contato', valor: 100, proxima_data: '2026-09-30', criado_em: ts('2026-09-20') },
  { etapa: 'orcamento', valor: 1000, proxima_data: null, criado_em: ts('2026-09-25') },
  { etapa: 'ganho', valor: 500, origem: 'instagram', criado_em: ts('2026-09-01'), fechado_em: ts('2026-09-11') },
  { etapa: 'ganho', valor: 300, origem: 'indicacao', criado_em: ts('2026-09-05'), fechado_em: ts('2026-09-07') },
  { etapa: 'perdido', valor: 800, origem: 'instagram', motivo_perda: 'preco', criado_em: ts('2026-08-01'), fechado_em: ts('2026-09-15') },
];
const rf = resumoDoFunil(ops, { de: '2026-07-04', ate: HOJE, hoje: HOJE });
confere('aberto, previsão ponderada (10% e 50%), conversão 2 de 3', rf.valorAberto === 1100 && rf.previsto === 510 && rf.conversao === 67 && rf.ganhas === 2 && rf.valorGanho === 800, JSON.stringify(rf));
confere('6 dias em média até fechar; 1 atrasada e 1 sem próxima ação', rf.diasAteFechar === 6 && rf.atrasadas === 1 && rf.semProximo === 1);
confere('motivos e origem', rf.motivos.preco === 1 && rf.porOrigem.instagram.ganhas === 1 && rf.porOrigem.instagram.perdidas === 1);

console.log('\ncampanhas');
const f = filtroLimpo({ segmento: 'fiel', etiqueta: ' Noiva', cidade: 'Uberlândia', produto: 'x', maiores: '1', lixo: 'y' });
confere('filtro: só o que vale', JSON.stringify(f) === JSON.stringify({ segmento: 'fiel', etiqueta: 'noiva', cidade: 'Uberlândia', maiores: true }), JSON.stringify(f));
confere('filtra por cidade sem acento e etiqueta', filtraClientes(md.clientes, { cidade: 'uberlandia' }).length === 2 && filtraClientes(md.clientes, { etiqueta: 'noiva' })[0]?.id === 'a');
confere('oferta: só quem aceitou', filtraClientes(md.clientes, { ofertas: true }).map((c) => c.id).join() === 'a');
confere('comprou o produto (conjunto de ids)', filtraClientes(md.clientes, { produto: 'p' }, { compradores: new Set(['b', 'e']) }).map((c) => c.id).join() === 'b,e');
confere('campanha: nome e mensagem obrigatórios; tipo padrão = oferta', !validaCampanha({}).ok && validaCampanha({ nome: 'Volta', mensagem: 'Oi {nome}!' }).dados.tipo === 'oferta');
confere('mensagem: primeiro nome e empresa; variável que falta some', preenche('Oi {nome}, aqui é da {empresa}. {xyz}', { nome: 'Ana Souza', empresa: 'Estilo Moda' }) === 'Oi Ana, aqui é da Estilo Moda.');
confere('modelos prontos com {nome} e {empresa}', Object.values(MODELOS).every((t) => t.includes('{nome}') && t.includes('{empresa}')));
confere('link do WhatsApp com 55 e texto; sem telefone, nulo', linkZap('34 99999-0001', 'Oi Ana').startsWith('https://wa.me/5534999990001?text=Oi%20Ana') && linkZap(null, 'x') === null);
confere('resumo das ações', textoDasAcoes({ contatos: [1], oportunidades: [], aniversarios: [1, 2], sumindo: [], orcamentos: [], chegou: [{ clientes: [1, 2, 3] }] }).join(' | ') === '1 contato marcado | 2 aniversários na semana | 3 clientes para avisar da mercadoria nova');

console.log('\npelo WhatsApp');
const I = (f) => interpreta(f, HOJE);
confere('perguntas do CRM', I('quem eu chamo hoje?').acao === 'hoje' && I('crm').acao === 'hoje' && I('quem sumiu?').acao === 'sumindo'
  && I('clientes sumidos').acao === 'sumindo' && I('aniversariantes da semana').acao === 'aniversarios' && I('como está meu funil?').acao === 'funil');
confere('"o que a Ana Souza costuma comprar?" → perfil da Ana Souza', I('o que a Ana Souza costuma comprar?').nome === 'Ana Souza');
confere('"anota oportunidade: …" guarda o texto', I('anota oportunidade: Carla quer 3 bolos pra sábado, uns 300').texto === 'Carla quer 3 bolos pra sábado, uns 300');
confere('venda e pergunta continuam iguais', I('vendi 3 camisetas pro João').intencao === 'venda' && I('quanto vendi hoje?').intencao === 'pergunta');
let lo = leOportunidade('Carla quer 3 bolos pra sábado, uns 300');
confere('lê: quem, o quê e o valor', lo.contato === 'Carla' && lo.titulo === '3 bolos pra sábado' && lo.valor === 300, JSON.stringify(lo));
lo = leOportunidade('a dona Maria pediu orçamento de uma cozinha planejada, R$ 12.500,00');
confere('lê "R$ 12.500,00" e tira o artigo', lo.valor === 12500 && lo.titulo.startsWith('Orçamento de uma cozinha') && /Maria/.test(lo.contato), JSON.stringify(lo));
lo = leOportunidade('festa de 15 anos para 100 pessoas');
confere('sem "quem": contato nulo (a resposta pede o formato), número do texto não vira valor', lo.contato === null && lo.valor === 0);
confere('permissão: perguntar = ver clientes; anotar = editar', permissaoDaIntencao({ intencao: 'crm', acao: 'sumindo' }) === 'clientes.ver' && permissaoDaIntencao({ intencao: 'crm', acao: 'oportunidade' }) === 'clientes.editar');

console.log('\nquem pode');
confere('ver o CRM = ver clientes; mudar = editar clientes', permissaoDaRota('GET', '/crm') === 'clientes.ver' && permissaoDaRota('GET', '/crm/funil') === 'clientes.ver'
  && permissaoDaRota('POST', '/crm/oportunidades/nova') === 'clientes.editar' && permissaoDaRota('POST', '/crm/clientes/00000000-0000-4000-8000-000000000001/nota') === 'clientes.editar');
confere('abrir o envio da campanha (GET) também é mudar', permissaoDaRota('GET', '/crm/campanhas/00000000-0000-4000-8000-000000000001/enviar/00000000-0000-4000-8000-000000000002') === 'clientes.editar');
confere('a aba CRM acompanha "ver clientes" em todo perfil (o vendedor tem)', acessoDoPerfil({ cargo: 'vendedor' }).abas.includes('crm')
  && ['vendedor', 'gerente', 'escritorio'].every((c) => { const a = acessoDoPerfil({ cargo: c }); return a.abas.includes('crm') === a.pode('clientes.ver'); }));
confere('o recurso CRM só no plano Empresa+ CRM', PLANOS.crm.recursos.has('crm') && !PLANOS.pdv.recursos.has('crm') && !PLANOS.empresa.recursos.has('crm'));

console.log('\nas telas');
const dono = { nome: 'Marcos', negocio: 'Estilo Moda', acesso: { pode: () => true, abas: ['crm'], titular: true } };
const sem = (h) => !/undefined|NaN|\[object Object\]/.test(h);
const acoes = { contatos: [], oportunidades: [], aniversarios: [{ id: 'a', nome: 'Ana', em: 0, zap: 'https://wa.me/1', segmento: 'fiel' }], sumindo: [], novos: [], orcamentos: [], chegou: [{ produto: 'Calça', dia: '2026-10-01', clientes: [{ id: 'b', nome: 'Bruno', segmento: 'perdido', zap: 'https://wa.me/2', ofertas: false }] }], total: 2 };
let h = paginaCrmHoje({ dono, plano: null, nonce: 'n', medidas: md, acoes, funil: rf, contagem: { fiel: 1 }, form: 'f', podeEditar: true });
confere('Hoje: aniversário, chegou mercadoria, aviso de aceite', sem(h) && h.includes('é hoje!') && h.includes('Chegou mercadoria') && h.includes('não marcou que aceita ofertas'));
h = paginaCrmClientes({ dono, plano: null, nonce: 'n', linhas: md.clientes, filtro: { segmento: 'fiel' }, contagem: {}, etiquetas: [{ etiqueta: 'noiva', n: 1 }], produtos: [], total: 5, podeEditar: true, podePlanilha: true });
confere('Clientes: tabela, selo e links de planilha/campanha com o filtro', sem(h) && h.includes('Ana Souza') && h.includes('/crm/clientes.csv?segmento=fiel') && h.includes('/crm/campanhas/nova?segmento=fiel'));
const quadroOps = [{ id: '00000000-0000-4000-8000-000000000009', titulo: '3 bolos', nome: 'Carla', lead: true, valor: 300, etapa: 'contato', proxima_acao: 'mandar fotos', proxima_data: '2020-01-01' }];
h = paginaFunil({ dono, plano: null, nonce: 'n', ops: quadroOps, resumo: rf, form: 'f', podeEditar: true, soMinhas: false, podeVerTodas: true });
confere('Funil: 6 colunas, cartão arrastável, ação atrasada em destaque', sem(h) && (h.match(/class="col"/g) ?? []).length === 6 && h.includes('draggable="true"') && h.includes('p atr'));
h = paginaOportunidade({ dono, plano: null, nonce: 'n', form: 'f', podeEditar: true, clientes: [], pessoas: [], valores: {}, erros: { titulo: 'Diga o que a pessoa quer.' } });
confere('Nova oportunidade: erro no campo e a dica do WhatsApp', sem(h) && h.includes('Diga o que a pessoa quer.') && h.includes('anota oportunidade'));
h = paginaCampanhas({ dono, plano: null, nonce: 'n', campanhas: [], podeEditar: true });
confere('Campanhas vazias sugerem começar pelos sumindo', sem(h) && h.includes('segmento=sumindo'));
h = paginaNovaCampanha({ dono, plano: null, nonce: 'n', form: 'f', valores: {}, filtro: { segmento: 'sumindo' }, previa: { oferta: 1, relacionamento: 3, semAceite: 2, exemplos: [{ nome: 'Ana' }] }, etiquetas: [], produtos: [] });
confere('Nova campanha: contagem, aviso de aceite e o modelo do segmento', sem(h) && h.includes('2 clientes do grupo não marcaram') && h.includes('sentimos sua falta'));
h = paginaCampanha({ dono, plano: null, nonce: 'n', campanha: { id: 'c1', nome: 'Volta', tipo: 'oferta', mensagem: 'Oi', criado_em: new Date().toISOString() }, fila: { fila: [{ id: 'a', nome: 'Ana', segmento: 'fiel', enviado: null }], semTelefone: 1, semAceite: 0 }, retorno: { enviados: 0, compraram: 0, vendido: 0 }, podeEditar: true });
confere('Campanha: fila com "Enviar" pelo link que registra', sem(h) && h.includes('/crm/campanhas/c1/enviar/a') && h.includes('1 sem WhatsApp'));
const perfil = { itens: [{ nome: 'Camiseta', vezes: 3, quantidade: 5, total: 250, ultima: '2026-09-25' }], formas: [{ rotulo: 'Pix' }], diaPreferido: 'sábado', canais: [{ canal: 'balcão (PDV)' }], categorias: ['Roupas'], sugestoes: [{ nome: 'Boné', clientes: 4 }] };
h = blocoCrmDaFicha({ cliente: { ...por.a, proximo_contato: '2026-10-05', proximo_passo: 'mostrar a coleção' }, perfil, notas: [{ tipo: 'nota', id: 'n1', titulo: 'Marcos', texto: 'pediu G', quando: new Date().toISOString(), valor: null }], oportunidades: [], form: 'f', podeEditar: true, etiquetasDaCasa: [{ etiqueta: 'revenda', n: 2 }] });
confere('Ficha: ritmo, o que compra, sugestão, etiqueta automática, próximo passo, anotação', sem(h) && h.includes('35 dias') && h.includes('Camiseta') && h.includes('Boné') && h.includes('chip auto') && h.includes('mostrar a coleção') && h.includes('pediu G'));
h = blocoCrmDaFicha({ trancado: true, nome: 'Ana', plano: '+Empresa CRM' });
confere('Ficha sem o plano: a vitrine do CRM', h.includes('Conhecer o CRM') && h.includes('+Empresa CRM'));

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
