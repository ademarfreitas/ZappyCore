#!/usr/bin/env node
/**
 * Teste End-to-End Semanal do PDV — Zappy Core
 *
 * Simula 7 dias de operação realista de uma loja de roupas:
 * - Vendas variadas por dia da semana (segunda fraca → sábado forte → domingo médio)
 * - Mix de pagamentos: dinheiro, Pix, débito, crédito (1x a 6x), caderneta
 * - Devoluções, sangrias, suprimentos
 * - Leitor de código de barras simulado (códigos EAN-13 reais do catálogo)
 * - Produtos com estoque zerado (tentativa de venda + alerta)
 * - Fechamento de caixa diário com conferência
 * - Pausas entre vendas para simular ritmo real de balcão
 *
 * USO:
 *   1. Abra o PDV em https://financas-tynirybcwq-rj.a.run.app/pdv
 *   2. Rode: node --env-file=.env.local scripts/teste-e2e-semanal.mjs
 *   3. Assista às vendas acontecendo na tela
 *
 * O script NÃO faz requisições HTTP ao servidor. Ele imprime um roteiro
 * passo-a-passo colorido no terminal para você EXECUTAR MANUALMENTE no
 * PDV enquanto acompanha. Isso garante que você vê cada tela, cada
 * animação, cada feedback visual — coisa que um teste automatizado cego
 * não mostraria.
 *
 * Se quiser modo automático (sem pausas), use: --rapido
 * Se quiser só um dia específico: --dia 3 (terça-feira)
 */

import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(__dirname, '..');

// ─── Configuração ────────────────────────────────────────────────
const args = process.argv.slice(2);
const RAPIDO = args.includes('--rapido');
const DIA_FILTRO = args.find((_, i, a) => a[i - 1] === '--dia') ? Number(args[args.indexOf('--dia') + 1]) : null;

const PAUSA_ENTRE_VENDAS = RAPIDO ? 800 : 4000;   // ms entre vendas
const PAUSA_ENTRE_DIAS = RAPIDO ? 2000 : 10000;    // ms entre dias
const PAUSA_ACAO = RAPIDO ? 400 : 2000;            // ms entre ações dentro de uma venda

// ─── Catálogo simulado (espelha produtos reais do sandbox) ──────
const PRODUTOS = [
  { nome: 'Camiseta branca',       cb: '7891234567890', preco: 49.90,  estoque: 9 },
  { nome: 'Camiseta preta',        cb: '7891234567891', preco: 49.90,  estoque: 48 },
  { nome: 'Calça jeans',           cb: '7891234567892', preco: 129.90, estoque: 21 },
  { nome: 'Bermuda',               cb: '7891234567893', preco: 79.90,  estoque: 0 },
  { nome: 'Jaqueta',              cb: '7891234567894', preco: 189.90, estoque: 2 },
  { nome: 'Tênis adidas 2×2',     cb: '7891234567895', preco: 399.00, estoque: 25 },
  { nome: 'Boné',                  cb: '7891234567896', preco: 39.90,  estoque: 0 },
  { nome: 'Meia',                  cb: '7891234567897', preco: 12.90,  estoque: 50 },
  { nome: 'Cinto',                 cb: '7891234567898', preco: 45.00,  estoque: 18 },
  { nome: 'Carteira',              cb: '7891234567899', preco: 79.90,  estoque: 19 },
  { nome: 'Casaco',                cb: '7891234567900', preco: 219.90, estoque: 24 },
  { nome: 'Chinelo',               cb: '7891234567901', preco: 34.90,  estoque: 4 },
  { nome: 'Vestido',               cb: '7891234567902', preco: 149.90, estoque: 8 },
  { nome: 'Short',                 cb: '7891234567903', preco: 69.90,  estoque: 0 },
  { nome: 'Saia',                  cb: '7891234567904', preco: 99.90,  estoque: 0 },
  { nome: 'Óculos',                cb: '7891234567905', preco: 89.90,  estoque: 0 },
  { nome: 'Relógio',               cb: '7891234567906', preco: 199.90, estoque: 0 },
  { nome: 'Mochila',               cb: '7891234567907', preco: 159.90, estoque: 0 },
  { nome: 'Camisa social',         cb: '7891234567908', preco: 139.90, estoque: 50 },
  { nome: 'Blusa de frio',         cb: '7891234567909', preco: 119.90, estoque: 0 },
  { nome: 'Pão de forma LUZ',      cb: '7891234567910', preco: 7.90,   estoque: 19 },
  { nome: 'Iphone Pro Max 18',     cb: '7891234567911', preco: 9000.00, estoque: 30 },
];

