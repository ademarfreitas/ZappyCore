-- O analista (IA que responde perguntas do dono com as consultas do sistema):
-- quantas perguntas a empresa fez no mês, para a cota (ANALISTA_LIMITE).
ALTER TABLE uso_ia ADD COLUMN IF NOT EXISTS perguntas integer NOT NULL DEFAULT 0;
