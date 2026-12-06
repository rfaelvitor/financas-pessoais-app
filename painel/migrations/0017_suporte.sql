-- chamados de suporte: o admin vê só o texto anonimizado; o original fica cifrado e só volta pra dona do chamado
CREATE TABLE IF NOT EXISTS chamados (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dono TEXT NOT NULL,
  tipo TEXT NOT NULL,
  titulo TEXT NOT NULL,
  texto TEXT NOT NULL,
  original TEXT,
  refs TEXT,
  contexto TEXT,
  status TEXT NOT NULL DEFAULT 'aberto',
  acesso_pedido_em TEXT,
  acesso_motivo TEXT,
  acesso_ate TEXT,
  criado_em TEXT NOT NULL,
  atualizado_em TEXT NOT NULL,
  visto_dono_em TEXT,
  visto_admin_em TEXT
);
CREATE INDEX IF NOT EXISTS chamados_dono ON chamados (dono, atualizado_em);

CREATE TABLE IF NOT EXISTS chamado_msgs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chamado_id INTEGER NOT NULL,
  dono TEXT NOT NULL,
  autor TEXT NOT NULL,
  texto TEXT NOT NULL,
  original TEXT,
  criado_em TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS chamado_msgs_ch ON chamado_msgs (chamado_id, id);

-- cada vez que o admin abre dados de alguém (com permissão) fica registrado e a pessoa vê
CREATE TABLE IF NOT EXISTS suporte_acessos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dono TEXT NOT NULL,
  chamado_id INTEGER NOT NULL,
  quem TEXT NOT NULL,
  o_que TEXT NOT NULL,
  quando TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS suporte_acessos_dono ON suporte_acessos (dono, chamado_id);
