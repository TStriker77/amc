// Cálculos de renda fixa. Taxas sempre como fração (0.15 = 15%). Simulação, não oferta.
export const RULES_CHECKED_AT='2026-12-05';
const IR_TABLE=[[180,0.225],[360,0.20],[720,0.175],[Infinity,0.15]];
const POUPANCA_SELIC_LIMIT=0.085,POUPANCA_MONTHLY=0.005,POUPANCA_SELIC_SHARE=0.7;
const DAYS_PER_MONTH=30.4375;
const positive=n=>typeof n==='number'&&Number.isFinite(n)&&n>0;
export function parseBRNumber(text){const s=String(text??'').trim().replace(/\s/g,'');if(!/^-?(\d{1,3}(\.\d{3})+|\d+)(,\d+)?$/.test(s))return null;const n=Number(s.replace(/\./g,'').replace(',','.'));return Number.isFinite(n)?n:null;}
export function irRate(days){return IR_TABLE.find(([limit])=>days<=limit)[1];}
export function realRate(nominal,inflation){return (1+nominal)/(1+inflation)-1;}
// CDI: aproximação linear sobre a taxa anual (cdi × %). Poupança: TR ignorada.
export function annualRateFor(option,ind){const {indexer,rate}=option;const has=v=>typeof v==='number'&&Number.isFinite(v);switch(indexer){case 'cdi':return has(ind?.cdi)&&has(rate)?ind.cdi*rate:null;case 'pre':return has(rate)?rate:null;case 'ipca':return has(ind?.ipca12m)&&has(rate)?(1+ind.ipca12m)*(1+rate)-1:null;case 'selic':return has(ind?.selic)&&has(rate)?(1+ind.selic)*(1+rate)-1:null;case 'poupanca':return has(ind?.selic)?(ind.selic>POUPANCA_SELIC_LIMIT?(1+POUPANCA_MONTHLY)**12-1:POUPANCA_SELIC_SHARE*ind.selic):null;default:return null;}}
export function simulateOption(option,amount,months,ind){if(!positive(amount)||!positive(months))return {id:option.id,label:option.label,error:'Informe valor e prazo maiores que zero.'};const annual=annualRateFor(option,ind);if(annual===null)return {id:option.id,label:option.label,error:'Indicador indisponível: informe a taxa manualmente.'};const days=Math.round(months*DAYS_PER_MONTH);const gross=amount*(1+annual)**(months/12);const ir=option.taxExempt?0:Math.max(0,gross-amount)*irRate(days);const custody=amount*(option.custodyAnnual||0)*months/12;const net=gross-ir-custody;return {id:option.id,label:option.label,gross,ir,custody,net,netAnnual:(net/amount)**(12/months)-1,taxExempt:!!option.taxExempt};}
export function grossEquivalent(netAnnual,days){return netAnnual/(1-irRate(days));}
export function rankResults(results){return [...results].sort((a,b)=>(a.error?1:0)-(b.error?1:0)||(b.net??0)-(a.net??0));}
