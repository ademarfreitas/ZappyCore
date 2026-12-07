import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { confereAssinatura, confereTokenDeVerificacao, enviaTexto, enviaSaidas } from './whatsapp.js';
import { inicia, saudacao, responde as passoDaConversa, terminou } from './conversa.js';
import { carregaConversa, salvaConversa, jaProcessada, limpaVelhos } from './estado.js';
import { salvaCasa, contaMensagem, casaDe } from './casa.js';
import { temBanco, comTrava, semAcentoSql } from './banco.js';
import {
  criaLink, entraComLink, leSessao, encerraSessao, encerraTodas,
  limpaAcessos, cookie, cookieDeSessao, cookieVazio,
} from './acesso.js';
import { demoAberta, demoPronta, entraNaDemo, esperaMontagem } from './demo.js';
import { painel as dadosDoPainel, informaCaixa, paraCobrar } from './consultas.js';
import { paginaPainel, paginaSimples, topo, moldura, SCRIPT, ABAS } from './html.js';
import { paginaRelatorio, paginaRelatorios, csvDoRelatorio, tabelaDoRelatorio, paginaTrancada } from './html-relatorios.js';
import { paginaEquipe, paginaMembro, paginaSemAcesso, paginaPerfis } from './html-equipe.js';
import { validaServico, salvaServico, servicoDaCasa, valoresDoServico, relServicos, catalogoParaOrcamento } from './servicos.js';
import { paginaServicos, paginaServico } from './html-servicos.js';
import { validaProposta, criaProposta, atualizaProposta, listaPropostas, propostaDaCasa, valoresDaProposta, enviaProposta, abreLink,
  aprovaProposta, recusaProposta, cancelaProposta, faturaDaCasa, linkDaFatura } from './propostas.js';
import { paginaPropostas, paginaFormProposta, paginaProposta, paginaFaturaDono, paginaLinkPronto, paginaOrcamentoPublico,
  paginaFaturaPublica, paginaLinkInvalido } from './html-propostas.js';
import { payloadPix, qrSvg } from './pix.js';
import { paginaFinanceiro, csvDoFinanceiro, tabelaDoFinanceiro } from './html-financeiro.js';
import { xlsxDaTabela, cabecalhosDoArquivo, modeloXlsx, textoDaPlanilha, csvDaTabela } from './planilha.js';
import { periodo as periodoDoCodigo } from './consultas.js';
import { financeiro as dadosDoFinanceiro, mesDe, horizonteDe, ABAS as ABAS_FIN } from './financeiro.js';
import { relatorio as dadosDoRelatorio, RELATORIOS } from './relatorios.js';
import { textoDoRelatorioPedido, textoMenuRelatorios, textoParaCobrar } from './relatorios-texto.js';
import {
  cadastraProduto, entradaDeEstoque, contagemDeEstoque, defineMinimo, achaProduto, avisoDeEstoque, candidatosDeProduto,
} from './estoque.js';
import { textoDoRelatorio } from './relatorio.js';
import { interpreta, completa, perguntaDoQueFalta, qualRelatorio, respostaDaForma, faltaNaVenda } from './parser.js';
import { criaFixa, garanteFixas, listaFixas, encerraFixa, textoDaFixa, textoDasFixas } from './fixas.js';
import {
  registraVenda, registraGasto, registraRecebimento, registraAtraso, pagaContaAberta, cadastraNome, recebeTitulo, pagaTitulo,
  confirmaVenda, confirmaGasto, confirmaRecebimento, confirmaAtraso, confirmaPagamento, confirmaCadastro, textoSemEstoque,
} from './registro.js';
import { consulta } from './banco.js';
import { hoje as hojeNoBrasil } from './data.js';
import { erroSemDados } from './log.js';
import { pode, noLimite, textoTrancado, textoDosPlanos, RECURSOS, planoQueTem, podeLancar, textoSemPlano, PLANOS } from './planos.js';
import { planoDaCasa, iniciaTeste, quantos } from './assinatura.js';
import { paginaPlanos } from './html-planos.js';
import { paginaEmpresa } from './html-empresa.js';
import { FORMULARIOS, validaCadastro, cadastraPessoa, produtoExistente, criaProduto, comparaProduto, concilia, clienteDaCasa, valoresDoCliente, atualizaCliente } from './cadastro.js';
import { paginaCliente } from './html-cliente.js';
import { JS_MUNICIPIOS } from './municipios.js';
import { ESTILO_CADASTRO, corpoConciliacao } from './html-cadastro.js';
import { paginaEntrar, paginaSenha, paginaSegundaEtapa } from './html-login.js';
import { estadoMfa, preparaMfa, confirmaMfa, desativaMfa, resolveDesafio, infoDoDesafio } from './mfa.js';
import { ERROS_DO_ENVIO as ERROS_DO_CODIGO } from './codigo-telefone.js';
import { limpaCodigos, guardaEmail } from './login.js';
import { entraComSenha, contaDe, defineSenha, MINUTOS_TRAVADO } from './senha.js';
import { paginaTermos, paginaPrivacidade, textoDoAceite, BOTOES_ACEITE } from './juridico.js';
import { precisaAceite, registraAceite, apagaTudo, exportaTudo, abreSolicitacao } from './titular.js';
import { enviaBotoes, comPrefixo, enviaModelo, comLote } from './whatsapp.js';
import { mandaLembretes } from './lembretes.js';
import { transcreve, temVoz } from './voz.js';
import { leDocumento, temLeitura, LeituraRecusada } from './leitura.js';
import { planoDoRegistro, registraLeitura, textoDaLeitura, textoRepetido, MOTIVO } from './registro-leitura.js';
import { usoDoMes, contaUso, tokensDe } from './uso-ia.js';
import {
  novaOperacao, gravaOperacao, ultimaOperacao, desfazOperacao, caixaAntes, privadoDe,
  resumoDaOperacao, precisaConfirmar, CORRIGIVEIS, MOTIVO_NAO_DESFEZ, listaOperacoes, operacao as operacaoPorId,
} from './operacoes.js';
import { respondePergunta } from './perguntas-dados.js';
import { pergunta as perguntaAoAnalista, pedeAnalise, textoCotaCheia } from './analista/analista.js';
import { textoCobranca, linkDeCobranca } from './negocio.js';
import { leCsv, importa, modeloCsv, resumoDaImportacao, qualPlanilha, numeroDito } from './importar.js';
import { validaVenda, opcoesDaVenda, tituloAReceber, tituloAPagar } from './lancar.js';
import { SLOTS as SLOTS_GUIADOS, respondeSlot, perguntaDoSlot, proximoPasso } from './venda-guiada.js';
import { acessoDe, permissaoDaRota, permissaoDaIntencao, textoSemPermissao, cargosQueAtribui, cargosQueConfigura, podeConceder, perfisDaCasa, salvaPerfil, restauraPerfil } from './perfis.js';
import { validaMembro, adicionaMembro, atualizaMembro, equipeDaCasa, membroDaCasa, valoresDoMembro, funcionarioDaPessoa, vendedoresDaCasa } from './equipe.js';
import { blocoVenda, corpoReceber, corpoPagar, ESTILO_LANCAR } from './html-lancar.js';
import { baixaMidia, MidiaGrande } from './midia.js';
import { dadosDaEmpresa, salvaEmpresa, valida, proximoCampo, quantosFaltam, textoDaEmpresa, CAMPOS as CAMPOS_EMPRESA, validaLogo, logoDaEmpresa, salvaLogo } from './empresa.js';
import { qualPergunta, ehPergunta, RECURSO_DA_PERGUNTA, textoNaoEntendi } from './perguntas.js';
import { simula, qualCenario } from './cenario.js';
import { paginaPergunta, paginaHistorico } from './html-perguntas.js';
import { createHash } from 'node:crypto';
import { rotasFiscais } from './fiscal/web.js';
import { rotasAdmin } from './admin-web.js';
import { rotasDaAssinatura } from './pagamento/web.js';
import { rotasDoContador } from './contabil/web.js';
import { rotasDoPdv } from './pdv/web.js';
import { liquidaRecebiveis } from './pdv/config.js';
import { caixasAbertos } from './pdv/relatorio.js';
import { expiraCobrancas } from './pdv/maquininha.js';
import { rotasDoCrm, crmDaFicha } from './crm/web.js';
import { respostaCrm } from './crm/zap.js';
import { rotasDaEmpresaConfig } from './empresa-config.js';
import { rotasDaCobranca } from './cobranca/web.js';
import { rodaRegua, ehSair, descadastraPorTelefone, textoDoDescadastro } from './cobranca/regua.js';
import { rotasDeCompras } from './compras/web.js';
import { rotasDeEstoque } from './estoque-web.js';
import { registraAviso, avisosRecentes, naoLidos, marcaLidos, preferenciaDeAvisos, salvaPreferenciaDeAvisos, PREFERENCIAS } from './avisos.js';
import { dadosDoDia, textoDoDia, rodaAgenda, resumoDaCasa, salvaResumo, DESTINOS as DESTINOS_DO_RESUMO } from './diario.js';
import { blocoCrmDaFicha } from './html-crm.js';
import { fechamentoDoMes, textoDoFechamento } from './contabil/apuracao.js';
import { assinaturaDaCasa, textoDaAssinatura } from './pagamento/assinaturas.js';
import { primeirosPassos, ocultaPassos } from './passos.js';
import { contaNoPlano, textoDoLimite, SEMPRE_LIBERADO, avisaHoje, textoDoUsoJusto } from './uso-whatsapp.js';
import { usoJusto, proativo, enviadasDaCasa, precos, cabeNoTeto } from './envios.js';
import {
  geraPropostas, decide as decideProposta, leResposta, textoDaLista, textoDaDecisao, historicoDePropostas, agentesDaCasa, salvaAgentes, tiposAtivos,
  TIPOS as TIPOS_DE_AGENTE, ORDEM as ORDEM_DOS_AGENTES,
} from './agentes.js';
import { PACOTES, compraPacote, saldoDeCreditos, comprasDePacote, extratoDeCreditos } from './creditos.js';
import { quemGere, empresasDoGrupo, consolidado, validaEmpresa, criaEmpresa, entraNaEmpresa } from './empresas.js';
import { paginaEmpresas } from './html-empresas.js';
import { dadosDoComando, lancamentosDaLinha } from './comando.js';
import { dreGerencial, unidadesDe, centrosDaCasa, criaCentrosSugeridos, criaCentro, mapeiaCategoria, categoriasDeGasto } from './gerencial.js';
import { paginaComando, paginaDreGerencial, paginaLancamentos, paginaCentros } from './html-comando.js';
import { defineLimite, creditoDoCliente, defineRegraDeAtraso } from './credito.js';
import { geraOrcamento, defineOrcado, orcadoRealizado } from './orcamento-gerencial.js';
import { projecao12, cenarioDe } from './projecao12.js';
import { comoFoiOMes, textoDoMes, narrativa } from './copiloto.js';
import { abreTarefa, atualizaTarefas, tarefasDaCasa, atribui, conclui, textoDaTarefa, marcaEncaminhada } from './tarefas.js';
import { vendaPrecisaAprovar, dadosDoPedido, executaVendaAprovada } from './alcada-venda.js';
import { alcadasDaCasa, validaAlcadas, salvaAlcadas, aprova as aprovaAlcada, precisa as precisaAprovacao, pede as pedeAprovacao, decide, aprovacoesDaCasa, textoDoPedido as textoDoPedidoAprovacao, registraExecutor } from './aprovacoes.js';
import { trilha, audita } from './auditoria.js';
import { ehMesFechado, mensagemMesFechado } from './fechamento.js';
import { validaContrato, criaContrato, contratosDaCasa, receitaRecorrente, aplicaReajustes, encerraContrato } from './contratos.js';
import { comissoesDoMes, defineRegra, defineMeta, lancaComissoes } from './comissoes.js';
import { importaExtrato, importaCsv, formatoDaCasa, pendentesComSugestao, concilia as conciliaExtrato, conciliaAutomatico } from './conciliacao.js';
import { sugestoesPontuadas, aceitaEmLote, regrasDaCasa, criaRegra, apagaRegra } from './conciliacao-regras.js';
import { taxasContratadas, salvaTaxaContratada, apagaTaxaContratada } from './pdv/recebiveis.js';
import { sugestoesDoExtrato, sugereRepasse, confirmaRepasse, desfazRepasse, repassesRecentes, aReceberPorDia } from './pdv/repasse.js';
import { paginaParceiroContador } from './html-parceiro-contador.js';
import { validaTokenPortal, dadosDoPortal } from './portal-cliente.js';
import { paginaPortalCliente } from './html-portal-cliente.js';
import { criaChave, chavesDaCasa, revogaChave, autentica as autenticaApi, respondeApi, criaWebhook, webhooksDaCasa, apagaWebhook, disparaEvento, entregaFila, EVENTOS as EVENTOS_API } from './api-publica.js';
import { sugestoes, criaPedido, pedidosDaCasa, pedidoDaCasa, mudaSituacao, textoDoPedido as textoDoPedidoCompra } from './reposicao.js';
import { paginaOrcamento, paginaProjecao, paginaMes, paginaTarefas, paginaAprovacoes, paginaAuditoria, paginaContratos, paginaComissoes, paginaConciliacao, paginaMaquininha, paginaIntegracoes, paginaReposicao, paginaSugestoes, paginaCreditos } from './html-gestao2.js';
import { pedeAjuda, achaAjuda, textoDaAjuda } from './ajuda.js';
import { depoimentosPublicados } from './depoimentos.js';
import { codigoDoTexto, registraIndicacao, resumoDaIndicacao, textoDaIndicacao } from './indicacao.js';
import { codigoDeParceiroDoTexto, vinculaParceiro } from './parceiros.js';
import { rotasDosParceiros } from './parceiros-web.js';
import { rotasDoEscritorio } from './escritorio/web.js';
import { rotasDaMigracao } from './migracao-web.js';
import { paginaInicio, paginaSegmento, paginaComecar, robots, sitemap } from './html-site.js';
import { configDaCasa, notasDasVendas, vendaParaNota, rascunhoDaVenda, emite as emiteNota, pendenciasDa, notaDaCasa, listaNotas, marcaAvisado, cancela as cancelaNota } from './fiscal/notas.js';
import { MODELOS } from './fiscal/regras.js';

const LIMITE_DIARIO = Number(process.env.LIMITE_DIARIO ?? 400);
const APP_URL = (process.env.APP_URL
  ?? 'https://financas-262049991504.southamerica-east1.run.app').replace(/\/$/, '');
// data no fuso do usuário, nunca UTC — ver src/data.js
const hojeISO = () => hojeNoBrasil();

