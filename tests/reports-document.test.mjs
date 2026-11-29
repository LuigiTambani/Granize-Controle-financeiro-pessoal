import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';

test('relatório em dados mantém autenticação, filtro, isolamento e escape de HTML',async()=>{
  const uri=source=>`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
  const server=uri(`export class ApiError extends Error{constructor(status,message){super(message);this.status=status}};export const requireApiUser=async r=>{if(r.headers.get('x-user')!=='fixture')throw new ApiError(401,'Entre para continuar');return{id:'fixture'}};export const errorResponse=e=>Response.json({error:e.message},{status:e.status||500});export const getD1=()=>globalThis.__reportFixture;`);
  globalThis.__reportFixture={prepare(sql){assert.match(sql,/WHERE user_id = \?/);return{bind(user,from,from2,to,to2){assert.equal(user,'fixture');assert.equal(from,'2026-11-01');assert.equal(from2,from);assert.equal(to,'2026-11-29');assert.equal(to2,to);return{all:async()=>({results:[{type:'income',description:'<script>não executar</script>',amountCents:259900,transactionDate:'2026-11-28',transactionTime:'23:21',source:'whatsapp'}]})}}}}};
  try {
    const source=await readFile(new URL('../app/api/reports/route.ts',import.meta.url),'utf8');
    const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText.replace('"../_lib/server"',JSON.stringify(server));
    const {GET}=await import(uri(compiled));
    const url='https://granize.example.invalid/api/reports?format=document&from=2026-11-01&to=2026-11-29';
    assert.equal((await GET(new Request(url))).status,401);
    const response=await GET(new Request(url,{headers:{'x-user':'fixture'}}));
    assert.match(response.headers.get('Content-Type'),/application\/json/);
    const {html}=await response.json();assert.match(html,/2\.599,00/);assert.match(html,/23:21/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);
  }finally{delete globalThis.__reportFixture;}
});
