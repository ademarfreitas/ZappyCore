/**
 * Regras fiscais — funções puras, sem banco e sem rede.
 *
 * Aqui mora o conhecimento fiscal que o sistema aplica ANTES de mandar a nota:
 * que modelo usar, que CFOP, que situação tributária, o que falta preencher e
 * o que a rejeição da SEFAZ quer dizer em português. Tudo o que der para
 * barrar aqui não vira rejeição lá — rejeição custa tempo do cliente e, em
 * alguns estados, número de nota.
 *
 * O que NÃO está aqui, de propósito: cálculo de ICMS-ST, DIFAL, FCP e
 * benefícios fiscais por UF. São específicos demais para regra genérica e
 * errados custam multa. Quem precisa (regime normal com ST) configura a
 * natureza de operação com o contador — a pendência diz isso.
 */
import { codigoIbge } from '../municipios.js';

export const MODELOS = {
  nfe: { nome: 'NF-e', longo: 'Nota fiscal de produto (NF-e, modelo 55)', produto: true },
  nfce: { nome: 'NFC-e', longo: 'Nota fiscal de consumidor (NFC-e, modelo 65)', produto: true },
  nfsen: { nome: 'NFS-e', longo: 'Nota fiscal de serviço (NFS-e, padrão nacional)', servico: true },
  nfse: { nome: 'NFS-e', longo: 'Nota fiscal de serviço (NFS-e, sistema da prefeitura)', servico: true },
};

export const REGIMES = {
  1: 'Simples Nacional',
  2: 'Simples Nacional — excesso de sublimite',
  3: 'Regime Normal (Lucro Presumido ou Real)',
  4: 'MEI (Microempreendedor Individual)',
};
export const simples = (regime) => [1, 2, 4].includes(Number(regime));

export const ORIGENS = {
  0: 'Nacional',
  1: 'Estrangeira — importação direta',
  2: 'Estrangeira — comprada no mercado interno',
  3: 'Nacional, com mais de 40% de conteúdo estrangeiro',
  4: 'Nacional, processo produtivo básico',
  5: 'Nacional, com até 40% de conteúdo estrangeiro',
  6: 'Estrangeira — importação direta, sem similar nacional',
  7: 'Estrangeira — mercado interno, sem similar nacional',
  8: 'Nacional, com mais de 70% de conteúdo estrangeiro',
};

export const UNIDADES = ['UN', 'KG', 'G', 'L', 'ML', 'M', 'M2', 'M3', 'CX', 'PC', 'PAR', 'DZ', 'KIT', 'FD', 'SC', 'RL', 'TON'];

export const STATUS = {
  rascunho: { rotulo: 'Em digitação', selo: 'neutro' },
  processando: { rotulo: 'Processando', selo: 'med' },
  autorizada: { rotulo: 'Autorizada', selo: 'bom' },
  rejeitada: { rotulo: 'Rejeitada', selo: 'alto' },
  cancelada: { rotulo: 'Cancelada', selo: 'neutro' },
  denegada: { rotulo: 'Denegada', selo: 'alto' },
  descartada: { rotulo: 'Descartada', selo: 'neutro' },
};

// ------------------------------------------------------------ formatos

export const digitos = (v) => String(v ?? '').replace(/\D/g, '');
const cent = (v) => Math.round(Number(v) * 100) / 100;

export function ncmValido(v) { return /^[0-9]{8}$/.test(digitos(v)) && digitos(v) !== '00000000'; }
export function cestValido(v) { return /^[0-9]{7}$/.test(digitos(v)); }
export function cfopValido(v) { return /^[1235-7][0-9]{3}$/.test(String(v ?? '')); }
export function cepValido(v) { return /^[0-9]{8}$/.test(digitos(v)) && digitos(v) !== '00000000'; }
export function cnaeValido(v) { return /^[0-9]{7}$/.test(digitos(v)); }
export function codigoNacionalValido(v) { return /^[0-9]{6}$/.test(digitos(v)); }
export function nbsValido(v) { return /^[0-9]{9}$/.test(digitos(v)); }
export function gtinValido(v) { return /^([0-9]{8}|[0-9]{12,14})$/.test(digitos(v)); }

