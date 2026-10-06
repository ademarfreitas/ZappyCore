import {
  indicadores, precoPorMargem, totaisDaVenda, parcelas, somaMeses,
  situacaoDaConta, inadimplencia, textoCobranca, dre, variacao,
  progressoDaMeta, estoqueBaixo,
} from '../src/negocio.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};

console.log('\npreço, margem e markup');
{
  // O exemplo da especificação: venda 100, custo 60
  const i = indicadores(100, 60);
  confere('lucro por unidade', i.lucro === 40);
  confere('margem 40%', i.margem === 40, String(i.margem));
  confere('markup 66,67%', i.markup === 66.67, String(i.markup));
}
{
  // O exemplo da calculadora: custo 40, margem desejada 40%
  const p = precoPorMargem(40, 40);
  confere('preço calculado 66,67', p.preco === 66.67, String(p.preco));
  confere('e a margem volta em 40%', p.margem === 40, String(p.margem));
  confere('margem de 100% é impossível', precoPorMargem(40, 100) === null);
}
confere('preço sem custo dá margem 100%', indicadores(50, 0).margem === 100);
confere('e markup indefinido', indicadores(50, 0).markup === null);

console.log('\nvenda');
{
  // "Vendi 5 camisetas para João por 110 cada", custo 60
  const t = totaisDaVenda([{ quantidade: 5, precoUnitario: 110, custoUnitario: 60 }]);
  confere('total 550', t.total === 550, String(t.total));
  confere('custo 300', t.custo === 300);
  confere('lucro 250', t.lucro === 250);
  confere('margem 45,45%', t.margem === 45.45, String(t.margem));
}
{
  const t = totaisDaVenda(
    [{ quantidade: 2, precoUnitario: 100, custoUnitario: 60, desconto: 10 }], 20);
  confere('desconto do item e do documento somam', t.desconto === 30, String(t.desconto));
  confere('total desconta os dois', t.total === 170, String(t.total));
}
{
  const t = totaisDaVenda([{ quantidade: 1, precoUnitario: 800 }]);
  confere('serviço sem custo tem margem 100%', t.margem === 100);
}

console.log('\nparcelamento');
{
  const p = parcelas(1000, 3, '2026-10-05');
  confere('gera três parcelas', p.length === 3);
  confere('a soma fecha com o total', p.reduce((s, x) => s + x.valor, 0) === 1000,
    String(p.reduce((s, x) => s + x.valor, 0)));
  confere('a sobra vai na última', p[2].valor === 333.34, String(p[2].valor));
  confere('vencimentos mês a mês',
    p.map((x) => x.vencimento).join(',') === '2026-10-05,2026-11-05,2026-12-05');
}
confere('dia 31 em mês de 30 não escorrega', somaMeses('2026-10-31', 1) === '2026-11-30');
confere('e em fevereiro cai em 28', somaMeses('2026-01-31', 1) === '2026-02-28');

console.log('\nsituação da conta');
const hoje = '2026-10-20';
{
  const s = situacaoDaConta({ valor: 500, dataCaixa: '2026-10-25' }, hoje);
  confere('vencimento no futuro: a vencer', s.situacao === 'a_vencer');
}
confere('vencimento hoje: vence hoje',
  situacaoDaConta({ valor: 500, dataCaixa: hoje }, hoje).situacao === 'vence_hoje');
{
  const s = situacaoDaConta({ valor: 500, dataCaixa: '2026-10-08' }, hoje);
  confere('vencido: em atraso', s.situacao === 'em_atraso');
  confere('e conta 12 dias', s.diasAtraso === 12, String(s.diasAtraso));
}
confere('pago quando baixou tudo',
  situacaoDaConta({ valor: 500, valorBaixado: 500, dataCaixa: '2026-10-08' }, hoje).situacao === 'pago');
{
  // O caso que a especificação não resolve: vencida E parcial ao mesmo tempo
  const s = situacaoDaConta({ valor: 500, valorBaixado: 200, dataCaixa: '2026-10-08' }, hoje);
  confere('vencida e parcial: continua em atraso', s.situacao === 'em_atraso');
  confere('e marca parcial separado', s.parcial === true);
  confere('com saldo de 300', s.saldo === 300);
}

