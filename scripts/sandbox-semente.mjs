/**
 * As empresas de demonstração do ambiente de teste. Uma por situação que o
 * dono do Zappy precisa ver antes de ir ao mercado — cada uma é um roteiro de
 * TESTES-BETA.md:
 *
 *   Salão da Ana         beleza · MEI · conta nova, ainda sem plano (somente leitura) · serviços
 *   Estilo Moda          loja · Empresa+ PDV mensal PAGO pelo Asaas · estoque, fiado, atrasos
 *   Refrigeração Silva   prestador · Empresa+ PDV anual · nota fiscal (NFS-e) ligada
 *   Doceria da Bia       Essencial VENCIDO há 10 dias (somente leitura) · veio por indicação da Ana
 *   Pet Shop Amigo Fiel  Empresa+ CRM · clientes com ritmo, funil e campanha
 *
 * Sem teste grátis desde out/2026 (planos.js: DIAS_DE_TESTE = 0). A empresa de
 * demonstração do site (Empório Vila Nova) é montada por src/demo.js.
 *
 * Tudo entra pelas funções de verdade (cadastro, venda, gasto, recebimento,
 * assinatura, fiscal) — nada de dado montado "na mão" que o sistema não faria.
 * Só roda no esquema de teste (o chamador garante o DATABASE_URL do sandbox).
 */
import { consulta } from '../src/banco.js';
import { salvaCasa } from '../src/casa.js';
import { salvaConversa } from '../src/estado.js';
import { iniciaTeste, definePlano } from '../src/assinatura.js';
import { VERSAO_TERMOS } from '../src/juridico.js';
import { interpreta } from '../src/parser.js';
import { registraVenda, registraGasto, registraRecebimento } from '../src/registro.js';
import { criaProduto } from '../src/cadastro.js';
import { salvaServico } from '../src/servicos.js';
import { codigoDaCasa, registraIndicacao } from '../src/indicacao.js';
import { contrata, aplicaCobranca } from '../src/pagamento/assinaturas.js';
import { salvaConfig, conecta } from '../src/fiscal/notas.js';
import { entradaDeEstoque } from '../src/estoque.js';
import { criaOportunidade, moveEtapa } from '../src/crm/funil.js';
import { salvaMaquininha } from '../src/pdv/maquininha.js';
import { TOKEN_FALSO } from '../testes/mercadopago-falso.mjs';

export const PERSONAS = [
  { tel: '5534900000101', titular: 'Ana Paula', negocio: 'Salão da Ana', tipo: 'servico', mei: true,
    papel: 'MEI de beleza que acabou de se cadastrar: somente leitura até o primeiro pagamento. Serviços com preço, clientes do bairro. É quem testa assinar pela primeira vez.' },
  { tel: '5534900000102', titular: 'Marcos Lima', negocio: 'Estilo Moda', tipo: 'produto', mei: false,
    papel: 'Loja de roupas no Empresa+ PDV mensal, pago pelo Asaas. Estoque (um item abaixo do mínimo), vendas a prazo, dois clientes atrasados e o PDV com a maquininha Mercado Pago Point (simulada) e Pix com confirmação.' },
  { tel: '5534900000103', titular: 'João Silva', negocio: 'Refrigeração Silva', tipo: 'servico', mei: false,
    papel: 'Prestador no Empresa+ PDV anual, com nota fiscal (NFS-e) configurada no provedor simulado.' },
  { tel: '5534900000104', titular: 'Beatriz Souza', negocio: 'Doceria da Bia', tipo: 'ambos', mei: true,
    papel: 'Essencial mensal que venceu há 10 dias: a conta ficou somente leitura (nada apagado) e é quem testa renovar. Chegou por indicação da Ana.' },
  { tel: '5534900000105', titular: 'Rodrigo Mendes', negocio: 'Pet Shop Amigo Fiel', tipo: 'produto', mei: false,
    papel: 'Pet shop no Empresa+ CRM: clientes com ritmo de compra (ração, antipulgas), quem está sumindo, aniversário, mercadoria que chegou, funil e campanha.' },
];

