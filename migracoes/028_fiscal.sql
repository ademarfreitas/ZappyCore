-- Módulo fiscal: NF-e (55), NFC-e (65) e NFS-e (padrão nacional e municipal),
-- emitidas por um provedor fiscal (Focus NFe) — ver FISCAL.md.
--
-- Tudo aqui ACRESCENTA; nada do que existe muda de sentido.
--
-- 1) A CONFIGURAÇÃO FISCAL do emitente mora numa tabela 1:1 com a casa, e não
--    em mais vinte colunas da casa: é dado que só o fiscal usa, com regras
--    próprias (endereço estruturado com código IBGE, regime, inscrições).
--
-- 2) CERTIFICADO DIGITAL E CSC NÃO SÃO GUARDADOS AQUI. Vão direto para o
--    provedor, que é quem assina. Aqui fica só o que se mostra: validade e
--    CNPJ do certificado, e se o CSC foi informado. Os tokens do provedor
--    (um por ambiente) ficam CIFRADOS na aplicação (cifra.js).
--
-- 3) A NOTA É UM DOCUMENTO COM CICLO DE VIDA: rascunho → processando →
--    autorizada | rejeitada; autorizada → cancelada. O rascunho guarda um
--    RETRATO editável (dados jsonb) do destinatário e dos itens: corrigir um
--    NCM na nota não precisa, nem deve, reescrever a venda.
--
-- 4) O XML AUTORIZADO É GUARDADO AQUI (comprimido). A guarda do XML por 5
--    anos é obrigação do emitente; depender só do provedor para isso é
--    terceirizar uma obrigação legal. O PDF (DANFE) se regenera — não é guardado.
--
-- 5) Uma venda não ganha duas notas vivas do mesmo modelo: índice único
--    parcial. Clique duplo, webhook repetido e duas abas abertas batem nele.

CREATE TABLE IF NOT EXISTS fiscal_config (
  casa_id             uuid PRIMARY KEY REFERENCES casa(id) ON DELETE CASCADE,
  -- emitente
  razao_social        text CHECK (razao_social IS NULL OR length(razao_social) <= 120),
  inscricao_estadual  text CHECK (inscricao_estadual IS NULL OR inscricao_estadual ~ '^([0-9]{2,14}|ISENTO)$'),
  inscricao_municipal text CHECK (inscricao_municipal IS NULL OR inscricao_municipal ~ '^[0-9A-Za-z./-]{1,20}$'),
  -- CRT: 1 Simples Nacional, 2 Simples com excesso de sublimite, 3 Regime Normal, 4 MEI
  regime              smallint CHECK (regime IS NULL OR regime BETWEEN 1 AND 4),
  cnae                text CHECK (cnae IS NULL OR cnae ~ '^[0-9]{7}$'),
  logradouro          text CHECK (logradouro IS NULL OR length(logradouro) <= 120),
  numero              text CHECK (numero IS NULL OR length(numero) <= 20),
  complemento         text CHECK (complemento IS NULL OR length(complemento) <= 60),
  bairro              text CHECK (bairro IS NULL OR length(bairro) <= 60),
  cep                 text CHECK (cep IS NULL OR cep ~ '^[0-9]{8}$'),
  municipio           text CHECK (municipio IS NULL OR length(municipio) <= 80),
  uf                  text CHECK (uf IS NULL OR uf ~ '^[A-Z]{2}$'),
  codigo_municipio    text CHECK (codigo_municipio IS NULL OR codigo_municipio ~ '^[0-9]{7}$'),

  -- o que emite e onde
  ambiente            text NOT NULL DEFAULT 'homologacao' CHECK (ambiente IN ('homologacao', 'producao')),
  emite_nfe           boolean NOT NULL DEFAULT false,
  emite_nfce          boolean NOT NULL DEFAULT false,
  emite_nfse          boolean NOT NULL DEFAULT false,
  -- NFS-e: padrão nacional (Emissor Nacional) ou o sistema da prefeitura
  nfse_padrao         text NOT NULL DEFAULT 'nacional' CHECK (nfse_padrao IN ('nacional', 'municipal')),

  -- padrões do serviço (cada serviço do catálogo pode ter o seu)
  servico_codigo_nacional   text CHECK (servico_codigo_nacional IS NULL OR servico_codigo_nacional ~ '^[0-9]{6}$'),
  servico_item_lista        text CHECK (servico_item_lista IS NULL OR servico_item_lista ~ '^[0-9]{1,2}\.[0-9]{2}$'),
  servico_codigo_municipal  text CHECK (servico_codigo_municipal IS NULL OR length(servico_codigo_municipal) <= 20),
  servico_nbs               text CHECK (servico_nbs IS NULL OR servico_nbs ~ '^[0-9]{9}$'),
  iss_aliquota              numeric(5,2) CHECK (iss_aliquota IS NULL OR (iss_aliquota >= 0 AND iss_aliquota <= 5)),
  iss_retido                boolean NOT NULL DEFAULT false,
  -- regime normal: PIS e COFINS (cumulativo do Presumido por padrão)
  pis_aliquota              numeric(5,2) CHECK (pis_aliquota IS NULL OR (pis_aliquota >= 0 AND pis_aliquota <= 10)),
  cofins_aliquota           numeric(5,2) CHECK (cofins_aliquota IS NULL OR (cofins_aliquota >= 0 AND cofins_aliquota <= 10)),
  informacoes_complementares text CHECK (informacoes_complementares IS NULL OR length(informacoes_complementares) <= 2000),

  -- depois da venda: emitir sozinho? mandar para o cliente?
  emite_ao_vender     boolean NOT NULL DEFAULT false,
  envia_email_cliente boolean NOT NULL DEFAULT true,

  -- o provedor
  provedor            text NOT NULL DEFAULT 'focus' CHECK (provedor IN ('focus')),
  provedor_empresa_id text CHECK (provedor_empresa_id IS NULL OR length(provedor_empresa_id) <= 40),
  token_homologacao   bytea,
  token_homologacao_chave smallint,
  token_producao      bytea,
  token_producao_chave smallint,
  gatilhos_em         timestamptz,
  certificado_validade timestamptz,
  certificado_cnpj    text,
  certificado_em      timestamptz,
  csc_informado       boolean NOT NULL DEFAULT false,
  conectado_em        timestamptz,
  atualizado_em       timestamptz NOT NULL DEFAULT now(),
  CHECK ((token_homologacao IS NULL) = (token_homologacao_chave IS NULL)),
  CHECK ((token_producao IS NULL) = (token_producao_chave IS NULL))
);

