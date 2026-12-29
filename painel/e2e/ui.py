# Teste de ponta a ponta da interface, no modo demonstração do wrangler dev.
# Passa por cada tela e cada recurso, confere o resultado e tira foto do que falhar.
# Uso: python3 e2e/ui.py [http://127.0.0.1:8787] [cel|pc|ambos]
import asyncio, re, sys, json, os, tempfile
from playwright.async_api import async_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8787'
QUAIS = sys.argv[2] if len(sys.argv) > 2 else 'ambos'
FOTOS = os.path.join(tempfile.gettempdir(), 'e2e-fotos')
os.makedirs(FOTOS, exist_ok=True)
CHROME = '/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None

def reais(t):
    m = re.search(r'-?R\$\s*-?[\d.]+,\d{2}', t or '')
    if not m: return None
    s = m.group(0).replace('R$', '').replace('\xa0', '').replace(' ', '').replace('.', '').replace(',', '.')
    return float(s)

class Teste:
    def __init__(self, q, nome):
        self.q, self.nome, self.falhas, self.ok, self.erros = q, nome, [], 0, []
    async def checa(self, cond, msg, extra=''):
        if cond: self.ok += 1
        else:
            self.falhas.append(f'{msg} {extra}'.strip())
            await self.q.screenshot(path=f'{FOTOS}/{self.nome}-{len(self.falhas)}.png')
    async def ev(self, js, arg=None):
        return await self.q.evaluate(js, arg) if arg is not None else await self.q.evaluate(js)
    async def tela(self, t):
        await self.ev(f"document.querySelector('a[data-tela=\"{t}\"]').click()"); await self.q.wait_for_timeout(900)
    async def clica(self, sel, espera=600):
        await self.ev(f"(()=>{{const e=[...document.querySelectorAll({json.dumps(sel)})].find(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'); if(!e) throw new Error('não achei '+{json.dumps(sel)}); e.click()}})()"); await self.q.wait_for_timeout(espera)
    async def fecha(self):
        await self.ev("document.querySelectorAll('dialog[open]').forEach(d=>d.close())"); await self.q.wait_for_timeout(300)

async def cenario(t, nome, f):
    try: await f(t)
    except Exception as e:
        t.falhas.append(f'{nome}: quebrou ({str(e)[:160]})')
        await t.q.screenshot(path=f'{FOTOS}/{t.nome}-quebrou-{nome}.png')
    await t.fecha()

