/**
 * Módulo fiscal sem banco e sem rede: regras (CFOP, modelo, pendências,
 * rejeições, prazos), a montagem de cada documento campo a campo e o ZIP do
 * contador.
 */
import { inflateRawSync } from 'node:zlib';
import {
  modeloSugerido, localDestino, cfopDoItem, indicadorIE, meioFiscal, MEIOS_FISCAIS, pendencias, textoDoErro, statusDoProvedor,
  prazoDeCancelamento, validaJustificativa, validaCorrecao, itemLista, inscricaoEstadual, naturezasPadrao, validaNatureza,
  refDaNota, dataHoraBrasil, opcaoSimplesNacional, ncmValido,
} from '../src/fiscal/regras.js';
import { montaNFe, montaNFCe, montaNFSeNacional, montaNFSeMunicipal, totaisDaNota, NOME_HOMOLOGACAO, ITEM_HOMOLOGACAO, discriminacao } from '../src/fiscal/montagem.js';
import { zip, crc32 } from '../src/fiscal/zip.js';
import { codigoIbge } from '../src/municipios.js';
import { interpreta } from '../src/parser.js';
import { acessoDoPerfil, permissaoDaRota, permissaoDaIntencao } from '../src/perfis.js';
import { PLANOS, SEM_PLANO } from '../src/planos.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};

console.log('\nmunicípios: código IBGE');
confere('Uberlândia/MG = 3170206', codigoIbge('Uberlândia', 'MG') === '3170206');
confere('sem acento também acha', codigoIbge('sao paulo', 'SP') === '3550308');
confere('cidade no estado errado: null', codigoIbge('Uberlândia', 'SP') === null);

console.log('\nregras');
const cfg = { regime: 4, uf: 'MG', codigo_municipio: '3170206', logradouro: 'Rua A', numero: '10', bairro: 'Centro', cep: '38400000',
  inscricao_estadual: '0012345670011', inscricao_municipal: '12345', emite_nfe: true, emite_nfce: true, emite_nfse: true, nfse_padrao: 'nacional',
  iss_aliquota: null, iss_retido: false };
confere('só serviço → NFS-e nacional', modeloSugerido({ itens: [{ tipo: 'servico' }], destinatario: {}, config: cfg }) === 'nfsen');
confere('só serviço, prefeitura → nfse', modeloSugerido({ itens: [{ tipo: 'servico' }], destinatario: {}, config: { ...cfg, nfse_padrao: 'municipal' } }) === 'nfse');
confere('produto para CNPJ → NF-e', modeloSugerido({ itens: [{ tipo: 'produto' }], destinatario: { documento: '11222333000181' }, config: cfg }) === 'nfe');
confere('produto para consumidor no balcão → NFC-e', modeloSugerido({ itens: [{ tipo: 'produto' }], destinatario: { documento: '52998224725', uf: 'MG' }, config: cfg }) === 'nfce');
confere('produto para outro estado → NF-e', modeloSugerido({ itens: [{ tipo: 'produto' }], destinatario: { documento: '52998224725', uf: 'SP' }, config: cfg }) === 'nfe');
confere('sem NFC-e habilitada → NF-e', modeloSugerido({ itens: [{ tipo: 'produto' }], destinatario: {}, config: { ...cfg, emite_nfce: false } }) === 'nfe');
confere('local: mesmo estado 1, outro 2, exterior 3', localDestino('MG', 'MG') === 1 && localDestino('MG', 'SP') === 2 && localDestino('MG', 'EX') === 3 && localDestino('MG', null) === 1);
const nat = naturezasPadrao(4)[0];
confere('CFOP da natureza: 5102 dentro, 6102 fora, 7102 exterior', cfopDoItem(nat, 1) === '5102' && cfopDoItem(nat, 2) === '6102' && cfopDoItem(nat, 3) === '7102');
confere('CFOP do item (5405) acompanha o destino: interestadual é 6404 (6405 não existe)', cfopDoItem(nat, 1, '5405') === '5405' && cfopDoItem(nat, 2, '5405') === '6404'
  && cfopDoItem(nat, 2, '5102') === '6102');
