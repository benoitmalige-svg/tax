// A/B split for the Identity Tax page.
// Since Dec 16 new visitors are split 50/50 between b.html (B, email then roll) and c.html (C, roll then email). A (index.html) stays at ?v=a.
// The choice is kept in a cookie, so each person always sees the same version.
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
  if (!v) v = Math.random() < 0.5 ? 'b' : 'c'; // Dec 16: new visitors split 50/50 between B (email first) and C (roll first). Was 100% B since Dec 13.
  const headers = setCookie ? { 'Set-Cookie': `it_v=${v}; Path=/; Max-Age=2592000; SameSite=Lax; Secure` } : undefined;
  if (v === 'b' || v === 'c') return rewrite(new URL(`/${v}.html`, request.url), headers ? { headers } : undefined);
  return next(headers ? { headers } : undefined);
}
