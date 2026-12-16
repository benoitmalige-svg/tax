// A/B split for the Identity Tax page.
// Since Dec 13 every new visitor sees b.html (B, the die roll). A (index.html) stays at ?v=a.
// Force a version for checking with ?v=a or ?v=b. ?v=c previews version C (roll first, email second); nobody gets C unless they ask for it.
import { rewrite, next } from '@vercel/edge';

export const config = { matcher: ['/'] };

export default function middleware(request) {
  const url = new URL(request.url);
  const forced = url.searchParams.get('v');
  const cookie = request.headers.get('cookie') || '';
  const saved = (cookie.match(/(?:^|;\s*)it_v=(a|b|c)\b/) || [])[1];
  let v = forced === 'a' || forced === 'b' || forced === 'c' ? forced : saved;
  const setCookie = !v || (forced && forced !== saved);
  if (!v) v = 'b'; // 100% B since Dec 13 (was 80/20 from Dec 12)
  const headers = setCookie ? { 'Set-Cookie': `it_v=${v}; Path=/; Max-Age=2592000; SameSite=Lax; Secure` } : undefined;
  if (v === 'b' || v === 'c') return rewrite(new URL(`/${v}.html`, request.url), headers ? { headers } : undefined);
  return next(headers ? { headers } : undefined);
}
