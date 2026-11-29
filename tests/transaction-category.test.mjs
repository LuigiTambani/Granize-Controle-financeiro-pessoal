import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

test('categoria opcional persiste no site e no WhatsApp sem inferir e sem misturar contas', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE transactions(id TEXT PRIMARY KEY,user_id TEXT,type TEXT,description TEXT,category TEXT NOT NULL DEFAULT '',amount_cents INTEGER,transaction_date TEXT,transaction_time TEXT,source TEXT,external_id TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(user_id,external_id));`);
  const statement = (sql, values = []) => ({
    bind(...args) { return statement(sql, args); },
    async run() { const result=db.prepare(sql).run(...values); return {meta:{changes:Number(result.changes)}}; },
    async all() { return {results:db.prepare(sql).all(...values)}; },
    async first() { return db.prepare(sql).get(...values)||null; },
  });
  globalThis.__categoryDb = {prepare:statement};
  const uri = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
  const server = uri(`export class ApiError extends Error{constructor(status,message){super(message);this.status=status}};export const getD1=()=>globalThis.__categoryDb;export const runtimeString=()=> 'fixture';export const requireApiUser=async r=>{const id=r.headers.get('x-user');if(!id)throw new ApiError(401,'Entre para continuar');return {id}};export const errorResponse=e=>Response.json({error:e.message},{status:e.status||500});`);
  const access = uri(`export const requireActiveWhatsAppAccess=async phone=>phone==='5511999990001'?{allowed:true,access:{userId:'one'}}:{allowed:false,reason:'not_linked'};`);
  const categories = new URL('../app/lib/financial-message.ts', import.meta.url).href;
  async function load(path) {
    const source=await readFile(new URL(path,import.meta.url),'utf8');
    let output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
    output=output.replace(/from "(?:\.\.\/)+_lib\/server"/g,`from ${JSON.stringify(server)}`).replace(/from "\.\.\/_lib\/whatsapp-access"/g,`from ${JSON.stringify(access)}`).replace(/from "(?:\.\.\/)+lib\/financial-message"/g,`from ${JSON.stringify(categories)}`);
    return import(uri(output));
  }
  const manual=await load('../app/api/transactions/route.ts');
  const item=await load('../app/api/transactions/[id]/route.ts');
  const whatsapp=await load('../app/api/integrations/transactions/route.ts');
  const payload={type:'expense',description:'Mercado',amount:80,transactionDate:'2026-11-28',transactionTime:'12:30'};
  const request=(method,body,user='one',secret='fixture')=>new Request('https://granize.example.invalid/api/transactions',{method,headers:{'Content-Type':'application/json','x-user':user,'x-granize-secret':secret},body:body?JSON.stringify(body):undefined});
  try {
    assert.equal((await manual.POST(request('POST',payload))).status,201);
    const first=db.prepare('SELECT * FROM transactions').get();
    assert.equal(first.category,'');
    assert.equal((await item.PUT(request('PUT',{...payload,category:'Alimentação'}),{params:Promise.resolve({id:first.id})})).status,200);
    assert.equal(db.prepare('SELECT category FROM transactions').get().category,'Alimentação');
    await item.PUT(request('PUT',payload),{params:Promise.resolve({id:first.id})});
    assert.equal(db.prepare('SELECT category FROM transactions').get().category,'Alimentação','omitir categoria em atualização não apaga uma escolha anterior');
    assert.equal((await item.PUT(request('PUT',{...payload,category:''},'two'),{params:Promise.resolve({id:first.id})})).status,404);
    const external={...payload,phone:'5511999990001',externalId:'audio-one',type:'income',amount:5000,description:'Receita pelo WhatsApp'};
    assert.equal((await whatsapp.POST(request('POST',external,'one','invalid'))).status,401);
    assert.equal((await whatsapp.POST(request('POST',{...external,phone:'5511999999999'}))).status,404);
    assert.equal((await whatsapp.POST(request('POST',external))).status,201);
    assert.equal(db.prepare('SELECT category FROM transactions WHERE external_id=?').get('audio-one').category,'');
    await whatsapp.POST(request('POST',external));
    assert.equal(db.prepare('SELECT count(*) AS total FROM transactions WHERE external_id=?').get('audio-one').total,1);
    await whatsapp.POST(request('POST',{...external,externalId:'text-two',category:'Trabalho'}));
    assert.equal(db.prepare('SELECT category FROM transactions WHERE external_id=?').get('text-two').category,'Trabalho');
    assert.equal((await (await manual.GET(request('GET',null,'two'))).json()).transactions.length,0);
  } finally { delete globalThis.__categoryDb; db.close(); }
});
