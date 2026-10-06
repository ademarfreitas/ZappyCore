/**
 * Console do Zappy Core sem banco: receita (MRR), custo por cliente, saúde,
 * fase do ciclo de vida, triagem, senha e as telas.
 */
import { receitaMensal, custoDoCliente, saude, fase, triagem, ehContaDeTeste, indicadores } from '../src/admin.js';
import { hashDeSenha, confereSenha, validaSenha, emailsAutorizados, autorizado, tokenDoFormAdmin, cookieAdmin } from '../src/admin-acesso.js';
import { paginaEntrarAdmin, paginaSenhaAdmin, paginaVisaoGeral, paginaClientes } from '../src/html-admin.js';
import { planoEfetivo, PLANOS } from '../src/planos.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const HOJE = '2026-09-26';

console.log('\nreceita recorrente');
const pro = planoEfetivo({ plano: 'empresa', plano_ate: '2026-10-20', plano_ciclo: 'mensal' }, HOJE);
const anual = planoEfetivo({ plano: 'essencial', plano_ate: '2027-09-01', plano_ciclo: 'anual' }, HOJE);
const semCiclo = planoEfetivo({ plano: 'essencial' }, HOJE);
const teste = planoEfetivo({ plano: 'nenhum', teste_ate: '2026-09-28' }, HOJE);
const vencido = planoEfetivo({ plano: 'empresa', plano_ate: '2026-09-10', plano_ciclo: 'mensal' }, HOJE);
confere('mensal conta o preço (Empresa+ 199,00)', receitaMensal(pro) === 199);
confere('anual conta 1/12 (Essencial 899/12 = 74,92)', receitaMensal(anual) === 74.92);
confere('contratado sem ciclo conta como mensal', receitaMensal(semCiclo) === PLANOS.essencial.mensal);
confere('teste e vencido não são receita', receitaMensal(teste) === 0 && receitaMensal(vencido) === 0);

console.log('\ncusto por cliente');
let c = custoDoCliente({ servico: 500, modelo: 0 }, 1000);
confere('dentro da franquia de 1.000: WhatsApp de graça', c.whatsapp === 0);
c = custoDoCliente({ servico: 500, modelo: 2 }, 2000);
confere('acima da franquia: rateio pelo uso (500 de 2000 → 250 pagas) + modelos', c.whatsapp === Math.round((250 + 2) * 0.035 * 100) / 100, JSON.stringify(c));
c = custoDoCliente({ tokensEntrada: 1_000_000, tokensSaida: 100_000, segundosAudio: 3600, notas: 10 }, 0);
confere('IA: 1M entrada US$4 + 100k saída US$2,00 (Opus 5.5) + 1h áudio US$0,04, no câmbio 5,5', c.ia === Math.round((4 + 2 + 0.04) * 5.5 * 100) / 100, c.ia);
confere('notas: 10 × R$ 0,14', c.fiscal === 1.4 && c.total === Math.round((c.ia + 1.4) * 100) / 100);

console.log('\nsaúde e fase');
let s = saude({ diasSemUso: 0, dias14: 12, modulos: 4, situacao: 'pagante' });
confere('usa todo dia, 4 módulos, pagante: 100 e saudável', s.nota === 100 && s.faixa === 'saudavel', s.nota);
s = saude({ diasSemUso: 20, dias14: 0, modulos: 1, situacao: 'pagante' });
confere('sumido há 20 dias: risco', s.faixa === 'risco' && s.nota === 25, s.nota);
s = saude({ diasSemUso: null, dias14: 0, modulos: 0, situacao: 'teste' });
confere('nunca usou, em teste: 10', s.nota === 10);
confere('fase: teste sem uso = nunca usou', fase({ plano: teste, diasSemUso: null, notaSaude: 10, pagoHaDias: null }) === 'nunca_usou');
confere('fase: teste com uso = em teste', fase({ plano: teste, diasSemUso: 1, notaSaude: 50, pagoHaDias: null }) === 'teste');
confere('fase: vencido', fase({ plano: vencido, diasSemUso: 3, notaSaude: 50, pagoHaDias: 60 }) === 'vencido');
confere('fase: pagante com saúde < 40 = em risco', fase({ plano: pro, diasSemUso: 20, notaSaude: 25, pagoHaDias: 100 }) === 'risco');
confere('fase: pagou há 10 dias = novo pagante', fase({ plano: pro, diasSemUso: 0, notaSaude: 90, pagoHaDias: 10 }) === 'novo');
confere('fase: pagante antigo e saudável = ativo', fase({ plano: pro, diasSemUso: 0, notaSaude: 90, pagoHaDias: 100 }) === 'ativo');

