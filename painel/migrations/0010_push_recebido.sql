-- quando cada aparelho recebeu um aviso pela última vez (pra saber se a notificação chega nele)
ALTER TABLE push_inscricoes ADD COLUMN recebido_em TEXT;
