const fs = require('node:fs');
const path = require('node:path');
const { withAndroidManifest } = require('@expo/config-plugins');

const policy = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <domain-config cleartextTrafficPermitted="false">
        <domain includeSubdomains="false">sp-today.com</domain>
        <domain includeSubdomains="false">www.sp-today.com</domain>
        <pin-set>
            <!-- GTS issuing keys WE1, WE2 and WR1. Review before CA rotation. -->
            <pin digest="SHA-256">kIdp6NNEd8wsugYyyIYFsi1ylMCED3hZbSR8ZFsa/A4=</pin>
            <pin digest="SHA-256">vh78KSg1Ry4NaqGDV10w/cTb9VH3BQUZoCWNa93W/EY=</pin>
            <pin digest="SHA-256">yDu9og255NN5GEf+Bwa9rTrqFQ0EydZ0r1FCh9TdAW4=</pin>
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
