/**
 * Monta o documento que vai para o provedor, a partir da nota em digitação.
 * Funções puras: mesma entrada, mesmo JSON — o teste confere campo a campo.
 *
 * Entrada comum:
 *   nota:     { id, modelo, ambiente, dados }        (dados: ver notas.js)
 *   config:   a linha de fiscal_config
 *   documento: CNPJ (ou CPF, NFS-e nacional) do emitente
 *   natureza: a natureza de operação (produto)
 *   agora:    Date
 *
 * Os dados do emitente (nome, endereço, IE, regime) NÃO vão no documento de
 * produto: o provedor preenche do cadastro da empresa que ele tem, e é esse
 * cadastro que o certificado confirma. Mandar os dois é abrir espaço para
 * divergência entre eles.
 */
import { cent, digitos, dataHoraBrasil, dataBrasil, localDestino, cfopDoItem, indicadorIE, MEIOS_FISCAIS,
  textoDoRegime, simples, opcaoSimplesNacional } from './regras.js';
import { codigoIbge } from '../municipios.js';

// A SEFAZ exige estes textos em homologação (rejeição 373 / nome do destinatário)
export const NOME_HOMOLOGACAO = 'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL';
export const ITEM_HOMOLOGACAO = 'NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL';

/** Valores do item: bruto, desconto e líquido, em centavos certos. */
export function valoresDoItem(it) {
  const bruto = cent(Number(it.quantidade) * Number(it.valor_unitario));
  const desconto = cent(Math.min(bruto, Number(it.desconto ?? 0)));
  return { bruto, desconto, liquido: cent(bruto - desconto) };
}

export function totaisDaNota(dados) {
  let produtos = 0, desconto = 0;
  for (const it of dados.itens ?? []) {
    const v = valoresDoItem(it);
    produtos = cent(produtos + v.bruto);
    desconto = cent(desconto + v.desconto);
  }
  return { produtos, desconto, total: cent(produtos - desconto) };
}

const semVazios = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== ''));

function destinatarioNFe(d, ambiente) {
  const doc = digitos(d.documento);
  return semVazios({
    nome_destinatario: ambiente === 'homologacao' ? NOME_HOMOLOGACAO : d.nome,
    cnpj_destinatario: doc.length === 14 ? doc : null,
    cpf_destinatario: doc.length === 11 ? doc : null,
    inscricao_estadual_destinatario: d.ie && d.ie !== 'ISENTO' && doc.length === 14 ? digitos(d.ie) : null,
    indicador_inscricao_estadual_destinatario: indicadorIE(d),
    logradouro_destinatario: d.logradouro,
    numero_destinatario: d.numero,
    complemento_destinatario: d.complemento,
    bairro_destinatario: d.bairro,
    municipio_destinatario: d.municipio,
    codigo_municipio_destinatario: codigoIbge(d.municipio, d.uf),
    uf_destinatario: d.uf,
    cep_destinatario: digitos(d.cep),
    pais_destinatario: 'Brasil',
    telefone_destinatario: digitos(d.telefone).replace(/^55(?=\d{10,11}$)/, '') || null,
    email_destinatario: d.email,
  });
}

/** Os impostos do item, conforme o regime e a natureza. */
function impostosDoItem(natureza, config, liquido) {
  const x = { icms_situacao_tributaria: natureza.icms_situacao };
  if (!simples(config.regime) && ['00', '20', '90'].includes(natureza.icms_situacao) && natureza.icms_aliquota !== null) {
    const aliq = Number(natureza.icms_aliquota);
    Object.assign(x, { icms_modalidade_base_calculo: 3, icms_base_calculo: liquido, icms_aliquota: aliq, icms_valor: cent(liquido * aliq / 100) });
  }
  const cst = natureza.pis_cofins_situacao;
  x.pis_situacao_tributaria = cst;
  x.cofins_situacao_tributaria = cst;
  if (['01', '02'].includes(cst)) {
    const pis = Number(config.pis_aliquota ?? 0.65), cofins = Number(config.cofins_aliquota ?? 3);
    Object.assign(x, {
      pis_base_calculo: liquido, pis_aliquota_porcentual: pis, pis_valor: cent(liquido * pis / 100),
      cofins_base_calculo: liquido, cofins_aliquota_porcentual: cofins, cofins_valor: cent(liquido * cofins / 100),
    });
  }
  return x;
}