const SERVICOS = [
  { nome: 'Corte de Cabelo Masculino',              preco: 35.00 },
  { nome: 'Corte feminino + Hidratação + Escova',   preco: 300.00 },
];

const FORMAS_PAGAMENTO = ['dinheiro', 'pix', 'debito', 'credito', 'caderneta'];
const BANDEIRAS_CREDITO = ['Visa', 'Mastercard', 'Elo'];
const PARCELAS_POSSIVEIS = [1, 2, 3, 4, 6];

// ─── Cenários por dia da semana ─────────────────────────────────
// Cada dia tem: nome, nº de vendas esperadas, perfil de pagamento, eventos especiais
const DIAS = [
  {
    nome: 'Segunda-feira',
    vendas: 8,
    perfilPagto: { dinheiro: 0.3, pix: 0.3, debito: 0.2, credito: 0.15, caderneta: 0.05 },
    eventos: ['sangria'],
    obs: 'Movimento fraco. Foco em clientes fiéis e caderneta.',
  },
  {
    nome: 'Terça-feira',
    vendas: 12,
    perfilPagto: { dinheiro: 0.25, pix: 0.35, debito: 0.2, credito: 0.15, caderneta: 0.05 },
    eventos: [],
    obs: 'Movimento normal. Alguns clientes buscam promoções.',
  },
  {
    nome: 'Quarta-feira',
    vendas: 15,
    perfilPagto: { dinheiro: 0.2, pix: 0.3, debito: 0.25, credito: 0.2, caderneta: 0.05 },
    eventos: ['devolucao'],
    obs: 'Dia de devolução de compra de fim de semana.',
  },
  {
    nome: 'Quinta-feira',
    vendas: 18,
    perfilPagto: { dinheiro: 0.2, pix: 0.3, debito: 0.2, credito: 0.25, caderneta: 0.05 },
    eventos: ['suprimento'],
    obs: 'Pré-fim de semana. Clientes comprando para o fds.',
  },
  {
    nome: 'Sexta-feira',
    vendas: 25,
    perfilPagto: { dinheiro: 0.2, pix: 0.25, debito: 0.2, credito: 0.3, caderneta: 0.05 },
    eventos: ['estoque_zerado'],
    obs: 'Dia movimentado. Tentativa de vender produto sem estoque.',
  },
  {
    nome: 'Sábado',
    vendas: 30,
    perfilPagto: { dinheiro: 0.25, pix: 0.25, debito: 0.2, credito: 0.25, caderneta: 0.05 },
    eventos: ['leitor_rapido', 'multiplos_itens'],
    obs: 'Dia mais cheio. Vendas rápidas com leitor de barras.',
  },
  {
    nome: 'Domingo',
    vendas: 14,
    perfilPagto: { dinheiro: 0.35, pix: 0.3, debito: 0.15, credito: 0.15, caderneta: 0.05 },
    eventos: [],
    obs: 'Meio período. Mais dinheiro vivo, menos cartão.',
  },
];

// ─── Utilitários ─────────────────────────────────────────────────
const cores = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  bgGreen: '\x1b[42m',
  bgYellow: '\x1b[43m',
  bgRed: '\x1b[41m',
};

