import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import ts from 'typescript';

const dataUrl = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;

test('somente administradores explícitos podem gerar o QR do número oficial', async () => {
  const database = new DatabaseSync(':memory:');
  database.exec("CREATE TABLE whatsapp_bot_connections (id TEXT PRIMARY KEY, instance_name TEXT, status TEXT, phone TEXT, updated_at TEXT)");
  const statement = (sql, params = []) => ({
    bind(...values) { return statement(sql, values); },
    async first() { return database.prepare(sql).get(...params) || null; },
    async run() { return database.prepare(sql).run(...params); },
  });
  const config = { WHATSAPP_ADMIN_EMAILS: ' owner@example.invalid ', EVOLUTION_API_URL: 'https://gateway.example.invalid', EVOLUTION_API_KEY: 'private-test-key', EVOLUTION_WEBHOOK_SECRET: 'private-webhook-secret', APP_URL: 'https://granize.example.invalid' };
  globalThis.__whatsappAdminFixture = { config, db: { prepare: statement } };
  const server = dataUrl(`
    export class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }
    export function runtimeString(name) { return globalThis.__whatsappAdminFixture.config[name] || ''; }
    export function getD1() { return globalThis.__whatsappAdminFixture.db; }
    export async function ensureSchema() {}
    export function normalizeEvolutionUrl(value) { return value.replace(/\\/$/, ''); }
    export function publicOrigin() { return 'https://granize.example.invalid'; }
    export async function requireApiUser(request) {
      const email = request.headers.get('x-test-email');
      if (!email) throw new ApiError(401, 'Entre para continuar.');
      return { id: email, email, fullName: 'Teste' };
    }
    export function errorResponse(error) { return Response.json({error:error.message}, {status:error.status || 500}); }
  `);
  const access = dataUrl("export function normalizeWhatsAppPhone(value) { return value.replace(/\\D/g, ''); }");
  const source = await readFile(new URL('../app/api/evolution/instance/route.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
    .replaceAll('"../../_lib/server"', JSON.stringify(server))
    .replaceAll('"../../integrations/_lib/whatsapp-access"', JSON.stringify(access));
  const route = await import(dataUrl(compiled));
  const request = (method, email) => new Request('https://granize.example.invalid/api/evolution/instance', { method, headers: email ? { 'x-test-email': email } : {} });
  const originalFetch = globalThis.fetch;
  let gatewayCalls = 0;
  globalThis.fetch = async (url, init) => {
    gatewayCalls++;
    assert.equal(init.headers.apikey, config.EVOLUTION_API_KEY);
    if (url.endsWith('/instance/create')) {
      const body = JSON.parse(init.body);
      assert.equal(body.instanceName, 'granize-bot');
      assert.equal(new URL(body.webhook.url).origin, 'https://granize.example.invalid');
      assert.equal(new URL(body.webhook.url).searchParams.get('token'), config.EVOLUTION_WEBHOOK_SECRET);
      return Response.json({ qrcode: { base64: 'data:image/png;base64,dGVzdA==' } });
    }
    return Response.json({ instance: { state: 'connecting' } });
  };
  try {
    assert.equal((await route.POST(request('POST'))).status, 401);
    assert.equal((await route.POST(request('POST', 'visitor@example.invalid'))).status, 403);
    assert.equal((await route.POST(request('POST', 'owner@example.invalid.attacker.invalid'))).status, 403);
    assert.equal(gatewayCalls, 0);
    const visitor = await (await route.GET(request('GET', 'visitor@example.invalid'))).json();
    assert.equal(visitor.canManageBot, false);
    assert.equal(visitor.configured, true);
    assert.equal(JSON.stringify(visitor).includes(config.EVOLUTION_API_KEY), false);
    config.WHATSAPP_ADMIN_EMAILS = '';
    assert.equal((await route.POST(request('POST', 'owner@example.invalid'))).status, 403, 'sem lista de administradores, bloqueia por padrão');
    config.WHATSAPP_ADMIN_EMAILS = 'other@example.invalid, OWNER@example.invalid';
    const response = await route.POST(request('POST', 'owner@example.invalid'));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).qrCode, 'data:image/png;base64,dGVzdA==');
    assert.equal(gatewayCalls, 1);
    assert.equal(database.prepare("SELECT instance_name FROM whatsapp_bot_connections WHERE id='primary'").get().instance_name, 'granize-bot');
    const owner = await (await route.GET(request('GET', 'OWNER@example.invalid'))).json();
    assert.equal(owner.canManageBot, true);
    assert.equal((await route.POST(request('POST', 'visitor@example.invalid'))).status, 403);
    assert.equal(gatewayCalls, 2, 'contas comuns não provocam chamadas extras ao gateway');
  } finally {
    globalThis.fetch = originalFetch;
    delete globalThis.__whatsappAdminFixture;
    database.close();
  }
});
