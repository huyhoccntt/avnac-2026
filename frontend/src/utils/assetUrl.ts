const BASE_URL = ((import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL || '/').replace(/\/?$/, '/');

export function assetUrl(path: string): string {
  if (!path) return path;
  if (/^(https?:|data:|blob:)/.test(path)) return path;
  if (BASE_URL !== '/' && path.startsWith(BASE_URL)) return path;
  const clean = path.replace(/^\/+/, '');
  return `${BASE_URL}${clean}`;
}
