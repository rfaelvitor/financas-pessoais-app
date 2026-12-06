# Teste das interações do painel: cada filtro (período, categoria, forma, barra clicada, mês clicado no gráfico)
# contra uma conta feita aqui, direto dos lançamentos, sem passar pelo calc.js do app.
# Regra: categoria, forma e barra clicada filtram só os gastos. Receita, economia, limite e investimentos ficam.
# Uso: python3 e2e/painel.py [http://127.0.0.1:8787]
import asyncio, re, sys, json, os
from playwright.async_api import async_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8787'
# no GitHub usa o Chrome que já vem na máquina
CHROME = '/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None

def reais(t):
    m = re.search(r'-?R\$\s*-?[\d.]+,\d{2}', t or '')
    if not m: return None
    return float(m.group(0).replace('R$', '').replace('\xa0', '').replace(' ', '').replace('.', '').replace(',', '.'))

def pct(t):
    m = re.search(r'(\d+)%', t or '')
    return int(m.group(1)) if m else None

# a conta "certa", no navegador, a partir dos lançamentos crus
ESPERADO = """async (f) => {
  const r = await (await fetch('/api/lancamentos?base=app')).json();
  const hoje = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const ls = r.lancamentos.filter(l => l.data && l.data <= hoje && l.data.slice(0, 4) === f.ano);
  const noPer = l => f.meses.includes(l.data.slice(0, 7));
  const gastoOk = l => (!f.cats || f.cats.includes(l.categoria)) && (!f.formas || f.formas.includes(l.forma)) && (!f.xcat || l.categoria === f.xcat);
  const c = v => Math.round(v * 100) / 100, soma = xs => c(xs.reduce((s, l) => s + Number(l.valor), 0));
  const saidas = ls.filter(l => noPer(l) && l.tipo === 'SAÍDA');
  const desp = saidas.filter(gastoOk);
  const receita = soma(ls.filter(l => noPer(l) && l.tipo === 'ENTRADA'));
  const despesas = soma(desp), fixas = soma(desp.filter(l => /fixo/i.test(l.descricao)));
  const porCat = {};
  for (const l of saidas.filter(l => (!f.cats || f.cats.includes(l.categoria)) && (!f.formas || f.formas.includes(l.forma)))) porCat[l.categoria] = c((porCat[l.categoria] || 0) + Number(l.valor));
  const ap = l => (l.categoria === 'Investimento' ? 1 : (l.categoria === 'Resgate' || l.categoria === 'Rendimentos') ? -1 : 0) * Number(l.valor);
  const aportes = c(ls.filter(noPer).reduce((s, l) => s + ap(l), 0));
  const evo = {};
  for (const l of ls.filter(l => l.tipo === 'SAÍDA' && gastoOk(l))) evo[Number(l.data.slice(5, 7))] = c((evo[Number(l.data.slice(5, 7))] || 0) + Number(l.valor));
  return { receita, despesas, fixas, variaveis: c(despesas - fixas), economia: c(receita - soma(saidas)), gastoTotal: soma(saidas),
    pctDespesa: receita ? Math.round(despesas / receita * 100) : null, porCat, aportes, evo,
    cashback: c(desp.reduce((s, l) => s + Number(l.cashback || 0), 0)) };
}"""

LER = """() => {
  const t = k => document.querySelector(`#tela-painel [data-n="${k}"]`)?.textContent || '';
  const h = k => document.querySelector(`#tela-painel [data-n="${k}"]`)?.innerHTML || '';
  const cats = {};
  for (const b of document.querySelectorAll('#n-distrib-lista [data-xcat]')) cats[b.dataset.xcat] = b.querySelector('b')?.textContent || '';
  const g = window.echarts?.getInstanceByDom(document.getElementById('ng-evolucao'));
  const op = g?.getOption();
  return { receita: t('receita'), despesas: t('despesas'), fixas: t('fixas'), variaveis: t('variaveis'), economia: t('economia'),
    pctDespesa: t('pctDespesa'), limite: t('limiteDetalhe'), aportes: t('aporteTotal'), cashback: t('cashback'), cats,
    evoMeses: op?.xAxis?.[0]?.data || [], evo: ((op?.series || []).find(s => s.name !== 'Previsão')?.data || []).map(v => (typeof v === 'object' && v ? v.value : v)) };
}"""

PONTO = """m => { const el = document.getElementById('ng-evolucao'), g = echarts.getInstanceByDom(el);
  const i = g.getOption().xAxis[0].data.findIndex(x => x === ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'][m-1]);
  const [x, y] = g.convertToPixel({ gridIndex: 0 }, [i, 0]); const r = el.getBoundingClientRect(); return [r.left + x, r.top + y - 20]; }"""

class T:
    def __init__(self, nome): self.nome, self.ok, self.falhas = nome, 0, []
    def checa(self, cond, msg):
        if cond: self.ok += 1
        else: self.falhas.append(msg)
    def perto(self, a, b, msg):
        self.checa(a is not None and b is not None and abs(a - b) < 0.011, f'{msg}: tela {a} x conta {b}')

