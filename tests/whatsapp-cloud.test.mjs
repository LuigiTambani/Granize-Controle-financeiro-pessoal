import assert from 'node:assert/strict';
import test from 'node:test';
import { readWhatsappWorkflow } from './helpers/whatsapp-workflow.mjs';

test('respostas de todos os ramos do bot usam o gateway da nuvem, com alternativa local', async () => {
  const workflow = await readWhatsappWorkflow();
  const names = ['Responder acesso', 'Confirmar lançamento', 'Enviar resumo em PDF', 'Responder ajuda', 'Enviar lista de compras'];
  for (const name of names) {
    const node = workflow.nodes.find(node => node.name === name);
    assert.ok(node, name);
    const evaluate = new Function('$env', '$json', '$', `return (${node.parameters.url.slice(3, -2)});`);
    const json = { instanceName: 'granize-bot' };
    const select = () => ({ item: { json } });
    const cloud = evaluate({ EVOLUTION_API_URL: 'https://gateway.example.invalid' }, json, select);
    assert.equal(new URL(cloud).origin, 'https://gateway.example.invalid', name);
    assert.match(new URL(cloud).pathname, /^\/message\/send(?:Text|Media)\/granize-bot$/);
    assert.equal(new URL(evaluate({}, json, select)).origin, 'http://evolution:8080');
    assert.ok(node.parameters.headerParameters.parameters.some(header => header.name === 'apikey' && header.value.includes('$env.EVOLUTION_API_KEY')), name);
  }
});

test('o fluxo não autoriza mensagens recebidas sem o segredo compartilhado', async () => {
  const workflow = await readWhatsappWorkflow();
  const code = workflow.nodes.find(node => node.name === 'Preparar mensagem').parameters.jsCode;
  const prepare = new Function('$json', '$env', code);
  const env = { N8N_SHARED_SECRET: 'fixture-secret' };
  const payload = { instanceName: 'granize-bot', payload: { data: { key: { remoteJid: '5511999999999@s.whatsapp.net', id: 'fixture-message' }, message: { conversation: 'olá' } } } };
  assert.throws(() => prepare({ headers: {}, body: payload }, env), /não autorizado/);
  assert.throws(() => prepare({ headers: { 'x-granize-secret': 'wrong' }, body: payload }, env), /não autorizado/);
  const result = prepare({ headers: { 'x-granize-secret': env.N8N_SHARED_SECRET }, body: payload }, env);
  assert.equal(result[0].json.phone, '5511999999999');
  assert.equal(result[0].json.text, 'olá');
  payload.payload.data.key.fromMe = true;
  assert.deepEqual(prepare({ headers: { 'x-granize-secret': env.N8N_SHARED_SECRET }, body: payload }, env), []);
});

test('interpretação fica centralizada e a categoria só é enviada se tiver sido informada', async () => {
  const workflow = await readWhatsappWorkflow();
  const understand = workflow.nodes.find(node => node.name === 'Entender comando');
  assert.equal(understand.type, 'n8n-nodes-base.httpRequest');
  assert.match(understand.parameters.url, /\/api\/integrations\/interpret/);
  for (const name of ['Interpretar variações', 'Finalizar lançamento']) assert.equal(workflow.nodes.find(node => node.name === name).parameters.jsCode, 'return [{ json: $json }];');
  assert.match(workflow.nodes.find(node => node.name === 'Salvar lançamento').parameters.body, /category: \$json.category \|\| ''/);
});

test('resolve identificador LID somente com o telefone alternativo fornecido pelo WhatsApp', async () => {
  const workflow = await readWhatsappWorkflow();
  const prepare = new Function('$json', '$env', workflow.nodes.find(node => node.name === 'Preparar mensagem').parameters.jsCode);
  const env = { N8N_SHARED_SECRET: 'fixture' };
  const event = { headers: { 'x-granize-secret': 'fixture' }, body: { instanceName: 'granize-bot', payload: { data: { key: { remoteJid: '123456789012345@lid', remoteJidAlt: '5511999990001@s.whatsapp.net' }, message: { ephemeralMessage: { message: { audioMessage: { mimetype: 'audio/ogg' } } } } } } } };
  const result = prepare(event, env)[0].json;
  assert.equal(result.phone, '5511999990001');
  assert.equal(result.inputType, 'audio');
  delete event.body.payload.data.key.remoteJidAlt;
  assert.deepEqual(prepare(event, env), []);
  event.body.payload.data.key.remoteJid = '123@g.us';
  event.body.payload.data.key.remoteJidAlt = '5511999990001@s.whatsapp.net';
  assert.deepEqual(prepare(event, env), []);
});
