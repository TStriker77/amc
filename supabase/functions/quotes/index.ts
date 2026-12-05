// Edge Function "quotes": devolve preços (brapi para B3, Finnhub para EUA) e o dólar do BC.
// As chaves ficam em Edge Function Secrets: BRAPI_TOKEN e FINNHUB_TOKEN. Só responde a usuário logado.
import {corsHeaders,parseBrapi,parseFinnhub,parsePtax,splitRequest,safeError,mapLimit} from './lib.js';
const SUPABASE_URL=Deno.env.get('SUPABASE_URL')??'https://coysndnbjzdslkvvdduv.supabase.co';
const PUBLISHABLE_KEY='sb_publishable_p1-htjF5BbDpHQa2VaSWnA_AtYVWBCA';
const TTL=15*60*1000;
const cache=new Map();
async function cached(key,load){const hit=cache.get(key);if(hit&&Date.now()-hit.at<TTL)return hit.value;const value=await load();if(value!=null)cache.set(key,{at:Date.now(),value});return value;}
async function getJson(url,headers={},retries=1){const res=await fetch(url,{headers,signal:AbortSignal.timeout(10000)});if(res.status===429&&retries>0){await res.body?.cancel();await new Promise(r=>setTimeout(r,1500));return getJson(url,headers,retries-1);}if(!res.ok)throw new Error(`HTTP ${res.status}`);return res.json();}
Deno.serve(async req=>{
  const cors=corsHeaders(req.headers.get('Origin')??'');
  const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}});
  if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
  if(req.method!=='POST')return reply({error:'Método não permitido.'},405);
  const auth=req.headers.get('Authorization')??'';
  if(!auth.startsWith('Bearer '))return reply({error:'Faça login para consultar preços.'},401);
  const who=await fetch(`${SUPABASE_URL}/auth/v1/user`,{headers:{apikey:PUBLISHABLE_KEY,Authorization:auth},signal:AbortSignal.timeout(8000)}).catch(()=>null);
  await who?.body?.cancel();
  if(!who?.ok)return reply({error:'Sessão inválida ou expirada. Entre novamente.'},401);
  const {br,us}=splitRequest(await req.json().catch(()=>null));
  const brapiToken=Deno.env.get('BRAPI_TOKEN'),finnhubToken=Deno.env.get('FINNHUB_TOKEN');
  const out={br:{},us:{},usdBrl:null,errors:[]};
  if(br.length&&!brapiToken)out.errors.push('BRAPI_TOKEN não configurado na função.');
  if(us.length&&!finnhubToken)out.errors.push('FINNHUB_TOKEN não configurado na função.');
  const one=async(bucket,ticker,key,load)=>{try{const v=await cached(key,load);if(v)out[bucket][ticker]=v;else out.errors.push(`${ticker}: sem cotação.`);}catch(e){out.errors.push(`${ticker}: ${safeError(e)}`);}};
  await Promise.all([
    // brapi gratuita: 1 requisição por vez.
    brapiToken?mapLimit(br,1,t=>one('br',t,'br:'+t,async()=>parseBrapi(await getJson(`https://brapi.dev/api/quote/${encodeURIComponent(t)}`,{Authorization:`Bearer ${brapiToken}`}),t))):null,
    ...(finnhubToken?us.map(t=>one('us',t,'us:'+t,async()=>parseFinnhub(await getJson(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(t)}`,{'X-Finnhub-Token':finnhubToken})))):[]),
    us.length?(async()=>{try{out.usdBrl=await cached('ptax',async()=>parsePtax(await getJson('https://api.bcb.gov.br/dados/serie/bcdata.sgs.1/dados/ultimos/1?formato=json')));}catch(e){out.errors.push(`Dólar: ${safeError(e)}`);}})():null
  ]);
  return reply(out);
});
