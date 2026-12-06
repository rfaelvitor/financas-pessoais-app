-- anotações livres nos Objetivos: reflexões e combinados pra lembrar depois
CREATE TABLE notas (
  id INTEGER PRIMARY KEY,
  dono TEXT NOT NULL,
  texto TEXT NOT NULL,
  fixada INTEGER NOT NULL DEFAULT 0,
  criada_em TEXT NOT NULL,
  alterada_em TEXT NOT NULL
);
CREATE INDEX idx_notas_dono ON notas (dono, fixada, criada_em);
