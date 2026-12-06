// worker temporário pro teste do cérebro do chat: o GitHub publica, chama e apaga.
// Só roda os casos fixos de casos-ia.mjs (não lê entrada nem tem banco); o caminho é um código sorteado a cada teste
import { planejar, MODELOS_CEREBRO } from '../src/automacao/cerebro.js';
import { CASOS, CONTEXTO, HOJE } from './casos-ia.mjs';

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (!u.pathname.startsWith(`/${env.CODIGO}`)) return new Response('não', { status: 404 });
    const modelo = u.searchParams.get('modelo');
    const de = Number(u.searchParams.get('de') || 0), ate = Number(u.searchParams.get('ate') || CASOS.length);
    const out = [];
    const um = async (c, k) => {
      try {
        const r = await planejar(env, c.t, { historico: c.h || [], contexto: CONTEXTO, hoje: HOJE, ...(modelo ? { modelos: [modelo] } : {}) });
        out[k] = { t: c.t, ok: !!c.ok(r.plano), plano: r.plano, modelo: r.modelo, ms: r.ms, bruto: r.bruto };
      } catch (e) { out[k] = { t: c.t, ok: false, erro: e.message }; }
    };
    // seq=1 mede o tempo de verdade (um de cada vez, como no app)
    if (u.searchParams.get('seq')) { let k = 0; for (const c of CASOS.slice(de, ate)) await um(c, k++); }
    else await Promise.all(CASOS.slice(de, ate).map(um));
    return Response.json({ padrao: MODELOS_CEREBRO[0], acertos: out.filter(x => x.ok).length, total: out.length, casos: out });
  },
};
