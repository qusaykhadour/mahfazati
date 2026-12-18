import type { ConfigContext, ExpoConfig } from 'expo/config';
import app from './app.json';

// The static manifest remains the only version source, including for the About card.
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: app.expo.name,
  slug: app.expo.slug,
  version: app.expo.version,
  android: { ...config.android, versionCode: app.expo.android.versionCode },
});
