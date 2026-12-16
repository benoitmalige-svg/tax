// Version C: the visitor rolls first, then gives an email to receive the result.
//
// The number is still decided here, never in the browser. This returns the roll plus a
// signed ticket. /api/roll accepts the ticket with the email and delivers that exact number.
//  - A forged or edited ticket fails the signature check and is ignored (the email then
//    gets its usual per-email roll from rollFor).
//  - The same browser gets the same roll back on reload (cookie), so reloading doesn't
//    give a fresh chance at a six.
//  - Each email still has one outcome only: an email that already rolled keeps its first number.
import crypto from 'node:crypto';
import { ticketSecret } from './roll.js';

const MAX_AGE_S = 7 * 24 * 3600;

function b64u(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function signTicket(roll, iat, nonce) {
  const payload = `${roll}.${iat}.${nonce}`;
  const sig = b64u(crypto.createHmac('sha256', ticketSecret()).update('ticket:' + payload).digest());
  return `${payload}.${sig}`;
}

// Returns the roll (1..6) for a valid, unexpired ticket, else null.
export function readTicket(ticket) {
  if (typeof ticket !== 'string' || ticket.length > 200) return null;
  const parts = ticket.split('.');
  if (parts.length !== 4) return null;
  const [r, iat, nonce] = parts;
  const roll = Number(r);
  const t = Number(iat);
  if (!(roll >= 1 && roll <= 6) || !Number.isFinite(t)) return null;
  if (Date.now() / 1000 - t > MAX_AGE_S) return null;
  const good = signTicket(roll, t, nonce);
  const a = Buffer.from(good);
  const b = Buffer.from(ticket);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return roll;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  res.setHeader('Cache-Control', 'no-store');
  const cookie = req.headers.cookie || '';
  const saved = decodeURIComponent((cookie.match(/(?:^|;\s*)it_roll=([^;]+)/) || [])[1] || '');
  const savedRoll = readTicket(saved);
  if (savedRoll) return res.status(200).json({ ok: true, roll: savedRoll, ticket: saved, again: true });

  const roll = crypto.randomInt(1, 7); // uniform 1..6
  const ticket = signTicket(roll, Math.floor(Date.now() / 1000), b64u(crypto.randomBytes(9)));
  res.setHeader('Set-Cookie', `it_roll=${encodeURIComponent(ticket)}; Path=/; Max-Age=${MAX_AGE_S}; HttpOnly; Secure; SameSite=Lax`);
  return res.status(200).json({ ok: true, roll, ticket });
}