async def conferir(pg, t, nome, f):
    await pg.wait_for_timeout(500)
    e = await pg.evaluate(ESPERADO, f)
    v = await pg.evaluate(LER)
    t.perto(reais(v['receita']), e['receita'], f'[{nome}] receita')
    t.perto(reais(v['despesas']), e['despesas'], f'[{nome}] despesas')
    t.perto(reais(v['fixas']), e['fixas'], f'[{nome}] fixas')
    t.perto(reais(v['variaveis']), e['variaveis'], f'[{nome}] variáveis')
    t.perto(reais(v['economia']), e['economia'], f'[{nome}] economia')
    t.checa(e['pctDespesa'] is None or pct(v['pctDespesa']) == e['pctDespesa'], f"[{nome}] % da despesa: tela {v['pctDespesa']} x conta {e['pctDespesa']}%")
    gasto = reais(v['limite'])
    t.perto(gasto, e['gastoTotal'], f'[{nome}] limite usa o gasto todo')
    t.perto(reais(v['aportes']), e['aportes'], f'[{nome}] investimentos do período')
    t.perto(reais(v['cashback']) if reais(v['cashback']) is not None else 0, e['cashback'], f'[{nome}] cashback')
    tela_cats = {k: reais(x) for k, x in v['cats'].items()}
    conta_cats = {k: x for k, x in e['porCat'].items() if abs(x) > 0.004}
    t.checa(set(tela_cats) == set(conta_cats), f'[{nome}] categorias da distribuição: tela {sorted(tela_cats)} x conta {sorted(conta_cats)}')
    for k in set(tela_cats) & set(conta_cats): t.perto(tela_cats[k], conta_cats[k], f'[{nome}] distribuição {k}')
    return e, v

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME) if CHROME else await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 1280, 'height': 900})
        await ctx.add_init_script("localStorage.setItem('painel-demo','1'); localStorage.setItem('painel', JSON.stringify({ui:{reduzirAnimacoes:true, abertura:'l-cofrinho-rosa'}}))")
        pg = await ctx.new_page()
        erros = []
        pg.on('pageerror', lambda e: erros.append(str(e)))
        await pg.goto(f'{BASE}/#painel'); await pg.wait_for_timeout(5000)
        t = T('painel')
        hoje = await pg.evaluate("new Date().toISOString().slice(0,10)")
        ano, mes = hoje[:4], hoje[:7]
        ant = await pg.evaluate("(()=>{const d=new Date(); d.setDate(1); d.setMonth(d.getMonth()-1); return d.toISOString().slice(0,7)})()")
        base = {'ano': ano, 'meses': [mes], 'cats': None, 'formas': None, 'xcat': None}
        e0, _ = await conferir(pg, t, 'sem filtro', base)

        # categoria: a que mais gastou no mês
        cat = max(e0['porCat'], key=e0['porCat'].get)
        await pg.evaluate("document.querySelector('[data-abrir-filtros]').click()"); await pg.wait_for_timeout(400)
        await pg.evaluate("c => [...document.querySelectorAll('#folha [data-f-chip=\"cats\"]')].find(b => b.dataset.valor === c).click()", cat)
        e1, v1 = await conferir(pg, t, f'categoria {cat}', {**base, 'cats': [cat]})
        t.checa(e1['receita'] == e0['receita'] and e1['economia'] == e0['economia'], f'[categoria] receita e economia ficam iguais')

        # forma de pagamento junto com a categoria, depois só a forma
        formas = await pg.evaluate("[...document.querySelectorAll('#folha [data-f-chip=\"formas\"]')].map(b=>b.dataset.valor)")
        usadas = await pg.evaluate("async m => { const r = await (await fetch('/api/lancamentos?base=app')).json(); const c = {}; for (const l of r.lancamentos) if (l.data.startsWith(m) && l.tipo === 'SAÍDA') c[l.forma] = (c[l.forma]||0)+1; return Object.entries(c).sort((a,b)=>b[1]-a[1]).map(x=>x[0]) }", mes)
        forma = next((x for x in usadas if x in formas), None)
        if forma:
            await pg.evaluate("c => [...document.querySelectorAll('#folha [data-f-chip=\"formas\"]')].find(b => b.dataset.valor === c).click()", forma)
            await conferir(pg, t, f'categoria + forma {forma}', {**base, 'cats': [cat], 'formas': [forma]})
            await pg.evaluate("c => [...document.querySelectorAll('#folha [data-f-chip=\"cats\"]')].find(b => b.dataset.valor === c).click()", cat)
            await conferir(pg, t, f'forma {forma}', {**base, 'formas': [forma]})
        await pg.evaluate("document.querySelector('[data-f-limpar]')?.click()"); await pg.wait_for_timeout(300)
        await pg.evaluate("document.querySelector('#folha [data-fechar-folha]')?.click()"); await pg.wait_for_timeout(400)
        await conferir(pg, t, 'limpar filtros', base)

        # barra clicada na distribuição: filtra os gastos, mas a distribuição continua mostrando todas
        await pg.evaluate("c => document.querySelector(`#n-distrib-lista [data-xcat=\"${c}\"]`).click()", cat)
        e3, v3 = await conferir(pg, t, f'barra {cat}', {**base, 'xcat': cat})
        t.checa(len(v3['cats']) == len(e0['porCat']), '[barra] distribuição continua com todas as categorias')
        await pg.evaluate("c => document.querySelector(`#n-distrib-lista [data-xcat=\"${c}\"]`).click()", cat)
        await conferir(pg, t, 'barra desmarcada', base)

        # período: mês anterior e os dois juntos
        await pg.evaluate("document.querySelector('[data-abrir-periodo]').click()"); await pg.wait_for_timeout(400)
        await pg.evaluate("m => document.querySelector(`#folha-periodo [data-p-mes=\"${m}\"]`).click()", ant)
        await conferir(pg, t, 'dois meses', {**base, 'meses': [ant, mes]})
        await pg.evaluate("m => document.querySelector(`#folha-periodo [data-p-mes=\"${m}\"]`).click()", mes)
        await conferir(pg, t, 'mês anterior', {**base, 'meses': [ant]})
        await pg.evaluate("m => document.querySelector(`#folha-periodo [data-p-mes=\"${m}\"]`).click()", mes)
        await pg.evaluate("m => document.querySelector(`#folha-periodo [data-p-mes=\"${m}\"]`).click()", ant)
        await pg.evaluate("document.querySelector('#folha-periodo [data-fechar-folha]')?.click()"); await pg.wait_for_timeout(400)
        await conferir(pg, t, 'volta pro mês atual', base)

        # clicar num mês do gráfico de despesas: vira o período
        alvo = int(ant[5:])
        await pg.evaluate("document.getElementById('ng-evolucao').scrollIntoView({block:'center'})"); await pg.wait_for_timeout(400)
        pt = await pg.evaluate(PONTO, alvo)
        await pg.mouse.click(pt[0], pt[1]); await pg.wait_for_timeout(600)
        await conferir(pg, t, 'clique no mês do gráfico', {**base, 'meses': [ant]})
        # o chip "voltar" aparece em cima e o gráfico desce: mede de novo
        pt = await pg.evaluate(PONTO, alvo)
        await pg.mouse.click(pt[0], pt[1]); await pg.wait_for_timeout(600)
        await conferir(pg, t, 'clique de novo volta', base)

        # gráfico de despesas segue categoria (todas os meses, só a categoria)
        await pg.evaluate("document.querySelector('[data-abrir-filtros]').click()"); await pg.wait_for_timeout(300)
        await pg.evaluate("c => [...document.querySelectorAll('#folha [data-f-chip=\"cats\"]')].find(b => b.dataset.valor === c).click()", cat)
        await pg.wait_for_timeout(500)
        e5 = await pg.evaluate(ESPERADO, {**base, 'cats': [cat]})
        v5 = await pg.evaluate(LER)
        nomes = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
        tela = {nomes.index(n) + 1: v for n, v in zip(v5['evoMeses'], v5['evo']) if n in nomes and v is not None}
        # o mês em andamento fica fora da linha (é o ponto solto da previsão)
        for mm, val in e5['evo'].items():
            if int(mm) == int(mes[5:]): continue
            t.perto(tela.get(int(mm)), val, f'[gráfico com categoria] mês {mm}')
        # com categoria, o gráfico de investimentos continua cheio
        ap = await pg.evaluate("(()=>{const g=echarts.getInstanceByDom(document.getElementById('ng-aportes')); return g ? g.getOption().series.flatMap(s=>s.data.map(v=>typeof v==='object'&&v?v.value:v)).filter(v=>v).length : -1})()")
        t.checa(ap > 0, f'[gráfico de investimentos com categoria] tem barras: {ap}')
        # botões de cada card: trocam o gráfico sem erro
        for seg in await pg.evaluate("[...document.querySelectorAll('#tela-painel [data-seg]')].map(b=>b.dataset.seg+'|'+b.dataset.valor)"):
            k, val = seg.split('|')
            await pg.evaluate("([k,v]) => document.querySelector(`#tela-painel [data-seg=\"${k}\"][data-valor=\"${v}\"]`).click()", [k, val]); await pg.wait_for_timeout(250)
            ativo = await pg.evaluate("([k,v]) => document.querySelector(`#tela-painel [data-seg=\"${k}\"][data-valor=\"${v}\"]`).classList.contains('ativo')", [k, val])
            t.checa(ativo, f'[botão {k}={val}] fica marcado')
        await pg.evaluate("document.querySelector('[data-f-limpar]')?.click()"); await pg.wait_for_timeout(300)

        t.checa(not erros, f'erros na página: {erros[:3]}')
        print(f'[painel] {t.ok} ok, {len(t.falhas)} falhas')
        for x in t.falhas: print('  ✗', x)
        await b.close()
        sys.exit(1 if t.falhas else 0)

asyncio.run(main())
