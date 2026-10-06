/**
 * Teste de mutação: quem testa os testes.
 *
 * Uma suíte verde não prova nada — pode estar verde porque não olha para nada.
 * Aqui a gente estraga o código de propósito, uma coisa de cada vez, e cobra da
 * suíte que ela reclame. Mutante "morto" = a suíte pegou. Mutante "sobreviveu"
 * = existe um buraco exatamente ali.
 *
 * Rodar com: npm run mutantes
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const MUTANTES = [
  {
    nome: 'venda sem a trava de numeração',
    arquivo: 'src/registro.js',
    de: "await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))', [casaId]);",
    para: '',
    suite: 'pesado',
  },
  {
    nome: 'recebimento sem a trava por cliente',
    arquivo: 'src/registro.js',
    de: "await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))', [cliente.id]);",
    para: '',
    suite: 'pesado',
  },
  {
    nome: 'cliente achado com case-sensitive (joão ≠ João)',
    arquivo: 'src/registro.js',
    de: 'WHERE casa_id = $1 AND lower(nome) = lower($2) LIMIT 1',
    para: 'WHERE casa_id = $1 AND nome = $2 LIMIT 1',
    suite: 'banco',
  },
  {
    nome: 'parcela sem ajuste de sobra (centavo perdido)',
    arquivo: 'src/negocio.js',
    de: 'const base = Math.floor((total * 100) / quantas) / 100;',
    para: 'const base = Math.round((total * 100) / quantas) / 100;',
    suite: 'negocio',
  },
  {
    nome: 'assinatura do webhook sempre aceita',
    arquivo: 'src/whatsapp.js',
    de: "if (typeof cabecalho !== 'string' || !cabecalho.startsWith('sha256=')) return false;",
    para: "if (typeof cabecalho !== 'string') return true;",
    suite: 'pesado',
  },
  {
    nome: 'painel sem filtro de casa (vazamento entre contas)',
    arquivo: 'src/consultas.js',
    de: 'WHERE m.casa_id = $1',
    para: 'WHERE (m.casa_id = $1 OR true)',
    suite: 'pesado',
  },
  {
    nome: 'HTML sem escapar o que o usuário digitou',
    arquivo: 'src/html.js',
    de: 'export function esc(v) {',
    para: 'export function esc(v) { return String(v ?? ""); } function escAntigo(v) {',
    suite: 'pesado',
  },
  {
    nome: 'gasto sempre na categoria genérica',
    arquivo: 'src/parser.js',
    de: '  for (const [id, re] of PISTAS) if (re.test(t)) return id;',
    para: '',
    suite: 'parser',
  },
  {
    nome: 'valor absurdo aceito sem reclamar',
    arquivo: 'src/parser.js',
    de: 'if (valor > VALOR_MAXIMO)',
    para: 'if (false && valor > VALOR_MAXIMO)',
    suite: 'parser',
  },
  {
    nome: 'parcelas acima do limite aceitas em silêncio',
    arquivo: 'src/numero.js',
    de: 'export const MAX_PARCELAS = 36;',
    para: 'export const MAX_PARCELAS = 99999;',
    suite: 'numero',
  },
  {
    nome: 'projeção conta com dinheiro vencido como se fosse certo',
    arquivo: 'src/analise.js',
    de: '    const entradas = soma(aReceber);',
    para: '    const entradas = cent(soma(aReceber) + (i === 0 ? aReceber.filter((x) => x.data < inicio).reduce((s, x) => s + Number(x.valor), 0) : 0));',
    suite: 'analise',
  },
  {
    nome: 'ponto de equilíbrio com a margem invertida',
    arquivo: 'src/analise.js',
    de: '  const precisa = cent(despesasFixas / margem);',
    para: '  const precisa = cent(despesasFixas * margem);',
    suite: 'analise',
  },
  {
    nome: 'saldo informado ignorado (volta a inventar saldo)',
    arquivo: 'src/consultas.js',
    de: '    saldo: conhecido ? n(s0.livro) + n(s0.ajuste) : 0,',
    para: '    saldo: n(s0.livro),',
    suite: 'pesado',
  },
  {
    nome: 'painel sem CSP de script',
    arquivo: 'src/servidor.js',
    de: "      `script-src 'nonce-${nonce}'`,",
    para: "      \"script-src 'unsafe-inline'\",",
    suite: 'pesado',
  },
  {
    nome: 'mensagens da mesma pessoa fora de ordem entre servidores (sem a trava no banco)',
    arquivo: 'src/banco.js',
    de: "; SELECT pg_advisory_xact_lock(${numeroDaChave(chave)})`);",
    para: "`);",
    suite: 'pesado',
  },
  {
    nome: 'lançamento gravado sem aceite dos termos',
    arquivo: 'src/servidor.js',
    de: '    if (temBanco() && await precisaAceite(de)) {',
    para: '    if (false) {',
    suite: 'pesado',
  },
  {
    nome: 'descrição do gasto gravada sem cifra',
    arquivo: 'src/cifra.js',
    de: "  const corpo = Buffer.concat([c.update(t.slice(0, max), 'utf8'), c.final()]);",
    para: "  const corpo = Buffer.from(t, 'utf8'); c.update(''); c.final();",
    suite: 'pesado',
  },
  {
    nome: '"apagar meus dados" apaga sem confirmação',
    arquivo: 'src/servidor.js',
    de: "    if (valendo && /^apagar tudo[.!]?$/i.test(texto)) {",
    para: '    if (valendo) {',
    suite: 'pesado',
  },
  {
    nome: 'venda não baixa o estoque',
    arquivo: 'src/registro.js',
    de: '    const estoque = await baixaNaVenda(c, casaId, { produto: r.produto, quantidade: r.quantidade, vendaId: venda.id });',
    para: '    const estoque = null;',
    suite: 'estoque',
  },
  {
    nome: 'plural não acha o produto (camisetas ≠ camiseta)',
    arquivo: 'src/estoque.js',
    de: "    const opcoes = ['de', 'da', 'do', 'com', 'sem', 'e'].includes(p) ? [p] : formas(p);",
    para: '    const opcoes = [p];',
    suite: 'estoque',
  },
  {
    nome: 'link mágico redireciona para qualquer lugar',
    arquivo: 'src/servidor.js',
    de: "const destinoSeguro = (ir) => (typeof ir === 'string' && DESTINOS.test(ir) ? ir : '/painel');",
    para: "const destinoSeguro = (ir) => (typeof ir === 'string' && ir ? ir : '/painel');",
    suite: 'pesado',
  },
  {
    nome: 'planilha aceita fórmula no nome do cliente',
    arquivo: 'src/html-relatorios.js',
    de: "  const seguro = /^[=+\\-@\\t\\r]/.test(s) ? `'${s}` : s;",
    para: '  const seguro = s;',
    suite: 'relatorios',
  },
  {
    nome: 'inadimplentes conta parcela que ainda não venceu',
    arquivo: 'src/relatorios.js',
    de: "  const vencidas = receber.linhas.filter((l) => l.faixa === 'vencida');",
    para: "  const vencidas = receber.linhas.filter((l) => l.faixa === 'vencida' || l.faixa === 'hoje' || l.faixa === '7dias' || l.faixa === '30dias');",
    suite: 'relatorios',
  },
  {
    nome: '"chegou 300 do João" vira entrada de estoque',
    arquivo: 'src/parser.js',
    de: '    if (e.quantidade && e.produto) return e;                 // "chegaram 50 camisetas"',
    para: '    return e;',
    suite: 'parser-estoque',
  },
  // ------------------------------------------------ planos
  {
    nome: 'plano: Pessoal recebe inadimplentes pelo WhatsApp',
    arquivo: 'src/servidor.js',
    de: "    if (await trancado(RECURSO_DO_RELATORIO[r.qual] ?? 'relatorio_basico')) return;",
    para: '',
    suite: 'pesado',
  },
  {
    nome: 'plano: site ignora o plano nos relatórios e na planilha',
    arquivo: 'src/servidor.js',
    de: "  const falta = !pode(plano, base) ? base : (m[2] && !pode(plano, 'planilha') ? 'planilha' : null);",
    para: '  const falta = null;',
    suite: 'pesado',
  },
  {
    nome: 'plano: painel mostra a projeção para qualquer plano',
    arquivo: 'src/html.js',
    de: "  const projecao = !plano || pode(plano, 'projecao');",
    para: '  const projecao = true;',
    suite: 'pesado',
  },
  {
    nome: 'plano: teste grátis não vale',
    arquivo: 'src/planos.js',
    de: "  const emTeste = !!casa?.teste_ate && String(casa.teste_ate).slice(0, 10) >= hoje;",
    para: '  const emTeste = false;',
    suite: 'planos',
  },
  {
    nome: 'plano: contrato vencido continua valendo',
    arquivo: 'src/planos.js',
    de: "  const valendo = !casa?.plano_ate || String(casa.plano_ate).slice(0, 10) >= hoje ? contratado : 'pessoal';",
    para: '  const valendo = contratado;',
    suite: 'planos',
  },
  {
    nome: 'plano: estoque liberado no Pessoal pelo WhatsApp',
    arquivo: 'src/servidor.js',
    de: "  if (['produto', 'entrada_estoque', 'contagem', 'minimo'].includes(r.intencao) && await trancado('estoque')) return;",
    para: '',
    suite: 'pesado',
  },
  {
    nome: 'plano: "não pagou" volta a ser lido como recebimento',
    arquivo: 'src/parser.js',
    de: '  if (NAO_PAGOU.test(sem)) {',
    para: '  if (false) {',
    suite: 'parser',
  },
  // ------------------------------------------------ áudio e foto
  {
    nome: 'foto: documento sem valor legível vira lançamento',
    arquivo: 'src/registro-leitura.js',
    de: "  if (!valor) return { tipo: 'nada', motivo: 'ilegivel' };",
    para: '',
    suite: 'leitura',
  },
  {
    nome: 'foto: estorno da fatura lançado como gasto',
    arquivo: 'src/registro-leitura.js',
    de: "      if (it.tipo === 'estorno') { if (valor) estornos = cent(estornos + valor); continue; }",
    para: '',
    suite: 'leitura',
  },
  {
    nome: 'foto: fatura/cupom já lançado entra de novo',
    arquivo: 'src/registro-leitura.js',
    de: '      const igual = forcar ? null : await gastoIgual(c, casaId, g, usados);',
    para: '      const igual = null;',
    suite: 'leitura-banco',
  },
  {
    nome: 'foto: dois cafés iguais na fatura viram um',
    arquivo: 'src/registro-leitura.js',
    de: '      usados.push(m.id);',
    para: '',
    suite: 'leitura-banco',
  },
  {
    nome: 'foto: "Desfazer" apaga lançamento de outra conta',
    arquivo: 'src/registro-leitura.js',
    de: "        `DELETE FROM movimento WHERE casa_id = $1 AND id = ANY($2::uuid[]) AND criado_em > now() - interval '24 hours'`,",
    para: "        `DELETE FROM movimento WHERE $1::uuid IS NOT NULL AND id = ANY($2::uuid[]) AND criado_em > now() - interval '24 hours'`,",
    suite: 'leitura-banco',
  },
  {
    nome: 'foto: Pix recebido de quem não devia vira conta a receber',
    arquivo: 'src/registro.js',
    de: '    const aVista = !clienteId || r.aVista === true;',
    para: '    const aVista = !clienteId;',
    suite: 'leitura-banco',
  },
  {
    nome: 'voz: "dez e cinco centavos" vira 15',
    arquivo: 'src/voz.js',
    de: ' && !eSeparaCentavos(partes, j)))) j++;',
    para: '))) j++;',
    suite: 'leitura',
  },
  {
    nome: 'custo: "obrigado" recebe resposta',
    arquivo: 'src/servidor.js',
    de: '    if (!estado.rascunho?.faltando?.length && AGRADECIMENTO.test(pedido)) {',
    para: '    if (false) {',
    suite: 'pesado',
  },
];

const COMANDO = {
  leitura: 'node testes/leitura.test.mjs',
  'leitura-banco': 'node --env-file=.env.local testes/leitura-banco.test.mjs',
  planos: 'node testes/planos.test.mjs',
  estoque: 'node --env-file=.env.local testes/estoque.test.mjs',
  relatorios: 'node --env-file=.env.local testes/relatorios.test.mjs',
  'parser-estoque': 'node testes/parser.test.mjs',
  analise: 'node testes/analise.test.mjs',
  negocio: 'node testes/negocio.test.mjs',
  pesado: 'node --env-file=.env.local testes/pesado.test.mjs',
  banco: 'node --env-file=.env.local testes/registro.test.mjs',
  parser: 'node testes/parser.test.mjs',
  numero: 'node testes/numero.test.mjs',
};

function rodou(cmd) {
  try {
    execSync(cmd, { stdio: 'pipe', timeout: 10 * 60 * 1000 });
    return true; // passou
  } catch {
    return false; // a suíte reclamou
  }
}

// npm run mutantes -- "trecho do nome": roda só os mutantes cujo nome casa
const FILTRO = process.argv[2] ? new RegExp(process.argv[2], 'i') : null;
const ESCOLHIDOS = FILTRO ? MUTANTES.filter((m) => FILTRO.test(m.nome)) : MUTANTES;
console.log(`teste de mutação — estragando o código de propósito (${ESCOLHIDOS.length} de ${MUTANTES.length})\n`);

// Rodada seca: toda suíte tem que passar no código INTACTO. Sem isto, uma
// suíte que falha por outro motivo (banco fora, outra execução em paralelo)
// conta cada mutante como "morto" — e o placar mente. Já aconteceu.
for (const suite of new Set(ESCOLHIDOS.map((m) => m.suite))) {
  if (!rodou(COMANDO[suite])) {
    console.log(`  a suíte "${suite}" já falha sem mutação nenhuma — placar não seria confiável. Parando.`);
    process.exit(2);
  }
}
console.log('  rodada seca: todas as suítes passam no código intacto\n');

let mortos = 0, vivos = 0;
for (const m of ESCOLHIDOS) {
  const original = readFileSync(m.arquivo, 'utf8');
  if (!original.includes(m.de)) {
    console.log(`  ?      ${m.nome} — o trecho mudou, mutante desatualizado`);
    continue;
  }
  writeFileSync(m.arquivo, original.replace(m.de, () => m.para)); // função: "$'" no texto não vira padrão
  let passou;
  try {
    passou = rodou(COMANDO[m.suite]);
  } finally {
    writeFileSync(m.arquivo, original); // devolve sempre, mesmo se der ruim
  }
  if (passou) { vivos++; console.log(`  VIVO   ${m.nome} — a suíte não percebeu (${m.suite})`); }
  else { mortos++; console.log(`  morto  ${m.nome}`); }
}

console.log(`\n${mortos} mortos · ${vivos} sobreviveram de ${mortos + vivos}`);
if (vivos) console.log('cada sobrevivente é um teste que falta.');
process.exitCode = vivos ? 1 : 0;
