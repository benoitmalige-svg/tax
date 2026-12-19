// Version B: "roll the die" signup.
//
// The outcome is decided here, never in the browser:
//  - Each email has exactly one outcome. It is derived from a server-only secret and the
//    email (HMAC-SHA256, unbiased 1..6), so resubmitting or refreshing can never produce
//    a different number, even if two requests race. Each face has probability 1/6.
//  - The first outcome is also stored on the Eden contact (dice_roll); a stored value wins.
//
// Delivery:
//  - 6:   (since Dec 19) the same chapters, plus a 48-hour offer: the book with Unf*ck Your Thinking included (see SIX_AUTOMATION, /api/six).
//  - 1-5: the Eden automation "Chapter 1 signup (Identity Tax page, version B)", whose
//         first email sends the introduction + Chapters 1 and 2.
// The page only shows "on its way" after this returns ok, i.e. after delivery was started.
// If delivery fails nothing is recorded, so trying again delivers (with the same number).
import crypto from 'node:crypto';
import { addContact, getContact, setFields, startAutomation } from './_eden.js';
import { readTicket } from './roll-start.js';

const ROLL_AUTOMATION = '7a1a7e5a-9ca6-40f9-a383-3469012573ff'; // v3 48-hour book sequence (restored Dec 16 18:55)
// "Die winners": a personal "You actually won" right away, then "How far did you get?" a week later.
// Old "Die winners" automation (free book), no longer started: 22e2d5dc-b411-44ee-aeb1-68ad80085740
// Sixes from Dec 19: 48h offer emails (sequence a1a7b0f2, deadline offer on the two-book bundle).
const SIX_AUTOMATION = '449f8da5-20cc-4585-ac9c-0b58ce23044a';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function clean(value, max = 100) {
  return typeof value === 'string' ? value.trim().slice(0, max) : undefined;
}

function diceSecret() {
  const secret = process.env.DICE_SECRET || ('dice-v1:' + (process.env.EDEN_API_KEY || ''));
  if (secret.length < 12) throw new Error('No secret for the die');
  return secret;
}
// Separate key for version C's roll-first tickets (see roll-start.js).
export function ticketSecret() {
  return 'ticket-v1:' + diceSecret();
}

// Unbiased 1..6 from HMAC bytes: bytes >= 252 are skipped (252 = 6 * 42).
export function rollFor(email) {
  const secret = diceSecret();
  let counter = 0;
  for (;;) {
    const h = crypto.createHmac('sha256', secret).update(`${email}#${counter}`).digest();
    for (const byte of h) if (byte < 252) return (byte % 6) + 1;
    counter += 1;
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const body = typeof req.body === 'string' ? safeParse(req.body) : req.body || {};
  const email = clean(body.email, 254)?.toLowerCase();
  if (!email || !EMAIL_RE.test(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  // Honeypot: real people never fill this hidden field. Pretend, deliver nothing.
  if (clean(body.company)) return res.status(200).json({ ok: true, roll: 1 + crypto.randomInt(5) });

  let roll;
  let fields = {};
  try {
    const existing = await getContact(email).catch(() => null);
    fields = (existing && existing.fields) || {};
    const stored = Number(fields.dice_roll);
    if (stored >= 1 && stored <= 6) {
      // Already rolled and delivered: same number, nothing sent again.
      return res.status(200).json({ ok: true, roll: stored, already: true });
    }

    // Version C: the visitor already rolled (signed ticket from /api/roll-start); deliver that number.
    const ticketRoll = body.ticket ? readTicket(body.ticket) : null;
    roll = ticketRoll || rollFor(email);
    await addContact(email);
    // Everyone gets the introduction and chapters. A six also gets a 48-hour offer:
    // The Identity Tax at $29 with Unf*ck Your Thinking + audiobook included (Dec 19 change; sixes no longer get the book free).
    await startAutomation(ROLL_AUTOMATION, email);
    if (roll === 6) {
      try { await startAutomation(SIX_AUTOMATION, email); } catch (err) { console.error('roll: six offer emails failed', email, err); }
    }
  } catch (err) {
    console.error('roll: delivery failed', email, err);
    return res.status(502).json({ error: 'delivery_failed' });
  }

  // Record after delivery. If this fails, the number still can't change (it's derived
  // from the email); the worst case is a duplicate delivery on a later resubmit.
  try {
    const now = new Date().toISOString();
    await setFields(email, {
      dice_roll: String(roll),
      dice_rolled_at: now,
      ...(fields.intro_page_variant ? {} : { intro_page_variant: body.variant === 'c' ? 'c' : 'b' }),
      ...(fields.chapter1_signed_up_at ? {} : { chapter1_signed_up_at: now }),
    });
  } catch (err) {
    console.error('roll: could not record the roll', email, err);
  }
  const out = { ok: true, roll };
  if (roll === 6) out.offer = signOffer(Math.floor(Date.now() / 1000) + SIX_OFFER_S);
  return res.status(200).json(out);
}

// The page's own six link: a signed expiry, checked by /api/six before it sends anyone to checkout.
export const SIX_OFFER_S = 48 * 3600;
export function signOffer(exp) {
  const sig = crypto.createHmac('sha256', 'six-v1:' + diceSecret()).update('six:' + exp).digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return exp + '.' + sig;
}
export function readOffer(t) {
  if (typeof t !== 'string' || t.length > 120) return null;
  const [e] = t.split('.');
  const exp = Number(e);
  if (!Number.isFinite(exp)) return null;
  const good = signOffer(exp);
  const a = Buffer.from(good), b = Buffer.from(t);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return exp;
}

function safeParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}
