-- Certificado digital A1 do emitente: esta migração é um NO-OP intencional.
--
-- As colunas necessárias (certificado_cifrado, certificado_chave,
-- certificado_senha, certificado_senha_chave) já foram criadas pela
-- migração 042_nfse_direta.sql. A migração 085 original usou nomes
-- diferentes (certificado_pfx, certificado_pfx_chave) que não são lidos
-- pelo notas.js — isso fazia o upload funcionar mas a emissão direta não.
--
-- Mantemos este arquivo apenas para preservar a numeração sequencial das
-- migrações. Nenhuma alteração no schema é necessária aqui.

SELECT 1;