function itensDeProduto(nota, natureza, config, local) {
  return nota.dados.itens.map((it, i) => {
    const v = valoresDoItem(it);
    const un = it.unidade || 'UN';
    const gtin = it.gtin ? digitos(it.gtin) : 'SEM GTIN';
    const descricao = nota.ambiente === 'homologacao' && i === 0 && nota.modelo === 'nfce' ? ITEM_HOMOLOGACAO : it.descricao;
    return semVazios({
      numero_item: i + 1,
      codigo_produto: it.codigo || String(i + 1),
      descricao: String(descricao).slice(0, 120),
      codigo_ncm: digitos(it.ncm),
      cest: it.cest ? digitos(it.cest) : null,
      cfop: nota.modelo === 'nfce' ? cfopDoItem(natureza, 1, it.cfop) : cfopDoItem(natureza, local, it.cfop),
      unidade_comercial: un,
      quantidade_comercial: Number(it.quantidade),
      valor_unitario_comercial: Number(it.valor_unitario),
      valor_bruto: v.bruto,
      unidade_tributavel: un,
      quantidade_tributavel: Number(it.quantidade),
      valor_unitario_tributavel: Number(it.valor_unitario),
      valor_desconto: v.desconto || null,
      codigo_barras_comercial: gtin,
      codigo_barras_tributavel: gtin,
      inclui_no_total: 1,
      icms_origem: Number(it.origem ?? 0),
      ...impostosDoItem(natureza, config, v.liquido),
    });
  });
}

/** Pagamento: à vista, a prazo (com as duplicatas) ou sem pagamento (devolução). */
function pagamento(nota, natureza, total) {
  if (natureza?.finalidade === 4 || natureza?.tipo_documento === 0) {
    return { formas_pagamento: [{ forma_pagamento: '90', valor_pagamento: 0 }] };
  }
  const pg = nota.dados.pagamento ?? {};
  if (Array.isArray(pg.formas) && pg.formas.length) return { formas_pagamento: formasDoPdv(pg.formas, total) };
  const meio = MEIOS_FISCAIS[pg.meio] ?? MEIOS_FISCAIS.outros;
  const prazo = !!pg.a_prazo || (pg.parcelas?.length ?? 0) > 1;
  const forma = semVazios({
    indicador_pagamento: prazo ? 1 : 0,
    forma_pagamento: meio.codigo,
    descricao_pagamento: meio.codigo === '99' ? 'Outros' : null,
    valor_pagamento: total,
  });
  const x = { formas_pagamento: [forma] };
  const parcelas = (pg.parcelas ?? []).filter((p) => p.vencimento && Number(p.valor) > 0);
  if (nota.modelo === 'nfe' && prazo && parcelas.length) {
    Object.assign(x, {
      numero_fatura: String(pg.numero_fatura ?? '1'),
      valor_original_fatura: total,
      valor_desconto_fatura: 0,
      valor_liquido_fatura: total,
      duplicatas: parcelas.map((p, i) => ({ numero: String(i + 1).padStart(3, '0'), data_vencimento: p.vencimento, valor: cent(p.valor) })),
    });
  }
  return x;
}

// bandeira do cartão → código da SEFAZ (tBand)
export const BANDEIRA_FISCAL = { visa: '01', master: '02', amex: '03', elo: '06', hiper: '07', outra: '99' };

/**
 * Venda do PDV: uma linha por forma, com o valor líquido de cada uma (o troco
 * já saiu do dinheiro). Cartão vai como "não integrado" (a maquininha não
 * conversa com o sistema), com a bandeira e a autorização quando o operador
 * digitou. A soma fecha no total da nota — o centavo do arredondamento fica na
 * última linha.
 */
export function formasDoPdv(formas, total) {
  // Nota editada (item tirado, preço mudado): as formas da venda não somam mais
  // o total. Antes a última linha levava a diferença e podia ficar NEGATIVA
  // (a SEFAZ recusa). Agora cada forma se ajusta na proporção, e nenhuma fica
  // abaixo de zero.
  const soma = cent(formas.reduce((s, f) => s + Math.max(0, Number(f.valor) || 0), 0));
  if (!(soma > 0)) formas = [{ meio: 'outros', valor: total }];
  const fator = soma > 0 && Math.abs(soma - cent(total)) >= 0.01 ? cent(total) / soma : 1;
  let resto = cent(total);
  return formas.map((f, i) => {
    const meio = MEIOS_FISCAIS[f.meio] ?? MEIOS_FISCAIS.outros;
    const valor = i === formas.length - 1 ? Math.max(0, cent(resto)) : Math.min(Math.max(0, resto), cent(Math.max(0, Number(f.valor) || 0) * fator));
    resto = cent(resto - valor);
    const cartao = meio.codigo === '03' || meio.codigo === '04';
    return semVazios({
      indicador_pagamento: f.a_prazo ? 1 : 0,
      forma_pagamento: meio.codigo,
      descricao_pagamento: meio.codigo === '99' ? 'Outros' : null,
      valor_pagamento: valor,
      tipo_integracao: cartao ? 2 : null,
      bandeira_operadora: cartao ? (BANDEIRA_FISCAL[f.bandeira] ?? '99') : null,
      numero_autorizacao: cartao && f.autorizacao ? String(f.autorizacao).slice(0, 20) : null,
    });
  });
}

