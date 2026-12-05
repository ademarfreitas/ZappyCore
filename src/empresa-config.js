/**
 * Minha Empresa → Certificado digital (A1), Recebimentos e maquininha, e
 * Código de barras e balança.
 *
 *   GET/POST /empresa/certificado        — upload do .pfx + senha (cifrado)
 *   GET      /empresa/recebimentos       · POST (acao = maquininha | taxas | testar)
 *   GET      /empresa/codigos[?ler=<código>] · POST (acao = gerar | balanca)
 *
 * É a casa natural destas configurações (o dono procura "como recebo" em
 * Minha Empresa, não no PDV). Permissão: "empresa" (perfis.js). Pix vale para
 * todo plano; maquininha integrada e balança são do PDV (plano com "pdv");
 * o certificado A1 vale para qualquer plano que emita nota fiscal.
 */
import { randomBytes } from 'node:crypto';
import { consulta } from './banco.js';
import { pode, planoQueTem } from './planos.js';
import { gtinValido } from './cadastro.js';
import { configPdv, salvaParteDoPdv, leEtiquetaBalanca } from './pdv/config.js';
import { resumoMaquininha, salvaMaquininha, dispositivosMp, modoPdvMp } from './pdv/maquininha.js';
import { geraCodigosInternos } from './pdv/etiquetas.js';
import { paginaRecebimentos, paginaCodigos, paginaCertificado } from './html-empresa.js';
import { abreCertificado, CertificadoInvalido } from './fiscal/assinatura.js';
import { cifra, decifra } from './cifra.js';

/** O que o leitor leu, em português: o produto, a etiqueta de balança ou o porquê de não achar. Exportada para o teste. */
export async function leCodigo(casaId, bruto, balanca) {
  const codigo = String(bruto ?? '').replace(/\s/g, '').slice(0, 40);
  if (!codigo) return null;
  const acha = async (c) => (await consulta(
    `SELECT id, nome, preco::float AS preco, estoque::float AS estoque FROM produto
      WHERE casa_id = $1 AND ativo AND (codigo_barras = $2 OR lower(sku) = lower($2)) LIMIT 1`, [casaId, c])).rows[0];
  const p = await acha(codigo);
  if (p) return { codigo, produto: p };
  const et = /^\d{13}$/.test(codigo) ? leEtiquetaBalanca(codigo, balanca) : null;
  if (et) {
    const pb = await acha(et.codigo) ?? await acha(String(Number(et.codigo)));
    const valor = et.peso !== undefined ? `${String(et.peso).replace('.', ',')} kg` : `R$ ${et.preco.toFixed(2).replace('.', ',')}`;
    return pb ? { codigo, produto: pb, balanca: `produto ${et.codigo}, ${valor}` }
      : { codigo, erro: `Etiqueta de balança lida (produto ${et.codigo}, ${valor}), mas nenhum produto tem o código ${et.codigo}.`, dica: 'Cadastre esse código no SKU ou no código de barras do produto.' };
  }
  if (/^\d+$/.test(codigo) && [8, 12, 13, 14].includes(codigo.length) && !gtinValido(codigo)) {
    return { codigo, erro: `O código ${codigo} não fecha o dígito verificador.`, dica: 'A leitura veio incompleta ou trocada: passe de novo, mais devagar, ou confira o idioma do teclado do leitor.' };
  }
  return { codigo, erro: `O código ${codigo} não está cadastrado.`, dica: 'O leitor funciona. Cadastre o código no produto (em Produtos) ou passe no PDV, que oferece cadastrar na hora.' };
}

