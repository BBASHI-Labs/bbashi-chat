// electron-builder's signing hook: every .exe it makes (the app, the installer, the uninstaller) is signed
// as BBASHI GmbH through Azure Artifact Signing with jsign, timestamped. AZURE_TOKEN comes from
// desktop/release.sh; UNSIGNED=1 skips it (test builds).
const { execFileSync } = require("node:child_process");

module.exports = async function sign(configuration) {
  const file = configuration.path;
  if (process.env.UNSIGNED === "1") { console.log(`(not signing ${file})`); return; }
  execFileSync("java", ["-jar", "/opt/jsign.jar", "--storetype", "TRUSTEDSIGNING", "--keystore", "swn.codesigning.azure.net",
    "--storepass", "env:AZURE_TOKEN", "--alias", "bbashi-signing/bbashi-public",
    "--tsaurl", "http://timestamp.acs.microsoft.com", "--tsmode", "RFC3161", "--replace", file], { stdio: "inherit" });
};
