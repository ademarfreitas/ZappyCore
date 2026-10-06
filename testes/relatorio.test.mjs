import { textoDoRelatorio } from '../src/relatorio.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};

const dono = { nome: 'Ademar', negocio: 'Ademar imports', mei: true, tetoAnual: 81000 };

const vazio = {
  hoje: '2026-09-20',
  agora: { faturamento: 0, custos: 0, despesas: 0, lucroBruto: 0, resultado: 0, sobraPorCem: null },
  antes: { faturamento: 0, custos: 0, despesas: 0, lucroBruto: 0, resultado: 0, sobraPorCem: null },
  emAberto: { vencidoReceber: 0, aReceber: 0, vencidoPagar: 0, aPagar: 0, sobraPrevista: 0 },
  quemDeve: [],
  limite: { faturado: 0, teto: 81000, restante: 81000, usado: 0, mesEstouro: null, estourou: false },
};

const cheio = {
  hoje: '2026-09-20',
  agora: { faturamento: 24800, custos: 14200, despesas: 4360, lucroBruto: 10600, resultado: 6240, sobraPorCem: 25 },
  antes: { faturamento: 22150, custos: 13100, despesas: 4180, lucroBruto: 9050, resultado: 4870, sobraPorCem: 22 },
  emAberto: { vencidoReceber: 2470, aReceber: 5180, vencidoPagar: 0, aPagar: 3900, sobraPrevista: 3750 },
  quemDeve: [
    { cliente: 'João Silva', deve: 850, dias: 42, contas: 1, acao: 'ligar' },
    { cliente: 'Carlos Oliveira', deve: 1200, dias: 5, contas: 1, acao: 'lembrar' },
  ],
  limite: { faturado: 63400, teto: 81000, restante: 17600, usado: 78.3, mesEstouro: 11, estourou: false },
};

console.log('\nrelatório com o mês vazio');
{
  const t = textoDoRelatorio({ dono, dados: vazio });
  confere('nomeia o negócio e o mês', t.includes('Ademar imports') && t.includes('setembro'));
  confere('diz que não há nada em vez de mostrar zeros', t.includes('Ainda não registrei'));
  confere('ensina como registrar', t.includes('vendi 500 pro João'));
  confere('não fala de teto sem faturamento', !t.includes('Limite do MEI'));
  confere('é curto', t.split('\n').length <= 10, `${t.split('\n').length} linhas`);
}

console.log('\nrelatório com movimento');
{
  const t = textoDoRelatorio({ dono, dados: cheio });
  confere('abre pelo que ganhou', t.includes('*Você ganhou R$ 6.240*'));
  confere('compara com o mês passado', t.includes('R$ 4.870') && t.includes('Melhorou.'));
  confere('mostra para onde foi', t.includes('Vendeu R$ 24.800') && t.includes('− Custos R$ 14.200'));
  confere('traduz a margem', t.includes('De cada R$ 100 vendidos, R$ 25'));
  confere('lista quem deve', t.includes('João Silva — R$ 850, 42 dias'));
  confere('e diz o que fazer com quem atrasou muito', t.includes('(hora de ligar)'));
  confere('não manda ligar para quem atrasou pouco',
    t.includes('Carlos Oliveira — R$ 1.200, 5 dias') && !t.includes('5 dias (hora de ligar)'));
  confere('mostra os próximos 30 dias', t.includes('Deve sobrar R$ 3.750'));
  confere('avisa do teto do MEI', t.includes('R$ 63.400 de R$ 81.000'));
  confere('e diz quando estoura', t.includes('passa do limite em novembro'));
  confere('termina oferecendo o painel', t.trim().endsWith('manda _painel_.'));
  confere('cabe numa mensagem', t.length < 1200, `${t.length} caracteres`);
}

console.log('\nbordas');
{
  const t = textoDoRelatorio({ dono: { ...dono, mei: false }, dados: cheio });
  confere('quem não é MEI não vê teto', !t.includes('Limite do MEI'));
}
{
  const caiu = { ...cheio, agora: { ...cheio.agora, resultado: 3000 } };
  confere('mês pior diz que caiu', textoDoRelatorio({ dono, dados: caiu }).includes('Caiu.'));
}
{
  const primeiro = { ...cheio, antes: { ...vazio.antes } };
  const t = textoDoRelatorio({ dono, dados: primeiro });
  confere('sem mês anterior não inventa comparação', !t.includes('Melhorou') && !t.includes('Caiu'));
}
{
  const estourado = { ...cheio, limite: { ...cheio.limite, faturado: 82000, estourou: true } };
  confere('teto estourado manda falar com o contador',
    textoDoRelatorio({ dono, dados: estourado }).includes('contador'));
}
{
  const semDevedor = { ...cheio, emAberto: { ...cheio.emAberto, vencidoReceber: 0 }, quemDeve: [] };
  confere('sem devedor, a seção some',
    !textoDoRelatorio({ dono, dados: semDevedor }).includes('Te devem'));
}
{
  const semNegocio = textoDoRelatorio({ dono: { nome: 'Ana', mei: false }, dados: cheio });
  confere('sem nome de negócio usa o da pessoa', semNegocio.startsWith('*Ana*'));
}

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