const dinheiroBR = (x) =>
  `R$ ${Number(x).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const PORTA = Number(process.env.PORT ?? 8080);
const CAMINHO = '/api/whatsapp';
const LIMITE_CORPO = 1_000_000;
// acima disto nem ler e descartar vale a pena: aí sim a conexão cai
const LIMITE_DESCARTE = 20_000_000;

function corpoCru(req) {
  return new Promise((resolve, reject) => {
    const partes = [];
    let total = 0;
    let estourou = false;
    req.on('data', (parte) => {
      total += parte.length;
      if (estourou) { if (total > LIMITE_DESCARTE) req.destroy(); return; }
      if (total > LIMITE_CORPO) {
        // Não derruba a conexão aqui: quem chamou responde com a mensagem
        // (413). Derrubar fazia o navegador mostrar "conexão interrompida" em
        // vez de "arquivo grande demais". O resto do corpo é lido e jogado fora.
        estourou = true;
        partes.length = 0;
        reject(Object.assign(new Error('corpo grande demais'), { grande: true }));
        return;
      }
      partes.push(parte);
    });
    req.on('end', () => resolve(Buffer.concat(partes)));
    req.on('error', reject);
  });
}

/** Formulário que não deu para ler: grande demais (413) ou corrompido (400). */
function corpoRecusado(res, erro) {
  if (!erro?.grande) { res.writeHead(400).end(); return; }
  res.writeHead(413, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(paginaSimples({
    titulo: 'Envio grande demais', mensagem: 'O envio passou do limite de 1 MB',
    detalhe: 'Nada foi gravado. Se era um logo ou uma planilha, use um arquivo menor.',
    extra: '<div style="margin-top:18px"><a class="bt" href="/painel">Voltar ao painel</a></div>',
  }));
}

/** GET: a Meta valida a URL uma vez, na hora de salvar o webhook. */
function verificacao(res, url) {
  const modo = url.searchParams.get('hub.mode');
  const token = url.searchParams.get('hub.verify_token');
  const desafio = url.searchParams.get('hub.challenge');

  if (modo === 'subscribe' && confereTokenDeVerificacao(token)) {
    // Texto puro, só o desafio. JSON aqui faz a validação falhar.
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end(desafio ?? '');
    console.log('webhook verificado pela Meta');
    return;
  }
  console.warn('verificação recusada: token não confere');
  res.writeHead(403).end();
}

/** POST: chegou mensagem. */
async function recebimento(req, res) {
  let corpo;
  try {
    corpo = await corpoCru(req);
  } catch {
    res.writeHead(400).end();
    return;
  }

  if (!confereAssinatura(corpo, req.headers['x-hub-signature-256'])) {
    console.warn('assinatura inválida — descartado');
    res.writeHead(401).end();
    return;
  }

  // Processa ANTES de responder. No Cloud Run a CPU só existe enquanto a
  // requisição está aberta: o que roda depois do 200 fica estrangulado — e ler
  // uma foto leva segundos. Se a Meta reenviar por demora, o dedupe
  // (jaProcessada) descarta a repetida; o 200 sai de qualquer jeito.
  try {
    await processa(JSON.parse(corpo.toString('utf8')));
  } catch (erro) {
    console.error('falha ao processar:', erroSemDados(erro));
  }
  res.writeHead(200).end();
}

/**
 * Uma fila por telefone. Cada mensagem chega num POST separado e era tratada
 * na hora, em paralelo: "vendi 3 camisetas pro Zé" e, logo depois, "chegou 300
 * do Zé" corriam juntas — o recebimento procurava o Zé antes de a venda gravar
 * o cliente, e o pagamento se perdia. Mensagens da mesma pessoa agora seguem a
 * ordem de chegada; pessoas diferentes continuam em paralelo.
 *
 * A fila é do processo; entre instâncias do Cloud Run quem ordena é a trava no
 * banco (comTrava em banco.js). As duas juntas: a fila evita que uma instância
 * ocupe várias conexões de trava com o mesmo telefone.
 */
const filas = new Map();
function naFila(telefone, tarefa) {
  const anterior = filas.get(telefone) ?? Promise.resolve();
  const esta = anterior.catch(() => {}).then(tarefa);
  filas.set(telefone, esta);
  esta.catch(() => {}).finally(() => { if (filas.get(telefone) === esta) filas.delete(telefone); });
  return esta;
}

async function processa(evento) {
  for (const entrada of evento?.entry ?? []) {
    for (const mudanca of entrada?.changes ?? []) {
      const valor = mudanca?.value ?? {};
      if (valor.statuses) {
        // Recibo de entrega. Registra para não parecer que o POST sumiu.
        console.log(`recibo: ${valor.statuses.map((s) => s.status).join(', ')}`);
        continue;
      }
      for (const mensagem of valor.messages ?? []) {
        if (await jaProcessada(mensagem.id)) {
          console.log('repetida, ignorada');
          continue;
        }
        // fila na instância + trava no banco: ordem garantida mesmo com várias instâncias
        // tudo o que o bot responder a esta mensagem sai junto (cada mensagem é cobrada)
        await naFila(mensagem.from, () => (temBanco()
          ? comTrava(`whatsapp:${mensagem.from}`, () => comLote(() => responde(mensagem, valor)))
          : comLote(() => responde(mensagem, valor))));
      }
    }
  }
}

// A Meta manda pelo mesmo webhook coisas que não são conversa. "system" chega
// quando o cliente troca de número ou de identificador (changelog de 11/08/2026).
const SILENCIOSAS = new Set(['system', 'reaction', 'revoke', 'edit', 'ephemeral', 'unsupported', 'request_welcome']);
const NOME_DO_TIPO = {
  image: 'sua foto', audio: 'seu áudio', voice: 'seu áudio', video: 'seu vídeo', document: 'seu documento',
  sticker: 'sua figurinha', location: 'sua localização', contacts: 'o contato', button: 'sua resposta',
};
const SIM = /^(sim|s|isso|confirm\w*|pode( sim| lan[cç]ar| desfazer)?|correto|certo|ok,? pode)[.!]*$/i;
const NAO = /^(n[aã]o|nao|n|cancela\w*|deixa|esquece|mant[eé]m)[.!]*$/i;
const AGRADECIMENTO = /^(ok+|okay|blz|beleza|certo|show|top|perfeito|[oó]timo|legal|valeu|vlw|obrigad[oa]|obg|brigad[oa]|tks|thanks|entendi|combinado|t[aá] bom|tudo bem|tudo certo|👍|🙏|😊|👌|✅|❤️)(\s+(ok|obrigad[oa]|valeu|👍|🙏))*[\s.!]*$/iu;

// áudio vira texto (voz.js); foto e PDF viram lançamento (leitura.js)
const MIDIA = new Set(['audio', 'image', 'document']);

/** Tira o que a pessoa mandou, seja texto livre ou toque em botão/lista. */
function entradaDe(mensagem) {
  if (mensagem.type === 'text') {
    return { tipo: 'texto', texto: mensagem.text?.body ?? '' };
  }
  if (mensagem.type === 'interactive') {
    const escolha = mensagem.interactive?.button_reply ?? mensagem.interactive?.list_reply;
    if (escolha) return { tipo: 'escolha', id: escolha.id, texto: escolha.title };
  }
  // botão de resposta rápida de uma mensagem-modelo (o "SAIR" da cobrança
  // automática): chega como type 'button' e vale como o texto escrito
  if (mensagem.type === 'button' && mensagem.button?.text) return { tipo: 'texto', texto: mensagem.button.text };
  return null;
}

/**
 * Log não guarda conteúdo. O que a pessoa gasta, com quem e onde é a coisa mais
 * privada do produto; não pode ficar 30 dias no Cloud Logging só para ajudar a
 * depurar. Telefone vai mascarado, e o texto só com LOG_CONTEUDO=1 ligado à mão.
 */
const LOG_CONTEUDO = process.env.LOG_CONTEUDO === '1';
const mascara = (tel) => (tel ? `…${String(tel).slice(-4)}` : '—');

async function responde(mensagem, valor) {
  const de = mensagem.from;
  const entrada = entradaDe(mensagem);
  const detalhe = LOG_CONTEUDO
    ? `: ${entrada?.texto ?? '—'}`
    : ` (${entrada?.texto?.length ?? 0} car.)`;
  console.log(`[${mensagem.type}] ${mascara(de)}${detalhe}`);

  if (!entrada && !MIDIA.has(mensagem.type)) {
    // Não é conversa: aviso de troca de número, reação com emoji, mensagem
    // apagada. Responder a isso é o bot falando sozinho.
    if (SILENCIOSAS.has(mensagem.type)) return;
    const nome = NOME_DO_TIPO[mensagem.type] ?? 'esse tipo de mensagem';
    await enviaTexto(de, `Recebi ${nome}, mas isso eu não leio. Pode escrever, mandar áudio ou a foto da nota? Ex.: _vendi 500 pro João_`);
    return;
  }

  // Limite diário: avisa uma vez e depois fica quieto, para não gastar mensagem
  // nem chamada de modelo com quem está em laço.
  const uso = await contaMensagem(de, LIMITE_DIARIO);
  if (uso.acima) {
    console.warn('acima do limite, ignorado');
    if (uso.primeira) {
      await enviaTexto(de, `Hoje você já mandou ${LIMITE_DIARIO} mensagens, o limite diário. Amanhã eu volto a responder normalmente. ` +
        'Nada do que você lançou antes se perdeu. Se isto foi engano (ou seu negócio precisa de mais), mande _pedido:_ e o que precisa.');
    }
    return;
  }

  // Limite do plano por mês (Essencial: 50 mensagens). Avisa uma vez por dia;
  // "planos", "senha" e os direitos de dados passam sempre (uso-whatsapp.js).
  if (temBanco() && !SEMPRE_LIBERADO.test(entrada?.texto ?? '')) {
    const quem = await casaDe(de).catch(() => null);
    if (quem) {
      const plano = await planoDaCasa(quem.casa_id, hojeISO());
      const limite = plano.limites?.whatsapp ?? Infinity;
      const u = await contaNoPlano(quem.casa_id, hojeISO().slice(0, 7), limite, hojeISO()).catch(() => ({ acima: false }));
      if (u.acima) {
        console.warn('acima do limite de mensagens do plano');
        if (u.avisar) await enviaTexto(de, textoDoLimite(limite, plano, APP_URL));
        return;
      }
      // plano sem limite: as respostas do mês não passam do uso justo (% do preço do plano, envios.js)
      const justo = await usoJusto(quem.casa_id, plano, PLANOS[plano.codigo]?.mensal).catch(() => ({ acima: false }));
      if (justo.acima) {
        console.warn('acima do uso justo do WhatsApp');
        if (await avisaHoje(quem.casa_id, hojeISO().slice(0, 7), hojeISO()).catch(() => false)) await enviaTexto(de, textoDoUsoJusto(APP_URL));
        return;
      }
    }
  }

  if (mensagem.type === 'image' || mensagem.type === 'document') return await leDocumentoRecebido(de, mensagem);
  if (mensagem.type === 'audio') {
    // o áudio vira texto e segue o caminho do texto: cadastro, lançamento,
    // pedidos — tudo funciona falando. A resposta começa com o que foi entendido.
    const falado = await ouve(de, mensagem);
    if (!falado) return;
    return await comPrefixo(`🎤 _${falado.texto.slice(0, 300)}_\n\n`, () => conversa(de, falado, 'audio'));
  }
  return await conversa(de, entrada);
}

async function conversa(de, entrada, origem = 'texto') {
  let estado = await carregaConversa(de);

  // SAIR de quem recebeu cobrança automática (cobranca/regua.js): o cliente
  // da empresa para de receber cobrança e campanha. Só quando o número já foi
  // cobrado pelo Zappy — senão o "sair" é de outra conversa — e nunca no meio
  // das perguntas da empresa, onde "sair" é parar de responder.
  if (temBanco() && entrada?.tipo === 'texto' && ehSair(entrada.texto) && !estado?.empresa?.campo) {
    const empresas = await descadastraPorTelefone(de).catch((e) => { console.error('descadastro:', e.message); return []; });
    if (empresas.length) {
      console.log(`descadastro da cobrança: ${mascara(de)}`);
      await enviaTexto(de, textoDoDescadastro(empresas));
      return;
    }
  }

  // Direitos do titular: valem em qualquer ponto, até sem aceite dos termos
  // novos — ninguém pode ficar preso sem conseguir sair.
  if (await direitos(de, entrada, estado)) return;

  // Primeira mensagem de um número novo: começa o onboarding.
  // O estado só avança se a pergunta chegou — senão a pessoa responderia algo
  // que nunca viu, e a conversa desencontra em silêncio.
  if (!estado) {
    // Adicionado pela Minha Equipe: o número já é de uma empresa. Não pode cair
    // no cadastro de empresa nova — salvaCasa acharia a pessoa pelo número e
    // sobrescreveria o nome e o ramo da empresa com o que o funcionário digitasse.
    const membro = temBanco() ? await casaDe(de) : null;
    if (membro) {
      const empresa = (await consulta('SELECT negocio_nome FROM casa WHERE id = $1', [membro.casa_id])).rows[0]?.negocio_nome;
      const pronto = { ...inicia(), passo: 'pronto', conta: { ...inicia().conta, titular: membro.nome, negocioNome: empresa ?? null } };
      const oi = `Oi, ${membro.nome.split(' ')[0]}! Você faz parte da equipe${empresa ? ` da *${empresa}*` : ''} no *Zappy Core*. ` +
        'Por aqui você registra vendas, gastos e recebimentos, e pede o painel.';
      const saiu = await precisaAceite(de)
        ? await enviaSaidas(de, [{ tipo: 'botoes', corpo: `${oi}\n\n${textoDoAceite(APP_URL)}`, botoes: BOTOES_ACEITE }])
        : await enviaSaidas(de, [{ tipo: 'texto', corpo: `${oi} Ex.: _vendi 3 camisetas pro João_` }]);
      if (saiu) await salvaConversa(de, pronto);
      return;
    }
    const indicacao = codigoDoTexto(entrada.texto);
    // o código do parceiro (parceiros.js) viaja junto, como o da indicação
    const parceiro = codigoDeParceiroDoTexto(entrada.texto);
    if (await enviaSaidas(de, [saudacao(APP_URL)])) {
      await salvaConversa(de, { ...inicia(), ...(indicacao ? { indicacao } : {}), ...(parceiro ? { parceiro } : {}) });
    }
    else console.warn('saudação não saiu; conversa não iniciada');
    return;
  }

  if (terminou(estado)) {
    // Portão: quem ainda não aceitou a versão atual dos termos não lança nada.
    if (temBanco() && await precisaAceite(de)) {
      const t = (entrada.texto ?? '').trim();
      if (entrada.id === 'termos_aceito' || /^(aceito|concordo)\b/i.test(t)) {
        await registraAceite(de);
        await enviaTexto(de, 'Obrigado! Pode seguir mandando seus lançamentos.');
      } else {
        await enviaBotoes(de, textoDoAceite(APP_URL, true), BOTOES_ACEITE);
      }
      return;
    }
    const pedido = (entrada.texto ?? '').trim();
    if (entrada.id?.startsWith('leitura_')) {
      await botaoDaLeitura(de, entrada.id, estado);
      return;
    }
    if (entrada.id === 'forma_vista' || entrada.id === 'forma_prazo') {
      await lancamento(de, `__${entrada.id}`, estado, { origem });
      return;
    }
    // toques nas listas da venda guiada: pagamento, cliente, parcelas, produto
    if (/^(pag|cli|parc|prod)_[a-z0-9]+$/.test(entrada.id ?? '')) {
      await lancamento(de, `__${entrada.id}`, estado, { origem });
      return;
    }
    // resposta a uma confirmação pendente (botão ou "sim"/"não" escrito)
    const pend = estado.pendente && Date.now() < estado.pendente.ate ? estado.pendente : null;
    // "O que tem na planilha?" — botão, ou a palavra escrita
    if (pend?.tipo === 'importar') {
      const t = pedido.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
      const qual = entrada.id?.startsWith('imp_') ? entrada.id.slice(4)
        : /\bprodutos?\b/.test(t) ? 'produtos' : /\bfornecedor(es)?\b/.test(t) ? 'fornecedores' : /\bclientes?\b/.test(t) ? 'clientes' : null;
      if (qual && QUAIS_IMPORTAVEIS.has(qual)) { await importacaoPendente(de, estado, pend, qual); return; }
    }
    if (entrada.id?.startsWith('op_') || entrada.id?.startsWith('lanc_')) {
      await botaoDeOperacao(de, entrada.id, estado, pend);
      return;
    }
    if (pend && SIM.test(pedido)) { await botaoDeOperacao(de, pend.tipo === 'desfazer' ? 'op_desfazer' : 'lanc_ok', estado, pend); return; }
    if (pend && NAO.test(pedido)) { await botaoDeOperacao(de, pend.tipo === 'desfazer' ? 'op_manter' : 'lanc_nao', estado, pend); return; }
    if (estado.pendente) estado = { ...estado, pendente: null };
    // Pergunta da empresa em aberto: a resposta é o valor do campo, não um
    // lançamento. Sem isto, "Rua das Flores, 123" cairia no parser e voltaria
    // como "não entendi" no meio do preenchimento.
    if (estado.empresa?.campo && await respostaDaEmpresa(de, estado, pedido)) return;
    // "ok", "obrigado", 👍: não pede resposta — e cada resposta é uma mensagem
    // cobrada pela Meta. Só fica quieto quando não há pergunta pendente.
    if (!estado.rascunho?.faltando?.length && AGRADECIMENTO.test(pedido)) {
      console.log('agradecimento: sem resposta');
      return;
    }
    // painel abre a página; relatório responde aqui mesmo
    if (/^(painel|meu painel|abrir painel)$/i.test(pedido)) {
      await mandaOPainel(de);
      return;
    }
    await lancamento(de, pedido, estado, { origem });
    return;
  }

  const { estado: novo, saidas } = passoDaConversa(estado, entrada);

  // Acabou de cadastrar: grava ANTES de dizer "tudo pronto". Confirmar algo que
  // não foi gravado é o pior erro possível — a pessoa segue confiando no que
  // não existe.
  if (terminou(novo) && !terminou(estado)) {
    try {
      const casaId = await salvaCasa(de, novo.conta);
      if (!casaId && temBanco()) throw new Error('salvaCasa não devolveu id');
      if (casaId) await iniciaTeste(casaId, hojeISO());
      if (casaId && novo.indicacao) await registraIndicacao(casaId, novo.indicacao).catch((e) => console.error('indicação no cadastro:', e.message));
      if (casaId && novo.parceiro) await vinculaParceiro(casaId, novo.parceiro).catch((e) => console.error('parceiro no cadastro:', e.message));
      console.log(casaId ? 'cadastro gravado' : 'sem banco: cadastro só na conversa');
    } catch (erro) {
      console.error('falha ao gravar o cadastro:', erroSemDados(erro));
      await enviaTexto(de,
        'Deu um problema pra salvar o seu cadastro. Manda "oi" daqui a pouco que a gente refaz.');
      return; // estado não avança: a pessoa pode tentar de novo
    }
  }

  if (!(await enviaSaidas(de, saidas))) {
    console.warn('resposta não saiu; estado mantido para repetir o passo');
    return;
  }

  await salvaConversa(de, novo);
}

/**
 * Uma mensagem depois do cadastro: venda, gasto, recebimento ou pergunta.
 *
 * Se faltar um dado, o rascunho fica guardado na conversa e a próxima resposta
 * completa ele — é o que faz "vendi 500 cervejas" + "10 reais cada" funcionar.
 */
async function lancamento(telefone, texto, estado, { origem = 'texto', pronto = null, corrige = null, mensagem = null } = {}) {
  const quem = temBanco() ? await casaDe(telefone) : null;
  if (!quem) {
    await enviaTexto(telefone, 'Não achei o seu cadastro. Manda um "oi" que a gente começa.');
    return;
  }

  // contas fixas: mantém as próximas ocorrências lançadas (uma vez por dia)
  await garanteFixas(quem.casa_id, hojeISO()).catch((e) => console.error('contas fixas não geraram:', erroSemDados(e)));

  // toque na lista "Qual X?" do produto: a opção N da lista (o parser conta de 1)
  const escolhaProduto = !pronto && String(texto ?? '').match(/^__prod_(\d{1,2})$/);
  if (escolhaProduto) texto = String(Number(escolhaProduto[1]) + 1);

  let r = pronto ?? interpreta(texto);
  const original = mensagem ?? texto;
  // mensagem nova (não resposta a uma pergunta): só nela se lê a frase atrás
  // de itens do catálogo, cliente e pagamento
  let daFrase = !pronto;
  // "recebi na hora" responde a "já te pagou ou vai pagar depois?" — não é
  // um recebimento novo
  if (!pronto && estado.rascunho?.faltando?.[0] === 'forma' && respostaDaForma(texto)) r = { intencao: 'desconhecido', faltando: [] };

  // Resposta a uma pergunta da venda guiada (pagamento, cliente, parcelas).
  // Não é resposta e é outro lançamento ("paguei 50 de luz")? O rascunho fica
  // para trás. Não é nada? A pergunta vem de novo, com as opções.
  if (!pronto && SLOTS_GUIADOS.has(estado.rascunho?.faltando?.[0])
      && (r.intencao === 'desconhecido' || String(texto ?? '').startsWith('__'))) {
    const a = await respondeSlot(quem.casa_id, estado.rascunho, texto);
    if (!a.ok) {
      const p = await perguntaDoSlot(quem.casa_id, estado.rascunho);
      if (p) await enviaSaidas(telefone, [p]);
      return;
    }
    r = { ...a.r, intencao: 'venda' };
    daFrase = false;
  }

  // Resposta curta a uma pergunta que ficou pendente (as do parser: valor, vencimento…).
  if (r.intencao === 'desconhecido' && estado.rascunho?.faltando?.length && !SLOTS_GUIADOS.has(estado.rascunho.faltando[0])) {
    const completo = completa(estado.rascunho, texto);
    // o pagamento agora é da venda guiada (lista com Pix, cartão, fiado…)
    if (completo.intencao === 'venda') completo.faltando = (completo.faltando ?? []).filter((f) => f !== 'forma');
    if (completo.faltando.length === 0) { r = completo; daFrase = false; }
    else {
      // A resposta pode ter levado à PRÓXIMA pergunta ("vai pagar depois" →
      // "quando vence?"). Guarda o rascunho novo e faz a pergunta dele — antes
      // repetia a mesma pergunta para sempre.
      const avancou = completo.faltando[0] !== estado.rascunho.faltando[0];
      if (avancou) await guardaRascunho(telefone, estado, completo);
      const alvo = avancou ? completo : estado.rascunho;
      if (alvo.faltando[0] === 'forma') {
        await enviaBotoes(telefone, perguntaDoQueFalta(alvo), [
          { id: 'forma_vista', titulo: 'Recebi na hora' }, { id: 'forma_prazo', titulo: 'Vai pagar depois' }]);
      } else {
        await enviaTexto(telefone, perguntaDoQueFalta(alvo));
      }
      return;
    }
  }

  // O plano é lido a cada mensagem: mudou o plano, mudou o acesso na hora.
  const plano = await planoDaCasa(quem.casa_id, hojeISO());
  const trancado = async (recurso) => {
    if (pode(plano, recurso)) return false;
    await guardaRascunho(telefone, estado, null);
    await enviaTexto(telefone, textoTrancado(recurso, plano));
    return true;
  };

  // O perfil manda aqui como no site: cada comando exige uma permissão
  // (perfis.js). Vem depois de completar o rascunho — "vendi 500" + "pro João"
  // é conferido quando vira uma venda, e antes de gravar qualquer coisa.
  const acesso = await acessoDe(quem.casa_id, quem.pessoa_id);
  // comandos de gestão, pelo texto: "feito 12", "aprovar 5" / "recusar 5", "como foi o mês?"
  const cmd = String(mensagem ?? texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/[.!?]+$/, '');
  const mFeito = cmd.match(/^(feito|feita|concluido|concluida)\s*#?(\d{1,6})$/);
  if (mFeito) {
    await guardaRascunho(telefone, estado, null);
    const t = await conclui(quem.casa_id, { numero: Number(mFeito[2]) }, { pessoaId: quem.pessoa_id });
    return await enviaTexto(telefone, t.ok ? `✅ Tarefa #${t.numero} concluída: ${t.titulo}` : `Não achei a tarefa #${mFeito[2]} em aberto.`);
  }
  const mAprova = cmd.match(/^(aprovar|aprovo|aprovado|recusar|recuso|recusado)\s*#?(\d{1,6})$/);
  if (mAprova) {
    await guardaRascunho(telefone, estado, null);
    const sim = mAprova[1].startsWith('aprov');
    const d = await decide(quem.casa_id, { numero: Number(mAprova[2]) }, sim, { pessoaId: quem.pessoa_id, acesso });
    return await enviaTexto(telefone, d.erro && !d.ok ? `⚠️ ${d.erro}` : sim ? `✅ Aprovação #${mAprova[2]} aprovada${d.resultado?.ok ? ' e executada.' : '.'}` : `Aprovação #${mAprova[2]} recusada.`);
  }
  // os agentes (agentes.js): "sugestões" lista as de hoje; "sim 1", "sim todas", "não 2" decidem
  const respProposta = leResposta(cmd);
  if (respProposta || /^(sugestoes|sugestao|minhas sugestoes|ver sugestoes|sugestoes de hoje)$/.test(cmd)) {
    await guardaRascunho(telefone, estado, null);
    if (await trancado('tarefas')) return;
    const hoje = hojeISO();
    if (!respProposta) return await enviaTexto(telefone, textoDaLista(await geraPropostas(quem.casa_id, hoje, { plano })));
    const res = await decideProposta(quem.casa_id, respProposta, {
      hoje, acesso, pessoaId: quem.pessoa_id, appUrl: APP_URL, envia: { texto: enviaTexto, modelo: enviaModelo },
    });
    return await enviaTexto(telefone, textoDaDecisao(res));
  }
  if (/^como (foi|esta|ta|anda|vai) (o |meu )?mes( ate agora)?$/.test(cmd) || /^resumo do mes$/.test(cmd)) {
    await guardaRascunho(telefone, estado, null);
    // traz os gastos fora do padrão: é do Financeiro também (relatórios sozinho não basta)
    if (!acesso.pode('relatorios') || !acesso.pode('financeiro.ver')) return await enviaTexto(telefone, textoSemPermissao(acesso));
    if (await trancado('comparativo')) return;
    const pan = await dadosDoPainel(quem.casa_id, hojeISO()).catch(() => null);
    const res0 = await comoFoiOMes(quem.casa_id, hojeISO(), { acoes: pan?.analise?.acoes ?? [] });
    const casaNome = (await consulta('SELECT negocio_nome FROM casa WHERE id = $1', [quem.casa_id])).rows[0]?.negocio_nome ?? '';
    return await enviaTexto(telefone, await narrativa(textoDoMes(res0), { negocio: casaNome }));
  }
  if (/^(resumo do dia|resumo diario|resumo de hoje|resumo de ontem|como foi ontem)$/.test(cmd)) {
    await guardaRascunho(telefone, estado, null);
    // o resumo do dia mostra caixa, a receber e a pagar: pede o Financeiro também
    if (!acesso.pode('relatorios') || !acesso.pode('financeiro.ver')) return await enviaTexto(telefone, textoSemPermissao(acesso));
    const casaNome = (await consulta('SELECT negocio_nome FROM casa WHERE id = $1', [quem.casa_id])).rows[0]?.negocio_nome ?? '';
    const nome = String(quem.nome ?? '').split(' ')[0];
    return await enviaTexto(telefone, textoDoDia(await dadosDoDia(quem.casa_id, hojeISO()), { nome, empresa: casaNome }));
  }
  if (/^(tarefas|minhas tarefas|alertas|pendencias|pontos de atencao)$/.test(cmd)) {
    await guardaRascunho(telefone, estado, null);
    if (await trancado('tarefas')) return;
    const minhas = acesso.pode('equipe.ver') ? null : acesso.funcionarioId ?? SEM_NINGUEM;
    const ts = await tarefasDaCasa(quem.casa_id, { situacao: 'aberta', responsavelId: minhas, limite: 10 });
    if (!ts.length) return await enviaTexto(telefone, '✅ Nenhuma tarefa em aberto.');
    const ic = { vermelho: '🔴', ambar: '🟡', azul: '🔵' };
    return await enviaTexto(telefone, `📋 *Tarefas em aberto*\n${ts.map((t) => `${ic[t.nivel] ?? '•'} #${t.numero} ${t.titulo}${t.prazo ? ` (até ${String(t.prazo).slice(8, 10)}/${String(t.prazo).slice(5, 7)})` : ''}`).join('\n')}\n\nPara fechar: _feito 12_`);
  }
  const precisa = permissaoDaIntencao(r);
  if (precisa && !acesso.pode(precisa)) {
    await guardaRascunho(telefone, estado, null);
    return await enviaTexto(telefone, textoSemPermissao(acesso));
  }

  // Venda: o rascunho preenchido contra o cadastro da empresa (itens e preços,
  // cliente, forma de pagamento) — e perguntado só no que faltar. Ver venda-guiada.js.
  if (r.intencao === 'venda' && !r.aReceber && !r.recusa) {
    const passo = await proximoPasso(quem.casa_id, r, { texto: original ?? '', daFrase });
    r = passo.r;
    if (passo.texto) {
      await guardaRascunho(telefone, estado, null);
      return await enviaTexto(telefone, passo.texto);
    }
    if (passo.pergunta) {
      await guardaRascunho(telefone, estado, { ...r, hoje: r.hoje ?? hojeISO() });
      if (!(await enviaSaidas(telefone, [passo.pergunta]))) console.warn('pergunta da venda não saiu');
      return;
    }
  }

  // "como faço…?" no WhatsApp: o passo a passo e o link, sem IA e sem chamar o suporte
  if (!pronto && !estado.rascunho && pedeAjuda(texto)) {
    const [artigo] = achaAjuda(texto, { limite: 1 });
    if (artigo) return await enviaTexto(telefone, textoDaAjuda(artigo, await linkPara(telefone, quem, artigo.link).catch(() => null)));
  }

  // Sem plano ativo (teste acabou, plano venceu): somente leitura. Consulta,
  // painel, relatório, "planos", exportar e apagar continuam; lançar, não.
  if (!podeLancar(plano) && INTENCOES_QUE_GRAVAM.has(r.intencao)) {
    await guardaRascunho(telefone, estado, null);
    return await enviaTexto(telefone, textoSemPlano(plano));
  }

  if (r.intencao === 'planos') {
    // o dono recebe o link (já entra logado) para assinar ou trocar; a equipe, só a tabela
    if (!acesso.titular) return await enviaTexto(telefone, textoDosPlanos(plano, APP_URL));
    const a = await assinaturaDaCasa(quem.casa_id).catch(() => null);
    const link = await linkPara(telefone, quem, '/assinatura');
    const cab = a && a.status !== 'cancelada' ? `${textoDaAssinatura(a, APP_URL).split('\n')[0]}\n\n` : '';
    return await enviaTexto(telefone, `${cab}${textoDosPlanos(plano, APP_URL)}\n\nAssinar, pagar ou trocar de plano: ${link}`);
  }
  if (r.intencao === 'indicar') return await enviaTexto(telefone, textoDaIndicacao(await resumoDaIndicacao(quem.casa_id, APP_URL)));
  if (r.intencao === 'crm') {
    if (!pode(plano, 'crm')) return await enviaTexto(telefone, textoTrancado('crm', plano));
    const caminho = { funil: '/crm/funil', oportunidade: '/crm/funil' }[r.acao] ?? '/crm';
    return await enviaTexto(telefone, await respostaCrm(quem.casa_id, r, {
      hoje: hojeISO(), link: await linkPara(telefone, quem, caminho), pessoaId: quem.pessoa_id, soProprias: acesso.soProprias,
    }));
  }
  if (r.intencao === 'contador') {
    if (await trancado('contador')) return;
    const f = await fechamentoDoMes(quem.casa_id, hojeISO().slice(0, 7));
    return await enviaTexto(telefone, textoDoFechamento(f, await linkPara(telefone, quem, '/contador')));
  }

  // Pergunte à sua empresa: resposta só com o que está no banco
  if (r.intencao === 'pergunta') {
    // pergunta que pede análise (por quê, compare, qual vendedor…), que a
    // regra fixa não entende, ou continuação de uma conversa com o analista
    if ((!r.pergunta || pedeAnalise(original) || emConversaComAnalista(estado))
        && await respondeComAnalista(telefone, quem, estado, plano, acesso, original)) return;
    if (!r.pergunta) return await enviaTexto(telefone, textoNaoEntendi(original));
    if (RECURSO_DA_PERGUNTA[r.pergunta.tipo] && await trancado(RECURSO_DA_PERGUNTA[r.pergunta.tipo])) return;
    return await enviaTexto(telefone, await respondePergunta(quem.casa_id, r.pergunta, hojeISO(), { plano, acesso }));
  }
  if (r.intencao === 'simulacao') {
    if (await trancado('projecao')) return;
    if (!r.cenario) {
      return await enviaTexto(telefone, 'Com que valor? Assim eu comparo com o seu caixa:\n' +
        '• _se eu contratar alguém por 3 mil por mês_\n• _se eu cortar 500 de despesa por mês_\n• _se eu comprar uma máquina de 10 mil_');
    }
    return await enviaTexto(telefone, await simula(quem.casa_id, r.cenario, hojeISO()));
  }
  if (r.intencao === 'desfazer') return await pedeDesfazer(telefone, quem, estado);
  if (r.intencao === 'corrigir') return await corrigeUltimo(telefone, quem, estado, r, origem, texto);
  if (r.intencao === 'painel') return await mandaOPainel(telefone);
  if (r.intencao === 'senha') return await mandaLinkDeSenha(telefone);
  if (r.intencao === 'empresa') {
    const dados = await dadosDaEmpresa(quem.casa_id);
    if (!r.completar) return await enviaTexto(telefone, textoDaEmpresa(dados, APP_URL));
    return await perguntaDaEmpresa(telefone, estado, dados, []);
  }
  if (r.intencao === 'cobrancas') {
    if (!pode(plano, 'inadimplencia')) return await enviaTexto(telefone, textoTrancado('inadimplencia', plano));
    return await enviaTexto(telefone, textoParaCobrar(await paraCobrar(quem.casa_id, hojeISO()), APP_URL));
  }
  if (r.intencao === 'relatorio' && r.qual === 'menu') return await enviaTexto(telefone, textoMenuRelatorios());
  if (r.intencao === 'relatorio' && r.qual) {
    if (await trancado(RECURSO_DO_RELATORIO[r.qual] ?? 'relatorio_basico')) return;
    return await mandaRelatorioPedido(telefone, quem, r.qual, r.periodo, plano, acesso);
  }
  if (['produto', 'entrada_estoque', 'contagem', 'minimo'].includes(r.intencao) && await trancado('estoque')) return;
  if (r.intencao === 'relatorio') return await mandaORelatorio(telefone);
  if (r.intencao === 'email') {
    const x = await guardaEmail(quem.pessoa_id, r.email);
    if (x.ok) {
      return await enviaTexto(telefone, `Anotei o seu e-mail: *${x.email}*.\n\n` +
        'Ele é o seu login no computador. Para criar a senha, mande _senha_ que eu mando o link.');
    }
    return await enviaTexto(telefone, x.motivo === 'ja_usado'
      ? 'Esse e-mail já está em outro cadastro. Use outro.'
      : 'Esse e-mail não parece certo. Manda assim: _meu email é ana@gmail.com_');
  }
  if (r.intencao === 'fixas') return await enviaTexto(telefone, textoDasFixas(await listaFixas(quem.casa_id, hojeISO())));
  if (r.intencao === 'nota_fiscal') {
    if (await trancado('fiscal')) return;
    return await notaPeloWhatsApp(telefone, quem, r, plano);
  }
  if (r.intencao === 'fixa_fim') {
    const x = await encerraFixa(quem.casa_id, r.descricao, hojeISO());
    if (x.encerrada) {
      return await enviaTexto(telefone, `Parei a conta fixa *${x.encerrada.descricao ?? 'conta fixa'}* (${dinheiroBR(x.encerrada.valor)} todo dia ${x.encerrada.dia}).` +
        (x.apagadas ? `\nTirei ${x.apagadas} ${x.apagadas === 1 ? 'conta futura' : 'contas futuras'} que ainda não tinham sido pagas.` : ''));
    }
    if (!x.achadas.length) return await enviaTexto(telefone, 'Você não tem conta fixa. Para criar: _aluguel de 1200 todo dia 10_');
    return await enviaTexto(telefone, `${x.varias ? 'Achei mais de uma' : 'Não achei essa'}. Qual delas?\n` +
      x.achadas.map((f) => `• _cancelar conta fixa ${f.descricao ?? f.fornecedor ?? ''}_ — ${dinheiroBR(f.valor)} dia ${f.dia}`).join('\n'));
  }

  // Venda de produto: acha QUAL produto é. Um só (exato ou pelo começo do
  // nome): usa o nome dele — é o que liga a venda ao estoque — e o preço do
  // cadastro, se a pessoa não disse. Vários ("camisetas" com preta e branca):
  // pergunta qual, em vez de gravar um item solto que não baixa estoque.
  if (r.intencao === 'venda' && r.produto && r.quantidade && !r.aReceber) {
    const achados = await candidatosDeProduto(quem.casa_id, r.produto);
    if (achados.length > 1) return await perguntaQualProduto(telefone, estado, r, achados);
    const p = achados[0];
    if (p) {
      r = { ...r, produto: p.nome };
      if (r.faltando[0] === 'precoUnitario' && p.preco > 0) {
        r = { ...r, precoUnitario: p.preco, valor: Math.round(r.quantidade * p.preco * 100) / 100, doCadastro: true };
        r.faltando = faltaNaVenda({ ...r, dia: r.diaVencimento });
      }
    }
  }

  if (r.intencao === 'desconhecido') {
    // não é lançamento mas parece pergunta ("e o mês passado?", "por que
    // caiu?"): o analista tenta antes do "não entendi"
    if (!pronto && (ehPergunta(original) || pedeAnalise(original) || emConversaComAnalista(estado)) && acesso.pode('relatorios')
        && await respondeComAnalista(telefone, quem, estado, plano, acesso, original)) return;
    await guardaRascunho(telefone, estado, null);
    // consulta dita sem jeito de pergunta ("produtos mais vendidos do mês",
    // "faturamento de ontem"): sem número não é lançamento — responde
    const consultaSolta = !pronto && !/\d/.test(String(original ?? '')) && acesso.pode('relatorios')
      ? qualPergunta(original, hojeISO(), { semPerguntar: true }) : null;
    if (consultaSolta) {
      if (RECURSO_DA_PERGUNTA[consultaSolta.tipo] && await trancado(RECURSO_DA_PERGUNTA[consultaSolta.tipo])) return;
      return await enviaTexto(telefone, await respondePergunta(quem.casa_id, consultaSolta, hojeISO(), { plano, acesso }));
    }
    await enviaTexto(telefone,
      'Não entendi. Pode mandar assim:\n' +
      '_vendi 500 pro João_\n_paguei 120 de material_\n_o João me pagou 300_\n' +
      '_tenho que pagar 800 pra Distribuidora dia 10_\n_meu caixa tem 5000_\n\n' +
      'Ou peça _relatório_ para ver como está o mês, ou _painel_ para ver as próximas semanas.');
    return;
  }

  // Valor impossível: diz o porquê em vez de deixar o banco recusar com
  // uma mensagem genérica que manda a pessoa "tentar de novo".
  if (r.recusa) {
    await guardaRascunho(telefone, estado, null);
    await enviaTexto(telefone, r.recusa);
    return;
  }

  // Falta dado: guarda e pergunta.
  if (r.faltando.length) {
    await guardaRascunho(telefone, estado, { ...r, hoje: hojeISO() });
    if (r.faltando[0] === 'forma') {
      await enviaBotoes(telefone, perguntaDoQueFalta(r), [
        { id: 'forma_vista', titulo: 'Recebi na hora' }, { id: 'forma_prazo', titulo: 'Vai pagar depois' }]);
    } else {
      await enviaTexto(telefone, perguntaDoQueFalta(r));
    }
    return;
  }

  await guardaRascunho(telefone, estado, null);
  const hoje = hojeISO();

  // Valor muito fora do que a pessoa costuma lançar: confirma antes de gravar
  // ("5000" onde queria "500" é o erro mais caro de uma conversa).
  if (!r.confirmado && CORRIGIVEIS.has(r.intencao) && r.valor) {
    const motivo = await precisaConfirmar(quem.casa_id, r);
    if (motivo) {
      await salvaConversa(telefone, { ...estado, rascunho: null, pendente: { tipo: 'lancamento', r, origem, mensagem: original, corrige, ate: Date.now() + 30 * 60000 } });
      await enviaBotoes(telefone, `Confirma? *${resumoDaOperacao({ acao: r.intencao, interpretacao: r })}*\n${motivo}`, [
        { id: 'lanc_ok', titulo: 'Confirmar' }, { id: 'lanc_nao', titulo: 'Cancelar' }]);
      return;
    }
  }
  const opId = CORRIGIVEIS.has(r.intencao) || ['caixa', 'entrada_estoque', 'contagem'].includes(r.intencao) ? novaOperacao() : null;
  if (opId) r = { ...r, operacaoId: opId };

  // Produto novo além do limite do plano: recusa o CADASTRO (não há dinheiro
  // em jogo). Cliente e fornecedor nunca são recusados — ver avisoDeLimite.
  if ((r.intencao === 'produto' || r.intencao === 'entrada_estoque') && !(await achaProduto(quem.casa_id, r.nome ?? r.produto))) {
    const jaTem = await quantos(quem.casa_id, 'produtos');
    const l = noLimite(plano, 'produtos', jaTem);
    if (l.cheio) {
      await enviaTexto(telefone, `🔒 Seu plano (${plano.nome}) cadastra até ${l.max} produtos, e você já tem ${jaTem}. ` +
        'Para cadastrar mais, mande _planos_.');
      return;
    }
  }

  if (r.intencao === 'cadastro_fornecedor' || r.intencao === 'cadastro_cliente') {
    const tipo = r.intencao === 'cadastro_fornecedor' ? 'fornecedores' : 'clientes';
    const tabela = r.intencao === 'cadastro_fornecedor' ? 'fornecedor' : 'cliente';
    try {
      const ja = (await consulta(`SELECT 1 FROM ${tabela} WHERE casa_id = $1 AND ${semAcentoSql('nome')} = ${semAcentoSql('$2')}`, [quem.casa_id, r.nome])).rowCount;
      const jaTem = await quantos(quem.casa_id, tipo);
      const l = noLimite(plano, tipo, jaTem);
      if (!ja && l.cheio) {
        await enviaTexto(telefone, `🔒 Seu plano (${plano.nome}) cadastra até ${l.max} ${tipo}, e você já tem ${jaTem}. ` +
          'Lançamentos continuam gravando normalmente. Para cadastrar mais, mande _planos_.');
        return;
      }
      await enviaTexto(telefone, confirmaCadastro(await cadastraNome(quem.casa_id, tabela, r.nome, r.telefone)));
    } catch (erro) {
      console.error('falha ao cadastrar:', erroSemDados(erro));
      await enviaTexto(telefone, 'Não consegui cadastrar agora. Me manda de novo?');
    }
    return;
  }

  try {
    let resposta;
    let efeitos = {}, mudou = true, acao = r.intencao;
    const antes = ['venda', 'gasto', 'nao_pagou'].includes(r.intencao)
      ? { clientes: await quantos(quem.casa_id, 'clientes'), fornecedores: await quantos(quem.casa_id, 'fornecedores') } : null;
    if (r.intencao === 'venda') {
      // quem mandou a mensagem é o vendedor (o site deixa escolher outro)
      const vendedorId = await funcionarioDaPessoa(quem.casa_id, quem.pessoa_id).catch(() => null);
      // desconto (ou preço abaixo do cadastro) acima da alçada: não grava — vira
      // pedido de aprovação, como no site e no PDV (alcada-venda.js)
      const alcada = await vendaPrecisaAprovar(quem.casa_id, r, acesso, plano);
      if (alcada) {
        await guardaRascunho(telefone, estado, null);
        const a = await pedeAprovacao(quem.casa_id, { tipo: 'desconto', valor: alcada.cobrado, descricao: alcada.descricao,
          dados: dadosDoPedido({ ...r, vendedorId }, hoje, quem.pessoa_id) }, quem.pessoa_id);
        await avisaAprovadores(quem.casa_id, a, quem.nome).catch(() => {});
        return await enviaTexto(telefone, `✋ Não registrei ainda: a venda sai ${String(alcada.pct).replace('.', ',')}% abaixo do preço do cadastro (${dinheiroBR(alcada.tabela)} por ${dinheiroBR(alcada.cobrado)}), e a alçada da empresa é ${String(alcada.limite).replace('.', ',')}%.\n\n`
          + `Pedi a aprovação nº ${a.numero} ao proprietário${alcada.gerenteAprova ? ' ou ao gerente' : ''}. Aprovada, a venda é registrada sozinha e eu te aviso.`);
      }
      const x = await registraVenda(quem.casa_id, { ...r, vendedorId }, hoje);
      if (x.ambiguo) return await perguntaQualCliente(telefone, estado, r, x);
      // estoque não cobre: nada foi gravado — explica e não entra no Histórico
      if (x.semEstoque) {
        await guardaRascunho(telefone, estado, null);
        return await enviaTexto(telefone, textoSemEstoque(x));
      }
      // crédito do cliente: nada foi gravado — o motivo e o caminho
      if (x.semCredito) {
        await guardaRascunho(telefone, estado, null);
        return await enviaTexto(telefone, `🔒 Não registrei a venda a prazo: *${x.cliente}* ${x.motivo}\n\nSe ele pagou na hora, mande de novo dizendo a forma (ex.: _no pix_).`);
      }
      efeitos = { novos: x.novos ?? [] };
      disparaEvento(quem.casa_id, 'venda.criada', { numero: x.numero, total: x.total ?? null, origem: 'whatsapp' }).catch(() => {});
      resposta = confirmaVenda(x);
      emiteSozinho(quem.casa_id, { numero: x.numero });
    } else if (r.intencao === 'gasto') {
      // "paguei 500 pra Distribuidora" com conta dela em aberto: é o pagamento
      // da conta, não um gasto novo (senão a mesma saída contaria duas vezes)
      const pg = r.pagou && !r.parcelas && !r.diaVencimento && !r.vencimentoEm
        ? await pagaContaAberta(quem.casa_id, r, hoje, { soValorExato: !r.pagaConta }) : null;
      if (pg) {
        efeitos = { antes: pg.antes };
        acao = 'pagamento';
        resposta = confirmaPagamento(pg);
      } else {
        const x = await registraGasto(quem.casa_id, r, hoje);
        efeitos = { novos: x.novos ?? [] };
        resposta = confirmaGasto(x);
      }
    } else if (r.intencao === 'nao_pagou') {
      // registrar a conta atrasada é de todo plano; o resumo de inadimplência é do Plus
      const x = await registraAtraso(quem.casa_id, r, hoje);
      if (x.ambiguo) {
        return await enviaTexto(telefone, `Tenho mais de um cliente com esse nome: ${x.candidatos.map((c) => `*${c.nome}*`).join(', ')}. Mande de novo com o nome completo.`);
      }
      mudou = x.registrou;
      efeitos = { novos: x.novos ?? [] };
      resposta = confirmaAtraso(x, pode(plano, 'inadimplencia'));
    } else if (r.intencao === 'fixa') {
      const x = await criaFixa(quem.casa_id, r, hoje);
      efeitos = { recorrenteId: x.id, novos: x.novos ?? [] };
      resposta = textoDaFixa(x);
    } else if (r.intencao === 'produto') {
      resposta = textoDoCadastro(await cadastraProduto(quem.casa_id, r));
    } else if (r.intencao === 'entrada_estoque') {
      const x = await entradaDeEstoque(quem.casa_id, r);
      mudou = await marcaEstoque(quem.casa_id, x.produto?.id, opId);
      resposta = textoDaEntrada(x);
    } else if (r.intencao === 'contagem') {
      const x = await contagemDeEstoque(quem.casa_id, r);
      mudou = await marcaEstoque(quem.casa_id, x.produto?.id, opId);
      resposta = textoDaContagem(x);
    } else if (r.intencao === 'minimo') {
      resposta = textoDoMinimo(await defineMinimo(quem.casa_id, r));
    } else if (r.intencao === 'caixa') {
      efeitos = { caixaAntes: await caixaAntes(quem.casa_id) };
      const valor = await informaCaixa(quem.casa_id, r.valor);
      // "tenho 1500 no banco" SUBSTITUI o saldo: deixa claro que é o total
      resposta = `Anotei: *${dinheiroBR(valor)}* como todo o dinheiro do negócio hoje (caixa e banco juntos).\n` +
        'A partir daqui eu somo o que entra e tiro o que sai. Se tiver dinheiro em mais de um lugar, mande a soma: _meu caixa tem 4700_.';
    } else if (r.intencao === 'recebimento') {
      const x = await registraRecebimento(quem.casa_id, r, hojeNoBrasil());
      if (x.ambiguo) return await perguntaQualCliente(telefone, estado, r, x);
      if (x.semCliente || x.semConta) {
        // O dinheiro entrou, mas não baixa conta nenhuma. Não some calado:
        // pergunta se registra como venda recebida (o mais comum), com botão.
        const venda = { intencao: 'venda', valor: r.valor, cliente: x.cliente, aVista: true, quantidade: null, precoUnitario: null,
          produto: null, parcelas: null, diaVencimento: null, faltando: [] };
        await salvaConversa(telefone, { ...estado, rascunho: null, pendente: { tipo: 'lancamento', r: venda, origem, mensagem: original, corrige, ate: Date.now() + 30 * 60000 } });
        await enviaBotoes(telefone,
          `${x.semCliente ? `Não achei ${x.cliente} nas suas vendas` : `${x.cliente} não tinha nada em aberto comigo`}.\n` +
          `Registro os *${dinheiroBR(r.valor)}* como venda recebida de ${x.cliente}?`,
          [{ id: 'lanc_ok', titulo: 'Sim, registrar' }, { id: 'lanc_nao', titulo: 'Não registrar' }]);
        return;
      }
      // o crédito que o excedente gerou: o desfazer tira do saldo do cliente
      efeitos = { antes: x.antes ?? [], ...(x.credito ? { credito: { valeId: x.credito.valeId, valor: x.credito.valor } } : {}) };
      resposta = confirmaRecebimento(x);
    }
    // diário: de onde veio, como entendi, o que mudou (auditoria, desfazer, corrigir)
    if (opId && mudou) {
      await gravaOperacao({ id: opId, casaId: quem.casa_id, pessoaId: quem.pessoa_id, origem, acao,
        interpretacao: r, mensagem: original, efeitos, corrigeId: corrige });
      if (corrige) resposta = `✏️ Corrigido.\n${resposta}`;
      else if (origem === 'audio') resposta += '\n\n_Entendi errado? Mande "desfazer" ou "errei, era 900"._';
    }
    // Algo que a pessoa pediu e eu não consegui fazer tem que ser dito.
    if (r.aviso) resposta += `\n\n${r.aviso}`;
    if (antes) resposta += await avisoDeLimite(quem.casa_id, plano, antes);
    await enviaTexto(telefone, resposta);
  } catch (erro) {
    // mês fechado (059): o banco recusou; dizer por quê, não "manda de novo"
    if (ehMesFechado(erro)) return await enviaTexto(telefone, `🔒 ${mensagemMesFechado(erro)}`);
    console.error('falha ao registrar:', erroSemDados(erro));
    await enviaTexto(telefone, 'Não consegui registrar isso. Me manda de novo com outras palavras?');
  }
}

/**
 * Liga ao diário o movimento de estoque que acabou de ser gravado. Sem isto,
 * "desfazer" depois de "contei 8 camisetas" pulava a contagem e desfazia o
 * lançamento ANTERIOR (um pagamento, no teste).
 */
async function marcaEstoque(casaId, produtoId, opId) {
  if (!produtoId || !opId) return false;
  const r = await consulta(
    `UPDATE estoque_movimento SET operacao_id = $3
      WHERE id = (SELECT id FROM estoque_movimento WHERE casa_id = $1 AND produto_id = $2 AND operacao_id IS NULL
                   AND criado_em > now() - interval '2 minutes' ORDER BY criado_em DESC LIMIT 1)`, [casaId, produtoId, opId]);
  return r.rowCount > 0;
}

// ------------------------------------------------------------ áudio e foto

/** Áudio → { tipo: 'texto', texto }. Null quando já respondeu (erro, cota, silêncio). */
async function ouve(de, mensagem) {
  if (!temVoz()) {
    await enviaTexto(de, 'Recebi seu áudio, mas ainda não consigo ouvir. Pode escrever? Ex.: _vendi 500 pro João_');
    return null;
  }
  const hoje = hojeISO();
  const quem = temBanco() ? await casaDe(de) : null;
  if (quem) {
    const plano = await planoDaCasa(quem.casa_id, hoje);
    if (!podeLancar(plano)) { await enviaTexto(de, textoSemPlano(plano)); return null; }
    const l = noLimite(plano, 'audios', (await usoDoMes(quem.casa_id, hoje)).audios);
    if (l.cheio) {
      await enviaTexto(de, `Você já mandou ${l.max} áudios este mês, o limite do seu plano. Escrevendo continua sem limite.`);
      return null;
    }
  }
  try {
    const { texto, segundos } = await transcreve(await baixaMidia(mensagem.audio?.id, 'audio'));
    if (quem) await contaUso(quem.casa_id, hoje, { audios: 1, segundos });
    if (!texto) {
      await enviaTexto(de, 'Não consegui entender o áudio. Pode repetir mais perto do celular, ou escrever?');
      return null;
    }
    return { tipo: 'texto', texto, falado: true };
  } catch (erro) {
    if (erro instanceof MidiaGrande) {
      await enviaTexto(de, 'Esse áudio é longo demais pra mim. Manda um de até 2 minutos, ou escreve?');
      return null;
    }
    console.error('falha ao ouvir:', erroSemDados(erro));
    await enviaTexto(de, 'Não consegui ouvir esse áudio agora. Pode escrever?');
    return null;
  }
}

const TIPOS_DE_DOCUMENTO = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
const PLANILHA_CSV = new Set(['text/csv', 'text/comma-separated-values', 'application/csv', 'text/plain', 'text/tab-separated-values', 'application/vnd.ms-excel']);
const PLANILHA_EXCEL = new Set(['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.oasis.opendocument.spreadsheet']);

/** Foto ou PDF: lê, decide pela natureza do documento e lança — com "Desfazer". */
async function leDocumentoRecebido(de, mensagem) {
  const estado = await carregaConversa(de);
  if (!estado || !terminou(estado)) {
    await enviaTexto(de, estado
      ? 'Primeiro vamos terminar seu cadastro — responda a pergunta acima. Depois é só mandar a foto da nota, do boleto ou da fatura.'
      : 'Oi! Antes de ler documentos preciso do seu cadastro. Manda um "oi" que a gente começa.');
    return;
  }
  if (temBanco() && await precisaAceite(de)) {
    await enviaBotoes(de, textoDoAceite(APP_URL, true), BOTOES_ACEITE);
    return;
  }
  const quem = temBanco() ? await casaDe(de) : null;
  if (!quem) {
    await enviaTexto(de, 'Não achei o seu cadastro. Manda um "oi" que a gente começa.');
    return;
  }
  const midia = mensagem.image ?? mensagem.document ?? {};
  const mime = String(midia.mime_type ?? '').split(';')[0].trim();
  // Planilha: vai para o importador, não para a leitura por IA. O Android às
  // vezes rotula .csv como "vnd.ms-excel", então vale também a extensão.
  const arquivo = String(midia.filename ?? '').toLowerCase();
  // .xlsx (o modelo baixado do site) vai para o importador junto com o CSV
  if (mensagem.type === 'document' && (PLANILHA_CSV.has(mime) || /\.(csv|tsv|txt|xlsx)$/.test(arquivo)
    || mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')) {
    return await planilhaRecebida(de, quem, midia, midia.caption ?? mensagem.caption ?? '');
  }
  if (mensagem.type === 'document' && (PLANILHA_EXCEL.has(mime) || /\.(xlsx|xls|ods)$/.test(arquivo))) {
    await enviaTexto(de,
      'Recebi uma planilha num formato que eu não leio (.xls antigo ou .ods). No Excel, use _Salvar como_ → _Pasta de Trabalho do Excel (.xlsx)_ e mande de novo.\n\n' +
      `O modelo pronto está no site, nas abas Clientes, Produtos e Fornecedores: ${APP_URL}/clientes`);
    return;
  }
  if (mensagem.type === 'document' && !TIPOS_DE_DOCUMENTO.has(mime)) {
    await enviaTexto(de, 'Esse tipo de arquivo eu não leio. Mande foto (JPG ou PNG) ou PDF da nota, do boleto, do comprovante ou da fatura.');
    return;
  }
  // nota, boleto e comprovante viram gasto, pagamento ou recebimento: é do financeiro
  const acessoDoc = await acessoDe(quem.casa_id, quem.pessoa_id);
  if (!acessoDoc.pode('financeiro.lancar')) return await enviaTexto(de, textoSemPermissao(acessoDoc));
  if (!temLeitura()) {
    await enviaTexto(de, 'Recebi o documento, mas ainda não consigo ler. Pode escrever? Ex.: _paguei 120 de material_');
    return;
  }

  const hoje = hojeISO();
  const plano = await planoDaCasa(quem.casa_id, hoje);
  if (!podeLancar(plano)) return await enviaTexto(de, textoSemPlano(plano));
  // cota ANTES de chamar o modelo: cada leitura custa, mesmo a que não dá em nada
  const l = noLimite(plano, 'fotos', (await usoDoMes(quem.casa_id, hoje)).fotos);
  if (l.cheio) {
    await enviaTexto(de, `📷 Você já usou as ${l.max} leituras de foto deste mês do plano ${plano.nome}.\n` +
      'Escrevendo continua sem limite: _paguei 120 de material_\nPara ler mais fotos, mande _planos_.');
    return;
  }

  let leitura;
  try {
    const arquivo = await baixaMidia(midia.id, mensagem.type);
    const negocio = (await consulta('SELECT negocio_nome FROM casa WHERE id = $1', [quem.casa_id])).rows[0]?.negocio_nome;
    const r = await leDocumento(arquivo, { hoje, negocio, legenda: midia.caption });
    leitura = r.leitura;
    const t = tokensDe(r.uso);
    await contaUso(quem.casa_id, hoje, { fotos: 1, entrada: t.entrada, saida: t.saida });
  } catch (erro) {
    if (erro instanceof MidiaGrande) {
      await enviaTexto(de, 'Arquivo grande demais pra mim (foto até 5 MB, PDF até 10 MB). Pode mandar menor, ou escrever?');
    } else if (erro instanceof LeituraRecusada) {
      await enviaTexto(de, 'Não consegui ler esse documento. Pode escrever o lançamento? Ex.: _paguei 120 de material_');
    } else {
      console.error('falha ao ler documento:', erroSemDados(erro));
      await enviaTexto(de, 'Não consegui ler agora. Tenta de novo daqui a pouco, ou escreve: _paguei 120 de material_');
    }
    return;
  }

  const oque = planoDoRegistro(leitura, hoje);
  if (oque.tipo === 'nada') {
    await enviaTexto(de, MOTIVO[oque.motivo] ?? MOTIVO.ilegivel);
    return;
  }
  await gravaLeitura(de, quem, estado, oque, hoje, plano, false);
}

const MEIA_HORA = 30 * 60000;
const UM_DIA = 24 * 3600000;

async function gravaLeitura(de, quem, estado, oque, hoje, plano, forcar) {
  try {
    const antes = { clientes: await quantos(quem.casa_id, 'clientes'), fornecedores: await quantos(quem.casa_id, 'fornecedores') };
    const opId = novaOperacao();
    const x = await registraLeitura(quem.casa_id, oque, hoje, { forcar, operacaoId: opId });
    if (x.repetidoUnico) {
      await salvaConversa(de, { ...estado, rascunho: null, leituraPendente: { oque, ate: Date.now() + MEIA_HORA } });
      await enviaBotoes(de, textoRepetido(x), [
        { id: 'leitura_forcar', titulo: 'Lançar mesmo assim' },
        { id: 'leitura_nao', titulo: 'Já está, obrigado' },
      ]);
      return;
    }
    const texto = textoDaLeitura(x) + await avisoDeLimite(quem.casa_id, plano, antes);
    const criou = x.criados.movimentos.length + x.criados.vendas.length > 0 || !!x.recebimento;
    if (criou) {
      await gravaOperacao({ id: opId, casaId: quem.casa_id, pessoaId: quem.pessoa_id, origem: 'foto', acao: 'leitura',
        interpretacao: { natureza: oque.natureza ?? (oque.tipo === 'venda' ? 'venda' : oque.tipo === 'recebimento' ? 'pix_recebido' : null),
          total: x.total ?? oque.valor ?? null, lancamentos: x.criados.movimentos.length + x.criados.vendas.length, repetidos: x.repetidos ?? 0 },
        efeitos: { antes: x.recebimento?.antes ?? [] } });
    }
    await salvaConversa(de, { ...estado, rascunho: null, leituraPendente: null,
      ultimaLeitura: criou ? { opId, ate: Date.now() + UM_DIA } : null });
    if (criou) {
      await enviaBotoes(de, `${texto}\n\nLi algo errado? Toque em *Desfazer*.`, [{ id: 'leitura_desfazer', titulo: 'Desfazer' }]);
    } else {
      await enviaTexto(de, texto);
    }
  } catch (erro) {
    if (ehMesFechado(erro)) return await enviaTexto(de, `🔒 ${mensagemMesFechado(erro)}`);
    console.error('falha ao registrar leitura:', erroSemDados(erro));
    await enviaTexto(de, 'Li o documento, mas não consegui registrar. Me manda de novo?');
  }
}

async function botaoDaLeitura(de, id, estado) {
  const quem = temBanco() ? await casaDe(de) : null;
  if (!quem) {
    await enviaTexto(de, 'Não achei o seu cadastro. Manda um "oi" que a gente começa.');
    return;
  }
  if (id === 'leitura_desfazer') {
    const u = estado.ultimaLeitura;
    if (!u || Date.now() > u.ate) {
      await enviaTexto(de, 'Não tenho documento recente para desfazer. (Dá para desfazer só a última foto lida, em até 24 horas.)');
      return;
    }
    const d = await desfazOperacao(quem.casa_id, u.opId);
    await salvaConversa(de, { ...estado, ultimaLeitura: null });
    await enviaTexto(de, d.ok ? 'Desfeito: apaguei o que eu tinha lançado a partir do documento.' : MOTIVO_NAO_DESFEZ[d.motivo]);
    return;
  }
  const p = estado.leituraPendente;
  await salvaConversa(de, { ...estado, leituraPendente: null });
  if (id === 'leitura_forcar' && p && Date.now() < p.ate) {
    await gravaLeitura(de, quem, { ...estado, leituraPendente: null }, p.oque, hojeISO(), await planoDaCasa(quem.casa_id, hojeISO()), true);
    return;
  }
  await enviaTexto(de, id === 'leitura_forcar' ? 'Esse pedido expirou. Mande a foto de novo.' : 'Certo, não lancei de novo.');
}

// ------------------------------------------------------------ desfazer · corrigir · confirmar

const hora = (d) => new Date(d).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });

