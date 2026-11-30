import Stripe from 'stripe';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

// Introduction-reader price: $10 off ($29 -> $19) for 48 hours after someone
// signs up for the free introduction. Eligibility is checked server-side against
// the subscriber's beehiiv signup time, so the deadline is real.
const INTRO_COUPON = process.env.STRIPE_COUPON_INTRO || 'intro-reader-19';
const INTRO_WINDOW_MS = 48 * 60 * 60 * 1000;
const INTRO_GRACE_MS = 60 * 60 * 1000; // 1h grace for people mid-checkout
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Book checkout now runs on Eden (upsell to the Double Entry Protocol after purchase).
// Set BOOK_CHECKOUT=stripe in Vercel to switch back to the old Stripe checkout.
const EDEN_CHECKOUT_URL = 'https://thesecondlife.eden.so/checkout/the-identity-tax';
const EDEN_INTRO_CODE = 'INTROREADER'; // Eden discount code: $10 off ($29 -> $19)
const USE_EDEN = process.env.BOOK_CHECKOUT !== 'stripe';

function parseBody(req) {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  return req.body;
}

// Returns the signup time (ms) of an active beehiiv subscriber, or null.
async function introSignupTime(email) {
  const pubId = process.env.BEEHIIV_PUBLICATION_ID;
  const apiKey = process.env.BEEHIIV_API_KEY;
  if (!pubId || !apiKey) return null;
  const url = `https://api.beehiiv.com/v2/publications/${pubId}/subscriptions/by_email/${encodeURIComponent(email)}`;
  const r = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` } });
  if (!r.ok) return null;
  const json = await r.json().catch(() => ({}));
  const sub = json && json.data;
  if (!sub || !sub.created) return null;
  return Number(sub.created) * 1000;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = parseBody(req);
  const wantsIntro = body.offer === 'intro';
  const email = typeof body.email === 'string' ? body.email.trim().slice(0, 254) : '';

  let introDeadline = null;
  if (wantsIntro) {
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ error: 'Please enter the email you used for the introduction.' });
    }
    try {
      const signedUp = await introSignupTime(email);
      if (signedUp && Date.now() - signedUp <= INTRO_WINDOW_MS + INTRO_GRACE_MS) {
        introDeadline = signedUp + INTRO_WINDOW_MS;
      }
    } catch (err) {
      console.error('intro offer: beehiiv lookup failed', err);
    }
    if (!introDeadline) {
      return res.status(200).json({ expired: true });
    }
  }

  if (USE_EDEN) {
    const url = introDeadline ? `${EDEN_CHECKOUT_URL}?code=${EDEN_INTRO_CODE}` : EDEN_CHECKOUT_URL;
    return res.status(200).json({ url, deadline: introDeadline });
  }

  try {
    const params = {
      mode: 'payment',
      line_items: [
        { price: process.env.STRIPE_PRICE_BOOK_ONLY, quantity: 1 },
      ],
      metadata: {
        product: 'identity-tax-book-only',
      },
      success_url: `${req.headers.origin}/?success=true&product=book-only`,
      cancel_url: `${req.headers.origin}/?canceled=true`,
      custom_text: {
        submit: {
          message: '$29 one-time for the complete digital edition of The Identity Tax (PDF and EPUB), including a private invitation to read my philosophical essay on purpose. Immediate book access by email. No subscription, no recurring charge.',
        },
      },
    };

    if (introDeadline) {
      params.discounts = [{ coupon: INTRO_COUPON }];
      params.customer_email = email;
      params.metadata.offer = 'intro-reader-19';
      params.custom_text.submit.message = 'Introduction-reader price: $19 one-time (normally $29) for the complete digital edition of The Identity Tax (PDF and EPUB), including a private invitation to read my essay Purpose. Read Act One; if it does not land, reply to any email for a full refund. No subscription.';
    }

    const session = await stripe.checkout.sessions.create(params);
    res.status(200).json({ url: session.url, deadline: introDeadline });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to start checkout' });
  }
}
