// Version B: "roll the die" signup.
//
// The outcome is decided here, never in the browser:
//  - Each email has exactly one outcome. It is derived from a server-only secret and the
//    email (HMAC-SHA256, unbiased 1..6), so resubmitting or refreshing can never produce
//    a different number, even if two requests race. Each face has probability 1/6.
//  - The first outcome is also stored on the Eden contact (dice_roll); a stored value wins.
//
// Delivery:
//  - 6:   free access to The Identity Tax on Eden (Eden sends its access email).
//  - 1-5: the Eden automation "Chapter 1 signup (Identity Tax page, version B)", whose
//         first email sends the introduction + Chapters 1 and 2.
// The page only shows "on its way" after this returns ok, i.e. after delivery was started.
// If delivery fails nothing is recorded, so trying again delivers (with the same number).
import crypto from 'node:crypto';
import { addContact, getContact, setFields, startAutomation, grantAccess } from './_eden.js';
import { readTicket } from './roll-start.js';

const ROLL_AUTOMATION = 'd531f5d2-45a6-451d-aef1-1f7c5d472ada'; // v2 since Dec 13: intro + Ch1, Chapter 2 next day (old flow: 364935e5)
// "Die winners": a personal "You actually won" right away, then "How far did you get?" a week later.
const WINNER_AUTOMATION = '22e2d5dc-b411-44ee-aeb1-68ad80085740';
const IDENTITY_TAX_EDEN_PRODUCT = process.env.EDEN_PRODUCT_IDENTITY_TAX || '632892ce-94e6-401c-a7cc-f177e1d15183';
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
    if (roll === 6) {
      await grantAccess(email, IDENTITY_TAX_EDEN_PRODUCT, { sendEmail: false }); // no generic Eden email: the winner's own emails carry the book
      // The book is delivered; the personal note must never block it.
      try { await startAutomation(WINNER_AUTOMATION, email); } catch (err) { console.error('roll: winner note failed', email, err); }
    } else {
      await startAutomation(ROLL_AUTOMATION, email);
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
  return res.status(200).json({ ok: true, roll });
}

function safeParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}