function informacoes(nota, config) {
  return [textoDoRegime(config.regime), config.informacoes_complementares, nota.dados.observacoes]
    .filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().slice(0, 2000) || null;
}

export function montaNFe({ nota, config, documento, natureza, agora = new Date() }) {
  const d = nota.dados.destinatario ?? {};
  const local = localDestino(config.uf, d.uf);
  const t = totaisDaNota(nota.dados);
  const naoContribuinte = indicadorIE(d) === 9;
  const devolucao = natureza.finalidade === 4;
  return semVazios({
    natureza_operacao: natureza.nome,
    data_emissao: dataHoraBrasil(agora),
    data_entrada_saida: dataHoraBrasil(agora),
    tipo_documento: natureza.tipo_documento,
    finalidade_emissao: natureza.finalidade,
    local_destino: local,
    consumidor_final: naoContribuinte ? 1 : 0,
    presenca_comprador: devolucao ? 0 : nota.dados.presencial === false ? 9 : 1,
    cnpj_emitente: digitos(documento),
    ...destinatarioNFe(d, nota.ambiente),
    modalidade_frete: 9,
    valor_produtos: t.produtos,
    valor_desconto: t.desconto,
    valor_total: t.total,
    items: itensDeProduto(nota, natureza, config, local),
    ...pagamento(nota, natureza, t.total),
    notas_referenciadas: nota.dados.referencia?.chave ? [{ chave_nfe: digitos(nota.dados.referencia.chave) }] : null,
    informacoes_adicionais_contribuinte: informacoes(nota, config),
  });
}

export function montaNFCe({ nota, config, documento, natureza, agora = new Date() }) {
  const d = nota.dados.destinatario ?? {};
  const doc = digitos(d.documento);
  const t = totaisDaNota(nota.dados);
  return semVazios({
    natureza_operacao: natureza?.nome ?? 'VENDA AO CONSUMIDOR',
    data_emissao: dataHoraBrasil(agora),
    cnpj_emitente: digitos(documento),
    presenca_comprador: 1,
    modalidade_frete: 9,
    local_destino: 1,
    consumidor_final: 1,
    indicador_inscricao_estadual_destinatario: doc ? 9 : null,
    // "CPF na nota": opcional na NFC-e
    cpf_destinatario: doc.length === 11 ? doc : null,
    cnpj_destinatario: doc.length === 14 ? doc : null,
    nome_destinatario: doc ? (nota.ambiente === 'homologacao' ? NOME_HOMOLOGACAO : d.nome) : null,
    valor_produtos: t.produtos,
    valor_desconto: t.desconto,
    valor_total: t.total,
    items: itensDeProduto(nota, natureza, config, 1),
    ...pagamento(nota, natureza, t.total),
    informacoes_adicionais_contribuinte: informacoes(nota, config),
  });
}

/** A descrição do serviço: a discriminação digitada, ou os itens em linhas. */
export function discriminacao(dados) {
  const s = dados.servico?.discriminacao;
  if (s) return String(s).slice(0, 1000);
  return (dados.itens ?? []).map((it) => {
    const q = Number(it.quantidade);
    return `${q !== 1 ? `${q.toLocaleString('pt-BR')} x ` : ''}${it.descricao}`;
  }).join('; ').slice(0, 1000);
}

function codigoDoServico(dados, campo) {
  return dados.itens?.map((it) => it.servico?.[campo]).find(Boolean) ?? null;
}
function aliquotaIss(dados, config) {
  const s = dados.servico?.iss_aliquota ?? dados.itens?.map((it) => it.servico?.iss_aliquota).find((x) => x !== null && x !== undefined) ?? config.iss_aliquota;
  return s === null || s === undefined || s === '' ? null : Number(s);
}