/** "1.07", "0107", "01.07" → "01.07" (item da lista da LC 116). null se não fechar. */
export function itemLista(v) {
  const t = String(v ?? '').trim();
  if (!t) return null;
  let m = t.match(/^(\d{1,2})[.,](\d{2})$/);
  if (!m) m = t.match(/^(\d{2})(\d{2})$/);
  if (!m) return null;
  const a = Number(m[1]);
  return a >= 1 && a <= 40 ? `${String(a).padStart(2, '0')}.${m[2]}` : null;
}

/** Inscrição estadual: dígitos (2 a 14) ou ISENTO. O dígito verificador por UF fica com a SEFAZ. */
export function inscricaoEstadual(v) {
  const t = String(v ?? '').trim().toUpperCase();
  if (!t) return null;
  if (/^ISENT[OA]$/.test(t)) return 'ISENTO';
  const d = digitos(t);
  return d.length >= 2 && d.length <= 14 ? d : undefined;
}

/**
 * Indicador da IE do destinatário (indIEDest): 1 contribuinte, 2 isento,
 * 9 não contribuinte. Pessoa física e CNPJ sem IE são "9" — é o erro mais
 * comum de quem vende para empresa pequena (rejeição 232/233).
 */
export function indicadorIE(destinatario) {
  const ie = String(destinatario?.ie ?? '').toUpperCase();
  if (!ie) return 9;
  if (ie === 'ISENTO') return 2;
  return digitos(destinatario?.documento).length === 14 ? 1 : 9;
}

/** Data e hora no formato da nota, no horário de Brasília (sem horário de verão desde 2019). */
export function dataHoraBrasil(agora = new Date()) {
  const b = new Date(agora.getTime() - 3 * 3600000);
  return `${b.toISOString().slice(0, 19)}-03:00`;
}
export const dataBrasil = (agora = new Date()) => dataHoraBrasil(agora).slice(0, 10);

/** A referência no provedor: letras e números, única. */
export const refDaNota = (id) => `ZC${String(id).replace(/-/g, '')}`;

// ------------------------------------------------------------ naturezas

/**
 * As naturezas que toda empresa ganha ao ligar o fiscal, conforme o regime.
 * Simples/MEI: CSOSN (sem destaque de ICMS); Regime Normal: CST, e a alíquota
 * do ICMS fica em branco de propósito — ela depende do estado e do produto,
 * e chute aqui é imposto errado. A pendência pede para preencher.
 */
export function naturezasPadrao(regime) {
  if (simples(regime)) {
    return [
      { nome: 'Venda de mercadoria', finalidade: 1, tipo_documento: 1, cfop_estadual: '5102', cfop_interestadual: '6102', icms_situacao: '102', pis_cofins_situacao: '49', padrao: true },
      { nome: 'Venda de produção própria', finalidade: 1, tipo_documento: 1, cfop_estadual: '5101', cfop_interestadual: '6101', icms_situacao: '102', pis_cofins_situacao: '49', padrao: false },
      { nome: 'Venda de mercadoria com ST', finalidade: 1, tipo_documento: 1, cfop_estadual: '5405', cfop_interestadual: '6404', icms_situacao: '500', pis_cofins_situacao: '49', padrao: false },
      { nome: 'Devolução de venda', finalidade: 4, tipo_documento: 0, cfop_estadual: '1202', cfop_interestadual: '2202', icms_situacao: '900', pis_cofins_situacao: '98', padrao: false },
    ];
  }
  return [
    { nome: 'Venda de mercadoria', finalidade: 1, tipo_documento: 1, cfop_estadual: '5102', cfop_interestadual: '6102', icms_situacao: '00', icms_aliquota: null, pis_cofins_situacao: '01', padrao: true },
    { nome: 'Venda de produção própria', finalidade: 1, tipo_documento: 1, cfop_estadual: '5101', cfop_interestadual: '6101', icms_situacao: '00', icms_aliquota: null, pis_cofins_situacao: '01', padrao: false },
    { nome: 'Venda de mercadoria com ST', finalidade: 1, tipo_documento: 1, cfop_estadual: '5405', cfop_interestadual: '6404', icms_situacao: '60', pis_cofins_situacao: '01', padrao: false },
    { nome: 'Devolução de venda', finalidade: 4, tipo_documento: 0, cfop_estadual: '1202', cfop_interestadual: '2202', icms_situacao: '00', icms_aliquota: null, pis_cofins_situacao: '98', padrao: false },
  ];
}

