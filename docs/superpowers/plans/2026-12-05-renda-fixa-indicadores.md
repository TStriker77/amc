# Fase 1 — Indicadores e Comparador de Renda Fixa: Plano de Implementação

> **Para o agente que executa (Claude Code):** REQUIRED SUB-SKILL: superpowers:executing-plans, se disponível. Implemente as tarefas em ordem, você mesmo, uma de cada vez: teste falhando → código → testes passando → commit. Marque cada `- [ ]` ao concluir. Não pule a verificação no navegador; no Task 2, Step 1, peça ao usuário para rodar o teste no console e responder o resultado antes de seguir. Ao terminar as 4 tarefas, faça uma revisão final do diff inteiro contra o spec e a seção Review Focus, corrija o que achar e só então publique (Task 4, Step 5).

**Goal:** A página `#renda-fixa` passa a mostrar Selic, CDI, IPCA e Selic real atualizados (Banco Central) e um comparador que calcula quanto rende cada tipo de renda fixa, já líquido de IR.

**Architecture:** Lógica pura (cálculos, leitura das séries do BC, regras de IR) num módulo novo `fixed-income-core.js`, testado com `node --test`, no mesmo estilo de `public-core.js`. A interface fica em `app.js`, acima do guia atual em `fixedPage()`. Sem backend: o navegador consulta a API SGS do Banco Central; se o BC bloquear (CORS), o plano B é um `indicators.json` gerado por script (Task 2).

**Tech Stack:** JavaScript puro (ES modules), Node 20+ (`node --test`), GitHub Pages, API SGS do Banco Central.

**Spec:** `docs/superpowers/specs/2026-12-05-renda-fixa-design.md` (leia antes de começar).

## Global Constraints