confere('devolução usa o CFOP da natureza, não o de venda do item', cfopDoItem({ tipo_documento: 0, finalidade: 4, cfop_estadual: '1202', cfop_interestadual: '2202' }, 1, '5405') === '1202'
  && cfopDoItem({ tipo_documento: 0, finalidade: 4, cfop_estadual: '1202', cfop_interestadual: '2202' }, 2, '5102') === '2202');
confere('indIEDest: PF 9, CNPJ com IE 1, ISENTO 2, CNPJ sem IE 9',
  indicadorIE({ documento: '52998224725' }) === 9 && indicadorIE({ documento: '11222333000181', ie: '123456' }) === 1
  && indicadorIE({ documento: '11222333000181', ie: 'ISENTO' }) === 2 && indicadorIE({ documento: '11222333000181' }) === 9);
confere('meio: pix → 20 (estático), cartão → 03, fiado → 91, vazio → dinheiro',
  MEIOS_FISCAIS[meioFiscal('pix')].codigo === '20' && MEIOS_FISCAIS[meioFiscal('cartão de crédito')].codigo === '03'
  && MEIOS_FISCAIS[meioFiscal('débito')].codigo === '04' && MEIOS_FISCAIS[meioFiscal('fiado')].codigo === '91' && meioFiscal(null) === 'dinheiro');
confere('a prazo sem forma → fiado', meioFiscal(null, true) === 'fiado');
confere('item da lista: 1.07 → 01.07; 0107 → 01.07; 99.99 recusa', itemLista('1.07') === '01.07' && itemLista('0107') === '01.07' && itemLista('99.99') === null);
confere('IE: ISENTO, dígitos, inválida', inscricaoEstadual('isento') === 'ISENTO' && inscricaoEstadual('001.234.567/0011') === '0012345670011' && inscricaoEstadual('1') === undefined);
confere('NCM 00000000 não vale', !ncmValido('00000000') && ncmValido('6109.10.00'));
confere('opSimpNac: MEI 2, Simples 3, Normal 1', opcaoSimplesNacional(4) === 2 && opcaoSimplesNacional(1) === 3 && opcaoSimplesNacional(3) === 1);
confere('ref da nota: letras e números', /^ZC[0-9a-f]{32}$/.test(refDaNota('0b1c2d3e-0000-4000-8000-123456789abc')));
confere('data e hora no fuso de Brasília', dataHoraBrasil(new Date('2026-09-26T15:00:00Z')) === '2026-09-26T12:00:00-03:00');
confere('naturezas do Simples: CSOSN 102, PIS 49, uma padrão', naturezasPadrao(1).filter((n) => n.padrao).length === 1 && naturezasPadrao(1)[0].icms_situacao === '102');
confere('naturezas do regime normal: CST 00 SEM alíquota (vai para o contador)', naturezasPadrao(3)[0].icms_situacao === '00' && naturezasPadrao(3)[0].icms_aliquota === null);
const vn = validaNatureza({ nome: 'Venda', tipo_documento: '1', cfop_estadual: '1102', cfop_interestadual: '6102', icms_situacao: '102', pis_cofins_situacao: '49' }, 1);
confere('natureza de saída com CFOP de entrada é recusada', !vn.ok && vn.erros.cfop_estadual);
confere('natureza CSOSN no regime normal é recusada', !validaNatureza({ nome: 'Venda', cfop_estadual: '5102', cfop_interestadual: '6102', icms_situacao: '102', pis_cofins_situacao: '01' }, 3).ok);