/** CSOSN e CST aceitos, com o que cada um quer dizer (para o select da natureza). */
export const SITUACOES_ICMS = {
  simples: {
    101: 'Tributada, com permissão de crédito', 102: 'Tributada, sem permissão de crédito', 103: 'Isenta para a faixa de receita',
    300: 'Imune', 400: 'Não tributada', 500: 'ICMS já cobrado por substituição tributária', 900: 'Outras',
  },
  normal: {
    '00': 'Tributada integralmente', 20: 'Com redução de base de cálculo', 40: 'Isenta', 41: 'Não tributada', 50: 'Suspensão',
    51: 'Diferimento', 60: 'ICMS já cobrado por substituição tributária', 90: 'Outras',
  },
};
export const SITUACOES_PIS_COFINS = {
  '01': 'Tributável, alíquota básica', '04': 'Monofásica, revenda a alíquota zero', '06': 'Alíquota zero', '07': 'Isenta',
  '08': 'Sem incidência', '49': 'Outras operações de saída', '98': 'Outras operações de entrada', '99': 'Outras operações',
};

/** Validação da natureza (formulário e importação de padrão). */
export function validaNatureza(e, regime) {
  const erros = {};
  const nome = String(e.nome ?? '').replace(/\s+/g, ' ').trim();
  if (nome.length < 3 || nome.length > 60) erros.nome = 'Nome de 3 a 60 letras. Ex.: Venda de mercadoria.';
  const finalidade = Number(e.finalidade ?? 1);
  if (![1, 2, 3, 4].includes(finalidade)) erros.finalidade = 'Escolha a finalidade.';
  const tipo = Number(e.tipo_documento ?? 1);
  if (![0, 1].includes(tipo)) erros.tipo_documento = 'Escolha entrada ou saída.';
  const est = digitos(e.cfop_estadual), inter = digitos(e.cfop_interestadual);
  const prim = tipo === 1 ? ['5', '6'] : ['1', '2'];
  if (!cfopValido(est) || est[0] !== prim[0]) erros.cfop_estadual = `CFOP de 4 dígitos começando com ${prim[0]} (${tipo === 1 ? 'saída' : 'entrada'} dentro do estado).`;
  if (!cfopValido(inter) || inter[0] !== prim[1]) erros.cfop_interestadual = `CFOP de 4 dígitos começando com ${prim[1]} (${tipo === 1 ? 'saída' : 'entrada'} para outro estado).`;
  const lista = simples(regime) ? SITUACOES_ICMS.simples : SITUACOES_ICMS.normal;
  const icms = String(e.icms_situacao ?? '').trim();
  if (!Object.keys(lista).map(String).includes(icms)) erros.icms_situacao = simples(regime) ? 'Escolha o CSOSN.' : 'Escolha o CST do ICMS.';
  const pis = String(e.pis_cofins_situacao ?? '').trim();
  if (!SITUACOES_PIS_COFINS[pis]) erros.pis_cofins_situacao = 'Escolha a situação de PIS e COFINS.';
  let aliq = null;
  const bruto = String(e.icms_aliquota ?? '').replace(',', '.').trim();
  if (bruto) {
    aliq = Number(bruto);
    if (!Number.isFinite(aliq) || aliq < 0 || aliq > 40) erros.icms_aliquota = 'Alíquota entre 0 e 40%.';
  }
  if (Object.keys(erros).length) return { ok: false, erros };
  return { ok: true, dados: { nome, finalidade, tipo_documento: tipo, cfop_estadual: est, cfop_interestadual: inter, icms_situacao: icms, icms_aliquota: aliq, pis_cofins_situacao: pis } };
}

// ------------------------------------------------------------ decisões

/** Dentro do estado, para outro estado ou para fora do país. */
export function localDestino(ufEmitente, ufDestino) {
  if (!ufDestino || ufDestino === ufEmitente) return 1;
  return ufDestino === 'EX' ? 3 : 2;
}

/** O CFOP do item: o do produto, se tiver; senão o da natureza, conforme o destino. */
// interestadual que não é "primeiro dígito + 1" (5405 → 6405 não existe)
const CFOP_INTERESTADUAL = { 5405: '6404' };

