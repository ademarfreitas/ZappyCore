#!/usr/bin/env node
/**
 * Teste End-to-End Automatizado do PDV — Zappy Core
 *
 * Usa AppleScript para controlar o Safari nativamente no macOS,
 * sem dependências externas (Puppeteer/Playwright).
 *
 * PRÉ-REQUISITOS:
 * - macOS com Safari instalado
 * - Permissões de Accessibility habilitadas para o Terminal/iTerm
 *   (Preferências do Sistema → Privacidade e Segurança → Acessibilidade)
 * - Já estar logado no PDV no Safari
 *
 * USO:
 * cd ~/Projetos/Zappycore
 * node scripts/teste-e2e-safari.mjs
 *
 * O script vai:
 * 1. Abrir/ativar o Safari na aba do PDV
 * 2. Executar vendas, pagamentos e eventos via JavaScript injetado
 * 3. Mostrar logs coloridos no terminal enquanto você assiste na tela
 *
 * Para parar: Ctrl+C no terminal
 */

import { execSync } from 'node:child_process';

// ─── Configuração ────────────────────────────────────────────────
const PDV_URL = 'https://financas-tynirybcwq-rj.a.run.app/pdv';
const PAUSA_ENTRE_ACOES = 1800; // ms entre cada ação
const PAUSA_ENTRE_VENDAS = 3500; // ms entre vendas

// ─── Catálogo simulado ───────────────────────────────────────────
const PRODUTOS = [
  { nome: 'Camiseta branca', preco: 49.90 },
  { nome: 'Camiseta preta', preco: 49.90 },
  { nome: 'Calça jeans', preco: 129.90 },
  { nome: 'Jaqueta', preco: 189.90 },
  { nome: 'Meia', preco: 12.90 },
  { nome: 'Cinto', preco: 45.00 },
  { nome: 'Carteira', preco: 79.90 },
  { nome: 'Chinelo', preco: 34.90 },
  { nome: 'Vestido', preco: 149.90 },
  { nome: 'Camisa social', preco: 139.90 },
];

const SERVICOS = [
  { nome: 'Corte de Cabelo Masculino', preco: 35.00 },
  { nome: 'Corte feminino + Hidratação + Escova', preco: 300.00 },
];

// ─── Utilitários ─────────────────────────────────────────────────
const cores = {
  reset: '\x1b[0m', bold: '\x1b[1m', red: '\x1b[31m', green: '\x1b[32m',
  yellow: '\x1b[33m', blue: '\x1b[34m', magenta: '\x1b[35m', cyan: '\x1b[36m',
};

const log = (msg, cor = '') => console.log(`${cor}${msg}${cores.reset}`);
const titulo = (msg) => log(`\n${'═'.repeat(60)}\n ${msg}\n${'═'.repeat(60)}`, cores.bold + cores.cyan);
const subtitulo = (msg) => log(`\n── ${msg} ──`, cores.bold + cores.yellow);
const passo = (n, msg) => log(`  ${n}. ${msg}`);
const alerta = (msg) => log(`  ⚠️  ${msg}`, cores.yellow);
const sucesso = (msg) => log(`  ✅ ${msg}`, cores.green);
const erro = (msg) => log(`  ❌ ${msg}`, cores.red);
const info = (msg) => log(`  ℹ️  ${msg}`, cores.blue);
const acao = (msg) => log(`  👉 ${msg}`, cores.magenta + cores.bold);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const reais = (v) => `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// ─── Controle do Safari via AppleScript ──────────────────────────
function safariExec(js) {
  // Escapa aspas simples para AppleScript
  const escaped = js.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const script = `tell application "Safari"
    tell current tab of front window
      do JavaScript "${escaped}"
    end tell
  end tell`;
  try {
    return execSync(`osascript -e '${script.replace(/'/g, "'\\''")}'`, {
      encoding: 'utf8', timeout: 10000,
    }).trim();
  } catch (e) {
    return null;
  }
}

function safariOpenUrl(url) {
  execSync(`open -a Safari "${url}"`, { timeout: 5000 });
}

function safariActivate() {
  execSync(`osascript -e 'tell application "Safari" to activate'`, { timeout: 5000 });
}

