'use strict';

const { cents, money, policy } = require('../srv/handlers/policy');
const { mapSupplier } = require('../srv/integrations/suppliers');
const {
  oauthClient,
  secureURL,
  readSupplier,
  SupplierMissing,
  SupplierUnavailable,
} = require('../srv/integrations/http');

module.exports = function cases(test, assert) {
  const thresholds = [
    ['9999.99', true, false],
    ['10000.00', false, false],
    ['50000.00', false, false],
    ['50000.01', false, true],
  ];
  for (const [amount, automatic, financeRequired] of thresholds) {
    test('classifies INR ' + amount, () => {
      assert.deepEqual(policy()(amount), { automatic, financeRequired });
    });
  }
  test('multiplies and formats paise exactly', () => {
    assert.equal(money(cents('123.45') * 3n), '370.35');
    assert.equal(money(cents('0.01')), '0.01');
    assert.throws(() => cents('1.001'));
    assert.throws(() => policy('55000', '50000'));
  });
  test('maps a valid external profile and rejects malformed profiles', () => {
    const source = {
      supplierCode: 'SUP-NEW',
      supplierName: ' Eastgrove ',
      active: true,
      unexpected: 'ignored',
    };
    assert.deepEqual(mapSupplier(source, 'SUP-NEW'), {
      supplierCode: 'SUP-NEW',
      supplierName: 'Eastgrove',
      contactEmail: null,
      contactPhone: null,
      address: null,
      active: true,
    });
    assert.throws(() => mapSupplier(source, 'SUP-OTHER'));
    assert.throws(() => mapSupplier({ ...source, contactEmail: 'bad' }, 'SUP-NEW'));
    assert.throws(() => mapSupplier({ ...source, active: 'true' }, 'SUP-NEW'));
  });
  test('rejects incomplete or insecure OAuth settings', () => {
    assert.throws(() => oauthClient({}, 'BPA'), /BPA_TOKEN_URL/);
    assert.throws(() => secureURL('http://example.test/oauth', 'TOKEN'), /HTTPS/);
    assert.throws(
      () => oauthClient({ BPA_TOKEN_URL: 'https://example.test/token' }, 'BPA'),
      /credentials/,
    );
  });
  test('requests and caches a client credentials access token', async () => {
    let calls = 0;
    const token = oauthClient(
      {
        BPA_TOKEN_URL: 'https://example.test/oauth',
        BPA_CLIENT_ID: 'fixture-client',
        BPA_CLIENT_SECRET: 'fixture-secret',
      },
      'BPA',
      async (url, options) => {
        calls++;
        assert.equal(url.host, 'example.test');
        assert.equal(options.body.get('grant_type'), 'client_credentials');
        assert.equal(options.method, 'POST');
        assert.match(options.headers.Authorization, /^Basic /);
        return Response.json({ access_token: 'fixture-token', expires_in: 120 });
      },
    );
    assert.equal(await token(), 'fixture-token');
    assert.equal(await token(), 'fixture-token');
    assert.equal(calls, 1);
  });
  test('retries transient upstream failures and does not retry a missing supplier', async () => {
    let calls = 0;
    await assert.rejects(
      () =>
        readSupplier(() => {
          calls++;
          throw Object.assign(new Error('Upstream detail'), { status: 503 });
        }),
      SupplierUnavailable,
    );
    assert.equal(calls, 2);
    await assert.rejects(
      () =>
        readSupplier(() => {
          calls++;
          throw new SupplierMissing();
        }),
      SupplierMissing,
    );
    assert.equal(calls, 3);
  });
};