/** "desfazer": mostra o que vai sair e pede confirmação. */
async function pedeDesfazer(telefone, quem, estado) {
  // o último lançamento DESTA pessoa: com equipe, o "último da empresa" podia
  // ser a venda de outro vendedor
  const op = await ultimaOperacao(quem.casa_id, null, quem.pessoa_id);
  if (!op) {
    await enviaTexto(telefone, 'Não tenho lançamento seu das últimas 24 horas para desfazer. Os anteriores ficam no histórico do painel.');
    return;
  }
  // a última coisa foi uma contagem: ela não se desfaz — e desfazer a
  // anterior (um pagamento, uma venda) seria desfazer a coisa errada
  if (op.acao === 'contagem') return await enviaTexto(telefone, MOTIVO_NAO_DESFEZ.contagem);
  await salvaConversa(telefone, { ...estado, rascunho: null, pendente: { tipo: 'desfazer', opId: op.id, ate: Date.now() + 30 * 60000 } });
  await enviaBotoes(telefone, `Desfazer o último lançamento?\n*${resumoDaOperacao(op)}* (às ${hora(op.criada_em)})\n\nApago o que ele registrou.`, [
    { id: 'op_desfazer', titulo: 'Sim, desfazer' }, { id: 'op_manter', titulo: 'Não' }]);
}

/**
 * "errei, era 900" / "era pro Pedro" / "errei, venceu 15/08": desfaz o último
 * lançamento e aplica de novo com o dado certo. As duas operações ficam ligadas
 * no diário (corrige_id) — o histórico mostra o antes e o depois.
 */
async function corrigeUltimo(telefone, quem, estado, r, origem, texto) {
  if (r.recusa) return await enviaTexto(telefone, r.recusa);
  const op = await ultimaOperacao(quem.casa_id, CORRIGIVEIS, quem.pessoa_id);
  if (!op) {
    await enviaTexto(telefone, 'Não achei lançamento seu das últimas 24 horas para corrigir. Se quiser, mande de novo do jeito certo.');
    return;
  }
  if (r.faltando.length) {
    await enviaTexto(telefone, `Seu último lançamento: *${resumoDaOperacao(op)}*.\nO que eu corrijo? Ex.: _era 900_ · _era pro Pedro_`);
    return;
  }
  const novo = { ...op.interpretacao, descricao: privadoDe(op).descricao ?? undefined, faltando: [], confirmado: true };
  if (r.valor != null) {
    novo.valor = r.valor;
    if (novo.quantidade) novo.precoUnitario = Math.round((r.valor / novo.quantidade) * 100) / 100;
  }
  if (r.nome) { if (op.acao === 'gasto' || op.acao === 'pagamento') novo.fornecedor = r.nome; else novo.cliente = r.nome; }
  const olhaPraFrente = op.acao === 'gasto' || op.interpretacao?.aReceber;
  const venc = olhaPraFrente ? r.vencimentoFuturo : r.vencimentoEm;
  if (venc) { novo.vencimentoEm = venc; delete novo.diaVencimento; delete novo.semData; }
  const d = await desfazOperacao(quem.casa_id, op.id);
  if (!d.ok) return await enviaTexto(telefone, MOTIVO_NAO_DESFEZ[d.motivo]);
  await lancamento(telefone, null, estado, { origem, pronto: novo, corrige: op.id, mensagem: texto });
}

async function botaoDeOperacao(de, id, estado, pend) {
  const quem = temBanco() ? await casaDe(de) : null;
  const limpo = { ...estado, pendente: null };
  await salvaConversa(de, limpo);
  if (!quem) return await enviaTexto(de, 'Não achei o seu cadastro. Manda um "oi" que a gente começa.');
  if (id === 'op_manter') return await enviaTexto(de, 'Certo, não mexi em nada.');
  if (id === 'lanc_nao') return await enviaTexto(de, 'Cancelado: não registrei.');
  if (id === 'op_desfazer') {
    if (pend?.tipo !== 'desfazer') return await enviaTexto(de, 'Esse pedido expirou. Mande "desfazer" de novo.');
    const d = await desfazOperacao(quem.casa_id, pend.opId);
    return await enviaTexto(de, d.ok ? `Desfeito: ${resumoDaOperacao(d.op)}.` : MOTIVO_NAO_DESFEZ[d.motivo]);
  }
  if (id === 'lanc_ok') {
    if (pend?.tipo !== 'lancamento') return await enviaTexto(de, 'Essa confirmação expirou. Mande o lançamento de novo.');
    return await lancamento(de, null, limpo, { origem: pend.origem, pronto: { ...pend.r, confirmado: true }, corrige: pend.corrige, mensagem: pend.mensagem });
  }
}

// ------------------------------------------------------------ planos

const RECURSO_DO_RELATORIO = { clientes: 'relatorio_clientes', inadimplentes: 'inadimplencia', estoque: 'estoque', dre: 'comparativo', abc: 'comparativo', margem: 'comparativo', categorias: 'comparativo' };

/** O que grava alguma coisa — é o que para quando a conta está somente leitura. */
const INTENCOES_QUE_GRAVAM = new Set(['venda', 'gasto', 'recebimento', 'nao_pagou', 'caixa', 'fixa', 'fixa_fim', 'produto', 'minimo',
  'entrada_estoque', 'contagem', 'cadastro_cliente', 'cadastro_fornecedor', 'desfazer', 'corrigir']);

/**
 * Passou do limite de clientes ou fornecedores? O lançamento JÁ foi gravado —
 * plano tranca recurso, nunca dado. Aqui só se avisa.
 */
async function avisoDeLimite(casaId, plano, antes) {
  const partes = [];
  for (const tipo of ['clientes', 'fornecedores']) {
    const agora = await quantos(casaId, tipo);
    const max = plano.limites[tipo];
    if (agora > antes[tipo] && agora > max) {
      partes.push(`Você passou do limite de ${max} ${tipo} do ${plano.nome} (agora são ${agora}). O lançamento foi gravado normalmente.`);
    }
  }
  return partes.length ? `\n\n⚠️ ${partes.join(' ')} Para crescer sem limite, mande _planos_.` : '';
}

// ------------------------------------------------------------ estoque

const un = (v) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const brl = (v) => `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function textoDoCadastro({ novo, produto: p }) {
  const partes = [`${novo ? 'Cadastrei' : 'Atualizei'}: *${p.nome}*`];
  if (p.preco > 0) partes.push(`preço ${brl(p.preco)}`);
  if (p.custo > 0) partes.push(`custo ${brl(p.custo)}`);
  if (p.preco > 0 && p.custo > 0) partes.push(`sobra ${Math.round(((p.preco - p.custo) / p.preco) * 100)}% em cada venda`);
  let t = partes.join(' · ');
  if (p.tipo === 'produto') {
    t += `\nEstoque: ${un(p.estoque)}${p.minimo !== null ? ` (aviso abaixo de ${un(p.minimo)})` : ''}.`;
    if (novo) t += `\n\nPara dar entrada: _chegaram 30 ${plural(p.nome.toLowerCase(), 30)}_`;
  }
  return t;
}

/** "camiseta" → "camisetas", "boné" → "bonés", "pão" → "pães". Só para texto. */
function plural(nome, n) {
  if (Number(n) === 1 || /s$/i.test(nome)) return nome;
  if (/ão$/i.test(nome)) return nome.replace(/ão$/i, 'ões');
  if (/[aeiouáéíóúâêô]$/i.test(nome)) return `${nome}s`;
  if (/l$/i.test(nome)) return nome.replace(/l$/i, 'is');
  if (/m$/i.test(nome)) return nome.replace(/m$/i, 'ns');
  return `${nome}es`;
}

function textoDaEntrada(x) {
  if (x.servico) return `${x.produto.nome} está cadastrado como serviço — serviço não tem estoque.`;
  const nome = x.produto.nome.toLowerCase();
  let t = `Entrada: +${un(x.quantidade)} ${plural(nome, x.quantidade)}. Agora são *${un(x.produto.estoque)}*.`;
  if (x.criado) t += `\n\nCriei o produto *${x.produto.nome}*. Para eu usar o preço nas vendas: _cadastrar ${nome} preço 50_`;
  // o valor da sugestão sai do custo cadastrado (antes era "600" fixo)
  // o custo DESTA entrada (o produto agora tem o custo médio, que mistura as compras)
  const custo = Number(x.custoDaEntrada ?? x.produto.custo ?? 0) * Number(x.quantidade);
  t += custo > 0
    ? `\n_Se ainda não lançou o pagamento dessa mercadoria: paguei ${String(Math.round(custo * 100) / 100).replace('.', ',')} de ${plural(nome, x.quantidade)}._`
    : '\n_Se ainda não lançou o pagamento dessa mercadoria, mande quanto foi: paguei 300 de mercadoria._';
  return t;
}

function textoDaContagem(x) {
  if (x.naoExiste) return `Não achei *${x.nome}* no estoque. Para começar a controlar: _chegaram 10 ${x.nome}_`;
  if (x.servico) return `${x.produto.nome} é serviço — não tem estoque.`;
  const d = x.diferenca;
  const dif = d === 0 ? 'Bateu com o que eu tinha anotado.' : `Eu tinha ${un(x.antes)} anotado — ${d > 0 ? 'sobraram' : 'faltaram'} ${un(Math.abs(d))}.`;
  return `Contagem de ${x.produto.nome.toLowerCase()}: *${un(x.produto.estoque)}*.\n${dif}`;
}

function textoDoMinimo(x) {
  if (x.naoExiste) return `Não achei *${x.nome}* no estoque.`;
  if (x.servico) return `${x.produto.nome} é serviço — não tem estoque.`;
  return `Combinado: aviso quando ${x.produto.nome.toLowerCase()} ficar em ${un(x.produto.minimo)} ou menos. Hoje tem ${un(x.produto.estoque)}.`;
}

// ------------------------------------------------------------ relatórios

/** Caminhos para onde o link mágico pode levar. Qualquer outro vira /painel. */
const DESTINOS = /^\/(painel|conta\/senha|pdv|crm|estoque\/nota|empresa\/(recebimentos|codigos)|assinatura|contador|empresa|exportar|equipe|clientes|produtos|servicos|orcamentos|fiscal(\/(configurar|naturezas|notas\/[0-9a-f-]{36}))?|vendas|fornecedores|estoque|financeiro(\/(contas|pagar|receber|fluxo|extrato|livro))?|relatorios(\/(clientes|vendas|receber|pagar|fornecedores|inadimplentes|estoque|dre|abc|margem|categorias|produtos))?)(\?p=(hoje|semana|mes|mes-anterior|ano))?$/;
const destinoSeguro = (ir) => (typeof ir === 'string' && DESTINOS.test(ir) ? ir : '/painel');

async function linkPara(telefone, quem, caminho) {
  const { token } = await criaLink({ casaId: quem.casa_id, pessoaId: quem.pessoa_id, telefone });
  return `${APP_URL}/entrar?t=${token}&ir=${encodeURIComponent(destinoSeguro(caminho))}`;
}

async function mandaRelatorioPedido(telefone, quem, qual, periodo = 'mes', plano = null, acesso = null) {
  // contas, inadimplência, DRE e gastos são do Financeiro: "relatórios" sozinho não basta
  if (acesso && ['receber', 'pagar', 'inadimplentes', 'fornecedores', 'dre', 'categorias'].includes(qual) && !acesso.pode('financeiro.ver')) {
    return await enviaTexto(telefone, textoSemPermissao(acesso));
  }
  // vendedor pedindo "vendas da semana": as dele
  const filtro = qual === 'vendas' && acesso?.soProprias ? { vendedorId: acesso.funcionarioId ?? SEM_NINGUEM } : {};
  const dados = await dadosDoRelatorio(qual, quem.casa_id, hojeISO(), periodo, filtro);
  const texto = textoDoRelatorioPedido(qual, dados);
  const caminho = `/relatorios/${qual}${RELATORIOS[qual].periodo ? `?p=${periodo}` : ''}`;
  const link = await linkPara(telefone, quem, caminho);
  const comPlanilha = !plano || pode(plano, 'planilha');
  await enviaTexto(telefone, `${texto}\n\nCompleto${comPlanilha ? ', com planilha para baixar' : ''}:\n${link}\n_O link abre uma vez e vale por 10 minutos._`);
}

// ------------------------------------------------------------ titular

const MINUTOS_PARA_CONFIRMAR = 10;

/**
 * "apagar meus dados", "exportar meus dados", "privacidade", "pedido: …".
 * Devolve true quando tratou a mensagem.
 *
 * Apagar pede a frase APAGAR TUDO digitada, não um botão: um toque sem querer
 * não pode custar todos os lançamentos de alguém.
 */
async function direitos(de, entrada, estado) {
  const texto = (entrada.texto ?? '').trim();

  // resposta ao pedido de confirmação da exclusão
  if (estado?.confirmar?.acao === 'apagar') {
    const valendo = Date.now() < estado.confirmar.ate;
    await salvaConversa(de, { ...estado, confirmar: null });
    if (valendo && /^apagar tudo[.!]?$/i.test(texto)) {
      if (!temBanco()) return true;
      await apagaTudo(de);
      console.log(`exclusão atendida: ${mascara(de)}`);
      await enviaTexto(de,
        'Pronto. Apaguei tudo: lançamentos, clientes, produtos, cadastro e esta conversa.\n\n' +
        `As cópias de segurança automáticas do provedor somem em até ${Number(process.env.RETENCAO_BACKUP_DIAS || 7)} dias. ` +
        'Guardei só o registro de que você pediu a exclusão, com a data e os 4 últimos dígitos do número — nenhum dado financeiro.\n\n' +
        'Se quiser voltar um dia, é só mandar oi.');
      return true;
    }
    await enviaTexto(de, valendo ? 'Não apaguei nada.' : 'O pedido de exclusão expirou. Não apaguei nada.');
    if (valendo) return true; // era a resposta à pergunta; não lança como se fosse outra coisa
  }

  if (entrada.tipo !== 'texto') return false;
  const r = interpreta(texto);

  if (r.intencao === 'apagar_dados') {
    const quem = temBanco() ? await casaDe(de) : null;
    if (!quem && !estado) {
      await enviaTexto(de, 'Não tenho nenhum dado seu guardado.');
      return true;
    }
    await salvaConversa(de, { ...(estado ?? inicia()), confirmar: { acao: 'apagar', ate: Date.now() + MINUTOS_PARA_CONFIRMAR * 60000 } });
    const alcance = quem?.papel && quem.papel !== 'titular'
      ? 'o seu cadastro nesta conta (os lançamentos da conta são de quem é o titular e continuam com ele)'
      : 'TUDO: lançamentos, vendas, clientes, fornecedores, produtos, estoque, o painel e o seu cadastro';
    await enviaTexto(de,
      `⚠️ Isto apaga ${alcance}. Não dá para desfazer.\n\n` +
      'Antes, se quiser guardar uma cópia, mande _exportar meus dados_.\n\n' +
      `Para confirmar, escreva *APAGAR TUDO* nos próximos ${MINUTOS_PARA_CONFIRMAR} minutos. Qualquer outra resposta cancela.`);
    return true;
  }

  if (r.intencao === 'exportar_dados') {
    const quem = temBanco() ? await casaDe(de) : null;
    if (!quem) { await enviaTexto(de, 'Não tenho nenhum dado seu guardado.'); return true; }
    await abreSolicitacao(de, 'exportacao');
    // Os dados da EMPRESA são do proprietário. De quem é da equipe, o que é
    // dele: o próprio cadastro e quantos lançamentos fez.
    const acesso = await acessoDe(quem.casa_id, quem.pessoa_id);
    if (!acesso.pode('exportar')) {
      const eu = (await consulta(
        `SELECT p.nome, p.telefone, p.email, p.criada_em::date::text AS desde, f.cargo, f.endereco,
                (SELECT count(*) FROM operacao o WHERE o.pessoa_id = p.id) AS lancamentos
           FROM pessoa p LEFT JOIN funcionario f ON f.pessoa_id = p.id WHERE p.id = $1`, [quem.pessoa_id])).rows[0] ?? {};
      await enviaTexto(de, [
        'Estes são os seus dados guardados no Zappy Core:',
        `• Nome: ${eu.nome ?? '—'}`,
        `• WhatsApp: ${eu.telefone ?? '—'}`,
        `• E-mail: ${eu.email ?? '—'}`,
        `• Endereço: ${eu.endereco ?? '—'}`,
        `• Cargo: ${acesso.rotulo}`,
        `• Na equipe desde: ${eu.desde ? eu.desde.split('-').reverse().join('/') : '—'}`,
        `• Lançamentos que você fez: ${eu.lancamentos ?? 0}`,
        '',
      ].join('\n') + '\n' +
        'Os dados da empresa (vendas, clientes, financeiro) são do proprietário da conta. Para apagar o seu cadastro, mande _apagar meus dados_.');
      return true;
    }
    const link = await linkPara(de, quem, '/exportar');
    await enviaTexto(de,
      `Aqui está tudo que eu tenho de você, para baixar:\n${link}\n\n` +
      'Vem num arquivo que outro sistema consegue ler, e também em planilhas por relatório. ' +
      '_O link abre uma vez e vale por 10 minutos._');
    return true;
  }

  if (r.intencao === 'pedido') {
    if (!r.texto || r.texto.length < 3) {
      await enviaTexto(de, 'Escreva o que precisa depois dos dois pontos. Ex.: _pedido: quero corrigir o nome do meu negócio_');
      return true;
    }
    const prazo = await abreSolicitacao(de, 'contato', r.texto);
    await enviaTexto(de, `Recebi o seu pedido. A resposta chega aqui pelo WhatsApp até ${prazo.slice(8, 10)}/${prazo.slice(5, 7)}.`);
    return true;
  }

  if (r.intencao === 'privacidade') {
    const email = process.env.CONTATO_EMAIL ? `\nE-mail: ${process.env.CONTATO_EMAIL}` : '';
    await enviaTexto(de,
      '*Seus dados*\n\n' +
      '• _exportar meus dados_ — baixa tudo que eu tenho de você\n' +
      '• _apagar meus dados_ — apaga tudo, de verdade\n' +
      '• _pedido:_ e o que precisa — para corrigir algo ou tirar dúvida. Respondo em até 15 dias.\n\n' +
      `Termos: ${APP_URL}/termos\nPrivacidade: ${APP_URL}/privacidade${email}`);
    return true;
  }
  return false;
}

async function exportarWeb(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  if (url.pathname === '/exportar.json') {
    const dados = await exportaTudo(dono.casaId);
    res.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="meus-dados-${hojeISO()}.json"`,
      'cache-control': 'no-store, private',
      'x-content-type-options': 'nosniff',
    });
    res.end(JSON.stringify(dados, null, 2));
    return;
  }
  // exportar é direito (LGPD): o arquivo completo sai em qualquer plano;
  // as planilhas por relatório são do plano que tem planilha
  const plano = await planoDaCasa(dono.casaId, hojeISO());
  html(res, paginaSimplesComLinks(pode(plano, 'planilha')), {});
}

function paginaSimplesComLinks(comPlanilhas = true) {
  const itens = comPlanilhas
    ? Object.entries(RELATORIOS).map(([k, r]) => `<li><a href="/relatorios/${k}.xlsx">${r.titulo}</a> <span style="color:#7A818A">(Excel · <a href="/relatorios/${k}.csv">CSV</a>)</span></li>`).join('')
    : '<li style="list-style:none;color:#7A818A">Planilhas por relatório: no +Empresa Plus. <a href="/planos">ver planos</a></li>';
  return paginaSimples({
    titulo: 'Exportar meus dados',
    mensagem: 'Tudo que existe da sua conta',
    detalhe: 'O arquivo completo serve para levar seus dados a outro sistema. As planilhas abrem no Excel.',
    extra: `<div style="margin-top:20px;text-align:left;font-size:14px;line-height:1.9">
      <a class="bt" style="display:inline-flex" href="/exportar.json">Baixar tudo (arquivo completo)</a>
      <ul style="margin-top:14px;padding-left:18px">${itens}</ul>
      <a href="/painel">← voltar ao painel</a></div>`,
  });
}

// ------------------------------------------------------------ analista (IA)

const MEMORIA_DO_ANALISTA = 15 * 60000;
/** Conversou com o analista há pouco: "e no mês passado?" continua a conversa. */
const emConversaComAnalista = (estado) => {
  const ult = estado?.analista?.at?.(-1);
  return !!ult && Date.now() - ult.em < MEMORIA_DO_ANALISTA;
};

/**
 * O analista responde no WhatsApp. true = respondeu (ou avisou da cota);
 * false = não tem analista (sem chave, sem plano, erro) e quem chamou segue.
 */
async function respondeComAnalista(telefone, quem, estado, plano, acesso, texto) {
  if (!acesso.pode('relatorios') || !String(texto ?? '').trim() || String(texto).startsWith('__')) return false;
  const negocio = (await consulta('SELECT negocio_nome FROM casa WHERE id = $1', [quem.casa_id])).rows[0]?.negocio_nome ?? '';
  const historico = emConversaComAnalista(estado) ? estado.analista : [];
  const a = await perguntaAoAnalista({ casaId: quem.casa_id, hoje: hojeISO(), plano, acesso, negocio, nome: quem.nome },
    texto, { historico }).catch((e) => { console.error('analista:', erroSemDados(e)); return null; });
  if (!a) return false;
  if (a.cota) {
    await guardaRascunho(telefone, estado, null);
    await enviaTexto(telefone, textoCotaCheia(a.limite));
    return true;
  }
  const analista = [...historico, { pergunta: String(texto).slice(0, 500), resposta: a.texto.slice(0, 1500), em: Date.now() }].slice(-3);
  await salvaConversa(telefone, { ...estado, rascunho: null, analista });
  await enviaTexto(telefone, a.texto);
  return true;
}

/** O rascunho pendente viaja junto com o estado da conversa. */
async function guardaRascunho(telefone, estado, rascunho) {
  await salvaConversa(telefone, { ...estado, rascunho });
}

/** O relatório sai aqui mesmo, no chat — sem link, sem clique. */
async function mandaORelatorio(telefone) {
  if (!temBanco()) {
    await enviaTexto(telefone, 'O relatório ainda não está disponível.');
    return;
  }
  const quem = await casaDe(telefone);
  if (!quem) {
    await enviaTexto(telefone, 'Não achei o seu cadastro. Manda um "oi" que a gente começa.');
    return;
  }
  const dono = await donoDaCasa(quem.casa_id, quem.nome);
  const dados = await dadosDoPainel(quem.casa_id, hojeISO(), dono.tetoAnual);
  await enviaTexto(telefone, textoDoRelatorio({ dono, dados }));
}

/** Dados do negócio para montar o relatório. */
async function donoDaCasa(casaId, nome) {
  const r = await consulta(
    'SELECT negocio_nome, mei, teto_anual FROM casa WHERE id = $1', [casaId],
  );
  const x = r.rows[0] ?? {};
  return {
    nome,
    negocio: x.negocio_nome,
    mei: x.mei,
    tetoAnual: Number(x.teto_anual ?? 81000),
  };
}

/** Manda o link do painel para quem já tem casa. */
/** "senha" no WhatsApp: link de uso único que entra e abre a tela de criar/trocar a senha. */
async function mandaLinkDeSenha(telefone) {
  const quem = temBanco() ? await casaDe(telefone) : null;
  if (!quem) return await enviaTexto(telefone, 'Não achei o seu cadastro. Manda um "oi" que a gente começa.');
  const link = await linkPara(telefone, quem, '/conta/senha');
  await enviaTexto(telefone, `🔑 Para criar ou trocar a sua senha do painel, abra este link (vale uma vez, por pouco tempo):\n${link}\n\nDepois, entre no computador com o seu e-mail e a senha nova. Se não foi você que pediu, ignore esta mensagem.`);
}

async function mandaOPainel(telefone) {
  if (!temBanco()) {
    await enviaTexto(telefone, 'O painel ainda não está disponível.');
    return;
  }
  const quem = await casaDe(telefone);
  if (!quem) {
    await enviaTexto(telefone, 'Não achei o seu cadastro. Manda um "oi" que a gente começa.');
    return;
  }
  const { token, minutos } = await criaLink({
    casaId: quem.casa_id, pessoaId: quem.pessoa_id, telefone,
  });
  await enviaTexto(
    telefone,
    `Aqui está o seu painel do *Zappy Core*:\n${APP_URL}/entrar?t=${token}\n\n` +
      `O link abre uma vez só e vale por ${minutos} minutos. É só pedir "painel" quando precisar de outro.`,
  );
}

/**
 * A lista de cidades do IBGE para o campo Cidade. Dado público e fixo: vai
 * com cache longo, e a versão na URL (?v=) troca quando a lista muda.
 */
function municipiosJs(res) {
  res.writeHead(200, {
    'content-type': 'text/javascript; charset=utf-8',
    'cache-control': 'public, max-age=31536000, immutable',
    'x-content-type-options': 'nosniff',
  }).end(JS_MUNICIPIOS);
}

function html(res, corpo, cabecalhos = {}) {
  res.writeHead(200, {
    'content-type': 'text/html; charset=utf-8',
    // dado financeiro não fica em cache de navegador nem de proxy
    'cache-control': 'no-store, private',
    // same-origin: nenhum endereço do painel vai para fora (link externo não
    // recebe de onde veio), e o formulário do próprio site manda a origem certa.
    // Com no-referrer o navegador mandava "Origin: null", e a trava de origem do
    // login por código (mesmaOrigem) recusava com 403.
    'referrer-policy': 'same-origin',
    'x-content-type-options': 'nosniff',
    ...cabecalhos,
  });
  res.end(corpo);
}

/** Página de erro estilizada com status HTTP correto (403/404/500). */
function erroHtml(res, status, titulo, mensagem, detalhe = '') {
  res.writeHead(status, {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store, private',
    'referrer-policy': 'same-origin',
    'x-content-type-options': 'nosniff',
  });
  res.end(paginaSimples({ titulo, mensagem, detalhe }));
}

/** GET /entrar?t=… — consome o link e abre a sessão. */
async function entrar(req, res, url) {
  const dono = await entraComLink(url.searchParams.get('t'), req.headers['user-agent']);
  if (!dono) {
    html(res, paginaSimples({
      titulo: 'Link expirado',
      mensagem: 'Este link não vale mais',
      detalhe: 'Ele abre uma vez só e dura 10 minutos. Peça "painel" no WhatsApp que eu mando outro.',
    }));
    return;
  }
  res.writeHead(302, { location: destinoSeguro(url.searchParams.get('ir')), 'set-cookie': cookieDeSessao(dono.sessao) }).end();
}

/** GET /painel — a página. */
/** Dono da sessão, ou já responde a página de "entre de novo" e devolve null. */
async function donoOuEntrar(req, res) {
  const dono = await leSessao(cookie(req.headers.cookie, 'sessao'));
  if (dono) {
    // O perfil manda AQUI, uma vez, para toda página e todo formulário: cada
    // rota exige uma permissão (perfis.js), e rota nova nasce fechada.
    dono.acesso = await acessoDe(dono.casaId, dono.pessoaId);
    const caminho = new URL(req.url ?? '/', 'http://x').pathname;
    const precisa = permissaoDaRota(req.method, caminho);
    if (!precisa || dono.acesso.pode(precisa)) {
      // O PLANO manda aqui também, uma vez para todas as rotas: módulo que o
      // plano não tem mostra o que é e onde está; sem plano ativo, somente leitura.
      const plano = await planoDaCasa(dono.casaId, hojeISO());
      dono.plano = plano;
      const recurso = recursoDaRota(caminho);
      // somente leitura: as notas já emitidas e o pacote do contador são dado do
      // cliente (obrigação fiscal) — continuam abertos; lançar/emitir, não (abaixo)
      const direitoNaLeitura = plano.leitura && (recurso === 'fiscal' || recurso === 'contador');
      if (recurso && !pode(plano, recurso) && !direitoNaLeitura) {
        if (req.method === 'POST') req.resume();
        const n = randomBytes(16).toString('base64');
        // a aba do menu é o primeiro pedaço da rota (/crm/funil → crm), se for uma aba
        const aba = caminho.split('/')[1];
        html(res, paginaTrancada({ dono, recurso, plano, nonce: n, aba: ABAS.some(([k]) => k === aba) ? aba : 'relatorios' }), cabecalhosSeguros(n));
        return null;
      }
      if (req.method === 'POST' && !podeLancar(plano) && !POST_EM_LEITURA.has(caminho) && !/^\/faturas\/[0-9a-f-]{36}\/enviar$/i.test(caminho)
        // nota já emitida: cancelar é obrigação, e mandar ao cliente é receber o que já existe
        && !/^\/fiscal\/notas\/[0-9a-f-]{36}\/(cancelar|link|email|atualizar)$/i.test(caminho)
        // o contador precisa dos números mesmo com a conta somente leitura
        && !caminho.startsWith('/contador/')) {
        req.resume();
        res.writeHead(403, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...cabecalhosSeguros(null) });
        res.end(paginaSimples({
          titulo: 'Somente leitura', mensagem: 'Sua conta está somente leitura',
          detalhe: `${plano.venceu ? 'O plano venceu' : 'A conta ainda não tem um plano ativo'}. Nada é apagado: você vê o painel e os relatórios e exporta tudo. Para lançar, contrate um plano — a partir de R$ 89,90/mês. Libera na hora do pagamento.`,
          extra: `<div style="margin-top:18px"><a class="bt" href="${dono.acesso.titular ? '/assinatura' : '/planos'}">${dono.acesso.titular ? 'Assinar um plano' : 'Ver planos'}</a></div>`,
        }));
        return null;
      }
      return dono;
    }
    // o link do WhatsApp e o login levam ao painel: quem não tem painel vai
    // para a primeira aba que tem, sem ver erro nenhum
    if (req.method === 'GET' && (caminho === '/painel' || caminho === '/')) {
      res.writeHead(302, { location: dono.acesso.inicio, 'cache-control': 'no-store' }).end();
      return null;
    }
    // formulário recusado: o corpo não lido derrubava a conexão em vez de
    // mostrar a página — descarta o que vier e responde
    if (req.method === 'POST') req.resume();
    const nonce = randomBytes(16).toString('base64');
    res.writeHead(403, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...cabecalhosSeguros(nonce) });
    res.end(paginaSemAcesso({ dono, nonce }));
    return null;
  }
  html(res, paginaSimples({
    titulo: 'Entrar',
    mensagem: 'Você precisa entrar de novo',
    detalhe: 'Entre com o seu WhatsApp ou e-mail — ou peça "painel" no WhatsApp e eu mando um link novo.',
    extra: '<div style="margin-top:18px"><a class="bt" href="/entrar">Entrar</a></div>',
  }), { 'set-cookie': cookieVazio() });
  return null;
}

// ------------------------------------------------------------- importação

const QUAIS_IMPORTAVEIS = new Set(['clientes', 'produtos', 'fornecedores']);

/**
 * Uma importação, do texto ao resumo. O site e o WhatsApp chamam ESTA função:
 * importação que se comporta de um jeito num lugar e de outro no outro vira
 * dois bugs em vez de um.
 */
