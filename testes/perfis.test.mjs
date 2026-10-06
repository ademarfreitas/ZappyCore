/**
 * Perfis de acesso (perfis.js), sem banco: a matriz, as rotas do site e os
 * comandos do WhatsApp. A regra que o dono vê na tela é a que o servidor usa.
 */
import { PERFIS, PERMISSOES, acessoDoPerfil, permissaoDaRota, permissaoDaIntencao, cargosQueAtribui, textoSemPermissao, CAIXAS, normalizaPermissoes, cargosQueConfigura, podeConceder } from '../src/perfis.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const dono = acessoDoPerfil({ cargo: 'escritorio', titular: true });
const gerente = acessoDoPerfil({ cargo: 'gerente' });
const escritorio = acessoDoPerfil({ cargo: 'escritorio' });
const vendedor = acessoDoPerfil({ cargo: 'vendedor', funcionarioId: 'f1' });
const pode = (a, metodo, caminho) => { const p = permissaoDaRota(metodo, caminho); return !p || a.pode(p); };
const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

console.log('\na matriz');
confere('toda permissão dos perfis existe na lista', Object.values(PERFIS).every((p) => p.permissoes.every((k) => k in PERMISSOES)));
confere('o titular é Proprietário qualquer que seja o cargo', dono.perfil === 'proprietario' && Object.keys(PERMISSOES).every((k) => dono.pode(k)));
confere('cargo desconhecido cai no mínimo (vendedor), nunca no máximo', acessoDoPerfil({ cargo: 'diretor' }).perfil === 'vendedor');
confere('salário, dados da empresa e exportar: só o Proprietário',
  ['equipe.salarios', 'empresa', 'exportar'].every((k) => dono.pode(k) && !gerente.pode(k) && !escritorio.pode(k) && !vendedor.pode(k)));
confere('o gerente toca a operação inteira', ['financeiro.lancar', 'vendas.lancar', 'vendas.ver', 'equipe.gerir', 'desfazer.todos', 'produtos.custo'].every((k) => gerente.pode(k)));

console.log('\nvendedor (pedido: clientes, produtos e as próprias vendas)');
confere('o menu: Clientes, Produtos, Serviços, Minhas Vendas, Orçamentos, o PDV (o vendedor opera o caixa) e o CRM', JSON.stringify(vendedor.abas) === JSON.stringify(['clientes', 'produtos', 'servicos', 'vendas', 'orcamentos', 'pdv', 'crm']), JSON.stringify(vendedor.abas));
confere('vê e faz só os próprios orçamentos', vendedor.soPropriosOrcamentos && vendedor.pode('orcamentos.editar') && !vendedor.pode('orcamentos.ver'));
confere('escritório vê os orçamentos, mas não cria', escritorio.pode('orcamentos.ver') && !escritorio.pode('orcamentos.editar'));
confere('rotas de orçamento e serviço', pode(vendedor, 'POST', '/orcamentos') && pode(vendedor, 'GET', `/orcamentos/${ID}`) && pode(vendedor, 'POST', `/orcamentos/${ID}/enviar`) && !pode(vendedor, 'POST', '/servicos') && pode(vendedor, 'GET', '/servicos') && !pode(escritorio, 'POST', '/orcamentos') && !pode(vendedor, 'GET', `/faturas/${ID}`) && pode(escritorio, 'POST', `/faturas/${ID}/enviar`));
confere('vê só as próprias vendas', vendedor.soProprias && !vendedor.pode('vendas.ver'));
confere('registra venda e cadastra cliente', vendedor.pode('vendas.lancar') && vendedor.pode('clientes.editar'));
confere('não vê custo nem margem', !vendedor.pode('produtos.custo'));
confere('não mexe em preço nem estoque', !vendedor.pode('produtos.editar') && !vendedor.pode('estoque.movimentar'));
confere('não toca em dinheiro (nem Receber, nem cobrar)', !vendedor.pode('financeiro.ver') && !vendedor.pode('financeiro.lancar') && !vendedor.pode('cobrar'));
confere('entra direto em Clientes, não num painel que não é dele', vendedor.inicio === '/clientes');