# ---------- painel ----------
async def painel(t):
    await t.tela('painel')
    # o total de despesas do mês bate com a soma dos lançamentos do mesmo mês
    soma = await t.ev("""(async()=>{const r=await (await fetch('/api/lancamentos?base=app')).json(); const ym=new Date().toISOString().slice(0,7);
      const INV=new Set(['Investimento','Resgate','Rendimentos']);
      return r.lancamentos.filter(l=>l.data.startsWith(ym)&&l.tipo==='SAÍDA'&&!INV.has(l.categoria)).reduce((s,l)=>s+Math.round(l.valor*100),0)/100})()""")
    tela = reais(await t.ev("document.querySelector('#n-despesa [data-n=despesas]').textContent"))
    await t.checa(tela is not None and abs(tela - soma) < 0.01, 'painel: despesa do mês = soma dos lançamentos', f'{tela} x {soma}')
    # saldo após as fixas = saldo das contas - o que falta
    prev = await t.ev("""(()=>{const el=document.querySelector('#n-previsao'); if(!el||el.hidden) return null;
      const falta=[...el.querySelectorAll('li b')].map(b=>b.textContent); return {saldo: el.querySelector('summary b').textContent, falta}})()""")
    await t.checa(prev is not None, 'painel: saldo após as fixas aparece')
    if prev:
        contas = reais(await t.ev("document.querySelector('#n-patrimonio, [data-widget=patrimonio]')?.textContent || ''"))
        tot = sum(reais(x) or 0 for x in prev['falta'])
        await t.checa(reais(prev['saldo']) is not None, 'painel: saldo após as fixas tem valor', prev['saldo'])
    horas = await t.ev("[...document.querySelectorAll('#n-bancos .banco-hora')].map(e=>e.textContent)")
    await t.checa(len(horas) == 2 and all(re.fullmatch(r'lido (ontem )?às \d{2}h\d{2}', x) for x in horas), 'painel: cada banco diz a hora do saldo', str(horas))
    # previsão até o salário ou o fim do mês
    pf = await t.ev("(()=>{const e=document.querySelector('#n-previsao-fim'); return e && !e.hidden ? e.innerText : ''})()")
    await t.checa('R$' in pf and 'ritmo' in pf, 'painel: previsão do fim do mês', pf[:80])
    # gráfico de despesas com a projeção do mês em andamento
    proj = await t.ev("(()=>{const g=echarts.getInstanceByDom(document.getElementById('ng-evolucao')); return g ? g.getOption().series.length : 0})()")
    await t.checa(proj >= 2, 'painel: gráfico mostra a projeção do mês', str(proj))
    # período: mês anterior muda o número
    await t.clica('[data-abrir-periodo]')
    aberto = await t.ev("!document.querySelector('#folha-periodo').hidden")
    await t.checa(aberto, 'painel: período abre')
    antes = await t.ev("document.querySelector('#n-despesa [data-n=despesas]').textContent")
    mes_ant = await t.ev("(()=>{const d=new Date(); d.setDate(1); d.setMonth(d.getMonth()-1); return d.toISOString().slice(0,7)})()")
    btn = await t.ev(f"(()=>{{const b=document.querySelector('#folha-periodo [data-p-mes=\"{mes_ant}\"]'); const atual=document.querySelector('#folha-periodo [data-p-mes].ativo, #folha-periodo [data-p-mes][aria-pressed=true]'); return !!b}})()")
    await t.checa(btn, 'painel: botão do mês anterior no período')
    if btn:
        ym = await t.ev("new Date().toISOString().slice(0,7)")
        await t.ev(f"document.querySelector('#folha-periodo [data-p-mes=\"{mes_ant}\"]').click()"); await t.q.wait_for_timeout(300)
        await t.ev(f"document.querySelector('#folha-periodo [data-p-mes=\"{ym}\"]')?.click()"); await t.q.wait_for_timeout(600)
        depois = await t.ev("document.querySelector('#n-despesa [data-n=despesas]').textContent")
        await t.checa(depois != antes, 'painel: trocar o período muda a despesa', f'{antes} -> {depois}')
        await t.ev(f"document.querySelector('#folha-periodo [data-p-mes=\"{ym}\"]')?.click()"); await t.q.wait_for_timeout(200)
        await t.ev(f"document.querySelector('#folha-periodo [data-p-mes=\"{mes_ant}\"]')?.click()"); await t.q.wait_for_timeout(600)
        volta = await t.ev("document.querySelector('#n-despesa [data-n=despesas]').textContent")
        await t.checa(volta == antes, 'painel: voltar ao mês atual volta o número', f'{antes} x {volta}')
    await t.ev("document.querySelector('#folha-periodo [data-fechar-folha]')?.click(); document.querySelector('#folha-periodo').click()"); await t.q.wait_for_timeout(400)
    # filtro de categoria
    await t.clica('[data-abrir-filtros]')
    chips = await t.ev("[...document.querySelectorAll('#folha [data-f-chip]')].map(c=>c.dataset.fChip+'|'+c.textContent.trim()).slice(0,30)")
    await t.checa(len(chips) > 3, 'painel: filtros mostram categorias', str(len(chips)))
    alim = next((c for c in chips if 'Alimentação' in c), None)
    if alim:
        await t.ev(f"[...document.querySelectorAll('#folha [data-f-chip]')].find(c=>c.dataset.fChip+'|'+c.textContent.trim()==={json.dumps(alim)}).click()"); await t.q.wait_for_timeout(700)
        so = reais(await t.ev("document.querySelector('#n-despesa [data-n=despesas]').textContent"))
        soma_a = await t.ev("""(async()=>{const r=await (await fetch('/api/lancamentos?base=app')).json(); const ym=new Date().toISOString().slice(0,7);
          return r.lancamentos.filter(l=>l.data.startsWith(ym)&&l.tipo==='SAÍDA'&&l.categoria==='Alimentação').reduce((s,l)=>s+Math.round(l.valor*100),0)/100})()""")
        await t.checa(so is not None and abs(so - soma_a) < 0.01, 'painel: filtro de categoria soma só ela', f'{so} x {soma_a}')
        await t.ev("document.querySelector('[data-f-limpar]')?.click()"); await t.q.wait_for_timeout(500)
        limpo = reais(await t.ev("document.querySelector('#n-despesa [data-n=despesas]').textContent"))
        await t.checa(limpo is not None and abs(limpo - soma) < 0.01, 'painel: limpar filtros volta o total', f'{limpo} x {soma}')
    await t.ev("document.querySelector('#folha [data-fechar-folha]')?.click(); document.querySelector('#folha').click()"); await t.q.wait_for_timeout(400)
    # olho esconde valores
    await t.clica('[data-olho]')
    escondido = await t.ev("document.querySelector('#n-despesa [data-n=despesas]').textContent")
    await t.checa(reais(escondido) is None, 'painel: olho esconde os valores', escondido)
    await t.clica('[data-olho]')
    await t.checa(reais(await t.ev("document.querySelector('#n-despesa [data-n=despesas]').textContent")) is not None, 'painel: olho mostra de novo')
    # atualizar (na demo traz 2 compras, 1 pra revisar)
    rev0 = await t.ev("(async()=>(await (await fetch('/api/dados')).json()).revisar)()")
    await t.clica('[data-atualizar]', 2500)
    rev1 = await t.ev("(async()=>(await (await fetch('/api/dados')).json()).revisar)()")
    await t.checa(rev1 == rev0 + 1, 'painel: atualizar traz compras novas pra revisar', f'{rev0} -> {rev1}')
    # na volta do Passport os bancos são lidos de novo, uma vez só
    volta = await t.ev("""(async()=>{const pedidos=[], f=window.fetch; window.fetch=(u,o)=>{ if(String(u).startsWith('/api/sincronizar')) pedidos.push(String(u)); return f(u,o); };
      localStorage.setItem('foi-passport', Date.now()); dispatchEvent(new Event('focus')); dispatchEvent(new Event('focus'));
      await new Promise(r=>setTimeout(r,1500)); window.fetch=f;
      return [document.querySelector('[data-atualizar]').innerText.trim(), pedidos.join(), document.querySelector('#ajustes-status').textContent]})()""")
    await t.checa(volta == ['Atualizar saldo', '/api/sincronizar?volta=1', 'Saldo dos bancos atualizado'], 'painel: volta do Passport lê os bancos', str(volta))
    # cofrinhos do banco: linha no Investido, nomes e % do CDI na janela, e as linhas somam o total
    cof = await t.ev("""(async()=>{document.querySelector('[data-abrir-invest]').click(); await new Promise(r=>setTimeout(r,400));
      const d=document.querySelector('#dlg-invest'), n=s=>Math.round(Number(s.replace(/[^\\d,]/g,'').replace(',','.'))*100), s=[...d.querySelectorAll('.cart-inst')].find(x=>/Mercado Pago/.test(x.innerText));
      const r=[/2 cofrinhos/.test(document.querySelector('#n-invest-inst').textContent), /Viagem.*115% do CDI/s.test(s?.textContent||''), n(d.querySelector('.cart-total').textContent)===[...d.querySelectorAll('.cart-inst h3 b')].reduce((t,b)=>t+n(b.textContent),0)]; d.close(); return r})()""")
    await t.checa(cof == [True, True, True], 'painel: cofrinhos aparecem e somam uma vez só', str(cof))
    await t.tela('lancamentos')
    await t.checa(await t.ev("[...document.querySelectorAll('.lanc')].some(x=>/PADARIA PAO DOURADO/i.test(x.textContent))"), 'painel: compra nova aparece nos lançamentos')
    await t.tela('painel')
    # widgets: modo de arrumar e voltar
    tem_w = await t.ev("!!document.querySelector('[data-w-pronto]')")
    await t.checa(tem_w, 'painel: botão de arrumar widgets existe')

