-- O que cada cargo pode, CONFIGURÁVEL por empresa (Minha Equipe → Permissões
-- por cargo). Sem linha aqui, o cargo usa o padrão do Zappy Core (perfis.js).
--
-- Proprietário não entra: tem tudo, sempre (a conta nunca fica sem quem a
-- administre). O proprietário configura Gerente, Escritório e Vendedor; o
-- gerente, só Escritório e Vendedor, e só com o que ele mesmo tem.
-- Vale na hora, no site e no WhatsApp: acessoDe lê esta tabela a cada pedido.

CREATE TABLE IF NOT EXISTS perfil_casa (
  casa_id       uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  cargo         text NOT NULL CHECK (cargo IN ('gerente', 'escritorio', 'vendedor')),
  permissoes    text[] NOT NULL DEFAULT '{}',
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_por uuid,
  PRIMARY KEY (casa_id, cargo)
);