export function cfopDoItem(natureza, local, cfopDoProduto = null) {
  // o CFOP do produto é de VENDA (saída interna): numa devolução ou entrada (tipo 0) ou
  // em nota que não é normal (finalidade ≠ 1), quem manda é a natureza
  const venda = Number(natureza.tipo_documento ?? 1) === 1 && Number(natureza.finalidade ?? 1) === 1;
  if (venda && cfopDoProduto && cfopValido(cfopDoProduto) && String(cfopDoProduto)[0] === '5') {
    const d = String(cfopDoProduto);
    if (local === 1) return d;
    if (local === 2 && CFOP_INTERESTADUAL[d]) return CFOP_INTERESTADUAL[d];
    // o do produto vem como saída interna; o destino decide o primeiro dígito
    if (local === 2 || (local === 3 && !CFOP_INTERESTADUAL[d])) return String(Number(d[0]) + local - 1) + d.slice(1);
  }
  if (local === 1) return natureza.cfop_estadual;
  if (local === 2) return natureza.cfop_interestadual;
  return String(Number(natureza.cfop_interestadual[0]) + 1) + natureza.cfop_interestadual.slice(1);
}

/**
 * Que nota esta venda pede. Só serviço → NFS-e. Mercadoria → NF-e quando o
 * comprador é empresa (CNPJ ou IE), é de outro estado ou quando a empresa não
 * emite NFC-e; NFC-e para o consumidor final no balcão.
 */
export function modeloSugerido({ itens, destinatario, config }) {
  const temServico = itens.some((i) => i.tipo === 'servico');
  const temProduto = itens.some((i) => i.tipo !== 'servico');
  const servico = config?.nfse_padrao === 'municipal' ? 'nfse' : 'nfsen';
  if (temServico && !temProduto) return servico;
  const doc = digitos(destinatario?.documento);
  const empresa = doc.length === 14 || !!destinatario?.ie;
  const fora = destinatario?.uf && config?.uf && destinatario.uf !== config.uf;
  if (config?.emite_nfce && !config?.emite_nfe) return 'nfce';
  if (!empresa && !fora && config?.emite_nfce) return 'nfce';
  return 'nfe';
}

/** O meio de pagamento da venda → tPag da nota. Pix do QR Code da fatura é estático (20). */
export const MEIOS_FISCAIS = {
  dinheiro: { codigo: '01', rotulo: 'Dinheiro' },
  cartao_credito: { codigo: '03', rotulo: 'Cartão de crédito' },
  cartao_debito: { codigo: '04', rotulo: 'Cartão de débito' },
  boleto: { codigo: '15', rotulo: 'Boleto' },
  deposito: { codigo: '16', rotulo: 'Depósito bancário' },
  pix: { codigo: '20', rotulo: 'Pix' },
  transferencia: { codigo: '18', rotulo: 'Transferência' },
  fiado: { codigo: '91', rotulo: 'Pagamento posterior (fiado)' },
  credito_loja: { codigo: '05', rotulo: 'Crédito loja (vale-troca)' },
  outros: { codigo: '99', rotulo: 'Outros' },
};

