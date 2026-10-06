/**
 * Custo de WhatsApp do mês (src/envios.js).
 *
 *   npm run envios                  o número: enviadas, franquia que sobra, custo até agora
 *   npm run envios -- empresas      mensagens de cada empresa no mês
 *   npm run envios -- 2026-10       outro mês (aceita junto com "empresas")
 */
import { usoDoMes, envioPorEmpresa, FRANQUIA, PRECO_MENSAGEM } from '../src/envios.js';
import { fecha } from '../src/banco.js';

const args = process.argv.slice(2);
const mesArg = args.find((a) => /^\d{4}-\d{2}$/.test(a));
const mes = mesArg ? `${mesArg}-01` : null;
const reais = (v) => `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

try {
  if (args.includes('empresas')) {
    const linhas = await envioPorEmpresa(mes);
    console.log(`\nMensagens por empresa${mesArg ? ` em ${mesArg}` : ' neste mês'} (serviço a ${reais(PRECO_MENSAGEM)} depois da franquia):\n`);
    for (const l of linhas) console.log(`  ${String(l.empresa).padEnd(32)} ${String(l.servico).padStart(6)} serviço  ${String(l.modelo).padStart(4)} modelo`);
    if (!linhas.length) console.log('  nenhuma mensagem enviada.');
  } else {
    const u = await usoDoMes(mes);
    console.log(`\nWhatsApp${mesArg ? ` em ${mesArg}` : ' neste mês'}:`);
    console.log(`  ${u.servico} mensagens de serviço (franquia de ${FRANQUIA}; sobram ${u.sobra})`);
    console.log(`  ${u.modelo} mensagens-modelo (código de login)`);
    console.log(`  custo até agora: ${reais(u.custo)}\n`);
  }
} finally {
  await fecha();
}
