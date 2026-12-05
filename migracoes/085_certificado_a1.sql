-- Certificado digital A1 do emitente: o .pfx (PKCS#12) e a senha ficam CIFRADOS
-- na aplicação (cifra.js, AES-256-GCM), nunca em claro. O servidor abre o .pfx
-- com a senha apenas em memória para assinar o XML; depois descarta ambos.
--
-- Segue o mesmo padrão de token_homologacao/token_producao da própria tabela:
-- bytea + smallint apontando para a versão da chave de cifra usada. Trocar de
-- chave = criar DESCRICAO_CHAVE_N+1; as linhas antigas continuam legíveis.
--
-- O certificado_pfx pode chegar a ~8 KB (A1 com cadeia completa); o limite de
-- cifra.js é configurável, mas 16 KB cobre com folga. A senha raramente passa
-- de 32 caracteres.

ALTER TABLE fiscal_config
  ADD COLUMN IF NOT EXISTS certificado_pfx       bytea,
  ADD COLUMN IF NOT EXISTS certificado_pfx_chave smallint,
  ADD COLUMN IF NOT EXISTS certificado_senha     bytea,
  ADD COLUMN IF NOT EXISTS certificado_senha_chave smallint;

ALTER TABLE fiscal_config
  ADD CONSTRAINT fiscal_cert_pfx_consistente
    CHECK ((certificado_pfx IS NULL) = (certificado_pfx_chave IS NULL)),
  ADD CONSTRAINT fiscal_cert_senha_consistente
    CHECK ((certificado_senha IS NULL) = (certificado_senha_chave IS NULL));

-- Sem certificado não tem senha, e vice-versa.
ALTER TABLE fiscal_config
  ADD CONSTRAINT fiscal_cert_par
    CHECK ((certificado_pfx IS NULL) = (certificado_senha IS NULL));

COMMENT ON COLUMN fiscal_config.certificado_pfx IS 'Arquivo .pfx cifrado (AES-256-GCM via cifra.js)';
COMMENT ON COLUMN fiscal_config.certificado_pfx_chave IS 'Versão da chave de cifra usada para o .pfx';
COMMENT ON COLUMN fiscal_config.certificado_senha IS 'Senha do .pfx cifrada separadamente';
COMMENT ON COLUMN fiscal_config.certificado_senha_chave IS 'Versão da chave de cifra usada para a senha';