/** NFS-e no padrão nacional (DPS) — o Emissor Nacional, pelo provedor. */
export function montaNFSeNacional({ nota, config, documento, agora = new Date() }) {
  const d = nota.dados.destinatario ?? {};
  const doc = digitos(documento);
  const dd = digitos(d.documento);
  const t = totaisDaNota(nota.dados);
  const retido = !!(nota.dados.servico?.iss_retido ?? config.iss_retido);
  const aliq = aliquotaIss(nota.dados, config);
  const opcao = opcaoSimplesNacional(config.regime);
  return semVazios({
    data_emissao: dataHoraBrasil(agora),
    data_competencia: nota.dados.servico?.competencia ?? dataBrasil(agora),
    emitente_dps: 1,
    codigo_municipio_emissora: Number(config.codigo_municipio),
    cnpj_prestador: doc.length === 14 ? doc : null,
    cpf_prestador: doc.length === 11 ? doc : null,
    inscricao_municipal_prestador: config.inscricao_municipal,
    codigo_opcao_simples_nacional: opcao,
    regime_tributario_simples_nacional: opcao === 3 ? 1 : null,
    regime_especial_tributacao: 0,
    cnpj_tomador: dd.length === 14 ? dd : null,
    cpf_tomador: dd.length === 11 ? dd : null,
    razao_social_tomador: d.nome ? String(d.nome).slice(0, 150) : null,
    codigo_municipio_tomador: d.municipio && d.uf ? Number(codigoIbge(d.municipio, d.uf)) || null : null,
    cep_tomador: d.cep ? digitos(d.cep) : null,
    logradouro_tomador: d.logradouro,
    numero_tomador: d.numero,
    complemento_tomador: d.complemento,
    bairro_tomador: d.bairro,
    email_tomador: d.email,
    codigo_municipio_prestacao: String(nota.dados.servico?.municipio_prestacao ?? config.codigo_municipio),
    codigo_tributacao_nacional_iss: codigoDoServico(nota.dados, 'codigo_nacional'),
    codigo_tributacao_municipal_iss: codigoDoServico(nota.dados, 'codigo_municipal'),
    codigo_nbs: codigoDoServico(nota.dados, 'nbs'),
    descricao_servico: discriminacao(nota.dados),
    valor_servico: t.produtos,
    desconto_incondicionado: t.desconto || null,
    tributacao_iss: 1,
    tipo_retencao_iss: retido ? 2 : 1,
    // MEI recolhe o ISS no DAS: não se informa alíquota
    percentual_aliquota_relativa_municipio: opcao !== 2 && aliq !== null ? aliq : null,
    indicador_total_tributacao: 0,
  });
}

/** NFS-e no sistema da prefeitura (layout ABRASF, pelo provedor). */
export function montaNFSeMunicipal({ nota, config, documento, agora = new Date() }) {
  const d = nota.dados.destinatario ?? {};
  const dd = digitos(d.documento);
  const t = totaisDaNota(nota.dados);
  const retido = !!(nota.dados.servico?.iss_retido ?? config.iss_retido);
  const aliq = aliquotaIss(nota.dados, config);
  const regime = Number(config.regime);
  const tomadorCod = d.municipio && d.uf ? codigoIbge(d.municipio, d.uf) : null;
  return semVazios({
    data_emissao: dataHoraBrasil(agora),
    natureza_operacao: '1',
    regime_especial_tributacao: regime === 4 ? '5' : simples(regime) ? '6' : null,
    optante_simples_nacional: simples(regime),
    prestador: semVazios({ cnpj: digitos(documento), inscricao_municipal: config.inscricao_municipal, codigo_municipio: config.codigo_municipio }),
    tomador: semVazios({
      cpf: dd.length === 11 ? dd : null,
      cnpj: dd.length === 14 ? dd : null,
      razao_social: d.nome,
      email: d.email,
      telefone: digitos(d.telefone).replace(/^55(?=\d{10,11}$)/, '').slice(0, 11) || null,
      endereco: d.logradouro ? semVazios({
        logradouro: d.logradouro, numero: d.numero, complemento: d.complemento, bairro: d.bairro,
        codigo_municipio: tomadorCod, uf: d.uf, cep: digitos(d.cep),
      }) : null,
    }),
    servico: semVazios({
      valor_servicos: t.produtos,
      desconto_incondicionado: t.desconto || null,
      iss_retido: retido,
      aliquota: aliq,
      item_lista_servico: codigoDoServico(nota.dados, 'item_lista'),
      codigo_tributario_municipio: codigoDoServico(nota.dados, 'codigo_municipal'),
      codigo_cnae: config.cnae,
      codigo_nbs: codigoDoServico(nota.dados, 'nbs'),
      discriminacao: discriminacao(nota.dados),
      codigo_municipio: String(nota.dados.servico?.municipio_prestacao ?? config.codigo_municipio),
    }),
  });
}

/** O documento certo para o modelo. */
export function monta(args) {
  switch (args.nota.modelo) {
    case 'nfe': return montaNFe(args);
    case 'nfce': return montaNFCe(args);
    case 'nfsen': return montaNFSeNacional(args);
    case 'nfse': return montaNFSeMunicipal(args);
    default: throw new Error(`modelo desconhecido: ${args.nota.modelo}`);
  }
}
