// separa o Client ID, o Client Secret e as conexões do texto que a pessoa copiou do Pluggy Passport
// os três têm o mesmo formato: vale o nome escrito antes de cada código e, sem nome, a ordem do passo a passo
const PEDACO = /(client[\s_-]*id)|(secret)|(conex|dispon[ií]vel na api)|([•●*]{3,})|(?<![0-9a-f-])([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?![0-9a-f-])/gi;

// soConexoes: as chaves o app já tem, então código sem nome é banco novo
export function separarChaves(texto, antes = {}, soConexoes = false) {
  const r = { client_id: antes.client_id || '', client_secret: antes.client_secret || '', itens: [...(antes.itens || [])] };
  const usados = new Set();
  let nomes = [], conexoes = soConexoes, achou = 0;
  for (const [, id, secret, conexao, escondido, codigo] of String(texto || '').matchAll(PEDACO)) {
    if (id || secret) { nomes.push(id ? 'client_id' : 'client_secret'); conexoes = false; }
    else if (conexao || escondido) { nomes = []; conexoes ||= !!conexao; }
    else {
      const c = codigo.toLowerCase();
      nomes = nomes.filter(n => !usados.has(n));
      // vale o nome mais perto; "Client ID Client Secret" lado a lado são os dois códigos seguintes, nessa ordem
      const juntos = nomes.at(-2) === 'client_id' && nomes.at(-1) === 'client_secret';
      const nome = juntos ? 'client_id' : nomes.at(-1);
      nomes = juntos ? ['client_secret'] : [];
      achou++;
      if (nome) {
        usados.add(nome);
        // quem estava no lugar tinha entrado pela ordem: pode ser um banco, então volta pra lista em vez de sumir
        const saiu = r[nome];
        r[nome] = c;
        r.itens = r.itens.filter(i => i !== c);
        if (saiu && ![r.client_id, r.client_secret, ...r.itens].includes(saiu)) r.itens.push(saiu);
      } else if ([r.client_id, r.client_secret, ...r.itens].includes(c)) continue;
      else if (!conexoes && !r.client_id) r.client_id = c;
      else if (!conexoes && !r.client_secret) r.client_secret = c;
      else r.itens.push(c);
    }
  }
  return { ...r, achou };
}