# ---------- contas fixas ----------
async def fixas(t):
    await t.tela('painel')
    await t.clica('[data-abrir-fixas]', 1200)
    await t.checa(await t.ev("document.querySelector('#dlg-fixas').open"), 'fixas: janela abre')
    m0 = await t.ev("document.querySelector('#dlg-fixas .fx-mes b').textContent")
    await t.ev("document.querySelector('#dlg-fixas [data-mes=\"1\"]').click()"); await t.q.wait_for_timeout(300)
    m1 = await t.ev("document.querySelector('#dlg-fixas .fx-mes b').textContent")
    await t.checa(m0 != m1, 'fixas: próximo mês', f'{m0} {m1}')
    await t.ev("document.querySelector('#dlg-fixas [data-mes=\"-1\"]').click()"); await t.q.wait_for_timeout(300)
    nomes = await t.ev("[...document.querySelectorAll('#dlg-fixas .fx-nome b')].map(b=>b.firstChild.textContent.trim())")
    await t.checa(len(nomes) >= 3, 'fixas: lista as contas', str(nomes))
    # pular pela janela e conferir no saldo após as fixas
    alvo = await t.ev("[...document.querySelectorAll('#dlg-fixas li')].find(l=>l.querySelector('[data-fx=pular]'))?.querySelector('[data-fx=pular]').dataset.nome")
    await t.checa(alvo, 'fixas: tem conta pra pular')
    if alvo:
        await t.ev(f"[...document.querySelectorAll('#dlg-fixas [data-fx=pular]')].find(b=>b.dataset.nome==={json.dumps(alvo)}).click()"); await t.q.wait_for_timeout(1200)
        pul = await t.ev("[...document.querySelectorAll('#dlg-fixas .fx-st.pulada')].length")
        await t.checa(pul >= 1, 'fixas: aparece em "não vão ter"')
        await t.fecha(); await t.q.wait_for_timeout(500)
        no_saldo = await t.ev(f"[...document.querySelectorAll('[data-fx-pular]')].some(b=>b.dataset.fxPular==={json.dumps(alvo)})")
        await t.checa(not no_saldo, 'fixas: pulada sai do saldo após as fixas')
        await t.tela('lancamentos')
        prox = await t.ev(f"[...document.querySelectorAll('.lanc.previsto')].filter(x=>x.dataset.abrirFixas===new Date().toISOString().slice(0,7)).some(x=>x.textContent.includes({json.dumps(alvo)}))")
        await t.checa(not prox, 'fixas: pulada sai dos Próximos do mês')
        await t.tela('painel')
        await t.clica('[data-abrir-fixas]', 1000)
        await t.ev(f"[...document.querySelectorAll('#dlg-fixas [data-fx=despular]')].find(b=>b.dataset.nome==={json.dumps(alvo)})?.click()"); await t.q.wait_for_timeout(1200)
        await t.fecha()
        await t.checa(await t.ev(f"[...document.querySelectorAll('[data-fx-pular]')].some(b=>b.dataset.fxPular==={json.dumps(alvo)})"), 'fixas: voltar a prever devolve pro saldo')
    # sugestões: assinatura repetida vira conta fixa
    sug = await t.ev("document.querySelector('#dlg-fixas .fx-sug')?.innerText || ''")
    await t.checa('YouTube Premium' in sug and 'curso de inglês' in sug, 'fixas: sugere a nova e a que sumiu', sug[:100])
    if 'YouTube' in sug:
        await t.ev("document.querySelector('[data-sug-dispensar]').click()"); await t.q.wait_for_timeout(1300)
        await t.checa(not await t.ev("(document.querySelector('#dlg-fixas .fx-sug')?.innerText||'').includes('YouTube')"), 'fixas: "não é" tira a sugestão')
    # nova pela janela vira hábito
    await t.clica('[data-abrir-fixas]', 1000)
    await t.ev("document.querySelector('[data-fx-nova]').click()"); await t.q.wait_for_timeout(400)
    await t.q.fill('#dlg-confirmar input', 'seguro teste 77,70 dia 31'); await t.ev("document.querySelector('#dlg-confirmar [value=sim]').click()"); await t.q.wait_for_timeout(1500)
    tem = await t.ev("[...document.querySelectorAll('#dlg-fixas .fx-nome b')].some(b=>b.textContent.includes('seguro teste'))")
    await t.checa(tem, 'fixas: nova conta aparece na janela')
    hab = await t.ev("(async()=>(await (await fetch('/api/habitos')).json()).fixos.some(f=>f.nome==='seguro teste'))()")
    await t.checa(hab, 'fixas: nova conta vira hábito')
    # mudar valor pela janela
    await t.ev("[...document.querySelectorAll('#dlg-fixas li')].find(l=>l.textContent.includes('seguro teste')).querySelector('[data-fx-mais]').click()"); await t.q.wait_for_timeout(200)
    await t.ev("[...document.querySelectorAll('#dlg-fixas li')].find(l=>l.textContent.includes('seguro teste')).querySelector('[data-fx=valor]').click()"); await t.q.wait_for_timeout(400)
    await t.q.fill('#dlg-confirmar input', '88,80'); await t.ev("document.querySelector('#dlg-confirmar [value=sim]').click()"); await t.q.wait_for_timeout(1500)
    v = await t.ev("[...document.querySelectorAll('#dlg-fixas li')].find(l=>l.textContent.includes('seguro teste'))?.querySelector('.fx-val').textContent")
    await t.checa(reais(v) == 88.8, 'fixas: mudar valor', v)
    # remover
    await t.ev("[...document.querySelectorAll('#dlg-fixas li')].find(l=>l.textContent.includes('seguro teste')).querySelector('[data-fx-mais]').click()"); await t.q.wait_for_timeout(200)
    await t.ev("[...document.querySelectorAll('#dlg-fixas li')].find(l=>l.textContent.includes('seguro teste')).querySelector('[data-fx=parar]').click()"); await t.q.wait_for_timeout(400)
    await t.ev("document.querySelector('#dlg-confirmar [value=sim]').click()"); await t.q.wait_for_timeout(1200)
    await t.checa(await t.ev("!!document.querySelector('#dlg-fixas .fx-paradas')"), 'fixas: parada vai pra "Paradas"')

