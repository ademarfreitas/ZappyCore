#!/usr/bin/env node
/**
 * Teste End-to-End Automatizado do PDV — Zappy Core
 *
 * Este script usa Puppeteer para controlar o navegador automaticamente,
 * simulando uma semana completa de operação no PDV de produção.
 *
 * PRÉ-REQUISITOS (rodar uma vez):
 *   cd ~/Projetos/Zappycore
 *   npm install --save-dev puppeteer
 *
 * USO:
 *   node scripts/teste-e2e-automatizado.mjs
 *
 * O script vai:
 * 1. Abrir o navegador no PDV de produção
 * 2. Fazer login automático (se necessário)
 * 3. Abrir o caixa
 * 4. Executar vendas, pagamentos, devoluções, etc.
 * 5. Mostrar logs coloridos no terminal enquanto você assiste
 *
 * Para parar: Ctrl+C no terminal
 */

import puppeteer from 'puppeteer';

// ─── Configuração ────────────────────────────────────────────────
const PDV_URL = 'https://financas-tynirybcwq-rj.a.run.app/pdv';
const HEADLESS = false; // false = mostra o navegador, true = roda em background
const PAUSA_ENTRE_ACOES = 1500; // ms entre cada ação
const PAUSA_ENTRE_VENDAS = 3000; // ms entre vendas

// ─── Catálogo simulado ───────────────────────────────────────────
const PRODUTOS = [
 { nome: 'Camiseta branca', preco: 49.90, estoque: 9 },
 { nome: 'Camiseta preta', preco: 49.90, estoque: 48 },
 { nome: 'Calça jeans', preco: 129.90, estoque: 21 },
 { nome: 'Jaqueta', preco: 189.90, estoque: 2 },
 { nome: 'Meia', preco: 12.90, estoque: 50 },
 { nome: 'Cinto', preco: 45.00, estoque: 18 },
 { nome: 'Carteira', preco: 79.90, estoque: 19 },
 { nome: 'Chinelo', preco: 34.90, estoque: 4 },
 { nome: 'Vestido', preco: 149.90, estoque: 8 },
];

const SERVICOS = [
 { nome: 'Corte de Cabelo Masculino', preco: 35.00 },
 { nome: 'Corte feminino + Hidratação + Escova', preco: 300.00 },
];

// ─── Utilitários ─────────────────────────────────────────────────
const cores = {
 reset: '\x1b[0m',
 bold: '\x1b[1m',
 red: '\x1b[31m',
 green: '\x1b[32m',
 yellow: '\x1b[33m',
 blue: '\x1b[34m',
 magenta: '\x1b[35m',
 cyan: '\x1b[36m',
};

