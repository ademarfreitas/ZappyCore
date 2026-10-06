-- Entrar no painel com E-MAIL E SENHA (sai o código de 6 dígitos no WhatsApp).
--
-- A senha fica só como hash scrypt (o mesmo do console admin: sal próprio,
-- comparação em tempo constante). 5 erros seguidos travam a conta por 15
-- minutos. O e-mail já existe em pessoa (016) e é único (sem diferenciar
-- maiúsculas). A primeira senha — e a troca de quem esqueceu — sai por um link
-- de uso único que o bot manda no WhatsApp ao receber "senha".

ALTER TABLE pessoa ADD COLUMN IF NOT EXISTS senha_hash text;
ALTER TABLE pessoa ADD COLUMN IF NOT EXISTS senha_em timestamptz;
ALTER TABLE pessoa ADD COLUMN IF NOT EXISTS senha_erros smallint NOT NULL DEFAULT 0;
ALTER TABLE pessoa ADD COLUMN IF NOT EXISTS senha_travada_ate timestamptz;
ALTER TABLE pessoa DROP CONSTRAINT IF EXISTS pessoa_senha_formato;
ALTER TABLE pessoa ADD CONSTRAINT pessoa_senha_formato CHECK (senha_hash IS NULL OR senha_hash LIKE 'scrypt$%');

-- Como a sessão abriu: 'link' (o link de uso único do WhatsApp) ou 'senha'.
-- Logo depois do link (15 min), dá para criar/trocar a senha sem a atual —
-- é a recuperação de quem esqueceu.
ALTER TABLE sessao ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'link';
ALTER TABLE sessao DROP CONSTRAINT IF EXISTS sessao_origem;
ALTER TABLE sessao ADD CONSTRAINT sessao_origem CHECK (origem IN ('link', 'senha'));
