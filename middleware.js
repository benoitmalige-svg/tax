// A/B split for the Identity Tax page.
// 20% of new visitors see index.html (A), 80% see b.html (B). The choice is kept in a
// cookie for 30 days so each person always sees the same version.
// Force a version for checking with ?v=a or ?v=b.
import { rewrite, next } from '@vercel/edge';

export const config = { matcher: ['/'] };

export default function middleware(request) {
  const url = new URL(request.url);
  const forced = url.searchParams.get('v');
  const cookie = request.headers.get('cookie') || '';
  const saved = (cookie.match(/(?:^|;\s*)it_v=(a|b)\b/) || [])[1];
  let v = forced === 'a' || forced === 'b' ? forced : saved;
  const setCookie = !v || (forced && forced !== saved);
  if (!v) v = Math.random() < 0.2 ? 'a' : 'b'; // 20% A (control), 80% B (die roll) since Dec 12
  const headers = setCookie ? { 'Set-Cookie': `it_v=${v}; Path=/; Max-Age=2592000; SameSite=Lax; Secure` } : undefined;
  return v === 'b'
    ? rewrite(new URL('/b.html', request.url), headers ? { headers } : undefined)
    : next(headers ? { headers } : undefined);
}
