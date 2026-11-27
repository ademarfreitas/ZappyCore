/**
 * Ambiente do contador, onda 1 (sem banco): os arquivos para o sistema contábil
 * (Domínio, Alterdata, CSV), a conferência fiscal, o alerta de limite do
 * MEI/Simples, o retrato do mês fechado, o pedido de documento, os perfis de
 * acesso e as telas novas.
 */
import { arquivoDominio, arquivoAlterdata, arquivoGenerico, avisosDaExportacao, arquivosDosSistemas, textoLatin1, sistemaValido } from '../src/contabil/exportacao.js';
import { buracosNaNumeracao, textoDaConferencia } from '../src/contabil/fiscal-pacote.js';
import { alertaDeLimite } from '../src/contabil/limites.js';
import { diferencaDoRetrato, numerosDoMes } from '../src/contabil/retrato.js';
import { validaPedido } from '../src/contabil/pedidos.js';
import { PERFIS_DE_ACESSO, perfilDosEscopos, escoposDoFormulario, rotuloDoEscopo } from '../src/escritorio/escopos.js';
import { painelDoContador, paginaEquipeEscritorio, paginaAcessoColaborador } from '../src/html-escritorio.js';
import { blocoPedidosDoContador } from '../src/html-vinculo-escritorio.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 400)}`); }
};

const linhas = [
  { data: '2026-10-03', debito: '5', credito: '301', valor: 1250.5, historico: 'Venda nº 12 — João | Silva', documento: '12.345.678/0001-90', quem: 'João Silva' },
  { data: '2026-10-15', debito: '410', credito: '5', valor: 89.9, historico: 'Aluguel "outubro"\nloja', documento: '', quem: null },
];

console.log('\nDomínio (leiaute com separador)');
{
  const t = arquivoDominio({ cnpj: '12.345.678/0001-90', linhas }).toString('latin1').split('\r\n');
  confere('abre com |0000|CNPJ| só com dígitos', t[0] === '|0000|12345678000190|', t[0]);
  confere('cada partida é um lote 6000 X seguido do 6100', t[1] === '|6000|X||||' && t[2].startsWith('|6100|03/10/2026|5|301|1250,50||'), t.slice(1, 3).join(' / '));
  confere('o 6100 tem os 10 campos (termina com o pipe do campo 10)', t[2].split('|').length === 12, t[2]);
  confere('o histórico sem pipe, sem quebra e sem travessão', t[2].includes('Venda nº 12 - João Silva') && !/\n/.test(t[4]) && t[4].includes('Aluguel "outubro" loja'), `${t[2]} / ${t[4]}`);
  confere('termina com CRLF', arquivoDominio({ cnpj: '1', linhas }).toString('latin1').endsWith('\r\n'));
  confere('sai em latin1 (ç e ã num byte só)', arquivoDominio({ cnpj: '', linhas: [{ ...linhas[0], historico: 'ação' }] }).includes(Buffer.from([0xe7])));
}

console.log('\nAlterdata (importação personalizada em texto)');
{
  const t = arquivoAlterdata({ linhas }).toString('latin1').split('\r\n');
  confere('colunas A a J: vazio, débito, crédito, data, "valor", vazio, "histórico", CC, CC, "documento"',
    t[0] === ',5,301,03/10/2026,"1250,50",,"Venda nº 12 - João | Silva",,,"12345678000190"', t[0]);
  confere('aspas do histórico dobradas', t[1].includes('"Aluguel ""outubro"" loja"'), t[1]);
  confere('sem lançamento: arquivo vazio', arquivoAlterdata({ linhas: [] }).length === 0);
}

