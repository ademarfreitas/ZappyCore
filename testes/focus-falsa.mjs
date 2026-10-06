/**
 * A Focus NFe de mentira, para os testes: mesmas rotas, mesmos campos e os
 * mesmos status da API v2 (doc.focusnfe.com.br), sem SEFAZ nem prefeitura.
 *
 * Regras da falsa:
 *   · token principal "PRINCIPAL" cadastra empresas; cada empresa ganha
 *     "TKH…" (homologação) e "TKP…" (produção);
 *   · NF-e e NFS-e entram "processando"; a PRIMEIRA consulta já autoriza;
 *   · NFC-e é síncrona (autoriza na hora);
 *   · item com "REJEITAR" na descrição: rejeição 778 (NCM inexistente);
 *   · emitir de novo com a mesma ref depois de rejeitada: vale (como na real).
 * Tudo o que chega fica em `pedidos`, para o teste conferir campo a campo.
 */
import http from 'node:http';

export async function iniciaFocusFalsa(porta = 0) {
  const pedidos = [];
  const empresas = new Map();       // id → empresa
  const tokens = new Map();         // token → { empresaId, ambiente }
  const notas = new Map();          // `${token}:${ref}` → nota
  const numeros = { nfe: 100, nfce: 500, nfse: 10, nfsen: 1 };
  let seq = 0;
  let base = '';

  const json = (res, status, corpo) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(corpo)); };
  const lerCorpo = (req) => new Promise((ok) => { const p = []; req.on('data', (x) => p.push(x)); req.on('end', () => ok(Buffer.concat(p).toString('utf8'))); });

  function autoriza(n) {
    if (n.status !== 'processando_autorizacao') return;
    const itens = n.payload.items ?? [];
    if (itens.some((i) => /REJEITAR/.test(i.descricao ?? '')) || /REJEITAR/.test(n.payload.descricao_servico ?? '')) {
      n.status = 'erro_autorizacao';
      n.status_sefaz = '778';
      n.mensagem_sefaz = 'Rejeição: Informado NCM inexistente';
      if (n.modelo.startsWith('nfs')) n.erros = [{ codigo: 'E0312', mensagem: 'Código de tributação inválido' }];
      return;
    }
    n.status = 'autorizado';
    n.numero = String(++numeros[n.modelo]);
    n.serie = '1';
    if (!n.modelo.startsWith('nfs')) {
      // 44 dígitos, como a chave de verdade
      n.chave_nfe = `NFe3126091234567800019955001${String(n.numero).padStart(9, '0')}1${String(seq++).padStart(9, '0')}`;
      n.caminho_xml_nota_fiscal = `/arquivos/falsa/${n.ref}-nfe.xml`;
      n.caminho_danfe = `/arquivos/falsa/${n.ref}.pdf`;
      n.protocolo = `13126${String(seq).padStart(10, '0')}`;
      n.status_sefaz = '100';
      n.mensagem_sefaz = 'Autorizado o uso da NF-e';
    } else {
      n.codigo_verificacao = `CV${seq++}`;
      n.url = `https://www.nfse.gov.br/consultapublica/?chave=${n.ref}`;
      n.caminho_xml_nota_fiscal = `/arquivos/falsa/${n.ref}-nfse.xml`;
      n.url_danfse = `${base}/s3/${n.ref}.pdf`;
    }
  }
  const visao = (n) => {
    const { payload, modelo, token, ...resto } = n;
    return resto;
  };

  const servidor = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const texto = await lerCorpo(req);
    let corpo = null;
    try { corpo = texto ? JSON.parse(texto) : null; } catch { /* nada */ }
    // arquivos públicos (S3)
    if (url.pathname.startsWith('/s3/')) { res.writeHead(200, { 'content-type': 'application/pdf' }); res.end('%PDF-1.4 falsa'); return; }
    const auth = String(req.headers.authorization ?? '');
    const token = Buffer.from(auth.replace(/^Basic /, ''), 'base64').toString('utf8').replace(/:$/, '');
    pedidos.push({ metodo: req.method, caminho: url.pathname, busca: url.search, token, corpo });
    const conhecido = token === 'PRINCIPAL' || tokens.has(token);
    if (!conhecido) { res.writeHead(401, { 'content-type': 'text/html' }); res.end('HTTP Basic: Access denied'); return; }
    if (url.pathname.startsWith('/arquivos/')) {
      if (url.pathname.endsWith('.xml')) { res.writeHead(200, { 'content-type': 'application/xml' }); res.end(`<?xml version="1.0"?><nfeProc><ref>${url.pathname}</ref></nfeProc>`); return; }
      res.writeHead(200, { 'content-type': 'application/pdf' }); res.end('%PDF-1.4 danfe falsa'); return;
    }
    const p = url.pathname.replace(/^\/v2/, '');
    let m;

    // empresas (revenda)
    if (p === '/empresas' && req.method === 'POST') {
      if (token !== 'PRINCIPAL') return json(res, 403, { codigo: 'permissao_negada', mensagem: 'Token sem permissão de revenda.' });
      if (!corpo?.arquivo_certificado_base64) return json(res, 422, { codigo: 'erro_validacao', mensagem: 'Erro de validação', erros: [{ codigo: 'erro_validacao', mensagem: 'Arquivo certificado base64 não informado' }] });
      if (corpo.senha_certificado === 'errada') return json(res, 422, { codigo: 'erro_validacao', mensagem: 'Erro de validação', erros: [{ codigo: 'erro_validacao', mensagem: 'Arquivo certificado base64 Houve um erro ao instalar o certificado. Verifique a senha.' }] });
      const id = 1000 + empresas.size;
      const e = { id, ...corpo, token_homologacao: `TKH${id}abcdefghijklmnop`, token_producao: `TKP${id}abcdefghijklmnop`,
        certificado_valido_ate: '2027-08-01T10:00:00-03:00', certificado_cnpj: corpo.cnpj ?? null };
      empresas.set(String(id), e);
      tokens.set(e.token_homologacao, { empresaId: id, ambiente: 'homologacao' });
      tokens.set(e.token_producao, { empresaId: id, ambiente: 'producao' });
      return json(res, 200, e);
    }
    if ((m = p.match(/^\/empresas\/(\d+)$/)) && req.method === 'PUT') {
      const e = empresas.get(m[1]);
      if (!e) return json(res, 404, { codigo: 'nao_encontrado', mensagem: 'Empresa não encontrada' });
      Object.assign(e, corpo);
      return json(res, 200, e);
    }
    if (p === '/hooks' && req.method === 'POST') return json(res, 200, { id: `H${seq++}`, ...corpo });
    if ((m = p.match(/^\/cnpjs\/(\d{14})$/))) {
      return json(res, 200, { razao_social: 'DISTRIBUIDORA EXEMPLO LTDA', cnpj: m[1], situacao_cadastral: 'ativa', optante_simples_nacional: true,
        endereco: { codigo_ibge: '3170206', nome_municipio: 'UBERLANDIA', tipo_logradouro: 'AVENIDA', logradouro: 'RONDON PACHECO', numero: '1500', bairro: 'TIBERY', cep: '38405142', uf: 'MG', complemento: '' } });
    }
    if ((m = p.match(/^\/ceps\/(\d{8})$/))) {
      return json(res, 200, { cep: m[1], uf: 'MG', nome_localidade: 'Uberlândia', codigo_ibge: '3170206', tipo_logradouro: 'Rua', nome_logradouro: 'Olegário Maciel', bairro: 'Centro' });
    }

    // inutilização
    if ((m = p.match(/^\/(nfe|nfce)\/inutilizacao$/)) && req.method === 'POST') {
      return json(res, 200, { status_sefaz: 102, mensagem_sefaz: 'Inutilizacao de numero homologado', serie: Number(corpo.serie), numero_inicial: Number(corpo.numero_inicial),
        numero_final: Number(corpo.numero_final), modelo: m[1] === 'nfe' ? 55 : 65, cnpj: corpo.cnpj, status: 'autorizado', protocolo_sefaz: 135210002233889 });
    }
    // emissão
    if ((m = p.match(/^\/(nfe|nfce|nfse|nfsen)$/)) && req.method === 'POST') {
      const ref = url.searchParams.get('ref');
      if (!ref) return json(res, 400, { codigo: 'requisicao_invalida', mensagem: 'Parâmetro "ref" não informado.' });
      const chave = `${token}:${ref}`;
      const ja = notas.get(chave);
      if (ja && ja.status === 'autorizado') return json(res, 422, { codigo: 'already_processed', mensagem: 'A nota fiscal já foi autorizada.' });
      if (ja && ja.status === 'processando_autorizacao') return json(res, 422, { codigo: 'pending_operation', mensagem: 'A nota fiscal ainda está em processamento.' });
      const n = { modelo: m[1], token, ref, status: 'processando_autorizacao', payload: corpo, ...(m[1].startsWith('nfs') ? { cnpj_prestador: corpo.cnpj_prestador ?? corpo.prestador?.cnpj } : { cnpj_emitente: corpo.cnpj_emitente }) };
      notas.set(chave, n);
      if (m[1] === 'nfce') { autoriza(n); return json(res, 201, visao(n)); }
      return json(res, 202, visao(n));
    }
    if ((m = p.match(/^\/(nfe|nfce|nfse|nfsen)\/([A-Za-z0-9]+)$/))) {
      const n = notas.get(`${token}:${m[2]}`);
      if (!n) return json(res, 404, { codigo: 'nao_encontrado', mensagem: 'Nota fiscal não encontrada.' });
      if (req.method === 'GET') { autoriza(n); return json(res, 200, visao(n)); }
      if (req.method === 'DELETE') {
        if (n.status !== 'autorizado') return json(res, 422, { codigo: 'nfe_nao_autorizada', mensagem: 'Nota fiscal não autorizada.' });
        const j = corpo?.justificativa ?? '';
        if (j.length < 15 || j.length > 255) return json(res, 400, { codigo: 'requisicao_invalida', mensagem: 'Parâmetro "justificativa" deve ter entre 15 e 255 caracteres.' });
        n.status = 'cancelado';
        n.caminho_xml_cancelamento = `/arquivos/falsa/${n.ref}-can.xml`;
        return json(res, 200, { status: 'cancelado', status_sefaz: '135', mensagem_sefaz: 'Evento registrado e vinculado a NF-e', caminho_xml_cancelamento: n.caminho_xml_cancelamento });
      }
    }
    if ((m = p.match(/^\/nfe\/([A-Za-z0-9]+)\/carta_correcao$/)) && req.method === 'POST') {
      const n = notas.get(`${token}:${m[1]}`);
      if (!n || n.status !== 'autorizado') return json(res, 422, { codigo: 'nfe_nao_autorizada', mensagem: 'Nota fiscal não autorizada.' });
      n.cce = (n.cce ?? 0) + 1;
      return json(res, 200, { status: 'autorizado', status_sefaz: '135', mensagem_sefaz: 'Evento registrado', numero_carta_correcao: n.cce,
        caminho_xml_carta_correcao: `/arquivos/falsa/${n.ref}-cce${n.cce}.xml`, caminho_pdf_carta_correcao: `/arquivos/falsa/${n.ref}-cce.pdf` });
    }
    if ((m = p.match(/^\/(nfe|nfce|nfse|nfsen)\/([A-Za-z0-9]+)\/email$/)) && req.method === 'POST') {
      return json(res, 200, { emails: corpo?.emails ?? [] });
    }
    json(res, 404, { codigo: 'nao_encontrado', mensagem: `rota falsa desconhecida ${req.method} ${p}` });
  });
  await new Promise((ok) => servidor.listen(porta, '127.0.0.1', ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
  return {
    url: base,
    pedidos,
    empresas,
    notas,
    /** o último pedido que casa com o filtro */
    ultimo: (metodo, re) => [...pedidos].reverse().find((x) => x.metodo === metodo && re.test(x.caminho)),
    fecha: () => new Promise((ok) => servidor.close(ok)),
  };
}
