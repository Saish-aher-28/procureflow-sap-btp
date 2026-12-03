'use strict';

function secureURL(value, name) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Missing or invalid ' + name);
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error(name + ' must be an HTTPS URL without user information');
  }
  return url;
}

function oauthClient(env, prefix, request = fetch) {
  const url = secureURL(env[prefix + '_TOKEN_URL'], prefix + '_TOKEN_URL');
  const id = env[prefix + '_CLIENT_ID'];
  const secret = env[prefix + '_CLIENT_SECRET'];
  if (!id || !secret) throw new Error(prefix + ' client credentials are required');
  const encode = (value) => new URLSearchParams({ '': value }).toString().slice(1);
  const authorization =
    'Basic ' + Buffer.from(encode(id) + ':' + encode(secret)).toString('base64');
  let cached;
  return async () => {
    if (cached?.until > Date.now()) return cached.token;
    const response = await request(url, {
      method: 'POST',
      headers: { Authorization: authorization },
      body: new URLSearchParams({ grant_type: 'client_credentials' }),
      signal: AbortSignal.timeout(5000),
      redirect: 'error',
    });
    if (!response.ok) throw new Error('Token endpoint rejected the request');
    const data = await response.json();
    if (typeof data.access_token !== 'string' || !data.access_token)
      throw new Error('Invalid token response');
    cached = {
      token: data.access_token,
      until: Date.now() + (Number(data.expires_in) - 30) * 1000,
    };
    return cached.token;
  };
}

class SupplierUnavailable extends Error {}
class SupplierMissing extends Error {}

async function readSupplier(send, onRetry = () => {}) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await send();
    } catch (error) {
      if (error instanceof SupplierMissing) throw error;
      const status = error.status ?? error.response?.status;
      if (attempt || (status && status < 500 && status !== 429)) throw new SupplierUnavailable();
      onRetry();
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }
}

module.exports = { secureURL, oauthClient, readSupplier, SupplierUnavailable, SupplierMissing };