console.log('\nCSV genérico');
{
  const t = arquivoGenerico({ linhas });
  confere('BOM, cabeçalho e ";"', t.startsWith('﻿Data;Conta débito;Conta crédito;Valor;Histórico'), t.slice(0, 60));
  confere('campo com aspas e quebra vai entre aspas', t.includes('"Aluguel ""outubro""\nloja"'));
  confere('três arquivos no ZIP, dentro de sistemas-contabeis/', arquivosDosSistemas({ cnpj: '', linhas }).map((a) => a.nome).join() === 'sistemas-contabeis/dominio-lancamentos.txt,sistemas-contabeis/alterdata-lancamentos.txt,sistemas-contabeis/lancamentos-generico.csv');
  confere('sistema válido só da lista', sistemaValido('dominio') && !sistemaValido('constructor') && !sistemaValido('__proto__'));
}

console.log('\navisos');
{
  const av = avisosDaExportacao('dominio', [{ ...linhas[0], debito: '1.1.1.01' }]);
  confere('Domínio avisa da conta que não é reduzida', av.length === 1 && av[0].includes('1.1.1.01'), av.join());
  confere('conta numérica: sem aviso', avisosDaExportacao('dominio', linhas).length === 0);
  confere('Alterdata aceita conta com ponto', avisosDaExportacao('alterdata', [{ ...linhas[0], debito: '1.1.1.01' }]).length === 0);
  confere('textoLatin1 troca o que não existe em latin1', textoLatin1('ok ✓ €') === 'ok ? ?', textoLatin1('ok ✓ €'));
}

console.log('\nconferência fiscal');
{
  confere('sequência inteira: nenhum buraco', buracosNaNumeracao([1, 2, 3, 4]).length === 0);
  const b = buracosNaNumeracao([10, 11, 15, 20], [{ de: 16, ate: 18 }]);
  confere('acha os buracos e desconta a faixa inutilizada', JSON.stringify(b) === JSON.stringify([{ de: 12, ate: 14 }, { de: 19, ate: 19 }]), JSON.stringify(b));
  confere('um número só ou nenhum: sem conferência', buracosNaNumeracao([7]).length === 0 && buracosNaNumeracao([]).length === 0);
  confere('repetido e lixo não atrapalham', JSON.stringify(buracosNaNumeracao([3, '3', 1, 'x', -2])) === JSON.stringify([{ de: 2, ate: 2 }]));
  const t = textoDaConferencia({ chave: '2026-10', porSerie: [{ modelo: 'nfce', serie: '1', de: 10, ate: 20, autorizadas: 9, canceladas: 1, rejeitadas: 0, denegadas: 1, buracos: [{ de: 12, ate: 14 }] }],
    contingenciaPendente: 2, compras: 3, comprasSemXml: 1, vendasSemNota: { n: 4, total: 321.5 } }, { negocio_nome: 'Loja X', cnpj: '12345678000190' });
  confere('o texto cita buraco, denegada, contingência, vendas sem nota e compra sem XML',
    ['nº 12 a 14 (3 números)', 'denegada', 'contingência', '4 venda(s)', 'R$ 321,50', 'sem o XML'].every((x) => t.includes(x)), t);
  const limpo = textoDaConferencia({ chave: '2026-10', porSerie: [], contingenciaPendente: 0, compras: 0, comprasSemXml: 0, vendasSemNota: { n: 0, total: 0 } });
  confere('sem nada errado, diz que está em ordem', limpo.includes('Nada fora do lugar'), limpo);
}

console.log('\nalerta de limite');
{
  confere('MEI tranquilo: sem alerta', alertaDeLimite({ regime: 'mei', receitaAno: 20000, mes: 6 }) === null);
  confere('MEI a 80%: atenção', alertaDeLimite({ regime: 'mei', receitaAno: 66000, mes: 11 })?.nivel === 'atencao');
  confere('MEI no ritmo de passar: atenção', alertaDeLimite({ regime: 'mei', receitaAno: 50000, mes: 6 })?.texto.includes('ritmo'));
  const ate20 = alertaDeLimite({ regime: 'mei', receitaAno: 90000, mes: 12 });
  confere('MEI até 20% acima: urgente, sai em janeiro', ate20?.nivel === 'urgente' && ate20.texto.includes('1º de janeiro'), ate20?.texto);
  const acima = alertaDeLimite({ regime: 'mei', receitaAno: 100000, mes: 12 });
  confere('MEI mais de 20% acima: retroage ao início do ano', acima?.texto.includes('deste ano'), acima?.texto);
  confere('Simples perto do sublimite: atenção', alertaDeLimite({ regime: 'simples', receitaAno: 3000000, mes: 11 })?.nivel === 'atencao');
  confere('Simples acima do sublimite: urgente', alertaDeLimite({ regime: 'simples', receitaAno: 3700000, mes: 11 })?.texto.includes('ICMS e ISS'));
  confere('Simples acima do teto: exclusão', alertaDeLimite({ regime: 'simples', receitaAno: 4900000, mes: 12 })?.texto.includes('exclusão'));
  confere('outro regime: nada', alertaDeLimite({ regime: 'presumido', receitaAno: 9e9, mes: 12 }) === null);
}

