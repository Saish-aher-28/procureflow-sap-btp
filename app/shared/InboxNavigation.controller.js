sap.ui.define(['sap/ui/core/mvc/ControllerExtension'], function (ControllerExtension) {
  'use strict';

  return ControllerExtension.extend('procureflow.shared.InboxNavigation', {
    override: {
      routing: {
        onBeforeNavigation({ bindingContext }) {
          const id = bindingContext?.getProperty('ID');
          if (!id) return false;
          this.base.getExtensionAPI().routing.navigateToRoute('RequestObject', { key: id });
          return true;
        },
      },
    },
  });
});
