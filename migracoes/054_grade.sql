-- Grade de produto (grade.js): o modelo com os eixos (tamanho, cor) e as
-- variações, cada uma um produto comum ligado à grade, com os atributos
-- ({"Tamanho": "M", "Cor": "Preta"}).

CREATE TABLE IF NOT EXISTS produto_grade (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id    uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  nome       text NOT NULL CHECK (length(nome) BETWEEN 1 AND 80),
  categoria  text CHECK (categoria IS NULL OR length(categoria) <= 60),
  eixos      jsonb NOT NULL DEFAULT '[]',
  criado_em  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, casa_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS produto_grade_nome ON produto_grade (casa_id, lower(nome));

ALTER TABLE produto ADD COLUMN IF NOT EXISTS grade_id uuid;
ALTER TABLE produto ADD COLUMN IF NOT EXISTS atributos jsonb;
DO $$ BEGIN
  ALTER TABLE produto ADD CONSTRAINT produto_grade_fk FOREIGN KEY (grade_id, casa_id) REFERENCES produto_grade (id, casa_id) ON DELETE SET NULL (grade_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS produto_da_grade ON produto (grade_id) WHERE grade_id IS NOT NULL;