console.log('\nescritório (pedido: financeiro, estoque, relatórios)');
confere('financeiro, estoque e relatórios', ['financeiro.ver', 'financeiro.lancar', 'estoque.ver', 'estoque.movimentar', 'relatorios'].every((k) => escritorio.pode(k)));
confere('e o que esse trabalho pede: fornecedores, cadastros e cobrança', ['fornecedores.editar', 'produtos.custo', 'clientes.ver', 'cobrar', 'painel'].every((k) => escritorio.pode(k)));
confere('vê as vendas, mas não registra venda (segregação de funções)', escritorio.pode('vendas.ver') && !escritorio.pode('vendas.lancar'));
confere('não vê a equipe nem salários', !escritorio.pode('equipe.ver') && !escritorio.pode('equipe.salarios'));
confere('desfaz só o que ele mesmo lançou', escritorio.pode('historico') && !escritorio.pode('desfazer.todos'));

console.log('\nas rotas do site');
confere('vendedor: /clientes, /produtos, /vendas e a ficha do cliente', ['/clientes', '/produtos', '/vendas', `/clientes/${ID}`].every((c) => pode(vendedor, 'GET', c)));
confere('vendedor: registra venda e edita a ficha', pode(vendedor, 'POST', '/vender') && pode(vendedor, 'POST', `/clientes/${ID}`));
confere('vendedor: nada de financeiro, painel, estoque, relatórios, equipe, histórico',
  ['/financeiro', '/financeiro/extrato', '/painel', '/estoque', '/relatorios', '/relatorios/dre', '/equipe', '/historico', '/perguntar', '/fornecedores', '/empresa', '/exportar'].every((c) => !pode(vendedor, 'GET', c)));
confere('vendedor: nem Receber, Pagar ou Cobrar por URL direta', [`/receber/${ID}`, `/pagar/${ID}`, `/cobrar/${ID}`].every((c) => !pode(vendedor, 'GET', c) && !pode(vendedor, 'POST', c)));
confere('vendedor: a planilha de vendas sai (filtrada); a do DRE, não', pode(vendedor, 'GET', '/relatorios/vendas.xlsx') && !pode(vendedor, 'GET', '/relatorios/dre.xlsx'));
confere('vendedor: não importa nem cadastra produto', !pode(vendedor, 'POST', '/importar/produtos') && !pode(vendedor, 'POST', '/cadastrar/produtos') && !pode(vendedor, 'POST', '/cadastrar/produtos/confirmar'));
confere('escritório: não registra venda pelo site', !pode(escritorio, 'POST', '/vender') && pode(escritorio, 'GET', '/vendas'));
confere('escritório: não entra na Minha Equipe', !pode(escritorio, 'GET', '/equipe') && !pode(escritorio, 'POST', '/equipe'));
confere('gerente: equipe sim, Minha Empresa e exportar não', pode(gerente, 'POST', '/equipe') && !pode(gerente, 'POST', '/empresa') && !pode(gerente, 'GET', '/exportar.json'));
confere('rota desconhecida nasce fechada (só Proprietário)', permissaoDaRota('GET', '/algo-novo') === 'exportar');
confere('planos e sair ficam abertos a todos', permissaoDaRota('GET', '/planos') === null && permissaoDaRota('GET', '/sair') === null);

console.log('\nos comandos do WhatsApp');
const zap = (a, r) => { const p = permissaoDaIntencao(r); return !p || a.pode(p); };
confere('vendedor vende e cadastra cliente', zap(vendedor, { intencao: 'venda' }) && zap(vendedor, { intencao: 'cadastro_cliente' }));
confere('vendedor não lança gasto, recebimento, caixa nem conta fixa',
  ['gasto', 'recebimento', 'nao_pagou', 'caixa', 'fixa', 'fixas', 'cobrancas'].every((i) => !zap(vendedor, { intencao: i })));