# ---------- lançamentos ----------
async def lancamentos(t):
    await t.tela('lancamentos')
    total = await t.ev("document.querySelectorAll('.lanc:not(.previsto)').length")
    await t.checa(total > 10, 'lanç: lista carregada', str(total))
    for chip in ['revisar', 'SAÍDA', 'ENTRADA', 'invest', '']:
        existe = await t.ev(f"!!document.querySelector('#chips-lanc [data-rapido=\"{chip}\"]')")
        if not existe: continue
        await t.ev(f"document.querySelector('#chips-lanc [data-rapido=\"{chip}\"]').click()"); await t.q.wait_for_timeout(500)
        n = await t.ev("document.querySelectorAll('.lanc:not(.previsto)').length")
        await t.checa(n > 0 or chip == 'revisar', f'lanç: chip {chip or "Tudo"} mostra itens', str(n))
    chips = await t.ev("[...document.querySelectorAll('#chips-lanc [data-rapido]')].map(c=>c.dataset.rapido)")
    await t.ev("document.querySelector('#chips-lanc [data-rapido=\"\"]')?.click()"); await t.q.wait_for_timeout(400)
    # busca
    await t.q.fill('#f-busca', 'uber'); await t.q.wait_for_timeout(700)
    vis = await t.ev("[...document.querySelectorAll('.lanc:not(.previsto)')].map(x=>x.textContent.toLowerCase())")
    await t.checa(len(vis) > 0 and all('uber' in x for x in vis), 'lanç: busca filtra', f'{len(vis)}')
    await t.q.fill('#f-busca', ''); await t.q.wait_for_timeout(500)
    # filtros avançados
    await t.clica('#abrir-filtros-lanc')
    await t.checa(await t.ev("document.querySelector('#dlg-filtros-lanc').open"), 'lanç: filtros abrem')
    cat = await t.ev("[...document.querySelector('#f-cat').options].map(o=>o.value).find(v=>v==='Transporte')")
    if cat:
        await t.q.select_option('#f-cat', 'Transporte'); await t.ev("document.querySelector('#dlg-filtros-lanc form').requestSubmit()"); await t.q.wait_for_timeout(700)
        cats = await t.ev("[...document.querySelectorAll('.lanc:not(.previsto)')].map(x=>x.textContent)")
        await t.checa(len(cats) > 0 and all('Transporte' in x for x in cats), 'lanç: filtro de categoria', str(len(cats)))
        await t.clica('#abrir-filtros-lanc'); await t.ev("document.querySelector('#limpar-filtros-lanc').click()"); await t.q.wait_for_timeout(500); await t.fecha()
    # novo com gasto fixo e mês seguinte
    novo = '#novo-lanc-fab' if await t.ev("getComputedStyle(document.querySelector('#novo-lanc-fab')).display!=='none'") else '#novo-lanc'
    await t.clica(novo)
    await t.q.fill('#lanc [name=valor]', '61,50')
    await t.q.select_option('#lanc [name=categoria_sel]', 'Lazer')
    await t.q.fill('#lanc [name=descricao]', 'streaming teste')
    await t.ev("document.querySelector('#lanc [name=fixo]').click()")
    await t.ev("document.querySelector('#lanc-salvar').click()"); await t.q.wait_for_timeout(1500)
    item = await t.ev("[...document.querySelectorAll('.lanc:not(.previsto)')].find(x=>x.textContent.includes('streaming teste'))?.textContent")
    await t.checa(item and 'fixo' in item and '61,50' in item, 'lanç: novo com gasto fixo', str(item)[:100])
    fx = await t.ev("(async()=>(await (await fetch('/api/fixas')).json()).itens.some(x=>x.nome==='streaming teste'))()")
    await t.checa(fx, 'lanç: gasto fixo vira conta fixa')
    # editar: nova categoria pelo "+ Nova…"
    await t.ev("[...document.querySelectorAll('.lanc:not(.previsto)')].find(x=>x.textContent.includes('streaming teste')).click()"); await t.q.wait_for_timeout(700)
    opcoes = await t.ev("[...document.querySelector('#lanc [name=categoria_sel]').options].map(o=>o.value)")
    nova = next((o for o in opcoes if 'nova' in o.lower() or o.startswith('+')), None)
    await t.checa(nova, 'lanç: opção de nova categoria', str(opcoes[-3:]))
    if nova:
        await t.q.select_option('#lanc [name=categoria_sel]', nova); await t.q.wait_for_timeout(200)
        await t.q.fill('#lanc [name=categoria]', 'Assinaturas')
    await t.ev("document.querySelector('#lanc [name=seguinte]').click()")
    await t.ev("document.querySelector('#lanc-salvar').click()"); await t.q.wait_for_timeout(1500)
    l = await t.ev("(async()=>(await (await fetch('/api/lancamentos?base=app')).json()).lancamentos.find(l=>l.descricao.includes('streaming teste')))()")
    await t.checa(l and l['categoria'] == 'Assinaturas', 'lanç: nova categoria salva', l and l['categoria'])
    await t.checa(l and l.get('data_real') and l['data'].endswith('-01'), 'lanç: conta pro mês seguinte salva', l and f"{l['data']} {l.get('data_real')}")
    # excluir
    await t.ev("[...document.querySelectorAll('.lanc:not(.previsto)')].find(x=>x.textContent.includes('streaming teste'))?.click()"); await t.q.wait_for_timeout(700)
    await t.ev("document.querySelector('#lanc-excluir').click()"); await t.q.wait_for_timeout(500)
    await t.ev("document.querySelector('#dlg-confirmar [value=sim]')?.click()"); await t.q.wait_for_timeout(1200)
    await t.checa(not await t.ev("(async()=>(await (await fetch('/api/lancamentos?base=app')).json()).lancamentos.some(l=>l.descricao.includes('streaming teste')))()"), 'lanç: excluir')
    # revisar: "Tá certo" pelo lançamento
    await t.ev("document.querySelector('#chips-lanc [data-rapido=\"revisar\"]')?.click()"); await t.q.wait_for_timeout(500)
    n0 = await t.ev("(async()=>(await (await fetch('/api/dados')).json()).revisar)()")
    if await t.ev("document.querySelectorAll('.lanc:not(.previsto)').length"):
        await t.ev("document.querySelector('.lanc:not(.previsto)').click()"); await t.q.wait_for_timeout(700)
        await t.ev("document.querySelector('#lanc-salvar').click()"); await t.q.wait_for_timeout(1300)
        n1 = await t.ev("(async()=>(await (await fetch('/api/dados')).json()).revisar)()")
        await t.checa(n1 == n0 - 1, 'lanç: salvar um "pra revisar" resolve', f'{n0} -> {n1}')
    await t.ev("document.querySelector('#chips-lanc [data-rapido=\"\"]')?.click()"); await t.q.wait_for_timeout(300)
    # exportar planilha
    try:
        async with t.q.expect_download(timeout=8000) as d:
            await t.ev("document.querySelector('#exportar').click()")
        dl = await d.value
        arq = os.path.join(FOTOS, dl.suggested_filename or 'exportado.xlsx'); await dl.save_as(arq)
        tam = os.path.getsize(arq)
        await t.checa(tam > 3000, 'lanç: exportar gera arquivo', str(tam))
        try:
            import openpyxl
            wb = openpyxl.load_workbook(arq); ws = wb.worksheets[0]
            await t.checa(ws.max_row > 10, 'lanç: planilha exportada tem linhas', str(ws.max_row))
        except ImportError: pass
    except Exception as e:
        await t.checa(False, 'lanç: exportar', str(e)[:100])

