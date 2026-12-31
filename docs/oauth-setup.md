# Email sign-in setup (Sinkur publisher only)

Customers never create developer apps. The Sinkur publisher registers one OAuth client per provider and ships the client IDs with each build. Until that is done, the **Connect Gmail** and **Connect Outlook** buttons stay disabled with an explanation. IMAP with an app password and file import work without any registration.

All flows are read-only, use PKCE with a loopback redirect (`http://127.0.0.1:<port>/api/oauth/callback`), and store refresh tokens in the operating system's credential store (macOS Keychain, Windows DPAPI, Linux Secret Service, or an encrypted file as a last resort). Access tokens live only in memory. Nothing is sent, deleted or modified.

## Google (Gmail)

1. In Google Cloud Console, create a project owned by the Sinkur business account.
2. Enable the **Gmail API**.
3. Configure the OAuth consent screen: external, app name "Sinkur", support email, privacy policy and terms URLs.
4. Add the scopes `openid`, `email` and `https://www.googleapis.com/auth/gmail.readonly`.
5. Create an OAuth client of type **Desktop app**. Google treats a desktop client secret as non-confidential.
6. Ship `SINKUR_GOOGLE_CLIENT_ID` and `SINKUR_GOOGLE_CLIENT_SECRET` with the build.

External blocker: `gmail.readonly` is a **restricted scope**. Before more than 100 users can sign in, Google requires app verification and an annual third-party security assessment (CASA). Until verification, add pilot users (for example A & B Decorating staff) as test users on the consent screen. Test-mode refresh tokens expire after 7 days, which shows up in Sinkur as "Reconnect needed".

## Microsoft (Outlook / Microsoft 365)

1. In the Microsoft Entra admin center, go to App registrations and create a new registration with these settings:
   - **Supported account types:** "Accounts in any organizational directory and personal Microsoft accounts".
   - **Platform:** "Mobile and desktop applications".
   - **Redirect URI:** `http://localhost`. Microsoft allows any port on loopback redirects for public clients. Also add `http://127.0.0.1/api/oauth/callback`.
2. Enable **Allow public client flows**. No client secret is needed.
3. Add the delegated permissions `openid`, `email`, `offline_access`, `User.Read` and `Mail.Read`.
4. Ship `SINKUR_MICROSOFT_CLIENT_ID` with the build. Optionally set `SINKUR_MICROSOFT_AUTHORITY_TENANT` (default `common`).

External blocker: publisher verification (Microsoft Partner Network ID) is recommended. Some customer tenants require admin consent for `Mail.Read`. Microsoft rotates refresh tokens, and Sinkur saves the newest one automatically.

## Testing without live accounts

Set `SINKUR_ENABLE_FIXTURE_MAIL=1` and `SINKUR_MAIL_FIXTURE_DIR=<dir>`. Each `<dir>/<address>/*.eml` file becomes a synthetic mailbox that you can add from Settings → Email accounts. The automated tests use synthetic Gmail and Graph API responses and synthetic `.eml` files only.