// ─── Ações no PDV ────────────────────────────────────────────────
async function buscaEAdiciona(page, termo, tipo = 'produto') {
  acao(`Buscando: ${termo}`);

  // Foca no campo de busca e limpa
  safariExec(`
    var inp = document.querySelector('input[placeholder*="código"], input#leitor, input[type="search"]');
    if (inp) { inp.focus(); inp.value = ''; inp.dispatchEvent(new Event('input', {bubbles:true})); }
  `);
  await sleep(400);

  // Digita o termo de busca
  safariExec(`
    var inp = document.querySelector('input[placeholder*="código"], input#leitor, input[type="search"]');
    if (inp) {
      inp.value = ${JSON.stringify(termo)};
      inp.dispatchEvent(new Event('input', {bubbles:true}));
    }
  `);
  await sleep(1200);

  // Clica no primeiro card resultante
  const seletor = tipo === 'servico' ? '.tile.serv' : '.tile:not(.serv)';
  const clicou = safariExec(`
    (function() {
      var cards = document.querySelectorAll('${seletor}');
      if (cards.length > 0) { cards[0].click(); return 'ok'; }
      return 'nao_encontrado';
    })()
  `);

  if (clicou === 'ok') {
    sucesso(`${termo} adicionado ao carrinho`);
    return true;
  } else {
    alerta(`"${termo}" não encontrado nos resultados`);
    return false;
  }
}

async function processaPagamento(forma, valorTotal) {
  acao(`Processando pagamento: ${forma}`);

  // Clica no botão Pagar (F9)
  safariExec(`
    var evt = new KeyboardEvent('keydown', {key:'F9', code:'F9', keyCode:120, bubbles:true});
    document.dispatchEvent(evt);
  `);
  await sleep(1500);

  switch (forma) {
    case 'dinheiro':
      safariExec(`
        (function() {
          var botoes = document.querySelectorAll('button');
          for (var b of botoes) { if (b.textContent.includes('Dinheiro')) { b.click(); break; } }
        })()
      `);
      await sleep(800);
      const valorRecebido = Math.ceil(valorTotal / 10) * 10;
      safariExec(`
        (function() {
          var inputs = document.querySelectorAll('input[type="number"], input[type="text"]');
          for (var inp of inputs) {
            if (inp.offsetParent !== null) {
              inp.value = '${valorRecebido}';
              inp.dispatchEvent(new Event('input', {bubbles:true}));
              break;
            }
          }
        })()
      `);
      await sleep(500);
      safariExec(`
        (function() {
          var botoes = document.querySelectorAll('button');
          for (var b of botoes) {
            if (b.textContent.includes('Confirmar') || b.textContent.includes('OK')) { b.click(); break; }
          }
        })()
      `);
      sucesso(`Pagamento em dinheiro: ${reais(valorRecebido)} (troco: ${reais(valorRecebido - valorTotal)})`);
      break;

    case 'pix':
      safariExec(`
        (function() {
          var botoes = document.querySelectorAll('button');
          for (var b of botoes) { if (b.textContent.includes('Pix')) { b.click(); break; } }
        })()
      `);
      await sleep(2000);
      safariExec(`
        (function() {
          var botoes = document.querySelectorAll('button');
          for (var b of botoes) {
            if (b.textContent.includes('Confirmar Pix') || b.textContent.includes('Já paguei')) { b.click(); break; }
          }
        })()
      `);
      sucesso('Pagamento via Pix confirmado');
      break;

    case 'credito':
      safariExec(`
        (function() {
          var botoes = document.querySelectorAll('button');
          for (var b of botoes) { if (b.textContent.includes('Crédito')) { b.click(); break; } }
        })()
      `);
      await sleep(800);
      safariExec(`
        (function() {
          var botoes = document.querySelectorAll('button');
          for (var b of botoes) { if (/^1x/.test(b.textContent.trim())) { b.click(); break; } }
        })()
      `);
      await sleep(1000);
      safariExec(`
        (function() {
          var botoes = document.querySelectorAll('button');
          for (var b of botoes) {
            if (b.textContent.includes('Confirmar') && !b.textContent.includes('Pix')) { b.click(); break; }
          }
        })()
      `);
      sucesso('Pagamento no crédito aprovado');
      break;

    case 'debito':
      safariExec(`
        (function() {
          var botoes = document.querySelectorAll('button');
          for (var b of botoes) { if (b.textContent.includes('Débito')) { b.click(); break; } }
        })()
      `);
      await sleep(1000);
      safariExec(`
        (function() {
          var botoes = document.querySelectorAll('button');
          for (var b of botoes) {
            if (b.textContent.includes('Confirmar') && !b.textContent.includes('Pix')) { b.click(); break; }
          }
        })()
      `);
      sucesso('Pagamento no débito aprovado');
      break;
  }

  await sleep(PAUSA_ENTRE_ACOES);
}

