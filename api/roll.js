// Version B: "roll the die" signup.
// Everyone who rolls gets the introduction + Chapters 1 and 2 (Eden automation
// "Chapter 1 signup (Identity Tax page, version B)"). A 6 gets the whole book free
// (Eden access to The Identity Tax, Eden's own access email).
// The roll happens here, on the server: exactly 1 in 6, one roll per email.
import crypto from 'node:crypto';
import { addContact, getContact, setFields, startAutomation, grantAccess } from './_eden.js';

const ROLL_AUTOMATION = '364935e5-da82-49de-a832-030a452e7ff0';
const IDENTITY_TAX_EDEN_PRODUCT = process.env.EDEN_PRODUCT_IDENTITY_TAX || '632892ce-94e6-401c-a7cc-f177e1d15183';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function clean(value, max = 100) {
  return typeof value === 'string' ? value.trim().slice(0, max) : undefined;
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
  // Honeypot: real people never fill this hidden field.
  if (clean(body.company)) return res.status(200).json({ ok: true, roll: 1 + crypto.randomInt(5) });

  try {
    const existing = await getContact(email).catch(() => null);
    const fields = (existing && existing.fields) || {};

    // One roll per email: show the earlier result again, send nothing new.
    const earlier = Number(fields.dice_roll);
    if (earlier >= 1 && earlier <= 6) {
      return res.status(200).json({ ok: true, roll: earlier, already: true });
    }

    const roll = crypto.randomInt(1, 7); // 1..6, uniform
    await addContact(email);
    await setFields(email, {
      dice_roll: String(roll),
      dice_rolled_at: new Date().toISOString(),
      ...(fields.intro_page_variant ? {} : { intro_page_variant: 'b' }),
      ...(fields.chapter1_signed_up_at ? {} : { chapter1_signed_up_at: new Date().toISOString() }),
    });

    if (roll === 6) {
      await grantAccess(email, IDENTITY_TAX_EDEN_PRODUCT, { sendEmail: true });
    } else {
      await startAutomation(ROLL_AUTOMATION, email);
    }
    return res.status(200).json({ ok: true, roll });
  } catch (err) {
    console.error('roll: eden failed', err);
    return res.status(502).json({ error: 'Something went wrong. Please try again.' });
  }
}

function safeParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}
