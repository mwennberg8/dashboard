'use strict';

module.exports = {
  async status({ homey }) {
    return homey.app.status();
  },
};
