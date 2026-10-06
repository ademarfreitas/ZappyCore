-- Vários números de WhatsApp (da mesma conta da Meta).
--
-- A partir de 01/10/2026 a Meta cobra cada resposta, com 1.000 grátis por mês
-- POR NÚMERO. Com um número só, a franquia é dividida por todos os clientes;
-- com vários, cada número tem a sua. Aqui fica:
--   · quais números existem (o id que a API usa e o número que o cliente vê);
--   · de qual número cada empresa é — é por ele que saem as mensagens que o
--     sistema manda por conta própria (código de login, aviso de orçamento);
--     a RESPOSTA sai sempre do número que recebeu a mensagem (é a janela de
--     24 h daquele número que está aberta);
--   · quantas mensagens cada número mandou no mês, e para qual empresa — a
--     franquia usada e o custo real por cliente saem daqui, não de estimativa.

CREATE TABLE IF NOT EXISTS numero_whatsapp (
  id        text PRIMARY KEY,                 -- phone_number_id da API
  numero    text,                             -- o que o cliente vê: 5534999998888
  nome      text,                             -- apelido interno ("Zappy 2")
  ativo     boolean NOT NULL DEFAULT true,    -- inativo: não recebe cliente novo
  criado_em timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE casa ADD COLUMN IF NOT EXISTS numero_whatsapp text
  REFERENCES numero_whatsapp(id) ON DELETE SET NULL;

-- Mensagens enviadas por número, mês, empresa e tipo. `servico` = resposta
-- dentro da janela (a que tem franquia); `modelo` = mensagem-modelo (código de
-- login), cobrada à parte. Empresa desconhecida (quem ainda está se
-- cadastrando) fica no id zero.
CREATE TABLE IF NOT EXISTS envio_mes (
  mes       date NOT NULL,
  numero_id text NOT NULL,
  casa_id   uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  tipo      text NOT NULL CHECK (tipo IN ('servico', 'modelo')),
  enviadas  integer NOT NULL DEFAULT 0,
  PRIMARY KEY (mes, numero_id, casa_id, tipo)
);
CREATE INDEX IF NOT EXISTS envio_mes_casa ON envio_mes (casa_id, mes);
