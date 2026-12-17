const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// Bundle the local SQLite worker for web previews, including non-lazy bundles.
if (!config.resolver.assetExts.includes('wasm')) config.resolver.assetExts.push('wasm');
const enhance = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, server) => {
  const serve = enhance ? enhance(middleware, server) : middleware;
  return (req, res, next) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
    // Fixed local development endpoint for the browser preview only.
    if (req.url === '/__mahfazati_rates' && req.method === 'GET' &&
        /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '') &&
        ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return fetch('https://sp-today.com/', { redirect:'error', signal:AbortSignal.timeout(10000) })
        .then(async upstream => {
          if (!upstream.ok || !upstream.headers.get('content-type')?.includes('text/html')) throw Error();
          const chunks = [];
          let bytes = 0;
          for await (const chunk of upstream.body) {
            bytes += chunk.length;
            if (bytes > 2097152) throw Error();
            chunks.push(chunk);
          }
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end(Buffer.concat(chunks));
        }).catch(() => { res.statusCode = 502; res.end(); });
    }
    return serve(req, res, next);
  };
};
module.exports = config;
