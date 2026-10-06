import {
  diaNoMes,
  ocorrencias,
  previsao,
  previsaoDoMes,
  avisoDeOrcamento,
} from '../src/recorrentes.js';
import { EQUIVALENCIAS, FORA_DE_PROPOSITO, CATEGORIAS_SENSIVEIS } from '../src/dominio.js';

let passou = 0;
let falhou = 0;
const confere = (nome, cond, det = '') => {
  if (cond) { passou++; console.log(`  ok   ${nome}`); }
  else { falhou++; console.log(`  FALHOU ${nome} ${det}`); }
};

const aluguel = {
  id: 'r1', rotulo: 'Aluguel', valor: 2400, dia: 5, periodicidade: 'mensal',
  bolso: 'casa', categoria: 'moradia', tipo: 'saida', inicio: '2026-01-05',
};
const escola = {
  id: 'r2', rotulo: 'Escola do Pedro', valor: 980, dia: 7, periodicidade: 'mensal',
  bolso: 'casa', categoria: 'educacao', tipo: 'saida', inicio: '2026-02-07',
};

console.log('\ndia do mês');
confere('dia normal', diaNoMes(5, 2026, 10) === '2026-10-05');
confere('dia 31 em mês de 30 cai no último dia', diaNoMes(31, 2026, 11) === '2026-11-30');
confere('dia 31 em fevereiro cai em 28', diaNoMes(31, 2026, 2) === '2026-02-28');
confere('ano bissexto dá 29', diaNoMes(31, 2028, 2) === '2028-02-29');

console.log('\nocorrências');
{
  const o = ocorrencias(aluguel, '2026-09-01', '2026-11-30');
  confere('mensal gera uma por mês', o.length === 3, o.join(','));
  confere('nas datas certas', o.join(',') === '2026-09-05,2026-10-05,2026-11-05');
}
{
  const o = ocorrencias({ ...aluguel, inicio: '2026-10-05' }, '2026-09-01', '2026-11-30');
  confere('não gera antes do início', o.length === 2, o.join(','));
}
{
  const o = ocorrencias({ ...aluguel, fim: '2026-10-05' }, '2026-09-01', '2026-11-30');
  confere('para no fim da vigência', o.join(',') === '2026-09-05,2026-10-05');
}
{
  const anual = { ...aluguel, id: 'r3', periodicidade: 'anual', inicio: '2026-03-10', dia: 10 };
  const o = ocorrencias(anual, '2026-01-01', '2027-12-31');
  confere('anual gera uma por ano', o.join(',') === '2026-03-10,2027-03-10', o.join(','));
}
{
  const semanal = { ...aluguel, id: 'r4', periodicidade: 'semanal', dia: 1, inicio: '2026-09-01' };
  const o = ocorrencias(semanal, '2026-09-01', '2026-09-30');
  confere('semanal cai sempre no mesmo dia da semana', o.every((d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 1), o.join(','));
}

console.log('\nprevisão: o que vai sair');
{
  const p = previsao({
    recorrentes: [aluguel, escola],
    movimentos: [
      { id: 'm1', rotulo: 'Fatura', valor: 3842, tipo: 'saida', bolso: 'casa', situacao: 'pendente', dataCaixa: '2026-10-10' },
      { id: 'm2', rotulo: 'Mercado', valor: 200, tipo: 'saida', bolso: 'casa', situacao: 'baixado', dataCaixa: '2026-10-02' },
    ],
    de: '2026-10-01',
    ate: '2026-10-31',
  });
  confere('junta recorrente com pendente', p.itens.length === 3, String(p.itens.length));
  confere('ignora o que já foi baixado', !p.itens.some((i) => i.id === 'm2'));
  confere('soma as saídas', p.totalSaida === 2400 + 980 + 3842, String(p.totalSaida));
  confere('vem em ordem de data', p.itens.map((i) => i.dataCaixa).join(',') === '2026-10-05,2026-10-07,2026-10-10');
}
{
  // O aluguel de outubro já foi lançado: não pode aparecer duas vezes.
  const p = previsao({
    recorrentes: [aluguel],
    movimentos: [
      { id: 'm3', recorrenteId: 'r1', valor: 2400, tipo: 'saida', bolso: 'casa', situacao: 'baixado', dataCaixa: '2026-10-05' },
    ],
    de: '2026-10-01',
    ate: '2026-10-31',
  });
  confere('não conta duas vezes o recorrente já lançado', p.totalSaida === 0, String(p.totalSaida));
}
{
  const p = previsao({
    recorrentes: [aluguel, { ...escola, bolso: 'negocio' }],
    movimentos: [],
    de: '2026-10-01', ate: '2026-10-31', bolso: 'casa',
  });
  confere('filtra por bolso', p.totalSaida === 2400, String(p.totalSaida));
}

console.log('\nprevisão do mês (no lugar de saldo disponível)');
{
  const p = previsao({ recorrentes: [aluguel, escola], movimentos: [], de: '2026-10-01', ate: '2026-10-31' });
  const r = previsaoDoMes({ receitaPrevista: 14200, previsao: p });
  confere('sobra = entra menos sai', r.sobra === 14200 - 3380, String(r.sobra));
  confere('comprometido em fração', Math.round(r.comprometido * 100) === 24, String(r.comprometido));
}

console.log('\norçamento');
{
  const limites = [{ categoria: 'supermercado', rotulo: 'Supermercado', valor: 2000 }];
  confere('cala abaixo do ponto de atenção',
    avisoDeOrcamento({ limites, gastoPorCategoria: { supermercado: 1000 }, hoje: '2026-10-20' }) === null);
  const a = avisoDeOrcamento({ limites, gastoPorCategoria: { supermercado: 1700 }, hoje: '2026-10-20' });
  confere('avisa em 85%', a?.includes('85%'), a ?? 'null');
  confere('e diz quantos dias faltam', a?.includes('faltam 11 dias'), a ?? 'null');
  const b = avisoDeOrcamento({ limites, gastoPorCategoria: { supermercado: 2300 }, hoje: '2026-10-20' });
  confere('avisa quando passou', b?.includes('passou'), b ?? 'null');
  confere('e diz quanto passou', b?.includes('300,00'), b ?? 'null');
}

console.log('\nvocabulário');
confere('glossário cobre os nomes da lista do mercado', EQUIVALENCIAS.length >= 15, String(EQUIVALENCIAS.length));
confere('saldo disponível está registrado como fora de propósito',
  FORA_DE_PROPOSITO.some(([n]) => n === 'Saldo disponível'));
confere('saúde marcada como categoria sensível', CATEGORIAS_SENSIVEIS.includes('saude'));

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
