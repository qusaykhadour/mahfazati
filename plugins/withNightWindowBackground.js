// Copyright © 2026 Qusay Khadour. All Rights Reserved.

const { AndroidConfig, withAndroidColorsNight } = require('expo/config-plugins');

// Expo SystemUI sets AppTheme's android:windowBackground to this resource.
// Supply its night qualifier alongside the separate, native splash resource.
module.exports = (config, { backgroundColor }) => withAndroidColorsNight(config, mod => {
  mod.modResults = AndroidConfig.Colors.assignColorValue(mod.modResults, {
    name: 'activityBackground',
    value: backgroundColor,
  });
  return mod;
});