console.log('\npendências');
const dest = { nome: 'Ademar Freitas', documento: '52998224725' };
const servico = { tipo: 'servico', descricao: 'Corte masculino', quantidade: 1, valor_unitario: 50, servico: { codigo_nacional: '060101' } };
let p = pendencias({ modelo: 'nfsen', config: cfg, dados: { destinatario: dest, itens: [servico], servico: { discriminacao: 'Corte' } }, documentoEmitente: '11222333000181' });
confere('NFS-e de MEI para pessoa física: nada falta', p.length === 0, JSON.stringify(p));
p = pendencias({ modelo: 'nfsen', config: cfg, dados: { destinatario: dest, itens: [{ ...servico, servico: {} }], servico: { discriminacao: 'x' } }, documentoEmitente: '11222333000181' });
confere('sem código de serviço: pede o código', p.some((x) => x.onde === 'servico' && /6 dígitos/.test(x.texto)));
p = pendencias({ modelo: 'nfsen', config: cfg, dados: { destinatario: dest, itens: [servico, { ...servico, servico: { codigo_nacional: '070101' } }], servico: { discriminacao: 'x' } }, documentoEmitente: '11222333000181' });
confere('dois códigos de serviço: explica que é uma nota por código', p.some((x) => /códigos diferentes/.test(x.texto)));
confere('autônomo com CPF emite NFS-e nacional', pendencias({ modelo: 'nfsen', config: cfg, dados: { destinatario: dest, itens: [servico], servico: { discriminacao: 'x' } }, documentoEmitente: '52998224725' }).length === 0);
confere('...mas não pelo sistema da prefeitura', pendencias({ modelo: 'nfse', config: cfg, dados: { destinatario: dest, itens: [{ ...servico, servico: { item_lista: '06.01' } }], servico: { discriminacao: 'x' } }, documentoEmitente: '52998224725' })
  .some((x) => /só emite com CNPJ/.test(x.texto)));
const produto = { tipo: 'produto', descricao: 'Camiseta', quantidade: 2, valor_unitario: 40, ncm: null, origem: 0, unidade: 'UN' };
p = pendencias({ modelo: 'nfe', config: cfg, dados: { destinatario: { nome: 'Loja X', documento: '11222333000181' }, itens: [produto, { ...produto, descricao: 'Venda' }] },
  natureza: nat, documentoEmitente: '11222333000181' });
confere('NF-e: pede NCM, endereço, CEP e cidade do cliente, e descrição que não seja "Venda"',
  p.some((x) => x.campo === 'ncm') && p.some((x) => x.campo === 'endereco') && p.some((x) => x.campo === 'cep') && p.some((x) => x.campo === 'municipio')
  && p.some((x) => x.campo === 'descricao' && /"Venda"/.test(x.texto)), JSON.stringify(p.map((x) => x.campo)));
confere('NF-e: serviço dentro da nota de produto é barrado', pendencias({ modelo: 'nfe', config: cfg, dados: { destinatario: dest, itens: [servico] }, natureza: nat, documentoEmitente: '11222333000181' })
  .some((x) => x.campo === 'tipo'));
confere('NF-e sem IE da empresa: pede', pendencias({ modelo: 'nfe', config: { ...cfg, inscricao_estadual: null }, dados: { destinatario: dest, itens: [] }, natureza: nat, documentoEmitente: '11222333000181' })
  .some((x) => x.campo === 'inscricao_estadual'));
confere('NFC-e sem cliente e abaixo de R$ 10 mil: não pede destinatário',
  !pendencias({ modelo: 'nfce', config: cfg, dados: { destinatario: {}, itens: [{ ...produto, ncm: '61091000' }], valorTotal: 80 }, natureza: nat, documentoEmitente: '11222333000181' }).length);
confere('regime normal com CST 00 sem alíquota: pendência para o contador',
  pendencias({ modelo: 'nfe', config: { ...cfg, regime: 3 }, dados: { destinatario: dest, itens: [] }, natureza: naturezasPadrao(3)[0], documentoEmitente: '11222333000181' })
    .some((x) => x.campo === 'icms_aliquota'));
