// Acesso ao Supabase da carteira pessoal. Sem lógica de cálculo (ver portfolio-core.js).
// A publishable key é pública por design; a proteção dos dados vem das regras RLS do banco.
export const SUPABASE_URL='https://coysndnbjzdslkvvdduv.supabase.co';
export const SUPABASE_KEY='sb_publishable_p1-htjF5BbDpHQa2VaSWnA_AtYVWBCA';
const SUPABASE_JS='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
let clientPromise=null;
export function getClient(){if(!clientPromise)clientPromise=import(SUPABASE_JS).then(m=>m.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true}})).catch(e=>{clientPromise=null;throw Error('Não foi possível carregar o módulo de login. Verifique a conexão.');});return clientPromise;}
const check=({data,error})=>{if(error)throw Error(error.message||'Erro no Supabase.');return data;};
export async function getSession(){const c=await getClient();return check(await c.auth.getSession()).session;}
export async function signIn(email,password){const c=await getClient();return check(await c.auth.signInWithPassword({email,password})).session;}
export async function signOut(){const c=await getClient();check(await c.auth.signOut());}
export async function resetPassword(email){const c=await getClient();check(await c.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname}));}
export async function updatePassword(password){const c=await getClient();check(await c.auth.updateUser({password}));}
export async function loadPortfolio(){const c=await getClient();const [operations,dividends,fixedIncome]=await Promise.all([c.from('operations').select('*').order('date',{ascending:false}).order('created_at',{ascending:false}),c.from('dividends').select('*').order('date',{ascending:false}),c.from('fixed_income').select('*').order('name')].map(p=>p.then(check)));return {operations,dividends,fixedIncome};}
export async function insertRow(table,row){const c=await getClient();return check(await c.from(table).insert(row).select().single());}
export async function updateRow(table,id,patch){const c=await getClient();return check(await c.from(table).update(patch).eq('id',id).select().single());}
export async function deleteRow(table,id){const c=await getClient();check(await c.from(table).delete().eq('id',id));}
export async function fetchQuotes(br,us){const c=await getClient();const {data,error}=await c.functions.invoke('quotes',{body:{br,us}});if(error){const status=error.context?.status;throw Error(status===401?'Sessão expirada. Entre novamente.':'Preços indisponíveis no momento ('+(error.message||'erro')+').');}return data;}