/** O que a venda gravou em forma_pagamento ("pix", "cartão", "fiado"…) → chave de MEIOS_FISCAIS. */
export function meioFiscal(formaDaVenda, aPrazo = false) {
  const t = String(formaDaVenda ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (/pix/.test(t)) return 'pix';
  if (/debito/.test(t)) return 'cartao_debito';
  if (/credito|cartao/.test(t)) return 'cartao_credito';
  if (/boleto/.test(t)) return 'boleto';
  if (/dinheiro|especie/.test(t)) return 'dinheiro';
  if (/transfer|ted|doc\b/.test(t)) return 'transferencia';
  if (/deposito/.test(t)) return 'deposito';
  if (/fiado|prazo|parcel/.test(t) || aPrazo) return 'fiado';
  return t ? 'outros' : 'dinheiro';
}

/** Texto padrão de informações complementares, por regime (LC 123/2006, art. 23). */
export function textoDoRegime(regime) {
  if (Number(regime) === 4) return 'DOCUMENTO EMITIDO POR MICROEMPREENDEDOR INDIVIDUAL (MEI) OPTANTE PELO SIMPLES NACIONAL. NAO GERA DIREITO A CREDITO FISCAL DE IPI.';
  if (simples(regime)) return 'DOCUMENTO EMITIDO POR ME OU EPP OPTANTE PELO SIMPLES NACIONAL. NAO GERA DIREITO A CREDITO FISCAL DE IPI.';
  return '';
}

/** Situação perante o Simples na NFS-e nacional (opSimpNac): 1 não optante, 2 MEI, 3 ME/EPP. */
export const opcaoSimplesNacional = (regime) => (Number(regime) === 4 ? 2 : simples(regime) ? 3 : 1);

// ------------------------------------------------------------ pendências

/**
 * O que falta para a nota passar — TUDO de uma vez, com onde corrigir.
 * `onde`: empresa | destinatario | item | natureza | servico | conexao.
 * É a lista que a tela mostra no topo da nota em digitação e que o WhatsApp
 * resume. Cada texto diz o que é e como resolver, nunca só o nome do campo.
 */
export function pendencias({ modelo, config, dados, natureza = null, conectado = true, documentoEmitente = null }) {
  const p = [];
  const add = (onde, campo, texto, item = null) => p.push({ onde, campo, texto, item });
  const doc = digitos(documentoEmitente);
  const produto = MODELOS[modelo]?.produto;

  if (!conectado) add('conexao', 'token', 'A empresa ainda não está conectada ao emissor de notas. Conclua a configuração fiscal.');
  if (!config?.regime) add('empresa', 'regime', 'Informe o regime tributário da empresa (MEI, Simples Nacional ou Regime Normal).');
  if (!config?.codigo_municipio) add('empresa', 'municipio', 'Informe a cidade e o estado da empresa.');
  if (!config?.logradouro || !config?.numero || !config?.bairro || !cepValido(config?.cep)) {
    add('empresa', 'endereco', 'Complete o endereço da empresa: rua, número, bairro e CEP.');
  }
  if (produto) {
    if (doc.length !== 14) add('empresa', 'cnpj', 'Nota de produto precisa do CNPJ da empresa (em Minha Empresa).');
    if (!config?.inscricao_estadual) add('empresa', 'inscricao_estadual', 'Nota de produto precisa da inscrição estadual da empresa (ou ISENTO, se for o caso).');
  } else {
    if (doc.length !== 14 && doc.length !== 11) add('empresa', 'cnpj', 'Informe o CNPJ da empresa (ou o CPF, para autônomo) em Minha Empresa.');
    if (modelo === 'nfse' && doc.length !== 14) add('empresa', 'cnpj', 'O sistema da prefeitura só emite com CNPJ. Autônomo com CPF emite pelo padrão nacional.');
    if (modelo === 'nfse' && !config?.inscricao_municipal) add('empresa', 'inscricao_municipal', 'Informe a inscrição municipal da empresa.');
  }

  const d = dados?.destinatario ?? {};
  const dd = digitos(d.documento);
  const precisaDestinatario = modelo !== 'nfce' || dd || Number(dados?.valorTotal ?? 0) >= 10000;
  if (precisaDestinatario) {
    if (!d.nome) add('destinatario', 'nome', 'Informe o nome do cliente.');
    if (dd.length !== 11 && dd.length !== 14) add('destinatario', 'documento', modelo === 'nfce' ? 'CPF do consumidor inválido.' : 'Informe o CPF ou CNPJ do cliente.');
    const precisaEndereco = modelo === 'nfe' || (modelo !== 'nfce' && dd.length === 14);
    if (precisaEndereco) {
      if (!d.logradouro || !d.numero || !d.bairro) add('destinatario', 'endereco', 'Complete o endereço do cliente: rua, número e bairro.');
      if (!cepValido(d.cep)) add('destinatario', 'cep', 'Informe o CEP do cliente.');
      if (!d.uf || !d.municipio || !codigoIbge(d.municipio, d.uf)) add('destinatario', 'municipio', 'Informe a cidade e o estado do cliente (da lista do IBGE).');
    }
    if (modelo === 'nfe' && d.ie && d.ie !== 'ISENTO' && dd.length !== 14) add('destinatario', 'ie', 'Inscrição estadual só vale para cliente com CNPJ.');
  }

  const itens = dados?.itens ?? [];
  if (!itens.length) add('item', 'itens', 'A nota não tem itens.');
  itens.forEach((it, i) => {
    const n = `Item ${i + 1} (${it.descricao || 'sem descrição'})`;
    if (!it.descricao || /^venda$/i.test(it.descricao.trim())) add('item', 'descricao', `${n}: descreva o que foi vendido — "Venda" não serve como descrição na nota.`, i);
    if (!(Number(it.quantidade) > 0)) add('item', 'quantidade', `${n}: quantidade inválida.`, i);
    if (!(Number(it.valor_unitario) > 0)) add('item', 'valor_unitario', `${n}: valor unitário precisa ser maior que zero.`, i);
    if (produto) {
      if (it.tipo === 'servico') add('item', 'tipo', `${n}: é serviço — serviço vai em NFS-e, não em nota de produto. Tire da nota ou mude o modelo.`, i);
      if (!ncmValido(it.ncm)) add('item', 'ncm', `${n}: informe o NCM (8 dígitos). Está na nota de compra do fornecedor.`, i);
      if (it.cest && !cestValido(it.cest)) add('item', 'cest', `${n}: CEST tem 7 dígitos.`, i);
      if (it.gtin && !gtinValido(it.gtin)) add('item', 'gtin', `${n}: código de barras (GTIN) inválido.`, i);
    }
  });

  if (produto) {
    if (!natureza) add('natureza', 'natureza', 'Escolha a natureza de operação.');
    else if (!simples(config?.regime) && ['00', '20', '90'].includes(natureza.icms_situacao) && natureza.icms_aliquota === null) {
      add('natureza', 'icms_aliquota', `A natureza "${natureza.nome}" tributa ICMS e está sem alíquota. Preencha com o seu contador.`);
    }
    if (modelo === 'nfce' && natureza && natureza.finalidade !== 1) add('natureza', 'natureza', 'NFC-e é só para venda ao consumidor. Devolução vai em NF-e.');
    if (natureza?.finalidade === 4 && !dados?.referencia?.chave) add('natureza', 'referencia', 'Devolução precisa da chave da nota de origem.');
  } else {
    const s = dados?.servico ?? {};
    const codigos = new Set(itens.map((it) => (modelo === 'nfse' ? it.servico?.item_lista : it.servico?.codigo_nacional) || null));
    if (codigos.has(null)) {
      add('servico', 'codigo', modelo === 'nfse'
        ? 'Informe o item da lista de serviços (LC 116, ex.: 01.07) — no serviço ou no padrão da empresa.'
        : 'Informe o código de tributação nacional do serviço (6 dígitos, ex.: 010701) — no serviço ou no padrão da empresa.');
    } else if (codigos.size > 1) {
      add('servico', 'codigo', 'Os serviços desta venda têm códigos diferentes, e cada NFS-e leva um código só. Emita uma nota por serviço ou use o mesmo código.');
    }
    // sem discriminação digitada, a nota leva a lista dos itens (montagem.js)
    if (!s.discriminacao && !itens.some((it) => it.descricao)) add('servico', 'discriminacao', 'Descreva o serviço prestado.');
    if (modelo === 'nfse' && s.iss_aliquota === null && Number(config?.regime) !== 4) add('servico', 'iss_aliquota', 'Informe a alíquota do ISS.');
  }
  return p;
}

// ------------------------------------------------------------ prazos

const HORA = 3600000;
/**
 * Dá para cancelar? NF-e: 24 h (alguns estados aceitam mais, com multa — o
 * provedor responde). NFC-e: 30 min. NFS-e: quem decide é o município.
 */
export function prazoDeCancelamento(nota, agora = new Date()) {
  if (nota.status !== 'autorizada') return { pode: false, texto: 'Só nota autorizada pode ser cancelada.' };
  const passou = agora - new Date(nota.emitida_em);
  if (nota.modelo === 'nfce' && passou > 0.5 * HORA) {
    return { pode: false, texto: 'A NFC-e só pode ser cancelada em até 30 minutos. Depois disso, faça a devolução pela NF-e.' };
  }
  if (nota.modelo === 'nfe' && passou > 24 * HORA) {
    return { pode: true, aviso: 'Já passou de 24 horas da autorização. Alguns estados ainda aceitam o cancelamento (fora do prazo, com possível multa); se a SEFAZ recusar, o caminho é a nota de devolução.' };
  }
  return { pode: true };
}

export function validaJustificativa(t) {
  const s = String(t ?? '').replace(/\s+/g, ' ').trim();
  if (s.length < 15) return { erro: 'A justificativa precisa de pelo menos 15 letras. Ex.: "Nota emitida com o valor errado".' };
  if (s.length > 255) return { erro: 'A justificativa pode ter no máximo 255 letras.' };
  return { texto: s };
}

export function validaCorrecao(t) {
  const s = String(t ?? '').replace(/\s+/g, ' ').trim();
  if (s.length < 15) return { erro: 'Descreva a correção com pelo menos 15 letras.' };
  if (s.length > 1000) return { erro: 'A correção pode ter no máximo 1000 letras.' };
  return { texto: s };
}

// ------------------------------------------------------------ rejeições

/**
 * As rejeições mais comuns, com o que fazer. O código é o da SEFAZ (cStat) ou
 * o do provedor; o texto original vai junto, para o contador.
 */
const REJEICOES = [
  [/\b(204|539)\b|duplicidade/i, 'Já existe uma nota com este número. Atualize a situação desta nota — ela pode já ter sido autorizada.'],
  [/\b209\b|IE do emitente/i, 'A inscrição estadual da empresa está inválida. Confira na configuração fiscal.'],
  [/\b(232|233|234)\b|IE do destinat/i, 'A inscrição estadual do cliente não confere. Se ele não é contribuinte de ICMS, deixe a IE em branco.'],
  [/\b(301|302|303)\b|denegad/i, 'Uso denegado: a SEFAZ encontrou irregularidade no cadastro da empresa ou do cliente. Consulte o contador.'],
  [/\b778\b|NCM inexistente|NCM inv/i, 'O NCM de algum item não existe. Confira o NCM na nota de compra do fornecedor.'],
  [/\b(696|719)\b|consumidor final/i, 'Venda para quem não é contribuinte precisa ser marcada como consumidor final. Tire a IE do cliente ou confira o cadastro.'],
  [/\b(694|DIFAL|partilha)\b/i, 'Venda para consumidor final em outro estado exige o DIFAL. Confira a natureza de operação com o contador.'],
  [/\b(528|529|531|532|533|564|610)\b|difere do somat|total.*difere/i, 'A soma dos valores não bateu. Confira quantidade, valor e desconto dos itens.'],
  [/\b373\b|homologa[cç][aã]o/i, 'Em teste (homologação), a SEFAZ exige textos específicos. O sistema já coloca — se persistir, avise o suporte.'],
  [/\b(280|281|282|283|284|285|286)\b|certificado/i, 'Problema com o certificado digital (vencido, revogado ou de outro CNPJ). Envie um certificado A1 válido na configuração fiscal.'],
  [/\b(108|109)\b|paralisad|indispon/i, 'A SEFAZ está fora do ar. Tente de novo em alguns minutos.'],
  [/permissao_negada|n[aã]o autorizado|n[aã]o habilitad/i, 'A empresa não está habilitada no emissor para este tipo de nota. Refaça a conexão na configuração fiscal.'],
  [/E0014|DPS.*j[aá] existe/i, 'Já existe uma NFS-e com este número de DPS. Atualize a situação desta nota.'],
  [/munic[ií]pio.*(n[aã]o|sem).*(conv[eê]nio|ader)/i, 'O município ainda não usa a NFS-e nacional. Troque para o sistema da prefeitura na configuração fiscal.'],
  [/c[oó]digo de tributa[cç][aã]o|cTribNac|item da lista/i, 'O código do serviço não é aceito pelo município. Confira o código com o contador ou na tabela da prefeitura.'],
  [/al[ií]quota/i, 'A alíquota informada não confere com a do município. Confira a alíquota do ISS.'],
];

/** { texto, original } — o que dizer ao cliente sobre um erro do provedor/SEFAZ. */
export function textoDoErro(retorno) {
  const partes = [];
  if (retorno?.mensagem_sefaz) partes.push(`${retorno.status_sefaz ? `${retorno.status_sefaz} — ` : ''}${retorno.mensagem_sefaz}`);
  if (retorno?.mensagem) partes.push(String(retorno.mensagem));
  for (const e of retorno?.erros ?? []) partes.push([e.codigo, e.mensagem, e.correcao].filter(Boolean).join(' — '));
  if (retorno?.codigo && !partes.length) partes.push(String(retorno.codigo));
  const original = partes.join(' | ').slice(0, 1500) || 'Erro sem detalhe do emissor.';
  const achada = REJEICOES.find(([re]) => re.test(original));
  return { texto: achada ? achada[1] : 'A nota não foi aceita. O motivo está abaixo; corrija e emita de novo.', original };
}

/** O status do provedor → o nosso. */
export function statusDoProvedor(s) {
  return {
    processando_autorizacao: 'processando',
    autorizado: 'autorizada',
    cancelado: 'cancelada',
    erro_autorizacao: 'rejeitada',
    denegado: 'denegada',
  }[s] ?? null;
}

export { cent };
