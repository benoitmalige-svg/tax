import Stripe from 'stripe';
import { getContact } from './_eden.js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

// Introduction-reader price: $10 off ($29 -> $19) for anyone who signed up for
// the free introduction. No deadline: it's a thank-you for reading, not a countdown.
// Eligibility is checked server-side against intro_signed_up_at on their Eden contact.
const INTRO_COUPON = process.env.STRIPE_COUPON_INTRO || 'intro-reader-19';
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

// Returns when this person asked for the free introduction (ms), or null.
async function introSignupTime(email) {
  const contact = await getContact(email);
  const at = contact && contact.fields && contact.fields.intro_signed_up_at;
  const ms = at ? Date.parse(at) : NaN;
  return Number.isFinite(ms) ? ms : null;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = parseBody(req);
  const wantsIntro = false; // $19 reader price retired: $29 for everyone
  const email = typeof body.email === 'string' ? body.email.trim().slice(0, 254) : '';

  let introEligible = false;
  if (wantsIntro) {
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ error: 'Please enter the email you used for the introduction.' });
    }
    try {
      const signedUp = await introSignupTime(email);
      if (signedUp) introEligible = true;
    } catch (err) {
      console.error('intro offer: eden lookup failed', err);
    }
    if (!introEligible) {
      return res.status(200).json({ expired: true });
    }
  }

  if (USE_EDEN) {
    const qs = new URLSearchParams();
    if (introEligible) qs.set('code', EDEN_INTRO_CODE);
    // A/B test of the page: tag the sale with the version the buyer saw.
    const variant = body.variant === 'b' ? 'b' : body.variant === 'a' ? 'a' : '';
    if (variant) { qs.set('utm_source', 'identity-tax-page'); qs.set('utm_medium', 'version-' + variant); }
    const source = typeof body.source === 'string' ? body.source.replace(/[^a-z0-9_-]/gi, '').slice(0, 40) : '';
    if (variant && source) qs.set('utm_campaign', source);
    // Which button on the page started checkout (hero, mid, sticky, end).
    const where = typeof body.where === 'string' ? body.where.replace(/[^a-z]/g, '').slice(0, 12) : '';
    if (variant && where) qs.set('utm_content', where);
    const q = qs.toString();
    const url = q ? `${EDEN_CHECKOUT_URL}?${q}` : EDEN_CHECKOUT_URL;
    return res.status(200).json({ url });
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

    if (introEligible) {
      params.discounts = [{ coupon: INTRO_COUPON }];
      params.customer_email = email;
      params.metadata.offer = 'intro-reader-19';
      params.custom_text.submit.message = 'Introduction-reader price: $19 one-time (normally $29) for the complete digital edition of The Identity Tax (PDF and EPUB), including a private invitation to read my essay Purpose. Read Act One; if it does not land, reply to any email for a full refund. No subscription.';
    }

    const session = await stripe.checkout.sessions.create(params);
    res.status(200).json({ url: session.url });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to start checkout' });
  }
}
