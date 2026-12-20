import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPortalServer } from '../tools/dev-server.mjs';

export function createLocalArchivePreviewServer() {
  const { server, store, files } = createPortalServer();
  const [servePortalRequest] = server.listeners('request');
  server.removeAllListeners('request');
  server.on('request', (request, response) => {
    let url;
    try {
      url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    } catch {
      response.writeHead(400, { 'Cache-Control': 'no-store' });
      response.end('Invalid preview URL');
      return;
    }

    if ((request.method === 'GET' || request.method === 'HEAD') && url.pathname === '/') {
      response.writeHead(302, {
        Location: `/local-archive-preview/${url.search || '?lang=ar'}`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin'
      });
      response.end();
      return;
    }

    servePortalRequest.call(server, request, response);
  });
  return { server, store, files };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 4174);
  const host = '0.0.0.0';
  const { server } = createLocalArchivePreviewServer();
  server.listen(port, host, () => {
    console.log(`Standalone artist archive preview ready on http://${host}:${port}`);
    console.log('The preview root opens only the local artist/archive concept; no live sheet or published data is connected.');
  });
  process.on('SIGTERM', () => server.close(() => process.exit(0)));
  process.on('SIGINT', () => server.close(() => process.exit(0)));
}
