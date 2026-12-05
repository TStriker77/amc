# Fase 2 — Carteira com login e relatório de rentabilidade: Plano de Implementação

> **Para o agente que executa (Claude Code):** REQUIRED SUB-SKILL: superpowers:executing-plans. Tarefas em ordem, TDD nas partes puras, commit por tarefa, revisão final do branch.

**Goal:** Rota `#carteira`, visível só após login (Supabase), com posições de ações, FIIs, internacionais e renda fixa, preços atualizados e relatório de valorização, DY e rentabilidade total.

**Architecture:** Site estático continua no GitHub Pages. Supabase guarda login e dados (tabelas com RLS: cada linha só é lida/escrita pelo dono). Uma Edge Function `quotes` guarda as chaves da brapi e do Finnhub e devolve preços (BR em R$, EUA em US$) + dólar PTAX; só responde a usuário logado. Cálculos puros em `portfolio-core.js` (testado); acesso ao Supabase em `portfolio-store.js` (fino, sem lógica); telas em `app.js`.

**Tech Stack:** JS puro (ES modules), supabase-js v2 via jsDelivr (import dinâmico, só na rota da carteira), Supabase Postgres + Auth + Edge Functions (Deno), brapi (BR), Finnhub (EUA), Banco Central SGS série 1 (dólar).

**Spec:** Documento geral (seção Fase 2), com estes ajustes decididos em 2026-12-05:
- Sem importação da B3: carga inicial por posição (quantidade + preço médio) via SQL que o usuário cola no Supabase. Dados pessoais **nunca** entram no repositório.
- Internacional: Finnhub (plano gratuito cobre ações/ETFs dos EUA), conversão pelo dólar do BC (série SGS 1).
- Renda fixa: CDB estimado pela taxa contratada e data; Tesouro e Cofrinho sem data usam valor atual informado à mão.
- DY começa zerado; proventos lançados pela tela de Lançamentos.

## Global Constraints

- Projeto Supabase: URL `https://coysndnbjzdslkvvdduv.supabase.co`, publishable key `sb_publishable_p1-htjF5BbDpHQa2VaSWnA_AtYVWBCA` (pública; pode ficar no código). Chaves legacy (anon/service_role) estão desativadas: não usar.
- Nenhuma chave secreta (brapi, Finnhub, sb_secret) no repositório; ficam em Secrets da Edge Function (`BRAPI_TOKEN`, `FINNHUB_TOKEN`).
- Nenhum dado de carteira no repositório.
- Páginas públicas continuam sem login.
- Classes: `acao`, `fii` (inclui Fiagro), `internacional`, `renda_fixa`.
- Dado ausente → "—"; nunca inventar preço.
- Taxas como fração; valores monetários em número (R$ ou US$ conforme a classe; internacional convertido para R$ no relatório).
- RLS ligado em todas as tabelas; acesso só para `authenticated` com `user_id = auth.uid()`.

## Review Focus

1. Venda maior que a posição, ou venda de ativo sem compra → posição não fica negativa; erro visível no lançamento. → teste `buildPositions rejeita venda acima da posição` (Task 1).
2. Ativo sem cotação (API fora, ticker não coberto) → linha com "—", fora do total de valor atual e marcada; relatório não vira NaN. → teste `report ignora posição sem preço no valor atual` (Task 1).
3. Quantidades fracionárias (KO 22,1536) → preço médio e valor corretos. → teste `buildPositions aceita fração` (Task 1).
4. Sessão expirada / função de preços negando acesso → tela pede login de novo, sem quebrar. → verificação manual (Task 4).
5. Dólar indisponível → internacional mostrado em US$ e fora do total em R$, com aviso. → teste `report sem dólar deixa internacional fora do total` (Task 1).

---

### Task 1: Núcleo de cálculo da carteira

**Files:** Create `portfolio-core.js`, `portfolio-core.test.js`.

**Interfaces (Produces):**
- `buildPositions(ops: Op[]): {positions: Position[], errors: string[]}` — `Op = {date:'YYYY-MM-DD', ticker, cls, side:'buy'|'sell', qty:number, price:number, fees?:number}`; `Position = {ticker, cls, qty, avgPrice, cost, realized}`. Preço médio ponderado incluindo taxas; venda baixa custo pelo preço médio e soma `realized`; venda acima da posição gera erro e é ignorada.
- `dividendsByTicker(divs: Div[], today: string, days=365): Record<ticker, number>` — `Div = {date, ticker, amount}` (valor líquido recebido, na moeda do ativo).
- `estimateFixedIncome(fi: FI, ind: {cdi, ipca12m}, today: string): {value:number|null, estimated:boolean}` — `FI = {name, indexer:'cdi'|'pre'|'ipca'|'manual', rate, amount, start_date, current_value}`; `current_value` informado vence; `cdi`: `amount*(1+cdi*rate)**(dias/365)`; `pre`: `amount*(1+rate)**(dias/365)`; `ipca`: `amount*((1+ipca12m)*(1+rate))**(dias/365)`; sem dado → `null`.
- `portfolioReport({positions, quotes, usdBrl, dividends12m, fixedIncome, today}): Report` — `quotes = {TICKER: price}`; `Report = {rows, byClass: Record<cls, Totals>, total: Totals, missing: string[]}`; `Totals = {invested, current, appreciation, appreciationPct, div12m, dy, yoc, totalReturn, totalReturnPct}`. Internacional: valores ×`usdBrl`; sem dólar → fora dos totais e listado em `missing`. DY = div12m / valor atual dos ativos que pagaram; yoc = div12m / investido dos que pagaram; rentabilidade total = (atual − investido + div12m + realized) / investido.

