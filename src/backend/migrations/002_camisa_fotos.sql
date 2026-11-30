-- Migração 002: armazenamento de uma foto JPEG/PNG por camisa (somente aditiva e idempotente).
CREATE TABLE IF NOT EXISTS camisa_fotos (
    camisa_id BIGINT PRIMARY KEY REFERENCES camisas(id) ON DELETE CASCADE,
    content_type VARCHAR(32) NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png')),
    conteudo BYTEA NOT NULL CHECK (octet_length(conteudo) BETWEEN 1 AND 2097152),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