console.log('\ntriagem');
const base = { titular: 'Ademar Freitas', hoje: HOJE, receita: 0, custo: { total: 0 }, limites: [], proximoPlano: null, dias30: 0, diasDeConta: 10, testeFim: null };
let t = triagem({ ...base, plano: teste, fase: 'teste', diasSemUso: 4 });
confere('teste acabando em 2 dias e parado há 4: converter (alta) e onboarding (alta)', t.map((x) => x.tipo).join() === 'converter,onboarding' && t.every((x) => x.prioridade === 1));
confere('a mensagem pronta chama pelo primeiro nome', /^Oi, Ademar!/.test(t[0].mensagem));
t = triagem({ ...base, plano: pro, fase: 'ativo', diasSemUso: 0, receita: 79.9, custo: { total: 5 } });
confere('mensal vencendo em 24 dias: nada a fazer', t.length === 0, JSON.stringify(t));
const venceLogo = planoEfetivo({ plano: 'empresa', plano_ate: '2026-09-28', plano_ciclo: 'mensal' }, HOJE);
t = triagem({ ...base, plano: venceLogo, fase: 'ativo', diasSemUso: 0, receita: 79.9, custo: { total: 5 } });
confere('vence em 2 dias: renovar (alta) e oferecer o anual', t[0]?.tipo === 'renovar' && t[0].prioridade === 1 && /anual/.test(t[0].mensagem));
t = triagem({ ...base, plano: vencido, fase: 'vencido', diasSemUso: 5 });
confere('venceu há 16 dias: recuperar', t.some((x) => x.tipo === 'recuperar' && x.prioridade === 1));
t = triagem({ ...base, plano: pro, fase: 'risco', diasSemUso: 20, receita: 199, custo: { total: 250 } });
confere('pagante sumido e custando mais do que paga: reengajar e margem', t.some((x) => x.tipo === 'reengajar') && t.some((x) => x.tipo === 'margem'));
t = triagem({ ...base, plano: planoEfetivo({ plano: 'essencial', plano_ate: '2027-01-01', plano_ciclo: 'mensal' }, HOJE), fase: 'ativo', diasSemUso: 0, receita: 89.9, custo: { total: 1 },
  limites: [{ nome: 'whatsapp', usado: 46, max: 50 }], proximoPlano: PLANOS.empresa });
confere('90% do limite do WhatsApp: upsell para o Empresa+', t.some((x) => x.tipo === 'upsell' && /Empresa\+/.test(x.acao)));
const acabou = planoEfetivo({ plano: 'nenhum', teste_ate: '2026-09-20' }, HOJE);
t = triagem({ ...base, plano: acabou, fase: 'sem_plano', diasSemUso: 6, testeFim: '2026-09-20' });
confere('teste acabou há 6 dias sem contratar: recuperar teste', t.some((x) => x.tipo === 'recuperar_teste'));
confere('conta de teste: 5500000… e 55349000…', ehContaDeTeste('5500000000001') && ehContaDeTeste('5534900005551') && !ehContaDeTeste('5534999998888'));

