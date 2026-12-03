'use strict';

function cents(value) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
  if (!match) throw new Error('Expected a nonnegative decimal with at most two fractional digits');
  return BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0'));
}

function money(value) {
  return value / 100n + '.' + String(value % 100n).padStart(2, '0');
}

function policy(autoLimit = '10000', financeLimit = '50000') {
  const auto = cents(autoLimit);
  const finance = cents(financeLimit);
  if (auto === 0n || auto > finance) throw new Error('Invalid approval thresholds');
  return (total) => ({
    automatic: cents(total) < auto,
    financeRequired: cents(total) > finance,
  });
}

module.exports = { cents, money, policy };
