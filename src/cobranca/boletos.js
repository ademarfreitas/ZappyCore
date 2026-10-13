/**
 * Boleto registrado com baixa automática (CNAB 240): o banco de dados.
 *
 *   1. o dono configura o convênio (banco, agência, conta, carteira, convênio,
 *      juros e multa) — boleto_config;
 *   2. escolhe as contas a receber e gera os boletos: cada uma ganha o nosso
 *      número (sequencial da empresa), o código de barras e a linha digitável;
 *   3. gera a remessa (CNAB 240, segmentos P/Q/R) e sobe no site do banco;
 *   4. baixa o retorno do banco e importa aqui: o que foi pago tem baixa
 *      automática pelo livro de pagamentos (baixas.js → registraBaixa), com
 *      os juros e a multa como receita à parte e a tarifa como despesa.
 *
 * A baixa respeita o fechamento do mês (migração 059): pagamento com data
 * num mês fechado é recusado pelo banco de dados (ZPF01) e o boleto fica na
 * lista do retorno com o motivo — reabre o mês e importa o mesmo arquivo de
 * novo; o que já foi baixado não baixa duas vezes.
 */
import { createHash } from 'node:crypto';
import { consulta, transacao } from '../banco.js';
import { registraBaixa } from '../baixas.js';
import { gravaOperacao, novaOperacao } from '../operacoes.js';
import { montaBoleto, BANCOS, NOMES_DOS_BANCOS } from './boleto.js';
import { geraRemessa, leRetorno } from './cnab.js';

const cent = (v) => Math.round(Number(v) * 100) / 100;
const so = (s) => String(s ?? '').replace(/\D/g, '');

// ------------------------------------------------------------------ convênio

/** Confere o formulário do convênio. Pura. Devolve { ok, dados } ou { erros }. */
export function validaConfig(f) {
  const g = (k) => String(f[k] ?? '').trim();
  const erros = {};
  const banco = so(g('banco')).padStart(3, '0');
  if (!NOMES_DOS_BANCOS[banco]) erros.banco = 'Escolha o banco.';
  const agencia = so(g('agencia'));
  if (!agencia || agencia.length > 5) erros.agencia = 'Agência: até 5 dígitos, sem o DV.';
  const conta = so(g('conta'));
  if (!conta || conta.length > 12) erros.conta = 'Conta: até 12 dígitos, sem o DV.';
  const carteira = so(g('carteira'));
  if (!carteira || carteira.length > 3) erros.carteira = 'Carteira: o número que o banco deu (ex.: 17, 09, 109).';
  const convenio = so(g('convenio')) || null;
  if (convenio && convenio.length > 20) erros.convenio = 'Convênio: até 20 dígitos.';
  const dv = (k) => { const x = g(k).toUpperCase(); return /^[0-9X]$/.test(x) ? x : null; };
  const pct = (k, max, padrao) => {
    const v = g(k) === '' ? padrao : Number(g(k).replace(',', '.'));
    if (!(v >= 0 && v <= max)) erros[k] = `Entre 0 e ${String(max).replace('.', ',')}%.`;
    return v;
  };
  const juros = pct('juros_mes', 10, 1);
  const multa = pct('multa', 2, 2);   // o Código de Defesa do Consumidor limita a multa a 2%
  const dados = { banco, agencia, agenciaDv: dv('agencia_dv'), conta, contaDv: dv('conta_dv'), carteira, convenio, jurosMes: juros, multa };
  if (!erros.banco && BANCOS[banco]) {
    const e = BANCOS[banco].confere(dados);
    if (e) erros.convenio = e;
  }
  return Object.keys(erros).length ? { ok: false, erros } : { ok: true, dados };
}

export async function salvaConfig(casaId, d) {
  await consulta(
    `INSERT INTO boleto_config (casa_id, banco, agencia, agencia_dv, conta, conta_dv, carteira, convenio, juros_mes, multa)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (casa_id) DO UPDATE SET banco = $2, agencia = $3, agencia_dv = $4, conta = $5, conta_dv = $6, carteira = $7,
       convenio = $8, juros_mes = $9, multa = $10, atualizado_em = now()`,
    [casaId, d.banco, d.agencia, d.agenciaDv, d.conta, d.contaDv, d.carteira, d.convenio, d.jurosMes, d.multa]);
}