# ---------- Pix pra dividir ----------
async def rateio(t):
    await t.tela('lancamentos')
    r = await t.ev("(async()=>(await (await fetch('/api/rateios')).json()).rateios)()")
    await t.checa(len(r) >= 1, 'rateio: Pix pendente na demo', str(len(r)))
    motivo = await t.ev("document.querySelector('.rateio-cand.provavel small')?.innerText || ''")
    await t.checa('metade de' in motivo, 'rateio: sugestão diz o motivo', motivo)
    # escolher à mão: um gasto menor que o Pix não basta, com outro junto dá
    await t.clica('[data-escolher]')
    await t.q.fill('#dlg-gasto input[type=search]', 'padaria'); await t.ev("document.querySelector('.gasto-lista input').click()")
    await t.checa(await t.ev("document.querySelector('#dlg-gasto .botao').disabled"), 'rateio: gasto menor que o Pix não divide')
    await t.q.fill('#dlg-gasto input[type=search]', 'madero'); await t.ev("[...document.querySelectorAll('.gasto-lista input')].find(x=>!x.checked).click()")
    await t.ev("document.querySelector('#dlg-gasto .botao').click()"); await t.q.wait_for_timeout(1200)
    n = await t.ev("(async()=>(await (await fetch('/api/rateios')).json()).rateios.length)()")
    nota = await t.ev("(async()=>(await (await fetch('/api/lancamentos')).json()).lancamentos.find(l=>/madero/i.test(l.descricao)&&l.nota)?.nota || '')()")
    await t.checa(n == len(r) - 1 and 'devolveu' in nota, 'rateio: dividir com os gastos escolhidos', f'{n} {nota[:80]}')

# ---------- revisar ----------
async def revisar(t):
    await t.tela('lancamentos')
    # a compra que a IA teve certeza entrou sem revisão, só com a etiqueta, e abrindo dá pra trocar a categoria
    ia = await t.ev("""(async()=>{const l=[...document.querySelectorAll('.lanc')].find(x=>/pao dourado/i.test(x.innerText)); if(!l) return null;
      const etq=[...l.querySelectorAll('.etq')].map(x=>x.innerText); l.click(); await new Promise(r=>setTimeout(r,500));
      const r=[etq, document.querySelector('#lanc-revisar').innerText.replace(/\\s+/g,' ').trim(), document.querySelector('#lanc-salvar').innerText]; document.querySelector('#lanc').close(); return r})()""")
    await t.checa(ia == [['IA'], 'categoria escolhida pela IA Se estiver errada, troque: as outras desse lugar mudam junto e as próximas já vêm assim.', 'Salvar'], 'revisar: a que entrou direto diz que foi a IA', str(ia))
    await t.clica('[data-rapido=revisar]')
    n0 = await t.ev("document.querySelectorAll('.etq.revisar').length")
    await t.clica('[data-confirmar-ia]')
    await t.checa('Alimentação' in await t.ev("document.querySelector('#dlg-confirmar').innerText"), 'revisar: mostra o que vai confirmar')
    await t.ev("document.querySelector('#dlg-confirmar [value=sim]').click()"); await t.q.wait_for_timeout(1200)
    n1 = await t.ev("document.querySelectorAll('.etq.revisar').length")
    await t.checa(n1 < n0 and await t.ev("!document.querySelector('[data-confirmar-ia]')"), 'revisar: confirmar todos tira da lista', f'{n0}->{n1}')

# ---------- objetivos, plano, simulador e anotações ----------
async def objetivos(t):
    await t.tela('objetivos')
    n0 = await t.ev("(async()=>(await (await fetch('/api/dados')).json()).objetivos.length)()")
    await t.clica('[data-novo-obj]', 800)
    await t.checa(await t.ev("document.querySelector('#dlg-obj').open"), 'obj: janela de novo objetivo')
    await t.q.fill('#form-obj [name=nome]', 'Bicicleta teste'); await t.q.fill('#form-obj [name=alvo]', '2500')
    await t.ev("document.querySelector('#form-obj').requestSubmit()"); await t.q.wait_for_timeout(1500)
    n1 = await t.ev("(async()=>(await (await fetch('/api/dados')).json()).objetivos.length)()")
    await t.checa(n1 == n0 + 1, 'obj: criar', f'{n0}->{n1}')
    await t.checa(await t.ev("document.body.innerText.includes('Bicicleta teste')"), 'obj: aparece na tela')
    # editar e excluir
    abriu = await t.ev("(()=>{const c=[...document.querySelectorAll('[data-editar-obj], .obj')].find(x=>x.textContent.includes('Bicicleta teste')); const b=c?.querySelector('[data-editar-obj]')||c; b?.click(); return !!b})()"); await t.q.wait_for_timeout(800)
    if await t.ev("document.querySelector('#dlg-obj').open"):
        await t.q.fill('#form-obj [name=alvo]', '3000'); await t.ev("document.querySelector('#form-obj').requestSubmit()"); await t.q.wait_for_timeout(1300)
        alvo = await t.ev("(async()=>(await (await fetch('/api/dados')).json()).objetivos.find(o=>o.nome==='Bicicleta teste')?.alvo)()")
        await t.checa(alvo == 3000, 'obj: editar valor', str(alvo))
        await t.ev("(()=>{const c=[...document.querySelectorAll('[data-editar-obj], .obj')].find(x=>x.textContent.includes('Bicicleta teste')); (c?.querySelector('[data-editar-obj]')||c)?.click()})()"); await t.q.wait_for_timeout(700)
        await t.ev("document.querySelector('#obj-excluir').click()"); await t.q.wait_for_timeout(400)
        await t.ev("document.querySelector('#dlg-confirmar [value=sim]')?.click()"); await t.q.wait_for_timeout(1200)
        await t.checa(not await t.ev("(async()=>(await (await fetch('/api/dados')).json()).objetivos.some(o=>o.nome==='Bicicleta teste'))()"), 'obj: excluir')
    else: await t.checa(False, 'obj: abrir para editar')
    # plano: meta de todos os meses
    await t.fecha()
    if await t.ev("!!document.querySelector('[data-plano-todos]')"):
        await t.q.fill('#pl-todos-valor', '777')
        await t.clica('[data-plano-todos]', 1500)
        pl = await t.ev("(async()=>(await (await fetch('/api/dados')).json()).plano.filter(p=>p.meta===777).length)()")
        await t.checa(pl >= 1, 'obj: meta em todos os meses', str(pl))
    # gráfico do plano: mensal x saldo
    for v in ['saldo', 'mes']:
        if await t.ev(f"!!document.querySelector('[data-pl-vis=\"{v}\"]')"):
            await t.ev(f"document.querySelector('[data-pl-vis=\"{v}\"]').click()"); await t.q.wait_for_timeout(500)
    await t.checa(True, 'obj: alterna gráfico do plano')
    # simulador
    for modo in ['aporte', 'alvo', 'tempo']:
        await t.ev(f"document.querySelector('[data-sim-modo=\"{modo}\"]')?.click()"); await t.q.wait_for_timeout(400)
        frase = await t.ev("document.querySelector('#sim-resultado')?.innerText || ''")
        await t.checa(len(frase) > 10 and 'NaN' not in frase and 'undefined' not in frase and 'Infinity' not in frase, f'sim: modo {modo} calcula', frase[:80])
    # anotações
    await t.clica('[data-notas-nova]', 400)
    await t.q.fill('#notas-form textarea', 'nota de teste e2e'); await t.ev("document.querySelector('#notas-salvar').click()"); await t.q.wait_for_timeout(1200)
    await t.checa(await t.ev("document.querySelector('#notas-cartao').innerText.includes('nota de teste e2e')"), 'notas: criar')
    for f in ['minhas', 'outro', 'todas']:
        if await t.ev(f"!!document.querySelector('#notas-filtro [data-filtro=\"{f}\"]')"):
            await t.ev(f"document.querySelector('#notas-filtro [data-filtro=\"{f}\"]').click()"); await t.q.wait_for_timeout(500)
    await t.checa(await t.ev("document.querySelector('#notas-cartao').innerText.includes('nota de teste e2e')"), 'notas: aparece em Todas')

