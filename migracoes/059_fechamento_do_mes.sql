-- 059 · Fechamento do mês (período travado).
--
-- Não muda dado existente: só cria a tabela `periodo_fechado` (vazia) e os
-- gatilhos que recusam mexer em mês fechado. Nenhuma empresa nasce com mês
-- fechado; nada muda até o dono (ou o contador) fechar um.
--
-- Por quê: o contador fecha setembro, entrega a apuração, e alguém lança,
-- desfaz ou paga com data de setembro — o número que ele entregou deixa de
-- bater com o sistema sem ninguém saber. Fechado, o mês fica como foi
-- entregue; só o dono reabre, e a reabertura fica na auditoria.
--
-- A trava mora no banco (gatilho), e não em cada tela, porque o lançamento
-- chega por muitos caminhos — site, WhatsApp, API, PDV, importação, desfazer,
-- conciliação, scripts — e um caminho esquecido furaria o fechamento. O
-- gatilho recusa com o código ZPF01 e uma frase pronta para mostrar.
--
-- O que conta como "mexer no mês" (só no bolso do negócio):
--   · movimento: criar ou apagar com data do fato ou data de caixa no mês; e
--     mudar o que pesa no número (valor, tipo, datas, categoria, bolso,
--     cancelamento, centro de custo), olhando a data de antes E a de depois.
--     Pagar uma conta de setembro em outubro NÃO é mexer em setembro: o
--     pagamento é do dia em que aconteceu, e é ele que se olha (abaixo);
--   · movimento_baixa (o livro de pagamentos, 058): criar, mudar ou apagar um
--     pagamento com data no mês — inclusive desfazer o pagamento.
-- Apagar a empresa inteira (casa) passa: a trava protege o mês, não impede
-- excluir a conta.

CREATE TABLE IF NOT EXISTS periodo_fechado (
  casa_id      uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  mes          date NOT NULL CHECK (mes = date_trunc('month', mes)::date),   -- o dia 1 do mês fechado
  fechado_em   timestamptz NOT NULL DEFAULT now(),
  fechado_por  uuid REFERENCES pessoa(id) ON DELETE SET NULL,                -- null: pelo link do contador
  por_contador boolean NOT NULL DEFAULT false,
  PRIMARY KEY (casa_id, mes)
);

/** O mês de `d` está fechado nesta empresa? (A empresa sendo apagada: não.) */
CREATE OR REPLACE FUNCTION mes_fechado(p_casa uuid, d date) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT d IS NOT NULL AND EXISTS (
    SELECT 1 FROM periodo_fechado pf JOIN casa c ON c.id = pf.casa_id
     WHERE pf.casa_id = p_casa AND pf.mes = date_trunc('month', d)::date)
$$;

CREATE OR REPLACE FUNCTION recusa_mes_fechado(d date) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION USING ERRCODE = 'ZPF01',
    MESSAGE = format('O mês %s está fechado: não dá para lançar, mudar, pagar, desfazer ou apagar nada com data nele. Se precisar mesmo, o dono reabre o mês em Contador e impostos.', to_char(d, 'MM/YYYY'));
END $$;

CREATE OR REPLACE FUNCTION movimento_confere_mes() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  d date;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.bolso = 'negocio' THEN
    -- mudança só de pagamento (valor_baixado, baixado_em, situação, carteira):
    -- quem olha é o gatilho do livro, pela data do pagamento
    IF TG_OP = 'DELETE' OR (OLD.tipo, OLD.valor, OLD.data_fato, OLD.data_caixa, OLD.categoria, OLD.bolso, OLD.cancelado_em, OLD.centro_custo_id)
         IS DISTINCT FROM (NEW.tipo, NEW.valor, NEW.data_fato, NEW.data_caixa, NEW.categoria, NEW.bolso, NEW.cancelado_em, NEW.centro_custo_id) THEN
      FOREACH d IN ARRAY ARRAY[OLD.data_fato, OLD.data_caixa] LOOP
        IF mes_fechado(OLD.casa_id, d) THEN PERFORM recusa_mes_fechado(d); END IF;
      END LOOP;
    END IF;
  END IF;
  IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND NEW.bolso = 'negocio'
       AND (OLD.tipo, OLD.valor, OLD.data_fato, OLD.data_caixa, OLD.categoria, OLD.bolso, OLD.cancelado_em, OLD.centro_custo_id)
           IS DISTINCT FROM (NEW.tipo, NEW.valor, NEW.data_fato, NEW.data_caixa, NEW.categoria, NEW.bolso, NEW.cancelado_em, NEW.centro_custo_id)) THEN
    IF NEW.bolso = 'negocio' THEN
      FOREACH d IN ARRAY ARRAY[NEW.data_fato, NEW.data_caixa] LOOP
        IF mes_fechado(NEW.casa_id, d) THEN PERFORM recusa_mes_fechado(d); END IF;
      END LOOP;
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

DROP TRIGGER IF EXISTS movimento_confere_mes ON movimento;
CREATE TRIGGER movimento_confere_mes
  BEFORE INSERT OR UPDATE OR DELETE ON movimento
  FOR EACH ROW EXECUTE FUNCTION movimento_confere_mes();

CREATE OR REPLACE FUNCTION movimento_baixa_confere_mes() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  negocio boolean;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT bolso = 'negocio' INTO negocio FROM movimento WHERE id = OLD.movimento_id;
    IF COALESCE(negocio, false) AND mes_fechado(OLD.casa_id, OLD.data) THEN PERFORM recusa_mes_fechado(OLD.data); END IF;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT bolso = 'negocio' INTO negocio FROM movimento WHERE id = NEW.movimento_id;
    IF COALESCE(negocio, false) AND mes_fechado(NEW.casa_id, NEW.data) THEN PERFORM recusa_mes_fechado(NEW.data); END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

DROP TRIGGER IF EXISTS movimento_baixa_confere_mes ON movimento_baixa;
CREATE TRIGGER movimento_baixa_confere_mes
  BEFORE INSERT OR UPDATE OR DELETE ON movimento_baixa
  FOR EACH ROW EXECUTE FUNCTION movimento_baixa_confere_mes();