export function rotasDaEmpresaConfig(d) {
  const { donoOuEntrar, html, tokenDoForm, corpoCru, corpoRecusado, cabecalhosSeguros } = d;
  const pagina = (res, fn) => { const n = randomBytes(16).toString('base64'); html(res, fn(n), cabecalhosSeguros(n)); };
  async function formulario(req, res) {
    let campos;
    try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return null; }
    if (campos.get('form') !== tokenDoForm(req)) { res.writeHead(403).end(); return null; }
    return campos;
  }

  async function recebimentos(req, res, dono) {
    const temPdv = pode(dono.plano, 'pdv');
    let aviso = null, erro = null, teste = null;
    if (req.method === 'POST') {
      const f = await formulario(req, res);
      if (!f) return;
      const acao = f.get('acao');
      if (!temPdv && acao !== 'testar') erro = `A maquininha integrada é do PDV (${planoQueTem('pdv')?.nome ?? '+Empresa Plus'}).`;
      else if (acao === 'maquininha') {
        const provedor = f.get('provedor');
        const r = await salvaMaquininha(dono.casaId, { provedor, deviceId: f.get(provedor === 'stone' ? 'stone_serial' : 'device'), token: f.get('token'), pixEmail: f.get('pix_email'), extra: Object.fromEntries(f) });
        if (r.erro) erro = r.erro;
        else {
          aviso = provedor === 'nenhum' ? 'Integração desligada: o operador digita a bandeira e a autorização no PDV.' : 'Maquininha salva.';
          const cfg2 = await configPdv(dono.casaId);
          if (provedor === 'mercadopago' && cfg2.maquininha?.deviceId) {
            try { await modoPdvMp(cfg2, cfg2.maquininha.deviceId); aviso += ' A maquininha foi posta no modo PDV: já recebe as cobranças do Zappy.'; }
            catch (e) { erro = `Salvo, mas não consegui pôr a maquininha no modo PDV: ${e.message}`; }
          } else if (provedor === 'mercadopago') aviso += ' Agora escolha a maquininha na lista e salve de novo.';
        }
      } else if (acao === 'taxas') {
        await salvaParteDoPdv(dono.casaId, 'taxas', Object.fromEntries(f));
        aviso = 'Taxas salvas. O caixa passa a mostrar o valor líquido e o dia em que cai.';
      } else if (acao === 'testar') {
        try {
          const ds = await dispositivosMp(await configPdv(dono.casaId));
          teste = { ok: true, texto: ds.length ? `Conexão ok. ${ds.length} ${ds.length === 1 ? 'maquininha' : 'maquininhas'} na conta: ${ds.map((x) => `${x.id}${x.modo === 'PDV' ? ' (modo PDV)' : ''}`).join(', ')}.` : 'Conexão ok, mas nenhuma maquininha Point está ligada a esta conta.' };
        } catch (e) { teste = { ok: false, texto: e.message }; }
      }
    }
    const [cfg, casa] = await Promise.all([configPdv(dono.casaId), consulta('SELECT pix_chave, pix_cidade FROM casa WHERE id = $1', [dono.casaId]).then((x) => x.rows[0])]);
    let dispositivos = null, erroDispositivos = null;
    if (temPdv && cfg.maquininha?.provedor === 'mercadopago' && cfg.maquininha?.token) {
      try { dispositivos = await dispositivosMp(cfg); } catch (e) { erroDispositivos = e.message; }
    }
    pagina(res, (n) => paginaRecebimentos({ dono, plano: dono.plano, nonce: n, form: tokenDoForm(req), aviso, erro, teste,
      r: { pix: { chave: casa?.pix_chave, cidade: casa?.pix_cidade }, maq: resumoMaquininha(cfg), cfg, dispositivos, erroDispositivos, temPdv, planoPdv: planoQueTem('pdv')?.nome ?? '+Empresa Plus' } }));
  }

  async function codigos(req, res, dono, url) {
    const temPdv = pode(dono.plano, 'pdv');
    let aviso = null, erro = null;
    if (req.method === 'POST') {
      const f = await formulario(req, res);
      if (!f) return;
      if (f.get('acao') === 'gerar') {
        if (!dono.acesso.pode('produtos.editar')) erro = 'Seu perfil não edita produtos.';
        else {
          const ids = (await consulta(`SELECT id FROM produto WHERE casa_id = $1 AND ativo AND tipo = 'produto' AND codigo_barras IS NULL ORDER BY nome LIMIT 500`, [dono.casaId])).rows.map((x) => x.id);
          const r = await geraCodigosInternos(dono.casaId, ids);
          aviso = r.gerados ? `${r.gerados} ${r.gerados === 1 ? 'produto ganhou' : 'produtos ganharam'} código interno. Imprima as etiquetas e cole nos produtos.` : 'Todos os produtos já têm código.';
        }
      } else if (f.get('acao') === 'balanca') {
        if (!temPdv) erro = 'A balança é do PDV.';
        else { await salvaParteDoPdv(dono.casaId, 'balanca', Object.fromEntries(f)); aviso = 'Balança salva.'; }
      }
    }
    const cfg = await configPdv(dono.casaId);
    const [n, sem] = await Promise.all([
      consulta(`SELECT count(*)::int AS total, count(codigo_barras)::int AS com, count(*) FILTER (WHERE codigo_barras ~ '^29')::int AS internos
                  FROM produto WHERE casa_id = $1 AND ativo AND tipo = 'produto'`, [dono.casaId]).then((x) => x.rows[0]),
      consulta(`SELECT id, nome FROM produto WHERE casa_id = $1 AND ativo AND tipo = 'produto' AND codigo_barras IS NULL ORDER BY nome LIMIT 500`, [dono.casaId]).then((x) => x.rows),
    ]);
    const lido = url.searchParams.has('ler') ? await leCodigo(dono.casaId, url.searchParams.get('ler'), cfg.balanca) : null;
    pagina(res, (nn) => paginaCodigos({ dono, plano: dono.plano, nonce: nn, form: tokenDoForm(req), aviso, erro, podeEditar: dono.acesso.pode('produtos.editar'),
      r: { total: n.total, comCodigo: n.com, internos: n.internos, semCodigo: sem, balanca: cfg.balanca, lido, temPdv, planoPdv: planoQueTem('pdv')?.nome ?? '+Empresa Plus' } }));
  }

  /**
   * Certificado digital A1: upload do .pfx + senha. O formulário vem como
   * multipart/form-data (por causa do arquivo), então não usa `formulario()`
   * (que espera URL-encoded). Leitura crua + parse manual simples: o corpo é
   * pequeno (< 20 KB) e tem só dois campos, então não vale trazer dependência.
   */
  async function certificado(req, res, dono) {
    let aviso = null, erro = null;
    if (req.method === 'POST') {
      if (req.headers['content-type']?.indexOf('multipart/form-data') < 0) {
        erro = 'O formulário precisa enviar o arquivo.';
      } else {
        try {
          const raw = await corpoCru(req);
          const boundary = req.headers['content-type'].match(/boundary=(.+?)(?:;|$)/i)?.[1];
          if (!boundary) throw new Error('boundary ausente');
          const partes = raw.toString('binary').split('--' + boundary);
          let pfxBuf = null, senha = '';
          for (const parte of partes) {
            if (!parte || parte.trim() === '--') continue;
            const [cabecalho, ...resto] = parte.split('\r\n\r\n');
            const corpo = resto.join('\r\n\r\n').replace(/\r\n$/, '');
            if (/name="pfx"/i.test(cabecalho)) {
              pfxBuf = Buffer.from(corpo, 'binary');
            } else if (/name="senha"/i.test(cabecalho)) {
              senha = corpo.trim();
            }
          }
          if (!pfxBuf || pfxBuf.length < 100) {
            erro = 'Escolha o arquivo .pfx do certificado.';
          } else if (!senha) {
            erro = 'Digite a senha do certificado.';
          } else if (pfxBuf.length > 32 * 1024) {
            erro = 'Arquivo grande demais. Certificados A1 costumam ter menos de 20 KB.';
          } else {
            // valida abrindo o .pfx — se a senha estiver errada ou o arquivo corrompido,
            // abreCertificado lança CertificadoInvalido
            try {
              abreCertificado(pfxBuf, senha);
            } catch (e) {
              erro = e instanceof CertificadoInvalido ? e.message : 'Não consegui abrir o certificado. Confira o arquivo e a senha.';
            }
            if (!erro) {
              // reabre para pegar metadados (CNPJ, validade, nome) — já validamos acima
              let meta = null;
              try { meta = abreCertificado(pfxBuf, senha); } catch { /* já validado */ }
              const pfxCifrado = cifra(pfxBuf.toString('base64'), 200000);
              const senhaCifrada = cifra(senha, 200);
              if (!pfxCifrado || !senhaCifrada) {
                erro = 'O servidor está sem a chave de cifra: não dá para guardar o certificado com segurança.';
              } else {
                // usa as mesmas colunas que notas.js lê (certificado_cifrado, certificado_chave)
                // criadas pela migração 042_nfse_direta.sql
                await consulta(`INSERT INTO fiscal_config (casa_id) VALUES ($1) ON CONFLICT (casa_id) DO NOTHING`, [dono.casaId]);
                await consulta(
                  `UPDATE fiscal_config SET certificado_cifrado = $2, certificado_chave = $3,
                          certificado_senha = $4, certificado_senha_chave = $5,
                          certificado_validade = COALESCE($6, certificado_validade),
                          certificado_cnpj = COALESCE($7, certificado_cnpj),
                          certificado_em = now(), atualizado_em = now()
                    WHERE casa_id = $1`,
                  [dono.casaId, pfxCifrado.dado, pfxCifrado.versao, senhaCifrada.dado, senhaCifrada.versao,
                   meta?.validade ?? null, meta?.cnpj ?? null],
                );
                aviso = 'Certificado salvo. Agora você pode emitir notas fiscais direto na SEFAZ.';
              }
            }
          }
        } catch (e) {
          erro = 'Não consegui ler o arquivo enviado. Tente de novo.';
        }
      }
    }
    // lê o estado atual do certificado (metadados públicos, nunca o .pfx nem a senha)
    // usa as mesmas colunas que notas.js lê (certificado_cifrado, certificado_chave)
    const row = (await consulta(
      `SELECT certificado_cifrado, certificado_chave, certificado_senha, certificado_senha_chave,
              certificado_validade, certificado_cnpj, ambiente
       FROM fiscal_config WHERE casa_id = $1`, [dono.casaId])).rows[0];
    let r = { tem: false, cnpj: null, validade: null, nome: null, ambiente: 'homologacao' };
    if (row?.certificado_cifrado && row?.certificado_senha) {
      const b64 = decifra(row.certificado_cifrado, row.certificado_chave);
      const senha = decifra(row.certificado_senha, row.certificado_senha_chave);
      if (b64 && senha !== null) {
        try {
          const cert = abreCertificado(Buffer.from(b64, 'base64'), senha);
          r = { tem: true, cnpj: cert.cnpj ?? row.certificado_cnpj, validade: cert.validade ?? row.certificado_validade, nome: cert.nome, ambiente: row.ambiente ?? 'homologacao' };
        } catch {
          // .pfx cifrado existe mas não abre — mostra o que temos da última validação
          r = { tem: true, cnpj: row.certificado_cnpj, validade: row.certificado_validade ? new Date(row.certificado_validade) : null, nome: null, ambiente: row.ambiente ?? 'homologacao' };
        }
      }
    }
    pagina(res, (n) => paginaCertificado({ dono, plano: dono.plano, nonce: n, form: tokenDoForm(req), r, aviso, erro }));
  }

  return async function trata(req, res, url) {
    const c = url.pathname.replace(/\/+$/, '');
    if (c !== '/empresa/certificado' && c !== '/empresa/recebimentos' && c !== '/empresa/codigos') return false;
    if (!['GET', 'POST'].includes(req.method)) { res.writeHead(405).end(); return true; }
    const dono = await donoOuEntrar(req, res);
    if (!dono) return true;
    if (c === '/empresa/certificado') await certificado(req, res, dono);
    else if (c === '/empresa/recebimentos') await recebimentos(req, res, dono);
    else await codigos(req, res, dono, url);
    return true;
  };
}
