# HustleClickGH Android app

A Trusted Web Activity: the live site (https://www.hustleclickgh.com) running
full-screen as a Play Store app. Generated with Bubblewrap from
`twa-manifest.json`; the website side (manifest, icons, offline page,
`/.well-known/assetlinks.json`) lives in the Next.js app.

## Rebuild

Tools live outside the repo in `C:/Users/USER/android-tools` (JDK 17,
Android SDK, Bubblewrap in `bw/`). The upload signing key and its password are
in `C:/Users/USER/android-tools/keys/` and must never be committed.

```
cd android
# after changing twa-manifest.json (bump appVersionCode for every Play upload):
node C:/Users/USER/android-tools/bw/node_modules/@bubblewrap/cli/bin/bubblewrap.js update
node C:/Users/USER/android-tools/bw/node_modules/@bubblewrap/cli/bin/bubblewrap.js build
```

Outputs: `app-release-signed.apk` (install on a phone) and
`app-release-bundle.aab` (upload to Play Console).

## Full-screen check (no browser bar)

The app opens without Chrome's address bar only when
`https://www.hustleclickgh.com/.well-known/assetlinks.json` lists this app.
Set in Vercel: `ANDROID_APP_PACKAGE=com.hustleclickgh.app` and
`ANDROID_CERT_SHA256` = the upload key fingerprint (for test installs) plus,
after the first Play upload, the "App signing key" SHA-256 from Play Console
(Setup → App signing), comma-separated. Redeploy after changing them.
