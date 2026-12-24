const fs = require('node:fs');
const path = require('node:path');
const { withAndroidManifest } = require('@expo/config-plugins');

const policy = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <domain-config cleartextTrafficPermitted="false">
        <domain includeSubdomains="false">sp-today.com</domain>
        <domain includeSubdomains="false">www.sp-today.com</domain>
        <pin-set>
            <!--
              Strict certificate pinning for sp-today.com (HTTPS only, no user CA trust).
              The three GTS issuing-key SPKI pins below are mandatory and must not be
              removed or weakened.

              Rotation plan (reviewed 2026-12-25; next review 2027-03-25, then quarterly):
              1) Read the live chain (leaf -> intermediate -> root) and compute every
                 SPKI SHA-256 pin before touching this policy.
              2) Add the new GTS intermediate pin alongside the existing pins, deploy,
                 and verify the served chain before removing any retired pin.
              3) Never leave the set empty and never remove a pin before the replacement
                 chain is observed live. Re-check on any GTS chain announcement.
              Live chain observed 2026-12-25:
                sp-today.com -> WE1 -> GTS Root R4 -> GlobalSign Root CA (cross-sign).
              Current leaf uses WE1; WE2 and WR1 stay for GTS rotation and fallback.
              Expiry checkpoints: leaf 2027-02-03, cross-signed GTS Root R4 2028-01-28,
              GTS Root R4 intermediate 2029-02-20. Review no later than those dates.
            -->
            <pin digest="SHA-256">kIdp6NNEd8wsugYyyIYFsi1ylMCED3hZbSR8ZFsa/A4=</pin>
            <pin digest="SHA-256">vh78KSg1Ry4NaqGDV10w/cTb9VH3BQUZoCWNa93W/EY=</pin>
            <pin digest="SHA-256">yDu9og255NN5GEf+Bwa9rTrqFQ0EydZ0r1FCh9TdAW4=</pin>
            <!--
              Backup Root CA pin (added 2026-12-25): GTS Root R4 SPKI SHA-256, the root
              CA that anchors the currently served chain. This is a rotation bridge only:
              a root pin matches a wider set of certificates than the intermediate pins
              above, so remove it once the next rotation is verified and re-audit it at
              every quarterly review. Never remove the three strict pins for this one.
            -->
            <pin digest="SHA-256">mEflZT5enoR1FuXLgYYGqnVEoZvmf9c2bVBpiOjYQ0c=</pin>
        </pin-set>
    </domain-config>
</network-security-config>
`;
module.exports = function withRatePins(config) {
  return withAndroidManifest(config, mod => {
    const app = mod.modResults.manifest.application[0].$;
    const attr = 'android:networkSecurityConfig';
    const name = '@xml/mahfazati_rate_security';
    if (app[attr] && app[attr] !== name) throw Error('Conflicting Android network security policy');
    app[attr] = name;
    const dir = path.join(mod.modRequest.platformProjectRoot,'app/src/main/res/xml');
    fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,'mahfazati_rate_security.xml'),policy);
    return mod;
  });
};
module.exports.policy = policy;