const dia = 86400000;
const soma = (hoje, n) => new Date(Date.parse(`${hoje}T12:00:00Z`) + n * dia).toISOString().slice(0, 10);

async function criaEmpresa(p, hoje) {
  const conta = { titular: p.titular, negocioNome: p.negocio, negocioTipo: p.tipo, mei: p.mei, usaPessoal: false,
    termosVersao: VERSAO_TERMOS, termosEm: new Date().toISOString() };
  const casaId = await salvaCasa(p.tel, conta);
  await iniciaTeste(casaId, hoje);
  await salvaConversa(p.tel, { passo: 'pronto', conta });
  return casaId;
}

async function vendas(casaId, lista, hoje) {
  for (const [frase, atras] of lista) {
    let r = interpreta(frase, soma(hoje, -atras));
    if (r.faltando.length) throw new Error(`semente: frase incompleta (${r.faltando.join(', ')}): ${frase}`);
    const v = await registraVenda(casaId, r, soma(hoje, -atras));
    // venda recusada (sem estoque, cliente ambíguo) deixaria a demonstração errada sem avisar
    if (v?.semEstoque || v?.ambiguo) throw new Error(`semente: venda recusada (${v.semEstoque ? `sem estoque de ${v.produto}` : 'cliente ambíguo'}): ${frase}`);
  }
}
async function gastos(casaId, lista, hoje) {
  for (const [frase, atras] of lista) await registraGasto(casaId, interpreta(frase, soma(hoje, -atras)), soma(hoje, -atras));
}
/** Deixa a conta a receber de um cliente vencida há `dias`. */
const atrasa = (casaId, cliente, dias, hoje) => consulta(
  `UPDATE movimento SET data_caixa = $3 WHERE casa_id = $1 AND tipo = 'entrada' AND situacao = 'pendente'
     AND cliente_id = (SELECT id FROM cliente WHERE casa_id = $1 AND nome = $2)`, [casaId, cliente, soma(hoje, -dias)]);

/**
 * Semeia as cinco empresas. `asaas` = o Asaas falso já no ar (paga a
 * assinatura da Estilo Moda); o fiscal usa a Focus falsa via FOCUS_* no ambiente.
 */
