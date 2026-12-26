const apiMode = true;
const staticCache = new Map();
async function readPolicy(path) {
  const [, origin, , dest] = path.split('/');
  const key = origin ? 'passports/' + origin : path;
  const day = new Date().toISOString().slice(0, 10);
  if (staticCache.get('day') !== day) {
    staticCache.clear();
    staticCache.set('day', day);
  }
  if (!staticCache.has(key)) {
    const response = await fetch('/assets/release/' + key + '.json');
    if (!response.ok) throw Error('Missing passport data');
    const result = await response.json();
    if (result.destinations) {
      const today = new Date().toISOString().slice(0, 10);
      for (const [code, row] of Object.entries(result.destinations)) {
        if (row.validTo && row.validTo < today) {
          result.counts[row.status]--;
          result.counts.unknown++;
          result.known--;
          result.score = null;
          result.destinations[code] = {
            status: 'unknown',
            expired: true,
            verification: 'unavailable',
          };
        }
      }
    }
    staticCache.set(key, result);
  }
  const data = staticCache.get(key);
  return dest ? data.destinations[dest] : data;
}