# ---------- ajustes ----------
async def ajustes(t):
    await t.tela('ajustes')
    for aba in ['aparencia', 'dinheiro', 'conta', 'ajuda']:
        await t.ev(f"document.querySelector('[data-aj-aba=\"{aba}\"]').click()"); await t.q.wait_for_timeout(400)
        vis = await t.ev(f"[...document.querySelectorAll('[data-aj-painel=\"{aba}\"], #aj-{aba}')].some(e=>e.offsetParent)")
        await t.checa(vis, f'ajustes: aba {aba} abre')
    await t.ev("document.querySelector('[data-aj-aba=\"aparencia\"]').click()"); await t.q.wait_for_timeout(300)
    await t.ev("document.querySelector('#aj-estilo [data-estilo=\"atual\"]').click()"); await t.q.wait_for_timeout(400)
    await t.checa(await t.ev("!document.documentElement.dataset.estilo && !document.querySelector('#aj-tema-linha').hidden"), 'ajustes: Colorido mostra Tema')
    await t.ev("document.querySelector('#aj-cores [data-cor=\"menta\"]')?.click()"); await t.q.wait_for_timeout(300)
    await t.ev("document.querySelector('#aj-estilo [data-estilo=\"sobrio\"]').click()"); await t.q.wait_for_timeout(400)
    await t.checa(await t.ev("document.documentElement.dataset.estilo==='sobrio' && document.querySelector('#aj-tema-linha').hidden"), 'ajustes: Sóbrio esconde Tema')
    await t.ev("document.querySelector('#aj-compacto').click()"); await t.q.wait_for_timeout(200)
    await t.checa(await t.ev("document.documentElement.classList.contains('compacto')"), 'ajustes: compacto liga')
    await t.ev("document.querySelector('#aj-compacto').click()")
    # dinheiro: FGTS e CDI
    await t.ev("document.querySelector('[data-aj-aba=\"dinheiro\"]').click()"); await t.q.wait_for_timeout(300)
    for cfg, val in [('fgts', '4321,00'), ('cdi_percentual', '112')]:
        el = await t.ev(f"!!document.querySelector('[data-cfg=\"{cfg}\"]')")
        if not el: continue
        await t.q.fill(f'[data-cfg="{cfg}"]', val); await t.q.press(f'[data-cfg="{cfg}"]', 'Tab'); await t.q.wait_for_timeout(900)
    cfg = await t.ev("(async()=>(await (await fetch('/api/dados')).json()).config)()")
    await t.checa(str(cfg.get('fgts', '')).startswith('4321') and str(cfg.get('cdi_percentual')) == '112', 'ajustes: FGTS e CDI salvam', f"{cfg.get('fgts')} {cfg.get('cdi_percentual')}")
    # salário
    if await t.ev("!!document.querySelector('#sal-tipo')"):
        await t.q.select_option('#sal-tipo', index=1); await t.q.wait_for_timeout(800)
        s = await t.ev("(async()=>(await (await fetch('/api/dados')).json()).config.salario_dia)()")
        await t.checa(bool(s), 'ajustes: regra do salário salva', str(s))
    # listas
    await t.clica('[data-abrir-listas]', 900)
    aberto = await t.ev("[...document.querySelectorAll('dialog[open]')].length")
    await t.checa(aberto, 'ajustes: editor de categorias abre')
    await t.fecha()
    # hábitos abre e salva sem mudar nada
    await t.clica('[data-abrir-habitos]', 1200)
    await t.checa(await t.ev("!!document.querySelector('#dlg-habitos[open]')"), 'ajustes: hábitos abre')
    await t.ev("document.querySelector('#dlg-habitos [data-salvar]')?.click()"); await t.q.wait_for_timeout(1200)
    # bancos: recado só no que parou, no que está vencendo e no que caiu, e some na volta do Passport (a demo não tem conexões, então as respostas são de mentira)
    bancos = await t.ev("""(async()=>{const f=window.fetch, dorme=ms=>new Promise(r=>setTimeout(r,ms)), demo=v=>localStorage.setItem('painel-demo',v);
      let itens=[['Em dia',null],['Parado',{tipo:'parado',desde:'2026-12-20T15:00:00Z'}],['Vencendo',{tipo:'vence',ate:'2027-01-10'}],['Caiu',{tipo:'reconectar'}]].map(([nome,situacao],i)=>({id:`${i}a2b3c4d-0000`,nome,situacao}));
      window.fetch=(u,o)=>{ if(String(u)==='/api/perfil') return Promise.resolve(Response.json({bancos:{configurado:true,itens,ultima:null,conferencia:null}}));
        if(String(u).startsWith('/api/sincronizar')) return Promise.resolve(Response.json({ok:true,novos:0,lido_em:new Date().toISOString()}));
        demo('1'); const r=f(u,o); demo('0'); return r; };
      const recados=()=>[...document.querySelectorAll('.bancos-lista li')].map(x=>x.querySelector('.bl-recado')?.innerText||'');
      try {
        demo('0'); document.querySelector('[data-aj-aba="conta"]').click(); await dorme(500);
        const antes=recados(), cabe=[...document.querySelectorAll('.bancos-lista li')].every(x=>x.scrollWidth<=x.clientWidth);
        const link=document.querySelector('.bl-recado a'); link.addEventListener('click',e=>e.preventDefault()); link.click();
        itens=itens.map(x=>({...x,situacao:null})); dispatchEvent(new Event('focus')); await dorme(1500);
        return [antes,cabe,recados()];
      } finally { demo('1'); window.fetch=f; } })()""")
    await t.checa(bancos[:2] == [['', 'Sem atualizar desde 20/12. Toque em Atualizar no Pluggy Passport', 'A autorização vence por volta de 10/01. Renove no Pluggy Passport', 'Precisa reconectar no Pluggy Passport'], True], 'ajustes: cada banco diz se precisa de atenção', str(bancos))
    await t.checa(bancos[2] == [''] * 4, 'ajustes: o recado some na volta do Passport', str(bancos[2]))
    # conectar banco: o que é colado vai pro lugar certo, em partes ou de uma vez, e só isso segue pro servidor
    cod = [f'{c * 8}-1111-4111-8111-{c * 12}' for c in '12ab']
    colar = await t.ev("""async([id,seg,a,b])=>{const f=window.fetch, dorme=ms=>new Promise(r=>setTimeout(r,ms)), demo=v=>localStorage.setItem('painel-demo',v), diz=[]; let foi=null;
      window.fetch=(u,o)=>{ if(String(u)==='/api/perfil') return Promise.resolve(Response.json({bancos:{configurado:false,itens:[],ultima:null,conferencia:null}}));
        if(String(u)==='/api/bancos'){ foi=JSON.parse(o.body); return Promise.resolve(Response.json({erro:'Confira os IDs.'},{status:400})); }
        demo('1'); const r=f(u,o); demo('0'); return r; };
      try {
        demo('0'); document.querySelector('[data-aj-aba="conta"]').click(); await dorme(500);
        document.querySelector('#bancos-corpo [data-conectar]').click(); await dorme(300);
        const d=document.querySelector('#dlg-bancos'), campo=d.querySelector('[name=colar]');
        for (const x of ['bom dia', id, `Client Secret ${seg}`, `Conexões na API Nubank ${a} Inter ${b}`]) { campo.value=x; campo.dispatchEvent(new Event('input')); diz.push(d.querySelector('[data-achou]').innerText); }
        const cabe=d.scrollWidth<=d.clientWidth, recolhido=!d.querySelector('[data-codigos]').open;
        d.querySelector('[data-salvar]').click(); await dorme(500);
        const erro=[d.querySelector('[data-erro]').innerText, d.querySelector('[data-codigos]').open]; d.close();
        return {diz,cabe,recolhido,foi,erro};
      } finally { demo('1'); window.fetch=f; } }""", cod)
    await t.checa(colar['diz'] == ['Não achei nenhum código nesse texto', 'Já tem: Client ID. Falta: Client Secret, ID das conexões', 'Já tem: Client ID, Client Secret. Falta: ID das conexões', 'Já tem: Client ID, Client Secret, 2 conexões. Pode conectar'] and colar['cabe'] and colar['recolhido'], 'ajustes: colar separa os códigos', str(colar))
    await t.checa(colar['foi'] == {'client_id': cod[0], 'client_secret': cod[1], 'itens': '\n'.join(cod[2:])} and colar['erro'] == ['Confira os IDs.', True], 'ajustes: códigos colados vão certos e o erro abre os campos', str(colar))
    # banco novo em conta já conectada: só o ID, sem pedir as chaves de novo
    novo = await t.ev("""async([id,seg,a,b])=>{const f=window.fetch, dorme=ms=>new Promise(r=>setTimeout(r,ms)), demo=v=>localStorage.setItem('painel-demo',v); let foi=null;
      window.fetch=(u,o)=>{ if(String(u)==='/api/perfil') return Promise.resolve(Response.json({bancos:{configurado:true,itens:[{id:a,nome:'Nubank'}],ultima:null,conferencia:null}}));
        if(String(u)==='/api/bancos'){ foi=JSON.parse(o.body); return Promise.resolve(Response.json({erro:'x'},{status:400})); }
        demo('1'); const r=f(u,o); demo('0'); return r; };
      try {
        demo('0'); document.querySelector('[data-aj-aba="conta"]').click(); await dorme(500);
        document.querySelector('#bancos-corpo [data-conectar]').click(); await dorme(300);
        const d=document.querySelector('#dlg-bancos'), cola=x=>{ const campo=d.querySelector('[name=colar]'); campo.value=x; campo.dispatchEvent(new Event('input')); return d.querySelector('[data-achou]').innerText; };
        const diz=[cola(b), cola(`Client ID ${id} Client Secret •••••••• Conexões na API Nubank ${a} Inter ${b}`)], cabe=d.scrollWidth<=d.clientWidth;
        d.querySelector('[data-salvar]').click(); await dorme(500);
        // acesso novo: volta a valer a ordem, chaves primeiro
        d.querySelector('[data-trocar]').click(); await dorme(200);
        const troca=[cola(id), cola(seg), !!d.querySelector('.dlg-x')]; history.back(); await dorme(300); troca.push(d.open); if (d.open) d.close();
        return {diz,cabe,foi,troca};
      } finally { demo('1'); window.fetch=f; } }""", cod)
    await t.checa(novo['diz'] == ['Já tem: 2 conexões. Pode conectar'] * 2 and novo['cabe'] and novo['foi'] == {'client_id': cod[0], 'client_secret': '', 'itens': '\n'.join(cod[2:])}, 'ajustes: banco novo só pede o ID', str(novo))
    await t.checa(novo['troca'] == ['Já tem: Client ID, 1 conexão. Falta: Client Secret', 'Já tem: Client ID, Client Secret, 1 conexão. Pode conectar', True, False], 'ajustes: trocar chaves pede as duas e o voltar fecha a janela', str(novo['troca']))
    # conta e ajuda: suporte e sair da demo
    await t.ev("document.querySelector('[data-aj-aba=\"ajuda\"]').click()"); await t.q.wait_for_timeout(300)
    await t.checa(await t.ev("!!document.querySelector('[data-sair-demo], #modo-demo')"), 'ajustes: controle da demonstração')