async function executaImportacao(casaId, plano, qual, texto, origem, mapa = null) {
  if (!podeLancar(plano)) return { ok: false, texto: textoSemPlano(plano) };
  // Produto é estoque; estoque é recurso de plano. Tranca o recurso, avisando
  // onde ele está — e nada é gravado pela metade.
  if (qual === 'produtos' && !pode(plano, 'estoque')) {
    const alvo = planoQueTem('estoque');
    return { ok: false, texto: `Importar produtos faz parte do controle de estoque, que está no ${alvo?.nome ?? '+Empresa Plus'}. Seu plano hoje é o ${plano.nome}.` };
  }
  const lido = leCsv(texto, qual);
  // planilha do Excel: o número da linha é o da planilha, não o do texto
  if (mapa) for (const x of [...(lido.linhas ?? []), ...(lido.recusadas ?? []), ...(lido.avisos ?? [])]) x.linha = mapa[x.linha - 1] ?? x.linha;
  if (lido.erro) {
    const exemplos = (lido.recusadas ?? []).slice(0, 3).map((x) => `• linha ${x.linha}: ${x.motivo}`).join('\n');
    return { ok: false, texto: `Não importei nada: ${lido.erro}${exemplos ? `\n\n${exemplos}` : ''}\n\nBaixe o modelo e use as mesmas colunas.` };
  }
  if (!lido.linhas.length) {
    const soExemplo = lido.avisos.some((a) => /linha de exemplo/.test(a.motivo));
    return {
      ok: false,
      texto: soExemplo
        ? 'A planilha só tinha a linha de exemplo do modelo. Preencha com os seus dados — pode apagar a linha de exemplo — e mande de novo.'
        : resumoDaImportacao(qual, { criados: 0, atualizados: 0, semVaga: 0 }, lido.recusadas, lido.avisos),
    };
  }
  const limite = plano.limites?.[qual] ?? Infinity;
  const jaTem = await quantos(casaId, qual);
  const r = await importa(casaId, qual, lido.linhas, { limite, jaTem });
  // O diário guarda QUE importou e quanto — é o que responde "de onde saíram
  // esses 200 clientes?". Não guarda a planilha: ela tem dado de terceiros.
  await gravaOperacao({
    id: novaOperacao(), casaId, origem, acao: 'importacao',
    interpretacao: { qual, linhas: lido.linhas.length },
    efeitos: { criados: r.criados, atualizados: r.atualizados, semVaga: r.semVaga, recusadas: lido.recusadas.length },
  }).catch(() => {});
  return { ok: true, texto: resumoDaImportacao(qual, r, lido.recusadas, [...lido.avisos, ...(r.avisos ?? [])]), r };
}

/** GET /importar/modelo/<qual>.csv — o arquivo de exemplo, gerado da mesma definição que o importador lê. */
async function modeloWeb(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const m = url.pathname.match(/^\/importar\/modelo\/([a-z]+)\.(csv|xlsx)$/);
  if (!m || !QUAIS_IMPORTAVEIS.has(m[1])) { erroHtml(res, 404, 'Modelo não encontrado', 'Esse modelo de importação não existe.'); return; }
  if (m[2] === 'csv') {
    res.writeHead(200, cabecalhosDoArquivo(`modelo-${m[1]}.csv`, 'csv'));
    res.end(modeloCsv(m[1]));
    return;
  }
  // o modelo em Excel leva o cabeçalho da empresa, como as planilhas baixadas
  const [empresa, logo] = await Promise.all([dadosDaEmpresa(dono.casaId), logoDaEmpresa(dono.casaId)]);
  res.writeHead(200, cabecalhosDoArquivo(`modelo-${m[1]}.xlsx`, 'xlsx'));
  res.end(await modeloXlsx(m[1], { empresa, logo }));
}

/** POST /importar/<qual> — o texto da planilha vem no campo `csv`, já decodificado pelo navegador. */
async function importaWeb(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const m = url.pathname.match(/^\/importar\/([a-z]+)$/);
  if (!m || !QUAIS_IMPORTAVEIS.has(m[1])) { erroHtml(res, 404, 'Não encontrado', 'Essa página de importação não existe.'); return; }
  let campos;
  try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); }
  catch { res.writeHead(413).end('planilha grande demais'); return; }
  if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }

  const plano = await planoDaCasa(dono.casaId, hojeISO());
  // planilha do Excel: vem em base64 no campo `xlsx` (o navegador não lê .xlsx como texto)
  let texto = campos.get('csv') ?? '';
  let mapa = null;
  let importado = null;
  const xlsx = campos.get('xlsx');
  if (xlsx) {
    const lida = await textoDaPlanilha(Buffer.from(xlsx.replace(/^data:[^,]*,/, ''), 'base64'));
    if (lida.erro) importado = { ok: false, texto: `Não importei nada: ${lida.erro}` };
    else if (lida.qual && lida.qual !== m[1]) {
      importado = { ok: false, texto: `Esse é o modelo de ${lida.qual}, e você está na aba ${m[1]}. Importe na aba certa — nada foi gravado.` };
    } else { texto = lida.texto; mapa = lida.mapa; }
  }
  importado ??= texto.trim()
    ? await executaImportacao(dono.casaId, plano, m[1], texto, 'web', mapa)
    : { ok: false, texto: 'Nenhum arquivo chegou. Escolha a planilha de novo, ou cole as células no campo.' };
  const aba = ABA_DO_MENU[`/${m[1]}`];
  return await relatoriosWeb(req, res, new URL(`http://x/${m[1]}`), aba, { importado });
}

/**
 * Planilha que chega pelo WhatsApp. Vai direto para o importador, sem passar
 * pela IA de leitura: é dado estruturado, não precisa de modelo — e assim não
 * gasta a cota de fotos do plano.
 */
async function planilhaRecebida(de, quem, midia, legenda) {
  const estado = await carregaConversa(de);
  let baixado;
  try { baixado = await baixaMidia(midia.id, 'document'); }
  catch (e) {
    await enviaTexto(de, e instanceof MidiaGrande
      ? 'A planilha é grande demais para ler por aqui. Importe pelo site, na aba de Clientes, Produtos ou Fornecedores.'
      : 'Não consegui baixar a planilha. Pode mandar de novo?');
    return;
  }
  // .xlsx (o modelo do site) ou CSV: os dois viram o mesmo texto
  const lida = await textoDaPlanilha(baixado.dados);
  if (lida.erro) { await enviaTexto(de, `Não consegui ler a planilha: ${lida.erro}`); return; }
  const texto = lida.texto;
  const qual = qualPlanilha({ legenda, arquivo: midia.filename ?? '', texto }) ?? lida.qual;
  if (!qual) {
    // Cliente e fornecedor têm as mesmas colunas: não dá para adivinhar, e
    // errar é pôr fornecedor na lista de cobrança. Pergunta, guardando só o id
    // da mídia — a planilha em si não fica em lugar nenhum.
    await salvaConversa(de, { ...estado, pendente: { tipo: 'importar', midia: midia.id, arquivo: midia.filename ?? null, ate: Date.now() + 30 * 60000 } });
    await enviaBotoes(de, 'Recebi a planilha. O que tem nela?', [
      { id: 'imp_clientes', titulo: 'Clientes' },
      { id: 'imp_produtos', titulo: 'Produtos' },
      { id: 'imp_fornecedores', titulo: 'Fornecedores' },
    ]);
    return;
  }
  const plano = await planoDaCasa(quem.casa_id, hojeISO());
  const ac = await acessoDe(quem.casa_id, quem.pessoa_id);
  if (!ac.pode(`${qual}.editar`)) return await enviaTexto(de, textoSemPermissao(ac));
  const r = await executaImportacao(quem.casa_id, plano, qual, texto, 'texto', lida.mapa ?? null);
  await enviaTexto(de, r.texto);
}

/** A resposta ao "o que tem nela?" — botão ou palavra escrita. */
async function importacaoPendente(de, estado, pend, qual) {
  await salvaConversa(de, { ...estado, pendente: null });
  const quem = await casaDe(de);
  if (!quem) return;
  let baixado;
  try { baixado = await baixaMidia(pend.midia, 'document'); }
  catch { await enviaTexto(de, 'A planilha expirou do meu lado. Pode mandar de novo, com a palavra clientes, produtos ou fornecedores na mensagem?'); return; }
  const plano = await planoDaCasa(quem.casa_id, hojeISO());
  const lida = await textoDaPlanilha(baixado.dados);
  if (lida.erro) { await enviaTexto(de, `Não consegui ler a planilha: ${lida.erro}`); return; }
  const ac = await acessoDe(quem.casa_id, quem.pessoa_id);
  if (!ac.pode(`${qual}.editar`)) return await enviaTexto(de, textoSemPermissao(ac));
  const r = await executaImportacao(quem.casa_id, plano, qual, lida.texto, 'texto', lida.mapa ?? null);
  await enviaTexto(de, r.texto);
}

// ------------------------------------------------- venda e recebimento pelo site

/**
 * POST /vender — a mesma venda do "vendi 3 camisetas pro João".
 *
 * Passa pelo mesmo `registraVenda` e entra no mesmo diário, com a mesma ação:
 * aparece no Histórico e se desfaz de lá, exatamente como a do chat. O site não
 * é um sistema à parte — é outra porta para o mesmo.
 */
/**
 * O clique repetido: cada formulário de venda, recebimento e pagamento leva um
 * id de envio (`envio`), e cada id é processado UMA vez — o mesmo registro
 * atômico que descarta a mensagem que a Meta entrega duas vezes. Marca só
 * depois de validar: se a venda voltou com erro, a tela nova traz outro id.
 */
async function envioRepetido(campos) {
  const e = campos.get('envio');
  return !!e && /^[0-9a-f-]{36}$/i.test(e) && await jaProcessada(`web:${e}`);
}

async function venderWeb(req, res) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  let campos;
  try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
  if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }
  const valores = Object.fromEntries([...campos].filter(([k]) => k !== 'form'));
  const hoje = hojeISO();
  const volta = (extra) => relatoriosWeb(req, res, new URL('http://x/vendas'), ABA_DO_MENU['/vendas'], extra);

  // o produto pelo nome, como no chat: um só é ele; vários, pergunta qual
  const digitado = String(valores.produto ?? '').trim();
  const achados = digitado ? await candidatosDeProduto(dono.casaId, digitado) : [];
  if (achados.length > 1) {
    return volta({ venda: { aberto: true, valores,
      erros: { produto: `Qual deles? ${achados.map((x) => x.nome).join(', ')}. Escolha na lista.` } } });
  }
  if (achados[0]) valores.produto = achados[0].nome;
  const produto = String(valores.produto ?? '').trim();
  // preço em branco usa o do cadastro, como no chat
  const p = achados[0] ?? null;
  // vendedor lança em nome dele, qualquer que seja o valor que veio no formulário
  if (dono.acesso.soProprias) valores.vendedor = dono.acesso.funcionarioId ?? '';
  const v = validaVenda(valores, hoje, p?.preco > 0 ? Number(p.preco) : null, (await opcoesDaVendaDo(dono)).vendedores);
  if (!v.ok) return volta({ venda: { aberto: true, erros: v.erros, valores } });
  if (await envioRepetido(campos)) {
    return volta({ importado: { ok: true, texto: 'Essa venda já tinha sido registrada. O clique repetido foi ignorado.' } });
  }

  const opId = novaOperacao();
  const x = await registraVenda(dono.casaId, { ...v.r, operacaoId: opId }, v.data);
  if (x.ambiguo) {
    return volta({ venda: { aberto: true, valores,
      erros: { cliente: `Há mais de um cliente começando com "${x.cliente}": ${x.candidatos.map((c) => c.nome).join(', ')}. Escreva o nome completo.` } } });
  }
  if (x.semEstoque) return volta({ venda: { aberto: true, valores, erros: { quantidade: textoSemEstoque(x, { chat: false }) } } });
  if (x.semCredito) return volta({ venda: { aberto: true, valores, erros: { cliente: `Venda a prazo recusada: ${x.cliente} ${x.motivo}` } } });
  await gravaOperacao({ id: opId, casaId: dono.casaId, pessoaId: dono.pessoaId ?? null, origem: 'web', acao: 'venda',
    interpretacao: v.r, efeitos: { novos: x.novos ?? [] } }).catch(() => {});
  emiteSozinho(dono.casaId, { numero: x.numero });
  const forma = v.r.aVista ? 'recebida na hora' : v.r.parcelas ? `em ${v.r.parcelas}x, 1ª vence ${v.r.vencimentoEm.split('-').reverse().join('/')}` : `a receber em ${v.r.vencimentoEm.split('-').reverse().join('/')}`;
  const estoque = x.estoque ? ` ${avisoDeEstoque(x.estoque) ?? ''}` : '';
  return volta({ importado: { ok: true,
    texto: `Venda #${x.numero} registrada: ${dinheiroBR(x.total ?? v.r.valor)}${x.cliente ? ` para ${x.cliente}` : ''}, ${forma}.${estoque}` } });
}

/** GET e POST /receber/<id> — baixa de UMA conta a receber, a que a pessoa clicou. */
async function receberWeb(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const id = url.pathname.slice('/receber/'.length);
  const hoje = hojeISO();
  const plano = await planoDaCasa(dono.casaId, hoje);
  const titulo = await tituloAReceber(dono.casaId, id);
  if (!titulo || !titulo.aberto) {
    return html(res, paginaSimples({
      titulo: 'Receber', mensagem: titulo ? 'Essa conta já está paga' : 'Conta não encontrada',
      detalhe: 'Pode ter sido recebida por outro caminho desde que a página abriu.',
      extra: '<div style="margin-top:18px"><a class="bt" href="/financeiro/receber">Voltar para A receber</a></div>',
    }));
  }
  const mostra = (erro = null, valores = {}) => {
    const nonce = randomBytes(16).toString('base64');
    const corpo = `${topo(dono, 'financeiro', '', plano)}
<style>${ESTILO_CADASTRO}${ESTILO_LANCAR}</style>
<main class="env"><a class="volta" href="/financeiro/receber">← voltar para A receber</a>
${corpoReceber({ form: tokenDoForm(req), titulo, hoje, erro, valores })}</main>`;
    html(res, moldura(`Receber · ${dono.negocio ?? dono.nome}`, corpo, nonce, SCRIPT), cabecalhosSeguros(nonce));
  };
  if (req.method !== 'POST') return mostra();

  let campos;
  try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
  if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }
  const valores = { valor: campos.get('valor') ?? '', data: campos.get('data') ?? '' };
  const valor = numeroDito(valores.valor);
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(valores.data) ? valores.data : hoje;
  if (!(valor > 0)) return mostra('Informe quanto entrou.', valores);
  if (dia > hoje) return mostra('O recebimento não pode ser de uma data futura.', valores);
  if (await envioRepetido(campos)) {
    res.writeHead(303, { location: `/financeiro/receber?recebido=${encodeURIComponent(titulo.id)}`, 'cache-control': 'no-store' }).end();
    return;
  }

  const opId = novaOperacao();
  const r = await recebeTitulo(dono.casaId, titulo.id, valor, dia, opId);
  if (r.excede) return mostra(`Essa conta tem só ${dinheiroBR(r.saldo)} em aberto. Se o cliente pagou mais, registre o resto como outra venda.`, valores);
  if (r.jaPago || r.naoAchei || r.invalido) return mostra('Essa conta não está mais em aberto.', valores);
  await gravaOperacao({ id: opId, casaId: dono.casaId, pessoaId: dono.pessoaId ?? null, origem: 'web', acao: 'recebimento',
    interpretacao: { intencao: 'recebimento', cliente: titulo.cliente, valor }, efeitos: { antes: r.antes } }).catch(() => {});
  res.writeHead(303, { location: `/financeiro/receber?recebido=${encodeURIComponent(titulo.id)}`, 'cache-control': 'no-store' }).end();
}

/** GET e POST /pagar/<id> — baixa de UMA conta a pagar, a que a pessoa clicou. */
async function pagarWeb(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const id = url.pathname.slice('/pagar/'.length);
  const hoje = hojeISO();
  const plano = await planoDaCasa(dono.casaId, hoje);
  const titulo = await tituloAPagar(dono.casaId, id);
  if (!titulo || !titulo.aberto) {
    return html(res, paginaSimples({
      titulo: 'Pagar', mensagem: titulo ? 'Essa conta já está paga' : 'Conta não encontrada',
      detalhe: 'Pode ter sido paga por outro caminho desde que a página abriu.',
      extra: '<div style="margin-top:18px"><a class="bt" href="/financeiro/pagar">Voltar para A pagar</a></div>',
    }));
  }
  const mostra = (erro = null, valores = {}) => {
    const nonce = randomBytes(16).toString('base64');
    const corpo = `${topo(dono, 'financeiro', '', plano)}
<style>${ESTILO_CADASTRO}${ESTILO_LANCAR}</style>
<main class="env"><a class="volta" href="/financeiro/pagar">← voltar para A pagar</a>
${corpoPagar({ form: tokenDoForm(req), titulo, hoje, erro, valores })}</main>`;
    html(res, moldura(`Pagar · ${dono.negocio ?? dono.nome}`, corpo, nonce, SCRIPT), cabecalhosSeguros(nonce));
  };
  if (req.method !== 'POST') return mostra();

  let campos;
  try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
  if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }
  const valores = { valor: campos.get('valor') ?? '', data: campos.get('data') ?? '' };
  const valor = numeroDito(valores.valor);
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(valores.data) ? valores.data : hoje;
  if (!(valor > 0)) return mostra('Informe quanto saiu.', valores);
  if (dia > hoje) return mostra('O pagamento não pode ser de uma data futura.', valores);
  if (await envioRepetido(campos)) {
    res.writeHead(303, { location: `/financeiro/pagar?pago=${encodeURIComponent(titulo.id)}`, 'cache-control': 'no-store' }).end();
    return;
  }

  // alçada: pagamento acima do limite, por quem não aprova, vira pedido (aprovacoes.js)
  const alc = await alcadasDaCasa(dono.casaId);
  if (pode(plano, 'aprovacoes') && precisaAprovacao(alc, dono.acesso, 'pagamento', valor)) {
    const a = await pedeAprovacao(dono.casaId, { tipo: 'pagamento', valor, descricao: `Pagar ${dinheiroBR(valor)} — ${titulo.oQue ?? 'conta'}${titulo.fornecedor ? ` (${titulo.fornecedor})` : ''}`,
      dados: { tituloId: titulo.id, valor, dia } }, dono.pessoaId);
    await avisaAprovadores(dono.casaId, a, dono.nome).catch(() => {});
    return mostra(`Acima da alçada (${dinheiroBR(alc.pagamento)}): pedido de aprovação nº ${a.numero} enviado. O pagamento é feito assim que aprovarem.`, valores);
  }
  const opId = novaOperacao();
  const r = await pagaTitulo(dono.casaId, titulo.id, valor, dia, opId);
  if (r.excede) return mostra(`Essa conta tem só ${dinheiroBR(r.saldo)} em aberto.`, valores);
  if (r.jaPago || r.naoAchei || r.invalido) return mostra('Essa conta não está mais em aberto.', valores);
  // o Histórico mostra "pagamento de R$ X para <fornecedor>" e desfaz pelo `antes`
  await gravaOperacao({ id: opId, casaId: dono.casaId, pessoaId: dono.pessoaId ?? null, origem: 'web', acao: 'pagamento',
    interpretacao: { intencao: 'gasto', fornecedor: titulo.fornecedor ?? null, descricao: titulo.oQue, valor }, efeitos: { antes: r.antes } }).catch(() => {});
  res.writeHead(303, { location: `/financeiro/pagar?pago=${encodeURIComponent(titulo.id)}`, 'cache-control': 'no-store' }).end();
}

// --------------------------------------------------------------- cadastro

/** O que o plano deixa cadastrar: produto é estoque, e estoque é recurso. */
function trancaDoCadastro(plano, qual) {
  if (qual !== 'produtos' || pode(plano, 'estoque')) return null;
  return `Cadastrar produtos faz parte do controle de estoque, que está no ${planoQueTem('estoque')?.nome ?? '+Empresa Plus'}.`;
}

/** Volta para a aba, com o formulário aberto e o que a pessoa digitou. */
async function voltaParaAba(req, res, qual, { cadastro = null, importado = null } = {}) {
  return relatoriosWeb(req, res, new URL(`http://x/${qual}`), ABA_DO_MENU[`/${qual}`], { importado, cadastro });
}

/**
 * POST /cadastrar/<clientes|fornecedores|produtos>
 *
 * Cliente e fornecedor: valida e grava (quem já existe é atualizado).
 * Produto: se já existir, NÃO grava — vai para a conferência.
 */
async function cadastroWeb(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const qual = url.pathname.match(/^\/cadastrar\/(clientes|fornecedores|produtos)$/)?.[1];
  if (!qual) { erroHtml(res, 404, 'Não encontrado', 'Esse item não existe ou foi removido.'); return; }
  let campos;
  try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
  if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }

  const plano = await planoDaCasa(dono.casaId, hojeISO());
  const valores = Object.fromEntries([...campos].filter(([k]) => k !== 'form'));
  const tranca = trancaDoCadastro(plano, qual);
  if (tranca) return voltaParaAba(req, res, qual, { importado: { ok: false, texto: tranca } });

  const v = validaCadastro(qual, valores);
  if (!v.ok) return voltaParaAba(req, res, qual, { cadastro: { aberto: true, erros: v.erros, valores } });

  const limite = plano.limites?.[FORMULARIOS[qual].limite] ?? Infinity;

  if (qual !== 'produtos') {
    const r = await cadastraPessoa(dono.casaId, qual, v.dados, { limite, jaTem: await quantos(dono.casaId, qual) });
    if (r.telefoneDe) {
      return voltaParaAba(req, res, qual, {
        cadastro: { aberto: true, valores, erros: { telefone: `Esse WhatsApp já é do cliente ${r.telefoneDe}. Cada WhatsApp pode ser de um cliente só.` } },
      });
    }
    if (r.cheio) {
      return voltaParaAba(req, res, qual, {
        cadastro: { aberto: true, valores, erros: { _: `Seu plano (${plano.nome}) já tem o máximo de ${qual}. Quem já está cadastrado continua funcionando normalmente.` } },
      });
    }
    return voltaParaAba(req, res, qual, {
      importado: { ok: true, texto: r.novo ? `${r.nome} cadastrado.` : `${r.nome} já estava cadastrado — atualizei com o que você preencheu.` },
    });
  }

  // produto: já existe? então confere antes de gravar
  const existente = await produtoExistente(dono.casaId, v.dados.nome);
  if (existente) return conciliacaoWeb(req, res, dono, plano, existente, v.dados);

  if (await quantos(dono.casaId, 'produtos') >= limite) {
    return voltaParaAba(req, res, qual, {
      cadastro: { aberto: true, valores, erros: { _: `Seu plano (${plano.nome}) já tem o máximo de produtos.` } },
    });
  }
  let r;
  try { r = await criaProduto(dono.casaId, v.dados); } catch (e) {
    if (!e.codigoDeBarras) throw e;
    return voltaParaAba(req, res, qual, { cadastro: { aberto: true, valores, erros: { codigo_barras: e.codigoDeBarras } } });
  }
  const estoque = v.dados.estoque ? ` com ${Number(v.dados.estoque).toLocaleString('pt-BR')} em estoque` : '';
  return voltaParaAba(req, res, qual, { importado: { ok: true, texto: `${r.produto.nome} cadastrado${estoque}.` } });
}

function conciliacaoWeb(req, res, dono, plano, existente, dados, { erro = null, escolha = {} } = {}) {
  const nonce = randomBytes(16).toString('base64');
  const corpo = `${topo(dono, 'produtos', '', plano)}
<style>${ESTILO_CADASTRO}</style>
<main class="env">
  <a class="volta" href="/produtos">← voltar para Produtos</a>
  ${corpoConciliacao({ form: tokenDoForm(req), existente, dados, comp: comparaProduto(existente, dados), erro, escolha })}
</main>`;
  html(res, moldura(`Conferir produto · ${dono.negocio ?? dono.nome}`, corpo, nonce, SCRIPT), cabecalhosSeguros(nonce));
}

/**
 * POST /cadastrar/produtos/confirmar — aplica a conferência.
 * Os dados voltam em campos escondidos e são validados DE NOVO: campo escondido
 * é campo que qualquer um edita no navegador.
 */
async function confirmaProdutoWeb(req, res) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  let campos;
  try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
  if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }
  const plano = await planoDaCasa(dono.casaId, hojeISO());
  if (trancaDoCadastro(plano, 'produtos')) { res.writeHead(403).end(); return; }

  const v = validaCadastro('produtos', Object.fromEntries(campos));
  const id = campos.get('produto_id') ?? '';
  if (!v.ok || !/^[0-9a-f-]{36}$/i.test(id)) return voltaParaAba(req, res, 'produtos', { importado: { ok: false, texto: 'Os dados do produto chegaram incompletos. Preencha de novo, por favor.' } });

  const escolha = { adicionar: campos.get('adicionar') };
  const adicionar = escolha.adicionar === 'sim' ? true : escolha.adicionar === 'nao' ? false : null;
  let r;
  try { r = await concilia(dono.casaId, id, v.dados, { adicionar }); } catch (e) {
    if (!e.codigoDeBarras) throw e;
    r = { erro: e.codigoDeBarras };
  }
  if (r.erro) {
    const existente = await produtoExistente(dono.casaId, v.dados.nome);
    if (!existente) return voltaParaAba(req, res, 'produtos', { importado: { ok: false, texto: r.erro } });
    return conciliacaoWeb(req, res, dono, plano, existente, v.dados, { erro: r.erro, escolha });
  }
  const txtEstoque = r.adicionou
    ? ` Estoque: ${r.antes.toLocaleString('pt-BR')} + ${r.adicionou.toLocaleString('pt-BR')} = ${r.depois.toLocaleString('pt-BR')}.`
    : ' O estoque não foi alterado.';
  return voltaParaAba(req, res, 'produtos', { importado: { ok: true, texto: `${r.nome} atualizado.${txtEstoque}` } });
}

/** GET /empresa e POST /empresa — a aba Minha Empresa. */
async function empresaWeb(req, res, url, { salvou = false, erros = {}, valores = null, logoAviso = null } = {}) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const dados = await dadosDaEmpresa(dono.casaId);
  const plano = await planoDaCasa(dono.casaId, hojeISO());
  const logo = await logoDaEmpresa(dono.casaId);
  const nonce = randomBytes(16).toString('base64');
  const avisos = { atual: await preferenciaDeAvisos(dono.casaId).catch(() => 'importantes'), opcoes: PREFERENCIAS, salvo: url.searchParams.get('avisos') === 'salvo' };
  const resumo = { ...(await resumoDaCasa(dono.casaId).catch(() => null) ?? { ligado: true, hora: 7, para: 'dono' }), destinos: DESTINOS_DO_RESUMO, salvo: url.searchParams.get('resumo') === 'salvo' };
  html(res, paginaEmpresa({ dono, dados, plano, salvou, erros, valores, nonce, form: tokenDoForm(req), logo, logoAviso, avisos, resumo }), cabecalhosSeguros(nonce));
}

/** POST /empresa/logo — o logo reduzido pelo navegador, ou remover=1. */
async function logoWeb(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  let campos;
  try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); }
  catch { return await empresaWeb(req, res, url, { logoAviso: 'A imagem ficou grande demais. Tente um arquivo menor.' }); }
  if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }
  if (campos.get('remover') === '1') {
    await salvaLogo(dono.casaId, null);
    return await empresaWeb(req, res, url, { salvou: true });
  }
  const v = validaLogo(campos.get('logo'));
  if (v.erro) return await empresaWeb(req, res, url, { logoAviso: v.erro });
  await salvaLogo(dono.casaId, v);
  return await empresaWeb(req, res, url, { salvou: true });
}

async function salvaEmpresaWeb(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  let campos;
  try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
  // o mesmo token de formulário das outras telas: sem ele, um site de fora
  // poderia trocar o telefone que assina as suas cobranças
  if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }

  const mudancas = {}; const erros = {}; const valores = {};
  for (const c of CAMPOS_EMPRESA) {
    if (!campos.has(c.campo)) continue;
    const bruto = campos.get(c.campo);
    valores[c.campo] = bruto;
    const v = valida(c.campo, bruto);
    if (v.ok) mudancas[c.campo] = v.valor; else erros[c.campo] = v.erro;
  }
  // Tudo ou nada: salvar metade e mostrar erro no resto deixa a pessoa sem
  // saber o que entrou. Com erro, nada é gravado e ela conserta o campo.
  if (Object.keys(erros).length) return await empresaWeb(req, res, url, { erros, valores });
  await salvaEmpresa(dono.casaId, mudancas);
  return await empresaWeb(req, res, url, { salvou: true });
}

/**
 * O preenchimento dos dados da empresa, um campo por mensagem.
 *
 * Fluxo SEPARADO do cadastro inicial de propósito. O cadastro já faz seis
 * perguntas antes de a pessoa poder lançar a primeira venda; somar mais cinco
 * ali contraria a única coisa que este produto faz melhor que um ERP, que é
 * começar a usar sem preencher formulário. Aqui ela entra quando quiser, sai
 * quando quiser, e o que já respondeu fica guardado.
 */
async function perguntaDaEmpresa(telefone, estado, dados, pulados) {
  const campo = proximoCampo(dados, pulados);
  if (!campo) {
    await salvaConversa(telefone, { ...estado, empresa: null });
    return await enviaTexto(telefone,
      `Pronto, seus dados estão completos.\n\n${textoDaEmpresa(dados, APP_URL)}`);
  }
  await salvaConversa(telefone, { ...estado, rascunho: null, empresa: { campo: campo.campo, pulados } });
  const faltam = quantosFaltam(dados) - pulados.length;
  await enviaTexto(telefone,
    `${campo.pergunta}\n\n_Ex.: ${campo.exemplo}_\n` +
    `_Escreva "pular" para deixar em branco, ou "parar" para sair._` +
    (faltam > 1 ? `\n_(${faltam} ${faltam === 1 ? 'campo' : 'campos'} para completar)_` : ''));
}

/**
 * A resposta a uma pergunta da empresa. Devolve true quando tratou — o resto
 * da conversa nem chega a rodar, senão "Rua das Flores, 123" viraria tentativa
 * de lançamento e o parser responderia "não entendi".
 */
async function respostaDaEmpresa(telefone, estado, texto) {
  const emAberto = estado.empresa;
  if (!emAberto?.campo) return false;
  const quem = await casaDe(telefone);
  if (!quem) return false;

  const t = String(texto ?? '').trim();
  const sem = t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[.!]+$/, '');
  if (/^(parar|sair|cancelar|depois|agora nao|chega)$/.test(sem)) {
    await salvaConversa(telefone, { ...estado, empresa: null });
    await enviaTexto(telefone, `Parei por aqui. O que faltar dá para completar quando quiser: _completar empresa_, ou no site ${APP_URL}/empresa`);
    return true;
  }

  const pulados = emAberto.pulados ?? [];
  if (/^(pular|proximo|proxima|nao sei|nao tenho|passa)$/.test(sem)) {
    const dados = await dadosDaEmpresa(quem.casa_id);
    await perguntaDaEmpresa(telefone, estado, dados, [...pulados, emAberto.campo]);
    return true;
  }

  const v = valida(emAberto.campo, t);
  if (!v.ok) {
    // a pergunta CONTINUA de pé: quem errou o CNPJ tenta de novo sem perder o fluxo
    await enviaTexto(telefone, v.erro);
    return true;
  }
  await salvaEmpresa(quem.casa_id, { [emAberto.campo]: v.valor });
  const dados = await dadosDaEmpresa(quem.casa_id);
  await perguntaDaEmpresa(telefone, estado, dados, pulados);
  return true;
}

/**
 * "Recebi 300 do José" com José Silva e José Santos na base.
 *
 * Mostra TODOS e deixa escolher, em vez de chutar um. Chutar deixaria todos os
 * totais certos e a dívida na pessoa errada — e nenhum relatório denunciaria,
 * porque o dinheiro entrou de verdade, só que na conta de outro.
 *
 * Lista numerada em vez de botões: botão de WhatsApp corta o título em 20
 * caracteres, e "Restaurante Bom Prato" viraria "Restaurante Bom Pr". Além
 * disso só cabem três, e quatro Marias é justamente o caso que dói.
 */
/** "vendi 3 camisetas" com mais de uma camiseta cadastrada: qual delas? */
async function perguntaQualProduto(telefone, estado, r, achados) {
  const lista = achados.slice(0, 10).map((p) => ({ nome: p.nome, preco: p.preco, estoque: p.estoque }));
  await guardaRascunho(telefone, estado, {
    ...r, hoje: hojeISO(), faltando: ['qual_produto'], candidatosProduto: lista,
  });
  const linhas = lista.map((p, i) => `${i + 1}. ${p.nome}${p.preco > 0 ? ` — ${dinheiroBR(p.preco)}` : ''}`).join('\n');
  await enviaTexto(telefone,
    `Tenho ${lista.length} produtos que começam com *${r.produto}*. Qual deles?\n\n${linhas}\n\nResponda com o número ou o nome.`);
}

async function perguntaQualCliente(telefone, estado, r, x) {
  const lista = x.candidatos.slice(0, 10);
  const linhas = lista.map((c, i) => `${i + 1}. ${c.nome}`).join('\n');
  await guardaRascunho(telefone, estado, {
    ...r, hoje: hojeISO(), faltando: ['qual_cliente'], candidatos: lista,
  });
  await enviaTexto(telefone,
    `Tenho ${lista.length} clientes que começam com *${x.cliente}*. Qual deles?\n\n${linhas}\n\n` +
    'Responda com o número ou com o nome completo.' +
    (x.candidatos.length > lista.length ? `\n\n_Há mais ${x.candidatos.length - lista.length}; se for outro, escreva o nome._` : ''));
}

/**
 * GET /cobrar/<cliente_id>?t=v|a — monta a cobrança e manda para o WhatsApp.
 *
 * Passa pelo servidor em vez de o link ir direto ao wa.me por um motivo só:
 * ficar registrado. Sem registro o dono cobra duas vezes no mesmo dia ou
 * esquece por três semanas, e a ficha do cliente nunca sabe dizer "cobrado em
 * 12/09". O redirecionamento é o que o navegador faz depois.
 *
 * Nada é enviado aqui. O WhatsApp abre com o texto pronto e quem aperta
 * enviar é o dono.
 */
async function cobrarWeb(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const id = url.pathname.slice('/cobrar/'.length);
  if (!/^[0-9a-f-]{36}$/i.test(id)) { erroHtml(res, 404, 'ID inválido', 'O identificador informado não é válido.'); return; }

  const hoje = hojeISO();
  const c = await paraCobrar(dono.casaId, hoje);
  const vencida = true;   // só conta vencida chega até a cobrança
  // Só quem está ATRASADO. Travado aqui também, não só no botão: quem vence
  // daqui a dias não é cobrado nem digitando o endereço na mão.
  const alvo = c.vencidas.find((x) => x.clienteId === id);
  if (!alvo) {
    return html(res, paginaSimples({
      titulo: 'Cobrança',
      mensagem: 'Não há conta vencida para cobrar',
      detalhe: 'Só se cobra quem está em atraso. A conta pode ter sido paga, ou ainda não venceu.',
      extra: '<div style="margin-top:18px"><a class="bt" href="/painel">Voltar ao painel</a></div>',
    }));
  }

  const mensagem = textoCobranca({
    cliente: alvo.cliente,
    valor: alvo.total,
    vencimento: alvo.vencimento,
    diasAtraso: alvo.diasAtraso,
    negocio: dono.negocio ?? dono.nome,
    itens: alvo.itens,
  });
  // O diário guarda QUE cobrou, nunca o texto — a mensagem tem nome e valor.
  // Cobrança não é lançamento: não entra em CORRIGIVEIS e não se desfaz.
  await gravaOperacao({
    id: novaOperacao(),
    casaId: dono.casaId,
    pessoaId: dono.pessoaId ?? null,
    origem: 'web',
    acao: 'cobranca',
    interpretacao: { clienteId: alvo.clienteId, vencida },
    efeitos: {
      valor: alvo.total, contas: alvo.contas, vencimento: alvo.vencimento,
      diasAtraso: alvo.diasAtraso, comTelefone: !!alvo.telefone,
    },
  }).catch(() => {});

  res.writeHead(302, {
    location: linkDeCobranca({ telefone: alvo.telefone, mensagem }),
    'cache-control': 'no-store, private',
    // a URL do painel não acompanha a pessoa até o WhatsApp
    'referrer-policy': 'no-referrer',
  }).end();
}

/**
 * /planos é pública — quem ainda não contratou precisa ver a tabela. Mas quem
 * está logado vê antes dela a própria assinatura: plano, ciclo e dias que
 * faltam. Sem sessão, nada muda; sem banco, também não.
 */
async function planosWeb(req, res) {
  let dono = null;
  let plano = null;
  if (temBanco()) {
    try {
      dono = await leSessao(cookie(req.headers.cookie, 'sessao'));
      if (dono) { plano = await planoDaCasa(dono.casaId, hojeISO()); dono.acesso = await acessoDe(dono.casaId, dono.pessoaId); }
    } catch { dono = null; plano = null; }
  }
  return html(res, paginaPlanos({ dono, plano }));
}

