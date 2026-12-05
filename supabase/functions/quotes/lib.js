// Funções puras da Edge Function "quotes" (testadas com node --test).
export const ALLOWED_ORIGINS=['https://tstriker77.github.io','http://127.0.0.1:4173','http://localhost:4173'];
export function corsHeaders(origin){return {'Access-Control-Allow-Origin':ALLOWED_ORIGINS.includes(origin)?origin:ALLOWED_ORIGINS[0],'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin'};}
export function parseBrapi(json,ticker){const r=json?.results?.find?.(x=>x?.symbol===ticker);return r&&Number.isFinite(r.regularMarketPrice)?{price:r.regularMarketPrice,time:r.regularMarketTime??null}:null;}
export function parseFinnhub(json){return Number.isFinite(json?.c)&&json.c>0?{price:json.c,time:Number.isFinite(json.t)&&json.t>0?new Date(json.t*1000).toISOString():null}:null;}
export function parsePtax(rows){const r=Array.isArray(rows)?rows.at(-1):null;const m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(r?.data??'');const v=Number(r?.valor);return m&&r.valor!==''&&Number.isFinite(v)?{value:v,date:`${m[3]}-${m[2]}-${m[1]}`}:null;}
const clean=(list,max)=>[...new Set((Array.isArray(list)?list:[]).map(t=>String(t??'').trim().toUpperCase()).filter(t=>/^[A-Z0-9.]{1,12}$/.test(t)))].slice(0,max);
export function splitRequest(body){return {br:clean(body?.br,40),us:clean(body?.us,40)};}
// Mensagem segura para o navegador: nunca repassa e.message de fetch (pode conter URL com token).
export function safeError(e){if(e?.name==='TimeoutError')return 'tempo esgotado';return /^HTTP \d{3}$/.test(e?.message??'')?e.message:'falha de rede';}
// Executa fn em no máximo `limit` itens ao mesmo tempo (a brapi gratuita aceita 1 requisição simultânea).
export async function mapLimit(items,limit,fn){const out=new Array(items.length);let next=0;const worker=async()=>{while(next<items.length){const i=next++;out[i]=await fn(items[i],i);}};await Promise.all(Array.from({length:Math.max(1,Math.min(limit,items.length))},worker));return out;}
