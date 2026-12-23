# Firebase Security Rules Emulator Tests

These tests verify the active `firestore.rules` and `storage.rules` against the isolated local Firebase Emulator Suite (`demo-legalease-ai`, loopback `127.0.0.1` ports). They **never** connect to production Firebase or real user data.

They live in `tests-emulator/` (outside `tests/`) so `npm test` continues running unit and integration tests without requiring Java or running emulators.

## Prerequisites

- **Java JDK 25+** on `PATH` (or `JAVA_HOME` set) — required by `firebase-tools@16+` for Firestore and Storage emulators.
- **Node.js 24+** (already required by the project).
- **Firebase CLI & rules testing SDK** installed either globally, in CI, or in an isolated directory (no changes to root `package.json` required):
  ```bash
  # Example isolated install outside the repo (or run on a CI runner):
  npm --prefix <emulator-tools-dir> install --no-save firebase-tools@16.0.1 @firebase/rules-unit-testing@6.0.0 firebase@13.5.1
  ```

## Reproducible Run Command

From the repository root (replace `<emulator-tools-dir>` with your local tools directory or omit `EMULATOR_NODE_MODULES` if installed locally):

### Bash / macOS / Linux / CI
```bash
EMULATOR_NODE_MODULES="<emulator-tools-dir>/node_modules" \
  npx --prefix "<emulator-tools-dir>" firebase emulators:exec \
  --project demo-legalease-ai \
  --config firebase.emulator.json \
  --only auth,firestore,storage \
  "npx tsx --test tests-emulator/securityRules.test.ts"
```

### Windows PowerShell
```powershell
$env:EMULATOR_NODE_MODULES = "<emulator-tools-dir>\node_modules"
& "<emulator-tools-dir>\node_modules\.bin\firebase.cmd" emulators:exec `
  --project demo-legalease-ai `
  --config firebase.emulator.json `
  --only auth,firestore,storage `
  "npx tsx --test tests-emulator/securityRules.test.ts"
```

## Ports (from `firebase.emulator.json`)

- Auth: `127.0.0.1:9099`
- Firestore: `127.0.0.1:8080`
- Storage: `127.0.0.1:9199`
- Hub: `127.0.0.1:4400`
- Logging: `127.0.0.1:4500`
- Emulator UI: disabled
