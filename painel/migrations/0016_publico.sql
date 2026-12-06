-- app aberto pra outras pessoas: perfil de cada conta, chaves do Meu Pluggy criptografadas e contador de uso
CREATE TABLE IF NOT EXISTS perfis (
  dono TEXT PRIMARY KEY, email TEXT, criado_em TEXT, ultimo_acesso TEXT, bloqueado INTEGER NOT NULL DEFAULT 0,
  flags TEXT, termos_em TEXT, boas_vindas_em TEXT
);
CREATE TABLE IF NOT EXISTS segredos (dono TEXT PRIMARY KEY, pluggy TEXT, atualizado_em TEXT);
CREATE TABLE IF NOT EXISTS uso (dono TEXT NOT NULL, dia TEXT NOT NULL, tipo TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (dono, dia, tipo));
-- quem já usa o app (o Rafael) não passa pelas boas-vindas
INSERT OR IGNORE INTO perfis (dono, email, criado_em, termos_em, boas_vindas_em)
  SELECT dono, email, '2026-11-24T00:00:00Z', '2026-11-28T00:00:00Z', '2026-11-28T00:00:00Z' FROM acessos WHERE dono = 'rafael';
