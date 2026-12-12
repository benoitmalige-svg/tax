// Free introduction signup.
// Adds the email to Eden with the intro-reader tag, which starts the Eden
// "Read the Introduction" sequence (intro PDF, then 4 emails leading to the $29 book).
import { addContact, getContact, setFields } from './_eden.js';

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
  const email = clean(body.email, 254);

  if (!email || !EMAIL_RE.test(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  // Honeypot: real people never fill this hidden field.
  if (clean(body.company)) {
    return res.status(200).json({ ok: true });
  }

  try {
    // Version B offers Chapter 1 after the full introduction: tag chapter1-reader
    // (starts the Eden "Chapter 1 readers" sequence). Everything else: intro-reader.
    const offer = body.offer === 'chapter1' ? 'chapter1' : 'intro';
    await addContact(email, { tags: [offer === 'chapter1' ? 'chapter1-reader' : 'intro-reader'] });
    // Remember when they asked for the intro: the $19 reader price lasts 48h from here.
    const existing = await getContact(email).catch(() => null);
    const fields = (existing && existing.fields) || {};
    const variant = body.variant === 'b' ? 'b' : body.variant === 'a' ? 'a' : undefined;
    const updates = {};
    if (offer === 'chapter1') {
      if (!fields.chapter1_signed_up_at) updates.chapter1_signed_up_at = new Date().toISOString();
    } else if (!fields.intro_signed_up_at) updates.intro_signed_up_at = new Date().toISOString();
    // A/B test of the page: remember which version they signed up from (first one wins).
    if (variant && !fields.intro_page_variant) updates.intro_page_variant = variant;
    if (Object.keys(updates).length) await setFields(email, updates);
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('intro-subscribe: eden failed', err);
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
