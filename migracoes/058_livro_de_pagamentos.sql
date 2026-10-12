-- 058 · Livro de pagamentos: uma linha por pagamento (movimento_baixa).
--
-- ATENÇÃO — MUDA DADO DE PRODUÇÃO: o backfill no fim cria, para cada movimento
-- que já tem valor baixado, UMA linha no livro com o valor_baixado na data
-- baixado_em. Não altera nenhuma linha de `movimento`. Idempotente: só cria a
-- linha para movimento que ainda não tem nenhuma no livro.
--
-- Por quê: `movimento.valor_baixado` é acumulado e `baixado_em` é sobrescrito a
-- cada pagamento. 400 pagos em setembro e 600 em outubro apareciam como 1000 em
-- outubro no extrato, e a comissão de outubro saía 140 em vez de 100
-- (AUDITORIA-2026-10-07.md, crítico 1). Com o livro, cada pagamento fica na
-- data em que aconteceu. O histórico antigo não tem como ser separado (o banco
-- não guardou as datas parciais): fica uma linha só, na data do último.
--
-- valor_baixado e baixado_em continuam existindo e sincronizados (o total pago
-- e a data do último pagamento): metade do sistema lê "quanto falta" deles.

CREATE TABLE IF NOT EXISTS movimento_baixa (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  movimento_id  uuid NOT NULL REFERENCES movimento(id) ON DELETE CASCADE,
  casa_id       uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  valor         numeric(14,2) NOT NULL CHECK (valor > 0),
  data          date NOT NULL,           -- o dia em que o dinheiro entrou ou saiu
  carteira_id   uuid,                    -- onde entrou/de onde saiu (o da conta, se não foi dito)
  meio          text,                    -- dinheiro, pix, cartão, boleto… (texto livre curto)
  operacao_id   uuid,                    -- a operação do Histórico que fez o pagamento
  criado_em     timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (carteira_id, casa_id) REFERENCES carteira (id, casa_id) ON DELETE SET NULL (carteira_id)
);
CREATE INDEX IF NOT EXISTS movimento_baixa_casa_data ON movimento_baixa (casa_id, data);
CREATE INDEX IF NOT EXISTS movimento_baixa_movimento ON movimento_baixa (movimento_id);
CREATE INDEX IF NOT EXISTS movimento_baixa_operacao ON movimento_baixa (operacao_id) WHERE operacao_id IS NOT NULL;

/*
 * A rede de segurança: o livro acompanha valor_baixado sozinho.
 *
 * Os caminhos principais (registro.js, financeiro, desfazer) gravam a linha do
 * livro antes de mexer no movimento, com a data, o meio e a operação — e aqui
 * a soma já bate e nada acontece. Os outros (PDV, maquininha, conciliação,
 * scripts, o que vier depois) só mudam valor_baixado: se o total subiu, entra a
 * diferença na data baixado_em; se desceu (estorno, desfazer, repasse com
 * taxa), sai o excedente a partir do pagamento mais recente. Assim o livro
 * nunca fica fora de sincronia, mesmo num caminho que ninguém lembrou de mudar.
 */
CREATE OR REPLACE FUNCTION movimento_baixa_sincroniza() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  soma numeric(14,2);
  sobra numeric(14,2);
  l record;
BEGIN
  SELECT COALESCE(sum(valor), 0) INTO soma FROM movimento_baixa WHERE movimento_id = NEW.id;
  IF NEW.valor_baixado > soma THEN
    INSERT INTO movimento_baixa (movimento_id, casa_id, valor, data, carteira_id, operacao_id)
    VALUES (NEW.id, NEW.casa_id, NEW.valor_baixado - soma,
            COALESCE(NEW.baixado_em, NEW.data_caixa, current_date), NEW.carteira_id,
            CASE WHEN TG_OP = 'INSERT' THEN NEW.operacao_id END);
  ELSIF NEW.valor_baixado < soma THEN
    sobra := soma - NEW.valor_baixado;
    FOR l IN SELECT id, valor FROM movimento_baixa WHERE movimento_id = NEW.id
              ORDER BY data DESC, criado_em DESC, id DESC LOOP
      EXIT WHEN sobra <= 0;
      IF l.valor <= sobra THEN
        DELETE FROM movimento_baixa WHERE id = l.id;
        sobra := sobra - l.valor;
      ELSE
        UPDATE movimento_baixa SET valor = valor - sobra WHERE id = l.id;
        sobra := 0;
      END IF;
    END LOOP;
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS movimento_baixa_sincroniza ON movimento;
CREATE TRIGGER movimento_baixa_sincroniza
  AFTER INSERT OR UPDATE OF valor_baixado ON movimento
  FOR EACH ROW EXECUTE FUNCTION movimento_baixa_sincroniza();

-- backfill (muda dado: ver o topo). Uma linha por movimento já baixado.
INSERT INTO movimento_baixa (movimento_id, casa_id, valor, data, carteira_id, operacao_id, criado_em)
SELECT m.id, m.casa_id, m.valor_baixado, COALESCE(m.baixado_em, m.data_caixa), m.carteira_id, m.operacao_id, m.criado_em
  FROM movimento m
 WHERE m.valor_baixado > 0
   AND NOT EXISTS (SELECT 1 FROM movimento_baixa b WHERE b.movimento_id = m.id);
