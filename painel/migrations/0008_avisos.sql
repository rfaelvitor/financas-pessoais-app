-- Fase 3b: avisos no celular (notificação) e no chat

CREATE TABLE avisos (
  id INTEGER PRIMARY KEY,
  dono TEXT NOT NULL,
  tipo TEXT NOT NULL,         -- reconectar, limite80, limite100, revisar
  chave TEXT,                 -- evita repetir o mesmo aviso (ex: limite80|2026-11)
  titulo TEXT NOT NULL,
  texto TEXT,
  url TEXT,
  criado_em TEXT NOT NULL,
  entregue INTEGER NOT NULL DEFAULT 0,
  lido INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX idx_aviso_chave ON avisos (dono, chave) WHERE chave IS NOT NULL;
CREATE INDEX idx_aviso_dono ON avisos (dono, id);

-- aparelhos que aceitaram receber notificação
CREATE TABLE push_inscricoes (
  endpoint TEXT PRIMARY KEY,
  dono TEXT NOT NULL,
  criado_em TEXT,
  falhas INTEGER NOT NULL DEFAULT 0
);