confere('sem conexão: diz para concluir a configuração', pendencias({ modelo: 'nfsen', config: cfg, dados: { destinatario: dest, itens: [servico], servico: { discriminacao: 'x' } }, conectado: false, documentoEmitente: '11222333000181' })
  .some((x) => x.onde === 'conexao'));

console.log('\nmontagem: NF-e');
const agora = new Date('2026-09-26T15:00:00Z');
const cliPJ = { nome: 'Loja X Ltda', documento: '11222333000181', ie: '0987654321', email: 'compras@lojax.com.br', telefone: '5534999998888', logradouro: 'Av. Rondon Pacheco',
  numero: '1500', bairro: 'Tibery', cep: '38405142', municipio: 'São Paulo', uf: 'SP' };
const notaNFe = { modelo: 'nfe', ambiente: 'producao', dados: {
  destinatario: cliPJ,
  itens: [{ tipo: 'produto', codigo: 'CAM-P', descricao: 'Camiseta preta', quantidade: 3, valor_unitario: 49.9, desconto: 9.7, ncm: '6109.10.00', origem: 0, unidade: 'UN', gtin: null }],
  pagamento: { meio: 'boleto', a_prazo: true, parcelas: [{ vencimento: '2026-10-26', valor: 70 }, { vencimento: '2026-11-26', valor: 70 }], numero_fatura: '42' },
  observacoes: 'Pedido 77',
} };
const nfe = montaNFe({ nota: notaNFe, config: { ...cfg, regime: 1 }, documento: '11.222.333/0001-81', natureza: nat, agora });
confere('emitente só pelo CNPJ (o resto vem do cadastro do provedor)', nfe.cnpj_emitente === '11222333000181' && !('nome_emitente' in nfe));
confere('interestadual: local 2 e CFOP 6102', nfe.local_destino === 2 && nfe.items[0].cfop === '6102');
confere('contribuinte (CNPJ com IE): indIEDest 1, consumidor_final 0', nfe.indicador_inscricao_estadual_destinatario === 1 && nfe.consumidor_final === 0 && nfe.inscricao_estadual_destinatario === '0987654321');
confere('destinatário com código IBGE e telefone sem o 55', nfe.codigo_municipio_destinatario === '3550308' && nfe.telefone_destinatario === '34999998888');
confere('item: NCM só dígitos, SEM GTIN, bruto e desconto certos', nfe.items[0].codigo_ncm === '61091000' && nfe.items[0].codigo_barras_comercial === 'SEM GTIN'
  && nfe.items[0].valor_bruto === 149.7 && nfe.items[0].valor_desconto === 9.7);
confere('totais: produtos 149,70 − 9,70 = 140,00', nfe.valor_produtos === 149.7 && nfe.valor_desconto === 9.7 && nfe.valor_total === 140);
confere('Simples: CSOSN 102 e PIS/COFINS 49, sem base de ICMS', nfe.items[0].icms_situacao_tributaria === '102' && nfe.items[0].pis_situacao_tributaria === '49' && !('icms_base_calculo' in nfe.items[0]));
confere('a prazo: indicador 1, boleto 15 e duplicatas 001/002', nfe.formas_pagamento[0].indicador_pagamento === 1 && nfe.formas_pagamento[0].forma_pagamento === '15'
  && nfe.duplicatas.length === 2 && nfe.duplicatas[0].numero === '001' && nfe.valor_liquido_fatura === 140);
confere('informações complementares: texto do Simples + observação', /OPTANTE PELO SIMPLES NACIONAL/.test(nfe.informacoes_adicionais_contribuinte) && /Pedido 77/.test(nfe.informacoes_adicionais_contribuinte));
const homolog = montaNFe({ nota: { ...notaNFe, ambiente: 'homologacao' }, config: cfg, documento: '11222333000181', natureza: nat, agora });
confere('homologação: nome do destinatário exigido pela SEFAZ', homolog.nome_destinatario === NOME_HOMOLOGACAO);
confere('MEI: texto do MEI', /MICROEMPREENDEDOR INDIVIDUAL/.test(homolog.informacoes_adicionais_contribuinte));
const normal = montaNFe({ nota: notaNFe, config: { ...cfg, regime: 3, pis_aliquota: 0.65, cofins_aliquota: 3 }, documento: '11222333000181',
  natureza: { ...naturezasPadrao(3)[0], icms_aliquota: 18 }, agora });
