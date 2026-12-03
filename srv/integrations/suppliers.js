'use strict';

const { secureURL, oauthClient, readSupplier, SupplierMissing } = require('./http');

const codePattern = /^[A-Z0-9-]{2,20}$/;

function mapSupplier(payload, code) {
  const { supplierCode, supplierName, contactEmail, contactPhone, address, active } = payload ?? {};
  if (
    supplierCode !== code ||
    !codePattern.test(supplierCode) ||
    typeof supplierName !== 'string' ||
    !supplierName.trim() ||
    supplierName.length > 120 ||
    typeof active !== 'boolean' ||
    (contactEmail != null &&
      (typeof contactEmail !== 'string' ||
        contactEmail.length > 255 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail))) ||
    (contactPhone != null &&
      (typeof contactPhone !== 'string' || !/^[+0-9 ()-]{3,40}$/.test(contactPhone))) ||
    (address != null && (typeof address !== 'string' || address.length > 255))
  ) {
    throw new Error('Invalid supplier profile');
  }
  return {
    supplierCode,
    supplierName: supplierName.trim(),
    contactEmail: contactEmail ?? null,
    contactPhone: contactPhone ?? null,
    address: address ?? null,
    active,
  };
}

async function fetchJSON(url, headers) {
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(3000),
    redirect: 'error',
  });
  if (response.status === 404) throw new SupplierMissing();
  if (!response.ok)
    throw Object.assign(new Error('Supplier HTTP failure'), { status: response.status });
  return response.json();
}

function supplierProvider(env, production) {
  let get;
  if (!production) {
    const port = Number(env.SUPPLIER_PORT ?? 8081);
    if (!Number.isInteger(port) || port < 1 || port > 65535)
      throw new Error('Invalid SUPPLIER_PORT');
    get = (code) => fetchJSON('http://127.0.0.1:' + port + '/suppliers/' + code);
  } else if (env.SUPPLIER_DESTINATION) {
    const { executeHttpRequest } = require('@sap-cloud-sdk/http-client');
    const path = env.SUPPLIER_RESOURCE_PATH ?? '/suppliers';
    if (!/^\/[\w/-]+$/.test(path) || path.startsWith('//'))
      throw new Error('Invalid supplier resource path');
    get = async (code) => {
      try {
        const { data } = await executeHttpRequest(
          { destinationName: env.SUPPLIER_DESTINATION },
          {
            method: 'GET',
            url: path.replace(/\/$/, '') + '/' + code,
            timeout: 3000,
            maxRedirects: 0,
          },
        );
        return data;
      } catch (error) {
        if (error.response?.status === 404) throw new SupplierMissing();
        throw error;
      }
    };
  } else {
    const url = secureURL(env.SUPPLIER_URL, 'SUPPLIER_URL');
    if (url.search || url.hash)
      throw new Error('SUPPLIER_URL must be a resource base without query or fragment');
    const token = oauthClient(env, 'SUPPLIER');
    get = async (code) =>
      fetchJSON(url.href.replace(/\/$/, '') + '/' + code, {
        Authorization: 'Bearer ' + (await token()),
      });
  }
  return async (code, onRetry) => mapSupplier(await readSupplier(() => get(code), onRetry), code);
}

module.exports = { supplierProvider, codePattern, mapSupplier };