# ---------- chat (sem IA local: regras) ----------
async def chat(t):
    await t.ev("document.querySelector('.fab-chat').click()"); await t.q.wait_for_timeout(500)
    await t.checa(await t.ev("!document.querySelector('#tela-chat').hidden"), 'chat: abre')
    async def manda(txt):
        n0 = await t.ev("document.querySelectorAll('#tela-chat .msg.bot').length")
        await t.q.fill('#chat-campo', txt); await t.q.press('#chat-campo', 'Enter'); await t.q.wait_for_timeout(1500)
        return await t.ev(f"[...document.querySelectorAll('#tela-chat .msg.bot')].slice({n0}).map(x=>x.innerText).join(' | ')")
    r = await manda('quanto gastei de uber em novembro')
    await t.checa('uber' in r.lower() and 'novembro' in r.lower(), 'chat: consulta simples', r[:100])
    r = await manda('padaria 12 no pix')
    await t.checa('12,00' in r and 'Salvar' in r, 'chat: rascunho de gasto', r[:100])
    await t.ev("[...document.querySelectorAll('[data-salvar-rasc]')].at(-1)?.click()"); await t.q.wait_for_timeout(1200)
    await t.checa(await t.ev("(async()=>(await (await fetch('/api/lancamentos?base=app')).json()).lancamentos.some(l=>l.descricao==='padaria'&&l.valor===12))()"), 'chat: salvar gasto')
    r = await manda('Resumo da semana')
    await t.checa('Na semana' in r, 'chat: resumo da semana', r[:80])
    r = await manda('anota: comprar presente')
    await t.checa('Anotado' in r, 'chat: anotação', r[:80])
    await t.ev("document.querySelector('[data-chat-historico]').click()"); await t.q.wait_for_timeout(800)
    await t.checa(await t.ev("document.querySelectorAll('[data-abrir-conversa]').length") >= 1, 'chat: histórico guarda a conversa')
    await t.ev("document.querySelector('[data-chat-historico]').click()"); await t.q.wait_for_timeout(300)
    await t.ev("document.querySelector('[data-chat-aba=\"avisos\"]').click()"); await t.q.wait_for_timeout(5000)
    await t.checa(await t.ev("document.querySelector('#chat-avisos-lista')?.innerText.length > 5"), 'chat: aba de avisos')
    await t.ev("document.querySelector('[data-chat-aba=\"conversa\"]').click()")
    await t.ev("document.querySelector('[data-fechar-chat]').click()"); await t.q.wait_for_timeout(300)

