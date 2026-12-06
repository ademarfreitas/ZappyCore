-- 088: Aumenta limite de usuários do Empresa+ CRM de 8 para 15
--
-- Decisão do board (Dez/2026): remover objeção comum vs. Bling (50 usuários)
-- e Tiny (ilimitados). Mudança de baixo custo, alto impacto percebido.
--
-- Anúncio: blog post + email para todos os clientes CRM + WhatsApp bot

-- Garante que todos os planos existam em plano_config (a tabela foi criada na 086
-- mas só inseriu o enterprise; os demais planos podem não existir ainda)
INSERT INTO plano_config (plano, limite_usuarios, limite_empresas, nf_mensal, whatsapp_mensal) VALUES
  ('essencial', 3, 1, NULL, 50),
  ('empresa', 8, 3, 300, NULL),
  ('pdv', 8, 3, 1000, NULL),
  ('crm', 8, 3, 1000, NULL)
ON CONFLICT (plano) DO NOTHING;

-- Atualiza a configuração do plano CRM: 8 → 15 usuários
UPDATE plano_config
SET limite_usuarios = 15
WHERE plano = 'crm';

-- Verifica se a atualização foi aplicada (falha se não existir)
DO $$
DECLARE
    limite_atual integer;
BEGIN
    SELECT limite_usuarios INTO limite_atual
    FROM plano_config
    WHERE plano = 'crm';

    IF limite_atual IS NULL THEN
        RAISE EXCEPTION 'Plano CRM não encontrado em plano_config';
    END IF;

    IF limite_atual != 15 THEN
        RAISE EXCEPTION 'Limite de usuários do CRM não foi atualizado corretamente (esperado: 15, atual: %)', limite_atual;
    END IF;

    RAISE NOTICE 'Limite de usuários do CRM atualizado para 15 com sucesso';
END $$;