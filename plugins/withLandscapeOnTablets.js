// Android 16 (API 36) ignores an app's orientation lock on screens 600dp and wider,
// which is every 8-11" tablet, so the kitchen app would rotate to portrait. This
// property opts the app out and keeps it in landscape. It is a stopgap from Google:
// apps targeting API 37 can no longer opt out, so the layout must cope with portrait
// before the app moves to that target.
const { withAndroidManifest, AndroidConfig } = require("expo/config-plugins");

const PROPERTY = "android.window.PROPERTY_COMPAT_ALLOW_RESTRICTED_RESIZABILITY";

module.exports = function withLandscapeOnTablets(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    app.property = (app.property || []).filter((p) => p.$?.["android:name"] !== PROPERTY);
    app.property.push({ $: { "android:name": PROPERTY, "android:value": "true" } });
    return cfg;
  });
};
