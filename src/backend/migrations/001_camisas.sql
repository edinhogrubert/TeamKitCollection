-- Migração 001: tabela inicial do catálogo de camisas (somente aditiva e idempotente).
CREATE TABLE IF NOT EXISTS camisas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    equipe VARCHAR(120) NOT NULL CHECK (char_length(btrim(equipe)) BETWEEN 1 AND 120),
    temporada VARCHAR(24) NOT NULL CHECK (char_length(btrim(temporada)) BETWEEN 1 AND 24),
    modelo VARCHAR(80) NOT NULL CHECK (char_length(btrim(modelo)) BETWEEN 1 AND 80),
    conservacao VARCHAR(16) NOT NULL CHECK (conservacao IN ('nova', 'excelente', 'boa', 'regular')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
