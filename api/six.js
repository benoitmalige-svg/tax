// GET /api/six?t=<signed expiry> : a six's page link. Valid for 48 hours after the roll,
// then it sends people to the normal book offer instead of the two-books price.
import { readOffer } from './roll.js';

const CHECKOUT = 'https://thesecondlife.eden.so/checkout/both-books?code=ROLLEDSIX';

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const exp = readOffer(String((req.query && req.query.t) || ''));
  const ok = exp && Date.now() / 1000 < exp;
  res.setHeader('Location', ok ? CHECKOUT : '/?six=expired#book');
  return res.status(302).end();
}
