import assert from 'node:assert/strict';
import test from 'node:test';
import {createGateway} from '../infrastructure/cloudflare/worker.mjs';

test('frontend estático usa apenas arquivos da Cloudflare, sem acessar a Netlify',async()=>{
  const gateway=createGateway(()=>{throw new Error('Não deveria chamar a API');});
  const result=await gateway.fetch(new Request('https://granize.example.workers.dev/'),{ASSETS:{fetch:async()=>new Response('<h1>Granize</h1>')}});
  assert.equal(await result.text(),'<h1>Granize</h1>');
});

test('API mantém autenticação e corpo, sem seguir redirecionamento ou trocar destino',async()=>{
  const gateway=createGateway(async(url,options)=>{
    assert.equal(url.origin,'https://granize.netlify.app');assert.equal(url.pathname,'/api/auth/login');
    assert.equal(options.redirect,'manual');assert.equal(options.headers.get('Cookie'),'granize_session=fixture');
    assert.equal(options.headers.get('Host'),null);
    assert.deepEqual(await new Response(options.body).json(),{email:'fixture@example.invalid'});
    return new Response('{}',{headers:{'Set-Cookie':'granize_session=new-fixture; Secure; HttpOnly; SameSite=Lax'}});
  });
  const response=await gateway.fetch(new Request('https://granize.example.workers.dev/api/auth/login',{method:'POST',headers:{Origin:'https://granize.example.workers.dev',Cookie:'granize_session=fixture','Content-Type':'application/json'},body:JSON.stringify({email:'fixture@example.invalid'})}),{});
  assert.match(response.headers.get('Set-Cookie'),/HttpOnly/);assert.equal(response.headers.get('Cache-Control'),'private, no-store');
});

test('origem externa não consegue realizar ações com cookies da conta',async()=>{
  const response=await createGateway(()=>{throw new Error('Não deveria encaminhar');}).fetch(new Request('https://granize.example.workers.dev/api/transactions',{method:'POST',headers:{Origin:'https://evil.example.invalid'}}),{});
  assert.equal(response.status,403);
});

test('callback de login retorna ao novo endereço, sem modificar destinos externos',async()=>{
  for(const [location,expected] of [['https://granize.netlify.app/?google=success','https://granize.example.workers.dev/?google=success'],['https://accounts.google.com/o/oauth2/v2/auth','https://accounts.google.com/o/oauth2/v2/auth']]){
    const response=await createGateway(async()=>new Response(null,{status:302,headers:{Location:location}})).fetch(new Request('https://granize.example.workers.dev/api/auth/google/callback?code=fixture'),{});
    assert.equal(response.headers.get('Location'),expected);
  }
});

test('relatório é recebido como dados autenticados e apresentado pelo novo host',async()=>{
  const response=await createGateway(async(url)=>{
    assert.equal(url.searchParams.get('format'),'document');assert.equal(url.searchParams.get('from'),'2026-11-01');
    return Response.json({html:'<!doctype html><h1>Relatório Granize</h1>'});
  }).fetch(new Request('https://granize.example.workers.dev/api/reports?format=html&from=2026-11-01'),{});
  assert.match(response.headers.get('Content-Type'),/text\/html/);assert.match(await response.text(),/Relatório Granize/);
});

test('erro de autenticação e indisponibilidade não viram relatórios ou respostas públicas em cache',async()=>{
  const unauthorized=await createGateway(async()=>Response.json({error:'Entre para continuar'},{status:401})).fetch(new Request('https://granize.example.workers.dev/api/reports?format=html'),{});
  assert.equal(unauthorized.status,401);assert.match(unauthorized.headers.get('Content-Type'),/application\/json/);
  const unavailable=await createGateway(async()=>{throw new Error('Detalhe privado');}).fetch(new Request('https://granize.example.workers.dev/api/me'),{});
  assert.equal(unavailable.status,502);assert.doesNotMatch(await unavailable.text(),/Detalhe privado/);
});