const PERIODO_VALIDO = /^(hoje|semana|mes|mes-anterior|ano)$/;
const periodoDa = (url) => (PERIODO_VALIDO.test(url.searchParams.get('p') ?? '') ? url.searchParams.get('p') : 'mes');

/**
 * A ficha do cliente: GET mostra, POST salva. O id vem da URL, mas o cliente
 * é sempre procurado DENTRO da casa de quem está logado — id de outra empresa
 * dá 404, igual a id que não existe.
 */
async function fichaWeb(req, res, url, { salvou = false, erros = {}, valores = null } = {}) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const id = url.pathname.split('/')[2];
  const cliente = await clienteDaCasa(dono.casaId, id);
  if (!cliente) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Cliente não encontrado.'); return; }
  const hoje = hojeISO();
  const plano = await planoDaCasa(dono.casaId, hoje);
  const [rel, receber] = await Promise.all([dadosDoRelatorio('clientes', dono.casaId, hoje, 'ano'), dadosDoRelatorio('receber', dono.casaId, hoje)]);
  // o CRM do cliente (no plano +Empresa CRM; nos outros, a vitrine)
  const crm = await crmDaFicha({ dono, plano, clienteId: cliente.id, hoje, form: tokenDoForm(req),
    aviso: url.searchParams.get('crm'), erro: url.searchParams.get('crm_erro') }).catch((e) => { console.error('crm na ficha:', e.message); return null; });
  const credito = await creditoDoCliente(dono.casaId, cliente.id, hoje).catch(() => null);
  const nonce = randomBytes(16).toString('base64');
  html(res, paginaCliente({
    dono, plano, cliente, salvou, erros, nonce, form: tokenDoForm(req), crm: blocoCrmDaFicha(crm), credito, avisoCredito: url.searchParams?.get('credito'),
    podeReceber: dono.acesso.pode('financeiro.lancar'), podeEditar: dono.acesso.pode('clientes.editar'), podeOrcar: dono.acesso.pode('orcamentos.editar'),
    podeRegraCredito: ['proprietario', 'gerente'].includes(dono.acesso.perfil),
    resumo: rel.linhas.find((c) => c.id === cliente.id) ?? null,
    contas: receber.linhas.filter((l) => l.clienteId === cliente.id),
    valores: valores ?? valoresDoCliente(cliente),
  }), cabecalhosSeguros(nonce));
}

async function salvaFichaWeb(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  let campos;
  try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
  if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }
  const id = url.pathname.split('/')[2];
  if (!(await clienteDaCasa(dono.casaId, id))) { erroHtml(res, 404, 'Cliente não encontrado', 'Esse cliente não existe ou foi removido.'); return; }
  const valores = Object.fromEntries([...campos].filter(([k]) => k !== 'form'));
  const v = validaCadastro('clientes', valores);
  if (!v.ok) return fichaWeb(req, res, url, { erros: v.erros, valores });
  const r = await atualizaCliente(dono.casaId, id, v.dados);
  if (r.erros) return fichaWeb(req, res, url, { erros: r.erros, valores });
  return fichaWeb(req, res, url, { salvou: true });
}

/** /clientes, /produtos, /vendas… são o relatório, com a aba do menu acesa. */
const ABA_DO_MENU = {
  '/clientes': { qual: 'clientes', ativo: 'clientes' },
  '/produtos': { qual: 'produtos', ativo: 'produtos' },
  '/vendas': { qual: 'vendas', ativo: 'vendas' },
  '/fornecedores': { qual: 'fornecedores', ativo: 'fornecedores' },
  '/estoque': { qual: 'estoque', ativo: 'estoque' },
};

async function relatoriosWeb(req, res, url, aba = null, { importado = null, cadastro = null, venda = null } = {}) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const hoje = hojeISO();
  await garanteFixas(dono.casaId, hoje).catch(() => {});
  const plano = await planoDaCasa(dono.casaId, hoje);
  const m = url.pathname.match(/^\/relatorios(?:\/([a-z]+)(\.csv|\.xlsx)?)?\/?$/);
  const qual = aba?.qual ?? m?.[1];

  if (!qual && !aba) {
    // "digitar no site": a caixa de busca manda ?q= e cai no relatório certo
    const q = (url.searchParams.get('q') ?? '').slice(0, 120);
    if (q) {
      const achado = qualRelatorio(q);
      if (achado && RELATORIOS[achado.qual]) {
        const alvo = `/relatorios/${achado.qual}${RELATORIOS[achado.qual].periodo ? `?p=${achado.periodo}` : ''}`;
        res.writeHead(302, { location: alvo, 'cache-control': 'no-store' }).end();
        return;
      }
    }
    const resumo = Object.fromEntries(await Promise.all(Object.keys(RELATORIOS)
      .map(async (k) => [k, await dadosDoRelatorio(k, dono.casaId, hoje, 'mes')])));
    const nonce = randomBytes(16).toString('base64');
    html(res, paginaRelatorios({ dono, resumo, busca: q, naoAchei: !!q, nonce, plano }), cabecalhosSeguros(nonce));
    return;
  }

  if (!RELATORIOS[qual]) { erroHtml(res, 404, 'Relatório não encontrado', 'Esse relatório não existe.'); return; }
  const ativo = aba?.ativo ?? 'relatorios';
  // o plano manda aqui também — e no servidor, não só no botão da tela
  const base = RECURSO_DO_RELATORIO[qual] ?? 'relatorio_basico';
  const falta = !pode(plano, base) ? base : (m?.[2] && !pode(plano, 'planilha') ? 'planilha' : null);
  if (falta) {
    const n2 = randomBytes(16).toString('base64');
    html(res, paginaTrancada({ dono, recurso: falta, plano }), cabecalhosSeguros(n2));
    return;
  }
  const codigo = periodoDa(url);
  const acesso = dono.acesso;
  // vendedor: só as vendas dele — no filtro da consulta, não na tela
  const filtro = qual === 'vendas' && acesso.soProprias ? { vendedorId: acesso.funcionarioId ?? SEM_NINGUEM } : {};
  let dados = await dadosDoRelatorio(qual, dono.casaId, hoje, codigo, filtro);
  // custo e margem não saem do servidor para quem não pode ver (nem na planilha)
  const semCusto = !acesso.pode('produtos.custo');
  if (semCusto) dados = semCustoNosDados(dados);
  // Minhas Vendas: a nota de cada venda, e o botão de emitir
  if (qual === 'vendas' && !m?.[2] && acesso.pode('fiscal.ver') && (await configDaCasa(dono.casaId))?.existe) {
    dados = { ...dados, notas: await notasDasVendas(dono.casaId, dados.linhas.map((v) => v.id)), fiscal: { form: tokenDoForm(req), emitir: acesso.pode('fiscal.emitir') } };
  }

  if (m?.[2]) {
    const tipo = m[2].slice(1);
    const nome = `relatorio-${qual}${RELATORIOS[qual].periodo ? `-${codigo}` : ''}-${hoje}.${tipo}`;
    if (tipo === 'csv') {
      const tc = tabelaDoRelatorio(qual, dados);
      if (!tc) { erroHtml(res, 404, 'Não encontrado', 'Esse item não existe ou foi removido.'); return; }
      res.writeHead(200, cabecalhosDoArquivo(nome, 'csv'));
      res.end(csvDaTabela(semCusto ? semColunas(tc, COLUNAS_DE_CUSTO) : tc));
      return;
    }
    let t = tabelaDoRelatorio(qual, dados);
    if (!t) { erroHtml(res, 404, 'Não encontrado', 'Esse item não existe ou foi removido.'); return; }
    if (semCusto) t = semColunas(t, COLUNAS_DE_CUSTO);
    const p = RELATORIOS[qual].periodo ? periodoDoCodigo(codigo, hoje) : null;
    t.subtitulo = p ? `Período: ${dataBR(p.de)} a ${dataBR(p.ate)}` : `Posição em ${dataBR(hoje)}`;
    return enviaXlsx(res, dono.casaId, nome, t);
  }
  const nonce = randomBytes(16).toString('base64');
  const avisos = { ok: 'Fornecedor cadastrado.', ja: 'Esse fornecedor já estava cadastrado.', cheio: `Seu plano (${plano.nome}) já tem o máximo de fornecedores. Para cadastrar mais, veja os planos.`, vazio: 'Escreva o nome do fornecedor.' };
  // Importar aparece nas abas do menu, onde a pessoa está quando quer cadastrar
  const edita = aba && QUAIS_IMPORTAVEIS.has(aba.ativo) && acesso.pode(`${aba.ativo}.editar`);
  const importar = edita
    ? { form: tokenDoForm(req), trancado: aba.ativo === 'produtos' && !pode(plano, 'estoque') ? `Importar produtos faz parte do controle de estoque, que está no ${planoQueTem('estoque')?.nome ?? '+Empresa Plus'}.` : null }
    : null;
  // o botão + Cadastrar das mesmas abas; ?novo=1 chega com ele aberto
  const cad = edita
    ? { form: tokenDoForm(req), aberto: url.searchParams.get('novo') === '1', ...(cadastro ?? {}), trancado: trancaDoCadastro(plano, aba.ativo) }
    : null;
  // + Nova venda na aba Minhas Vendas: a mesma venda do chat, pelo site
  const blocoDeVenda = aba?.ativo === 'vendas' && acesso.pode('vendas.lancar')
    ? { form: tokenDoForm(req), hoje, opcoes: await opcoesDaVendaDo(dono), aberto: url.searchParams.get('novo') === '1', ...(venda ?? {}) }
    : null;
  html(res, paginaRelatorio({ dono, qual, dados, codigo, nonce, plano, ativo, importar, importado, cadastro: cad, venda: blocoDeVenda, semCusto,
    soProprias: qual === 'vendas' && acesso.soProprias,
    // o formulário antigo de uma linha só aparece onde não há o + Cadastrar
    form: qual === 'fornecedores' && !cad && acesso.pode('fornecedores.editar') ? tokenDoForm(req) : null,
    aviso: qual === 'fornecedores' ? avisos[url.searchParams.get('cad')] ?? null : null }), cabecalhosSeguros(nonce));
}

const dataBR = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

const COLUNAS_DE_CUSTO = ['Custo', 'Margem %', 'Custo total', 'Lucro', 'Valor parado'];

/** O módulo do plano que cada rota usa (o resto é de todo plano). */
function recursoDaRota(c) {
  if (c === '/servicos' || c.startsWith('/servicos/')) return 'servicos';
  if (c === '/orcamentos' || c.startsWith('/orcamentos/')) return 'orcamentos';
  if (c.startsWith('/faturas/')) return 'faturas';
  if (c === '/equipe' || c.startsWith('/equipe/')) return 'equipe';
  if (c === '/pdv' || c.startsWith('/pdv/')) return 'pdv';
  if (c === '/crm' || c.startsWith('/crm/')) return 'crm';
  if (c === '/estoque/nota' || c === '/compras/devolucao' || c === '/estoque/depositos' || c === '/estoque/lotes') return 'estoque';
  if (c === '/produtos/grades' || c.startsWith('/produtos/grades/')) return 'estoque';
  if (c === '/estoque/lojas' || c === '/estoque/transferencias' || c.startsWith('/estoque/transferencias/')) return 'multiempresa';
  if (c === '/contador' || c.startsWith('/contador/')) return 'contador';
  if (c === '/gerencial/orcamento' || c === '/gerencial/projecao' || c === '/gerencial/mes') return 'comparativo';
  if (c === '/contratos') return 'contratos';
  if (c === '/aprovacoes' || c === '/auditoria') return 'aprovacoes';
  if (c === '/conciliacao' || c === '/conciliacao/maquininha') return 'conciliacao';
  if (c === '/integracoes') return 'api';
  if (c === '/compras/reposicao') return 'reposicao';
  if (c === '/sugestoes') return 'tarefas';
  if (c === '/creditos') return 'crm';
  if (c === '/comissoes') return 'comissoes';
  if (c === '/fiscal' || c.startsWith('/fiscal/')) return 'fiscal';
  if (c === '/empresas' || c.startsWith('/empresas/')) return 'multiempresa';
  return null;
}
/** Sem plano ativo ainda dá para: ajustar os dados da empresa e mandar fatura (receber o que já existe). */
const POST_EM_LEITURA = new Set(['/painel/passos/ocultar', '/avisos/lidos', '/empresa/avisos', '/empresa/resumo', '/empresa', '/empresa/logo', '/entrar', '/entrar/verificacao', '/conta/senha', '/conta/mfa', '/assinatura', '/assinatura/atualizar', '/assinatura/cancelar']);

/** Id que não é de ninguém: vendedor sem funcionário ligado vê zero vendas, nunca todas. */
const SEM_NINGUEM = '00000000-0000-0000-0000-000000000000';

/** Tira custo e margem das linhas (produtos, estoque, vendas). */
function semCustoNosDados(d) {
  if (!d?.linhas) return d;
  const limpa = (l) => {
    const x = { ...l };
    for (const k of ['custo', 'margem', 'custoTotal', 'lucro', 'valorEmEstoque']) if (k in x) x[k] = null;
    return x;
  };
  const total = d.total && 'valorParado' in d.total ? { ...d.total, valorParado: null } : d.total;
  return { ...d, total, linhas: d.linhas.map(limpa) };
}

/** A planilha sem as colunas que o perfil não vê. */
function semColunas(t, nomes) {
  const fora = new Set(t.colunas.map((c, i) => (nomes.includes(c.titulo ?? c.rotulo ?? c.nome) ? i : -1)).filter((i) => i >= 0));
  if (!fora.size) return t;
  return { ...t, colunas: t.colunas.filter((_, i) => !fora.has(i)), linhas: t.linhas.map((l) => l.filter((_, i) => !fora.has(i))) };
}

/** As opções do "+ Nova venda": o vendedor só pode lançar em nome dele mesmo. */
async function opcoesDaVendaDo(dono) {
  const op = await opcoesDaVenda(dono.casaId, dono.pessoaId);
  if (!dono.acesso?.soProprias) return op;
  return { ...op, soEle: true, vendedores: op.vendedores.filter((x) => x.id === dono.acesso.funcionarioId), vendedorPadrao: dono.acesso.funcionarioId };
}

/** O Excel: a tabela com os dados e o logo da empresa no cabeçalho. */
async function enviaXlsx(res, casaId, nome, tabela) {
  const [empresa, logo] = await Promise.all([dadosDaEmpresa(casaId), logoDaEmpresa(casaId)]);
  const arquivo = await xlsxDaTabela(tabela, { empresa, logo });
  res.writeHead(200, cabecalhosDoArquivo(nome, 'xlsx'));
  res.end(arquivo);
}

/**
 * Minha Equipe. GET: a lista e a folha. POST: "+ Adicionar usuário".
 * Quem não gere a equipe vê a lista sem salário e não adiciona — e o POST
 * confere de novo, porque esconder o botão não é segurança.
 */
async function equipeWeb(req, res, url, { cadastro = null } = {}) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const hoje = hojeISO();
  const plano = await planoDaCasa(dono.casaId, hoje);
  const gere = dono.acesso.pode('equipe.gerir');
  const salarios = dono.acesso.pode('equipe.salarios');
  const cargos = cargosQueAtribui(dono.acesso);

  if (req.method === 'POST' && !cadastro) {
    let campos;
    try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
    if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }
    if (!gere) { res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('Só o titular, o proprietário ou o gerente adicionam pessoas à equipe.'); return; }
    // checkbox desmarcado não vem no POST: sem isto, voltar com erro remarcaria o acesso
    const valores = { ...Object.fromEntries([...campos].filter(([k]) => k !== 'form')), acesso: campos.get('acesso') ?? '' };
    const v = validaMembro(valores);
    if (v.ok && !cargos.includes(v.dados.cargo)) v.ok = false, v.erros = { cargo: 'Você não pode dar esse cargo. Gerente e Proprietário são definidos pelo proprietário.' };
    if (!v.ok) return equipeWeb(req, res, url, { cadastro: { aberto: true, erros: v.erros, valores } });
    // quem não vê salário também não define salário
    if (!salarios) v.dados.salario = null;
    const r = await adicionaMembro(dono.casaId, v.dados, { limite: plano?.limites?.pessoas ?? null });
    if (r.erros) return equipeWeb(req, res, url, { cadastro: { aberto: true, erros: r.erros, valores } });
    // PRG: recarregar a página não adiciona a pessoa de novo
    res.writeHead(303, { location: `/equipe?feito=${v.dados.acesso ? 'acesso' : 'equipe'}`, 'cache-control': 'no-store' }).end();
    return;
  }

  const feito = url?.searchParams?.get('feito');
  const aviso = feito === 'acesso'
    ? 'Adicionado com acesso. Peça para a pessoa mandar um "oi" para o WhatsApp do Zappy Core, do número cadastrado.'
    : feito === 'equipe' ? 'Adicionado à equipe.' : null;
  const nonce = randomBytes(16).toString('base64');
  html(res, paginaEquipe({
    dono, plano, nonce, gere, salarios, cargos: dono.acesso.perfil === 'proprietario' ? null : cargos, aviso, form: tokenDoForm(req),
    dados: await equipeDaCasa(dono.casaId, hoje),
    cadastro: cadastro ?? { aberto: url?.searchParams?.get('novo') === '1' },
    perfis: await perfisDaCasa(dono.casaId).catch(() => null),
    configura: cargosQueConfigura(dono.acesso).length > 0,
  }), cabecalhosSeguros(nonce));
}

/**
 * GET/POST /equipe/perfis — o que cada cargo pode, por empresa (perfis.js).
 * Quem não é proprietário só configura Escritório e Vendedor, e só com o que
 * ele mesmo tem (salvaPerfil garante, não a tela).
 */
async function perfisWeb(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const editaveis = cargosQueConfigura(dono.acesso);
  if (!editaveis.length) { res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('Só o proprietário e o gerente configuram as permissões.'); return; }
  let aviso = null, erro = null, cargo = url.searchParams.get('cargo');
  if (req.method === 'POST') {
    let campos;
    try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
    if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }
    cargo = campos.get('cargo');
    const r = campos.get('acao') === 'padrao'
      ? await restauraPerfil(dono.casaId, cargo, { acesso: dono.acesso })
      : await salvaPerfil(dono.casaId, cargo, [...campos.getAll('p'), campos.get('vendas'), campos.get('orcamentos')].filter(Boolean), { acesso: dono.acesso, pessoaId: dono.pessoaId });
    if (r.ok) {
      res.writeHead(303, { location: `/equipe/perfis?cargo=${encodeURIComponent(cargo)}&feito=${campos.get('acao') === 'padrao' ? 'padrao' : 'salvo'}`, 'cache-control': 'no-store' }).end();
      return;
    }
    erro = r.erro;
  }
  if (!editaveis.includes(cargo)) cargo = editaveis.includes('vendedor') ? 'vendedor' : editaveis[0];
  const feito = url.searchParams.get('feito');
  if (!erro) aviso = feito === 'salvo' ? 'Permissões salvas. Já valem para quem tem este cargo, no site e no WhatsApp.' : feito === 'padrao' ? 'O cargo voltou ao padrão do Zappy Core.' : null;
  const nonce = randomBytes(16).toString('base64');
  html(res, paginaPerfis({ dono, plano: await planoDaCasa(dono.casaId, hojeISO()), cargo, perfis: await perfisDaCasa(dono.casaId), editaveis,
    limite: podeConceder(dono.acesso), form: tokenDoForm(req), nonce, aviso, erro }), cabecalhosSeguros(nonce));
}

/** A ficha de alguém da equipe: /equipe/<id>. Só quem gere a equipe abre. */
async function membroWeb(req, res, url, { salvou = false, erros = {}, valores = null } = {}) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const id = url.pathname.split('/')[2];
  const membro = await membroDaCasa(dono.casaId, id);
  if (!membro) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Não achei essa pessoa na equipe.'); return; }
  // o gerente muda quem está abaixo dele; o titular e outro gerente, não
  const cargos = cargosQueAtribui(dono.acesso);
  const salarios = dono.acesso.pode('equipe.salarios');
  if (membro.titular && dono.acesso.perfil !== 'proprietario' || !cargos.includes(membro.cargo)) {
    res.writeHead(303, { location: '/equipe', 'cache-control': 'no-store' }).end();
    return;
  }
  const hoje = hojeISO();
  const plano = await planoDaCasa(dono.casaId, hoje);

  // salvou ou voltou com erro: o corpo do POST já foi lido, só mostra
  if (req.method === 'POST' && !valores && !salvou) {
    let campos;
    try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
    if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }
    const v2 = { ...Object.fromEntries([...campos].filter(([k]) => k !== 'form')), acesso: campos.get('acesso') ?? '' };
    const v = validaMembro(v2, { editando: true });
    if (v.ok && !cargos.includes(v.dados.cargo)) v.ok = false, v.erros = { cargo: 'Você não pode dar esse cargo. Gerente e Proprietário são definidos pelo proprietário.' };
    if (!v.ok) return membroWeb(req, res, url, { erros: v.erros, valores: v2 });
    // o campo de salário nem aparece para quem não vê salário: o que estava fica
    if (!salarios) v.dados.salario = membro.salario;
    const r = await atualizaMembro(dono.casaId, id, v.dados, { limite: plano?.limites?.pessoas ?? null });
    if (r.erros) return membroWeb(req, res, url, { erros: r.erros, valores: v2 });
    // tirou o próprio acesso: a sessão acabou de cair junto com a pessoa
    if (membro.pessoaId === dono.pessoaId && !v.dados.acesso) { res.writeHead(303, { location: '/' }).end(); return; }
    return membroWeb(req, res, { pathname: url.pathname }, { salvou: true });
  }

  const nonce = randomBytes(16).toString('base64');
  html(res, paginaMembro({
    dono, plano, membro, salvou, erros, nonce, form: tokenDoForm(req), salarios,
    cargos: dono.acesso.perfil === 'proprietario' ? null : cargos,
    valores: valores ?? valoresDoMembro(membro),
  }), cabecalhosSeguros(nonce));
}

// ------------------------------------------------ serviços, orçamentos e faturas

const PERIODOS_SERVICOS = new Set(['mes', 'mes-anterior', 'ano']);
const logoEmDados = (l) => (l ? `data:image/${l.tipo};base64,${Buffer.from(l.bytes).toString('base64')}` : null);
const numOrc = (n) => `ORC-${String(n).padStart(4, '0')}`;

/** Aba Serviços: GET o catálogo; POST "+ Cadastrar serviço". */
async function servicosWeb(req, res, url, { cadastro = null } = {}) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const hoje = hojeISO();
  const plano = await planoDaCasa(dono.casaId, hoje);
  const semCusto = !dono.acesso.pode('produtos.custo');
  if (req.method === 'POST' && !cadastro) {
    let campos;
    try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
    if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }
    const valores = Object.fromEntries([...campos].filter(([k]) => k !== 'form'));
    const v = validaServico(valores);
    if (!v.ok) return servicosWeb(req, res, url, { cadastro: { aberto: true, erros: v.erros, valores } });
    if (semCusto) v.dados.custo = null;
    const r = await salvaServico(dono.casaId, v.dados);
    if (r.erros) return servicosWeb(req, res, url, { cadastro: { aberto: true, erros: r.erros, valores } });
    res.writeHead(303, { location: '/servicos?feito=1', 'cache-control': 'no-store' }).end();
    return;
  }
  const codigo = PERIODOS_SERVICOS.has(url.searchParams.get('p')) ? url.searchParams.get('p') : 'mes';
  const dados = await relServicos(dono.casaId, periodoDoCodigo(codigo, hoje));
  if (semCusto) dados.linhas = dados.linhas.map((l) => ({ ...l, custo: null, margem: null }));
  const nonce = randomBytes(16).toString('base64');
  html(res, paginaServicos({
    dono, plano, dados, codigo, nonce, form: tokenDoForm(req), semCusto,
    podeEditar: dono.acesso.pode('produtos.editar'),
    cadastro: cadastro ?? { aberto: url.searchParams.get('novo') === '1' },
    aviso: url.searchParams.get('feito') ? 'Serviço cadastrado.' : null,
  }), cabecalhosSeguros(nonce));
}

/** A ficha do serviço: /servicos/<id>. */
async function servicoWeb(req, res, url, { salvou = false, erros = {}, valores = null } = {}) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const id = url.pathname.split('/')[2];
  const servico = await servicoDaCasa(dono.casaId, id);
  if (!servico) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Serviço não encontrado.'); return; }
  const semCusto = !dono.acesso.pode('produtos.custo');
  if (req.method === 'POST' && !valores && !salvou) {
    let campos;
    try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
    if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }
    const v2 = Object.fromEntries([...campos].filter(([k]) => k !== 'form'));
    const v = validaServico(v2);
    if (!v.ok) return servicoWeb(req, res, url, { erros: v.erros, valores: v2 });
    // quem não vê custo também não muda o custo
    if (semCusto) v.dados.custo = null;
    const r = await salvaServico(dono.casaId, v.dados, id);
    if (r.erros) return servicoWeb(req, res, url, { erros: r.erros, valores: v2 });
    return servicoWeb(req, res, url, { salvou: true });
  }
  const plano = await planoDaCasa(dono.casaId, hojeISO());
  const nonce = randomBytes(16).toString('base64');
  const s = salvou ? await servicoDaCasa(dono.casaId, id) : servico;
  html(res, paginaServico({
    dono, plano, servico: s, salvou, erros, nonce, form: tokenDoForm(req), semCusto,
    podeEditar: dono.acesso.pode('produtos.editar'), valores: valores ?? valoresDoServico(s),
  }), cabecalhosSeguros(nonce));
}

/** As opções do formulário de orçamento: clientes, catálogo e vendedores. */
async function opcoesDoOrcamento(dono) {
  const [op, catalogo] = await Promise.all([opcoesDaVendaDo(dono), catalogoParaOrcamento(dono.casaId)]);
  return { ...op, catalogo };
}

/** Vendedor só abre (e mexe em) orçamento dele. */
function podeVerProposta(dono, p) {
  return !dono.acesso.soPropriosOrcamentos || (p.vendedorId && p.vendedorId === dono.acesso.funcionarioId);
}

/** As descrições dos serviços do orçamento (vão no documento). */
async function descricoesDosItens(casaId, itens) {
  const ids = itens.map((i) => i.produtoId).filter(Boolean);
  if (!ids.length) return {};
  const r = await consulta('SELECT produto_id, descricao FROM servico_detalhe WHERE casa_id = $1 AND produto_id = ANY($2::uuid[]) AND descricao IS NOT NULL', [casaId, ids]);
  return Object.fromEntries(r.rows.map((x) => [x.produto_id, x.descricao]));
}

/** /orcamentos: GET a lista; POST cria. */
async function propostasWeb(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const hoje = hojeISO();
  const plano = await planoDaCasa(dono.casaId, hoje);
  if (req.method === 'POST') {
    let campos;
    try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
    if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }
    const opcoes = await opcoesDoOrcamento(dono);
    // vendedor faz orçamento em nome dele, qualquer que seja o valor enviado
    if (dono.acesso.soPropriosOrcamentos) campos.set('vendedor', dono.acesso.funcionarioId ?? '');
    const v = validaProposta(campos, hoje, { vendedores: opcoes.vendedores });
    if (!v.ok) return formPropostaWeb(req, res, { dono, plano, hoje, opcoes, erros: v.erros, valores: valoresDoPost(campos) });
    const acimaA = await descontoAcimaDaAlcada(dono, plano, v.dados);
    if (acimaA) return formPropostaWeb(req, res, { dono, plano, hoje, opcoes, erros: { desconto: acimaA }, valores: valoresDoPost(campos) });
    const r = await criaProposta(dono.casaId, v.dados, { pessoaId: dono.pessoaId });
    res.writeHead(303, { location: `/orcamentos/${r.id}?feito=criado`, 'cache-control': 'no-store' }).end();
    return;
  }
  const filtro = dono.acesso.soPropriosOrcamentos ? { vendedorId: dono.acesso.funcionarioId ?? SEM_NINGUEM } : {};
  const nonce = randomBytes(16).toString('base64');
  html(res, paginaPropostas({
    dono, plano, nonce, dados: await listaPropostas(dono.casaId, hoje, filtro),
    podeCriar: dono.acesso.pode('orcamentos.editar'), soProprios: dono.acesso.soPropriosOrcamentos,
    aviso: url.searchParams.get('feito') === 'cancelado' ? 'Orçamento cancelado.' : null,
  }), cabecalhosSeguros(nonce));
}

/**
 * Alçada de desconto (aprovacoes.js) nos orçamentos: acima do % da empresa, só
 * quem aprova (proprietário; gerente se a empresa deixar) dá. Antes, a alçada
 * aparecia na tela mas não valia em lugar nenhum fora do PDV.
 */
async function descontoAcimaDaAlcada(dono, plano, d) {
  if (!pode(plano, 'aprovacoes') || !(d.desconto > 0) || !(d.subtotal > 0)) return null;
  const alc = await alcadasDaCasa(dono.casaId);
  const pct = Math.round((d.desconto / d.subtotal) * 10000) / 100;
  if (!precisaAprovacao(alc, dono.acesso, 'desconto', pct)) return null;
  return 'Desconto de ' + String(pct).replace('.', ',') + '% passa da alçada da empresa (' + String(alc.desconto).replace('.', ',') + '%). Só o proprietário' + (alc.gerenteAprova ? ' ou o gerente' : '') + ' pode dar esse desconto.';
}

/** O que a pessoa digitou, de volta no formulário (itens em linhas). */
function valoresDoPost(campos) {
  const d = campos.getAll('item_descricao'), q = campos.getAll('item_qtd'), p = campos.getAll('item_preco');
  const itens = d.map((x, i) => ({ descricao: x, qtd: q[i] ?? '', preco: p[i] ?? '' })).filter((x) => x.descricao || x.preco);
  const um = (k) => campos.get(k) ?? '';
  return { cliente: um('cliente'), validade: um('validade'), forma: um('forma'), parcelas: um('parcelas'), prazo_dias: um('prazo_dias'),
    desconto: um('desconto'), observacao: um('observacao'), vendedor: um('vendedor'), itens };
}

async function formPropostaWeb(req, res, { dono, plano, hoje, opcoes, erros = {}, valores = {}, editando = null }) {
  const nonce = randomBytes(16).toString('base64');
  html(res, paginaFormProposta({ dono, plano, form: tokenDoForm(req), hoje, valores, erros, opcoes, editando, nonce }), cabecalhosSeguros(nonce));
}

/** GET /orcamentos/novo */
async function novaPropostaWeb(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const hoje = hojeISO();
  const plano = await planoDaCasa(dono.casaId, hoje);
  const opcoes = await opcoesDoOrcamento(dono);
  // "+ Orçamento" a partir da ficha do cliente ou do serviço
  const valores = { cliente: (url.searchParams.get('cliente') ?? '').slice(0, 80) };
  const servico = (url.searchParams.get('servico') ?? '').slice(0, 80);
  if (servico) {
    const s = opcoes.catalogo.find((x) => x.nome.toLowerCase() === servico.toLowerCase());
    if (s) valores.itens = [{ descricao: s.nome, qtd: '1', preco: s.preco.toLocaleString('pt-BR', { minimumFractionDigits: 2 }) }];
  }
  return formPropostaWeb(req, res, { dono, plano, hoje, opcoes, valores });
}

/** /orcamentos/<id>: GET o documento com as ações; POST salva a edição. */
async function propostaWeb(req, res, url, { erro = null } = {}) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const id = url.pathname.split('/')[2];
  const hoje = hojeISO();
  const p = await propostaDaCasa(dono.casaId, id);
  if (!p || !podeVerProposta(dono, p)) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Orçamento não encontrado.'); return; }
  const plano = await planoDaCasa(dono.casaId, hoje);
  const editar = url.pathname.endsWith('/editar');
  if (req.method === 'POST' && !erro) {
    let campos;
    try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
    if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }
    const opcoes = await opcoesDoOrcamento(dono);
    if (dono.acesso.soPropriosOrcamentos) campos.set('vendedor', dono.acesso.funcionarioId ?? '');
    const v = validaProposta(campos, hoje, { vendedores: opcoes.vendedores });
    if (!v.ok) return formPropostaWeb(req, res, { dono, plano, hoje, opcoes, erros: v.erros, valores: valoresDoPost(campos), editando: p });
    const acimaE = await descontoAcimaDaAlcada(dono, plano, v.dados);
    if (acimaE) return formPropostaWeb(req, res, { dono, plano, hoje, opcoes, erros: { desconto: acimaE }, valores: valoresDoPost(campos), editando: p });
    const r = await atualizaProposta(dono.casaId, id, v.dados);
    if (r.erro) return formPropostaWeb(req, res, { dono, plano, hoje, opcoes, erros: { _: r.erro }, valores: valoresDoPost(campos), editando: p });
    res.writeHead(303, { location: `/orcamentos/${id}?feito=salvo`, 'cache-control': 'no-store' }).end();
    return;
  }
  if (editar) {
    if (!['rascunho', 'enviado'].includes(p.status)) { res.writeHead(303, { location: `/orcamentos/${id}` }).end(); return; }
    return formPropostaWeb(req, res, { dono, plano, hoje, opcoes: await opcoesDoOrcamento(dono), valores: valoresDaProposta(p), editando: p });
  }
  const [empresa, logo, descricoes] = await Promise.all([dadosDaEmpresa(dono.casaId), logoDaEmpresa(dono.casaId), descricoesDosItens(dono.casaId, p.itens)]);
  const feito = url.searchParams?.get('feito');
  const avisos = { criado: 'Orçamento salvo como rascunho. Confira abaixo como o cliente vai ver e envie.', salvo: 'Alterações salvas.', aprovado: 'Aprovação registrada: virou venda, com as contas a receber.' };
  const nonce = randomBytes(16).toString('base64');
  html(res, paginaProposta({
    dono, plano, p, empresa, logo: logoEmDados(logo), hoje, form: tokenDoForm(req), descricoes, nonce, erro,
    aviso: avisos[feito] ?? null,
    pode: {
      editar: dono.acesso.pode('orcamentos.editar'),
      aprovar: dono.acesso.pode('orcamentos.editar') && dono.acesso.pode('vendas.lancar'),
      fatura: dono.acesso.pode('cobrar'),
    },
  }), cabecalhosSeguros(nonce));
}

/** POST /orcamentos/<id>/(enviar|aprovar|cancelar) */
async function acaoPropostaWeb(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const [, , id, acao] = url.pathname.split('/');
  let campos;
  try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
  if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }
  const hoje = hojeISO();
  const p = await propostaDaCasa(dono.casaId, id);
  if (!p || !podeVerProposta(dono, p)) { erroHtml(res, 404, 'Proposta não encontrada', 'Essa proposta não existe ou você não tem permissão para vê-la.'); return; }
  const volta = (erro) => propostaWeb(Object.assign(req, { method: 'GET' }), res, new URL(`http://x/orcamentos/${id}`), { erro });

  if (acao === 'cancelar') {
    const r = await cancelaProposta(dono.casaId, id);
    if (r.erro) return volta(r.erro);
    res.writeHead(303, { location: '/orcamentos?feito=cancelado', 'cache-control': 'no-store' }).end();
    return;
  }
  if (acao === 'aprovar') {
    if (!dono.acesso.pode('vendas.lancar')) return volta('Registrar a aprovação cria uma venda — o seu perfil não registra venda.');
    const opId = novaOperacao();
    const r = await aprovaProposta(dono.casaId, id, hoje, { operacaoId: opId, peloDono: true, nome: `registrado por ${dono.nome}` });
    if (r.erro) return volta(r.erro);
    emiteSozinho(dono.casaId, { vendaId: r.vendaId });
    await gravaOperacao({ id: opId, casaId: dono.casaId, pessoaId: dono.pessoaId ?? null, origem: 'web', acao: 'venda',
      interpretacao: { intencao: 'venda', valor: r.total, cliente: r.cliente, orcamento: r.numero }, efeitos: {} }).catch(() => {});
    res.writeHead(303, { location: `/orcamentos/${id}?feito=aprovado`, 'cache-control': 'no-store' }).end();
    return;
  }
  // enviar: um link novo, e a mensagem pronta para o WhatsApp do cliente
  const r = await enviaProposta(dono.casaId, id, hoje);
  if (r.erro) return volta(r.erro);
  const empresa = await dadosDaEmpresa(dono.casaId);
  const link = `${APP_URL}/o/${r.token}`;
  const mensagem = `Olá, ${p.cliente}! Segue o orçamento ${numOrc(p.numero)} da ${empresa?.negocio_nome ?? dono.negocio ?? ''}: ${dinheiroBR(p.total)}, válido até ${dataBR(p.validade)}.\n\n${link}\n\nPelo link você vê os detalhes e aprova com um clique.`;
  const plano = await planoDaCasa(dono.casaId, hoje);
  const nonce = randomBytes(16).toString('base64');
  html(res, paginaLinkPronto({
    dono, plano, nonce, titulo: `${numOrc(p.numero)} pronto para enviar`, url: link,
    whatsapp: linkDeCobranca({ telefone: p.clienteTelefone, mensagem }), semTelefone: !p.clienteTelefone,
    volta: `/orcamentos/${id}`, textoVolta: 'Voltar ao orçamento',
  }), cabecalhosSeguros(nonce));
}

