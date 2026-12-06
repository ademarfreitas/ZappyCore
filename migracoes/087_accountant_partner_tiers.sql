-- 087: Programa de Contador Parceiro
--
-- Três tiers:
-- - Certified (free): acesso ao /escritorio, tracking de referrals, 10% comissão
-- - Premium (R$299/mês): white-label portal, dedicated account manager
-- - Strategic (revenue share): custom integration, joint marketing budget
--
-- Lançamento público: Q2 2027 (após piloto com 5 firmas em Q1)

-- Tabela de parceiros contadores
CREATE TABLE IF NOT EXISTS accountant_partner (
    id serial PRIMARY KEY,
    casa_id uuid REFERENCES casa(id) ON DELETE CASCADE,
    tier text NOT NULL CHECK (tier IN ('certified', 'premium', 'strategic')),
    referral_code text UNIQUE NOT NULL,
    commission_rate numeric(5,2) DEFAULT 10.00, -- percentual
    custom_domain text, -- só para premium/strategic
    custom_logo text, -- só para premium/strategic
    active boolean DEFAULT true,
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now()
);

-- Tabela de referrals (quem indicou quem)
CREATE TABLE IF NOT EXISTS accountant_referral (
    id serial PRIMARY KEY,
    partner_id integer REFERENCES accountant_partner(id) ON DELETE CASCADE,
    casa_id_indicado uuid REFERENCES casa(id) ON DELETE CASCADE,
    commission_paid numeric(10,2) DEFAULT 0,
    commission_pending numeric(10,2) DEFAULT 0,
    created_at timestamptz DEFAULT now(),
    paid_at timestamptz
);

-- Tabela de comissões (histórico)
CREATE TABLE IF NOT EXISTS accountant_commission (
    id serial PRIMARY KEY,
    partner_id integer REFERENCES accountant_partner(id) ON DELETE CASCADE,
    referral_id integer REFERENCES accountant_referral(id) ON DELETE CASCADE,
    amount numeric(10,2) NOT NULL,
    status text CHECK (status IN ('pending', 'paid', 'cancelled')) DEFAULT 'pending',
    due_date date,
    paid_at timestamptz,
    created_at timestamptz DEFAULT now()
);

-- Índices
CREATE INDEX IF NOT EXISTS idx_accountant_partner_casa ON accountant_partner(casa_id);
CREATE INDEX IF NOT EXISTS idx_accountant_partner_referral_code ON accountant_partner(referral_code);
CREATE INDEX IF NOT EXISTS idx_accountant_partner_tier ON accountant_partner(tier);
CREATE INDEX IF NOT EXISTS idx_accountant_referral_partner ON accountant_referral(partner_id);
CREATE INDEX IF NOT EXISTS idx_accountant_referral_indicado ON accountant_referral(casa_id_indicado);
CREATE INDEX IF NOT EXISTS idx_accountant_commission_partner ON accountant_commission(partner_id);
CREATE INDEX IF NOT EXISTS idx_accountant_commission_status ON accountant_commission(status);

-- Trigger para updated_at
CREATE OR REPLACE FUNCTION update_accountant_partner_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_update_accountant_partner_updated_at ON accountant_partner;
CREATE TRIGGER trigger_update_accountant_partner_updated_at
    BEFORE UPDATE ON accountant_partner
    FOR EACH ROW
    EXECUTE FUNCTION update_accountant_partner_updated_at();

-- Comentários
COMMENT ON TABLE accountant_partner IS 'Parceiros contadores (certified/premium/strategic)';
COMMENT ON TABLE accountant_referral IS 'Clientes indicados por parceiros contadores';
COMMENT ON TABLE accountant_commission IS 'Histórico de comissões pagas/pendentes';