export async function semeia({ hoje, asaas }) {
  const ids = {};

  // ---------------------------------------------------------------- Salão da Ana
  ids.ana = await criaEmpresa(PERSONAS[0], hoje);
  for (const [nome, preco, duracao] of [['Corte feminino', 80, 60], ['Escova', 50, 45], ['Manicure', 35, 40], ['Coloração', 160, 120]]) {
    await salvaServico(ids.ana, { nome, preco, custo: null, unidade: 'servico', duracao, descricao: null, fiscal: {} });
  }
  await vendas(ids.ana, [['vendi 80 pra Juliana Alves no pix', 6], ['vendi 50 pra Carla Mendes no dinheiro', 5], ['vendi 195 pra Renata Dias no cartão', 4],
    ['vendi 35', 3], ['vendi 160 pra Juliana Alves em 2x', 2], ['vendi 85 pra Patrícia Gomes no pix', 1]], hoje);
  await gastos(ids.ana, [['paguei 120 de produtos de cabelo', 5], ['paguei 70 de luz', 2]], hoje);

  // ---------------------------------------------------------------- Estilo Moda
  ids.loja = await criaEmpresa(PERSONAS[1], hoje);
  await consulta(`UPDATE casa SET cnpj = '11222333000181', telefone = '3432104567', email = 'contato@estilomoda.exemplo',
    pix_chave = 'contato@estilomoda.exemplo', pix_cidade = 'Uberlândia', endereco = 'Av. Floriano Peixoto, 1200 - Centro' WHERE id = $1`, [ids.loja]);
  // a maquininha Point (Mercado Pago falso) e o Pix com confirmação
  const maq = await salvaMaquininha(ids.loja, { provedor: 'mercadopago', deviceId: 'MAQ-1', token: TOKEN_FALSO, pixEmail: 'contato@estilomoda.exemplo' });
  if (maq.erro) throw new Error(`semente: maquininha da Estilo Moda: ${maq.erro}`);
  // com código de barras (EAN-13 válido): é o que o leitor do PDV "bipa"
  for (const [nome, preco, custo, estoque, minimo, cb] of [['Camiseta básica', 49.9, 18, 40, 10, '7891000000014'], ['Calça jeans', 139.9, 62, 6, 8, '7891000000021'],
    ['Boné aba curva', 59.9, 21, 15, 5, '7891000000038'], ['Jaqueta corta-vento', 219.9, 98, 9, 3, '7891000000045']]) {
    await criaProduto(ids.loja, { nome, preco, custo, estoque, estoque_minimo: minimo, codigo_barras: cb });
  }
  await vendas(ids.loja, [['vendi 3 camisetas básicas pra Fernanda Rocha a 49,90 cada no pix', 28], ['vendi 1200 pra Loja do Bairro em 3x', 25], ['vendi 480', 22],
    ['vendi 2 calças jeans pro Rafael Costa no cartão a 139,90 cada', 18], ['vendi 890 pro Carlos Ribeiro pra pagar dia 10', 15], ['vendi 620 pro Restaurante Bom Prato pra pagar dia 10', 12],
    ['vendi 1 jaqueta corta-vento pra Fernanda Rocha no pix por 219,90', 9], ['vendi 350', 6], ['vendi 760 pro Salão da Rita pra pagar dia 10', 4], ['vendi 5 bonés aba curva a 59,90 cada', 2], ['vendi 270', 1]], hoje);
  await gastos(ids.loja, [['paguei 1800 de aluguel', 25], ['paguei 3200 de mercadoria para Distribuidora Norte', 20], ['paguei 240 de internet', 14],
    ['paguei 420 de marketing', 8], ['gastei 95 no material de escritório', 3]], hoje);
  await registraRecebimento(ids.loja, { cliente: 'Restaurante Bom Prato', valor: 620 });
  await registraRecebimento(ids.loja, { cliente: 'Loja do Bairro', valor: 400 });
  await atrasa(ids.loja, 'Carlos Ribeiro', 12, hoje);
  await atrasa(ids.loja, 'Salão da Rita', 3, hoje);
  // a assinatura paga, pelo caminho de verdade: contrata → paga no Asaas (falso) → aviso aplicado
  const r = await contrata(ids.loja, { plano: 'pdv', ciclo: 'mensal', hoje: soma(hoje, -12) });
  if (r.link) {
    const cobranca = [...asaas.cobrancas.values()].find((c) => c.externalReference === ids.loja && c.status === 'PENDING');
    asaas.paga(cobranca.id);
    await aplicaCobranca(asaas.cobrancas.get(cobranca.id), { hoje: soma(hoje, -12) });
  }

  // ---------------------------------------------------------------- Refrigeração Silva
  ids.silva = await criaEmpresa(PERSONAS[2], hoje);
  await consulta(`UPDATE casa SET cnpj = '11444777000161', telefone = '34999990103', email = 'orcamento@refrigeracaosilva.exemplo',
    pix_chave = '11444777000161', pix_cidade = 'Uberlândia', endereco = 'Rua Tiradentes, 45 - Martins' WHERE id = $1`, [ids.silva]);
  await definePlano(ids.silva, 'pdv', { ciclo: 'anual', hoje: soma(hoje, -40), origem: 'console' });
  for (const [nome, preco, duracao] of [['Instalação de ar split', 450, 180], ['Manutenção preventiva', 180, 90], ['Carga de gás', 250, 60]]) {
    await salvaServico(ids.silva, { nome, preco, custo: null, unidade: 'servico', duracao, descricao: null, fiscal: { codigo_nacional: '140101' } });
  }
  await consulta(`INSERT INTO cliente (casa_id, nome, documento, telefone) VALUES ($1, 'Clínica Sorriso', '11222333000181', '34988887777'),
    ($1, 'Padaria Central', '11444777000161', NULL), ($1, 'Ademar Freitas', '52998224725', '34977776666')`, [ids.silva]);
  await vendas(ids.silva, [['vendi 450 pra Clínica Sorriso no boleto pra dia 10', 35], ['vendi 180 pra Padaria Central pra pagar dia 10', 30], ['vendi 250 pro Ademar Freitas no pix', 21],
    ['vendi 900 pra Clínica Sorriso em 2x', 14], ['vendi 180 pra Padaria Central pra pagar dia 10', 7], ['vendi 450 pro Ademar Freitas no pix', 2]], hoje);
  await gastos(ids.silva, [['paguei 380 de combustível', 20], ['paguei 1250 de peças para Refrigás Distribuidora', 15], ['paguei 89 de celular', 5]], hoje);
  await atrasa(ids.silva, 'Padaria Central', 22, hoje);
  await salvaConfig(ids.silva, { razao_social: 'REFRIGERACAO SILVA LTDA', regime: 1, cnae: '4322302', inscricao_municipal: '123456', inscricao_estadual: null,
    logradouro: 'Rua Tiradentes', numero: '45', bairro: 'Martins', cep: '38400450', municipio: 'Uberlândia', uf: 'MG', codigo_municipio: '3170206',
    ambiente: 'homologacao', emite_nfe: false, emite_nfce: false, emite_nfse: true, nfse_padrao: 'nacional', servico_codigo_nacional: '140101', iss_retido: false,
    envia_email_cliente: false, emite_ao_vender: false });
  await conecta(ids.silva, { certificado: 'MIIKZgIBAzCCCiIGCSqGSIb3DQEH', senha: 'x' });

  // ---------------------------------------------------------------- Doceria da Bia
  ids.bia = await criaEmpresa(PERSONAS[3], hoje);
  await definePlano(ids.bia, 'essencial', { ciclo: 'mensal', ate: soma(hoje, -10), origem: 'console' });
  await registraIndicacao(ids.bia, await codigoDaCasa(ids.ana));
  await vendas(ids.bia, [['vendi 120 pra Luciana no pix', 14], ['vendi 45', 12], ['vendi 260 pra Festa da Marina em 2x', 11]], hoje);
  // escreveu ao bot hoje: está na janela de 24 h (a resposta sai sem modelo aprovado)
  await consulta('INSERT INTO uso (telefone, dia, mensagens) VALUES ($1, $2, 4) ON CONFLICT DO NOTHING', [PERSONAS[3].tel, hoje]);

  // ---------------------------------------------------------------- Pet Shop Amigo Fiel (CRM)
  ids.pet = await criaEmpresa(PERSONAS[4], hoje);
  await consulta(`UPDATE casa SET pix_chave = 'contato@amigofiel.exemplo', pix_cidade = 'Uberlândia' WHERE id = $1`, [ids.pet]);
  await definePlano(ids.pet, 'crm', { ciclo: 'mensal', hoje: soma(hoje, -20), origem: 'console' });
  await salvaMaquininha(ids.pet, { provedor: 'simulada' });
  for (const [nome, preco, custo, estoque, categoria] of [['Ração premium', 189.9, 120, 30, 'Alimentação'], ['Petisco natural', 24.9, 9, 60, 'Alimentação'],
    ['Areia sanitária', 39.9, 18, 25, 'Higiene'], ['Antipulgas', 89.9, 41, 20, 'Saúde animal'], ['Shampoo pet', 34.9, 12, 20, 'Higiene']]) {
    await criaProduto(ids.pet, { nome, preco, custo, estoque, estoque_minimo: 3 });
    await consulta('UPDATE produto SET categoria = $3 WHERE casa_id = $1 AND nome = $2', [ids.pet, nome, categoria]);
  }
  // cada cliente com o seu ritmo: [nome, telefone, o que leva, a cada N dias, desde (dias atrás), última (dias atrás)]
  const ritmos = [
    ['Marta Alves', '34991110001', ['1 ração premium', 189.9], 30, 180, 8],
    ['Rogério Pinto', '34991110002', ['1 antipulgas', 89.9], 30, 210, 70],
    ['Juliana Costa', '34991110003', ['4 petiscos naturais', 24.9], 14, 120, 5],
    ['Sérgio Mota', '34991110004', ['2 areias sanitárias', 39.9], 20, 160, 120],
    ['Carlos Nunes', '34991110005', ['2 rações premium', 189.9], 45, 270, 30],
    ['Helena Duarte', '34991110006', ['1 antipulgas', 89.9], 60, 300, 100],
  ];
  const frases = [];
  for (const [nome, , [itens, preco], cada, desde, ultima] of ritmos) {
    // da última compra para trás: a última cai exatamente em `ultima`
    for (let d = ultima; d <= desde; d += cada) frases.push([`vendi ${itens} pra ${nome} no pix a ${String(preco).replace('.', ',')} cada`, d]);
  }
  frases.push(['vendi 1 shampoo pet pra Paula Reis no pix a 34,90 cada', 6]);
  frases.sort((a, b) => b[1] - a[1]);
  await vendas(ids.pet, frases, hoje);
  for (const [nome, tel] of [...ritmos, ['Paula Reis', '34991110007']]) await consulta('UPDATE cliente SET telefone = $3 WHERE casa_id = $1 AND nome = $2', [ids.pet, nome, `55${tel}`]);
  // relacionamento: aniversário da Marta em 2 dias; quem aceitou ofertas; interesses
  const mmdd = soma(hoje, 2).slice(5);
  await consulta(`UPDATE cliente SET aniversario = $3, origem = 'instagram' WHERE casa_id = $1 AND nome = $2`, [ids.pet, 'Marta Alves', `1988-${mmdd}`]);
  await consulta(`UPDATE cliente SET ofertas_aceite_em = now(), ofertas_origem = 'balcão' WHERE casa_id = $1 AND nome = ANY($2)`, [ids.pet, ['Marta Alves', 'Rogério Pinto', 'Juliana Costa', 'Helena Duarte']]);
  await consulta(`UPDATE cliente SET proximo_contato = $3, proximo_passo = 'oferecer a compra de ração em quantidade' WHERE casa_id = $1 AND nome = $2`, [ids.pet, 'Carlos Nunes', hoje]);
  for (const [nome, etiqueta] of [['Marta Alves', 'gato'], ['Juliana Costa', 'cachorro grande'], ['Rogério Pinto', 'dois cães'], ['Carlos Nunes', 'canil']]) {
    await consulta(`INSERT INTO cliente_etiqueta (casa_id, cliente_id, etiqueta) SELECT $1, id, $3 FROM cliente WHERE casa_id = $1 AND nome = $2`, [ids.pet, nome, etiqueta]);
  }
  // chegou antipulgas (o Rogério e a Helena costumam levar)
  await entradaDeEstoque(ids.pet, { produto: 'Antipulgas', quantidade: 24, custoUnitario: 41, motivo: 'compra do fornecedor' });
  // o funil: um lead novo, uma negociação com cliente e uma perdida
  const titular = (await consulta(`SELECT id FROM pessoa WHERE casa_id = $1 AND papel = 'titular'`, [ids.pet])).rows[0].id;
  const carlos = (await consulta(`SELECT id FROM cliente WHERE casa_id = $1 AND nome = 'Carlos Nunes'`, [ids.pet])).rows[0].id;
  await criaOportunidade(ids.pet, { titulo: 'Banho e tosa mensal para 2 cães', contatoNome: 'Fernanda Lopes', contatoTel: '5534991110008', valor: 320, etapa: 'qualificado',
    origem: 'instagram', proximaAcao: 'mandar a tabela de preços', proximaData: hoje, responsavelId: titular }, { pessoaId: titular });
  await criaOportunidade(ids.pet, { titulo: '10 sacos de ração premium (canil)', clienteId: carlos, valor: 1700, etapa: 'negociacao',
    origem: 'balcao', proximaAcao: 'fechar o desconto por quantidade', proximaData: soma(hoje, 2), responsavelId: titular }, { pessoaId: titular });
  const perdida = await criaOportunidade(ids.pet, { titulo: 'Hotelzinho no feriado', contatoNome: 'Bruno Teixeira', contatoTel: null, valor: 450, etapa: 'contato',
    origem: 'google', proximaAcao: null, proximaData: null, responsavelId: titular }, { pessoaId: titular });
  await moveEtapa(ids.pet, perdida.id, 'perdido', { motivo: 'preco', motivoTexto: 'achou caro', pessoaId: titular });

  return ids;
}