const it = normal.items[0];
confere('regime normal: ICMS 18% sobre o líquido (140 → 25,20)', it.icms_situacao_tributaria === '00' && it.icms_base_calculo === 140 && it.icms_valor === 25.2);
confere('regime normal: PIS 0,65% e COFINS 3% (0,91 e 4,20)', it.pis_valor === 0.91 && it.cofins_valor === 4.2 && it.pis_situacao_tributaria === '01');
const dev = montaNFe({ nota: { ...notaNFe, dados: { ...notaNFe.dados, referencia: { chave: 'NFe31260912345678000199550010000001011000000001' } } }, config: cfg, documento: '11222333000181',
  natureza: naturezasPadrao(4)[3], agora });
confere('devolução: finalidade 4, entrada, CFOP 2202, referência e "sem pagamento"', dev.finalidade_emissao === 4 && dev.tipo_documento === 0 && dev.items[0].cfop === '2202'
  && dev.notas_referenciadas[0].chave_nfe === '31260912345678000199550010000001011000000001' && dev.formas_pagamento[0].forma_pagamento === '90' && dev.presenca_comprador === 0);

console.log('\nmontagem: NFC-e');
const nfce = montaNFCe({ nota: { modelo: 'nfce', ambiente: 'homologacao', dados: { destinatario: {}, itens: [{ ...notaNFe.dados.itens[0], desconto: 0 }], pagamento: { meio: 'pix' } } },
  config: cfg, documento: '11222333000181', natureza: nat, agora });
confere('NFC-e: consumidor final, presencial, CFOP 5102 e Pix 20', nfce.consumidor_final === 1 && nfce.presenca_comprador === 1 && nfce.items[0].cfop === '5102'
  && nfce.formas_pagamento[0].forma_pagamento === '20');
confere('NFC-e em homologação: 1º item com o texto exigido (rejeição 373)', nfce.items[0].descricao === ITEM_HOMOLOGACAO);
confere('NFC-e sem CPF: sem destinatário', !('cpf_destinatario' in nfce) && !('nome_destinatario' in nfce));

console.log('\nmontagem: NFS-e');
const notaServ = { modelo: 'nfsen', ambiente: 'producao', dados: {
  destinatario: { nome: 'Ademar Freitas', documento: '529.982.247-25', email: 'ademar@email.com' },
  itens: [{ ...servico, quantidade: 2, valor_unitario: 45, desconto: 10 }, { ...servico, descricao: 'Barba', quantidade: 1, valor_unitario: 30 }],
  servico: { discriminacao: null, iss_retido: false, competencia: '2026-09-25' },
} };
const dps = montaNFSeNacional({ nota: notaServ, config: cfg, documento: '11222333000181', agora });
confere('DPS: MEI (opSimpNac 2), sem alíquota, sem regime de apuração', dps.codigo_opcao_simples_nacional === 2 && !('percentual_aliquota_relativa_municipio' in dps) && !('regime_tributario_simples_nacional' in dps));
confere('DPS: tomador CPF, prestação no município da empresa, código nacional', dps.cpf_tomador === '52998224725' && dps.codigo_municipio_prestacao === '3170206'
  && dps.codigo_tributacao_nacional_iss === '060101' && dps.codigo_municipio_emissora === 3170206);
