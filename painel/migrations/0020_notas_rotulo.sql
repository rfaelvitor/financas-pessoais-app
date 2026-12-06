-- anotação com rótulo: do casal (padrão) ou de uma das pessoas. As que já existiam viram do casal
ALTER TABLE notas ADD COLUMN rotulo TEXT NOT NULL DEFAULT 'casal';
UPDATE notas SET casal = 1, rotulo = 'casal';
