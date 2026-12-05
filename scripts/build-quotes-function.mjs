// Gera supabase/functions/quotes/dashboard.ts: um arquivo único para colar no editor de Edge Functions do Supabase.
import {readFile,writeFile} from 'node:fs/promises';
const dir=new URL('../supabase/functions/quotes/',import.meta.url);
const lib=(await readFile(new URL('lib.js',dir),'utf8')).replace(/^export /gm,'');
const index=(await readFile(new URL('index.ts',dir),'utf8')).replace(/^import .*\r?\n/gm,'');
await writeFile(new URL('dashboard.ts',dir),`// Gerado por node scripts/build-quotes-function.mjs. Cole este arquivo inteiro no editor da função "quotes".\n${lib}\n${index}`);
