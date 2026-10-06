-- 013 · Quanto cada conta usa de leitura de foto e de áudio, por mês.
--
-- Duas razões: (1) a cota do plano (fotos por mês) é conferida ANTES de chamar
-- o modelo — sem isso, uma conta sozinha pode gastar mais em leitura do que
-- paga de mensalidade; (2) o custo real sai daqui (tokens e segundos), não de
-- estimativa.
--
-- Nenhum conteúdo: só contagens. Apagar a casa apaga isto junto.
CREATE TABLE uso_ia (
  casa_id        uuid    NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  mes            date    NOT NULL,              -- primeiro dia do mês
  fotos          integer NOT NULL DEFAULT 0,
  audios         integer NOT NULL DEFAULT 0,
  segundos_audio integer NOT NULL DEFAULT 0,
  tokens_entrada bigint  NOT NULL DEFAULT 0,
  tokens_saida   bigint  NOT NULL DEFAULT 0,
  PRIMARY KEY (casa_id, mes)
);