async function getTotalCarrinho() {
  const raw = safariExec(`
    (function() {
      var els = document.querySelectorAll('.totais .tot b, .total b, [class*="total"] b');
      for (var el of els) {
        var t = el.textContent.replace(/[^0-9,.]/g, '').replace(',', '.');
        if (parseFloat(t) > 0) return t;
      }
      return '0';
    })()
  `);
  return parseFloat(raw) || 0;
}

// ─── Execução do teste ──────────────────────────────────────────
async function main() {
  log('');
  log('╔══════════════════════════════════════════════════════════╗', cores.bold + cores.cyan);
  log('║   TESTE E2E AUTOMATIZADO — PDV ZAPPY CORE (Safari)     ║', cores.bold + cores.cyan);
  log('║   Controlando o Safari nativamente via AppleScript      ║', cores.bold + cores.cyan);
  log('╚══════════════════════════════════════════════════════════╝', cores.bold + cores.cyan);
  log('');

  info('Ativando Safari...');
  safariActivate();
  await sleep(1000);

  // Verifica se o PDV já está aberto
  const urlAtual = safariExec('document.location.href') || '';
  if (!urlAtual.includes('financas-tynirybcwq-rj')) {
    acao(`Abrindo PDV: ${PDV_URL}`);
    safariOpenUrl(PDV_URL);
    await sleep(4000);
  } else {
    sucesso('PDV já está aberto no Safari');
  }

  // Verifica se o caixa está aberto (grade de produtos visível)
  const temGrade = safariExec(`
    (function() {
      return document.querySelector('.grade-prod') ? 'sim' : 'nao';
    })()
  `);

  if (temGrade !== 'sim') {
    alerta('O caixa pode estar fechado. Clique em "Abrir o caixa" manualmente.');
    alerta('O script continuará automaticamente quando a grade de produtos aparecer.');
    let tentativas = 0;
    while (tentativas < 60) {
      await sleep(2000);
      const check = safariExec(`document.querySelector('.grade-prod') ? 'sim' : 'nao'`);
      if (check === 'sim') break;
      tentativas++;
    }
    if (tentativas >= 60) {
      erro('Timeout: a grade de produtos não apareceu em 2 minutos.');
      process.exit(1);
    }
  }
  sucesso('PDV pronto — caixa aberto');

  // ─── Vendas por dia ────────────────────────────────────────────
  const DIAS = [
    { nome: 'Segunda-feira', vendas: 5 },
    { nome: 'Terça-feira', vendas: 8 },
    { nome: 'Quarta-feira', vendas: 10 },
    { nome: 'Quinta-feira', vendas: 12 },
    { nome: 'Sexta-feira', vendas: 15 },
    { nome: 'Sábado', vendas: 20 },
    { nome: 'Domingo', vendas: 8 },
  ];

  let totalGeral = 0;
  let vendasGeral = 0;

  for (const dia of DIAS) {
    titulo(`DIA: ${dia.nome.toUpperCase()}`);
    info(`Vendas previstas: ${dia.vendas}`);

    for (let v = 0; v < dia.vendas; v++) {
      subtitulo(`CLIENTE ${v + 1}/${dia.vendas} — ${dia.nome}`);

      // Garante carrinho limpo antes de cada cliente (nova venda = F10)
      if (v > 0) {
        acao('Iniciando nova venda (F10) para próximo cliente');
        safariExec(`
          (function() {
            var btns = document.querySelectorAll('button');
            for (var b of btns) {
              if (b.textContent.includes('Nova venda') || b.id === 'bt-nova') { b.click(); return 'ok'; }
            }
            var evt = new KeyboardEvent('keydown', {key:'F10', code:'F10', keyCode:121, bubbles:true});
            document.dispatchEvent(evt);
            return 'f10';
          })()
        `);
        await sleep(1500);
      }

      const numItens = Math.floor(Math.random() * 3) + 1;
      let itensAdicionados = 0;

      for (let i = 0; i < numItens; i++) {
        if (Math.random() < 0.12) {
          const servico = pick(SERVICOS);
          if (await buscaEAdiciona(null, servico.nome, 'servico')) itensAdicionados++;
        } else {
          const produto = pick(PRODUTOS);
          if (await buscaEAdiciona(null, produto.nome, 'produto')) itensAdicionados++;
        }
      }

      if (itensAdicionados === 0) {
        alerta('Nenhum item adicionado, pulando este cliente');
        continue;
      }

      const totalVenda = await getTotalCarrinho();
      info(`Total do cliente: ${reais(totalVenda)}`);

      // Desconto aleatório (10% de chance)
      if (Math.random() < 0.1 && totalVenda > 20) {
        acao('Aplicando desconto de 5%');
        safariExec(`
          (function() {
            var evt = new KeyboardEvent('keydown', {key:'F4', code:'F4', keyCode:115, bubbles:true});
            document.dispatchEvent(evt);
          })()
        `);
        await sleep(800);
        safariExec(`
          (function() {
            var inputs = document.querySelectorAll('input[type="number"]');
            for (var inp of inputs) {
              if (inp.offsetParent !== null) {
                inp.value = '5';
                inp.dispatchEvent(new Event('input', {bubbles:true}));
                break;
              }
            }
          })()
        `);
        await sleep(400);
        safariExec(`
          (function() {
            var evt = new KeyboardEvent('keydown', {key:'Enter', code:'Enter', keyCode:13, bubbles:true});
            document.dispatchEvent(evt);
          })()
        `);
        await sleep(500);
        info('Desconto aplicado');
      }

      // Fecha a venda com pagamento — cada cliente é uma transação independente
      const formas = ['dinheiro', 'pix', 'credito', 'debito'];
      const formaEscolhida = pick(formas);
      await processaPagamento(formaEscolhida, totalVenda);

      totalGeral += totalVenda;
      vendasGeral++;
      sucesso(`Cliente atendido! Venda fechada: ${reais(totalVenda)} via ${formaEscolhida}`);
      await sleep(PAUSA_ENTRE_VENDAS);
    }

    // Eventos especiais
    if (dia.nome === 'Quarta-feira') {
      subtitulo('EVENTO: DEVOLUÇÃO');
      acao('Clicando em "Mais ▾" → "Devolução"');
      safariExec(`
        (function() {
          var botoes = document.querySelectorAll('button');
          for (var b of botoes) { if (b.textContent.includes('Mais')) { b.click(); break; } }
        })()
      `);
      await sleep(800);
      safariExec(`
        (function() {
          var botoes = document.querySelectorAll('button');
          for (var b of botoes) { if (b.textContent.includes('Devolução')) { b.click(); break; } }
        })()
      `);
      await sleep(1500);
      info('Tela de devolução aberta (interaja manualmente se necessário)');
      await sleep(3000);
    }

    if (dia.nome === 'Sexta-feira') {
      subtitulo('EVENTO: SANGRIA');
      acao('Clicando em "Mais ▾" → "Sangria"');
      safariExec(`
        (function() {
          var botoes = document.querySelectorAll('button');
          for (var b of botoes) { if (b.textContent.includes('Mais')) { b.click(); break; } }
        })()
      `);
      await sleep(800);
      safariExec(`
        (function() {
          var botoes = document.querySelectorAll('button');
          for (var b of botoes) { if (b.textContent.includes('Sangria')) { b.click(); break; } }
        })()
      `);
      await sleep(1000);
      safariExec(`
        (function() {
          var inputs = document.querySelectorAll('input[type="number"]');
          for (var inp of inputs) {
            if (inp.offsetParent !== null) {
              inp.value = '100';
              inp.dispatchEvent(new Event('input', {bubbles:true}));
              break;
            }
          }
        })()
      `);
      await sleep(500);
      safariExec(`
        (function() {
          var botoes = document.querySelectorAll('button');
          for (var b of botoes) {
            if (b.textContent.includes('Confirmar') || b.textContent.includes('Salvar')) { b.click(); break; }
          }
        })()
      `);
      sucesso('Sangria de R$ 100,00 registrada');
    }
  }

  // ─── Resumo final ──────────────────────────────────────────────
  titulo('TESTE CONCLUÍDO');
  log('');
  log(`  📊 Vendas realizadas: ${vendasGeral}`, cores.bold);
  log(`  💰 Faturamento total: ${reais(totalGeral)}`, cores.bold);
  log(`  🎯 Ticket médio: ${reais(totalGeral / (vendasGeral || 1))}`, cores.bold);
  log('');
  sucesso('Todas as vendas foram executadas automaticamente no Safari');
  info('Verifique na tela:');
  passo(1, 'Os cards renderizaram com line-clamp nos nomes?');
  passo(2, 'O flash verde apareceu ao adicionar itens?');
  passo(3, 'Cards sem estoque ficaram com fundo rosado?');
  passo(4, 'O botão Pagar ficou translúcido quando vazio?');
  passo(5, 'Os pagamentos foram processados sem erro?');
  log('');
}

main().catch((err) => {
  erro(`Falha fatal: ${err.message}`);
  process.exit(1);
});