export async function configDaCasa(casaId) {
  const r = (await consulta(
    `SELECT b.*, c.cnpj, COALESCE(c.negocio_nome, c.nome) AS nome_empresa, c.endereco AS endereco_empresa
       FROM boleto_config b JOIN casa c ON c.id = b.casa_id WHERE b.casa_id = $1`, [casaId])).rows[0];
  if (!r) return null;
  return {
    banco: r.banco, agencia: r.agencia, agenciaDv: r.agencia_dv, conta: r.conta, contaDv: r.conta_dv, carteira: r.carteira,
    convenio: r.convenio, jurosMes: Number(r.juros_mes), multa: Number(r.multa), carteiraId: r.carteira_id,
    cnpj: r.cnpj, nome: r.nome_empresa, enderecoEmpresa: r.endereco_empresa, nomeBanco: NOMES_DOS_BANCOS[r.banco] ?? '',
    temCodigo: !!BANCOS[r.banco], proximaRemessa: r.proxima_remessa,
  };
}

// ------------------------------------------------------------------ boletos

/** As contas a receber que podem virar boleto: de cliente, em aberto, a vencer, sem boleto valendo, fora da maquininha. */
export async function contasParaBoleto(casaId, hoje) {
  return (await consulta(
    `SELECT m.id, cl.nome AS cliente, cl.documento, (m.valor - m.valor_baixado)::float AS aberto, m.data_caixa::text AS vencimento,
            m.parcela_n, m.parcela_total, v.numero AS venda
       FROM movimento m JOIN cliente cl ON cl.id = m.cliente_id LEFT JOIN venda v ON v.id = m.venda_id
      WHERE m.casa_id = $1 AND m.tipo = 'entrada' AND m.bolso = 'negocio' AND m.situacao = 'pendente' AND m.cancelado_em IS NULL
        AND m.valor > m.valor_baixado AND m.auto_liquida IS NOT TRUE AND m.data_caixa >= $2::date
        AND NOT EXISTS (SELECT 1 FROM boleto b WHERE b.movimento_id = m.id AND b.status NOT IN ('recusado', 'baixado'))
      ORDER BY m.data_caixa, cl.nome LIMIT 300`, [casaId, hoje])).rows;
}

/**
 * Gera os boletos das contas escolhidas. O nosso número sai do contador da
 * empresa, com a linha travada (FOR UPDATE): duas telas ao mesmo tempo não
 * dão o mesmo número. Conta de cliente sem CPF/CNPJ não vira boleto — o
 * boleto registrado exige o documento do pagador desde 2017.
 */