- Site estático no GitHub Pages, sem build; nenhuma chave, senha ou dado pessoal no repositório.
- Página pública, sem login e sem custo.
- Números inventados são proibidos: dado ausente aparece como "—" com a hora da tentativa.
- Cada indicador mostra a data do dado.
- Séries SGS: Selic meta `432`, CDI anualizado `4389`, IPCA 12 meses `13522`, IPCA do mês `433` (conferir códigos no Task 2, Step 1).
- Selic real = `((1 + Selic) / (1 + IPCA 12m)) − 1`.
- IR regressivo: 22,5% até 180 dias; 20% de 181 a 360; 17,5% de 361 a 720; 15% acima de 720.
- Isentos de IR: LCI, LCA, CRI, CRA, debênture incentivada, poupança.
- Taxas internas sempre como fração (0,15 = 15%), como `formatRatio` já faz.
- Simulação usa taxas atuais constantes no prazo e diz isso na tela ("simulação, não é oferta").
- Regras de IR e custódia ficam em constantes com data de conferência (`RULES_CHECKED_AT`).
- Seguir o estilo do código atual: arquivos compactos, `esc()` em todo texto vindo de fora, `money()`/`pct()` existentes.
- Depois de mudar `app.js` ou um módulo importado: `node scripts/build-local.mjs` e conferir `index.html` aberto direto (file://).

## Review Focus

1. **BC fora do ar ou bloqueado (CORS/timeout):** painel mostra "—" e a hora da tentativa; o comparador continua usável porque CDI/Selic/IPCA são campos editáveis, pré-preenchidos quando há dado. → teste `indicadores com falha viram null e registram erro` (Task 2) + Step manual (Task 4).
2. **Número digitado com vírgula ("10,5", "1.000,50"):** lido como 10.5 e 1000.5; texto inválido ou vazio vira `null`, não `NaN`. → teste `parseBRNumber aceita formato brasileiro` (Task 1).
3. **Prazo/valor zero, negativo ou vazio:** comparador mostra mensagem e não calcula. → teste `simulateOption rejeita entradas inválidas` (Task 1).
4. **Fronteiras do IR (180/181, 360/361, 720/721 dias):** alíquota muda exatamente no dia seguinte. → teste `irRate respeita as fronteiras` (Task 1).
5. **Inflação maior que a Selic:** Selic real negativa aparece com sinal, sem ser escondida. → teste `realRate pode ser negativa` (Task 1).

---

### Task 1: Núcleo de cálculo da renda fixa

**Files:**
- Create: `fixed-income-core.js`
- Test: `fixed-income-core.test.js`

**Interfaces:**
- Consumes: nada.
- Produces:
  - `RULES_CHECKED_AT: string` (`'2026-12-05'`)
  - `parseBRNumber(text: string): number|null`
  - `irRate(days: number): number` → 0.225 | 0.20 | 0.175 | 0.15
  - `realRate(nominal: number, inflation: number): number`
  - `annualRateFor(option: Option, ind: Indicators): number|null` — taxa anual efetiva da opção
  - `simulateOption(option: Option, amount: number, months: number, ind: Indicators): Result|{error: string}`
  - `grossEquivalent(netAnnual: number, days: number): number` — quanto um título tributado precisa render bruto para empatar com um isento
  - `rankResults(results: Result[]): Result[]` — por `net` decrescente, erros no fim
  - Tipos: `Indicators = {selic, cdi, ipca12m}` (frações ou `null`); `Option = {id, label, indexer: 'cdi'|'pre'|'ipca'|'selic'|'poupanca', rate: number, taxExempt: boolean, custodyAnnual?: number}` (`rate`: fração do CDI para `cdi` — 1.10 = 110% —, taxa anual para `pre`, spread anual para `ipca`/`selic`, ignorado em `poupanca`); `Result = {id, label, gross, ir, custody, net, netAnnual, taxExempt}`

- [ ] **Step 1: Write the failing tests** em `fixed-income-core.test.js` (`node:test` + `assert/strict`, como `public-core.test.js`):

```js
test('parseBRNumber aceita formato brasileiro',()=>{assert.equal(parseBRNumber('10,5'),10.5);assert.equal(parseBRNumber('1.000,50'),1000.5);assert.equal(parseBRNumber(' 12 '),12);assert.equal(parseBRNumber(''),null);assert.equal(parseBRNumber('abc'),null);});
test('irRate respeita as fronteiras',()=>{assert.equal(irRate(180),0.225);assert.equal(irRate(181),0.20);assert.equal(irRate(360),0.20);assert.equal(irRate(361),0.175);assert.equal(irRate(720),0.175);assert.equal(irRate(721),0.15);});
test('realRate pode ser negativa',()=>{assert.ok(Math.abs(realRate(0.15,0.05)-0.0952381)<1e-6);assert.ok(realRate(0.04,0.06)<0);});
test('annualRateFor por indexador',()=>{const ind={selic:0.15,cdi:0.149,ipca12m:0.05};assert.ok(Math.abs(annualRateFor({indexer:'cdi',rate:1.1},ind)-0.1639)<1e-4);assert.equal(annualRateFor({indexer:'pre',rate:0.13},ind),0.13);assert.ok(Math.abs(annualRateFor({indexer:'ipca',rate:0.07},ind)-0.1235)<1e-4);assert.equal(annualRateFor({indexer:'cdi',rate:1},{selic:0.15,cdi:null,ipca12m:0.05}),null);});
test('poupança segue a regra da Selic',()=>{assert.ok(Math.abs(annualRateFor({indexer:'poupanca'},{selic:0.15,cdi:0.149,ipca12m:0.05})-(1.005**12-1))<1e-9);assert.ok(Math.abs(annualRateFor({indexer:'poupanca'},{selic:0.08,cdi:0.079,ipca12m:0.05})-0.056)<1e-9);});
test('simulateOption aplica IR só a tributados',()=>{const ind={selic:0.15,cdi:0.15,ipca12m:0.05};const cdb=simulateOption({id:'cdb',label:'CDB',indexer:'cdi',rate:1,taxExempt:false},10000,12,ind);const lci=simulateOption({id:'lci',label:'LCI',indexer:'cdi',rate:1,taxExempt:true},10000,12,ind);assert.ok(Math.abs(cdb.gross-11500)<0.01);assert.ok(Math.abs(cdb.ir-1500*0.175)<0.01);assert.equal(lci.ir,0);assert.ok(lci.net>cdb.net);});
test('simulateOption rejeita entradas inválidas',()=>{const ind={selic:0.15,cdi:0.15,ipca12m:0.05};const o={id:'x',label:'X',indexer:'pre',rate:0.1,taxExempt:false};for(const [a,m] of [[0,12],[-1,12],[1000,0],[1000,-3],[null,12],[1000,null]])assert.ok(simulateOption(o,a,m,ind).error);assert.ok(simulateOption({...o,indexer:'cdi',rate:1},1000,12,{selic:null,cdi:null,ipca12m:null}).error);});
test('grossEquivalent e rankResults',()=>{assert.ok(Math.abs(grossEquivalent(0.12,365)-0.12/0.825)<1e-9);assert.ok(Math.abs(grossEquivalent(0.12,800)-0.12/0.85)<1e-9);const r=rankResults([{id:'a',net:10},{id:'b',error:'x'},{id:'c',net:20}]);assert.deepEqual(r.map(x=>x.id),['c','a','b']);});
```

- [ ] **Step 2: Run to verify it fails**

Run: `node --test fixed-income-core.test.js`
Expected: FAIL, `Cannot find module './fixed-income-core.js'`

- [ ] **Step 3: Implement `fixed-income-core.js`**

Regras que os testes não fixam sozinhos:
- Prazo em dias para IR = `Math.round(months * 30.4375)`; capitalização `gross = amount * (1 + annual) ** (months / 12)`.
- `cdi`: `annual = cdi * rate` (aproximação linear sobre o CDI anual; documentar no comentário). `ipca`/`selic`: `(1 + índice) * (1 + rate) − 1`.
- Poupança: Selic > 8,5% → `1.005**12 − 1`; senão `0.7 * selic` (TR ignorada; comentar).
- `custody = amount * custodyAnnual * months / 12` (simplificação), descontada do líquido; `ir = taxExempt ? 0 : (gross − amount) * irRate(dias)`; `netAnnual = (net / amount) ** (12 / months) − 1`.
- Erro (`{error: 'Informe valor e prazo maiores que zero.'}` / `'Indicador indisponível: informe a taxa manualmente.'`) quando valor ou prazo não forem números positivos, ou a taxa anual der `null`.

- [ ] **Step 4: Run to verify it passes**

Run: `node --test`
Expected: PASS em todos os testes (os antigos também).

- [ ] **Step 5: Commit**

```bash
git add fixed-income-core.js fixed-income-core.test.js
git commit -m "Adiciona calculos de renda fixa: IR regressivo, taxa real e simulacao"
```

### Task 2: Leitura dos indicadores do Banco Central

**Files:**
- Modify: `fixed-income-core.js`
- Test: `fixed-income-core.test.js`
- (Plano B, só se o Step 1 mostrar bloqueio) Create: `scripts/update-indicators.mjs`, `indicators.json`

**Interfaces:**
- Consumes: `realRate` (Task 1).
- Produces:
  - `SGS_SERIES = {selic: 432, cdi: 4389, ipca12m: 13522, ipcaMonth: 433}`
  - `sgsUrl(code: number): string` → `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${code}/dados/ultimos/1?formato=json`
  - `parseSgsLatest(rows: unknown): {date: 'YYYY-MM-DD', value: number}|null` — converte `{"data":"dd/mm/aaaa","valor":"14.00"}` em fração (`0.14`)
  - `fetchIndicators(fetchImpl = fetch): Promise<IndicatorsSnapshot>` com `IndicatorsSnapshot = {selic, cdi, ipca12m, ipcaMonth, selicReal, dates: {selic, cdi, ipca12m, ipcaMonth}, errors: string[], triedAt: string}` — cada valor fração ou `null`; `selicReal` calculada só se `selic` e `ipca12m` existirem.

- [ ] **Step 1: Verificar acesso ao BC pelo navegador (manual)**

No navegador, com o site aberto em `https://tstriker77.github.io/amc/` (ou `http://127.0.0.1:4173`), rodar no console:
`fetch('https://api.bcb.gov.br/dados/serie/bcdata.sgs.432/dados/ultimos/1?formato=json').then(r=>r.json()).then(console.log)`
Repetir para 4389, 13522, 433 e conferir que os valores fazem sentido (Selic meta, CDI anual, IPCA 12m, IPCA do mês).
- Respondeu JSON → seguir o plano A (busca direta).
- Erro de CORS → plano B: o Step 3 também cria `scripts/update-indicators.mjs` (usa `fetchIndicators` com o `fetch` do Node e grava `indicators.json`), e o app lê `./indicators.json`; o README ganha "rodar `node scripts/update-indicators.mjs` e republicar". Registrar a decisão no commit.

- [ ] **Step 2: Write the failing tests**

```js
test('parseSgsLatest converte data e percentual',()=>{assert.deepEqual(parseSgsLatest([{data:'01/11/2026',valor:'14.50'}]),{date:'2026-11-01',value:0.145});assert.equal(parseSgsLatest([]),null);assert.equal(parseSgsLatest([{data:'x',valor:'1'}]),null);assert.equal(parseSgsLatest({}),null);});
test('fetchIndicators monta snapshot e calcula Selic real',async()=>{const data={432:'15.00',4389:'14.90',13522:'5.00',433:'0.40'};const fake=async url=>{const code=Number(url.match(/sgs\.(\d+)\//)[1]);return {ok:true,json:async()=>[{data:'01/11/2026',valor:data[code]}]};};const s=await fetchIndicators(fake);assert.equal(s.selic,0.15);assert.equal(s.ipcaMonth,0.004);assert.ok(Math.abs(s.selicReal-0.0952381)<1e-6);assert.equal(s.dates.cdi,'2026-11-01');assert.deepEqual(s.errors,[]);});
test('indicadores com falha viram null e registram erro',async()=>{const fake=async url=>url.includes('sgs.13522/')?Promise.reject(new TypeError('Failed to fetch')):{ok:true,json:async()=>[{data:'01/11/2026',valor:'15.00'}]};const s=await fetchIndicators(fake);assert.equal(s.ipca12m,null);assert.equal(s.selicReal,null);assert.equal(s.selic,0.15);assert.equal(s.errors.length,1);assert.ok(Number.isFinite(Date.parse(s.triedAt)));});
```

- [ ] **Step 3: Run to verify it fails**

Run: `node --test fixed-income-core.test.js`
Expected: FAIL, `parseSgsLatest is not a function`

- [ ] **Step 4: Implement** `SGS_SERIES`, `sgsUrl`, `parseSgsLatest`, `fetchIndicators` em `fixed-income-core.js`. As quatro buscas rodam em paralelo (`Promise.allSettled`), cada uma com timeout de 8 s (`AbortController`); falha ou resposta `!ok` → valor `null` + mensagem em `errors`.

- [ ] **Step 5: Run to verify it passes**

Run: `node --test`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add fixed-income-core.js fixed-income-core.test.js
git commit -m "Adiciona leitura de Selic, CDI e IPCA do Banco Central"
```

### Task 3: Painel de indicadores em `#renda-fixa`

**Files:**
- Modify: `app.js` (import na linha 1; `fixedPage()`; `bind()`)
- Modify: `server.js` (mapa `files`: `'/fixed-income-core.js':'fixed-income-core.js'`)
- Modify: `scripts/build-local.mjs` (incluir `fixed-income-core.js` como já faz com `public-core.js`: ler, remover `export `, concatenar antes do app; remover também a linha de import do novo módulo)
- Modify: `styles.css` (classes `.indicator-grid`, `.indicator`)
- Regenerate: `local-app.js`

**Interfaces:**
- Consumes: `fetchIndicators`, `IndicatorsSnapshot` (Task 2).
- Produces: estado de módulo `let indicators = null` (último `IndicatorsSnapshot`) e `function indicatorsPanel(): string`, usados pela Task 4.

- [ ] **Step 1: Implementar o painel**

`fixedPage()` começa com `indicatorsPanel()` antes do `.notice` atual. O painel tem 5 cartões: Selic meta, CDI, IPCA 12 meses, IPCA do mês, Selic real (com a fórmula numa linha pequena). Cada um mostra o valor com `formatRatio(v, true)` e "dado de dd/mm/aaaa"; valor `null` → "—" e "Tentativa em <hora>". Rodapé: "Fonte: Banco Central do Brasil (SGS)" com `ext()` para `https://www3.bcb.gov.br/sgspub/`, e botão "Atualizar indicadores".
Carregamento: em `bind()`, se a rota for `renda-fixa` e `indicators` for `null` ou tiver mais de 30 minutos, chamar `fetchIndicators()` e re-renderizar só o painel. Enquanto carrega: "Carregando indicadores…".

- [ ] **Step 2: Atualizar server.js e build-local; regenerar**

Run: `node scripts/build-local.mjs && npm run check && node --check fixed-income-core.js && node --test`
Expected: sem erros; todos os testes PASS.

- [ ] **Step 3: Verificar no navegador**

Run: `node server.js` e abrir `http://127.0.0.1:4173/#renda-fixa`.
Expected: 5 cartões com valores e datas (ou "—" + hora, se o BC falhar); o guia de modalidades continua abaixo. Repetir com o DevTools offline: aparece "—" e a página não quebra. Abrir `index.html` direto (file://) e conferir que a página carrega.

- [ ] **Step 4: Commit**

```bash
git add app.js server.js scripts/build-local.mjs styles.css local-app.js
git commit -m "Mostra Selic, CDI, IPCA e Selic real na pagina de renda fixa"
```

### Task 4: Comparador de renda fixa

**Files:**
- Modify: `app.js` (`fixedPage()`, `bind()`; nova `function comparatorPanel(): string` e `function bindComparator(): void`)
- Modify: `styles.css`, `index.html` (trocar `?v=20261104-sim2` por `?v=20261205-rf1` nos dois lugares)
- Modify: `README.md` (seções de arquitetura e dados: indicadores do BC, comparador, `fixed-income-core.js`)
- Regenerate: `local-app.js`

**Interfaces:**
- Consumes: `parseBRNumber`, `simulateOption`, `rankResults`, `grossEquivalent`, `irRate`, `RULES_CHECKED_AT` (Task 1); `indicators` (Task 3).
- Produces: nada para outras tarefas.

- [ ] **Step 1: Implementar o comparador** logo abaixo do painel de indicadores.

Formulário: valor (R$), prazo (meses), e campos editáveis de CDI, Selic e IPCA 12m pré-preenchidos com `indicators` (vazios se `null`, com a dica "informe manualmente"). Opções fixas, cada uma com campo de taxa e um checkbox "incluir":

| id | label | indexer | taxa padrão | taxExempt | custodyAnnual |
| --- | --- | --- | --- | --- | --- |
| cdb | CDB / LC (% do CDI) | cdi | 100% | false | 0 |
| lci | LCI / LCA (% do CDI) | cdi | 90% | true | 0 |
| ipca | Título IPCA+ (spread) | ipca | 6% | false | 0 |
| pre | Prefixado | pre | 13% | false | 0 |
| tesouro-selic | Tesouro Selic (spread) | selic | 0% | false | 0.002 |
| poupanca | Poupança | poupanca | — | true | 0 |

Taxas digitadas em % e convertidas com `parseBRNumber(x) / 100`. Resultado: tabela ordenada por `rankResults` (Opção, Bruto, IR, Custódia, Líquido, Líquido % a.a.), primeira linha destacada; opção com erro mostra a mensagem na linha. Abaixo: "Para empatar com a LCI, um CDB precisa render X% a.a. bruto" (usando `grossEquivalent`). Avisos fixos: "Simulação com taxas atuais constantes no prazo; não é oferta nem recomendação. Regras de IR e custódia conferidas em <RULES_CHECKED_AT>." Recalcula ao editar qualquer campo (evento `input`), sem salvar nada.

- [ ] **Step 2: Regenerar e checar**

Run: `node scripts/build-local.mjs && npm run check && node --test`
Expected: sem erros; PASS.

- [ ] **Step 3: Verificar no navegador** (`node server.js`, `#renda-fixa`)

Conferir à mão: R$ 10.000, 12 meses, CDI 15%, CDB 100% → bruto ≈ R$ 11.500,00, IR ≈ R$ 262,50, líquido ≈ R$ 11.237,50; LCI 90% → líquido ≈ R$ 11.350,00 e fica acima do CDB. Digitar "10,5" num campo funciona; prazo 0 ou vazio mostra a mensagem; com o BC offline, os campos ficam vazios e, ao digitar o CDI, o comparador calcula.

- [ ] **Step 4: Commit**

```bash
git add app.js styles.css index.html README.md local-app.js
git commit -m "Adiciona comparador de renda fixa com IR e indicadores do BC"
```

- [ ] **Step 5: Publicar**

`git push` para `main` (GitHub Pages publica). Abrir `https://tstriker77.github.io/amc/#renda-fixa` e repetir a verificação do Step 3.