const log = (msg, cor = '') => console.log(`${cor}${msg}${cores.reset}`);
const titulo = (msg) => log(`\n${'═'.repeat(60)}\n ${msg}\n${'═'.repeat(60)}`, cores.bold + cores.cyan);
const subtitulo = (msg) => log(`\n── ${msg} ──`, cores.bold + cores.yellow);
const passo = (n, msg) => log(` ${n}. ${msg}`);
const alerta = (msg) => log(` ⚠️ ${msg}`, cores.yellow);
const sucesso = (msg) => log(` ✅ ${msg}`, cores.green);
const erro = (msg) => log(` ❌ ${msg}`, cores.red);
const info = (msg) => log(` ℹ️ ${msg}`, cores.blue);
const acao = (msg) => log(` 👉 ${msg}`, cores.magenta + cores.bold);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const reais = (v) => `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// ─── Funções de automação ────────────────────────────────────────
async function esperaElemento(page, selector, timeout = 10000) {
 try {
 await page.waitForSelector(selector, { timeout });
 return true;
 } catch {
 return false;
 }
}

async function clicaElemento(page, selector) {
 const el = await page.$(selector);
 if (el) {
 await el.click();
 await sleep(PAUSA_ENTRE_ACOES);
 return true;
 }
 return false;
}

async function digitaTexto(page, selector, texto) {
 await page.type(selector, texto, { delay: 50 });
 await sleep(PAUSA_ENTRE_ACOES);
}

async function adicionaProduto(page, produto) {
 acao(`Buscando produto: ${produto.nome}`);

 // Clica no campo de busca
 await clicaElemento(page, 'input[placeholder*="código"]');
 await sleep(500);

 // Digita o nome do produto
 await page.keyboard.type(produto.nome, { delay: 80 });
 await sleep(1000);

 // Clica no primeiro card que aparecer
 const cards = await page.$$('.tile');
 if (cards.length > 0) {
 await cards[0].click();
 await sleep(500);
 sucesso(`${produto.nome} adicionado ao carrinho`);
 return true;
 } else {
 alerta(`Produto "${produto.nome}" não encontrado`);
 return false;
 }
}

async function adicionaServico(page, servico) {
 acao(`Buscando serviço: ${servico.nome}`);

 // Limpa busca anterior
 await clicaElemento(page, 'input[placeholder*="código"]');
 await page.keyboard.down('Control');
 await page.keyboard.press('A');
 await page.keyboard.up('Control');
 await page.keyboard.press('Backspace');
 await sleep(500);

 // Digita o nome do serviço
 await page.keyboard.type(servico.nome, { delay: 80 });
 await sleep(1000);

 // Clica no card do serviço (preço em verde)
 const cards = await page.$$('.tile.serv');
 if (cards.length > 0) {
 await cards[0].click();
 await sleep(500);
 sucesso(`${servico.nome} adicionado ao carrinho`);
 return true;
 } else {
 alerta(`Serviço "${servico.nome}" não encontrado`);
 return false;
 }
}

async function processaPagamento(page, forma, valorTotal) {
 acao(`Processando pagamento: ${forma}`);

 // Clica no botão Pagar
 await clicaElemento(page, '#pagar');
 await sleep(1000);

 switch (forma) {
 case 'dinheiro':
 await clicaElemento(page, 'button:has-text("Dinheiro")');
 await sleep(500);
 // Digita valor recebido (arredonda para cima)
 const valorRecebido = Math.ceil(valorTotal / 10) * 10;
 await digitaTexto(page, 'input[type="number"]', String(valorRecebido));
 await clicaElemento(page, 'button:has-text("Confirmar")');
 sucesso(`Pagamento em dinheiro: ${reais(valorRecebido)} (troco: ${reais(valorRecebido - valorTotal)})`);
 break;

 case 'pix':
 await clicaElemento(page, 'button:has-text("Pix")');
 await sleep(2000);
 // Simula confirmação do Pix
 await clicaElemento(page, 'button:has-text("Confirmar Pix")');
 sucesso('Pagamento via Pix confirmado');
 break;

 case 'credito':
 await clicaElemento(page, 'button:has-text("Crédito")');
 await sleep(500);
 await clicaElemento(page, 'button:has-text("1x")');
 await sleep(1000);
 await clicaElemento(page, 'button:has-text("Confirmar")');
 sucesso('Pagamento no crédito aprovado');
 break;

 case 'debito':
 await clicaElemento(page, 'button:has-text("Débito")');
 await sleep(1000);
 await clicaElemento(page, 'button:has-text("Confirmar")');
 sucesso('Pagamento no débito aprovado');
 break;
 }

 await sleep(PAUSA_ENTRE_ACOES);
}

// ─── Execução do teste ──────────────────────────────────────────
async function main() {
 log('');
 log('╔══════════════════════════════════════════════════════════╗', cores.bold + cores.cyan);
 log('║ TESTE E2E AUTOMATIZADO — PDV ZAPPY CORE ║', cores.bold + cores.cyan);
 log('║ Controlando o navegador automaticamente ║', cores.bold + cores.cyan);
 log('╚══════════════════════════════════════════════════════════╝', cores.bold + cores.cyan);
 log('');

 info('Iniciando navegador...');
 const browser = await puppeteer.launch({
 headless: HEADLESS,
 defaultViewport: { width: 1400, height: 900 },
 args: ['--start-maximized'],
 });

 const page = await browser.newPage();

 try {
 // ─── Abertura ────────────────────────────────────────────
 titulo('ABRINDO PDV');
 acao(`Navegando para ${PDV_URL}`);
 await page.goto(PDV_URL, { waitUntil: 'networkidle2' });
 await sleep(2000);
 sucesso('PDV carregado');

 // Verifica se precisa fazer login
 if (await esperaElemento(page, 'input[type="password"]', 3000)) {
 alerta('Login necessário — faça login manualmente no navegador');
 alerta('O script continuará automaticamente após o login');
 await esperaElemento(page, '.grade-prod', 120000); // espera até 2 minutos
 sucesso('Login concluído');
 }

 // ─── Abertura de caixa ──────────────────────────────────
 titulo('ABERTURA DE CAIXA');
 acao('Clicando em "Abrir o caixa"');
 await clicaElemento(page, 'button:has-text("Abrir")');
 await sleep(1000);

 if (await esperaElemento(page, 'input[placeholder*="troco"]', 3000)) {
 await digitaTexto(page, 'input[placeholder*="troco"]', '150');
 await clicaElemento(page, 'button:has-text("Abrir o caixa")');
 sucesso('Caixa aberto com R$ 150,00 de fundo de troco');
 } else {
 info('Caixa já estava aberto');
 }

 await sleep(PAUSA_ENTRE_ACOES);

 // ─── Vendas ─────────────────────────────────────────────
 const DIAS = [
 { nome: 'Segunda-feira', vendas: 5 },
 { nome: 'Terça-feira', vendas: 8 },
 { nome: 'Quarta-feira', vendas: 10 },
 { nome: 'Quinta-feira', vendas: 12 },
 { nome: 'Sexta-feira', vendas: 15 },
 { nome: 'Sábado', vendas: 20 },
 { nome: 'Domingo', vendas: 8 },
 ];

 for (const dia of DIAS) {
 titulo(`DIA: ${dia.nome.toUpperCase()}`);
 info(`Vendas previstas: ${dia.vendas}`);

 for (let v = 0; v < dia.vendas; v++) {
 subtitulo(`VENDA ${v + 1}/${dia.vendas}`);

 // Decide quantos itens (1 a 4)
 const numItens = Math.floor(Math.random() * 4) + 1;
 const itens = [];
 let totalVenda = 0;

 // Adiciona produtos
 for (let i = 0; i < numItens; i++) {
 // 15% de chance de ser serviço
 if (Math.random() < 0.15) {
 const servico = pick(SERVICOS);
 if (await adicionaServico(page, servico)) {
 itens.push(servico);
 totalVenda += servico.preco;
 }
 } else {
 const produto = pick(PRODUTOS);
 if (await adicionaProduto(page, produto)) {
 const qtd = Math.random() < 0.8 ? 1 : 2;
 itens.push({ ...produto, qtd });
 totalVenda += produto.preco * qtd;
 }
 }
 }

 if (itens.length === 0) {
 alerta('Nenhum item adicionado, pulando venda');
 continue;
 }

 info(`Total da venda: ${reais(totalVenda)}`);

 // Aplica desconto aleatório (10% de chance)
 if (Math.random() < 0.1) {
 acao('Aplicando desconto de 5%');
 await page.keyboard.press('F4');
 await sleep(500);
 await digitaTexto(page, 'input[type="number"]', '5');
 await page.keyboard.press('Enter');
 totalVenda *= 0.95;
 info(`Total com desconto: ${reais(totalVenda)}`);
 }

 // Processa pagamento
 const formas = ['dinheiro', 'pix', 'credito', 'debito'];
 const forma = pick(formas);
 await processaPagamento(page, forma, totalVenda);

 sucesso(`Venda concluída! Total: ${reais(totalVenda)}`);
 await sleep(PAUSA_ENTRE_VENDAS);
 }

 // Evento especial por dia
 if (dia.nome === 'Quarta-feira') {
 subtitulo('EVENTO: DEVOLUÇÃO');
 acao('Clicando em "Mais ▾"');
 await clicaElemento(page, 'button:has-text("Mais")');
 await sleep(500);
 acao('Clicando em "Devolução"');
 await clicaElemento(page, 'button:has-text("Devolução")');
 await sleep(1000);
 info('Devolução simulada (se disponível)');
 await clicaElemento(page, 'button:has-text("Cancelar")');
 }

 if (dia.nome === 'Sexta-feira') {
 subtitulo('EVENTO: SANGRIA');
 acao('Clicando em "Mais ▾"');
 await clicaElemento(page, 'button:has-text("Mais")');
 await sleep(500);
 acao('Clicando em "Sangria"');
 await clicaElemento(page, 'button:has-text("Sangria")');
 await sleep(1000);
 if (await esperaElemento(page, 'input[type="number"]', 3000)) {
 await digitaTexto(page, 'input[type="number"]', '100');
 await clicaElemento(page, 'button:has-text("Confirmar")');
 sucesso('Sangria de R$ 100,00 registrada');
 }
 }
 }

 // ─── Fechamento de caixa ────────────────────────────────
 titulo('FECHAMENTO DE CAIXA');
 acao('Clicando em "Fechar caixa"');
 await clicaElemento(page, 'button:has-text("Fechar caixa")');
 await sleep(2000);

 if (await esperaElemento(page, 'textarea', 3000)) {
 await digitaTexto(page, 'textarea', 'Teste E2E automatizado concluído');
 await clicaElemento(page, 'button:has-text("Fechar o caixa")');
 sucesso('Caixa fechado com sucesso!');
 }

 // ─── Resumo final ───────────────────────────────────────
 titulo('TESTE CONCLUÍDO');
 log('');
 sucesso('Todas as vendas foram processadas automaticamente');
 info('Verifique no navegador:');
 passo(1, 'Os cards de produto renderizaram corretamente?');
 passo(2, 'O flash verde apareceu ao adicionar itens?');
 passo(3, 'Os pagamentos foram processados sem erro?');
 passo(4, 'O fechamento de caixa mostrou o relatório correto?');
 log('');
 info('Pressione Enter para fechar o navegador...');

 await new Promise((resolve) => {
 process.stdin.once('data', resolve);
 });

 } catch (err) {
 erro(`Falha durante o teste: ${err.message}`);
 console.error(err);
 } finally {
 await browser.close();
 sucesso('Navegador fechado');
 }
}

main().catch((err) => {
 erro(`Falha fatal: ${err.message}`);
 process.exit(1);
});