-- Natureza de operação (como no Bling): o nome que vai na nota e as regras de
-- CFOP e tributação que ela aplica aos itens.
CREATE TABLE IF NOT EXISTS natureza_operacao (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id            uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  nome               text NOT NULL CHECK (length(nome) BETWEEN 3 AND 60),
  -- 1 normal, 2 complementar, 3 ajuste, 4 devolução
  finalidade         smallint NOT NULL DEFAULT 1 CHECK (finalidade BETWEEN 1 AND 4),
  -- 0 entrada, 1 saída
  tipo_documento     smallint NOT NULL DEFAULT 1 CHECK (tipo_documento IN (0, 1)),
  cfop_estadual      text NOT NULL CHECK (cfop_estadual ~ '^[1235-7][0-9]{3}$'),
  cfop_interestadual text NOT NULL CHECK (cfop_interestadual ~ '^[1235-7][0-9]{3}$'),
  -- CSOSN (Simples) ou CST (Regime Normal) do ICMS
  icms_situacao      text NOT NULL CHECK (icms_situacao ~ '^[0-9]{2,3}$'),
  icms_aliquota      numeric(5,2) CHECK (icms_aliquota IS NULL OR (icms_aliquota >= 0 AND icms_aliquota <= 40)),
  pis_cofins_situacao text NOT NULL CHECK (pis_cofins_situacao ~ '^[0-9]{2}$'),
  padrao             boolean NOT NULL DEFAULT false,
  ativa              boolean NOT NULL DEFAULT true,
  criado_em          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (casa_id, nome),
  UNIQUE (id, casa_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS natureza_uma_padrao ON natureza_operacao (casa_id) WHERE padrao;

CREATE TABLE IF NOT EXISTS nota_fiscal (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id         uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  -- nfe (55), nfce (65), nfse (prefeitura) ou nfsen (padrão nacional)
  modelo          text NOT NULL CHECK (modelo IN ('nfe', 'nfce', 'nfse', 'nfsen')),
  ambiente        text NOT NULL CHECK (ambiente IN ('homologacao', 'producao')),
  -- a referência no provedor: só letras e números, única por token
  ref             text NOT NULL UNIQUE CHECK (ref ~ '^[A-Za-z0-9]{8,50}$'),
  status          text NOT NULL DEFAULT 'rascunho'
                  CHECK (status IN ('rascunho', 'processando', 'autorizada', 'rejeitada', 'cancelada', 'denegada', 'descartada')),
  venda_id        uuid,
  cliente_id      uuid,
  natureza_id     uuid,
  -- devolução: a nota de origem
  nota_origem_id  uuid,
  -- retrato editável: destinatário, itens, pagamento, serviço
  dados           jsonb NOT NULL,
  valor_total     numeric(14,2) NOT NULL DEFAULT 0 CHECK (valor_total >= 0),
  -- o que o provedor devolveu
  numero          text CHECK (numero IS NULL OR length(numero) <= 20),
  serie           text CHECK (serie IS NULL OR length(serie) <= 10),
  chave           text CHECK (chave IS NULL OR chave ~ '^[0-9]{44,50}$'),
  protocolo       text CHECK (protocolo IS NULL OR length(protocolo) <= 60),
  codigo_verificacao text CHECK (codigo_verificacao IS NULL OR length(codigo_verificacao) <= 60),
  status_provedor text,
  mensagem        text CHECK (mensagem IS NULL OR length(mensagem) <= 2000),
  erros           jsonb,
  caminho_xml     text,
  caminho_pdf     text,
  url_consulta    text,
  caminho_xml_cancelamento text,
  xml             bytea,
  xml_cancelamento bytea,
  emitida_em      timestamptz,
  enviada_em      timestamptz,
  cancelada_em    timestamptz,
  justificativa   text CHECK (justificativa IS NULL OR length(justificativa) BETWEEN 15 AND 255),
  cce_sequencia   smallint NOT NULL DEFAULT 0 CHECK (cce_sequencia BETWEEN 0 AND 20),
  avisado_em      timestamptz,
  criado_por      uuid,
  criado_em       timestamptz NOT NULL DEFAULT now(),
  atualizado_em   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, casa_id),
  CHECK (status <> 'autorizada' OR (numero IS NOT NULL AND emitida_em IS NOT NULL)),
  CHECK (status <> 'cancelada' OR cancelada_em IS NOT NULL),
  FOREIGN KEY (venda_id, casa_id) REFERENCES venda (id, casa_id) ON DELETE SET NULL (venda_id),
  FOREIGN KEY (cliente_id, casa_id) REFERENCES cliente (id, casa_id) ON DELETE SET NULL (cliente_id),
  FOREIGN KEY (natureza_id, casa_id) REFERENCES natureza_operacao (id, casa_id) ON DELETE SET NULL (natureza_id),
  FOREIGN KEY (nota_origem_id, casa_id) REFERENCES nota_fiscal (id, casa_id) ON DELETE SET NULL (nota_origem_id),
  FOREIGN KEY (criado_por, casa_id) REFERENCES pessoa (id, casa_id) ON DELETE SET NULL (criado_por)
);
CREATE INDEX IF NOT EXISTS nota_fiscal_casa ON nota_fiscal (casa_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS nota_fiscal_processando ON nota_fiscal (atualizado_em) WHERE status = 'processando';
-- uma nota viva por venda e modelo (devolução não conta: ela aponta para a nota)
CREATE UNIQUE INDEX IF NOT EXISTS nota_fiscal_uma_por_venda ON nota_fiscal (venda_id, modelo)
  WHERE venda_id IS NOT NULL AND nota_origem_id IS NULL AND status IN ('rascunho', 'processando', 'autorizada');

-- Tudo o que aconteceu com a nota, na ordem: emissão, retorno, cancelamento,
-- carta de correção, e-mail. É a trilha de auditoria que o contador pede.
CREATE TABLE IF NOT EXISTS nota_evento (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nota_id    uuid NOT NULL,
  casa_id    uuid NOT NULL,
  tipo       text NOT NULL CHECK (tipo IN ('rascunho', 'emissao', 'retorno', 'cancelamento', 'cce', 'email', 'descarte', 'aviso')),
  sucesso    boolean NOT NULL,
  texto      text CHECK (texto IS NULL OR length(texto) <= 2000),
  detalhe    jsonb,
  pessoa_id  uuid,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (nota_id, casa_id) REFERENCES nota_fiscal (id, casa_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS nota_evento_nota ON nota_evento (nota_id, criado_em);

CREATE TABLE IF NOT EXISTS nota_inutilizacao (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id        uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  modelo         text NOT NULL CHECK (modelo IN ('nfe', 'nfce')),
  ambiente       text NOT NULL CHECK (ambiente IN ('homologacao', 'producao')),
  serie          integer NOT NULL CHECK (serie BETWEEN 0 AND 999),
  numero_inicial integer NOT NULL CHECK (numero_inicial > 0),
  numero_final   integer NOT NULL,
  justificativa  text NOT NULL CHECK (length(justificativa) BETWEEN 15 AND 255),
  sucesso        boolean NOT NULL,
  protocolo      text,
  mensagem       text,
  pessoa_id      uuid,
  criado_em      timestamptz NOT NULL DEFAULT now(),
  CHECK (numero_final >= numero_inicial AND numero_final - numero_inicial < 10000)
);

-- Cliente: o que a nota pede e a ficha não tinha. `endereco` continua sendo a
-- rua; número, bairro e CEP ganham campo próprio (a nota exige separado).
ALTER TABLE cliente ADD COLUMN IF NOT EXISTS email              text;
ALTER TABLE cliente ADD COLUMN IF NOT EXISTS numero             text;
ALTER TABLE cliente ADD COLUMN IF NOT EXISTS complemento        text;
ALTER TABLE cliente ADD COLUMN IF NOT EXISTS bairro             text;
ALTER TABLE cliente ADD COLUMN IF NOT EXISTS cep                text;
ALTER TABLE cliente ADD COLUMN IF NOT EXISTS inscricao_estadual text;
ALTER TABLE cliente ADD CONSTRAINT cliente_email_tamanho CHECK (email IS NULL OR length(email) <= 120) NOT VALID;
ALTER TABLE cliente ADD CONSTRAINT cliente_numero_tamanho CHECK (numero IS NULL OR length(numero) <= 20) NOT VALID;
ALTER TABLE cliente ADD CONSTRAINT cliente_complemento_tamanho CHECK (complemento IS NULL OR length(complemento) <= 60) NOT VALID;
ALTER TABLE cliente ADD CONSTRAINT cliente_bairro_tamanho CHECK (bairro IS NULL OR length(bairro) <= 60) NOT VALID;
ALTER TABLE cliente ADD CONSTRAINT cliente_cep_formato CHECK (cep IS NULL OR cep ~ '^[0-9]{8}$') NOT VALID;
ALTER TABLE cliente ADD CONSTRAINT cliente_ie_formato CHECK (inscricao_estadual IS NULL OR inscricao_estadual ~ '^([0-9]{2,14}|ISENTO)$') NOT VALID;

-- Produto: a classificação fiscal da mercadoria.
ALTER TABLE produto ADD COLUMN IF NOT EXISTS ncm          text;
ALTER TABLE produto ADD COLUMN IF NOT EXISTS cest         text;
ALTER TABLE produto ADD COLUMN IF NOT EXISTS origem       smallint;
ALTER TABLE produto ADD COLUMN IF NOT EXISTS unidade      text;
ALTER TABLE produto ADD COLUMN IF NOT EXISTS gtin         text;
ALTER TABLE produto ADD CONSTRAINT produto_ncm_formato CHECK (ncm IS NULL OR ncm ~ '^[0-9]{8}$') NOT VALID;
ALTER TABLE produto ADD CONSTRAINT produto_cest_formato CHECK (cest IS NULL OR cest ~ '^[0-9]{7}$') NOT VALID;
ALTER TABLE produto ADD CONSTRAINT produto_origem_valida CHECK (origem IS NULL OR origem BETWEEN 0 AND 8) NOT VALID;
ALTER TABLE produto ADD CONSTRAINT produto_unidade_formato CHECK (unidade IS NULL OR unidade ~ '^[A-Z0-9]{1,6}$') NOT VALID;
ALTER TABLE produto ADD CONSTRAINT produto_gtin_formato CHECK (gtin IS NULL OR gtin ~ '^([0-9]{8}|[0-9]{12,14})$') NOT VALID;

-- Serviço: os códigos da NFS-e. Vazio = usa o padrão da empresa.
ALTER TABLE servico_detalhe ADD COLUMN IF NOT EXISTS codigo_nacional  text;
ALTER TABLE servico_detalhe ADD COLUMN IF NOT EXISTS item_lista       text;
ALTER TABLE servico_detalhe ADD COLUMN IF NOT EXISTS codigo_municipal text;
ALTER TABLE servico_detalhe ADD COLUMN IF NOT EXISTS nbs              text;
ALTER TABLE servico_detalhe ADD COLUMN IF NOT EXISTS iss_aliquota     numeric(5,2);
ALTER TABLE servico_detalhe ADD CONSTRAINT servico_codigo_nacional_formato CHECK (codigo_nacional IS NULL OR codigo_nacional ~ '^[0-9]{6}$') NOT VALID;
ALTER TABLE servico_detalhe ADD CONSTRAINT servico_item_lista_formato CHECK (item_lista IS NULL OR item_lista ~ '^[0-9]{1,2}\.[0-9]{2}$') NOT VALID;
ALTER TABLE servico_detalhe ADD CONSTRAINT servico_nbs_formato CHECK (nbs IS NULL OR nbs ~ '^[0-9]{9}$') NOT VALID;
ALTER TABLE servico_detalhe ADD CONSTRAINT servico_iss_faixa CHECK (iss_aliquota IS NULL OR (iss_aliquota >= 0 AND iss_aliquota <= 5)) NOT VALID;

-- O link público da nota (o cliente baixa o PDF e o XML sem entrar)
ALTER TABLE documento_publico DROP CONSTRAINT IF EXISTS documento_publico_tipo_check;
ALTER TABLE documento_publico ADD CONSTRAINT documento_publico_tipo_check CHECK (tipo IN ('orcamento', 'fatura', 'nota'));
