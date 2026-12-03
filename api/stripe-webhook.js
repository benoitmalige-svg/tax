import Stripe from 'stripe';
import crypto from 'crypto';
import { addContact, setFields, getContact, grantAccess, tagNames } from './_eden.js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

export const config = {
  api: {
    bodyParser: false,
  },
};

function buffer(readable) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    readable.on('data', (chunk) => chunks.push(chunk));
    readable.on('end', () => resolve(Buffer.concat(chunks)));
    readable.on('error', reject);
  });
}

function generateAddressToken(email) {
  const secret = process.env.ADDRESS_TOKEN_SECRET;
  const payload = Buffer.from(email, 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

const IDENTITY_TAX_EDEN_PRODUCT = process.env.EDEN_PRODUCT_IDENTITY_TAX || '632892ce-94e6-401c-a7cc-f177e1d15183';
const LES_ESSAIS_TAG = 'les-essais-member';
const SYMPOSIUM_EDEN_PRODUCT = process.env.EDEN_PRODUCT_SYMPOSIUM || '1e633043-cc36-40a6-b73b-d15ea02a0ddf';

// Historical October Experience buyers: tag + address token on the Eden contact.
async function addOctoberToEden(email) {
  await addContact(email, { tags: ['identity-tax-oct-purchased'] });
  await setFields(email, { address_token: generateAddressToken(email), shipping_address_complete: 'no' });
}

// Identity Tax digital edition bought through Stripe:
// give access to the book on Eden (the files live there), then tag the contact,
// which starts the Eden "Identity Tax – book-only delivery" email.
async function addBookOnlyToEden(email, name) {
  try {
    await grantAccess(email, IDENTITY_TAX_EDEN_PRODUCT, { name, sendEmail: false });
  } catch (err) {
    console.error('Eden book access failed:', err);
  }
  await addContact(email, { name, tags: ['identity-tax-book-only-purchased'] });
}

// Les Essais: tag the member, which starts the Eden welcome sequence.
// Skip anyone already tagged so renewals and resends never send a second welcome.
async function addLesEssaisToEden(email, name) {
  const existing = await getContact(email).catch(() => null);
  if (tagNames(existing).includes(LES_ESSAIS_TAG)) {
    console.log('Les Essais: contact already tagged, skipping duplicate welcome');
    return;
  }
  // Symposium access on Eden (included with membership); the welcome email links to it.
  try {
    await grantAccess(email, SYMPOSIUM_EDEN_PRODUCT, { name, sendEmail: false });
  } catch (err) {
    console.error('Eden Symposium access failed:', err);
  }
  await addContact(email, { name, tags: [LES_ESSAIS_TAG] });
}

// Products that should receive the (historical) October Experience flow.
// Matched by Stripe product ID, never by price.
const OCTOBER_PRODUCT_IDS = new Set([
  'prod_VHxhlkz6fW16Ko', // The Identity Tax + October
  'prod_VPXoEGESr08m5s', // The October Experience — Late Entry
]);

async function isOctoberPurchase(sessionId) {
  const items = await stripe.checkout.sessions.listLineItems(sessionId, { limit: 10 });
  return items.data.some((li) => li.price && OCTOBER_PRODUCT_IDS.has(li.price.product));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  let event;

  try {
    const rawBody = await buffer(req);
    const signature = req.headers['stripe-signature'];
    event = stripe.webhooks.constructEvent(
      rawBody,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    console.error('Webhook signature verification failed:', err.message);
    return res.status(400).json({ error: 'Invalid signature' });
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    const email =
      (session.customer_details && session.customer_details.email) ||
      session.customer_email;

    console.log('DEBUG checkout.session.completed email:', email);

    if (email) {
      const meta = session.metadata || {};

      const name = (session.customer_details && session.customer_details.name) || undefined;

      if (meta.product === 'identity-tax-book-only') {
        try {
          await addBookOnlyToEden(email, name);
        } catch (err) {
          console.error('Eden book-only sync failed:', err);
        }
      } else if (meta.business === 'les-essais') {
        console.log('Les Essais checkout received:', session.id);
        try {
          await addLesEssaisToEden(email, name);
        } catch (err) {
          console.error('Eden Les Essais sync failed:', err);
        }
      } else {
        let october = false;
        try {
          october = await isOctoberPurchase(session.id);
        } catch (err) {
          console.error('Line-item lookup failed; skipping Eden for', session.id, err);
        }

        if (october) {
          try {
            await addOctoberToEden(email);
          } catch (err) {
            console.error('Eden October sync failed:', err);
          }
        } else {
          console.log('Unhandled checkout; no email action:', session.id);
        }
      }
    } else {
      console.error('No email found on checkout session', session.id);
    }
  }

  res.status(200).json({ received: true });
}