console.log('\ninadimplência');
const contas = [
  { tipo: 'entrada', clienteId: 'c1', cliente: 'João Silva', valor: 850, dataCaixa: '2026-10-08' },
  { tipo: 'entrada', clienteId: 'c2', cliente: 'Maria Souza', valor: 420, dataCaixa: '2026-10-12' },
  { tipo: 'entrada', clienteId: 'c3', cliente: 'Carlos Oliveira', valor: 1200, dataCaixa: '2026-10-15' },
  { tipo: 'entrada', clienteId: 'c1', cliente: 'João Silva', valor: 300, dataCaixa: '2026-10-25' },
  { tipo: 'saida', clienteId: null, valor: 900, dataCaixa: '2026-10-01' },
];
{
  const r = inadimplencia(contas, hoje);
  confere('três clientes devendo', r.clientes === 3, String(r.clientes));
  confere('total vencido 2.470', r.totalVencido === 2470, String(r.totalVencido));
  confere('ignora conta a pagar', !r.lista.some((x) => x.cliente === undefined));
  confere('ignora o que ainda não venceu', r.lista.find((x) => x.clienteId === 'c1').vencido === 850);
  confere('ordena pelo maior atraso', r.lista[0].cliente === 'João Silva', r.lista[0].cliente);
}
confere('filtra por valor mínimo',
  inadimplencia(contas, hoje, { valorMinimo: 500 }).clientes === 2);
{
  // atrasos: João 12 dias, Maria 8, Carlos 5 — só o João passa de 10
  const r = inadimplencia(contas, hoje, { diasMinimos: 10 });
  confere('filtra por dias de atraso', r.clientes === 1, String(r.clientes));
  confere('e sobra quem atrasou mais', r.lista[0]?.cliente === 'João Silva');
}

console.log('\ncobrança');
{
  const t = textoCobranca({
    cliente: 'João', valor: 850, vencimento: '2026-10-08', diasAtraso: 12, negocio: 'Oficina do Ademar',
  });
  confere('chama pelo nome', t.includes('Oi, João!'));
  confere('diz o valor', t.includes('R$ 850,00'));
  confere('diz a data e o atraso', t.includes('08/10/2026') && t.includes('12 dias'));
  confere('pede o comprovante e explica para quê', t.includes('envie o comprovante de pagamento') && t.includes('dar baixa no sistema'));
  confere('assina com o negócio', t.includes('Agradecemos,\nOficina do Ademar'));

  // uma conta: o cliente precisa saber DE QUE se trata, e o valor aparece
  // uma vez só — repetir logo abaixo parece cobrança dobrada
  const uma = textoCobranca({
    cliente: 'João', negocio: 'Oficina do Ademar',
    itens: [{ valor: 850, vencimento: '2026-10-08', diasAtraso: 12, oQueE: 'venda #7 de 01/10 · 2 Pastilha de freio' }],
  });
  confere('uma conta diz do que se trata', uma.includes('Referente a: venda #7 de 01/10 · 2 Pastilha de freio.'));
  confere('uma conta não repete o valor', (uma.match(/R\$ 850,00/g) ?? []).length === 1, uma);
  confere('uma conta não tem linha de total', !uma.includes('Total:'));

  // várias: cada uma separada, e o total UMA vez
  const varias = textoCobranca({
    cliente: 'Carlos', negocio: 'Oficina do Ademar',
    itens: [
      { valor: 1200, vencimento: '2026-08-13', diasAtraso: 41, oQueE: 'venda #7 · 3 Camiseta' },
      { valor: 890, vencimento: '2026-09-13', diasAtraso: 10, oQueE: 'venda #9 · parcela 2/2' },
    ],
  });
  confere('separa cada conta vencida', varias.includes('venda #7 · 3 Camiseta') && varias.includes('venda #9 · parcela 2/2'));
  confere('cada conta com seu valor e seu prazo',
    varias.includes('R$ 1.200,00 — venceu em 13/08/2026, há 41 dias')
    && varias.includes('R$ 890,00 — venceu em 13/09/2026, há 10 dias'));
  confere('o total aparece uma vez só', (varias.match(/Total:/g) ?? []).length === 1 && varias.includes('Total: R$ 2.090,00'));
  confere('o total fecha com a soma das contas', varias.includes('R$ 2.090,00'));
  confere('não vaza undefined em nenhuma forma', !/undefined|NaN/.test(t + uma + varias));

  // conta sem venda nem descrição não inventa referência
  const sem = textoCobranca({ cliente: 'Ana', negocio: 'X', itens: [{ valor: 100, vencimento: '2026-09-01', diasAtraso: 3, oQueE: null }] });
  confere('sem referência, não inventa', !sem.includes('Referente a') && sem.includes('R$ 100,00'));
}