confere('DPS: valor 120, desconto incondicionado 10, competência da venda', dps.valor_servico === 120 && dps.desconto_incondicionado === 10 && dps.data_competencia === '2026-09-25');
confere('DPS: descrição dos itens quando não há discriminação', dps.descricao_servico === '2 x Corte masculino; Barba');
confere('DPS: ISS não retido (1), tributável (1)', dps.tipo_retencao_iss === 1 && dps.tributacao_iss === 1);
const dpsSN = montaNFSeNacional({ nota: { ...notaServ, dados: { ...notaServ.dados, servico: { iss_retido: true } } }, config: { ...cfg, regime: 1, iss_aliquota: 2.5 }, documento: '52998224725', agora });
confere('DPS de ME/EPP: opSimpNac 3, regime de apuração 1, alíquota 2,5 e retido (2)', dpsSN.codigo_opcao_simples_nacional === 3 && dpsSN.regime_tributario_simples_nacional === 1
  && dpsSN.percentual_aliquota_relativa_municipio === 2.5 && dpsSN.tipo_retencao_iss === 2);
confere('DPS de autônomo: cpf_prestador', dpsSN.cpf_prestador === '52998224725' && !('cnpj_prestador' in dpsSN));
const rps = montaNFSeMunicipal({ nota: { ...notaServ, modelo: 'nfse', dados: { ...notaServ.dados, itens: notaServ.dados.itens.map((x) => ({ ...x, servico: { item_lista: '06.01' } })) } },
  config: { ...cfg, regime: 1, iss_aliquota: 3, cnae: '9602501' }, documento: '11222333000181', agora });
confere('prefeitura: optante, regime especial 6 (ME/EPP), prestador com IM', rps.optante_simples_nacional === true && rps.regime_especial_tributacao === '6' && rps.prestador.inscricao_municipal === '12345');
confere('prefeitura: serviço com item 06.01, alíquota 3 e CNAE', rps.servico.item_lista_servico === '06.01' && rps.servico.aliquota === 3 && rps.servico.codigo_cnae === '9602501' && rps.servico.valor_servicos === 120);
confere('prefeitura: tomador CPF', rps.tomador.cpf === '52998224725');
confere('totais da nota', totaisDaNota(notaServ.dados).total === 110);
confere('discriminação digitada tem preferência', discriminacao({ servico: { discriminacao: 'Serviços de setembro' }, itens: [] }) === 'Serviços de setembro');

console.log('\nretorno do provedor');
confere('status: autorizado → autorizada, erro_autorizacao → rejeitada', statusDoProvedor('autorizado') === 'autorizada' && statusDoProvedor('erro_autorizacao') === 'rejeitada' && statusDoProvedor('xyz') === null);
let e = textoDoErro({ status_sefaz: '778', mensagem_sefaz: 'Rejeição: Informado NCM inexistente' });
confere('rejeição 778: explica o NCM em português, com o original', /NCM de algum item não existe/.test(e.texto) && /778/.test(e.original));
e = textoDoErro({ erros: [{ codigo: 'E0014', mensagem: 'Conjunto de Série, Número... DPS enviada anteriormente.' }] });
confere('NFS-e E0014: nota já existe', /Atualize a situação/.test(e.texto));
confere('erro desconhecido: texto genérico + original', textoDoErro({ mensagem: 'algo estranho' }).original === 'algo estranho');
confere('justificativa: mínimo 15', validaJustificativa('curta').erro && validaJustificativa('Nota emitida com valor errado').texto);
confere('carta de correção: mínimo 15', validaCorrecao('abc').erro && validaCorrecao('Onde se lê Centro, leia-se Jardim').texto);
const autorizadaHa = (min, modelo) => ({ status: 'autorizada', modelo, emitida_em: new Date(agora - min * 60000).toISOString() });
confere('NFC-e: cancela até 30 min; depois, não', prazoDeCancelamento(autorizadaHa(20, 'nfce'), agora).pode && !prazoDeCancelamento(autorizadaHa(40, 'nfce'), agora).pode);
confere('NF-e depois de 24 h: tenta, com aviso', prazoDeCancelamento(autorizadaHa(25 * 60, 'nfe'), agora).aviso);
confere('nota não autorizada não cancela', !prazoDeCancelamento({ status: 'rascunho', modelo: 'nfe' }, agora).pode);