console.log('\nsenha e acesso');
const h = await hashDeSenha('cavalo correto bateria grampo');
confere('scrypt: a senha certa confere, a errada não', await confereSenha('cavalo correto bateria grampo', h) && !(await confereSenha('cavalo correto bateria', h)));
confere('o hash não contém a senha e tem sal próprio', !h.includes('cavalo') && h !== await hashDeSenha('cavalo correto bateria grampo'));
confere('sem hash guardado: nunca confere', !(await confereSenha('qualquer coisa', undefined)));
confere('senha curta, com o e-mail, ou boba: recusada', validaSenha('curta') && validaSenha('demazinho-2026-forte', 'demazinho@gmail.com') && validaSenha('aaaaaaaaaaaaaaa') && validaSenha('123456789012345'));
confere('frase longa: aceita', validaSenha('cavalo correto bateria grampo', 'demazinho@gmail.com') === null);
process.env.ADMIN_EMAILS = ' Demazinho@Gmail.com , outro@x.com.br;invalido ';
confere('ADMIN_EMAILS: minúsculas, vírgula ou ponto e vírgula, ignora inválido', emailsAutorizados().join() === 'demazinho@gmail.com,outro@x.com.br' && autorizado('DEMAZINHO@gmail.com'));
confere('token do formulário amarrado à sessão', tokenDoFormAdmin('a') !== tokenDoFormAdmin('b') && tokenDoFormAdmin('a').length === 32);
confere('cookie: só /admin, HttpOnly, Secure, SameSite=Strict, 12 h', /Path=\/admin;/.test(cookieAdmin('x')) && /HttpOnly/.test(cookieAdmin('x')) && /SameSite=Strict/.test(cookieAdmin('x')) && /Max-Age=43200/.test(cookieAdmin('x')));

console.log('\ntelas');
confere('entrar: e-mail, senha e autocomplete certo', /name="email"/.test(paginaEntrarAdmin({})) && /autocomplete="current-password"/.test(paginaEntrarAdmin({})));
confere('erro escapado', !/<script>/.test(paginaEntrarAdmin({ erro: '<script>x</script>', email: '"><b>' })));
confere('senha: link inválido explica como gerar outro', /npm run admin -- convite/.test(paginaSenhaAdmin({})));
const cli = (x) => ({ id: '0b1c2d3e-0000-4000-8000-123456789abc', empresa: 'Barbearia <X>', titular: 'Ademar Freitas', telefone: '5534999998888', cnpj: null, criada: '2026-09-01',
  diasDeConta: 25, pessoas: 1, hoje: HOJE, plano: pro, receita: 199, custo: { whatsapp: 1, ia: 2, fiscal: 0, total: 3 }, margem: 196, recebidas: 120, enviadas: 150,
  modelos: 0, fotos: 3, audios: 5, notas: 0, faturamento: 5000, ultimo: HOJE, diasSemUso: 0, dias14: 10, dias30: 20, modulos: ['vendas', 'financeiro'],
  saude: saude({ diasSemUso: 0, dias14: 10, modulos: 2, situacao: 'pagante' }), limites: [], proximoPlano: PLANOS.pdv, teste: false, testeFim: null, fase: 'ativo', triagem: [], ...x });
const dados = { mes: '2026-09', hoje: HOJE, servicoDoNumero: 150, lista: [cli({}), cli({ id: '0b1c2d3e-0000-4000-8000-123456789abd', empresa: 'Loja Y', plano: teste, receita: 0, fase: 'teste',
  triagem: triagem({ ...base, plano: teste, fase: 'teste', diasSemUso: 4 }) })] };
const k = indicadores(dados);
confere('indicadores: MRR 199,00, 1 pagante, 1 em teste, 2 ações na fila', k.mrr === 199 && k.pagantes === 1 && k.emTeste === 1 && k.fila.length === 2);
const vg = paginaVisaoGeral({ admin: { email: 'a@b.com' }, k, dados, form: 'f' });
confere('visão geral: MRR com centavos, triagem com WhatsApp', vg.includes('R$ 199,00') && /Triagem de hoje/.test(vg) && vg.includes('wa.me/5534999998888') && vg.includes('Loja Y'));
confere('nome da empresa escapado na lista', paginaClientes({ admin: { email: 'a' }, lista: dados.lista, filtros: {}, dados, form: 'f', csv: '' }).includes('Barbearia &lt;X&gt;'));
const lc = paginaClientes({ admin: { email: 'a@b.com' }, lista: dados.lista, filtros: {}, dados, form: 'f', csv: '/admin/clientes.csv' });
confere('clientes: telefone formatado, fase e planilha', /\(34\) 99999-8888/.test(lc) && /Em teste/.test(lc) && /clientes\.csv/.test(lc));