export async function geraBoletos(casaId, movimentoIds, hoje) {
  return transacao(async (c) => {
    const cfgRow = (await c.query('SELECT * FROM boleto_config WHERE casa_id = $1 FOR UPDATE', [casaId])).rows[0];
    if (!cfgRow) return { erro: 'Configure o convênio do banco primeiro.' };
    const cfg = { banco: cfgRow.banco, agencia: cfgRow.agencia, conta: cfgRow.conta, carteira: cfgRow.carteira, convenio: cfgRow.convenio };
    const contas = (await c.query(
      `SELECT m.id, (m.valor - m.valor_baixado)::float AS aberto, m.data_caixa::text AS vencimento, cl.nome AS cliente, cl.documento
         FROM movimento m JOIN cliente cl ON cl.id = m.cliente_id
        WHERE m.casa_id = $1 AND m.id = ANY($2::uuid[]) AND m.tipo = 'entrada' AND m.situacao = 'pendente' AND m.cancelado_em IS NULL
          AND m.valor > m.valor_baixado AND m.auto_liquida IS NOT TRUE AND m.data_caixa >= $3::date
          AND NOT EXISTS (SELECT 1 FROM boleto b WHERE b.movimento_id = m.id AND b.status NOT IN ('recusado', 'baixado'))
        ORDER BY m.data_caixa FOR UPDATE OF m`, [casaId, movimentoIds, hoje])).rows;
    let seq = Number(cfgRow.proximo_nosso_numero);
    const gerados = [], pulados = [];
    for (const k of contas) {
      if (![11, 14].includes(so(k.documento).length)) { pulados.push({ cliente: k.cliente, motivo: 'sem CPF/CNPJ no cadastro' }); continue; }
      const b = montaBoleto(cfg, { sequencial: seq, vencimento: k.vencimento, valor: k.aberto });
      if (b.erro) return { erro: b.erro };
      const id = (await c.query(
        `INSERT INTO boleto (casa_id, movimento_id, banco, sequencial, nosso_numero, vencimento, valor, codigo_barras, linha_digitavel)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
        [casaId, k.id, cfg.banco, seq, b.nossoNumero, k.vencimento, k.aberto, b.codigo ?? null, b.linha ?? null])).rows[0].id;
      gerados.push({ id, cliente: k.cliente, valor: k.aberto, nossoNumero: b.nossoNumero, linha: b.linha ?? null });
      seq++;
    }
    await c.query('UPDATE boleto_config SET proximo_nosso_numero = $2 WHERE casa_id = $1', [casaId, seq]);
    return { ok: true, gerados, pulados, ignorados: movimentoIds.length - contas.length };
  });
}

/** Os boletos da empresa, os mais novos primeiro. */
export async function boletosDaCasa(casaId, limite = 200) {
  return (await consulta(
    `SELECT b.id, b.nosso_numero, b.sequencial, b.vencimento::text, b.valor::float, b.status, b.motivo, b.pago_em::text,
            b.valor_pago::float, b.juros_pagos::float, b.linha_digitavel, cl.nome AS cliente
       FROM boleto b JOIN movimento m ON m.id = b.movimento_id LEFT JOIN cliente cl ON cl.id = m.cliente_id
      WHERE b.casa_id = $1 ORDER BY b.criado_em DESC, b.sequencial DESC LIMIT $2`, [casaId, limite])).rows;
}

/** Um boleto, com tudo o que a folha impressa mostra. */
export async function boletoParaImprimir(casaId, id) {
  const r = (await consulta(
    `SELECT b.*, b.vencimento::text AS venc, b.criado_em::date::text AS emissao, b.valor::float AS valor_n,
            cl.nome AS cliente, cl.documento, cl.endereco, cl.numero, cl.bairro, cl.cidade, cl.uf, cl.cep,
            v.numero AS venda, m.parcela_n, m.parcela_total
       FROM boleto b JOIN movimento m ON m.id = b.movimento_id LEFT JOIN cliente cl ON cl.id = m.cliente_id
       LEFT JOIN venda v ON v.id = m.venda_id
      WHERE b.casa_id = $1 AND b.id = $2`, [casaId, id])).rows[0];
  if (!r) return null;
  return { boleto: r, cfg: await configDaCasa(casaId) };
}

// ------------------------------------------------------------------ remessa

const nomeDoArquivo = (tipo, nsa, dia) => `${tipo === 'remessa' ? 'REM' : 'RET'}${dia.replace(/-/g, '')}_${String(nsa).padStart(4, '0')}.txt`;
const hash = (t) => createHash('sha256').update(t).digest('hex');

/**
 * A remessa dos boletos que ainda não foram ao banco. Grava o arquivo e
 * marca os boletos; o número da remessa (NSA) sobe um. Devolve o texto.
 */
export async function geraRemessaDaCasa(casaId, { agora = new Date() } = {}) {
  const cfg = await configDaCasa(casaId);
  if (!cfg) return { erro: 'Configure o convênio do banco primeiro.' };
  return transacao(async (c) => {
    const nsa = (await c.query('UPDATE boleto_config SET proxima_remessa = proxima_remessa + 1 WHERE casa_id = $1 RETURNING proxima_remessa - 1 AS n', [casaId])).rows[0].n;
    const bs = (await c.query(
      `SELECT b.id, b.sequencial, b.nosso_numero, b.vencimento::text AS vencimento, b.valor::float AS valor, b.criado_em::date::text AS emissao,
              cl.nome, cl.documento, cl.endereco, cl.numero, cl.bairro, cl.cep, cl.cidade, cl.uf
         FROM boleto b JOIN movimento m ON m.id = b.movimento_id LEFT JOIN cliente cl ON cl.id = m.cliente_id
        WHERE b.casa_id = $1 AND b.status = 'gerado' ORDER BY b.sequencial FOR UPDATE OF b`, [casaId])).rows;
    if (!bs.length) return { erro: 'Nenhum boleto novo para mandar ao banco.' };
    const texto = geraRemessa(cfg, bs.map((b) => ({
      nossoNumero: String(b.nosso_numero).replace(/[^0-9A-Z]/gi, ''), seuNumero: String(b.sequencial), vencimento: b.vencimento, valor: b.valor,
      emissao: b.emissao,
      // juros ao dia, em reais: o banco cobra isso por dia de atraso
      jurosDia: cent(b.valor * (cfg.jurosMes / 100) / 30), multaPct: cfg.multa,
      pagador: { nome: b.nome, documento: b.documento, endereco: [b.endereco, b.numero].filter(Boolean).join(', '), bairro: b.bairro, cep: b.cep, cidade: b.cidade, uf: b.uf },
    })), { nsa, agora });
    const dia = new Date(agora.getTime() - 3 * 3600000).toISOString().slice(0, 10);
    const nome = nomeDoArquivo('remessa', nsa, dia);
    const arq = (await c.query(
      `INSERT INTO boleto_arquivo (casa_id, tipo, nsa, nome, conteudo, hash, resumo) VALUES ($1, 'remessa', $2, $3, $4, $5, $6) RETURNING id`,
      [casaId, nsa, nome, texto, hash(texto), JSON.stringify({ boletos: bs.length, total: cent(bs.reduce((s, b) => s + b.valor, 0)) })])).rows[0].id;
    await c.query(`UPDATE boleto SET status = 'remessa', remessa_id = $2 WHERE id = ANY($1::uuid[])`, [bs.map((b) => b.id), arq]);
    return { ok: true, id: arq, nome, texto, boletos: bs.length };
  });
}

export async function arquivoDaCasa(casaId, id) {
  return (await consulta('SELECT id, tipo, nome, conteudo, resumo, criado_em FROM boleto_arquivo WHERE casa_id = $1 AND id = $2', [casaId, id])).rows[0] ?? null;
}

export async function arquivosDaCasa(casaId, limite = 20) {
  return (await consulta('SELECT id, tipo, nsa, nome, resumo, criado_em FROM boleto_arquivo WHERE casa_id = $1 ORDER BY criado_em DESC LIMIT $2', [casaId, limite])).rows;
}

// ------------------------------------------------------------------ retorno

/** Lança uma entrada ou saída (juros recebidos, tarifa do banco); quem chama paga logo em seguida pelo livro. */
async function lancamentoPago(c, casaId, { tipo, categoria, valor, data, clienteId = null, carteiraId = null }) {
  const id = (await c.query(
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, cliente_id, carteira_id)
     VALUES ($1, $2, $3, $4, $4, 'pendente', 'negocio', $5, $6, $7) RETURNING id`,
    [casaId, tipo, valor, data, categoria, clienteId, carteiraId])).rows[0].id;
  return id;
}

/**
 * Importa o retorno do banco. Cada boleto é tratado na sua própria transação:
 * um mês fechado (ZPF01) ou um boleto desconhecido não impede os outros.
 * Devolve o resumo para a tela (e grava o arquivo com ele).
 */
export async function importaRetorno(casaId, texto, { pessoaId = null, hoje = new Date().toISOString().slice(0, 10) } = {}) {
  const cfg = await configDaCasa(casaId);
  if (!cfg) return { erro: 'Configure o convênio do banco primeiro.' };
  const r = leRetorno(texto);
  if (r.erros.length && !r.titulos.length) return { erro: `O arquivo não é um retorno CNAB 240: ${r.erros[0]}` };
  if (r.banco && r.banco !== cfg.banco) return { erro: `O arquivo é do banco ${r.banco} (${NOMES_DOS_BANCOS[r.banco] ?? '?'}), e o convênio configurado é do ${cfg.banco}.` };

  const operacaoId = novaOperacao();
  const arq = (await consulta(
    `INSERT INTO boleto_arquivo (casa_id, tipo, nsa, nome, conteudo, hash) VALUES ($1, 'retorno', $2, $3, $4, $5) RETURNING id`,
    [casaId, r.nsa, nomeDoArquivo('retorno', r.nsa ?? 0, hoje), texto, hash(texto)])).rows[0].id;

  const resumo = { pagos: 0, valorPago: 0, juros: 0, tarifas: 0, registrados: 0, recusados: 0, baixados: 0, jaBaixados: 0, naoAchados: [], erros: [...r.erros], itens: [] };
  for (const t of r.titulos) {
    const seq = so(t.seuNumero) || so(t.identificacao);
    const b = (await consulta(
      `SELECT b.id, b.status, b.movimento_id, b.valor::float AS valor, m.cliente_id, cl.nome AS cliente
         FROM boleto b JOIN movimento m ON m.id = b.movimento_id LEFT JOIN cliente cl ON cl.id = m.cliente_id
        WHERE b.casa_id = $1 AND b.banco = $2
          AND (($3 <> '' AND b.sequencial = NULLIF($3, '')::bigint) OR regexp_replace(b.nosso_numero, '[^0-9A-Za-z]', '', 'g') = $4)
        ORDER BY ($3 <> '' AND b.sequencial = NULLIF($3, '')::bigint) DESC LIMIT 1`,
      [casaId, cfg.banco, seq.slice(-15), t.nossoNumero.replace(/[^0-9A-Za-z]/g, '')])).rows[0];
    if (!b) { resumo.naoAchados.push(t.nossoNumero || t.seuNumero); continue; }
    const item = { cliente: b.cliente, nossoNumero: t.nossoNumero, ocorrencia: t.ocorrencia };
    resumo.itens.push(item);
    if (t.ocorrencia === 'registrado') {
      const n = (await consulta(`UPDATE boleto SET status = 'registrado', retorno_id = $2 WHERE id = $1 AND status IN ('gerado', 'remessa')`, [b.id, arq])).rowCount;
      if (n) resumo.registrados++;
    } else if (t.ocorrencia === 'recusado') {
      await consulta(`UPDATE boleto SET status = 'recusado', motivo = $3, retorno_id = $2 WHERE id = $1 AND status <> 'pago'`, [b.id, arq, `código ${t.motivo || '?'} do banco`]);
      resumo.recusados++;
    } else if (t.ocorrencia === 'baixado') {
      const n = (await consulta(`UPDATE boleto SET status = 'baixado', retorno_id = $2 WHERE id = $1 AND status <> 'pago'`, [b.id, arq])).rowCount;
      if (n) resumo.baixados++;
    } else if (t.ocorrencia === 'pago') {
      if (b.status === 'pago') { resumo.jaBaixados++; item.resultado = 'já estava baixado'; continue; }
      const data = t.dataCredito ?? t.dataPagamento ?? hoje;
      try {
        const feito = await transacao(async (c) => {
          const m = (await c.query(
            `SELECT id, valor, valor_baixado, situacao, venda_id FROM movimento WHERE id = $1 AND casa_id = $2 AND cancelado_em IS NULL FOR UPDATE`,
            [b.movimento_id, casaId])).rows[0];
          const saldo = m ? cent(Number(m.valor) - Number(m.valor_baixado)) : 0;
          const juros = cent(t.juros ?? 0);
          // o que foi pago além dos juros é o principal; o que passar do saldo
          // (o cliente pagou a conta por fora e pagou o boleto também) vai junto com os juros, à parte
          const principal = cent((t.pago ?? 0) - juros);
          const baixa = m && m.situacao === 'pendente' ? Math.min(principal, saldo) : 0;
          const extra = cent(juros + (principal - baixa));
          if (baixa > 0) await registraBaixa(c, { casaId, movimentoId: m.id, valor: baixa, data, operacaoId, meio: 'boleto', carteiraId: cfg.carteiraId });
          if (extra > 0) {
            const j = await lancamentoPago(c, casaId, { tipo: 'entrada', categoria: 'juros_recebidos', valor: extra, data, clienteId: b.cliente_id, carteiraId: cfg.carteiraId });
            await registraBaixa(c, { casaId, movimentoId: j, valor: extra, data, operacaoId, meio: 'boleto', carteiraId: cfg.carteiraId });
          }
          if (t.tarifa > 0) {
            const s = await lancamentoPago(c, casaId, { tipo: 'saida', categoria: 'juros_tarifas', valor: cent(t.tarifa), data, carteiraId: cfg.carteiraId });
            await registraBaixa(c, { casaId, movimentoId: s, valor: cent(t.tarifa), data, operacaoId, meio: 'boleto', carteiraId: cfg.carteiraId });
          }
          await c.query(
            `UPDATE boleto SET status = 'pago', pago_em = $2, valor_pago = $3, juros_pagos = $4, tarifa = $5, retorno_id = $6 WHERE id = $1`,
            [b.id, data, t.pago ?? 0, extra, t.tarifa ?? 0, arq]);
          return { baixa, extra };
        });
        resumo.pagos++;
        resumo.valorPago = cent(resumo.valorPago + (t.pago ?? 0));
        resumo.juros = cent(resumo.juros + feito.extra);
        resumo.tarifas = cent(resumo.tarifas + (t.tarifa ?? 0));
        item.resultado = feito.baixa > 0 ? 'baixado' : 'pago, mas a conta já estava quitada: entrou como recebido a mais';
      } catch (e) {
        if (e.code !== 'ZPF01') throw e;
        // mês fechado: não baixa; o boleto fica como estava para importar de novo depois de reabrir
        item.resultado = 'não baixado';
        resumo.erros.push(`${b.cliente ?? 'boleto'} (${t.nossoNumero}): ${e.message}`);
      }
    }
  }
  await consulta('UPDATE boleto_arquivo SET resumo = $2 WHERE id = $1', [arq, JSON.stringify({ ...resumo, itens: resumo.itens.length })]);
  if (resumo.pagos) {
    await gravaOperacao({ id: operacaoId, casaId, pessoaId, origem: 'web', acao: 'retorno_boleto',
      interpretacao: { arquivo: arq }, efeitos: { pagos: resumo.pagos, valor: resumo.valorPago, juros: resumo.juros } }).catch(() => {});
  }
  return { ok: true, id: arq, ...resumo };
}
