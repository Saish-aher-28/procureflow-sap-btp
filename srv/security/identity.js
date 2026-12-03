'use strict';

async function employee(req, tx, entities, role) {
  if (!req.user.is(role)) req.reject(403);
  const person = await tx.run(
    SELECT.one.from(entities.Employees).where({
      login: req.user.id,
      active: true,
      role,
    }),
  );
  if (!person) req.reject(403, 'An active employee record with the required role is needed.');
  return person;
}

module.exports = { employee };
