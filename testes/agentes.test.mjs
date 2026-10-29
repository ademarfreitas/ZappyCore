/**
 * Agentes, teto de WhatsApp e créditos de campanha — as funções puras
 * (agentes.js, envios.js, creditos.js). Sem banco.
 */
const A = await import('../src/agentes.js');
const E = await import('../src/envios.js');
const C = await import('../src/creditos.js');
const { linhaDoDia } = await import('../src/diario.js');
const { PLANOS } = await import('../src/planos.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 600)}`); }
};
const plano = (codigo) => ({ codigo, recursos: PLANOS[codigo].recursos, limites: PLANOS[codigo].limites });

console.log('\nresposta do dono');
confere('"sim 1"', JSON.stringify(A.leResposta('sim 1')) === '{"sim":true,"numeros":[1]}');
confere('"Sim 1 e 3", "ok 2,3", "pode 1 2"', JSON.stringify(A.leResposta('Sim 1 e 3').numeros) === '[1,3]' && JSON.stringify(A.leResposta('ok 2,3').numeros) === '[2,3]' && JSON.stringify(A.leResposta('pode 1 2').numeros) === '[1,2]');
confere('"sim todas" e "manda tudo" = todas', A.leResposta('sim todas').numeros === null && A.leResposta('manda tudo')?.sim === true);
confere('"não 2" e "nao todas" recusam', A.leResposta('não 2').sim === false && A.leResposta('Não 2!')?.numeros[0] === 2 && A.leResposta('nao todas').sim === false);
confere('não pega frase comum', A.leResposta('sim') === null && A.leResposta('vendi 1') === null && A.leResposta('sim, pode lançar') === null && A.leResposta('aprovar 5') === null);

console.log('\nconfiguração');
const cfg = A.configDosAgentes(null);
confere('padrão: todos ligados', cfg.ligado && A.ORDEM.every((t) => cfg.tipos[t]));
confere('desligar um tipo', A.configDosAgentes({ tipos: { compra: false } }).tipos.compra === false);
confere('o plano decide: Essencial só cobrança', JSON.stringify(A.tiposAtivos(cfg, plano('essencial'))) === '["cobranca"]');
confere('Empresa+ sem CRM: sem recuperar clientes', !A.tiposAtivos(cfg, plano('empresa')).includes('reconquista') && A.tiposAtivos(cfg, plano('empresa')).includes('compra'));
confere('CRM: os quatro', A.tiposAtivos(cfg, plano('crm')).length === 4);
confere('agentes desligados: nenhum', A.tiposAtivos({ ...cfg, ligado: false }, plano('crm')).length === 0);

console.log('\ncobrança');
const regua = { ligada: true, modo: 'aprovar', etapas: [-3, 0, 3, 7] };
const aprovar = [{ grupo: 'g1', cliente: 'Ana', total: 100 }, { grupo: 'g2', cliente: 'Bia', total: 50.5 }];
let p = A.propostaDeCobranca({ regua, aprovar, modelo: true, preco: 0.035 });
confere('régua no "aprovar" com lista: mandar pelo Zappy, com o custo', p.dados.acao === 'enviar' && p.dados.grupos.length === 2 && p.custo === 0.07 && p.titulo.includes('R$ 150,50'), JSON.stringify(p));
confere('sem o modelo da Meta: nada (sairia sem chegar)', A.propostaDeCobranca({ regua, aprovar, modelo: false }) === null);
p = A.propostaDeCobranca({ regua: { ...regua, ligada: false }, vencido: { clientes: 3, valor: 900 } });
confere('régua desligada e gente devendo: propõe ligar, sem custo', p.dados.acao === 'ligar' && p.custo === 0 && p.titulo.includes('3 clientes devem'), p?.titulo);
confere('ninguém devendo: nada', A.propostaDeCobranca({ regua: { ...regua, ligada: false }, vencido: { clientes: 0, valor: 0 } }) === null);

console.log('\ncompras');
const g = (forn, itens) => ({ fornecedorId: forn, fornecedor: `Forn ${forn}`, itens, total: itens.reduce((s, i) => s + i.quantidade * i.custo, 0) });
const it = (id, dias, prazo = 7) => ({ id, nome: `P${id}`, quantidade: 10, custo: 5, diasDeEstoque: dias, prazo });
p = A.propostaDeCompra([g('f1', [it('a', 5), it('b', 40)]), g('f2', [it('c', 30)]), g(null, [it('d', 1)])]);
confere('só fornecedor com item que acaba antes de chegar (e com fornecedor)', p.dados.pedidos.length === 1 && p.dados.pedidos[0].fornecedorId === 'f1' && p.dados.pedidos[0].itens.length === 2, JSON.stringify(p?.dados));
confere('o título diz itens e total; o detalhe diz o mais urgente', p.titulo.includes('2 itens') && p.titulo.includes('R$ 100,00') && p.detalhe.includes('Pa acaba em 5 dias'), `${p.titulo} | ${p.detalhe}`);
confere('nada urgente: nada', A.propostaDeCompra([g('f2', [it('c', 30)])]) === null);