console.log('\nmodelo de custos');
{
  const { custoDoCliente: cc, PARAMETROS_PADRAO: P, cobranca: cob, relatorioDeCustos } = await import('../src/admin.js');
  let x = cc({ servico: 600, modelo: 3 }, { totalServico: 1500, par: P, mes: '2026-09' });
  confere('antes de 01/10/2026 a Meta não cobra a resposta; o modelo, sim', x.whatsappRespostas === 0 && x.whatsappModelos === Math.round(3 * 0.035 * 100) / 100);
  x = cc({ servico: 600, modelo: 0 }, { totalServico: 1500, par: P, mes: '2026-10' });
  confere('em outubro: 500 pagas rateadas (600 de 1500 → 200 × 0,035 = 7,00)', x.whatsappRespostas === 7, x.whatsappRespostas);
  x = cc({ tokensEntrada: 2_000_000, tokensSaida: 0, segundosAudio: 7200 }, { totalServico: 0, par: { ...P, cambio_usd: 5 }, mes: '2026-10' });
  confere('IA separada: foto (2M × US$4 × 5 = 40) e áudio (2 h × 0,04 × 5 = 0,40)', x.iaFoto === 40 && x.iaAudio === 0.4 && x.ia === 40.4 && x.variavel === 40.4);
  confere('premissa nova vale na hora (preço da mensagem 0,05)', cc({ servico: 2000 }, { totalServico: 2000, par: { ...P, meta_preco_mensagem: 0.05 }, mes: '2026-11' }).whatsappRespostas === 50);
  confere('cobrança: mensal, anual, não definido, teste, sem plano, vencido',
    cob(pro) === 'mensal' && cob(anual) === 'anual' && cob(semCiclo) === 'nao_definido' && cob(teste) === 'teste'
    && cob(planoEfetivo({ plano: 'nenhum' }, HOJE)) === 'sem_plano' && cob(vencido) === 'vencido');
  const t2 = triagem({ ...base, plano: semCiclo, fase: 'ativo', diasSemUso: 0, receita: 89.9, custo: { total: 1 } });
  confere('plano sem ciclo nem vencimento: triagem "assinatura"', t2.some((y) => y.tipo === 'assinatura' && /ciclo/.test(y.motivo) && /vencimento/.test(y.motivo)));
  const mk = (id, plano, receita, variavel, fixo, cobr) => ({ id, plano, receita, cobranca: cobr, teste: false,
    custo: { whatsapp: variavel, whatsappRespostas: variavel, whatsappModelos: 0, iaFoto: 0, iaAudio: 0, ia: 0, fiscal: 0, fixo, variavel, total: variavel + fixo },
    uso: { servico: 100, modelo: 0, tokensEntrada: 0, tokensSaida: 0, segundosAudio: 0, notas: 0 } });
  const rel = relatorioDeCustos({ mes: '2026-10', par: P, servicoDoNumero: 1200, fixoMensal: 100,
    fixos: [{ id: 'f', nome: 'Cloud Run', fornecedor: 'Google', valor_mensal: 100, ativo: true }],
    lista: [mk('a', pro, 199, 5, 50, 'mensal'), mk('b', anual, 74.92, 3, 50, 'anual'), mk('c', teste, 0, 2, 0, 'teste')] });
  const g = (k) => rel.porPlano.find((y) => y.grupo === k);
  confere('por plano: Empresa+ rende 199,00, custa 55, margem 144,00 (72%)', g('empresa').receita === 199 && g('empresa').custo === 55 && g('empresa').margem === 144 && g('empresa').margemPct === 72);
  confere('por plano: o anual aparece como anual', g('essencial').anual === 1 && g('essencial').mensal === 0);
  confere('teste grátis: custo sem receita (custo de aquisição)', g('teste').receita === 0 && g('teste').custo === 2);
  confere('total: receita 273,92, custo 10 variável + 100 fixo', rel.receita === 273.92 && rel.totalVariavel === 10 && rel.custo === 110 && rel.empate === 50);
  confere('fornecedores: Meta, Anthropic, Groq, Focus e o fixo', ['Meta (WhatsApp)', 'Anthropic (Claude)', 'Groq (Whisper)', 'Focus NFe', 'Google'].every((n) => rel.fornecedores.some((f) => f.fornecedor === n)));
}

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
