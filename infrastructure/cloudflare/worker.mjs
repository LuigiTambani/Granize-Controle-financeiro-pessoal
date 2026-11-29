const BACKEND = 'https://granize.netlify.app';

export function createGateway(send = fetch) {
  return {
    async fetch(request, env) {
      const publicUrl = new URL(request.url);
      if (!publicUrl.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
      const origin = request.headers.get('Origin');
      if (origin && origin !== publicUrl.origin) return Response.json({ error: 'Origem não autorizada.' }, { status: 403 });
      const upstreamUrl = new URL(BACKEND);
      upstreamUrl.pathname = publicUrl.pathname;
      upstreamUrl.search = publicUrl.search;
      // Reports are data from the API; the public document is served here.
      const report = request.method === 'GET' && publicUrl.pathname === '/api/reports' && publicUrl.searchParams.get('format') === 'html';
      if (report) upstreamUrl.searchParams.set('format', 'document');
      const headers = new Headers(request.headers);
      for (const name of ['host', 'x-forwarded-host', 'x-forwarded-proto']) headers.delete(name);
      let response;
      try {
        response = await send(upstreamUrl, {
          method: request.method, headers,
          body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
          redirect: 'manual', signal: AbortSignal.timeout(55000), duplex: 'half',
        });
      } catch {
        return Response.json({ error: 'O serviço está temporariamente indisponível. Tente novamente em instantes.' }, { status: 502, headers: { 'Cache-Control': 'private, no-store' } });
      }
      const resultHeaders = new Headers(response.headers);
      resultHeaders.set('Cache-Control', 'private, no-store');
      resultHeaders.set('X-Content-Type-Options', 'nosniff');
      const location = resultHeaders.get('Location');
      if (location) {
        const target = new URL(location, upstreamUrl);
        if (target.origin === BACKEND) resultHeaders.set('Location', new URL(target.pathname + target.search + target.hash, publicUrl.origin).href);
      }
      if (report && response.ok) {
        const document = await response.json().catch(() => null);
        if (typeof document?.html !== 'string') return Response.json({ error: 'Não foi possível gerar o relatório.' }, { status: 502 });
        resultHeaders.set('Content-Type', 'text/html; charset=utf-8');
        resultHeaders.set('Content-Disposition', 'inline; filename="relatorio-granize.html"');
        resultHeaders.delete('Content-Length');
        resultHeaders.delete('Content-Encoding');
        return new Response(document.html, { status: response.status, headers: resultHeaders });
      }
      return new Response(response.body, { status: response.status, headers: resultHeaders });
    },
  };
}

export default createGateway();
