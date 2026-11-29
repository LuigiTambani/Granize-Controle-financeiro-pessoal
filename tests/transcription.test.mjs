import assert from 'node:assert/strict';
import test from 'node:test';
import { transcribeAudio } from '../app/api/integrations/_lib/transcription.ts';

test('áudio usa Groq com chave apenas no cabeçalho, modelo multilíngue e português', async () => {
  const value = await transcribeAudio(new Uint8Array([1, 2, 3]), 'audio/ogg', 'voz.ogg', { groqKey: 'fixture-private-key' }, async (url, options) => {
    assert.equal(url, 'https://api.groq.com/openai/v1/audio/transcriptions');
    assert.equal(options.headers.Authorization, 'Bearer fixture-private-key');
    assert.equal(options.body.get('language'), 'pt');
    assert.equal(options.body.get('model'), 'whisper-large-v3');
    assert.match(options.body.get('prompt'), /Granize/);
    assert.doesNotMatch(options.body.get('prompt'), /2599|2500|5000/);
    assert.equal(options.body.get('file').name, 'audio-whatsapp.ogg');
    assert.equal(options.redirect, 'error');
    return Response.json({ text: 'Acabei de ganhar cinco mil reais', segments: [{ no_speech_prob: 0.01, avg_logprob: -0.2 }] });
  });
  assert.equal(value, 'Acabei de ganhar cinco mil reais');
});

test('mensagem real do WhatsApp com extensão oga é enviada como Ogg sem alterar os bytes', async () => {
  const bytes = new Uint8Array([79, 103, 103, 83, 0, 2, 0, 0]);
  await transcribeAudio(bytes, 'audio/ogg; codecs=opus', 'gravacao.oga', { groqKey: 'fixture' }, async (_, options) => {
    const file = options.body.get('file');
    assert.equal(file.name, 'audio-whatsapp.ogg');
    assert.equal(file.type, 'audio/ogg');
    assert.deepEqual(new Uint8Array(await file.arrayBuffer()), bytes);
    return Response.json({ text: 'Acabei de ganhar 10 reais da minha mãe.' });
  });
});

for (const [signature, extension, mime] of [
  ['OggS', 'ogg', 'audio/ogg'], ['RIFF0000WAVE', 'wav', 'audio/wav'],
  ['fLaC', 'flac', 'audio/flac'], ['ID3', 'mp3', 'audio/mpeg'],
  ['0000ftypM4A ', 'mp4', 'audio/mp4'], ['\x1a\x45\xdf\xa3', 'webm', 'audio/webm'],
]) {
  test(`prioriza o contêiner ${extension} quando o nome e MIME estão incorretos`, async () => {
    await transcribeAudio(Uint8Array.from(signature, character => character.charCodeAt(0)), 'application/octet-stream', 'nome-invalido.bin', { groqKey: 'fixture' }, async (_, options) => {
      assert.equal(options.body.get('file').name, `audio-whatsapp.${extension}`);
      assert.equal(options.body.get('file').type, mime);
      return Response.json({ text: 'ganhei dez reais' });
    });
  });
}

test('extensão oga também é normalizada sem MIME específico', async () => {
  await transcribeAudio(new Uint8Array([1]), 'application/octet-stream', 'audio.oga', { groqKey: 'fixture' }, async (_, options) => {
    assert.equal(options.body.get('file').name, 'audio-whatsapp.ogg');
    return Response.json({ text: 'ganhei dez reais' });
  });
});

test('envia somente o trecho do Buffer de áudio, sem bytes externos da alocação', async () => {
  const allocation = Buffer.from([99, 99, 79, 103, 103, 83, 0, 2, 88, 88]);
  const audio = allocation.subarray(2, 8);
  await transcribeAudio(audio, 'audio/ogg; codecs=opus', 'audio.oga', { groqKey: 'fixture' }, async (_, options) => {
    const file = options.body.get('file');
    assert.equal(file.size, audio.length);
    assert.deepEqual(new Uint8Array(await file.arrayBuffer()), new Uint8Array(audio));
    return Response.json({ text: 'ganhei dez reais' });
  });
});

test('formato desconhecido não é enviado com uma extensão inventada', async () => {
  await assert.rejects(transcribeAudio(new Uint8Array([1]), 'application/octet-stream', 'audio.bin', { groqKey: 'fixture' }, async () => { throw new Error('Não deveria enviar'); }), /formato de áudio não é compatível/);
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
