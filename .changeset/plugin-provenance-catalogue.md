---
"freeter": minor
---

Plugins from npm are now checked against the npm registry's signature before they are downloaded. A version with a missing or invalid signature is refused, and so is any install while the registry's signing keys can't be fetched. The consent dialog shows that the signature was verified. It also shows the package's build provenance, if it has any, as an unverified claim ("built by GitHub Actions from repo@commit"). New in Settings → Plugins: **Browse plugins…** searches npm for packages with the `freeter-plugin` keyword and installs one through the usual checks, disabled. Plugins installed from npm now show "Update available: X → Y", with a count on the Plugins tab, when a newer version is out. Nothing is installed automatically. To turn the check off, use Settings → General → Updates → "Check plugins for updates".