confere('vendedor não pergunta "quanto tenho em caixa" nem simula', !zap(vendedor, { intencao: 'pergunta' }) && !zap(vendedor, { intencao: 'simulacao' }));
confere('vendedor pede as vendas dele, mas não o DRE', zap(vendedor, { intencao: 'relatorio', qual: 'vendas' }) && !zap(vendedor, { intencao: 'relatorio', qual: 'dre' }) && !zap(vendedor, { intencao: 'relatorio' }));
confere('vendedor não mexe em estoque nem em produto', ['entrada_estoque', 'contagem', 'produto', 'minimo'].every((i) => !zap(vendedor, { intencao: i })));
confere('qualquer um desfaz o PRÓPRIO lançamento e pede o painel', ['desfazer', 'corrigir', 'painel', 'planos', 'email'].every((i) => zap(vendedor, { intencao: i })));
confere('escritório não vende pelo WhatsApp', !zap(escritorio, { intencao: 'venda' }) && zap(escritorio, { intencao: 'gasto' }) && zap(escritorio, { intencao: 'entrada_estoque' }));
confere('comando desconhecido para o servidor nasce fechado', permissaoDaIntencao({ intencao: 'algo_novo' }) === 'exportar');
confere('o "não" diz o perfil e o que ele pode fazer', /Vendedor/.test(textoSemPermissao(vendedor)) && /vendi 3 camisetas/.test(textoSemPermissao(vendedor)));

console.log('\nquem dá qual cargo');
confere('o proprietário dá qualquer cargo', cargosQueAtribui(dono).length === 4);
confere('o gerente monta o time, mas não cria gerente nem proprietário', JSON.stringify(cargosQueAtribui(gerente)) === JSON.stringify(['vendedor', 'escritorio']));
confere('vendedor e escritório não dão cargo nenhum', !cargosQueAtribui(vendedor).length && !cargosQueAtribui(escritorio).length);

console.log('\ncargos configuráveis por empresa');
{
  const nasCaixas = CAIXAS.flatMap((c) => [...c.itens.map(([k]) => k), ...(c.escolha ? c.escolha.opcoes.map(([v]) => v).filter(Boolean) : [])]);
  confere('toda permissão aparece numa caixa, uma vez só', nasCaixas.length === Object.keys(PERMISSOES).length && new Set(nasCaixas).size === nasCaixas.length
    && Object.keys(PERMISSOES).every((k) => nasCaixas.includes(k)), JSON.stringify(Object.keys(PERMISSOES).filter((k) => !nasCaixas.includes(k))));
  confere('quem edita também vê (editar → ver)', JSON.stringify(normalizaPermissoes(['clientes.editar', 'estoque.movimentar'])) === JSON.stringify(['clientes.ver', 'clientes.editar', 'estoque.ver', 'estoque.movimentar']), JSON.stringify(normalizaPermissoes(['clientes.editar', 'estoque.movimentar'])));
  confere('"todas as vendas" engole "só as próprias"', JSON.stringify(normalizaPermissoes(['vendas.proprias', 'vendas.ver'])) === JSON.stringify(['vendas.ver']));
  confere('permissão inventada é descartada', normalizaPermissoes(['tudo', 'admin', 'painel']).join() === 'painel');

  const vendCaixa = acessoDoPerfil({ cargo: 'vendedor', permissoes: ['vendas.ver', 'vendas.lancar', 'financeiro.ver'] });
  confere('vendedor personalizado: vê todas as vendas e o financeiro, não cadastra cliente', vendCaixa.pode('financeiro.ver') && !vendCaixa.soProprias
    && !vendCaixa.pode('clientes.editar') && vendCaixa.abas.includes('financeiro') && !vendCaixa.abas.includes('clientes'));
  confere('e a rota segue a configuração', pode(vendCaixa, 'GET', '/financeiro/fluxo') && !pode(vendCaixa, 'GET', '/clientes'));
  const donoMesmo = acessoDoPerfil({ cargo: 'vendedor', titular: true, permissoes: ['painel'] });
  confere('titular é proprietário: configuração nunca tira nada dele', donoMesmo.perfil === 'proprietario' && donoMesmo.pode('exportar') && donoMesmo.pode('equipe.salarios'));

  confere('proprietário configura gerente, escritório e vendedor', cargosQueConfigura(dono).join() === 'gerente,escritorio,vendedor');
  confere('gerente configura escritório e vendedor (nunca o próprio cargo)', cargosQueConfigura(gerente).join() === 'escritorio,vendedor');
  confere('vendedor e escritório não configuram nada', !cargosQueConfigura(vendedor).length && !cargosQueConfigura(escritorio).length);
  confere('proprietário pode dar tudo; gerente só o que ele tem (sem salários, sem exportar)', podeConceder(dono).size === Object.keys(PERMISSOES).length
    && podeConceder(gerente).has('financeiro.lancar') && !podeConceder(gerente).has('equipe.salarios') && !podeConceder(gerente).has('exportar'));
}

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
