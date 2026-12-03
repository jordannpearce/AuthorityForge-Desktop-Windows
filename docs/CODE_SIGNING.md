# Code signing — removing "Unknown publisher"

Windows SmartScreen shows **"Windows protected your PC … Unknown publisher"** for any installer that
isn't digitally signed. The publisher name in that dialog comes **only** from the code-signing
certificate — not from the app's settings — so the fix is to sign every build as **Pearce Studios LLC**.

The build workflow already signs automatically once the settings below exist. Until then it builds
unsigned and shows a warning in the Actions run.

## 1. Create the signing account (Azure Artifact Signing, ~$9.99/month)

1. Use a **paid** Azure subscription (free/trial subscriptions aren't supported).
2. Azure portal → create an **Artifact Signing account** (formerly "Trusted Signing"). Note the
   account name and its **endpoint** (shown on the account, e.g. `https://eus.codesigning.azure.net`).
3. In the account → **Identity validation** → *New* → **Organization**, legal name
   **Pearce Studios LLC**, with matching business records. Microsoft reviews this (usually a few
   business days). The certificate's publisher is exactly the validated legal name.
4. After it's approved → **Certificate profiles** → *Create* → **Public Trust**. Note the profile name.

## 2. Let GitHub Actions sign

1. Azure portal → **Microsoft Entra ID → App registrations → New registration** (e.g. `authorityforge-signing`).
   Copy the **Application (client) ID** and **Directory (tenant) ID**; under *Certificates & secrets*
   create a **client secret**.
2. On the Artifact Signing account → **Access control (IAM)** → add role assignment
   **Artifact Signing Certificate Profile Signer** to that app registration.
3. GitHub repo → *Settings → Secrets and variables → Actions*:
   - **Secrets:** `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, `AZURE_TENANT_ID`
   - **Variables:** `AZURE_SIGNING_ENDPOINT`, `AZURE_SIGNING_ACCOUNT`, `AZURE_SIGNING_PROFILE`
4. Re-run the **Build Windows app** workflow. The "Verify signatures" step confirms the app
   `.exe`, the setup `.exe` and the `.msi` are all signed by Pearce Studios LLC.

## 3. What to expect

- Signed installers show **Publisher: Pearce Studios LLC** instead of "Unknown publisher".
- SmartScreen reputation still builds with downloads: for the first while a signed installer can
  still show the blue screen (now with your company name) until enough people have installed it.
  This applies to every standard (non-EV) certificate.
- **Microsoft Store:** apps installed from the Store don't show SmartScreen at all. The Store build
  must also be signed (the same pipeline signs it).

Alternative: buy an OV/EV code-signing certificate from a CA (DigiCert, Sectigo, SSL.com…) and
use its cloud-signing tool in `signCommand` instead — the workflow's `Set up code signing` step is
the only part to change.
