import { setFields } from './_eden.js';
import crypto from 'crypto';

function verifyAddressToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) {
    throw new Error('Malformed token');
  }
  const [payload, sig] = token.split('.');
  const secret = process.env.ADDRESS_TOKEN_SECRET;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  if (sig !== expected) {
    throw new Error('Invalid token signature');
  }
  return Buffer.from(payload, 'base64url').toString('utf8');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const {
      token,
      fullName,
      addressLine1,
      addressLine2,
      city,
      state,
      postalCode,
      country,
    } = req.body || {};

    if (!token) {
      return res.status(400).json({ error: 'Missing token' });
    }
    if (!fullName || !addressLine1 || !city || !state || !postalCode || !country) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    let email;
    try {
      email = verifyAddressToken(token);
    } catch (err) {
      console.error('Address token verification failed:', err.message);
      return res.status(400).json({ error: 'Invalid or expired link' });
    }

    try {
      await setFields(email, {
        mailing_full_name: fullName,
        mailing_address_line_1: addressLine1,
        mailing_address_line_2: addressLine2 || '',
        mailing_city: city,
        mailing_state: state,
        mailing_postal_code: postalCode,
        mailing_country: country,
        shipping_address_complete: 'yes',
      });
    } catch (err) {
      console.error('submit-address: eden failed', err);
      return res.status(502).json({ error: 'Failed to save address' });
    }

    return res.status(200).json({ success: true });
  } catch (err) {
    console.error('submit-address error:', err);
    return res.status(500).json({ error: 'Unexpected server error' });
  }
}
