// A/B split for the Identity Tax page.
// Since Dec 16 every visitor sees c.html (C, roll first, then email). B (b.html) stays at ?v=b, A (index.html) at ?v=a.
// To look at an old version: ?v=b&preview=1 (or ?v=a&preview=1). A bare ?v=b now shows C.
import { rewrite, next } from '@vercel/edge';

export const config = { matcher: ['/'] };

export default function middleware(request) {
  const url = new URL(request.url);
  // Old links in emails, bios and posts still carry ?v=b. Only a link with &preview=1 can show an old version now.
  const asked = url.searchParams.get('v');
  const forced = asked && (asked === 'c' || url.searchParams.get('preview') === '1') ? asked : null;
  const cookie = request.headers.get('cookie') || '';
  const saved = (cookie.match(/(?:^|;\s*)it_v=(a|b|c)\b/) || [])[1];
  // Saved 'b' from before Dec 16 is ignored: everyone sees C unless a version is forced in the link.
  let v = forced === 'a' || forced === 'b' || forced === 'c' ? forced : (saved === 'c' ? 'c' : null);
  const setCookie = !v || (forced && forced !== saved);
  if (!v) v = 'c'; // Dec 16: 100% C (roll first, then email). B stays at ?v=b, A at ?v=a.
  const headers = setCookie ? { 'Set-Cookie': `it_v=${v}; Path=/; Max-Age=2592000; SameSite=Lax; Secure` } : undefined;
  if (v === 'b' || v === 'c') return rewrite(new URL(`/${v}.html`, request.url), headers ? { headers } : undefined);
  return next(headers ? { headers } : undefined);
}