console.log('\nretrato do mês fechado');
{
  const f = { receitas: { total: 1000 }, totalDespesas: 400, resultado: 600, vendas: [1, 2], despesas: [1] };
  const n = numerosDoMes(f);
  confere('os números do retrato', n.receita === 1000 && n.despesas === 400 && n.resultado === 600 && n.lancamentos === 3);
  confere('igual: sem diferença', diferencaDoRetrato(n, { ...n }) === null && diferencaDoRetrato(null, n) === null);
  const d = diferencaDoRetrato(n, { ...n, receita: 1100, lancamentos: 4 });
  confere('mudou: diz o quê', d && d.diferencas.map((x) => x.campo).join() === 'receita,lancamentos', JSON.stringify(d));
  confere('centavo de arredondamento não conta', diferencaDoRetrato(n, { ...n, receita: 1000.001 }) === null);
}

console.log('\npedido de documento');
{
  confere('texto curto: erro', validaPedido({ texto: 'a' }, '2026-11-27').erros?.texto);
  confere('prazo no passado: erro', validaPedido({ texto: 'a nota do aluguel', prazo: '2026-01-01' }, '2026-11-27').erros?.prazo);
  const ok = validaPedido({ texto: '  a nota   do aluguel ', mes: '2026-10', prazo: '2026-12-05', movimentoId: 'lixo' }, '2026-11-27');
  confere('válido: texto limpo, mês, prazo; id inválido de lançamento some', ok.ok && ok.dados.texto === 'a nota do aluguel' && ok.dados.mes === '2026-10' && ok.dados.prazo === '2026-12-05' && ok.dados.movimentoId === null, JSON.stringify(ok));
  confere('mês inválido vira null', validaPedido({ texto: 'abc', mes: '2026-13' }).dados.mes === null);
}

console.log('\nperfis de acesso');
{
  confere('três perfis, todos com ver', Object.keys(PERFIS_DE_ACESSO).join() === 'fiscal,contabil,completo' && Object.values(PERFIS_DE_ACESSO).every((p) => p.escopos.includes('ver')));
  confere('Só fiscal não leva o pacote financeiro', !PERFIS_DE_ACESSO.fiscal.escopos.includes('pacote') && PERFIS_DE_ACESSO.fiscal.escopos.includes('fiscal'));
  confere('reconhece o perfil pelos escopos (qualquer ordem)', perfilDosEscopos(['fiscal', 'ver']) === 'fiscal' && perfilDosEscopos(['ver', 'pacote']) === null);
  const f = new URLSearchParams([['perfil', 'completo'], ['escopos', 'ver']]);
  confere('perfil marcado vence as caixas', escoposDoFormulario(f).join() === 'ver,pacote,fiscal,mapa,fechar');
  const g = new URLSearchParams([['perfil', ''], ['escopos', 'ver'], ['escopos', 'mapa']]);
  confere('"Escolher abaixo" usa as caixas', escoposDoFormulario(g).join() === 'ver,mapa');
  confere('perfil inventado não vale', escoposDoFormulario(new URLSearchParams([['perfil', 'tudo'], ['escopos', 'ver']])).join() === 'ver');
  confere('rótulo do fiscal', rotuloDoEscopo('fiscal').includes('XML'));
}

