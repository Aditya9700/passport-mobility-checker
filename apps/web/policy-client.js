const apiMode = document.documentElement.hasAttribute('data-api');

async function readPolicy(path, release, signal) {
  if (document.documentElement.hasAttribute('data-preview')) {
    const codes = countries.map((c) => c.code);
    if (path === 'manifest')
      return { release: 'preview', countryCodes: codes, mode: 'public', asOf: '2025-01-12' };
    if (path === 'rankings') return { available: false };
    const [, origin, , dest] = path.split('/');
    const empty = { status: 'unknown', verification: 'unavailable', version: null };
    if (dest) return empty;
    return {
      origin,
      release,
      total: codes.length - 1,
      known: 0,
      counts: { unknown: codes.length - 1 },
      score: null,
      destinations: Object.fromEntries(codes.filter((c) => c !== origin).map((c) => [c, empty])),
    };
  }
  const url = new URL('/api/v1/' + path, location.origin);
  if (release) url.searchParams.set('release', release);
  for (let attempt = 0; attempt < 2; attempt++) {
    let response;
    try {
      response = await fetch(url, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
      });
    } catch (error) {
      if (attempt || signal.aborted) throw error;
    }
    if (response?.ok) {
      const data = await response.json();
      if (release && release !== data.release) throw new Error('Release mismatch');
      return data;
    }
    if (attempt || (response && response.status !== 503))
      throw Object.assign(new Error('Policy request failed'), { status: response?.status });
    await new Promise((resolve) => setTimeout(resolve, 150 + Math.random() * 200));
  }
}