/** O Pix de uma fatura, se a empresa tem chave e ainda falta pagar. */
function pixDaFatura(empresa, f) {
  if (!empresa?.pix_chave || f.quitada || !(f.aberto > 0)) return null;
  const txid = f.vendaNumero ? `V${f.vendaNumero}P${(f.parcela ?? '1').split('/')[0]}` : `F${String(f.id).replace(/-/g, '').slice(0, 20)}`;
  const r = payloadPix({ chave: empresa.pix_chave, nome: empresa.negocio_nome, cidade: empresa.pix_cidade, valor: f.aberto, txid });
  return r.ok ? { payload: r.payload, svg: qrSvg(r.payload) } : null;
}

/** /faturas/<id>: GET a fatura para o dono; POST .../enviar gera o link. */
async function faturaWeb(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const [, , id, acao] = url.pathname.split('/');
  const f = await faturaDaCasa(dono.casaId, id);
  if (!f) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Fatura não encontrada.'); return; }
  const plano = await planoDaCasa(dono.casaId, hojeISO());
  const empresa = await dadosDaEmpresa(dono.casaId);
  const nonce = randomBytes(16).toString('base64');
  if (acao === 'enviar' && req.method === 'POST') {
    let campos;
    try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
    if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }
    const token = await linkDaFatura(dono.casaId, id);
    const link = `${APP_URL}/f/${token}`;
    const mensagem = `Olá, ${f.cliente ?? ''}! Segue a fatura${f.parcela ? ` (parcela ${f.parcela})` : ''} da ${empresa?.negocio_nome ?? dono.negocio ?? ''}: ${dinheiroBR(f.aberto)}, vence em ${dataBR(f.vencimento)}.\n\n${link}\n\n${empresa?.pix_chave ? 'Pelo link dá para pagar com Pix.' : 'Pelo link você vê os detalhes.'}`;
    return html(res, paginaLinkPronto({
      dono, plano, nonce, titulo: 'Fatura pronta para enviar', url: link,
      whatsapp: linkDeCobranca({ telefone: f.clienteTelefone, mensagem }), semTelefone: !f.clienteTelefone,
      volta: `/faturas/${id}`, textoVolta: 'Voltar à fatura',
    }), cabecalhosSeguros(nonce));
  }
  const logo = await logoDaEmpresa(dono.casaId);
  html(res, paginaFaturaDono({
    dono, plano, f, empresa, logo: logoEmDados(logo), pix: pixDaFatura(empresa, f), semPix: !empresa?.pix_chave,
    form: tokenDoForm(req), pode: { receber: dono.acesso.pode('financeiro.lancar') }, nonce,
  }), cabecalhosSeguros(nonce));
}

/** Link público que não existe ou expirou: 404, sem dizer o que havia ali. */
function linkInvalido(res) {
  res.writeHead(404, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', ...cabecalhosSeguros(null) });
  res.end(paginaLinkInvalido());
}

/** Avisa o titular no WhatsApp (melhor esforço: fora da janela de 24h a Meta não entrega). */
/**
 * Aviso ao dono: sempre no painel (avisos.js); no WhatsApp só se a preferência
 * da empresa deixar (padrão: só o que é importante — pede ação).
 * `opcoes` = { tipo, importante, link }. Sem opções, conta como importante.
 */
async function avisaOTitular(casaId, texto, { tipo = 'geral', importante = true, link = null } = {}) {
  try {
    const a = await registraAviso(casaId, { tipo, texto, link, importante });
    if (!a.whatsapp) return;
    const t = (await consulta("SELECT telefone FROM pessoa WHERE casa_id = $1 AND papel = 'titular' AND telefone IS NOT NULL LIMIT 1", [casaId])).rows[0]?.telefone;
    if (t) await enviaTexto(t, texto);
  } catch (e) { console.error('aviso ao titular não saiu:', erroSemDados(e)); }
}

// ------------------------------------------------------------- nota fiscal

const itensDaPendencia = (pend) => `${pend.slice(0, 5).map((p) => `• ${p.texto}`).join('\n')}${pend.length > 5 ? `\n• e mais ${pend.length - 5}` : ''}`;

/** "emitir nota [da venda N]" e "notas do mês" no WhatsApp. */
async function notaPeloWhatsApp(telefone, quem, r, plano) {
  const casaId = quem.casa_id;
  const cfg = await configDaCasa(casaId);
  if (!cfg?.existe) {
    return await enviaTexto(telefone, '🧾 Para emitir nota fiscal, falta configurar: regime, inscrições e o certificado digital. Leva uns minutos, pelo site:\n' +
      await linkPara(telefone, quem, '/fiscal/configurar'));
  }
  if (r.acao === 'lista') {
    const l = await listaNotas(casaId, { mes: hojeISO().slice(0, 7) });
    const t = l.total;
    const ultimas = l.linhas.filter((n) => n.status === 'autorizada').slice(0, 5)
      .map((n) => `• ${MODELOS[n.modelo].nome} nº ${n.numero} — ${dinheiroBR(n.valor_total)}${n.dados?.destinatario?.nome ? ` — ${n.dados.destinatario.nome}` : ''}`);
    return await enviaTexto(telefone, `🧾 *Notas deste mês*\n${t.autorizadas} autorizada${t.autorizadas === 1 ? '' : 's'} (${dinheiroBR(t.valorAutorizado)})` +
      `${t.pendentes ? ` · ${t.pendentes} pendente${t.pendentes === 1 ? '' : 's'}` : ''}${t.canceladas ? ` · ${t.canceladas} cancelada${t.canceladas === 1 ? '' : 's'}` : ''}.` +
      `${ultimas.length ? `\n\n${ultimas.join('\n')}` : ''}${cfg.ambiente === 'homologacao' ? '\n\n_Modo de teste: as notas saem sem valor fiscal._' : ''}\n\nTodas: ${await linkPara(telefone, quem, '/fiscal')}`);
  }
  if (!podeLancar(plano)) return await enviaTexto(telefone, textoSemPlano(plano));
  const venda = await vendaParaNota(casaId, r.venda);
  if (!venda) {
    return await enviaTexto(telefone, r.venda ? `Não achei a venda #${r.venda}. Confira o número em _vendas do mês_.`
      : 'Ainda não há venda registrada. Registre a venda (_vendi 2 cortes pro Ademar no pix_) e depois peça _emitir nota_.');
  }
  const x = await rascunhoDaVenda(casaId, venda.id, { origem: 'whatsapp', pessoaId: quem.pessoa_id });
  if (x.erro) return await enviaTexto(telefone, x.erro);
  let n = await notaDaCasa(casaId, x.id);
  const nome = () => `${MODELOS[n.modelo].nome}${n.numero ? ` nº ${n.numero}` : ''}`;
  const link = async () => linkPara(telefone, quem, `/fiscal/notas/${n.id}`);
  if (n.status === 'autorizada') return await enviaTexto(telefone, `A venda #${venda.numero} já tem nota: *${nome()}*. Para mandar ao cliente ou baixar: ${await link()}`);
  if (n.status === 'processando') return await enviaTexto(telefone, `A nota da venda #${venda.numero} já está sendo processada. Te aviso quando sair.`);
  const pend = await pendenciasDa(casaId, n);
  if (pend.length) {
    return await enviaTexto(telefone, `🧾 Para emitir a nota da venda #${venda.numero} (${dinheiroBR(venda.total)}), falta:\n${itensDaPendencia(pend)}\n\n` +
      `Complete aqui — fica salvo para as próximas: ${await link()}`);
  }
  const e = await emiteNota(casaId, n.id, { pessoaId: quem.pessoa_id, plano, hoje: hojeISO() });
  if (e.erro && !e.status) return await enviaTexto(telefone, `🧾 ${e.erro}`);
  n = await notaDaCasa(casaId, n.id);
  if (n.status === 'autorizada') {
    await marcaAvisado(casaId, n.id);
    return await enviaTexto(telefone, `✅ *${nome()} autorizada* (venda #${venda.numero}, ${dinheiroBR(n.valor_total)}).${n.ambiente === 'homologacao' ? ' _Teste, sem valor fiscal._' : ''}\n\nPara mandar ao cliente e baixar o PDF: ${await link()}`);
  }
  if (n.status === 'rejeitada') {
    await marcaAvisado(casaId, n.id);
    return await enviaTexto(telefone, `⚠️ A nota da venda #${venda.numero} *não foi aceita*.\n${(n.mensagem ?? '').split('\n')[0]}\n\nCorrija aqui: ${await link()}`);
  }
  return await enviaTexto(telefone, `🧾 Nota da venda #${venda.numero} enviada (${dinheiroBR(n.valor_total)}). ${n.modelo.startsWith('nfs') ? 'A prefeitura' : 'A SEFAZ'} costuma responder em instantes — te aviso aqui.`);
}

/**
 * A nota que sai sozinha depois da venda (Configurar → "emitir ao registrar a
 * venda"). Nunca segura a resposta da venda: roda à parte. Se falta dado, não
 * emite — avisa o dono com o que falta e o link.
 */
function emiteSozinho(casaId, { vendaId = null, numero = null }) {
  (async () => {
    const cfg = await configDaCasa(casaId);
    if (!cfg?.existe || !cfg.emite_ao_vender) return;
    const plano = await planoDaCasa(casaId, hojeISO());
    if (!podeLancar(plano) || !pode(plano, 'fiscal')) return;
    const venda = vendaId ? { id: vendaId } : await vendaParaNota(casaId, numero);
    if (!venda) return;
    const r = await rascunhoDaVenda(casaId, venda.id, { origem: 'automatica' });
    if (r.erro || r.existia) return;
    const n = await notaDaCasa(casaId, r.id);
    const pend = await pendenciasDa(casaId, n);
    if (pend.length) {
      await avisaOTitular(casaId, `🧾 A nota da venda #${n.venda_numero} não saiu sozinha — falta:\n${itensDaPendencia(pend)}\n\nComplete e emita: ${APP_URL}/fiscal/notas/${r.id}`);
      return;
    }
    const e = await emiteNota(casaId, r.id, { plano, hoje: hojeISO() });
    if (e.erro && !e.status) await avisaOTitular(casaId, `🧾 A nota da venda #${n.venda_numero} não saiu: ${e.erro}`);
    else await fiscalWeb().avisaSeFor(casaId, r.id);
  })().catch((e) => console.error('nota automática não saiu:', erroSemDados(e)));
}

/**
 * /o/<token>: o orçamento para o cliente, sem login. O código do link é o
 * único acesso: vale para UM documento, expira, e o banco só guarda o hash.
 */
async function orcamentoPublicoWeb(req, res, url) {
  const token = url.pathname.split('/')[2];
  const alvo = await abreLink(token, 'orcamento');
  if (!alvo) { req.resume(); return linkInvalido(res); }
  const hoje = hojeISO();
  let erro = null;
  if (req.method === 'POST') {
    // A página vai com referrer-policy no-referrer, e aí o navegador manda
    // "Origin: null" no próprio formulário. Recusa só origem DE VERDADE e
    // diferente; o código do link é o acesso, e o IP tem teto.
    const origem = req.headers.origin;
    let deFora = false;
    if (origem && origem !== 'null') { try { deFora = new URL(origem).host !== req.headers.host; } catch { deFora = true; } }
    if (deFora) { req.resume(); res.writeHead(403).end(); return; }
    if (ipAcimaDoLimite(req, 20, 60)) { req.resume(); res.writeHead(429).end(); return; }
    let campos;
    try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
    const nome = String(campos.get('nome') ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
    const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();
    const planoDaEmpresa = await planoDaCasa(alvo.casaId, hoje);
    if (campos.get('acao') === 'aprovar' && !podeLancar(planoDaEmpresa)) {
      erro = 'Não foi possível aprovar agora. Fale com quem enviou o orçamento.';
    } else if (campos.get('acao') === 'aprovar') {
      if (nome.length < 2) erro = 'Escreva o seu nome para aprovar.';
      else if (campos.get('concordo') !== 'sim') erro = 'Marque que concorda com o valor e as condições.';
      else {
        const opId = novaOperacao();
        const r = await aprovaProposta(alvo.casaId, alvo.alvoId, hoje, { nome, ip, operacaoId: opId });
        if (r.ok) {
          await gravaOperacao({ id: opId, casaId: alvo.casaId, pessoaId: null, origem: 'web', acao: 'venda',
            interpretacao: { intencao: 'venda', valor: r.total, cliente: r.cliente, orcamento: r.numero, peloCliente: true }, efeitos: {} }).catch(() => {});
          await avisaOTitular(alvo.casaId, `✅ *${r.cliente}* aprovou o orçamento ${numOrc(r.numero)} (${dinheiroBR(r.total)}).\nVirou a venda #${r.vendaNumero}, com as contas a receber.`, { tipo: 'orcamento_aprovado', importante: true });
          emiteSozinho(alvo.casaId, { vendaId: r.vendaId });
          res.writeHead(303, { location: `/o/${token}?feito=aprovado`, 'cache-control': 'no-store' }).end();
          return;
        }
        // limite de crédito: o cliente vê só "fale com quem enviou"; o dono fica sabendo o porquê
        if (r.semCredito) {
          const p = await consulta('SELECT p.numero, c.nome FROM proposta p LEFT JOIN cliente c ON c.id = p.cliente_id WHERE p.id = $1 AND p.casa_id = $2', [alvo.alvoId, alvo.casaId]).then((x) => x.rows[0]).catch(() => null);
          await avisaOTitular(alvo.casaId, `🔒 *${p?.nome ?? 'O cliente'}* tentou aprovar o orçamento ${numOrc(p?.numero ?? 0)} pelo link, mas passaria do limite de crédito (ou tem conta atrasada). Aprove pelo site depois de ajustar o limite ou receber.`, { tipo: 'orcamento_aprovado', importante: true }).catch(() => {});
        }
        erro = r.jaAprovado ? null : r.semEstoque ? 'Não foi possível aprovar agora. Fale com quem enviou o orçamento.' : r.erro;
      }
    } else if (campos.get('acao') === 'recusar') {
      const motivo = String(campos.get('motivo') ?? '').replace(/\s+/g, ' ').trim().slice(0, 500) || null;
      const r = await recusaProposta(alvo.casaId, alvo.alvoId, hoje, { nome: nome || null, motivo, ip });
      if (r.ok) {
        const p0 = await propostaDaCasa(alvo.casaId, alvo.alvoId);
        await avisaOTitular(alvo.casaId, `❌ *${p0?.cliente ?? 'O cliente'}* recusou o orçamento ${numOrc(p0?.numero ?? 0)}${motivo ? `: "${motivo}"` : '.'}`, { tipo: 'orcamento_recusado', importante: false });
        res.writeHead(303, { location: `/o/${token}`, 'cache-control': 'no-store' }).end();
        return;
      }
      erro = r.erro;
    }
  }
  const p = await propostaDaCasa(alvo.casaId, alvo.alvoId);
  if (!p) return linkInvalido(res);
  const [empresa, logo, descricoes] = await Promise.all([dadosDaEmpresa(alvo.casaId), logoDaEmpresa(alvo.casaId), descricoesDosItens(alvo.casaId, p.itens)]);
  // aprovado: o cliente já paga dali mesmo, parcela por parcela
  const pixDasFaturas = [];
  for (const x of p.faturas) {
    const f = await faturaDaCasa(alvo.casaId, x.id);
    if (f) pixDasFaturas.push({ ...f, pix: pixDaFatura(empresa, f) });
  }
  const nonce = randomBytes(16).toString('base64');
  html(res, paginaOrcamentoPublico({
    p, empresa, logo: logoEmDados(logo), hoje, token, erro, descricoes, pixDasFaturas, nonce,
    feito: url.searchParams.get('feito'),
  }), { ...cabecalhosSeguros(nonce), 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer' });
}

/** /f/<token>: a fatura para o cliente, com o Pix. */
async function faturaPublicaWeb(req, res, url) {
  const alvo = await abreLink(url.pathname.split('/')[2], 'fatura');
  if (!alvo) return linkInvalido(res);
  const f = await faturaDaCasa(alvo.casaId, alvo.alvoId);
  if (!f) return linkInvalido(res);
  const [empresa, logo] = await Promise.all([dadosDaEmpresa(alvo.casaId), logoDaEmpresa(alvo.casaId)]);
  const nonce = randomBytes(16).toString('base64');
  html(res, paginaFaturaPublica({ f, empresa, logo: logoEmDados(logo), pix: pixDaFatura(empresa, f), nonce }),
    { ...cabecalhosSeguros(nonce), 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer' });
}

/** Financeiro: /financeiro/<aba>?m=AAAA-MM, e .csv de cada aba. */
async function financeiroWeb(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const hoje = hojeISO();
  await garanteFixas(dono.casaId, hoje).catch(() => {});
  const plano = await planoDaCasa(dono.casaId, hoje);
  const m = url.pathname.match(/^\/financeiro(?:\/([a-z]+)(\.csv|\.xlsx)?)?\/?$/);
  if (!m) { erroHtml(res, 404, 'Não encontrado', 'Essa página não existe.'); return; }
  const aba = m[1] ?? 'contas';
  if (!ABAS_FIN.some(([k]) => k === aba)) { erroHtml(res, 404, 'Aba não encontrada', 'Essa aba do financeiro não existe.'); return; }
  // fluxo de caixa é do Plus, como no painel; o resto é de todo plano
  const recurso = aba === 'fluxo' ? 'projecao' : 'contas';
  if (!pode(plano, recurso)) {
    const n2 = randomBytes(16).toString('base64');
    return html(res, paginaTrancada({ dono, recurso, plano, nonce: n2 }), cabecalhosSeguros(n2));
  }
  if (m[2] && !pode(plano, 'planilha')) {
    const n3 = randomBytes(16).toString('base64');
    return html(res, paginaTrancada({ dono, recurso: 'planilha', plano, nonce: n3 }), cabecalhosSeguros(n3));
  }
  const mes = mesDe(url.searchParams.get('m'), hoje);
  const filtro = {
    tipo: ['entrada', 'saida'].includes(url.searchParams.get('tipo')) ? url.searchParams.get('tipo') : null,
    situacao: ['pendente', 'baixado'].includes(url.searchParams.get('situacao')) ? url.searchParams.get('situacao') : null,
    horizonte: horizonteDe(url.searchParams.get('h')),
  };
  const dados = await dadosDoFinanceiro(aba, dono.casaId, mes, hoje, filtro);
  if (m[2]) {
    const tipo = m[2].slice(1);
    const nome = `financeiro-${aba}-${mes.chave}.${tipo}`;
    if (tipo === 'csv') {
      res.writeHead(200, cabecalhosDoArquivo(nome, 'csv'));
      res.end(csvDoFinanceiro(aba, dados, mes));
      return;
    }
    return enviaXlsx(res, dono.casaId, nome, tabelaDoFinanceiro(aba, dados, mes));
  }
  const nonce = randomBytes(16).toString('base64');
  // volta do "Receber": o id da conta vem no endereço, nunca o nome do cliente
  let aviso = null;
  const recebido = url.searchParams.get('recebido');
  if (aba === 'receber' && recebido) {
    const t = await tituloAReceber(dono.casaId, recebido);
    if (t) aviso = t.aberto
      ? `Recebimento registrado de ${t.cliente ?? 'cliente'}. Ainda faltam ${dinheiroBR(t.saldo)} nesta conta.`
      : `Recebimento registrado de ${t.cliente ?? 'cliente'}. Conta quitada.`;
  }
  const pago = url.searchParams.get('pago');
  if (aba === 'pagar' && pago) {
    const t = await tituloAPagar(dono.casaId, pago);
    if (t) aviso = t.aberto
      ? `Pagamento registrado: ${t.oQue}. Ainda faltam ${dinheiroBR(t.saldo)} nesta conta.`
      : `Pagamento registrado: ${t.oQue}. Conta quitada.`;
  }
  html(res, paginaFinanceiro({ dono, aba, mes, dados, filtro: Object.fromEntries(Object.entries(filtro).filter(([k, v]) => v && k !== "horizonte")), plano, nonce, aviso }), cabecalhosSeguros(nonce));
}

/** POST /fornecedores — cadastrar fornecedor pelo site (o mesmo do "cadastrar fornecedor X"). */
async function cadastraFornecedorWeb(req, res) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  let campos;
  try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
  if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }
  const volta = (cad) => res.writeHead(303, { location: `/fornecedores?cad=${cad}`, 'cache-control': 'no-store' }).end();
  const nome = String(campos.get('nome') ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!nome) return volta('vazio');
  const plano = await planoDaCasa(dono.casaId, hojeISO());
  const ja = (await consulta(`SELECT 1 FROM fornecedor WHERE casa_id = $1 AND ${semAcentoSql('nome')} = ${semAcentoSql('$2')}`, [dono.casaId, nome])).rowCount;
  if (ja) return volta('ja');
  if (noLimite(plano, 'fornecedores', await quantos(dono.casaId, 'fornecedores')).cheio) return volta('cheio');
  await cadastraNome(dono.casaId, 'fornecedor', nome);
  return volta('ok');
}

/**
 * Nome de cliente é texto livre e vai para as páginas. O esc() já impede
 * injeção; a CSP é a segunda porta: mesmo que um escape falhe um dia, script
 * sem o nonce desta resposta não roda.
 */
function cabecalhosSeguros(nonce) {
  return {
    'content-security-policy': [
      "default-src 'none'",
      `script-src 'nonce-${nonce}'`,
      "style-src 'unsafe-inline' https://fonts.googleapis.com",
      'font-src https://fonts.gstatic.com',
      "img-src 'self' data:",
      "connect-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; '),
  };
}

async function painelWeb(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  await garanteFixas(dono.casaId, hojeISO()).catch(() => {});
  const plano = await planoDaCasa(dono.casaId, hojeISO());
  // comparar com mês passado e ano é do Plus: o servidor recusa, não só a tela
  let codigo = periodoDa(url);
  if (!pode(plano, 'comparativo') && ['mes-anterior', 'ano'].includes(codigo)) codigo = 'mes';
  const dados = await dadosDoPainel(dono.casaId, hojeISO(), dono.tetoAnual, codigo);
  // a carteira de cobrança não depende do período do retrovisor: quem está
  // devendo hoje está devendo hoje, o seletor lá embaixo não muda isso
  const cobranca = pode(plano, 'inadimplencia') ? await paraCobrar(dono.casaId, hojeISO()) : null;
  // conta nova: a lista de primeiros passos (só o dono vê e fecha)
  // (na demonstração, não: a empresa de exemplo já está montada)
  const passos = dono.acesso.titular && !dono.demo ? await primeirosPassos(dono.casaId, plano).catch(() => null) : null;
  // o PDV aberto agora (quem vê o financeiro)
  const caixas = pode(plano, 'pdv') && dono.acesso.pode('financeiro.ver') ? await caixasAbertos(dono.casaId).catch(() => null) : null;
  // os avisos do sistema (o que antes ia todo ao WhatsApp): para quem cuida da empresa
  const avisos = dono.acesso.pode('empresa') ? await Promise.all([avisosRecentes(dono.casaId, 8), naoLidos(dono.casaId)]).then(([lista, n]) => ({ lista, naoLidos: n })).catch(() => null) : null;
  const nonce = randomBytes(16).toString('base64');
  html(res, paginaPainel({ dono, dados, nonce, plano, cobranca, passos, form: passos ? tokenDoForm(req) : null, caixas, avisos, formAvisos: tokenDoForm(req) }), {
    'content-security-policy': [
      "default-src 'none'",
      `script-src 'nonce-${nonce}'`,
      "style-src 'unsafe-inline' https://fonts.googleapis.com",
      'font-src https://fonts.gstatic.com',
      "img-src 'self' data:",
      "connect-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; '),
  });
}

/** POST /avisos/lidos (painel) e /empresa/avisos (a preferência: o que vai ao WhatsApp). */
async function avisosWeb(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  let campos;
  try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
  if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }
  if (url.pathname === '/avisos/lidos') {
    await marcaLidos(dono.casaId);
    res.writeHead(303, { location: '/painel', 'cache-control': 'no-store' }).end();
    return;
  }
  if (url.pathname === '/empresa/resumo') {
    await salvaResumo(dono.casaId, { ligado: campos.get('ligado'), hora: campos.get('hora'), para: campos.get('para') });
    res.writeHead(303, { location: '/empresa?resumo=salvo#resumo', 'cache-control': 'no-store' }).end();
    return;
  }
  const r = await salvaPreferenciaDeAvisos(dono.casaId, campos.get('avisos'));
  res.writeHead(303, { location: r.erro ? '/empresa#avisos' : '/empresa?avisos=salvo#avisos', 'cache-control': 'no-store' }).end();
}

/** POST /painel/passos/ocultar — "não mostrar mais" a lista de primeiros passos. */
async function ocultaPassosWeb(req, res) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const f = await campos(req);
  if (!f || f.get('form') !== tokenDoForm(req)) { res.writeHead(403).end(); return; }
  await ocultaPassos(dono.casaId);
  res.writeHead(303, { location: '/painel', 'cache-control': 'no-store' }).end();
}

// ------------------------------------------------------------ web: perguntar · histórico

/** Token anti-CSRF: derivado do cookie de sessão (quem não tem o cookie não calcula). */
const tokenDoForm = (req) => createHash('sha256').update(`form:${cookie(req.headers.cookie, 'sessao') ?? ''}`).digest('hex').slice(0, 32);

async function perguntarWeb(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  await garanteFixas(dono.casaId, hojeISO()).catch(() => {});
  const plano = await planoDaCasa(dono.casaId, hojeISO());
  const q = (url.searchParams.get('q') ?? '').slice(0, 300).trim();
  let resposta = null, trancadoEm = null, ajuda = null, analise = null;
  // "como faço…?": a central de ajuda responde (artigo + link), sem IA
  if (q && pedeAjuda(q)) ajuda = achaAjuda(q);
  if (q && !ajuda?.length) {
    const r = interpreta(q, hojeISO());
    const cenario = r.intencao === 'simulacao' ? r.cenario : qualCenario(q);
    // aqui tudo é pergunta: "produtos mais vendidos", sem ponto de interrogação, também
    const pergunta = (r.intencao === 'pergunta' ? r.pergunta : null) ?? qualPergunta(q, hojeISO(), { semPerguntar: true });
    if (cenario) {
      if (pode(plano, 'projecao')) resposta = await simula(dono.casaId, cenario, hojeISO()); else trancadoEm = 'projecao';
    } else {
      const porRegra = async () => {
        const recurso = RECURSO_DA_PERGUNTA[pergunta.tipo];
        if (recurso && !pode(plano, recurso)) { trancadoEm = recurso; return null; }
        return respondePergunta(dono.casaId, pergunta, hojeISO(), { plano, acesso: dono.acesso });
      };
      const analisa = !!(pedeAnalise(q) || !pergunta);
      if (pergunta && !analisa) resposta = await porRegra();
      else if (!pedeAnalise(q) && qualRelatorio(q)) {
        // "inadimplentes", "vendas da semana": é nome de relatório, abre o relatório
        res.writeHead(302, { location: `/relatorios?q=${encodeURIComponent(q)}` }).end();
        return;
      } else {
        // o analista (IA com as consultas do sistema); sem ele, a regra fixa
        const negocio = (await consulta('SELECT negocio_nome FROM casa WHERE id = $1', [dono.casaId])).rows[0]?.negocio_nome ?? '';
        // na demonstração, cada visitante faz até 8 perguntas à IA por hora; depois, só a regra fixa
        const semIa = dono.demo && ipAcimaDoLimite(req, 8, 60, perguntasDaDemoPorIp);
        const a = semIa ? null : await perguntaAoAnalista({ casaId: dono.casaId, hoje: hojeISO(), plano, acesso: dono.acesso, negocio, nome: dono.nome }, q)
          .catch((e) => { console.error('analista:', e.message); return null; });
        if (a?.texto) { resposta = a.texto; analise = a; }
        else if (pergunta) resposta = await porRegra() ?? (a?.cota ? textoCotaCheia(a.limite) : null);
        else if (a?.cota) resposta = textoCotaCheia(a.limite);
        else {
          // não é pergunta sobre os números: talvez a ajuda tenha o assunto
          ajuda = achaAjuda(q);
          if (!ajuda.length) resposta = textoNaoEntendi(q);
        }
      }
    }
  }
  html(res, paginaPergunta({ dono, plano, pergunta: q, resposta, trancadoEm, ajuda, analise }), cabecalhosSeguros(null));
}

async function historicoWeb(req, res, url, aviso = null) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const plano = await planoDaCasa(dono.casaId, hojeISO());
  const ops = (await listaOperacoes(dono.casaId, 80)).map((op) => ({ ...op, resumo: resumoDaOperacao(op), mensagem: privadoDe(op).mensagem }));
  html(res, paginaHistorico({ dono, plano, ops, form: tokenDoForm(req), aviso, desfazTodos: dono.acesso.pode('desfazer.todos') }), cabecalhosSeguros(null));
}

/** POST /historico/desfazer — o mesmo desfazer do WhatsApp, pela web. */
async function desfazerWeb(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  let campos;
  try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
  if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }
  const op = await operacaoPorId(dono.casaId, campos.get('id'));
  if (!op) return await historicoWeb(req, res, url, 'Não achei esse lançamento.');
  // desfazer o lançamento de outra pessoa é do gerente e do proprietário
  if (op.pessoa_id !== dono.pessoaId && !dono.acesso.pode('desfazer.todos')) {
    return await historicoWeb(req, res, url, 'Esse lançamento é de outra pessoa. Só o gerente ou o proprietário desfazem lançamento dos outros.');
  }
  const d = await desfazOperacao(dono.casaId, op.id);
  return await historicoWeb(req, res, url, d.ok ? `Desfeito: ${resumoDaOperacao(op)}.` : MOTIVO_NAO_DESFEZ[d.motivo]);
}

// ------------------------------------------------------ entrar pelo site
//
// E-mail e senha (senha.js). A primeira senha, e a de quem esqueceu, nasce
// pelo link de uso único que o bot manda ao receber "senha".
// Quem já tem sessão vai direto para o painel.

/** Pedido de outro site não pode disparar login (nem gastar mensagem). */
function mesmaOrigem(req) {
  const origem = req.headers.origin;
  if (!origem) return true;                       // navegador antigo ou formulário do próprio site
  try {
    const hostOrigem = new URL(origem).host;
    // Railway (e outros proxies reversos) podem alterar req.headers.host;
    // X-Forwarded-Host preserva o host original visto pelo navegador.
    const hostReq = req.headers['x-forwarded-host']?.split(',')[0]?.trim() || req.headers.host;
    return hostOrigem === hostReq;
  } catch { return false; }
}

// teto por IP, na memória desta instância: barra a varredura de números
const pedidosPorIp = new Map();
function ipAcimaDoLimite(req, max = 12, minutos = 60, mapa = pedidosPorIp) {
  const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();
  const agora = Date.now();
  const antes = (mapa.get(ip) ?? []).filter((t) => agora - t < minutos * 60000);
  antes.push(agora);
  mapa.set(ip, antes);
  if (mapa.size > 5000) mapa.clear();
  return antes.length > max;
}
/** Perguntas à IA na demonstração, por visitante: a cota é da empresa de exemplo, que todos dividem. */
const perguntasDaDemoPorIp = new Map();


const PLANOS_DO_SITE = ['essencial', 'empresa', 'pdv', 'crm'];
/** Depoimentos publicados no console (depoimentos.js: só de cliente de verdade). */
const depoimentosPublicos = () => depoimentosPublicados(6);

/** Página pública (site de venda): cache curto, e o link de indicação guardado para o botão. */
const PAGINA_PUBLICA = { 'cache-control': 'no-cache', 'referrer-policy': 'strict-origin-when-cross-origin' };
const refValido = (r) => (/^[A-Z0-9]{4,12}$/.test(String(r ?? '').toUpperCase()) ? String(r).toUpperCase() : null);

async function siteWeb(req, res, url) {
  const ref = refValido(url.searchParams.get('ref'));
  // quem já entrou e abre a raiz vai direto para o painel (o site é para quem ainda não é cliente)
  if (url.pathname === '/' && temBanco() && cookie(req.headers.cookie, 'sessao') && await leSessao(cookie(req.headers.cookie, 'sessao'))) {
    res.writeHead(302, { location: '/painel', 'cache-control': 'no-store' }).end();
    return;
  }
  const depoimentos = temBanco() ? await depoimentosPublicos().catch(() => []) : [];
  if (url.pathname === '/') return html(res, paginaInicio({ ref, depoimentos }), PAGINA_PUBLICA);
  const p = paginaSegmento(url.pathname.split('/')[2], { ref, depoimentos });
  if (!p) { res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' }).end(paginaSimples({ titulo: 'Não encontrado', mensagem: 'Página não encontrada', extra: '<div style="margin-top:18px"><a class="bt" href="/">Ir para o início</a></div>' })); return; }
  return html(res, p, PAGINA_PUBLICA);
}

/**
 * /comecar: o botão "Testar grátis". Abre o WhatsApp com a mensagem pronta
 * (plano e código de indicação, se houver) — a conversa faz o cadastro. O
 * número vem de WHATSAPP_NUMERO_PUBLICO; sem ele, a página diz "em breve".
 */
async function comecarWeb(req, res, url) {
  const numero = String(process.env.WHATSAPP_NUMERO_PUBLICO ?? '').replace(/\D/g, '');
  const plano = PLANOS_DO_SITE.includes(url.searchParams.get('plano')) ? url.searchParams.get('plano') : null;
  const ref = refValido(url.searchParams.get('ref'));
  const parceiro = refValido(url.searchParams.get('parceiro'));
  if (!numero) return html(res, paginaComecar({}), { 'cache-control': 'no-store' });
  const msg = `Oi! Quero testar o Zappy Core.${ref ? ` Indicação: ${ref}` : ''}${parceiro ? ` Parceiro: ${parceiro}` : ''}`;
  const link = `https://wa.me/${numero}?text=${encodeURIComponent(msg)}`;
  return html(res, paginaComecar({ link, qr: qrSvg(link), plano }), { 'cache-control': 'no-store' });
}

/**
 * GET /demo: o botão "Ver demonstração" do site (demo.js). Abre uma sessão de
 * visitante na empresa de exemplo — só para ver. Desligado sem DEMO_ABERTA=1.
 */
async function demoWeb(req, res) {
  if (!demoAberta() || !temBanco()) { res.writeHead(302, { location: '/', 'cache-control': 'no-store' }).end(); return; }
  if (ipAcimaDoLimite(req, 20, 60)) {
    return html(res, paginaSimples({ titulo: 'Demonstração', mensagem: 'Muitas aberturas deste computador',
      detalhe: 'Espere alguns minutos e tente de novo.' }), cabecalhosSeguros(null));
  }
  let casaId = await demoPronta(hojeISO());
  if (!casaId) {
    // No Cloud Run o processador só anda durante uma requisição: a montagem
    // em segundo plano ficaria parada. Então o visitante segura a requisição
    // enquanto ela anda (até 25 s) e a página tenta de novo logo em seguida.
    await Promise.race([esperaMontagem(), new Promise((ok) => setTimeout(ok, 25000))]);
    casaId = await demoPronta(hojeISO());
  }
  const s = casaId ? await entraNaDemo(casaId, req.headers['user-agent']) : null;
  if (!s) {
    // a primeira montagem leva cerca de um minuto: a página tenta de novo sozinha
    return html(res, paginaSimples({ titulo: 'Demonstração', mensagem: 'Preparando a demonstração…',
      detalhe: 'Estamos montando a empresa de exemplo com 90 dias de movimento. Esta página abre sozinha em alguns segundos.',
      extra: '<meta http-equiv="refresh" content="1"><div style="margin-top:18px"><a class="bt" href="/demo">Tentar agora</a></div>' }), cabecalhosSeguros(null));
  }
  // sessão curta: o visitante não precisa de 7 dias
  res.writeHead(302, { location: '/painel', 'cache-control': 'no-store', 'set-cookie': cookieDeSessao(s.sessao, 1) }).end();
}

/**
 * Na demonstração nada grava: formulário nenhum, nem assinatura, senha ou
 * conta (que ficam fora do donoOuEntrar). Devolve true se já respondeu.
 */
const DEMO_SO_VER = /^\/(assinatura|conta|faturas|migrar|importar)(\/|$)/;
async function bloqueiaNaDemo(req, res, url) {
  const token = cookie(req.headers.cookie, 'sessao');
  if (!token || (req.method === 'GET' && !DEMO_SO_VER.test(url.pathname))) return false;
  if (url.pathname === '/sair') return false;
  const s = await leSessao(token);
  if (!s?.demo) return false;
  if (req.method !== 'GET') req.resume();
  res.writeHead(403, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...cabecalhosSeguros(null) });
  res.end(paginaSimples({
    titulo: 'Demonstração', mensagem: 'Na demonstração, nada é gravado',
    detalhe: 'Aqui é só para ver como o Zappy Core funciona com dados de exemplo. Com a sua empresa, é só lançar: pelo site, pelo PDV ou mandando "vendi 2 cafés no pix" no WhatsApp.',
    extra: '<div style="margin-top:18px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap"><a class="bt" href="/painel">Voltar à demonstração</a><a class="bt" href="/comecar">Assinar agora</a></div>',
  }));
  return true;
}

function texto(res, corpo, tipo) {
  res.writeHead(200, { 'content-type': `${tipo}; charset=utf-8`, 'cache-control': 'public, max-age=3600' }).end(corpo);
}

async function abertura(req, res) {
  const dono = await leSessao(cookie(req.headers.cookie, 'sessao'));
  if (dono) { res.writeHead(302, { location: '/painel', 'cache-control': 'no-store' }).end(); return; }
  html(res, paginaEntrar({}), cabecalhosSeguros(null));
}

async function campos(req) {
  try { return new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch { return null; }
}

/** POST /entrar — e-mail e senha (senha.js). */
async function entraComSenhaWeb(req, res) {
  if (!mesmaOrigem(req)) { res.writeHead(403).end(); return; }
  const f = await campos(req);
  if (!f) { res.writeHead(400).end(); return; }
  const email = (f.get('email') ?? '').slice(0, 120).trim();
  // limite por IP (o scrypt já é caro; isto segura quem testa muitos e-mails)
  if (ipAcimaDoLimite(req, 30, 15)) {
    console.warn('tentativas de senha acima do limite por IP');
    return html(res, paginaEntrar({ erro: 'Muitas tentativas deste computador. Espere alguns minutos.', valor: email }), cabecalhosSeguros(null));
  }
  const r = await entraComSenha(email, f.get('senha') ?? '', req.headers['user-agent']);
  // a segunda etapa (mfa.js): o código do app, ou o que foi para o WhatsApp
  if (r.mfa) {
    if (r.metodo === 'whatsapp') console.log('login com senha: código mandado no WhatsApp');
    return html(res, paginaSegundaEtapa({ desafio: r.desafio, metodo: r.metodo, final: r.final,
      erro: r.erroDoEnvio ? ERROS_DO_CODIGO[r.erroDoEnvio] ?? ERROS_DO_CODIGO.falhou : null }), cabecalhosSeguros(null));
  }
  if (r.ok) {
    console.log('entrou com senha');
    res.writeHead(302, { location: '/painel', 'set-cookie': cookieDeSessao(r.sessao), 'cache-control': 'no-store' }).end();
    return;
  }
  const erro = r.motivo === 'travada'
    ? `Muitas senhas erradas: o acesso ficou travado por ${MINUTOS_TRAVADO} minutos. Esqueceu? Mande "senha" no WhatsApp.`
    : 'E-mail ou senha não conferem. Primeiro acesso? Mande "senha" no WhatsApp para criar a sua.';
  html(res, paginaEntrar({ erro, valor: email }), cabecalhosSeguros(null));
}

/** POST /entrar/verificacao — o código do app (duas etapas). */
async function segundaEtapaWeb(req, res) {
  if (!mesmaOrigem(req)) { res.writeHead(403).end(); return; }
  const f = await campos(req);
  if (!f) { res.writeHead(400).end(); return; }
  const desafio = (f.get('desafio') ?? '').slice(0, 80);
  if (ipAcimaDoLimite(req, 30, 15)) return html(res, paginaEntrar({ erro: 'Muitas tentativas deste computador. Espere alguns minutos.' }), cabecalhosSeguros(null));
  const r = await resolveDesafio(desafio, f.get('codigo'), req.headers['user-agent']);
  if (r.ok) {
    res.writeHead(302, { location: '/painel', 'set-cookie': cookieDeSessao(r.sessao), 'cache-control': 'no-store' }).end();
    return;
  }
  if (r.motivo === 'errado') {
    const info = await infoDoDesafio(desafio);
    return html(res, paginaSegundaEtapa({ desafio, metodo: info?.metodo ?? r.metodo, final: info?.final, erro: `Código errado. ${r.restam > 0 ? `Restam ${r.restam} tentativas.` : ''}` }), cabecalhosSeguros(null));
  }
  html(res, paginaEntrar({ erro: 'A verificação expirou. Entre de novo com o e-mail e a senha.' }), cabecalhosSeguros(null));
}

/** POST /conta/mfa — ligar (preparar + confirmar) ou desligar as duas etapas. */
async function mfaWeb(req, res) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const f = await campos(req);
  if (!f) { res.writeHead(400).end(); return; }
  if (f.get('form') !== tokenDoForm(req)) { res.writeHead(403).end(); return; }
  const conta = await contaDe(dono.pessoaId);
  const mostra = (mfa) => html(res, paginaSenha({ conta, recuperacao: dono.recuperacao, form: tokenDoForm(req), mfa }), cabecalhosSeguros(null));
  const acao = f.get('acao');
  if (acao === 'preparar') {
    const r = await preparaMfa(dono.pessoaId, conta?.email || dono.nome);
    return mostra(r.erro ? { erro: r.erro, ativo: (await estadoMfa(dono.pessoaId)).ativo } : { qr: r.qr, segredo: r.segredo });
  }
  if (acao === 'confirmar') {
    const r = await confirmaMfa(dono.pessoaId, f.get('codigo'));
    if (r.ok) { res.writeHead(303, { location: '/conta/senha?mfa=ligada', 'cache-control': 'no-store' }).end(); return; }
    const p = await preparaMfa(dono.pessoaId, conta?.email || dono.nome);
    return mostra({ qr: p.qr, segredo: p.segredo, erro: `${r.erro} Escaneie o novo código.` });
  }
  if (acao === 'desligar') {
    // logo depois do link do WhatsApp (perdeu o celular), desliga sem código
    const r = dono.recuperacao ? (await consulta('UPDATE pessoa SET mfa_segredo = NULL, mfa_chave = NULL, mfa_ativo_em = NULL, mfa_ultimo_passo = NULL WHERE id = $1', [dono.pessoaId]), { ok: true }) : await desativaMfa(dono.pessoaId, f.get('codigo'));
    if (r.ok) { res.writeHead(303, { location: '/conta/senha?mfa=desligada', 'cache-control': 'no-store' }).end(); return; }
    return mostra({ ativo: true, erro: r.erro });
  }
  res.writeHead(400).end();
}

/** GET/POST /conta/senha — criar ou trocar a senha (e o e-mail de login). */
async function senhaWeb(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const conta = await contaDe(dono.pessoaId);
  if (!conta) { erroHtml(res, 404, 'Conta não encontrada', 'Essa conta não existe ou foi removida.'); return; }
  const m = await estadoMfa(dono.pessoaId);
  const mfa = { ativo: m.ativo, feito: url.searchParams.get('mfa') };
  const mostra = (extra = {}) => html(res, paginaSenha({ conta, recuperacao: dono.recuperacao, form: tokenDoForm(req), mfa, ...extra }), cabecalhosSeguros(null));
  if (req.method !== 'POST') return mostra({ salvo: url.searchParams.get('salvo') === '1' || url.searchParams.get('mfa') === 'ligada' });
  const f = await campos(req);
  if (!f) { res.writeHead(400).end(); return; }
  if (f.get('form') !== tokenDoForm(req)) { res.writeHead(403).end(); return; }
  const r = await defineSenha(dono.pessoaId, { email: f.get('email'), atual: f.get('atual'), senha: f.get('senha') ?? '', confirma: f.get('confirma') },
    { pelaRecuperacao: dono.recuperacao, manterSessao: cookie(req.headers.cookie, 'sessao') });
  if (r.erros) return mostra({ erros: r.erros, valores: { email: f.get('email') } });
  res.writeHead(303, { location: '/conta/senha?salvo=1', 'cache-control': 'no-store' }).end();
}

/**
 * Minhas empresas (multiempresa): GET /empresas, POST /empresas (nova) e
 * POST /empresas/<id>/entrar (trocar). Só o titular da empresa principal —
 * empresas.js confere; o plano (multiempresa) a rota já conferiu.
 */
async function empresasWeb(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const g = await quemGere(dono);
  if (!g) { res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('Só o titular da empresa principal gere as empresas.'); return; }
  const hoje = hojeISO();
  const plano = await planoDaCasa(dono.casaId, hoje);
  const limite = plano.limites?.empresas ?? 1;
  let erro = null, erros = {}, valores = {};
  if (req.method === 'POST') {
    let campos;
    try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
    if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }
    const troca = url.pathname.match(/^\/empresas\/([0-9a-f-]{36})\/entrar$/i);
    if (troca) {
      const r = await entraNaEmpresa(dono, troca[1], req.headers['user-agent']);
      if (r.ok) {
        await encerraSessao(cookie(req.headers.cookie, 'sessao'));
        res.writeHead(303, { location: '/painel', 'set-cookie': cookieDeSessao(r.sessao), 'cache-control': 'no-store' }).end();
        return;
      }
      erro = r.erro;
    } else {
      valores = Object.fromEntries(campos);
      const v = validaEmpresa(valores);
      if (v.erros) erros = v.erros;
      else {
        const r = await criaEmpresa(g.raizId, g.donoPessoaId, v.dados, { limite });
        if (r.ok) { res.writeHead(303, { location: '/empresas?feito=nova', 'cache-control': 'no-store' }).end(); return; }
        erro = r.erro ?? null; erros = r.erros ?? {};
      }
    }
  }
  const empresas = await empresasDoGrupo(g.raizId, hoje);
  const nonce = randomBytes(16).toString('base64');
  html(res, paginaEmpresas({ dono, plano, empresas, total: consolidado(empresas), atualId: dono.casaId, limite, form: tokenDoForm(req), nonce,
    aviso: url.searchParams.get('feito') === 'nova' ? 'Empresa criada. Entre nela para cadastrar produtos, equipe e configurar as notas.' : null,
    erro, erros, valores }), cabecalhosSeguros(nonce));
}

/**
 * Command Center e controladoria (comando.js, gerencial.js): GET /comando,
 * /gerencial/dre, /gerencial/lancamentos; GET/POST /gerencial/centros.
 * "Todas as empresas" (todas=1) só para quem gere o grupo (empresas.js).
 */
async function gestaoWeb(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const hoje = hojeISO();
  const plano = await planoDaCasa(dono.casaId, hoje);
  const codigo = ['mes', 'mes-anterior', 'ano'].includes(url.searchParams.get('p')) ? url.searchParams.get('p') : 'mes';
  const consolidar = url.searchParams.get('todas') === '1' && pode(plano, 'multiempresa') && !!(await quemGere(dono));
  const estrategico = pode(plano, 'comparativo');
  const c = url.pathname;
  if (c === '/comando') {
    const d = await dadosDoComando(dono.casaId, hoje, { codigo, consolidar, estrategico, teto: dono.tetoAnual });
    return html(res, paginaComando({ dono, plano, d, codigo }), cabecalhosSeguros(null));
  }
  if (!estrategico) { res.writeHead(303, { location: '/comando', 'cache-control': 'no-store' }).end(); return; }
  if (c === '/gerencial/dre') {
    const d = await dreGerencial(dono.casaId, hoje, { codigo, consolidar });
    return html(res, paginaDreGerencial({ dono, plano, d, codigo }), cabecalhosSeguros(null));
  }
  if (c === '/gerencial/lancamentos') {
    const d = await dreGerencial(dono.casaId, hoje, { codigo, consolidar });
    const ids = consolidar ? (await unidadesDe(dono.casaId)).map((u) => u.id) : [dono.casaId];
    const categoria = (url.searchParams.get('categoria') ?? '').slice(0, 40) || null;
    const grupo = ['receita', 'deducao', 'custo_variavel', 'despesa_fixa', 'financeiro'].includes(url.searchParams.get('grupo')) ? url.searchParams.get('grupo') : null;
    const linhas = await lancamentosDaLinha(ids, { categoria, grupo, de: d.periodo.de, ate: d.periodo.ate });
    const titulo = categoria ? (linhas[0]?.categoria ?? 'Lançamentos') : grupo ? { receita: 'Receita bruta', deducao: 'Deduções', custo_variavel: 'Custos variáveis', despesa_fixa: 'Despesas fixas', financeiro: 'Resultado financeiro' }[grupo] : 'Lançamentos';
    return html(res, paginaLancamentos({ dono, plano, titulo: `${titulo} · ${d.periodo.rotulo}`, linhas, voltar: `/gerencial/dre?p=${codigo}${consolidar ? '&todas=1' : ''}` }), cabecalhosSeguros(null));
  }
  if (c === '/gerencial/centros') {
    let aviso = null, erro = null;
    if (req.method === 'POST') {
      let campos;
      try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
      if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }
      const acao = campos.get('acao');
      if (acao === 'sugeridos') { await criaCentrosSugeridos(dono.casaId); aviso = 'Centros criados e ligados às categorias.'; }
      else if (acao === 'novo') { const r = await criaCentro(dono.casaId, campos.get('nome')); if (r.erro) erro = r.erro; else aviso = 'Centro de custo criado.'; }
      else if (acao === 'mapa') {
        for (const [k, v] of campos) if (k.startsWith('cat_')) await mapeiaCategoria(dono.casaId, k.slice(4, 44), v || null);
        aviso = 'Centros de cada categoria salvos.';
      }
    }
    const { centros, mapa } = await centrosDaCasa(dono.casaId);
    return html(res, paginaCentros({ dono, plano, centros, mapa, categorias: await categoriasDeGasto(), form: tokenDoForm(req), aviso, erro }), cabecalhosSeguros(null));
  }
  erroHtml(res, 404, 'Página não encontrada', 'Essa página de centros de custo não existe.');
}

