/**
 * Frente 7 (controles e relatórios), sem banco: a leitura das frases de venda
 * que a auditoria de 07/10/2026 achou gravando valor errado, e o total do PDV
 * com quantidade fracionada.
 */
import { interpreta, dataDita } from '../src/parser.js';
import { achaQuantidade } from '../src/numero.js';
import { validaVendaPdv } from '../src/pdv/venda.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const HOJE = '2026-10-12';
const P = (t) => interpreta(t, HOJE);
const J = (x) => JSON.stringify(x);

console.log('\n(3) venda com vários itens: só "por N" é o total');
{
  const r = P('vendi 2 pizzas e 1 refri por 95');
  confere('"2 pizzas e 1 refri por 95" = R$ 95 (gravava R$ 1)', r.valor === 95 && r.quantidade === null && !r.faltando.length, J(r));
  const s = P('vendi 2 pizzas a 40 e 1 refri a 8');
  confere('"2 pizzas a 40 e 1 refri a 8" = soma dos itens, R$ 88', s.valor === 88 && s.itens?.length === 2 && s.itens[0].preco === 40 && s.itens[1].quantidade === 1, J(s));
  const t = P('vendi 2 pizzas e 1 refri');
  confere('sem "por N" e sem preço: falta o valor (não inventa R$ 1)', t.valor === null && t.faltando[0] === 'valor', J(t));
  const u = P('vendi 2 pizzas e 1 refri por 95 pro Zé no pix');
  confere('com cliente e forma: total 95, cliente Zé, à vista', u.valor === 95 && u.cliente === 'Zé' && u.aVista === true, J(u));
  const w = P('vendi 2 pães de queijo e 1 café por 15');
  confere('"pães de queijo" continua um produto', w.valor === 15 && /pães de queijo/.test(w.produto), J(w));
  confere('um item só segue igual: "3 camisetas por 150"', P('vendi 3 camisetas por 150').valor === 150 && P('vendi 3 camisetas por 150').quantidade === 3);
  confere('"3 kits de 50" continua R$ 50 cada', P('vendi 3 kits de 50').valor === 150);
}

console.log('\nmédios do parser');
{
  const a = P('vendi 1/2 kg de queijo por 30');
  confere('"1/2 kg" não é a data 01/02 e a quantidade é 0,5', a.vencimentoEm === null && a.quantidade === 0.5 && a.valor === 30, J(a));
  confere('dataDita ignora "1/2 kg"', dataDita('vendi 1/2 kg de queijo', HOJE) === null);
  confere('dataDita ainda lê "15/10"', dataDita('vence 15/10', HOJE) === '2026-10-15');
  const b = P('vendi 100 menos 10 de desconto');
  confere('"100 menos 10 de desconto" grava 90 (gravava 10)', b.valor === 90 && b.desconto === 10 && !b.produto, J(b));
  const b2 = P('vendi 100 com 10% de desconto');
  confere('"com 10% de desconto" = 90', b2.valor === 90 && b2.desconto === 10, J(b2));
  const b3 = P('vendi 3 camisetas por 150 com 10 de desconto pro João no pix');
  confere('desconto num item com cliente: 140, João', b3.valor === 140 && b3.desconto === 10 && b3.cliente === 'João', J(b3));
  const c = P('vendi 5 caixas de 12 ovos por 70');
  confere('"5 caixas de 12 ovos por 70" = R$ 70 (gravava 60)', c.valor === 70 && c.quantidade === 5 && c.produto === 'caixas de 12 ovos', J(c));
  const d = P('vendi 1,5 kg de carne a 40');
  confere('"1,5 kg a 40" = R$ 60 (lia 5 kg)', d.valor === 60 && d.quantidade === 1.5, J(d));
  confere('"49,90 camiseta" é preço, não 90 camisetas', P('vendi 49,90 camiseta').valor === 49.9 && !P('vendi 49,90 camiseta').quantidade);
  confere('"1.000 parafusos" é mil', achaQuantidade('chegaram 1.000 parafusos')?.quantidade === 1000);
  confere('"15/10 fiado" não é quantidade', achaQuantidade('vendi 300 pro João 15/10 fiado') === null);
}