console.log('\nrecuperar clientes');
const cli = (id, seg, total, extra = {}) => ({ id, nome: `Cliente ${id}`, segmento: seg, total, telefone: '34991110000', ofertas: true, descadastrado: false, ...extra });
const base = [cli('1', 'sumindo', 500), cli('2', 'sumindo', 900, { ofertas: false }), cli('3', 'fiel', 2000), cli('4', 'sumindo', 300, { descadastrado: true }), cli('5', 'sumindo', 100, { telefone: null })];
p = A.propostaDeReconquista(base, { saldo: 0, modelo: true });
confere('os sumidos com WhatsApp, quem mais comprou primeiro', JSON.stringify(p.dados.clientes) === '["2","1"]' && !p.dados.viaZappy, JSON.stringify(p?.dados));
p = A.propostaDeReconquista(base, { saldo: 5, modelo: true });
confere('com crédito e modelo: pelo Zappy, para quem aceitou ofertas', p.dados.viaZappy && p.detalhe.includes('1 crédito'), p?.detalhe);
confere('sem modelo: pelo WhatsApp do dono', !A.propostaDeReconquista(base, { saldo: 5, modelo: false }).dados.viaZappy);
confere('ninguém sumido: nada', A.propostaDeReconquista([cli('3', 'fiel', 2000)]) === null);

console.log('\nconciliação e textos');
confere('conciliação com linhas', A.propostaDeConciliacao({ quantas: 12, valor: 3400 }).titulo.includes('12 linhas') && A.propostaDeConciliacao({ quantas: 0 }) === null);
const props = [{ numero: 1, titulo: 'Mandar 2 cobranças', custo: 0.07 }, { numero: 2, titulo: 'Fazer 1 pedido', custo: 0 }];
const t = A.textoDasPropostas(props);
confere('bloco do resumo: numeradas, custo quando há, como responder', t.includes('*1.* Mandar 2 cobranças') && t.includes('R$ 0,07') && !t.includes('*2.* Fazer 1 pedido _(') && t.includes('sim todas'), t);
confere('sem sugestão: bloco vazio', A.textoDasPropostas([]) === '');
confere('resumo-modelo diz quantas', linhaDoDia({ dia: { receita: 10, vendas: 1, ticket: 10, margem: null, variacaoPct: null }, receber: { aVencer: 0, vencido: 0 }, estoqueCritico: 0, totalDePontos: 0 }, 2).includes('2 sugestões para aprovar (responda sugestões)'));
confere('a decisão: o que deu e o que não deu', A.textoDaDecisao([{ numero: 1, ok: true, texto: 'Pedido nº 3 criado' }, { numero: 2, erro: 'já foi decidida' }]).includes('⚠️ *2.* já foi decidida'));

console.log('\nteto e custo do WhatsApp');
const env0 = { servico: 0, modelo: 0, proativo: 0, marketing: 0 };
confere('teto por plano (R$): 3 · 8 · 10 · 15; somente leitura 0', E.tetoDoPlano(plano('essencial')) === 3 && E.tetoDoPlano(plano('crm')) === 15 && E.tetoDoPlano({ leitura: true, codigo: 'crm' }) === 0);
confere('cabe: 85 proativas no Essencial, a 86ª não', E.cabeNoTeto({ ...env0, proativo: 84 }, plano('essencial')).ok && !E.cabeNoTeto({ ...env0, proativo: 86 }, plano('essencial')).ok);
const c = E.custoDasEnviadas({ servico: 200, modelo: 10, proativo: 40, marketing: 100 });
confere('custo por tipo: respostas, proativo, marketing', c.respostas === 7.35 && c.proativo === 1.4 && c.marketing === 32.17 && c.total === 40.92, JSON.stringify(c));

console.log('\ncréditos de campanha');
confere('pacotes dão margem sobre o custo da Meta (com 8,5% de imposto e cobrança)', Object.keys(C.PACOTES).every((k) => C.precoPorMensagem(k) * 0.915 > E.PRECO_MARKETING * 1.15), Object.keys(C.PACOTES).map(C.precoPorMensagem).join(' '));
confere('cobrança de pacote reconhecida', C.ehPacote({ externalReference: 'pacote:11111111-2222-3333-4444-555555555555:c100' })?.codigo === 'c100' && !C.ehPacote({ externalReference: '11111111-2222-3333-4444-555555555555' }) && !C.ehPacote({ externalReference: 'pacote:11111111-2222-3333-4444-555555555555:c7' }));
confere('texto da campanha numa linha (a Meta recusa quebra)', C.umaLinha('Oi!\n\nPromo   hoje\n  só') === 'Oi! · Promo hoje · só');
const volta = C.resultadoDaUrl(new URLSearchParams(C.resultadoNaUrl({ ok: true, enviadas: 3, falharam: 1, faltou: 2 })));
confere('o resultado vai e volta pela URL só com números', volta.enviadas === 3 && volta.falharam === 1 && volta.faltou === 2 && C.textoDoEnvio(volta).includes('3 mensagens enviadas'));
confere('erro pela URL só por código conhecido', C.resultadoDaUrl(new URLSearchParams('zappy=credito')).erro === C.ERROS_DO_ENVIO.credito && C.resultadoDaUrl(new URLSearchParams('zappy=<script>')) === null);

console.log(`\n${passou} ok, ${falhou} falharam`);
process.exit(falhou ? 1 : 0);