- [ ] Testes (nomes): `buildPositions preço médio com taxas`, `buildPositions aceita fração`, `buildPositions venda reduz custo e registra lucro`, `buildPositions rejeita venda acima da posição`, `dividendsByTicker soma últimos 12 meses`, `estimateFixedIncome cdi, pre, ipca e manual`, `report totaliza por classe`, `report ignora posição sem preço no valor atual`, `report sem dólar deixa internacional fora do total`, `report DY ponderado pelos ativos que pagaram`.
- [ ] RED → implementar → GREEN (`node --test`) → commit.

### Task 2: Banco (schema + RLS) e função de preços

**Files:** Create `supabase/schema.sql`, `supabase/functions/quotes/index.ts`, `supabase/functions/quotes/lib.js`, `supabase/functions/quotes/lib.test.js`.

- `schema.sql`: tabelas `operations(id uuid pk default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users, date date, ticker text, cls text check in (acao,fii,internacional), side text check in (buy,sell), qty numeric>0, price numeric>=0, fees numeric default 0, note text, created_at timestamptz default now())`, `dividends(id, user_id, date, ticker, amount numeric>0, kind text, note, created_at)`, `fixed_income(id, user_id, name, indexer check in (cdi,pre,ipca,manual), rate numeric, amount numeric, start_date date, maturity date, tax_exempt bool, current_value numeric, current_value_date date, created_at)`. Para cada: `enable row level security`, policies select/insert/update/delete `using/with check (user_id = auth.uid())`, `grant select, insert, update, delete ... to authenticated`. Idempotente (`if not exists`, `drop policy if exists`).
- `lib.js` (puro, importado pela função e pelos testes): `CORS(origin)`, `parseBrapi(json, ticker): {price, time}|null`, `parseFinnhub(json): {price, time}|null` (campo `c`, 0 = sem dado), `parsePtax(rows): {value, date}|null`, `splitRequest(body): {br: string[], us: string[]}` (valida `^[A-Z0-9.]{1,12}$`, máx. 40).
- `index.ts`: OPTIONS → CORS; POST exige `Authorization: Bearer <token>` válido via `GET {SUPABASE_URL}/auth/v1/user` (apikey = publishable) → 401 se inválido. Busca em paralelo brapi (`/api/quote/{T}?token=`) e Finnhub (`/api/v1/quote?symbol=&token=`) e PTAX (SGS 1), cache em memória 15 min. Responde `{br:{T:{price,time}}, us:{...}, usdBrl:{value,date}|null, errors:[]}`.
- [ ] Testes de `lib.js` RED → GREEN → commit. Schema e função verificados no Supabase real (Task 4).

### Task 3: Login e tela da carteira

**Files:** Create `portfolio-store.js`; Modify `app.js`, `styles.css`, `index.html` (nav "Minha carteira", `?v=`), `server.js`, `scripts/build-local.mjs`; regenerar `local-app.js`.

- `portfolio-store.js`: `SUPABASE_URL`, `SUPABASE_KEY`; `getClient()` (import dinâmico de `https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm`, memoizado); `getSession()`, `signIn(email, password)`, `signOut()`, `resetPassword(email)`, `loadPortfolio() → {operations, dividends, fixedIncome}`, `insertRow(table, row)`, `updateRow(table, id, patch)`, `deleteRow(table, id)`, `fetchQuotes(br, us) → resposta da função` (via `client.functions.invoke('quotes')`).
- `app.js`: rota `carteira`; sem sessão → formulário Entrar (e-mail, senha) + "Esqueci a senha"; com sessão → abas Resumo | Posições | Proventos | Renda fixa | Lançamentos, botão Sair e "Atualizar preços". Resumo: cartões Investido, Atual, Valorização, Proventos 12m, DY, Rentabilidade total; tabela por classe. Posições: ticker, classe, qtd, PM, preço, valor (R$), peso, valorização, proventos 12m, DY. Lançamentos: formulários de operação e provento + lista com excluir (confirmação). Renda fixa: lista com valor estimado/informado e campo para atualizar valor atual. Em `file://`: aviso "a carteira funciona só no site publicado".
- [ ] Verificação: headless Chrome com Supabase mockado por rota (login, carregar, lançar) + `npm run check`, `node --test` → commit.

### Task 4: Ativação no Supabase e verificação real

- [ ] Usuário cola `supabase/schema.sql` no SQL Editor; cria a função `quotes` (Edge Functions → Via Editor, cola `index.ts` com `lib.js` inline), desliga "Verify JWT" (a função valida por conta própria), cadastra `BRAPI_TOKEN` e `FINNHUB_TOKEN` em Edge Function Secrets; cria o usuário (Authentication → Add user) e desliga "Allow new users to sign up".
- [ ] Carga inicial: SQL de posições gerado fora do repositório e entregue ao usuário para colar.
- [ ] Verificação no site publicado (navegador embutido): login, totais, preços BR/EUA, dólar, lançar e excluir um provento de teste.
- [ ] README: seção "Carteira privada (Supabase)".