console.log('\nPDV: total com quantidade fracionada fecha com a soma das linhas');
{
  const v = validaVendaPdv({ itens: [
    { produtoId: '00000000-0000-4000-8000-000000000001', quantidade: 0.002, preco: 7.45 },
    { produtoId: '00000000-0000-4000-8000-000000000002', quantidade: 0.335, preco: 10.9 },
  ], pagamentos: [{ forma: 'pix', valor: 3.66 }] });
  // 0,01 + 3,65 = 3,66 (somar sem arredondar dava 3,67)
  confere('0,002 × 7,45 + 0,335 × 10,90 = 3,66', v.ok && v.total === 3.66, J(v));
}

console.log('\n(14) permissões: relatórios sem financeiro; vendedor "só as próprias" pela IA');
{
  const { acessoDoPerfil } = await import('../src/perfis.js');
  const { respondePergunta, EXIGE_BASICA } = await import('../src/perguntas-dados.js');
  const { ferramentasPara, DA_EMPRESA_TODA } = await import('../src/analista/ferramentas.js');
  const { PLANOS } = await import('../src/planos.js');
  // cargo configurado pelo dono: relatórios e clientes, sem financeiro
  const so = acessoDoPerfil({ cargo: 'escritorio', permissoes: ['relatorios', 'clientes.ver', 'vendas.ver'] });
  confere('o cargo tem relatórios e não tem financeiro', so.pode('relatorios') && !so.pode('financeiro.ver'));
  for (const tipo of ['saldo', 'a_receber', 'a_pagar', 'vencido_total', 'caixa_futuro']) {
    const t = await respondePergunta('00000000-0000-0000-0000-000000000000', { tipo }, HOJE, { acesso: so });
    confere(`"${tipo}" pelo WhatsApp: recusa sem tocar no banco`, /não dá acesso/.test(t ?? ''), t);
  }
  confere('toda pergunta de dinheiro pede financeiro', ['saldo', 'entrou', 'saiu', 'lucro', 'a_receber', 'a_pagar', 'inadimplentes'].every((k) => EXIGE_BASICA[k]?.includes('financeiro.ver')));
  const plano = { recursos: PLANOS.crm.recursos };
  const vendedor = acessoDoPerfil({ cargo: 'vendedor' });
  const nomes = ferramentasPara({ plano, acesso: vendedor }).map((f) => f.nome);
  confere('vendedor "só as próprias": sem as ferramentas de clientes e funil da empresa toda', vendedor.soProprias && ![...DA_EMPRESA_TODA].some((n) => nomes.includes(n)) && nomes.includes('produto'), J(nomes));
  const gerente = ferramentasPara({ plano, acesso: acessoDoPerfil({ cargo: 'gerente' }) }).map((f) => f.nome);
  confere('o gerente continua com elas', gerente.includes('cliente') && gerente.includes('funil'), J(gerente));
}

console.log('\n(15) nota editada: o pagamento nunca fica negativo');
{
  const { formasDoPdv } = await import('../src/fiscal/montagem.js');
  const v = (f, t) => formasDoPdv(f, t).map((x) => x.valor_pagamento);
  confere('sem edição: igual à venda (50 + 50)', J(v([{ meio: 'dinheiro', valor: 50 }, { meio: 'pix', valor: 50 }], 100)) === '[50,50]');
  confere('nota baixou de 100 para 50 (90 dinheiro + 10 Pix): 45 + 5, nada negativo (antes 90 e −40)', J(v([{ meio: 'dinheiro', valor: 90 }, { meio: 'pix', valor: 10 }], 50)) === '[45,5]');
  confere('nota subiu de 100 para 120: 60 + 60', J(v([{ meio: 'dinheiro', valor: 50 }, { meio: 'pix', valor: 50 }], 120)) === '[60,60]');
  confere('o centavo fecha na última linha', J(v([{ meio: 'dinheiro', valor: 33.33 }, { meio: 'pix', valor: 33.33 }, { meio: 'pix', valor: 33.34 }], 100)) === '[33.33,33.33,33.34]');
}

console.log(`\n${passou} ok, ${falhou} falharam`);
if (falhou) process.exit(1);
