// Copyright © 2026 Qusay Khadour. All Rights Reserved.
const { TestEnvironment } = require('jest-environment-node');

// Jest gives each suite a copy of process.env. Set TZ on the test worker so
// native Date uses the requested zone, then restore it before the next suite.
module.exports = class CalendarEnvironment extends TestEnvironment {
  async setup() {
    await super.setup();
    this.originalZone = process.env.TZ;
    this.deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    this.global.setDeviceTimeZone = zone => { process.env.TZ = zone; };
  }

  async teardown() {
    // On Windows, deleting TZ alone can leave the last zone active in Date.
    process.env.TZ = this.originalZone ?? this.deviceZone;
    if (this.originalZone === undefined) delete process.env.TZ;
    await super.teardown();
  }
};
