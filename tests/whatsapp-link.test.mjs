import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import ts from 'typescript';

const dataUrl = text => `data:text/javascript;base64,${Buffer.from(text).toString('base64')}`;
test('contas novas e Grátis permanentes vinculam somente com código válido e cadastro completo', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY, full_name TEXT, profile_completed INTEGER);
    INSERT INTO users VALUES ('new','Nova Conta',1), ('legacy','Conta Anterior',1), ('incomplete','Cadastro Pendente',0);
    CREATE TABLE subscriptions (user_id TEXT PRIMARY KEY, provider TEXT, plan TEXT, status TEXT, current_period_end TEXT, stripe_mode TEXT);
    INSERT INTO subscriptions VALUES ('legacy','local','trial','expired','2020-01-01','test');
    CREATE TABLE whatsapp_bot_connections (id TEXT PRIMARY KEY, instance_name TEXT, status TEXT, phone TEXT);
    INSERT INTO whatsapp_bot_connections VALUES ('primary','granize-bot','open','5511999990000');
    CREATE TABLE whatsapp_link_tokens (id TEXT PRIMARY KEY, user_id TEXT, token_hash TEXT, expires_at TEXT, used_at TEXT);
    CREATE TABLE whatsapp_user_links (user_id TEXT PRIMARY KEY, phone TEXT UNIQUE, verified_at TEXT, updated_at TEXT);
  `);
  const query = (sql, params = []) => ({
    bind(...values) { return query(sql, values); },
    async first() { return db.prepare(sql).get(...params) || null; },
    async run() { return db.prepare(sql).run(...params); },
  });
  globalThis.__whatsappLinkFixture = {
    prepare: query,
    async batch(queries) { db.exec('BEGIN'); try { const result = []; for (const item of queries) result.push(await item.run()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; } },
  };
  const server = dataUrl(`
    export class ApiError extends Error { constructor(status,message){super(message);this.status=status;} }
    export const getD1=()=>globalThis.__whatsappLinkFixture;
    export const ensureSchema=async()=>{};
    export const runtimeString=()=> 'fixture-secret';
    export const sha256=async(value)=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))).toString('hex');
    export const requireApiUser=async(request)=>{const id=request.headers.get('x-test-user');if(!id)throw new ApiError(401,'Entre para continuar.');return {id};};
    export const errorResponse=error=>Response.json({error:error.message},{status:error.status||500});
  `);
  const stripe = dataUrl(`
    export const stripeMode=()=> 'test';
    export const subscriptionRow=async(id)=>globalThis.__whatsappLinkFixture.prepare('SELECT *, current_period_end AS currentPeriodEnd, stripe_mode AS stripeMode FROM subscriptions WHERE user_id=?').bind(id).first();
  `);
  const access = dataUrl(`
    export const normalizeWhatsAppPhone=value=>{const digits=value.replace(/\\D/g,'');return [10,11].includes(digits.length)?'55'+digits:digits;};
    export const subscriptionAllowsBot=status=>['active','trialing'].includes(status);
    export const requireActiveWhatsAppAccess=async()=>({allowed:false,reason:'not_linked'});
  `);
  const billing = new URL('../app/lib/billing.ts', import.meta.url).href;
  async function compile(path, imports) {
    const source=await readFile(new URL(path,import.meta.url),'utf8');
    let output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
    for(const [from,to] of Object.entries(imports))output=output.replaceAll(JSON.stringify(from),JSON.stringify(to));
    return import(dataUrl(output));
  }
  const common={'../../_lib/server':server,'../../_lib/stripe':stripe,'../../../lib/billing':billing,'../../../lib/bot-messages':new URL('../app/lib/bot-messages.ts',import.meta.url).href};
  const link=await compile('../app/api/whatsapp/link/route.ts',{...common,'qrcode':import.meta.resolve('qrcode'),'../../integrations/_lib/whatsapp-access':access});
  const authorize=await compile('../app/api/integrations/whatsapp-authorize/route.ts',{...common,'../_lib/whatsapp-access':access});
  const request=(method,user)=>new Request('https://granize.example.invalid/api/whatsapp/link',{method,headers:user?{'x-test-user':user}:{}});
  const consume=(code,phone='5511999990001',secret='fixture-secret')=>authorize.POST(new Request('https://granize.example.invalid/api/integrations/whatsapp-authorize',{method:'POST',headers:{'Content-Type':'application/json','x-granize-secret':secret},body:JSON.stringify({phone,text:`VINCULAR ${code}`,instanceName:'granize-bot'})}));
  try {
    assert.equal((await link.POST(request('POST'))).status,401);
    assert.equal((await link.POST(request('POST','incomplete'))).status,409);
    for(const [user,phone] of [['new','5511999990001'],['legacy','5511999990002']]) {
      assert.equal((await (await link.GET(request('GET',user))).json()).eligible,true);
      const response=await link.POST(request('POST',user));
      assert.equal(response.status,200);
      const result=await response.json();
      assert.match(result.code,/^[A-Z2-9]{8}$/);
      assert.match(result.qrCode,/^data:image\/png;base64,/);
      assert.equal((await consume(result.code,phone,'wrong')).status,401);
      const consumed=await (await consume(result.code,phone)).json();
      assert.equal(consumed.action,'link_success',user);
      assert.equal(consumed.userId,user);
      for(const hint of ['texto ou áudio','Anota leite e arroz','O que falta comprar?','Já comprei o leite','PDF','categoria','não registra gastos']) assert.ok(consumed.responseText.includes(hint),hint);
      assert.equal(db.prepare('SELECT phone FROM whatsapp_user_links WHERE user_id=?').get(user).phone,phone);
      assert.equal((await (await consume(result.code,phone)).json()).action,'link_invalid');
    }
    const legacy=await (await link.GET(request('GET','legacy'))).json();
    assert.equal(legacy.link.phone,'5511999990002');
    assert.equal((await (await link.GET(request('GET','new'))).json()).link.phone,'5511999990001');
  } finally {delete globalThis.__whatsappLinkFixture;db.close();}
});
