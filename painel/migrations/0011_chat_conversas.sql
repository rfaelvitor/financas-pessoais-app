-- conversas do chat guardadas, como num app de IA: cada uma com título e as mensagens em JSON
CREATE TABLE chat_conversas (
  id INTEGER PRIMARY KEY,
  dono TEXT NOT NULL,
  titulo TEXT NOT NULL DEFAULT 'Nova conversa',
  mensagens TEXT NOT NULL DEFAULT '[]',
  criada_em TEXT NOT NULL,
  atualizada_em TEXT NOT NULL
);
CREATE INDEX idx_chat_conversas_dono ON chat_conversas (dono, atualizada_em);
