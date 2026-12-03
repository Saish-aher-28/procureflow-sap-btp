sap.ui.define([], function () {
  'use strict';
  return {
    open: function () {
      window.location.assign('../request/index.html');
    },
    edit: function (context) {
      const id = context?.getProperty('ID');
      if (id && context.getProperty('status') === 'DRAFT')
        window.location.assign('../request/index.html?draft=' + encodeURIComponent(id));
    },
  };
});
