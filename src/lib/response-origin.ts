/** A missing final URL is not evidence that the response came from our endpoint. */
export function acceptsResponseURL(request: string, finalURL: unknown, preview = false): boolean {
  if (typeof finalURL !== 'string' || !finalURL) return false;
  try {
    const initial = new URL(request);
    const final = new URL(finalURL);
    if (initial.username || initial.password || final.username || final.password) return false;
    if (preview) {
      return ['localhost', '127.0.0.1'].includes(initial.hostname) &&
        ['http:', 'https:'].includes(initial.protocol) && initial.pathname === '/__mahfazati_rates' &&
        final.href === initial.href;
    }
    return initial.protocol === 'https:' && initial.origin === final.origin;
  } catch { return false; }
}