console.log('\ntelas');
{
  const casa = '0a1b2c3d-0000-4000-8000-0123456789ab';
  const so = painelDoContador({ form: 'F', casa, mes: '2026-10', escopos: ['ver'], pedidos: [] });
  confere('só ver: sem botão de arquivo nem de notas, mas com pedido de documento', !so.includes('/lancamentos') && !so.includes('fiscal.zip') && so.includes(`/escritorio/empresas/${casa}/pedidos`));
  const tudo = painelDoContador({ form: 'F', casa, mes: '2026-10', escopos: ['ver', 'pacote', 'fiscal', 'mapa'], contasNaoNumericas: ['1.1.1.01'],
    alerta: { nivel: 'urgente', texto: 'MEI <passou>' }, mudou: { fechadoEm: '2026-11-02T12:00:00Z', diferencas: [{ campo: 'receita', rotulo: 'Receita bruta', antes: 1, agora: 2 }] },
    pedidos: [{ id: 'p1', texto: 'nota <x>', estado: 'respondido', usuario_nome: 'Ana', criado_em: new Date(), visto_em: new Date(), resposta: 'lancei', respondido_em: new Date() }] });
  confere('com pacote e fiscal: os três layouts e o ZIP fiscal', ['sistema=dominio', 'sistema=alterdata', 'sistema=generico', 'fiscal.zip'].every((x) => tudo.includes(x)));
  confere('avisa da conta não reduzida e liga ao plano de contas', tudo.includes('conta reduzida') && tudo.includes('/mapa?'));
  confere('alerta, mudança e pedido aparecem escapados', tudo.includes('MEI &lt;passou&gt;') && tudo.includes('mudaram depois do fechamento') && tudo.includes('nota &lt;x&gt;') && tudo.includes('lancei'));
  const u = { id: 'u1', nome: 'Admin', perfil: 'admin', escritorioNome: 'Esc' };
  const eq = paginaEquipeEscritorio({ u, form: 'F', equipe: [{ id: 'u1', nome: 'Admin', email: 'a@x', perfil: 'admin', ativo: true, mfa: true, tem_senha: true }, { id: 'u2', nome: 'Bia', email: 'b@x', perfil: 'auxiliar', ativo: true, mfa: false, tem_senha: true, empresas: 2 }],
    link: { para: 'Bia', url: 'https://z/escritorio/acesso/TOKEN' } });
  confere('equipe: ninguém zera a si mesmo; o outro tem zerar e desativar', !eq.includes('/escritorio/equipe/u1/zerar') && eq.includes('/escritorio/equipe/u2/zerar') && eq.includes('Desativar'));
  confere('equipe: o link aparece uma vez com o aviso', eq.includes('https://z/escritorio/acesso/TOKEN') && eq.includes('não aparece de novo'));
  confere('link vencido: tela de link inválido', paginaAcessoColaborador({ dados: null }).includes('não vale mais'));
  const rec = paginaAcessoColaborador({ dados: { email: 'b@x', escritorio: 'Esc', recomeco: true }, token: 'T' });
  confere('recomeço não pede o nome de novo', !rec.includes('name="nome"') && rec.includes('senha nova'));
  confere('dono: sem pedido, sem bloco', blocoPedidosDoContador({ pedidos: [] }) === '');
  const dono = blocoPedidosDoContador({ form: 'F', pedidos: [{ id: '0a1b2c3d-0000-4000-8000-0123456789ab', texto: 'a nota', estado: 'aberto', escritorio: 'Esc', usuario_nome: 'Ana', criado_em: new Date() }] });
  confere('dono: o pedido com o campo de resposta', dono.includes('/contador/pedidos/0a1b2c3d-0000-4000-8000-0123456789ab/responder') && dono.includes('name="resposta"'));
}

console.log(`\n${passou} ok, ${falhou} falharam`);
process.exitCode = falhou ? 1 : 0;