/** POST /clientes/<id>/credito — o limite de crédito do cliente (credito.js). */
async function creditoWeb(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  let campos;
  try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
  if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }
  const id = url.pathname.split('/')[2];
  const r = await defineLimite(dono.casaId, id, campos.get('limite'));
  // a regra de atraso vale para a empresa toda: só o proprietário ou o gerente muda
  if (r.ok && campos.has('atraso') && ['proprietario', 'gerente'].includes(dono.acesso.perfil)) {
    await defineRegraDeAtraso(dono.casaId, campos.get('atraso'), dono.pessoaId);
  }
  res.writeHead(303, { location: `/clientes/${id}?credito=${r.ok ? 'salvo' : 'erro'}#credito`, 'cache-control': 'no-store' }).end();
}

/**
 * Horizontes 2 e 3 (html-gestao2.js): orçamento, projeção, "como foi o mês",
 * tarefas, aprovações, auditoria, contratos, comissões, conciliação,
 * integrações, reposição e pedidos de compra. Permissão por rota em perfis.js;
 * recurso do plano em recursoDaRota.
 */
async function gestao2Web(req, res, url) {
  const dono = await donoOuEntrar(req, res);
  if (!dono) return;
  const hoje = hojeISO();
  const plano = await planoDaCasa(dono.casaId, hoje);
  const c = url.pathname;
  let campos = null;
  if (req.method === 'POST') {
    try { campos = new URLSearchParams((await corpoCru(req)).toString('utf8')); } catch (e) { corpoRecusado(res, e); return; }
    if (campos.get('form') !== tokenDoForm(req)) { erroHtml(res, 403, 'Sessão expirada', 'O formulário perdeu a validade. Recarregue a página e tente de novo.'); return; }
  }
  const form = tokenDoForm(req);
  const volta = (destino) => { res.writeHead(303, { location: destino, 'cache-control': 'no-store' }).end(); };
  const mostra = (h, nonce = null) => html(res, h, cabecalhosSeguros(nonce));
  const feito = url.searchParams.get('feito');

  if (c === '/gerencial/orcamento') {
    const ano = Number(campos?.get('ano') ?? url.searchParams.get('ano')) || Number(hoje.slice(0, 4));
    const mes = Number(url.searchParams.get('mes')) || Number(hoje.slice(5, 7));
    if (campos) {
      if (campos.get('acao') === 'gerar') await geraOrcamento(dono.casaId, ano, { receita: campos.get('receita'), custo_variavel: campos.get('custo_variavel'), despesa_fixa: campos.get('despesa_fixa'), deducao: campos.get('receita'), financeiro: 0 });
      if (campos.get('acao') === 'valor') await defineOrcado(dono.casaId, ano, Number(campos.get('mes')), String(campos.get('categoria')).slice(0, 40), campos.get('valor'));
      return volta(`/gerencial/orcamento?ano=${ano}&mes=${campos.get('mes') ?? mes}&feito=1`);
    }
    const acumulado = url.searchParams.get('acumulado') === '1';
    const r = await orcadoRealizado(dono.casaId, ano, { mes, acumulado });
    return mostra(paginaOrcamento({ dono, plano, r, ano, mes, acumulado, form, aviso: feito ? 'Orçamento salvo.' : null }));
  }
  if (c === '/gerencial/projecao') {
    const cen = cenarioDe(url.searchParams);
    const caixa = numeroDito(url.searchParams.get('caixa') ?? '') || 0;
    const p = await projecao12(dono.casaId, hoje, cen, { caixaInicial: caixa });
    return mostra(paginaProjecao({ dono, plano, p, c: { ...cen, caixa: url.searchParams.get('caixa') ?? '' } }));
  }
  if (c === '/gerencial/mes') {
    const pan = await dadosDoPainel(dono.casaId, hoje, dono.tetoAnual ?? 81000).catch(() => null);
    const r = await comoFoiOMes(dono.casaId, hoje, { acoes: pan?.analise?.acoes ?? [] });
    if (campos) {
      let n = 0;
      for (const i of campos.getAll('acao')) {
        const a = r.acoes[Number(i)];
        if (a) { const t = await abreTarefa(dono.casaId, { titulo: a.titulo, detalhe: a.texto, origem: 'copiloto', chave: `copiloto:${hoje.slice(0, 7)}:${a.titulo.slice(0, 80)}`, prazo: null }); if (t.nova) n++; }
      }
      return volta(`/gerencial/mes?feito=${n}`);
    }
    const texto = await narrativa(textoDoMes(r), { negocio: dono.negocio });
    return mostra(paginaMes({ dono, plano, texto, r, form, aviso: feito ? `${feito} tarefa(s) criada(s).` : null }));
  }
  if (c === '/tarefas') {
    if (campos) {
      const acao = campos.get('acao');
      const id = campos.get('id');
      if (acao === 'nova') {
        const t = String(campos.get('titulo') ?? '').trim();
        if (t) await abreTarefa(dono.casaId, { titulo: t, responsavelId: campos.get('responsavel') || null, prazo: /^\d{4}-\d{2}-\d{2}$/.test(campos.get('prazo') ?? '') ? campos.get('prazo') : null, origem: 'manual' });
      } else if (acao === 'atribuir') await atribui(dono.casaId, id, { responsavelId: campos.get('responsavel'), prazo: campos.get('prazo') });
      else if (acao === 'feita' || acao === 'descartar') await conclui(dono.casaId, { id }, { pessoaId: dono.pessoaId, situacao: acao === 'feita' ? 'feita' : 'descartada' });
      else if (acao === 'encaminhar') {
        const t = (await tarefasDaCasa(dono.casaId, { situacao: 'aberta', limite: 500 })).find((x) => x.id === id);
        if (t?.responsavel_tel) { await enviaTexto(t.responsavel_tel, textoDaTarefa(t, dono.negocio ?? '')); await marcaEncaminhada(dono.casaId, id); }
      }
      return volta(`/tarefas?feito=${acao}`);
    }
    const pan = await dadosDoPainel(dono.casaId, hoje, dono.tetoAnual ?? 81000).catch(() => null);
    const orc = pode(plano, 'comparativo') ? await orcadoRealizado(dono.casaId, Number(hoje.slice(0, 4)), { mes: Number(hoje.slice(5, 7)) }).catch(() => null) : null;
    await atualizaTarefas(dono.casaId, hoje, { acoes: pan?.analise?.acoes ?? [], estouradas: orc?.estouradas ?? [] }).catch((e) => console.error('tarefas:', e.message));
    const s = ['aberta', 'feita', 'todas'].includes(url.searchParams.get('s')) ? url.searchParams.get('s') : 'aberta';
    const tarefas = await tarefasDaCasa(dono.casaId, { situacao: s === 'todas' ? null : s, responsavelId: dono.acesso.pode('equipe.ver') ? null : dono.acesso.funcionarioId ?? SEM_NINGUEM });
    const equipe = (await consulta(`SELECT id, nome FROM funcionario WHERE casa_id = $1 AND ativo ORDER BY nome`, [dono.casaId])).rows;
    return mostra(paginaTarefas({ dono, plano, tarefas, equipe, form, filtro: s, aviso: { encaminhar: 'Enviada no WhatsApp.', feita: 'Tarefa concluída.', nova: 'Tarefa criada.' }[feito] ?? null }));
  }
  if (c === '/sugestoes') {
    // os agentes (agentes.js): aprovar e recusar pede a permissão de cada tipo (conferida no decide); ligar e desligar é do dono
    const podeConfigurar = dono.acesso.pode('empresa');
    let erro = null;
    if (campos) {
      const acao = campos.get('acao');
      if (acao === 'config') {
        if (!podeConfigurar) { res.writeHead(403).end(); return; }
        await salvaAgentes(dono.casaId, campos);
        return volta('/sugestoes?feito=config');
      }
      const res0 = await decideProposta(dono.casaId, { numeros: [Number(campos.get('numero'))], sim: acao === 'sim' }, {
        hoje, acesso: dono.acesso, pessoaId: dono.pessoaId, appUrl: '', envia: { texto: enviaTexto, modelo: enviaModelo },
      });
      const r = res0[0];
      if (r?.ok) return volta(`/sugestoes?feito=${r.texto === 'recusada' ? 'recusada' : 'aprovada'}`);
      erro = r?.erro ?? 'Sugestão não encontrada.';
    }
    const [pend, historico, cfg, enviadas, pr] = await Promise.all([
      geraPropostas(dono.casaId, hoje, { plano }), historicoDePropostas(dono.casaId), agentesDaCasa(dono.casaId), enviadasDaCasa(dono.casaId), precos(),
    ]);
    const teto = cabeNoTeto(enviadas, plano, 0, pr);
    return mostra(paginaSugestoes({ dono, plano, hoje: pend, historico, cfg, tipos: TIPOS_DE_AGENTE, ordem: ORDEM_DOS_AGENTES, ativos: tiposAtivos({ ligado: true, tipos: Object.fromEntries(ORDEM_DOS_AGENTES.map((t) => [t, true])) }, plano),
      podeConfigurar, teto, form, erro, aviso: { config: 'Agentes salvos.', aprovada: 'Sugestão aprovada: o resultado está em "Últimas sugestões".', recusada: 'Sugestão recusada.' }[feito] ?? null }));
  }
  if (c === '/creditos') {
    let erro = null;
    if (campos) {
      const r = await compraPacote(dono.casaId, campos.get('pacote'), hoje);
      if (r.link) { res.writeHead(303, { location: r.link, 'cache-control': 'no-store' }).end(); return; }
      erro = r.falta === 'documento' ? 'Para comprar, preencha o CNPJ ou CPF da empresa em Minha Empresa.' : r.erro ?? 'Não consegui abrir a cobrança.';
    }
    const [saldo, compras, extrato] = await Promise.all([saldoDeCreditos(dono.casaId), comprasDePacote(dono.casaId), extratoDeCreditos(dono.casaId)]);
    return mostra(paginaCreditos({ dono, plano, saldo, pacotes: PACOTES, compras, extrato, ligado: !!process.env.WHATSAPP_MODELO_CAMPANHA, form, erro }));
  }
  if (c === '/aprovacoes') {
    const alc = await alcadasDaCasa(dono.casaId);
    let erro = null;
    if (campos) {
      const acao = campos.get('acao');
      if (acao === 'alcadas') {
        if (!aprovaAlcada(dono.acesso, alc)) { res.writeHead(403).end(); return; }
        const v = validaAlcadas(Object.fromEntries(campos));
        if (v.erro) erro = v.erro; else { await salvaAlcadas(dono.casaId, v.dados, dono.pessoaId); return volta('/aprovacoes?feito=alcadas'); }
      } else {
        const r = await decide(dono.casaId, { numero: Number(campos.get('numero')) }, acao === 'aprovar', { pessoaId: dono.pessoaId, acesso: dono.acesso });
        if (r.erro && !r.ok) erro = r.erro; else return volta(`/aprovacoes?feito=${acao}`);
      }
    }
    const lista = await aprovacoesDaCasa(dono.casaId);
    return mostra(paginaAprovacoes({ dono, plano, lista, alcadas: await alcadasDaCasa(dono.casaId), podeDecidir: aprovaAlcada(dono.acesso, alc), form, erro,
      aviso: { alcadas: 'Alçadas salvas.', aprovar: 'Aprovado.', recusar: 'Recusado.' }[feito] ?? null }));
  }
  if (c === '/auditoria') {
    const entidade = (url.searchParams.get('e') ?? '').slice(0, 40) || null;
    const entidades = (await consulta('SELECT DISTINCT entidade FROM auditoria WHERE casa_id = $1 ORDER BY 1', [dono.casaId])).rows.map((x) => x.entidade);
    return mostra(paginaAuditoria({ dono, plano, linhas: await trilha(dono.casaId, { entidade }), entidade, entidades }));
  }
  if (c === '/contratos') {
    let erro = null, erros = {}, valores = {};
    if (campos) {
      const acao = campos.get('acao');
      if (acao === 'novo') {
        valores = Object.fromEntries(campos);
        const v = validaContrato(valores);
        if (v.erros) erros = v.erros;
        else { const cr = await criaContrato(dono.casaId, v.dados, dono.pessoaId); if (cr.erro) { erro = cr.erro; valores = Object.fromEntries(campos); } else return volta('/contratos?feito=novo'); }
      } else if (acao === 'encerrar') {
        const r = await encerraContrato(dono.casaId, campos.get('id'), /^\d{4}-\d{2}-\d{2}$/.test(campos.get('fim') ?? '') ? campos.get('fim') : hoje, dono.pessoaId);
        if (r.erro) erro = r.erro; else return volta('/contratos?feito=encerrado');
      } else if (acao === 'reajustar') {
        const r = await aplicaReajustes(dono.casaId, hoje);
        return volta(`/contratos?feito=reajuste&n=${r.feitos.length}&p=${r.pendentes.length}`);
      }
    }
    const [contratos, mrr, clientes, fornecedores] = await Promise.all([contratosDaCasa(dono.casaId), receitaRecorrente(dono.casaId, hoje),
      consulta('SELECT id, nome FROM cliente WHERE casa_id = $1 ORDER BY nome LIMIT 500', [dono.casaId]).then((r) => r.rows),
      consulta('SELECT id, nome FROM fornecedor WHERE casa_id = $1 ORDER BY nome LIMIT 500', [dono.casaId]).then((r) => r.rows)]);
    const aviso = feito === 'novo' ? 'Contrato criado. As contas de cada mês saem sozinhas.' : feito === 'encerrado' ? 'Contrato encerrado.'
      : feito === 'reajuste' ? `${url.searchParams.get('n')} reajuste(s) aplicado(s)${Number(url.searchParams.get('p')) ? `; ${url.searchParams.get('p')} sem o índice disponível agora` : ''}.` : null;
    return mostra(paginaContratos({ dono, plano, contratos, mrr, clientes, fornecedores, form, aviso, erro, erros, valores }));
  }
  if (c === '/comissoes') {
    const mes = /^\d{4}-\d{2}$/.test(campos?.get('mes') ?? url.searchParams.get('mes') ?? '') ? (campos?.get('mes') ?? url.searchParams.get('mes')) : hoje.slice(0, 7);
    const podeEditar = dono.acesso.pode('equipe.gerir');
    if (campos) {
      if (!podeEditar) { res.writeHead(403).end(); return; }
      if (campos.get('acao') === 'regra') {
        await defineRegra(dono.casaId, campos.get('id'), { pct: campos.get('pct'), base: campos.get('base') }, dono.pessoaId);
        await defineMeta(dono.casaId, campos.get('id'), mes, campos.get('meta'));
      } else if (campos.get('acao') === 'lancar') {
        const r = await lancaComissoes(dono.casaId, mes, { vencimento: /^\d{4}-\d{2}-\d{2}$/.test(campos.get('vencimento') ?? '') ? campos.get('vencimento') : null, pessoaId: dono.pessoaId });
        return volta(`/comissoes?mes=${mes}&feito=lancou&n=${r.lancadas}`);
      }
      return volta(`/comissoes?mes=${mes}&feito=regra`);
    }
    const cm = await comissoesDoMes(dono.casaId, mes);
    return mostra(paginaComissoes({ dono, plano, c: cm, form, podeEditar, aviso: feito === 'lancou' ? `${url.searchParams.get('n')} comissão(ões) lançada(s) em A pagar.` : feito === 'regra' ? 'Salvo.' : null }));
  }
  if (c === '/conciliacao') {
    let erro = null;
    if (campos) {
      const acao = campos.get('acao');
      if (acao === 'importar') {
        const ofx = String(campos.get('ofx') ?? '');
        if (!/<STMTTRN>/i.test(ofx)) erro = 'Esse arquivo não parece um extrato OFX.';
        else { const r = await importaExtrato(dono.casaId, ofx); return volta(`/conciliacao?feito=importou&n=${r.novas}&rep=${r.repetidas}`); }
      } else if (acao === 'csv') {
        // o CSV do banco ou da operadora, no formato que a empresa diz (e que fica lembrado)
        const f = Object.fromEntries(['separador', 'data', 'valor', 'descricao', 'documento', 'saida', 'formatoData', 'decimal', 'conta'].map((k) => [k, campos.get(k)]));
        const r = await importaCsv(dono.casaId, String(campos.get('csv') ?? ''), { ...f, cabecalho: campos.get('cabecalho') === '1' });
        if (r.erro) erro = r.erro; else return volta(`/conciliacao?feito=importou&n=${r.novas}&rep=${r.repetidas}`);
      } else if (acao === 'lote') {
        const r = await aceitaEmLote(dono.casaId, { pessoaId: dono.pessoaId });
        return volta(`/conciliacao?feito=lote&n=${r.feitas}&c=${r.criadas}`);
      } else if (acao === 'regra') {
        const r = await criaRegra(dono.casaId, { contem: campos.get('contem'), sentido: campos.get('sentido') ?? 'qualquer', categoria: campos.get('categoria'), pessoaId: dono.pessoaId });
        if (r.erro) erro = r.erro; else return volta('/conciliacao?feito=regra');
      } else if (acao === 'apagar_regra') {
        await apagaRegra(dono.casaId, campos.get('id'), { pessoaId: dono.pessoaId });
        return volta('/conciliacao?feito=regra_apagada');
      } else if (acao === 'auto') {
        const r = await conciliaAutomatico(dono.casaId, { pessoaId: dono.pessoaId });
        return volta(`/conciliacao?feito=auto&n=${r.feitas}`);
      } else if (acao === 'cartao') {
        // um depósito da maquininha que paga várias vendas de uma vez
        const linha = (await consulta(`SELECT valor::float AS valor, data::text AS data FROM extrato_bancario WHERE id = $1 AND casa_id = $2`, [campos.get('id'), dono.casaId])).rows[0];
        const r = linha ? await confirmaRepasse(dono.casaId, { dia: linha.data, depositado: linha.valor, chaves: campos.getAll('chave'), extratoId: campos.get('id'), pessoaId: dono.pessoaId }) : { erro: 'Linha não encontrada.' };
        if (r.erro) erro = r.erro; else return volta(`/conciliacao?feito=cartao&n=${r.vendas}`);
      } else {
        const r = await conciliaExtrato(dono.casaId, campos.get('id'), { movimentoId: acao === 'confirmar' ? campos.get('movimento') : null, categoria: acao === 'criar' ? campos.get('categoria') : null, ignorar: acao === 'ignorar', pessoaId: dono.pessoaId });
        if (r.erro) erro = r.erro; else return volta('/conciliacao?feito=1');
      }
    }
    const [p, categorias] = await Promise.all([pendentesComSugestao(dono.casaId),
      consulta(`SELECT id, rotulo FROM categoria WHERE escopo = 'negocio' AND grupo_gerencial IS NOT NULL ORDER BY rotulo`).then((r) => r.rows)]);
    const cartao = await sugestoesDoExtrato(dono.casaId, p.linhas);
    // a nota de confiança e as regras (conciliacao-regras.js), para as linhas que não são depósito da maquininha
    const [notas, regras, formatoCsv] = await Promise.all([sugestoesPontuadas(dono.casaId, p.linhas.filter((l) => !cartao.has(l.id))), regrasDaCasa(dono.casaId), formatoDaCasa(dono.casaId)]);
    const nonce = randomBytes(16).toString('base64');
    const aviso = feito === 'importou' ? `${url.searchParams.get('n')} linha(s) nova(s) do extrato${Number(url.searchParams.get('rep')) ? ` (${url.searchParams.get('rep')} já estavam aqui)` : ''}.` : feito === 'auto' ? `${url.searchParams.get('n')} conciliada(s) automaticamente.`
      : feito === 'cartao' ? `Depósito da maquininha conciliado: ${url.searchParams.get('n')} venda(s) no cartão recebidas.`
      : feito === 'lote' ? `${url.searchParams.get('n')} linha(s) aceita(s) em lote${Number(url.searchParams.get('c')) ? `, ${url.searchParams.get('c')} com lançamento novo pelas regras` : ''}.`
      : feito === 'regra' ? 'Regra salva: vale para as linhas pendentes e as próximas.' : feito === 'regra_apagada' ? 'Regra apagada.' : null;
    return mostra(paginaConciliacao({ dono, plano, p, cartao, notas, regras, formatoCsv, categorias, form, nonce, aviso, erro }), nonce);
  }
  if (c === '/conciliacao/maquininha') {
    let erro = null, sugestao = null, pedido = null;
    if (campos) {
      const acao = campos.get('acao');
      if (acao === 'desfazer') {
        const r = await desfazRepasse(dono.casaId, campos.get('id'), { pessoaId: dono.pessoaId });
        if (r.erro) erro = r.erro; else return volta('/conciliacao/maquininha?feito=desfeito');
      } else if (acao === 'confirmar') {
        const r = await confirmaRepasse(dono.casaId, { dia: campos.get('dia'), depositado: numeroDito(campos.get('valor') ?? ''), chaves: campos.getAll('chave'), pessoaId: dono.pessoaId });
        if (r.erro) erro = r.erro; else return volta(`/conciliacao/maquininha?feito=ok&n=${r.vendas}&d=${r.diferenca}&a=${r.acima}`);
      } else if (acao === 'taxa') {
        const r = await salvaTaxaContratada(dono.casaId, { bandeira: campos.get('bandeira'), modalidade: campos.get('modalidade'), de: campos.get('de'), ate: campos.get('ate'), pct: campos.get('pct') });
        if (r.erro) erro = r.erro; else return volta('/conciliacao/maquininha?feito=taxa');
      } else if (acao === 'apagar_taxa') {
        await apagaTaxaContratada(dono.casaId, campos.get('id'));
        return volta('/conciliacao/maquininha?feito=taxa');
      } else {
        // "caiu um depósito": acha as vendas que ele paga
        pedido = { valor: campos.get('valor') ?? '', dia: /^\d{4}-\d{2}-\d{2}$/.test(campos.get('dia') ?? '') ? campos.get('dia') : hoje };
        const v = numeroDito(pedido.valor);
        if (!(v > 0)) erro = 'Digite o valor que caiu na conta.';
        else {
          sugestao = await sugereRepasse(dono.casaId, v, pedido.dia);
          if (!sugestao) erro = 'Não achei vendas no cartão que somem esse depósito (perto dessa data). Confira o valor e a data, ou se as vendas foram lançadas no cartão.';
        }
      }
    }
    const [aReceber, repasses, taxas] = await Promise.all([aReceberPorDia(dono.casaId, hoje), repassesRecentes(dono.casaId), taxasContratadas(dono.casaId)]);
    const d = Number(url.searchParams.get('d')), acima = Number(url.searchParams.get('a'));
    const aviso = feito === 'desfeito' ? 'Repasse desfeito: as vendas voltaram para "a receber".' : feito === 'taxa' ? 'Taxas contratadas salvas.'
      : feito === 'ok' ? `Conciliado: ${url.searchParams.get('n')} venda(s) no cartão recebidas.${d < -0.004 ? ` A taxa cobrada passou R$ ${(-d).toFixed(2).replace('.', ',')} da prevista (lançado como taxa).` : d > 0.004 ? ` A taxa saiu R$ ${d.toFixed(2).replace('.', ',')} menor que a prevista.` : ''}${acima > 0 ? ` ⚠️ A operadora cobrou R$ ${acima.toFixed(2).replace('.', ',')} acima da taxa contratada.` : ''}` : null;
    return mostra(paginaMaquininha({ dono, plano, aReceber, repasses, taxas, sugestao, pedido, form, hoje, aviso, erro }));
  }
  if (c === '/integracoes') {
    let erro = null, tokenNovo = null, segredoNovo = null;
    if (campos) {
      const acao = campos.get('acao');
      if (acao === 'chave') { const r = await criaChave(dono.casaId, { nome: campos.get('nome'), escrita: campos.get('escrita') === '1' }, dono.pessoaId); if (r.erro) erro = r.erro; else tokenNovo = r.token; }
      else if (acao === 'revogar') await revogaChave(dono.casaId, campos.get('id'), dono.pessoaId);
      else if (acao === 'webhook') { const r = await criaWebhook(dono.casaId, { url: campos.get('url'), eventos: campos.getAll('eventos') }, dono.pessoaId); if (r.erro) erro = r.erro; else segredoNovo = r.segredo; }
      else if (acao === 'apagar_webhook') await apagaWebhook(dono.casaId, campos.get('id'), dono.pessoaId);
    }
    const [chaves, webhooks] = await Promise.all([chavesDaCasa(dono.casaId), webhooksDaCasa(dono.casaId)]);
    return html(res, paginaIntegracoes({ dono, plano, chaves, webhooks, eventos: EVENTOS_API, form, tokenNovo, segredoNovo, erro, base: APP_URL }), { ...cabecalhosSeguros(null), 'cache-control': 'no-store' });
  }
  if (c === '/compras/reposicao') {
    let erro = null;
    if (campos) {
      const acao = campos.get('acao');
      if (acao === 'pedido') {
        const ids = campos.getAll('produto'), nomes = campos.getAll('nome'), custos = campos.getAll('custo'), qtds = campos.getAll('qtd');
        const itens = ids.map((id, i) => ({ produtoId: id, nome: nomes[i], custo: Number(custos[i]) || 0, quantidade: numeroDito(qtds[i] ?? '') || 0 }));
        const r = await criaPedido(dono.casaId, { fornecedorId: campos.get('fornecedor') || null, itens });
        if (r.erro) erro = r.erro; else return volta(`/compras/reposicao?feito=pedido&n=${r.numero}`);
      } else if (acao === 'whatsapp') {
        const p = await pedidoDaCasa(dono.casaId, campos.get('id'));
        if (p?.fornecedor_tel && ['rascunho', 'enviado', 'parcial'].includes(p.situacao)) {
          // mandar de novo um pedido já enviado não muda a situação
          if (p.situacao === 'rascunho') await mudaSituacao(dono.casaId, p.id, 'enviado');
          const tel = String(p.fornecedor_tel).replace(/\D/g, '');
          res.writeHead(303, { location: `https://wa.me/${tel.length <= 11 ? `55${tel}` : tel}?text=${encodeURIComponent(textoDoPedidoCompra(p, dono.negocio ?? ''))}`, 'cache-control': 'no-store' }).end();
          return;
        }
      } else {
        const r = await mudaSituacao(dono.casaId, campos.get('id'), acao);
        if (r.erro) erro = r.erro; else return volta('/compras/reposicao?feito=1');
      }
    }
    const [s, pedidos] = await Promise.all([sugestoes(dono.casaId, hoje), pedidosDaCasa(dono.casaId)]);
    return mostra(paginaReposicao({ dono, plano, s, pedidos, form, erro, aviso: feito === 'pedido' ? `Pedido nº ${url.searchParams.get('n')} criado.` : feito ? 'Feito.' : null }));
  }
  erroHtml(res, 404, 'Página não encontrada', 'Essa página de reposição não existe.');
}

