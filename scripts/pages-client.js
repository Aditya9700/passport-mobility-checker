const apiMode = true;
const staticCache = new Map();
async function readPolicy(path) {
  const [, origin, , dest] = path.split('/');
  const key = origin ? 'passports/' + origin : path;
  if (!staticCache.has(key)) {
    const response = await fetch('/assets/release/' + key + '.json');
    if (!response.ok) throw Error('Missing passport data');
    staticCache.set(key, await response.json());
  }
  const data = staticCache.get(key);
  return dest ? data.destinations[dest] : data;
}
