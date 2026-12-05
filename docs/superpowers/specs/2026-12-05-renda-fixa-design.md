# Fase 1 — Indicadores e Comparador de Renda Fixa (Design)

Aprovado em 2026-12-05. Cópia da seção "Fase 1" do documento de planejamento geral (carteira com login, renda fixa e dados de ativos), com o contexto necessário para implementar sem acesso a ele.

## Objetivo

A página pública `#renda-fixa` do Horizonte (https://tstriker77.github.io/amc/) passa a mostrar os indicadores de juros e inflação atualizados e um comparador que calcula quanto rende cada tipo de renda fixa, já descontado o IR. Motivo: o dono acompanha a própria renda fixa (CDBs atrelados ao CDI e prefixados, Tesouro IPCA+) e quer comparar opções sem planilha.

Esta é a fase 1 de 3. As fases 2 (carteira pessoal com login no Supabase) e 3 (dados completos de ações e FIIs) terão specs próprios. Nada desta fase depende delas.

## Como o site é hoje

- Site estático (HTML, CSS, JS puro em ES modules) no GitHub Pages, sem build e sem backend.
- `app.js`: SPA com rotas por hash. `render()` escolhe a página; `fixedPage()` monta `#renda-fixa` (guia informativo de modalidades, sem taxas ao vivo); `bind()` liga eventos depois de cada render.
- `public-core.js`: funções puras testadas em `public-core.test.js` (`node --test`).
- `server.js`: servidor local (http://127.0.0.1:4173) que só serve os arquivos listados no mapa `files`.
- `scripts/build-local.mjs`: gera `local-app.js` (versão para abrir `index.html` direto, via file://) concatenando `public-core.js` e `app.js`.
- `index.html` carrega `styles.css` e `app.js` com `?v=<versão>` para evitar cache.

## Metas

- Mostrar Selic meta, CDI, IPCA 12 meses, IPCA do mês e Selic real, cada um com a data do dado.
- Comparador: entrada de valor, prazo e taxas; saída com bruto, IR, custódia, líquido e rentabilidade líquida % a.a., ordenada, com a melhor opção destacada.
- Mostrar o "equivalente bruto": quanto um título tributado precisa render para empatar com um isento.

## Não-metas

- Ofertas reais, taxas de instituições ou recomendação de investimento.
- Login, armazenamento de dados do usuário (fase 2).
- Precisão de cálculo de dias úteis (base 252) ou TR na poupança: aproximações documentadas bastam.

## Anti-metas

- Números inventados: dado ausente aparece como "—" com a hora da tentativa.
- Página quebrar ou travar se o Banco Central estiver fora do ar.
- Qualquer chave ou dado pessoal no repositório (o repositório é público).

## Indicadores

Fonte: API SGS do Banco Central, `https://api.bcb.gov.br/dados/serie/bcdata.sgs.<código>/dados/ultimos/1?formato=json` (resposta: `[{"data":"dd/mm/aaaa","valor":"14.00"}]`).

| Indicador | Série SGS | Exibição |
| --- | --- | --- |
| Selic meta | 432 | % a.a. |
| CDI | 4389 | % a.a. (base 252) |
| IPCA 12 meses | 13522 | acumulado 12 meses |
| IPCA do mês | 433 | último mês divulgado |
| Selic real | calculada | ((1 + Selic) / (1 + IPCA 12m)) − 1 |

Conferir os códigos antes de implementar. Se o navegador não puder chamar o BC (CORS), plano B: script `scripts/update-indicators.mjs` gera `indicators.json`, rodado e republicado à mão como o de notícias (`news.json`).

## Comparador

| Opção | Taxa informada | IR |
| --- | --- | --- |
| CDB / LC | % do CDI, prefixada ou IPCA + X% | Regressivo |
| LCI / LCA / CRI / CRA / debênture incentivada | % do CDI ou IPCA + X% | Isento |
| Tesouro Selic | Selic + spread | Regressivo + custódia B3 0,20% a.a. |
| Tesouro Prefixado / IPCA+ | taxa do título | Regressivo |
| Poupança | regra automática (Selic > 8,5%: 0,5% a.m.; senão 70% da Selic; TR ignorada) | Isenta |

IR regressivo: 22,5% até 180 dias; 20% de 181 a 360; 17,5% de 361 a 720; 15% acima de 720.

A projeção usa as taxas atuais constantes no prazo (IPCA 12m como estimativa de inflação) e diz na tela que é simulação, não oferta. Os campos de CDI, Selic e IPCA são editáveis e vêm pré-preenchidos, para o comparador funcionar mesmo sem resposta do BC. Regras de IR e custódia ficam em constantes com a data em que foram conferidas.

## Abordagem

Lógica pura num módulo novo `fixed-income-core.js` (testado com `node --test`), interface em `app.js` dentro de `fixedPage()`, acima do guia atual. Sem dependências novas.
