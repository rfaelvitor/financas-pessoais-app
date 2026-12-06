-- lançamento privado: fica borrado pra outra pessoa do casal mesmo quando os lançamentos estão à mostra
ALTER TABLE lancamentos ADD COLUMN privado INTEGER NOT NULL DEFAULT 0;
