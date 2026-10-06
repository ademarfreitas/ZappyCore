-- Minha Equipe: quem trabalha no negócio, com cargo e salário.
--
-- `pessoa` continua sendo QUEM ENTRA no sistema (WhatsApp, login, sessão). Nem
-- todo funcionário entra — o auxiliar de estoque recebe salário e não lança
-- nada. Por isso a equipe é uma tabela própria, e o acesso é um vínculo
-- opcional com a pessoa: dar acesso cria a pessoa, tirar apaga a pessoa (e as
-- sessões dela, em cascata) sem apagar o funcionário nem as vendas dele.
CREATE TABLE IF NOT EXISTS funcionario (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id    uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  -- o acesso ao sistema; NULL = funcionário que não entra
  pessoa_id  uuid UNIQUE,
  nome       text NOT NULL,
  telefone   text,
  email      text,
  endereco   text,
  cargo      text NOT NULL CHECK (cargo IN ('proprietario', 'gerente', 'vendedor', 'escritorio')),
  -- salário mensal; NULL = não informado (diferente de zero, que é "não recebe")
  salario    numeric(14,2) CHECK (salario IS NULL OR salario >= 0),
  -- desligado sai da folha e da lista de vendedores, mas continua nas vendas antigas
  ativo      boolean NOT NULL DEFAULT true,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, casa_id),
  FOREIGN KEY (pessoa_id, casa_id) REFERENCES pessoa (id, casa_id) ON DELETE SET NULL (pessoa_id)
);
CREATE INDEX IF NOT EXISTS funcionario_casa ON funcionario (casa_id);

-- Quem vendeu. Funcionário apagado não apaga a venda: só perde o nome.
ALTER TABLE venda ADD COLUMN IF NOT EXISTS vendedor_id uuid;
ALTER TABLE venda ADD CONSTRAINT venda_vendedor
  FOREIGN KEY (vendedor_id, casa_id) REFERENCES funcionario (id, casa_id) ON DELETE SET NULL (vendedor_id);
CREATE INDEX IF NOT EXISTS venda_vendedor ON venda (vendedor_id) WHERE vendedor_id IS NOT NULL;

-- Quem já tem acesso entra na equipe: o titular como proprietário, os outros
-- como escritório (o dono ajusta o cargo depois).
INSERT INTO funcionario (casa_id, pessoa_id, nome, telefone, email, cargo)
SELECT p.casa_id, p.id, p.nome, p.telefone, p.email,
       CASE WHEN p.papel = 'titular' THEN 'proprietario' ELSE 'escritorio' END
  FROM pessoa p
 WHERE NOT EXISTS (SELECT 1 FROM funcionario f WHERE f.pessoa_id = p.id);