console.log('\nDRE gerencial');
{
  const tipos = { venda: 'receita', mercadoria: 'custo', estrutura: 'despesa', marketing: 'despesa' };
  const movs = [
    { tipo: 'entrada', categoria: 'venda', valor: 24800 },
    { tipo: 'saida', categoria: 'mercadoria', valor: 14200 },
    { tipo: 'saida', categoria: 'estrutura', valor: 3200 },
    { tipo: 'saida', categoria: 'marketing', valor: 1160 },
    { tipo: 'transferencia', categoria: 'venda', valor: 5000 },
  ];
  const d = dre(movs, tipos);
  confere('faturamento 24.800', d.faturamento === 24800);
  confere('lucro bruto 10.600', d.lucroBruto === 10600);
  confere('resultado 6.240', d.resultado === 6240);
  confere('transferência não entra em nada', d.faturamento === 24800 && d.despesas === 4360);
  confere('de cada R$100 sobram R$25,16', d.sobraPorCem === 25.16, String(d.sobraPorCem));
}
confere('variação positiva', variacao(120, 100) === 20);
confere('variação negativa', variacao(80, 100) === -20);
confere('sem anterior não inventa', variacao(80, 0) === null);

console.log('\nmetas e estoque');
{
  const m = progressoDaMeta(30000, 22450);
  confere('atingido 74,83%', m.percentual === 74.83, String(m.percentual));
  confere('restante 7.550', m.restante === 7550);
}
{
  const baixo = estoqueBaixo([
    { tipo: 'produto', ativo: true, nome: 'Camiseta', estoque: 2, estoqueMinimo: 5 },
    { tipo: 'produto', ativo: true, nome: 'Boné', estoque: 20, estoqueMinimo: 5 },
    { tipo: 'produto', ativo: true, nome: 'Meia', estoque: 5, estoqueMinimo: 5 },
    { tipo: 'servico', ativo: true, nome: 'Instalação', estoque: 0, estoqueMinimo: null },
  ]);
  confere('pega os que estão no mínimo ou abaixo', baixo.length === 2, String(baixo.length));
  confere('o mais crítico vem primeiro', baixo[0].nome === 'Camiseta');
  confere('serviço nunca entra', !baixo.some((p) => p.tipo === 'servico'));
}

console.log('\no contrato inteiro das parcelas, não só a soma');
{
  // A soma fechar não basta: arredondar para cima faz R$ 1,00 em 36x virar
  // 35 parcelas de R$ 0,03 e uma última NEGATIVA. O teste de mutação mostrou
  // que só conferir a soma deixava isso passar.
  const cent = (v) => Math.round(v * 100) / 100;
  let quebrou = null;
  for (let total = 1; total <= 50000 && !quebrou; total += 97) {
    for (const valor of [total / 100, total]) {       // centavos e reais
      for (let n = 1; n <= 36; n++) {
        const p = parcelas(valor, n, '2026-10-05');
        const soma = cent(p.reduce((s, x) => s + x.valor, 0));
        const primeiras = p.slice(0, -1).map((x) => x.valor);
        const ultima = p.at(-1).valor;
        const iguais = primeiras.every((v) => v === primeiras[0]);
        const sobraJusta = primeiras.length === 0 || (ultima >= primeiras[0] && cent(ultima - primeiras[0]) < n * 0.01 + 1e-9);
        if (soma !== cent(valor) || p.some((x) => x.valor <= 0 && valor >= n * 0.01) || !iguais || !sobraJusta) {
          quebrou = { valor, n, parcelas: p.map((x) => x.valor) };
          break;
        }
      }
      if (quebrou) break;
    }
  }
  confere('nenhuma parcela negativa, todas iguais, a última leva só a sobra de centavos',
    quebrou === null, JSON.stringify(quebrou)?.slice(0, 200));
  confere('R$ 1,00 em 36x não tem parcela negativa', parcelas(1, 36, '2026-10-05').every((x) => x.valor > 0));
}

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
