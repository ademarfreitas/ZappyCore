/**
 * O analista sem banco e sem API: a calculadora, a conferência dos números,
 * quem vai para o analista, o filtro de ferramentas por perfil e plano, e o
 * laço de ferramentas com um cliente falso (refaz quando inventa número).
 */
import { calcula, confere, numerosDaResposta } from '../src/analista/confere.js';
import { ferramentasPara, enxuga, periodoValido, periodoAnterior } from '../src/analista/ferramentas.js';
import { pergunta, pedeAnalise, limiteDoMes } from '../src/analista/analista.js';
import { acessoDoPerfil } from '../src/perfis.js';
import { PLANOS } from '../src/planos.js';

let passou = 0, falhou = 0;
const ok = (n, c, d = '') => { if (c) { passou++; console.log(`  ok   ${n}`); } else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 400)}`); } };

// ------------------------------------------------------------ calculadora
ok('soma e precedência', calcula('2 + 3 * 4').resultado === 14);
ok('parênteses e divisão', calcula('(12500 - 9800) / 9800 * 100').resultado === 27.551);
ok('vírgula decimal', calcula('1234,5 + 0,5').resultado === 1235);
ok('milhar brasileiro', calcula('R$ 1.234,56 * 2').resultado === 2469.12);
ok('percentual', calcula('200 * 15%').resultado === 30);
ok('menos unário', calcula('-(3 - 5)').resultado === 2);
ok('divisão por zero vira erro', !!calcula('1/0').erro);
ok('nada de código', !!calcula('process.exit(1)').erro);
ok('expressão incompleta', !!calcula('2 +').erro);

// ------------------------------------------------------------ conferência
const nums = numerosDaResposta('Vendeu *R$ 12.345,67* (12,5% a mais), uns R$ 12 mil; e R$ 1,2 milhão no ano. Ticket R$ 50.');
ok('lê R$ com milhar', nums.some((n) => n.valor === 12345.67));
ok('lê percentual', nums.some((n) => n.tipo === 'pct' && n.valor === 12.5));
ok('lê "mil" e "milhão"', nums.some((n) => n.valor === 12000) && nums.some((n) => n.valor === 1200000));
ok('ponto final não atrapalha', nums.some((n) => n.valor === 50));
const fontes = [{ faturamento: 12345.67, variacao_pct: 12.48, ano: 1203456.1, anterior: { total: -500 } }, { resultado: 50 }];
ok('números das fontes passam', confere('Vendeu R$ 12.345,67 (12,5%), R$ 12,3 mil, R$ 1,2 milhão; prejuízo de R$ 500,00; ticket R$ 50', fontes).ok);
const c = confere('Vendeu R$ 9.999,00 e cresceu 40%', fontes);
ok('número sem origem é pego', !c.ok && c.soltos.includes('R$ 9.999,00') && c.soltos.includes('40%'), JSON.stringify(c));
ok('fração vira percentual', confere('Margem de 23%', [{ m: 0.23 }]).ok);
ok('zero passa sempre', confere('Saldo R$ 0,00', []).ok);
ok('número dentro de texto conta', confere('Caiu R$ 1.250,00', [{ titulo: 'Queda de R$ 1.250,00 na semana' }]).ok);

// ------------------------------------------------------------ quem vai para o analista
ok('"por que" vai', pedeAnalise('Por que vendi menos esta semana?'));
ok('"qual vendedor" vai', pedeAnalise('qual vendedor vendeu mais?'));
ok('"compare" vai', pedeAnalise('compare setembro com agosto'));
ok('"o que repor" vai', pedeAnalise('o que preciso repor?'));
ok('pergunta simples fica na regra', !pedeAnalise('quanto vendi hoje?'));
ok('"quem está me devendo" fica na regra', !pedeAnalise('quem está me devendo?'));

// ------------------------------------------------------------ ferramentas por perfil e plano
const plano = (c) => ({ ...PLANOS[c], codigo: c });
const dono = acessoDoPerfil({ titular: true });
const nomes = (l) => l.map((f) => f.nome);
const tudo = nomes(ferramentasPara({ plano: plano('crm'), acesso: dono }));
ok('dono no CRM tem tudo', ['vendas_resumo', 'vendas_por', 'contas', 'caixa', 'estoque', 'pdv', 'clientes', 'maquininha', 'calcular'].every((n) => tudo.includes(n)), tudo);
const essencial = nomes(ferramentasPara({ plano: plano('essencial'), acesso: dono }));
ok('Essencial sem PDV, CRM e maquininha', !essencial.includes('pdv') && !essencial.includes('clientes') && !essencial.includes('maquininha') && essencial.includes('estoque'), essencial);
const vendedor = nomes(ferramentasPara({ plano: plano('crm'), acesso: acessoDoPerfil({ cargo: 'vendedor' }) }));
ok('vendedor sem dinheiro da empresa', !vendedor.includes('caixa') && !vendedor.includes('contas') && !vendedor.includes('resultado'), vendedor);
ok('calculadora para todos', vendedor.includes('calcular'));
ok('analista está em todos os planos pagos', ['essencial', 'empresa', 'pdv', 'crm'].every((k) => PLANOS[k].recursos.has('analista')));
ok('cota por plano', limiteDoMes(plano('essencial')) === 40 && limiteDoMes(plano('crm')) === 600);

// ------------------------------------------------------------ período e enxuga
ok('período padrão é o mês', JSON.stringify(periodoValido({}, '2026-10-06')) === JSON.stringify({ de: '2026-10-01', ate: '2026-10-06', dias: 6 }));
ok('período invertido é erro', !!periodoValido({ de: '2026-10-06', ate: '2026-10-01' }, '2026-10-06').erro);
ok('período longo é erro', !!periodoValido({ de: '2020-01-01', ate: '2026-10-01' }, '2026-10-06').erro);
ok('período anterior do mesmo tamanho', JSON.stringify(periodoAnterior({ de: '2026-10-01', dias: 6 })) === JSON.stringify({ de: '2026-09-25', ate: '2026-09-30', dias: 6 }));
const e = enxuga({ id: 'x', casa_id: 'y', nome: 'A', dono: '123e4567-e89b-12d3-a456-426614174000', telefone: '55', lista: Array.from({ length: 50 }, (_, i) => ({ i })) });
ok('enxuga tira ids e telefone e corta listas', !('id' in e) && !('casa_id' in e) && !('dono' in e) && !('telefone' in e) && e.lista.length === 40 && e.nome === 'A');

// ------------------------------------------------------------ o laço, com cliente falso
const ctx = { casaId: '00000000-0000-0000-0000-000000000000', hoje: '2026-10-06', plano: plano('crm'), acesso: dono, negocio: 'Loja Teste' };
function falso(roteiro) {
  const pedidos = [];
  return { pedidos, messages: { create: async (p) => { pedidos.push(JSON.parse(JSON.stringify(p))); const r = roteiro[pedidos.length - 1]; return { usage: { input_tokens: 100, output_tokens: 20 }, ...r }; } } };
}
const usa = (id, name, input) => ({ type: 'tool_use', id, name, input });
const texto = (t) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: t }] });

let cli = falso([
  { stop_reason: 'tool_use', content: [{ type: 'text', text: 'Vou calcular.' }, usa('t1', 'calcular', { expressao: '(1500 - 1200) / 1200 * 100' })] },
  texto('Você vendeu *25%* a mais.'),
]);
let r = await pergunta(ctx, 'quanto cresci?', { clienteApi: cli, contaNoBanco: false });
ok('usa ferramenta e responde', r?.texto === 'Você vendeu *25%* a mais.' && r.conferido && r.ferramentas.includes('calcular'), JSON.stringify(r));
ok('resultado da ferramenta volta ao modelo', JSON.stringify(cli.pedidos[1].messages.at(-1)).includes('"resultado\\":25'), JSON.stringify(cli.pedidos[1].messages.at(-1)));
ok('manda as ferramentas e o sistema', cli.pedidos[0].tools.some((t) => t.name === 'vendas_por') && cli.pedidos[0].system.includes('Loja Teste'));
ok('tokens somados', r.tokens.entrada === 200 && r.tokens.saida === 40);

cli = falso([texto('Vendeu R$ 9.999,00.'), texto('Não tenho esse número; consulte as vendas.')]);
r = await pergunta(ctx, 'quanto vendi?', { clienteApi: cli, contaNoBanco: false });
ok('número inventado: pede para refazer', cli.pedidos.length === 2 && JSON.stringify(cli.pedidos[1].messages.at(-1)).includes('R$ 9.999,00'));
ok('refeito sem número passa', r.conferido && r.texto.startsWith('Não tenho'));

cli = falso([texto('Vendeu R$ 9.999,00.'), texto('Vendeu R$ 8.888,00.')]);
r = await pergunta(ctx, 'quanto vendi?', { clienteApi: cli, contaNoBanco: false });
ok('insistiu: sai com aviso', !r.conferido && r.texto.includes('⚠️') && r.texto.includes('R$ 8.888,00'));

cli = falso([{ stop_reason: 'tool_use', content: [usa('t1', 'nao_existe', {})] }, texto('Não consegui.')]);
r = await pergunta(ctx, 'x?', { clienteApi: cli, contaNoBanco: false });
ok('ferramenta desconhecida vira erro para o modelo', JSON.stringify(cli.pedidos[1].messages.at(-1)).includes('is_error'));

const vend = { ...ctx, acesso: acessoDoPerfil({ cargo: 'vendedor' }) };
cli = falso([{ stop_reason: 'tool_use', content: [usa('t1', 'caixa', {})] }, texto('Seu perfil não vê o caixa.')]);
r = await pergunta(vend, 'quanto tenho em caixa?', { clienteApi: cli, contaNoBanco: false });
ok('ferramenta fora do perfil não roda', JSON.stringify(cli.pedidos[1].messages.at(-1)).includes('não disponível'));

cli = falso(Array.from({ length: 12 }, (_, i) => (i < 8 ? { stop_reason: 'tool_use', content: [usa(`t${i}`, 'calcular', { expressao: '1+1' })] } : texto('Pronto.'))));
r = await pergunta(ctx, 'loop?', { clienteApi: cli, contaNoBanco: false });
ok('no máximo 9 chamadas e a última sem ferramenta', cli.pedidos.length === 9 && cli.pedidos[8].tool_choice.type === 'none' && r.texto === 'Pronto.', cli.pedidos.length);

cli = { messages: { create: async () => { throw Object.assign(new Error('caiu'), { status: 529 }); } } };
ok('erro da API devolve null (segue a regra)', (await pergunta(ctx, 'x?', { clienteApi: cli, contaNoBanco: false })) === null);
ok('sem chave e sem cliente: null', (await pergunta(ctx, 'x?', { contaNoBanco: false })) === null || !!process.env.ANTHROPIC_API_KEY);
ok('plano sem analista: null', (await pergunta({ ...ctx, plano: { recursos: new Set() } }, 'x?', { clienteApi: falso([]), contaNoBanco: false })) === null);

const hist = falso([texto('No mês passado foi menos.')]);
await pergunta(ctx, 'e no mês passado?', { clienteApi: hist, contaNoBanco: false, historico: [{ pergunta: 'quanto vendi?', resposta: 'R$ 100,00' }] });
ok('memória curta vai junto', hist.pedidos[0].messages.length === 3 && hist.pedidos[0].messages[0].content === 'quanto vendi?');

console.log(`\n${passou} ok, ${falhou} falharam`);
process.exit(falhou ? 1 : 0);
