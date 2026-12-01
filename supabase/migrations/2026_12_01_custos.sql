-- 2026_12_01_custos.sql
-- Admin → Custos (Fábio, 01/12/2026): pagamentos do URBIS e a conferência mensal do dia 30.
-- Os aportes do Gemini já registrados continuam em urbis_aportes (a tela lê as duas, sem copiar).
CREATE TABLE IF NOT EXISTS custos_pagamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  servico text NOT NULL,
  descricao text NOT NULL,
  data_pagamento date NOT NULL,
  valor numeric(12,2) NOT NULL CHECK (valor > 0),
  moeda text NOT NULL CHECK (moeda IN ('BRL','USD')),
  valor_brl numeric(12,2) CHECK (valor_brl > 0),   -- quanto veio no cartão, quando pago em dólar
  usuario_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS custos_conferencias (
  mes text PRIMARY KEY CHECK (mes ~ '^\d{4}-\d{2}$'),
  houve_pagamento boolean NOT NULL,
  usuario_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  respondido_em timestamptz NOT NULL DEFAULT now()
);
-- Sem policy: só as rotas (service role) leem e gravam.
ALTER TABLE custos_pagamentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE custos_conferencias ENABLE ROW LEVEL SECURITY;

-- Assinatura do Railway feita em 01/12/2026 (tela mostrava cobrança de US$ 5 na ativação).
INSERT INTO custos_pagamentos (servico, descricao, data_pagamento, valor, moeda)
SELECT 'railway', 'Ativação do plano Hobby (Visa final 3956)', DATE '2026-12-01', 5.00, 'USD'
WHERE NOT EXISTS (SELECT 1 FROM custos_pagamentos WHERE servico = 'railway' AND data_pagamento = DATE '2026-12-01');

-- Desfazer: DROP TABLE IF EXISTS custos_pagamentos, custos_conferencias;
