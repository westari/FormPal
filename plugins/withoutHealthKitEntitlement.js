// TEMPORARY. The dev provisioning profile for com.athlt.formpal has no HealthKit capability, and the
// non-interactive GitHub build can't add it (same reason Push and Sign in with Apple are stripped). Without
// this, the archive fails. HealthKit calls fail calmly at runtime until then.
// To turn HealthKit on: enable HealthKit on the App ID in the Apple Developer portal, let EAS regenerate the
// profile, then delete this plugin and its line in app.json.
const { withEntitlementsPlist } = require('expo/config-plugins');

module.exports = function withoutHealthKitEntitlement(config) {
  return withEntitlementsPlist(config, (c) => {
    delete c.modResults['com.apple.developer.healthkit'];
    delete c.modResults['com.apple.developer.healthkit.access'];
    delete c.modResults['com.apple.developer.healthkit.background-delivery'];
    return c;
  });
};
