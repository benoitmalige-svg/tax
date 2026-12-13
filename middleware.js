// A/B split for the Identity Tax page.
// Since Dec 13 every new visitor sees b.html (B, the die roll). A (index.html) stays at ?v=a.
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
  if (!v) v = 'b'; // 100% B since Dec 13 (was 80/20 from Dec 12)
  const headers = setCookie ? { 'Set-Cookie': `it_v=${v}; Path=/; Max-Age=2592000; SameSite=Lax; Secure` } : undefined;
  return v === 'b'
    ? rewrite(new URL('/b.html', request.url), headers ? { headers } : undefined)
    : next(headers ? { headers } : undefined);
}