/** As rotas de gestão2 (para o despacho). */
const ROTAS_GESTAO2 = new Set(['/gerencial/orcamento', '/gerencial/projecao', '/gerencial/mes', '/tarefas', '/sugestoes', '/creditos', '/aprovacoes', '/auditoria', '/contratos', '/comissoes', '/conciliacao', '/conciliacao/maquininha', '/integracoes', '/compras/reposicao']);

/**
 * Aviso que o Zappy manda sozinho ao titular (alerta, régua): proativo, conta
 * no teto de WhatsApp da empresa (envios.js). Acima do teto, fica só no painel.
 */
async function avisaTitular(casaId, texto) {
  const t = (await consulta("SELECT telefone FROM pessoa WHERE casa_id = $1 AND papel = 'titular' AND telefone IS NOT NULL LIMIT 1", [casaId])).rows[0]?.telefone;
  if (!t) return;
  await proativo(casaId, { texto: enviaTexto }, await planoDaCasa(casaId, hojeISO())).texto(t, texto);
}

/** Avisa os aprovadores (titular e, se a empresa permitir, gerentes) no WhatsApp. */
async function avisaAprovadores(casaId, a, quem) {
  const alc = await alcadasDaCasa(casaId);
  const tels = (await consulta(
    `SELECT DISTINCT p.telefone FROM pessoa p LEFT JOIN funcionario f ON f.pessoa_id = p.id
      WHERE p.casa_id = $1 AND p.telefone IS NOT NULL AND (p.papel = 'titular' OR ($2 AND f.cargo = 'gerente' AND f.ativo))`, [casaId, !!alc.gerenteAprova])).rows.map((r) => r.telefone);
  for (const t of tels) await enviaTexto(t, textoDoPedidoAprovacao(a, quem)).catch(() => {});
}

/** /api/v1/… — a API pública (api-publica.js), JSON, chave no Authorization. */
async function apiPublicaWeb(req, res, url) {
  const json = (status, corpo) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(corpo)); };
  const chave = await autenticaApi(req.headers.authorization).catch(() => null);
  if (!chave) return json(401, { erro: 'Chave da API inválida ou revogada.' });
  if (chave.acimaDoLimite) return json(429, { erro: 'Limite de 120 chamadas por minuto.' });
  const plano = await planoDaCasa(chave.casa_id, hojeISO());
  if (!pode(plano, 'api')) return json(403, { erro: 'A API está no plano Empresa+ CRM.' });
  let corpo = null;
  if (req.method === 'POST') {
    try { corpo = JSON.parse((await corpoCru(req)).toString('utf8') || '{}'); } catch { return json(400, { erro: 'JSON inválido.' }); }
  }
  let r;
  try { r = await respondeApi(chave, req.method, url.pathname.replace(/\/+$/, ''), url.searchParams, corpo, { hoje: hojeISO() }); }
  catch (e) {
    // mês fechado (059): 409 com a frase, para o sistema do outro lado mostrar
    if (ehMesFechado(e)) return json(409, { erro: mensagemMesFechado(e), codigo: 'mes_fechado' });
    throw e;
  }
  json(r.status, r.corpo);
}

/** GET /sair — encerra esta sessão, ou todas. */
async function sair(req, res, url) {
  const token = cookie(req.headers.cookie, 'sessao');
  if (url.searchParams.get('tudo') === '1') {
    const dono = await leSessao(token);
    // na demonstração todos os visitantes são a mesma pessoa: sai só quem pediu
    if (dono?.demo) await encerraSessao(token);
    else if (dono) await encerraTodas(dono.pessoaId);
  } else {
    await encerraSessao(token);
  }
  html(res, paginaSimples({
    titulo: 'Saiu',
    mensagem: 'Você saiu do painel',
    detalhe: 'Para entrar de novo, use o seu e-mail e a sua senha em /entrar.',
  }), { 'set-cookie': cookieVazio() });
}

/** O console do Zappy Core (/admin): acesso próprio, com e-mail e senha (admin-web.js). */
let rotasDoAdmin = null;
function adminWeb() {
  rotasDoAdmin ??= rotasAdmin({ corpoCru, cabecalhosSeguros, hojeISO, cookie, mesmaOrigem, ipAcimaDoLimite, appUrl: APP_URL });
  return rotasDoAdmin;
}

/** Minha Empresa → Recebimentos e maquininha, Código de barras e balança (empresa-config.js). */
let rotasDeEmpresaConfig = null;
function empresaConfigWeb() {
  rotasDeEmpresaConfig ??= rotasDaEmpresaConfig({ donoOuEntrar, html, tokenDoForm, corpoCru, corpoRecusado, cabecalhosSeguros });
  return rotasDeEmpresaConfig;
}

/** Cobrança automática e boletos (cobranca/web.js). */
let rotasDeCobrancaMontadas = null;
function cobrancaWeb() {
  rotasDeCobrancaMontadas ??= rotasDaCobranca({ donoOuEntrar, html, tokenDoForm, corpoCru, corpoRecusado, cabecalhosSeguros, hojeISO, envia: { texto: enviaTexto, modelo: enviaModelo } });
  return rotasDeCobrancaMontadas;
}

/** A entrada pela NF-e de compra (compras/web.js). */
let rotasDeComprasMontadas = null;
function comprasWeb() {
  rotasDeComprasMontadas ??= rotasDeCompras({ donoOuEntrar, html, tokenDoForm, corpoCru, corpoRecusado, cabecalhosSeguros, hojeISO });
  return rotasDeComprasMontadas;
}

/** Grade de produto e estoque entre lojas (estoque-web.js). */
let rotasDeEstoqueMontadas = null;
function estoqueWeb() {
  rotasDeEstoqueMontadas ??= rotasDeEstoque({ donoOuEntrar, html, tokenDoForm, corpoCru, corpoRecusado, cabecalhosSeguros, hojeISO });
  return rotasDeEstoqueMontadas;
}

/** O CRM (crm/web.js). Montado na primeira vez que é pedido. */
let rotasDeCrm = null;
function crmWeb() {
  rotasDeCrm ??= rotasDoCrm({ donoOuEntrar, html, tokenDoForm, corpoCru, corpoRecusado, cabecalhosSeguros, hojeISO, envia: { texto: enviaTexto, modelo: enviaModelo } });
  return rotasDeCrm;
}

/** O PDV, frente de caixa (pdv/web.js). Montado na primeira vez que é pedido. */
let rotasDePdv = null;
function pdvWeb() {
  rotasDePdv ??= rotasDoPdv({ donoOuEntrar, html, tokenDoForm, corpoCru, corpoRecusado, cabecalhosSeguros, hojeISO, mesmaOrigem, avisaOTitular, appUrl: APP_URL, emiteSozinho });
  return rotasDePdv;
}

/** Contador e impostos (contabil/web.js). Montado na primeira vez que é pedido. */
let rotasDeContador = null;
function contadorWeb() {
  rotasDeContador ??= rotasDoContador({ donoOuEntrar, html, tokenDoForm, corpoCru, corpoRecusado, cabecalhosSeguros, hojeISO, appUrl: APP_URL, ipAcimaDoLimite, linkInvalido });
  return rotasDeContador;
}

/** Programa de parceiros (parceiros-web.js): /p/CODIGO, o painel do parceiro e a página da empresa. */
let rotasDeParceiros = null;
function parceirosWeb() {
  rotasDeParceiros ??= rotasDosParceiros({ donoOuEntrar, html, tokenDoForm, corpoCru, corpoRecusado, cabecalhosSeguros, hojeISO, appUrl: APP_URL, ipAcimaDoLimite, linkInvalido });
  return rotasDeParceiros;
}

/** O ambiente do contador (escritorio/web.js): /escritorio. Montado na primeira vez que é pedido. */
let rotasDoEscritorioWeb = null;
function escritorioWeb() {
  rotasDoEscritorioWeb ??= rotasDoEscritorio({ cabecalhosSeguros, corpoCru, corpoRecusado, hojeISO });
  return rotasDoEscritorioWeb;
}

/** Migração de outro sistema (migracao-web.js): /migrar. */
let rotasDeMigracao = null;
function migracaoWeb() {
  rotasDeMigracao ??= rotasDaMigracao({ donoOuEntrar, html, tokenDoForm, corpoCru, cabecalhosSeguros, hojeISO });
  return rotasDeMigracao;
}

/** A assinatura paga (pagamento/web.js). Montada na primeira vez que é pedida. */
let rotasDeAssinatura = null;
function assinaturaWeb() {
  rotasDeAssinatura ??= rotasDaAssinatura({ donoOuEntrar, html, tokenDoForm, corpoCru, corpoRecusado, cabecalhosSeguros, hojeISO, appUrl: APP_URL });
  return rotasDeAssinatura;
}

/** O módulo fiscal (fiscal/web.js), com as peças do servidor. Montado na primeira vez que é pedido. */
let rotasDoFiscal = null;
function fiscalWeb() {
  rotasDoFiscal ??= rotasFiscais({
    donoOuEntrar, html, tokenDoForm, corpoCru, corpoRecusado, cabecalhosSeguros, hojeISO, appUrl: APP_URL, avisaOTitular,
    linkDeCobranca, dadosDaEmpresa, linkInvalido, consulta,
    // alçada (aprovacoes.js): acima dela, quem não aprova vira pedido — devolve o pedido, ou null para seguir
    pedeSeAcimaDaAlcada: async (dono, tipo, pedido) => {
      if (!pode(dono.plano, 'aprovacoes')) return null;
      const alc = await alcadasDaCasa(dono.casaId);
      if (!precisaAprovacao(alc, dono.acesso, tipo, pedido.valor)) return null;
      const a = await pedeAprovacao(dono.casaId, { tipo, ...pedido }, dono.pessoaId);
      await avisaAprovadores(dono.casaId, a, dono.nome).catch(() => {});
      return a;
    },
    paginaLinkPronto: (res, dono, o) => { const n = randomBytes(16).toString('base64'); html(res, paginaLinkPronto({ dono, plano: dono.plano, nonce: n, ...o }), cabecalhosSeguros(n)); },
  });
  return rotasDoFiscal;
}

const servidor = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    if (url.pathname === '/saude') {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('ok');
      return;
    }
    if (url.pathname === CAMINHO && req.method === 'GET') return verificacao(res, url);
    // públicas: quem ainda não aceitou precisa conseguir ler antes
    if (url.pathname === '/termos') return html(res, paginaTermos());
    if (url.pathname === '/municipios.js') return municipiosJs(res);
    if (url.pathname === '/privacidade') return html(res, paginaPrivacidade());
    if (url.pathname === '/planos') return await planosWeb(req, res);
    // o site de venda: página inicial, segmentos, começar (leva ao WhatsApp), buscadores
    if (url.pathname === '/' && req.method === 'GET') return await siteWeb(req, res, url);
    if (/^\/para\/[a-z-]{2,40}$/.test(url.pathname) && req.method === 'GET') return await siteWeb(req, res, url);
    if (url.pathname === '/comecar' && req.method === 'GET') return await comecarWeb(req, res, url);
    if (url.pathname === '/demo' && req.method === 'GET') return await demoWeb(req, res);
    if (url.pathname === '/parceiro/contador' && req.method === 'GET') {
      const n = randomBytes(16).toString('base64');
      return html(res, paginaParceiroContador({ nonce: n }), cabecalhosSeguros(n));
    }
    // Portal do cliente (self-service): /cliente/<token>
    const mCliente = url.pathname.match(/^\/cliente\/([A-Za-z0-9_-]{20,})$/);
    if (mCliente && req.method === 'GET') {
      const tokenValido = await validaTokenPortal(mCliente[1]);
      const n = randomBytes(16).toString('base64');
      if (!tokenValido.ok) {
        return html(res, paginaPortalCliente({ dados: null, nomeEmpresa: '', nonce: n, erro: tokenValido.erro }), cabecalhosSeguros(n));
      }
      const [dadosPortal, casaInfo] = await Promise.all([
        dadosDoPortal(tokenValido.casa_id, tokenValido.pessoa_id),
        consulta('SELECT COALESCE(negocio_nome, nome) AS nome FROM casa WHERE id = $1', [tokenValido.casa_id]).then((r) => r.rows[0]),
      ]);
      return html(res, paginaPortalCliente({ dados: dadosPortal, nomeEmpresa: casaInfo?.nome || 'Zappy Core', nonce: n, erro: null }), cabecalhosSeguros(n));
    }
    // a demonstração é só para ver (antes de qualquer rota que grave)
    if (temBanco() && await bloqueiaNaDemo(req, res, url)) return;
    if (url.pathname === '/robots.txt') return texto(res, robots(), 'text/plain');
    if (url.pathname === '/sitemap.xml') return texto(res, sitemap(hojeISO()), 'application/xml');
    // documentos para o cliente (sem login: o código do link é o acesso)
    if (temBanco() && new RegExp('^/o/[A-Za-z0-9_-]{20,64}$').test(url.pathname) && ['GET', 'POST'].includes(req.method)) return await orcamentoPublicoWeb(req, res, url);
    if (temBanco() && new RegExp('^/f/[A-Za-z0-9_-]{20,64}$').test(url.pathname) && req.method === 'GET') return await faturaPublicaWeb(req, res, url);
    if (url.pathname === CAMINHO && req.method === 'POST') return await recebimento(req, res);
    if (temBanco() && url.pathname.startsWith('/api/v1/')) return await apiPublicaWeb(req, res, url);
    // o console da plataforma (antes de tudo o que é de empresa)
    if (temBanco() && await adminWeb()(req, res, url)) return;
    // notas fiscais: o painel, o aviso do provedor e o link público da nota
    if (temBanco() && await fiscalWeb()(req, res, url)) return;
    // assinatura paga: a página, contratar/trocar/cancelar e o aviso do Asaas
    // filial (multiempresa) não assina sozinha: o plano é o da empresa principal
    if (temBanco() && (url.pathname === '/assinatura' || url.pathname.startsWith('/assinatura/'))) {
      const s = await leSessao(cookie(req.headers.cookie, 'sessao'));
      if (s && (await consulta('SELECT matriz_id FROM casa WHERE id = $1', [s.casaId])).rows[0]?.matriz_id) {
        res.writeHead(303, { location: '/empresas', 'cache-control': 'no-store' }).end();
        return;
      }
    }
    if (temBanco() && await assinaturaWeb()(req, res, url)) return;
    // programa de parceiros: o link /p/CODIGO, o painel do parceiro e a página da empresa
    if (temBanco() && await parceirosWeb()(req, res, url)) return;
    // o ambiente do contador: conta do escritório, login com duas etapas (escritorio/web.js)
    if (temBanco() && (url.pathname === '/escritorio' || url.pathname.startsWith('/escritorio/')) && await escritorioWeb()(req, res, url)) return;
    // migração de outro sistema (Bling, MarketUP, GestãoClick, planilha)
    if (temBanco() && await migracaoWeb()(req, res, url)) return;
    // contador e impostos: a tela, o pacote, o relatório do MEI e o link do contador (/c/…)
    if (temBanco() && await contadorWeb()(req, res, url)) return;
    // PDV: frente de caixa, vendas, sangria, fechamento e recibo
    if (temBanco() && await pdvWeb()(req, res, url)) return;
    // entrada de mercadoria pela NF-e de compra (XML do fornecedor)
    if (temBanco() && await comprasWeb()(req, res, url)) return;
    if (temBanco() && await estoqueWeb()(req, res, url)) return;
    // Minha Empresa: recebimentos/maquininha e código de barras/balança
    if (temBanco() && await empresaConfigWeb()(req, res, url)) return;
    // cobrança automática (régua) e boletos
    if (temBanco() && await cobrancaWeb()(req, res, url)) return;
    // CRM: hoje, clientes por segmento, funil e campanhas
    if (temBanco() && await crmWeb()(req, res, url)) return;

    if (temBanco() && req.method === 'GET') {
      if (url.pathname === '/entrar') return url.searchParams.get('t') ? await entrar(req, res, url) : await abertura(req, res);
      if (url.pathname === '/painel') return await painelWeb(req, res, url);
      if (url.pathname.startsWith('/cobrar/')) return await cobrarWeb(req, res, url);
      if (url.pathname === '/empresa') return await empresaWeb(req, res, url);
      if (url.pathname.startsWith('/receber/')) return await receberWeb(req, res, url);
      if (url.pathname.startsWith('/pagar/')) return await pagarWeb(req, res, url);
      if (url.pathname.startsWith('/importar/modelo/')) return await modeloWeb(req, res, url);
      if (url.pathname === '/relatorios' || url.pathname.startsWith('/relatorios/')) return await relatoriosWeb(req, res, url);
      // as abas do menu são o mesmo relatório, com a aba certa acesa
      if (ABA_DO_MENU[url.pathname]) return await relatoriosWeb(req, res, url, ABA_DO_MENU[url.pathname]);
      if (/^\/clientes\/[0-9a-f-]{36}$/i.test(url.pathname)) return await fichaWeb(req, res, url);
      if (url.pathname === '/equipe') return await equipeWeb(req, res, url);
      if (url.pathname === '/servicos') return await servicosWeb(req, res, url);
      if (new RegExp('^/servicos/[0-9a-f-]{36}$', 'i').test(url.pathname)) return await servicoWeb(req, res, url);
      if (url.pathname === '/orcamentos') return await propostasWeb(req, res, url);
      if (url.pathname === '/orcamentos/novo') return await novaPropostaWeb(req, res, url);
      if (new RegExp('^/orcamentos/[0-9a-f-]{36}(/editar)?$', 'i').test(url.pathname)) return await propostaWeb(req, res, url);
      if (new RegExp('^/faturas/[0-9a-f-]{36}$', 'i').test(url.pathname)) return await faturaWeb(req, res, url);
      if (url.pathname === '/equipe/perfis') return await perfisWeb(req, res, url);
      if (url.pathname === '/empresas') return await empresasWeb(req, res, url);
      if (ROTAS_GESTAO2.has(url.pathname)) return await gestao2Web(req, res, url);
      if (url.pathname === '/comando' || url.pathname.startsWith('/gerencial/')) return await gestaoWeb(req, res, url);
      if (/^\/equipe\/[0-9a-f-]{36}$/i.test(url.pathname)) return await membroWeb(req, res, url);
      if (url.pathname === '/financeiro' || url.pathname.startsWith('/financeiro/')) return await financeiroWeb(req, res, url);
      if (url.pathname === '/exportar' || url.pathname === '/exportar.json') return await exportarWeb(req, res, url);
      if (url.pathname === '/sair') return await sair(req, res, url);
      if (url.pathname === '/perguntar') return await perguntarWeb(req, res, url);
      // o login por código saiu: o endereço antigo leva à tela de e-mail e senha
      if (url.pathname === '/entrar/codigo') { res.writeHead(301, { location: '/entrar' }).end(); return; }
      if (url.pathname === '/conta/senha') return await senhaWeb(req, res, url);
      if (url.pathname === '/historico') return await historicoWeb(req, res, url);
    }
    if (temBanco() && req.method === 'POST' && url.pathname === '/painel/passos/ocultar') return await ocultaPassosWeb(req, res);
    if (temBanco() && req.method === 'POST' && (url.pathname === '/avisos/lidos' || url.pathname === '/empresa/avisos' || url.pathname === '/empresa/resumo')) return await avisosWeb(req, res, url);
    if (temBanco() && req.method === 'POST' && url.pathname === '/empresa') return await salvaEmpresaWeb(req, res, url);
    if (temBanco() && req.method === 'POST' && url.pathname === '/empresa/logo') return await logoWeb(req, res, url);
    if (temBanco() && req.method === 'POST' && /^\/clientes\/[0-9a-f-]{36}$/i.test(url.pathname)) return await salvaFichaWeb(req, res, url);
    if (temBanco() && req.method === 'POST' && url.pathname.startsWith('/importar/')) return await importaWeb(req, res, url);
    if (temBanco() && req.method === 'POST' && url.pathname === '/vender') return await venderWeb(req, res);
    if (temBanco() && req.method === 'POST' && url.pathname === '/equipe') return await equipeWeb(req, res, url);
    if (temBanco() && req.method === 'POST' && url.pathname === '/servicos') return await servicosWeb(req, res, url);
    if (temBanco() && req.method === 'POST' && new RegExp('^/servicos/[0-9a-f-]{36}$', 'i').test(url.pathname)) return await servicoWeb(req, res, url);
    if (temBanco() && req.method === 'POST' && url.pathname === '/orcamentos') return await propostasWeb(req, res, url);
    if (temBanco() && req.method === 'POST' && new RegExp('^/orcamentos/[0-9a-f-]{36}$', 'i').test(url.pathname)) return await propostaWeb(req, res, url);
    if (temBanco() && req.method === 'POST' && new RegExp('^/orcamentos/[0-9a-f-]{36}/(enviar|aprovar|cancelar)$', 'i').test(url.pathname)) return await acaoPropostaWeb(req, res, url);
    if (temBanco() && req.method === 'POST' && new RegExp('^/faturas/[0-9a-f-]{36}/enviar$', 'i').test(url.pathname)) return await faturaWeb(req, res, url);
    if (temBanco() && req.method === 'POST' && url.pathname === '/equipe/perfis') return await perfisWeb(req, res, url);
    if (temBanco() && req.method === 'POST' && url.pathname === '/gerencial/centros') return await gestaoWeb(req, res, url);
    if (temBanco() && req.method === 'POST' && ROTAS_GESTAO2.has(url.pathname)) return await gestao2Web(req, res, url);
    if (temBanco() && req.method === 'POST' && /^\/clientes\/[0-9a-f-]{36}\/credito$/i.test(url.pathname)) return await creditoWeb(req, res, url);
    if (temBanco() && req.method === 'POST' && (url.pathname === '/empresas' || /^\/empresas\/[0-9a-f-]{36}\/entrar$/i.test(url.pathname))) return await empresasWeb(req, res, url);
    if (temBanco() && req.method === 'POST' && /^\/equipe\/[0-9a-f-]{36}$/i.test(url.pathname)) return await membroWeb(req, res, url);
    if (temBanco() && req.method === 'POST' && url.pathname.startsWith('/receber/')) return await receberWeb(req, res, url);
    if (temBanco() && req.method === 'POST' && url.pathname.startsWith('/pagar/')) return await pagarWeb(req, res, url);
    if (temBanco() && req.method === 'POST' && url.pathname === '/cadastrar/produtos/confirmar') return await confirmaProdutoWeb(req, res);
    if (temBanco() && req.method === 'POST' && url.pathname.startsWith('/cadastrar/')) return await cadastroWeb(req, res, url);
    if (temBanco() && req.method === 'POST' && url.pathname === '/historico/desfazer') return await desfazerWeb(req, res, url);
    if (temBanco() && req.method === 'POST' && url.pathname === '/fornecedores') return await cadastraFornecedorWeb(req, res);
    if (temBanco() && req.method === 'POST' && url.pathname === '/entrar') return await entraComSenhaWeb(req, res);
    if (temBanco() && req.method === 'POST' && url.pathname === '/conta/senha') return await senhaWeb(req, res, url);
    if (temBanco() && req.method === 'POST' && url.pathname === '/entrar/verificacao') return await segundaEtapaWeb(req, res);
    // /entrar/verificacao/whatsapp (código no WhatsApp) desligado em 25/11/2026: ver mfa.js
    if (temBanco() && req.method === 'POST' && url.pathname === '/conta/mfa') return await mfaWeb(req, res);

    erroHtml(res, 404, 'Página não encontrada', 'O endereço que você acessou não existe no Zappy.');
  } catch (erro) {
    // mês fechado (fechamento.js, 059): o banco recusou e nada foi gravado —
    // a pessoa vê o porquê e o que fazer, não um erro genérico
    if (ehMesFechado(erro) && !res.headersSent) {
      res.writeHead(409, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(paginaSimples({ titulo: 'Mês fechado', mensagem: 'Esse mês já foi fechado', detalhe: `${mensagemMesFechado(erro)} Nada foi gravado.`,
        extra: '<div style="margin-top:18px"><a class="bt" href="/contador">Ver os meses fechados</a></div>' }));
      return;
    }
    console.error('erro não tratado:', erroSemDados(erro));
    if (!res.headersSent) res.writeHead(500).end();
  }
});

// Conexão ociosa: o padrão do Node fecha em 5 s. Quem reusa a conexão bem na
// hora em que ela fecha leva ECONNRESET — atrás do balanceador do Google isso
// vira 502 esporádico, e nos testes com o banco lento virou "fetch failed".
// Fica aberta mais que o cliente e o balanceador costumam esperar.
servidor.keepAliveTimeout = 65_000;
servidor.headersTimeout = 66_000;

servidor.listen(PORTA, () => {
  console.log(`ouvindo na porta ${PORTA} · webhook em ${CAMINHO}`);
  console.log(temBanco() ? 'estado: no banco' : 'estado: em memória (sem DATABASE_URL)');
  if (process.env.CODIGO_NA_TELA === '1') console.warn('CODIGO_NA_TELA=1: o código de entrada aparece na tela para quem abrir por localhost — só para teste');
  // aprovação de pagamento: aprovado, paga com o que foi pedido
  registraExecutor('pagamento', async (casaId, d, { pessoaId }) => {
    const opId = novaOperacao();
    const r = await pagaTitulo(casaId, d.tituloId, Number(d.valor), d.dia, opId);
    if (r.excede || r.jaPago || r.naoAchei || r.invalido) return { erro: 'a conta não está mais em aberto (ou mudou de valor)' };
    await gravaOperacao({ id: opId, casaId, pessoaId: pessoaId ?? null, origem: 'web', acao: 'pagamento', interpretacao: { intencao: 'gasto', valor: Number(d.valor) }, efeitos: { antes: r.antes } }).catch(() => {});
    await disparaEvento(casaId, 'conta.paga', { tituloId: d.tituloId, valor: Number(d.valor), data: d.dia }).catch(() => {});
    return { ok: true };
  });
  // venda pelo WhatsApp com desconto acima da alçada: aprovada, grava (com a data do pedido) e avisa quem vendeu
  registraExecutor('desconto', async (casaId, d) => {
    const r = await executaVendaAprovada(casaId, d);
    const tel = d?.pessoaId ? (await consulta('SELECT telefone FROM pessoa WHERE id = $1 AND casa_id = $2', [d.pessoaId, casaId]).catch(() => ({ rows: [] }))).rows[0]?.telefone : null;
    if (tel) await enviaTexto(tel, r.ok ? `✅ Desconto aprovado. ${confirmaVenda(r.venda)}` : `A venda aprovada não pôde ser registrada: ${r.erro}.`).catch(() => {});
    if (r.ok) disparaEvento(casaId, 'venda.criada', { numero: r.venda.numero, total: r.venda.total ?? null, origem: 'whatsapp' }).catch(() => {});
    return r.ok ? { ok: true } : { erro: r.erro };
  });
  // cancelar nota aprovado: cancela com a justificativa do pedido (o prazo legal é conferido de novo)
  registraExecutor('cancelamento_nota', async (casaId, d, { aprovadoPor }) => {
    const r = await cancelaNota(casaId, d.notaId, d.justificativa, { pessoaId: aprovadoPor ?? null });
    return r.erro ? { erro: r.erro } : { ok: true };
  });
  // webhooks: entrega a fila a cada minuto; contratos: reajustes uma vez por dia
  if (temBanco()) {
    setInterval(() => { entregaFila().catch((e) => console.error('webhooks:', e.message)); }, 60_000).unref();
    const reajusta = async () => {
      const casas = (await consulta(`SELECT DISTINCT casa_id FROM recorrente WHERE contrato AND indice_reajuste IS NOT NULL AND proximo_reajuste <= $1::date`, [hojeISO()])).rows;
      for (const x of casas) await aplicaReajustes(x.casa_id, hojeISO()).catch((e) => console.error('reajuste:', e.message));
    };
    setTimeout(() => reajusta().catch(() => {}), 120_000).unref();
    setInterval(() => reajusta().catch(() => {}), 12 * 60 * 60 * 1000).unref();
  }

  // Limpeza do que envelhece. Não segura resposta nenhuma.
  const limpa = () => {
    limpaVelhos().catch(() => {});
    if (temBanco()) limpaAcessos().catch(() => {});
    if (temBanco()) limpaCodigos().catch(() => {});
  };
  limpa();
  setInterval(limpa, 6 * 60 * 60 * 1000).unref();
  // nota parada em "processando" (o aviso do provedor pode não chegar): confere de tempos em tempos
  if (temBanco()) setInterval(() => { fiscalWeb().confereParadas().catch(() => {}); }, 90_000).unref();
  // recebível de cartão do PDV (e a taxa) baixa sozinho no dia do depósito da maquininha
  if (temBanco()) {
    const liquida = () => liquidaRecebiveis(hojeISO()).catch((e) => console.error('recebíveis do cartão:', e.message));
    setTimeout(liquida, 30_000).unref();
    setInterval(liquida, 60 * 60 * 1000).unref();
    // cobrança de maquininha que ficou esperando (o navegador fechou): encerra em 30 min
    setInterval(() => { expiraCobrancas(30).catch((e) => console.error('maquininha (expirar):', e.message)); }, 10 * 60 * 1000).unref();
  }
  // Lembrete do fim do teste (lembretes.js). Só onde LEMBRETES=1 (produção): o
  // banco é um só, e um servidor de teste marcaria o lembrete de cliente de
  // verdade como enviado sem ele ter recebido nada.
  if (temBanco() && process.env.LEMBRETES === '1') {
    const lembra = () => mandaLembretes(hojeISO(), { texto: enviaTexto, modelo: enviaModelo })
      .then((r) => { if (r.saiu || r.adiado) console.log(`lembretes do teste: ${r.saiu} enviados, ${r.adiado} adiados`); })
      .catch((e) => console.error('lembretes falharam:', e.message));
    setTimeout(lembra, 60_000).unref();
    setInterval(lembra, 60 * 60 * 1000).unref();
  }
  // Régua de cobrança dos clientes das empresas (cobranca/regua.js): de hora
  // em hora, só onde REGUA_COBRANCA=1 (produção) — pelo mesmo motivo do
  // lembrete do teste. O horário comercial é conferido lá dentro.
  if (temBanco() && process.env.REGUA_COBRANCA === '1') {
    const cobra = () => rodaRegua(hojeISO(), { modelo: enviaModelo }, {
      appUrl: APP_URL,
      avisa: avisaTitular,
    }).then((r) => { if (r.enviadas || r.aguardando || r.falharam) console.log(`régua de cobrança: ${r.enviadas} enviadas, ${r.aguardando} para aprovar, ${r.falharam} falharam`); })
      .catch((e) => console.error('régua de cobrança falhou:', e.message));
    setTimeout(cobra, 150_000).unref();
    setInterval(cobra, 60 * 60 * 1000).unref();
  }
  // Zappy Diário e alertas proativos (diario.js): a cada 15 min, só onde
  // RESUMO_DIARIO=1 (produção) — pelo mesmo motivo do lembrete do teste.
  if (temBanco() && process.env.RESUMO_DIARIO === '1') {
    const agenda = () => rodaAgenda(hojeISO(), { texto: enviaTexto, modelo: enviaModelo }, {
      painel: (casaId, hoje) => dadosDoPainel(casaId, hoje),
      avisa: avisaTitular,
    }).then((r) => { if (r.resumos || r.alertas) console.log(`agenda: ${r.resumos} resumo(s), ${r.alertas} alerta(s) novo(s)`); })
      .catch((e) => console.error('agenda falhou:', e.message));
    setTimeout(agenda, 90_000).unref();
    setInterval(agenda, 15 * 60 * 1000).unref();
  }
  const faltando = [
    ['WHATSAPP_VERIFY_TOKEN', process.env.WHATSAPP_VERIFY_TOKEN],
    ['META_APP_SECRET', process.env.META_APP_SECRET],
    ['WHATSAPP_TOKEN', process.env.WHATSAPP_TOKEN],
    ['WHATSAPP_PHONE_NUMBER_ID', process.env.WHATSAPP_PHONE_NUMBER_ID],
  ]
    .filter(([, valor]) => !valor)
    .map(([nome]) => nome);
  if (faltando.length) console.warn('faltando no ambiente:', faltando.join(', '));
});