console.log('\nZIP do contador');
const z = zip([{ nome: 'NFe/1.xml', dados: '<nfe>ç</nfe>' }, { nome: 'resumo.csv', dados: 'a;b\r\n' }], new Date('2026-09-26T12:00:00'));
const fim = z.length - 22;
confere('assinatura do fim do diretório e 2 arquivos', z.readUInt32LE(fim) === 0x06054b50 && z.readUInt16LE(fim + 10) === 2);
const tamNome = z.readUInt16LE(26), tamComp = z.readUInt32LE(18);
const dado = inflateRawSync(z.subarray(30 + tamNome, 30 + tamNome + tamComp));
confere('o 1º arquivo descomprime igual e o CRC confere', dado.toString('utf8') === '<nfe>ç</nfe>' && z.readUInt32LE(14) === crc32(Buffer.from('<nfe>ç</nfe>')));
confere('CRC32 conhecido ("123456789" = CBF43926)', crc32(Buffer.from('123456789')) === 0xCBF43926);

console.log('\nWhatsApp, perfis e planos');
confere('"emitir nota da venda 12"', (() => { const r = interpreta('emitir nota da venda 12'); return r.intencao === 'nota_fiscal' && r.acao === 'emitir' && r.venda === 12; })());
confere('"notas do mês"', interpreta('notas do mês').acao === 'lista');
confere('"vendi 12 camisetas" continua venda', interpreta('vendi 12 camisetas').intencao === 'venda');
const dono = acessoDoPerfil({ titular: true }), gerente = acessoDoPerfil({ cargo: 'gerente' }), escr = acessoDoPerfil({ cargo: 'escritorio' }), vend = acessoDoPerfil({ cargo: 'vendedor' });
confere('proprietário configura; gerente emite mas não configura', dono.pode('fiscal.configurar') && gerente.pode('fiscal.emitir') && !gerente.pode('fiscal.configurar'));
confere('escritório emite; vendedor não vê notas', escr.pode('fiscal.emitir') && !vend.pode('fiscal.ver') && !vend.abas.includes('fiscal'));
confere('rotas: configurar/conectar = configurar; emitir = emitir; ver = ver',
  permissaoDaRota('POST', '/fiscal/conectar') === 'fiscal.configurar' && permissaoDaRota('GET', '/fiscal/configurar') === 'fiscal.configurar'
  && permissaoDaRota('POST', '/fiscal/notas/0b1c2d3e-0000-4000-8000-123456789abc/cancelar') === 'fiscal.emitir'
  && permissaoDaRota('GET', '/fiscal/notas/0b1c2d3e-0000-4000-8000-123456789abc/xml') === 'fiscal.ver'
  && permissaoDaRota('POST', '/fiscal/venda/0b1c2d3e-0000-4000-8000-123456789abc') === 'fiscal.emitir'
  && permissaoDaRota('GET', '/fiscal') === 'fiscal.ver');
confere('WhatsApp: listar = ver; emitir = emitir', permissaoDaIntencao({ intencao: 'nota_fiscal', acao: 'lista' }) === 'fiscal.ver' && permissaoDaIntencao({ intencao: 'nota_fiscal', acao: 'emitir' }) === 'fiscal.emitir');
confere('notas por plano: Essencial 0, Empresa+ 300, PDV e CRM 1000; sem plano, 0', PLANOS.essencial.limites.notas === 0 && PLANOS.empresa.limites.notas === 300
  && PLANOS.pdv.limites.notas === 1000 && PLANOS.crm.limites.notas === 1000 && SEM_PLANO.limites.notas === 0);
confere('notas fiscais a partir do Empresa+ (o Essencial não tem)', !PLANOS.essencial.recursos.has('fiscal') && ['empresa', 'pdv', 'crm'].every((k) => PLANOS[k].recursos.has('fiscal')));

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
