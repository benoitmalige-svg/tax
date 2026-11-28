// Free introduction signup.
// Replaces the beehiiv embed: subscribes the email in beehiiv and enrolls it in the
// "Read the Introduction" automation (which tags intro-reader, sends the intro PDF,
// then the 4-email sequence that leads to the $29 book).
// The automation needs an "API" trigger in beehiiv for automation_ids to enroll.

const INTRO_AUTOMATION_FALLBACK = 'aut_21de1184-de2e-4447-ba50-ae7b089d28b3';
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

  const pubId = process.env.BEEHIIV_PUBLICATION_ID;
  const apiKey = process.env.BEEHIIV_API_KEY;
  const automationId = process.env.BEEHIIV_AUTOMATION_ID_INTRO || INTRO_AUTOMATION_FALLBACK;

  if (!pubId || !apiKey) {
    console.error('intro-subscribe: BEEHIIV_PUBLICATION_ID or BEEHIIV_API_KEY missing');
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }

  const payload = {
    email,
    reactivate_existing: true,
    send_welcome_email: false,
    automation_ids: [automationId],
    utm_source: clean(body.utm_source) || 'identity-tax-site',
    utm_medium: clean(body.utm_medium) || 'intro-form',
    utm_campaign: clean(body.utm_campaign) || 'read-the-introduction',
    referring_site: 'identity-tax.benoitmalige.com',
  };

  try {
    const response = await fetch(`https://api.beehiiv.com/v2/publications/${pubId}/subscriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const text = await response.text();
    if (!response.ok) {
      console.error('intro-subscribe: beehiiv error', response.status, text);
      return res.status(502).json({ error: 'Something went wrong. Please try again.' });
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('intro-subscribe: request failed', err);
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
