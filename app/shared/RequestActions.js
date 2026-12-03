sap.ui.define([], function () {
  'use strict';

  return {
    timeline(context) {
      const id = context?.getProperty('ID');
      const scope = location.pathname.split('/')[2];
      if (id && ['employee', 'manager', 'finance'].includes(scope))
        location.assign('../timeline/index.html?' + new URLSearchParams({ scope, id }));
    },
  };
});