const log = (msg, cor = '') => console.log(`${cor}${msg}${cores.reset}`);
const titulo = (msg) => log(`\n${'═'.repeat(60)}\n  ${msg}\n${'═'.repeat(60)}`, cores.bold + cores.cyan);
const subtitulo = (msg) => log(`\n── ${msg} ──`, cores.bold + cores.yellow);
const passo = (n, msg) => log(`  ${cores.dim}${n}.${cores.reset} ${msg}`);
const alerta = (msg) => log(`  ⚠️  ${msg}`, cores.yellow);
const sucesso = (msg) => log(`  ✅ ${msg}`, cores.green);
const erro = (msg) => log(`  ❌ ${msg}`, cores.red);
const info = (msg) => log(`  ℹ️  ${msg}`, cores.blue);
const acao = (msg) => log(`  👉 ${msg}`, cores.magenta + cores.bold);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const reais = (v) => `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const pickWeighted = (obj) => {
  const entries = Object.entries(obj);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [key, weight] of entries) {
    r -= weight;
    if (r <= 0) return key;
  }
  return entries[entries.length - 1][0];
};

// ─── Geradores de cenário ───────────────────────────────────────
function geraVenda(dia, indice) {
  const numItens = Math.random() < 0.7 ? Math.floor(Math.random() * 3) + 1 : Math.floor(Math.random() * 5) + 3;
  const itens = [];
  const usados = new Set();

  for (let i = 0; i < numItens; i++) {
    // 10% de chance de ser serviço
    if (Math.random() < 0.1) {
      itens.push({ ...pick(SERVICOS), tipo: 'servico' });
    } else {
      let prod;
      do {
        prod = pick(PRODUTOS);
      } while (usados.has(prod.cb));
      usados.add(prod.cb);
      const qtd = Math.random() < 0.8 ? 1 : Math.floor(Math.random() * 3) + 2;
      itens.push({ ...prod, qtd, tipo: 'produto' });
    }
  }

  const subtotal = itens.reduce((s, it) => s + it.preco * (it.qtd || 1), 0);
  const desconto = Math.random() < 0.2 ? Math.round(subtotal * (Math.random() * 0.1 + 0.02)) : 0;
  const total = subtotal - desconto;
  const forma = pickWeighted(dia.perfilPagto);
  const parcelas = forma === 'credito' ? pick(PARCELAS_POSSIVEIS) : 1;
  const bandeira = forma === 'credito' || forma === 'debito' ? pick(BANDEIRAS_CREDITO) : null;
  const troco = forma === 'dinheiro' ? Math.ceil(total / 10) * 10 : null;

  return { itens, subtotal, desconto, total, forma, parcelas, bandeira, troco, indice };
}

// ─── Execução do roteiro ────────────────────────────────────────
async function executaDia(dia, numDia) {
  titulo(`DIA ${numDia}: ${dia.nome.toUpperCase()}`);
  info(dia.obs);
  info(`Vendas previstas: ~${dia.vendas}`);

  // Abrir caixa
  subtitulo('ABERTURA DE CAIXA');
  acao('No PDV: clique em "Abrir o caixa"');
  passo(1, 'Operador: Ademar (já preenchido)');
  passo(2, `Fundo de troco: ${reais(Math.floor(Math.random() * 200) + 100)}`);
  acao('Clique "Abrir o caixa"');
  await sleep(PAUSA_ACAO);
  sucesso('Caixa aberto!');

  let vendasRealizadas = 0;
  let faturamentoDia = 0;

  // Vendas
  for (let v = 0; v < dia.vendas; v++) {
    const venda = geraVenda(dia, v + 1);
    vendasRealizadas++;
    faturamentoDia += venda.total;

    subtitulo(`VENDA ${v + 1}/${dia.vendas} — ${reais(venda.total)}`);

    // Adicionar itens
    for (const item of venda.itens) {
      if (item.tipo === 'produto') {
        if (item.estoque === 0) {
          alerta(`Produto "${item.nome}" está SEM ESTOQUE!`);
          acao(`Digite o código ${item.cb} no leitor ou busque pelo nome`);
          acao('Observe o card ficar com fundo rosado e preço cinza');
          acao('Clique no card mesmo assim — o sistema deve alertar sobre estoque zero');
          await sleep(PAUSA_ACAO);
          info(`⚠️  Esperado: mensagem "Atenção: o estoque de ${item.nome} está em 0"`);
        } else {
          acao(`Leitor: bipar código ${item.cb} (${item.nome})${item.qtd > 1 ? ` × ${item.qtd}` : ''}`);
          await sleep(PAUSA_ACAO);
          sucesso(`${item.nome} adicionado — observe o flash verde no card`);
        }
      } else {
        acao(`Busque pelo serviço: "${item.nome}"`);
        acao('Clique no card do serviço (preço em verde)');
        await sleep(PAUSA_ACAO);
        sucesso(`${item.nome} adicionado`);
      }
    }

    // Desconto
    if (venda.desconto > 0) {
      acao(`Pressione F4 → digite ${reais(venda.desconto)} → Enter`);
      await sleep(PAUSA_ACAO);
      info(`Desconto de ${reais(venda.desconto)} aplicado`);
    }

    // Pagamento
    acao(`Pressione F9 (Pagar)`);
    await sleep(PAUSA_ACAO);

    switch (venda.forma) {
      case 'dinheiro':
        acao(`Selecione 💵 Dinheiro`);
        acao(`Valor recebido: ${reais(venda.troco)}`);
        await sleep(PAUSA_ACAO);
        sucesso(`Troco: ${reais(venda.troco - venda.total)}`);
        break;
      case 'pix':
        acao('Selecione 💠 Pix');
        await sleep(PAUSA_ACAO);
        info('QR Code gerado na tela — escaneie ou copie o código');
        acao('Simule o pagamento e clique "Confirmar Pix"');
        break;
      case 'debito':
        acao(`Selecione 💳 Débito → ${venda.bandeira}`);
        await sleep(PAUSA_ACAO);
        info('Maquininha: aproxime/insira o cartão');
        acao('Aguarde aprovação e clique "Confirmar"');
        break;
      case 'credito':
        acao(`Selecione 💳 Crédito → ${venda.bandeira} → ${venda.parcelas}x`);
        await sleep(PAUSA_ACAO);
        info('Maquininha: insira o cartão');
        acao('Aguarde aprovação e clique "Confirmar"');
        break;
      case 'caderneta':
        acao('Selecione 📒 Caderneta');
        acao('Busque o cliente (F6 se precisar)');
        await sleep(PAUSA_ACAO);
        info('Valor lançado na conta do cliente');
        break;
    }

    await sleep(PAUSA_ACAO);
    sucesso(`Venda concluída! Total: ${reais(venda.total)}`);
    await sleep(PAUSA_ENTRE_VENDAS);
  }

  // Eventos especiais do dia
  for (const evento of dia.eventos) {
    subtitulo(`EVENTO: ${evento.toUpperCase()}`);
    switch (evento) {
      case 'sangria':
        acao('No menu "Mais ▾" → clique em "Sangria"');
        acao('Digite o valor retirado (ex: R$ 150,00)');
        acao('Motivo: "Depósito bancário"');
        await sleep(PAUSA_ACAO);
        sucesso('Sangria registrada!');
        break;
      case 'suprimento':
        acao('No menu "Mais ▾" → clique em "Suprimento"');
        acao('Digite o valor adicionado (ex: R$ 200,00)');
        acao('Motivo: "Troco reforçado"');
        await sleep(PAUSA_ACAO);
        sucesso('Suprimento registrado!');
        break;
      case 'devolucao':
        acao('No menu "Mais ▾" → clique em "Devolução"');
        acao('Busque a venda original pelo número ou data');
        acao('Selecione os itens a devolver');
        acao('Escolha o motivo: "Cliente desistiu"');
        acao('Forma de reembolso: mesma do pagamento original');
        await sleep(PAUSA_ACAO);
        sucesso('Devolução processada!');
        break;
      case 'estoque_zerado':
        alerta('Já testado acima durante as vendas com produtos sem estoque');
        break;
      case 'leitor_rapido':
        acao('Simule 5 bips rápidos consecutivos no leitor de barras:');
        for (let i = 0; i < 5; i++) {
          const p = pick(PRODUTOS.filter((pr) => pr.estoque > 0));
          passo(i + 1, `BIP: ${p.cb} (${p.nome})`);
          await sleep(300);
        }
        sucesso('Todos os itens devem ter entrado sem travar!');
        break;
      case 'multiplos_itens':
        info('Já testado nas vendas com 3+ itens acima');
        break;
    }
    await sleep(PAUSA_ACAO);
  }

  // Fechamento de caixa
  subtitulo('FECHAMENTO DE CAIXA');
  acao('Clique em "Fechar caixa" no topo direito');
  await sleep(PAUSA_ACAO);
  passo(1, 'Conte o dinheiro na gaveta e digite o valor');
  passo(2, '(Opcional) Informe os totais da maquininha: Pix, Débito, Crédito');
  passo(3, 'Observação: "Teste E2E semanal — dia X"');
  acao('Clique "Fechar o caixa"');
  await sleep(PAUSA_ACAO);

  // Resumo do dia
  log('');
  log(`  📊 RESUMO DO DIA: ${dia.nome}`, cores.bold + cores.cyan);
  log(`     Vendas realizadas: ${vendasRealizadas}`);
  log(`     Faturamento bruto: ${reais(faturamentoDia)}`);
  log(`     Ticket médio:      ${reais(faturamentoDia / vendasRealizadas)}`);
  log(`     Eventos:           ${dia.eventos.join(', ') || 'nenhum'}`);

  await sleep(PAUSA_ENTRE_DIAS);
}

// ─── Main ────────────────────────────────────────────────────────
async function main() {
  log('');
  log('╔══════════════════════════════════════════════════════════╗', cores.bold + cores.bgGreen);
  log('║     TESTE END-TO-END SEMANAL — PDV ZAPPY CORE          ║', cores.bold + cores.bgGreen);
  log('║     Simulação de 7 dias de operação realista            ║', cores.bold + cores.bgGreen);
  log('╚══════════════════════════════════════════════════════════╝', cores.bold + cores.bgGreen);
  log('');
  info(`Modo: ${RAPIDO ? 'RÁPIDO (pausas curtas)' : 'NORMAL (acompanhe na tela)'}`);
  info(`Produtos no catálogo simulado: ${PRODUTOS.length}`);
  info(`Serviços no catálogo simulado: ${SERVICOS.length}`);
  log('');
  alerta('INSTRUÇÕES:');
  passo(1, 'Abra o PDV em https://financas-tynirybcwq-rj.a.run.app/pdv');
  passo(2, 'Entre como operador "Ademar"');
  passo(3, 'Volte aqui e pressione ENTER para começar');
  passo(4, 'Execute cada ação indicada no PDV enquanto o roteiro avança');
  passo(5, 'Para parar: Ctrl+C');
  log('');

  // Aguarda confirmação
  await new Promise((resolve) => {
    process.stdin.once('data', resolve);
  });

  const diasParaExecutar = DIA_FILTRO
    ? DIAS.filter((_, i) => i + 1 === DIA_FILTRO)
    : DIAS;

  if (diasParaExecutar.length === 0) {
    erro(`Dia ${DIA_FILTRO} não existe. Use 1-7.`);
    process.exit(1);
  }

  const inicio = Date.now();
  let totalVendas = 0;
  let totalFaturamento = 0;

  for (let i = 0; i < diasParaExecutar.length; i++) {
    const dia = diasParaExecutar[i];
    const numDia = DIA_FILTRO || (DIAS.indexOf(dia) + 1);
    await executaDia(dia, numDia);
    totalVendas += dia.vendas;
    totalFaturamento += dia.vendas * 120; // estimativa baseada nos preços médios
  }

  // Resumo final
  titulo('RESUMO DA SEMANA SIMULADA');
  log(`  📅 Dias simulados:     ${diasParaExecutar.length}`);
  log(`  🛒 Vendas totais:      ~${totalVendas}`);
  log(`  💰 Faturamento est.:   ~${reais(totalFaturamento)}`);
  log(`  ⏱️  Tempo de execução:  ${((Date.now() - inicio) / 60000).toFixed(1)} min`);
  log('');
  sucesso('Teste E2E concluído! Verifique:');
  passo(1, 'Todos os cards renderizaram corretamente?');
  passo(2, 'O flash verde apareceu ao adicionar itens?');
  passo(3, 'Cards sem estoque ficaram com fundo rosado?');
  passo(4, 'Nomes longos foram truncados em 2 linhas?');
  passo(5, 'O botão Pagar ficou translúcido quando vazio?');
  passo(6, 'Os pagamentos foram processados sem erro?');
  passo(7, 'O fechamento de caixa mostrou o relatório correto?');
  log('');
}

main().catch((err) => {
  erro(`Falha: ${err.message}`);
  process.exit(1);
});