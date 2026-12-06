'use strict';

module.exports = {
  async status({ homey }) { return homey.app.status(); },
  async molnStatus({ homey }) { return homey.app.molnStatus(); },
  async molnStart({ homey }) { return homey.app.molnStart(); },
  async molnKod({ homey, body }) { return homey.app.molnKod(body && body.kod); },
  async molnUt({ homey }) { return homey.app.molnUt(); },
  async molnUtforska({ homey, body }) { return homey.app.molnUtforska(body && body.sokvag, body && body.max); },
};
