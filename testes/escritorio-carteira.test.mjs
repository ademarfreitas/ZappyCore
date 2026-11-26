/**
 * As regras puras da carteira do escritório e da tabela de rotas (sem banco):
 * neutralização de fórmula no CSV, teto do ZIP, e a tabela de rotas que não
 * deixa uma rota de empresa levar :id/:token nem uma rota comum levar :casa.
 */
import { csvDaCarteira, MAXIMO_NO_ZIP, nomeDeArquivo, filtraCarteira, situacaoDaEmpresa } from '../src/escritorio/carteira.js';
import { ROTAS, problemasDaTabela, achaRota } from '../src/escritorio/rotas.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 300)}`); }
};

console.log('\nCSV da carteira');
for (const nome of ['=1+1', '+cmd', '-2', '@SOMA(A1)', '\t=x']) {
  const csv = csvDaCarteira([{ empresa: nome, regime: 'mei', situacao: 'pronto', receita: 1, falta: [nome] }], '2026-09');
  const linha = csv.split('\n')[1];
  confere(`"${nome.trim()}" não abre a célula como fórmula`, !/(^|;)"?[=+\-@\t]/.test(linha), linha);
}
confere('texto comum não ganha apóstrofo', !csvDaCarteira([{ empresa: 'Padaria Boa', regime: 'mei', situacao: 'pronto', receita: 1, falta: [] }], '2026-09').includes("'Padaria"));
confere('o teto do ZIP em lote é 80', MAXIMO_NO_ZIP === 80);
confere('nome de arquivo sem acento nem barra', nomeDeArquivo('Pão/Café') === 'pao-cafe');
confere('situação e filtro', situacaoDaEmpresa({ fechado: true, chave: '2026-09', hoje: '2026-10-29' }) === 'fechado' && filtraCarteira([{ situacao: 'pronto' }, { situacao: 'erro' }], 'prontas').length === 1);

console.log('\na tabela de rotas');
confere('sem problemas', problemasDaTabela().length === 0, problemasDaTabela().join());
confere('toda rota de empresa tem :casa e escopo; nenhuma outra tem :casa', ROTAS.every((r) => (r.nivel === 'empresa') === r.padrao.includes(':casa')));
const ruim = [...ROTAS, { id: 'x', metodo: 'GET', padrao: '/escritorio/empresas/:casa/:id', nivel: 'empresa', escopo: 'ver' }];
confere('o conferidor pega rota de empresa com :id', problemasDaTabela(ruim).some((p) => /:id/.test(p)));
const u = '0a1b2c3d-0000-4000-8000-0123456789ab';
confere(':id e :token entram nas rotas do escritório e do convite', achaRota('POST', `/escritorio/pedidos/${u}/aceitar`)?.id === u && achaRota('GET', `/escritorio/convite/${'a'.repeat(43)}`)?.token === 'a'.repeat(43));
confere('uuid manipulado não casa', achaRota('GET', `/escritorio/empresas/${u}x`) === null && achaRota('GET', '/escritorio/empresas/1') === null);

console.log(`\n${passou} ok, ${falhou} falharam`);
process.exitCode = falhou ? 1 : 0;