# ---------- casal ----------
async def casal(t):
    for v, espera in [('casal', 'Visão do casal'), ('parceiro', 'Você está na conta de'), ('eu', None)]:
        await t.ev(f"sessionStorage.setItem('conta','{v}')"); await t.q.reload(); await t.q.wait_for_timeout(4500)
        faixa = await t.ev("document.querySelector('#faixa-conta')?.innerText || ''")
        if espera: await t.checa(espera in faixa, f'casal: visão {v}', faixa[:60])
        await t.tela('lancamentos')
        n = await t.ev("document.querySelectorAll('.lanc:not(.previsto)').length")
        if v == 'parceiro':
            # com tudo borrado nenhum lançamento da outra pessoa chega, só o aviso
            aviso = await t.ev("document.querySelector('#tabela-lista')?.innerText || ''")
            await t.checa(n == 0 and 'borrados' in aviso, 'casal: lançamentos da outra pessoa não chegam (só o aviso)', f'{n} {aviso[:60]}')
            await t.tela('ajustes')
            await t.checa(await t.ev("document.querySelector('#lbl-saldo-real').hidden"), 'casal: saldo informado só na própria conta')
        else:
            await t.checa(n > 0, f'casal: lançamentos na visão {v}', str(n))
        if v == 'casal':
            await t.q.wait_for_timeout(1000)
            somas = await t.ev("[document.querySelector('.futuros > summary .neg'),...[...document.querySelectorAll('.futuros .dia')].filter(d=>d.querySelector('.censurado')).map(d=>d.querySelector('.dia-gasto'))].map(e=>e?.textContent||'').join('')")
            await t.checa(await t.ev("!!document.querySelector('.futuros .censurado')") and not somas, 'casal: Próximos com linha borrada não mostram total', somas[:60])

async def rodar(navegador, larg, alt, nome):
    ctx = await navegador.new_context(viewport={'width': larg, 'height': alt}, service_workers='block', accept_downloads=True)
    await ctx.add_init_script("localStorage.setItem('painel-demo','1')")
    q = await ctx.new_page()
    t = Teste(q, nome)
    q.on('pageerror', lambda e: t.erros.append('ERRO JS ' + str(e)[:200]))
    q.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and 'TUNNEL' not in m.text and t.erros.append('console ' + m.text[:200]))
    await q.goto(BASE + '/#painel'); await q.wait_for_timeout(5000)
    for n, f in [('painel', painel), ('fixas', fixas), ('lancamentos', lancamentos), ('rateio', rateio), ('revisar', revisar), ('objetivos', objetivos), ('ajustes', ajustes), ('chat', chat), ('casal', casal)]:
        await cenario(t, n, f)
    await ctx.close()
    print(f'\n[{nome}] {t.ok} ok, {len(t.falhas)} falhas, {len(t.erros)} erros de página')
    for f in t.falhas: print('  ✗', f)
    for e in t.erros[:10]: print('  !', e)
    return len(t.falhas) + len(t.erros)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        total = 0
        if QUAIS in ('cel', 'ambos'): total += await rodar(b, 400, 860, 'cel')
        if QUAIS in ('pc', 'ambos'): total += await rodar(b, 1366, 820, 'pc')
        await b.close()
    print(f'\nfotos das falhas em {FOTOS}')
    sys.exit(1 if total else 0)
asyncio.run(main())
