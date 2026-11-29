import assert from 'node:assert/strict';
import test from 'node:test';
import { transcribeAudio } from '../app/api/integrations/_lib/transcription.ts';

test('áudio usa Groq com chave apenas no cabeçalho, modelo multilíngue e português', async () => {
  const value = await transcribeAudio(new Uint8Array([1, 2, 3]), 'audio/ogg', 'voz.ogg', { groqKey: 'fixture-private-key' }, async (url, options) => {
    assert.equal(url, 'https://api.groq.com/openai/v1/audio/transcriptions');
    assert.equal(options.headers.Authorization, 'Bearer fixture-private-key');
    assert.equal(options.body.get('language'), 'pt');
    assert.equal(options.body.get('model'), 'whisper-large-v3');
    assert.equal(options.body.get('file').name, 'voz.ogg');
    assert.equal(options.redirect, 'error');
    return Response.json({ text: 'Acabei de ganhar cinco mil reais', segments: [{ no_speech_prob: 0.01, avg_logprob: -0.2 }] });
  });
  assert.equal(value, 'Acabei de ganhar cinco mil reais');
});
test('sem configuração não envia áudio a um destino improvisado', async () => {
  await assert.rejects(transcribeAudio(new Uint8Array(), 'audio/ogg', 'voz.ogg', {}, async () => { throw new Error('Não deveria fazer requisição'); }), /ainda não está disponível/);
});
test('cota esgotada pede texto e não inventa transcrição', async () => {
  await assert.rejects(transcribeAudio(new Uint8Array([1]), 'audio/ogg', 'voz.ogg', { groqKey: 'fixture' }, async () => new Response('', { status: 429 })), /Nada foi registrado/);
});
test('silêncio e baixa confiança pedem nova gravação', async () => {
  for (const response of [{ text: '' }, { text: 'cinco mil', segments: [{ no_speech_prob: 0.9 }] }, { text: 'cinco mil', segments: [{ avg_logprob: -1.8 }] }]) {
    await assert.rejects(transcribeAudio(new Uint8Array([1]), 'audio/ogg', 'voz.ogg', { groqKey: 'fixture' }, async () => Response.json(response)), /Não entendi o áudio com segurança/);
  }
});
test('continua compatível com o transcritor local sem enviar chave da Groq', async () => {
  await transcribeAudio(new Uint8Array([1]), 'audio/mp3', 'voz.mp3', { whisperUrl: 'http://whisper:8000/' }, async (url, options) => {
    assert.equal(url, 'http://whisper:8000/v1/audio/transcriptions');
    assert.equal(options.headers.Authorization, undefined);
    return Response.json({ text: 'paguei vinte reais' });
  });
});
