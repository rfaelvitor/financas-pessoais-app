-- Conta de casal: duas pessoas vinculadas veem e mexem uma na conta da outra (o vínculo só vale depois que a convidada aceita)
CREATE TABLE vinculos (
  dono_a TEXT NOT NULL,          -- quem convidou
  dono_b TEXT NOT NULL,          -- quem foi convidada
  email_b TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendente',   -- pendente | aceito
  criado_em TEXT,
  aceito_em TEXT,
  PRIMARY KEY (dono_a, dono_b)
);
CREATE INDEX vinculos_b ON vinculos (dono_b);

-- Objetivo compartilhado: a parte de cada pessoa além do dono (que fica na própria linha de objetivos)
CREATE TABLE objetivo_membros (
  objetivo_id INTEGER NOT NULL,
  dono TEXT NOT NULL,
  pct REAL NOT NULL DEFAULT 0,
  inicial REAL NOT NULL DEFAULT 0,
  inicio TEXT NOT NULL,
  PRIMARY KEY (objetivo_id, dono)
);
CREATE INDEX objetivo_membros_dono ON objetivo_membros (dono);

-- Cenários salvos do simulador
CREATE TABLE simulacoes (
  id INTEGER PRIMARY KEY,
  dono TEXT NOT NULL,
  nome TEXT NOT NULL,
  params TEXT NOT NULL,
  criado_em TEXT
);
CREATE INDEX simulacoes_dono ON simulacoes (dono);
