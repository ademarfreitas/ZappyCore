-- Demonstração aberta (src/demo.js).
--
-- Uma empresa de exemplo que qualquer visitante do site abre sem cadastro,
-- só para ver. `demo` marca a empresa (somente leitura para todos, nenhum
-- WhatsApp sai para os números dela); `demo_dia` é o dia em que os dados foram
-- montados (a demonstração é refeita a cada dia, com as datas em volta de hoje);
-- `demo_pronta_em` só é preenchido quando a montagem terminou.
-- Só estrutura: nenhum dado existente muda.

ALTER TABLE casa ADD COLUMN IF NOT EXISTS demo boolean NOT NULL DEFAULT false;
ALTER TABLE casa ADD COLUMN IF NOT EXISTS demo_dia date;
ALTER TABLE casa ADD COLUMN IF NOT EXISTS demo_pronta_em timestamptz;
CREATE INDEX IF NOT EXISTS casa_demo ON casa (demo_dia DESC) WHERE demo;
