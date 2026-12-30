# The desktop app

Nootion for Windows, macOS and Linux, in `apps/desktop`. It is a [Tauri 2](https://tauri.app) app: a small native
program in Rust that shows the system's own web view (WebView2 on Windows, WebKit on macOS and Linux), so an
installer weighs a few megabytes. The same app is built for Android, for Googlebooks (see [Googlebooks](#googlebooks)).

- [What it does today](#what-it-does-today)
- [How it works](#how-it-works)
- [Running it from the code](#running-it-from-the-code)
- [Building the installers](#building-the-installers)
- [Signing](#signing)
- [Googlebooks](#googlebooks)
- [What comes next](#what-comes-next)

## What it does today

- **Connect to a server.** The first window asks for the address of a Nootion server (`notes.example.org`,
  `http://192.168.1.20:3000`). The app checks that a Nootion server answers there (`/api/health`) before saving it.
  Without `https://` or `http://`, it tries HTTPS first, then HTTP; a server without HTTPS outside this computer gets
  a warning before connecting.
- **On this computer.** *Open* under "On this computer" starts Nootion on the computer itself, with no server and no
  connection needed, and signs in at once (no account to create, no password). It is the same Nootion as on a server,
  run in the background by the app; quitting the app stops it.
- **Sync with a server.** On this computer, *Sync* (bottom of the sidebar) links spaces of a Nootion server: type its
  address, sign in there and pick the spaces. They come to the computer, work without a connection, and changes made
  on either side are merged every few seconds when the server can be reached, attached files and comments included.
  Who has access to a space is still managed on the server.
- **Several servers.** Each one is kept with a name; *Nootion > Switch server…* (Ctrl/Cmd+Shift+O) goes back to the
  list. The last server opens by itself at start.
- **Like the browser, in its own window.** The interface is the server's own web app: sign-in (password, SSO, 2FA,
  passkeys where the system's web view offers them, as on Windows), updates of the server and the offline mode work as in a browser. Sessions are kept between launches.
- **Native touches.** A loading screen while the app opens; launcher and menus in English, French, German, Spanish,
  Italian or Russian (from the system's language), copy and paste shortcuts on macOS,
  zoom (Ctrl/Cmd + = / - / 0), reload, one window only (launching again brings it to the front), size and position
  remembered, links that open a new tab go to the default browser.

## How it works

```
apps/desktop/
  launcher/           The server picker: plain HTML, CSS and JavaScript, no build step.
  src-tauri/
    src/lib.rs        The window, the commands the picker calls, links to the browser.
    src/profiles.rs   The saved servers (profiles.json in the app's config folder).
    src/probe.rs      Checking an address before saving it.
    src/menu.rs       The menu bar.
    capabilities/     What the picker may call.
    tauri.conf.json   Name, identifier, icons, installers. The version is read from apps/desktop/package.json.
```

The window first shows `launcher/`, then loads the chosen server's address.

**On this computer**, the app runs Nootion's own server (`apps/server`) with a Node binary it ships, in the
background (`src/local.rs`):

- It listens on `127.0.0.1` only, on a port chosen at the first launch and kept: the web app's session and offline
  data belong to that address.
- Its data (database and files) lives in `local/data` in the app's data folder (`%APPDATA%\app.nootion.desktop`,
  `~/Library/Application Support/app.nootion.desktop`, `~/.local/share/app.nootion.desktop`), next to its log
  (`local/server.log`) and its settings (`local/settings.json`: the port, and the `APP_SECRET` drawn at the first
  launch).
- Signing in needs no password: at each launch the app gives the server a random token (`NOOTION_DESKTOP_TOKEN`),
  asks it for a one-time ticket with that token, then opens `/api/desktop/session?ticket=…`, which signs in to the
  computer's account (created at the first launch). See `apps/server/src/routes/desktop.ts`. The token never reaches
  the web view; a server started without it has none of these routes.
- Plugins are read from `local/data/plugins`, as from `/data/plugins` on a server: install them from
  Administration › Plugins (a .zip), or copy their folder there and click "Look for new plugins". The menu
  **Nootion › Open plugins folder** (`src/menu.rs`) creates the folder if needed and opens it in the system's file
  manager; it is greyed out in builds without the local server. See [PLUGINS.md](PLUGINS.md#installing-a-plugin).
- Quitting asks the server to close its database (`/api/desktop/quit`); if the app crashes, the server notices that
  its parent is gone and stops within 5 seconds.

### Sync

Any Nootion records, in `sync_changes`, every change made to the pages, database columns, views, attached files,
comment threads and comments of a space (SQLite triggers, `migrations/0034_sync.sql` and `0035_sync_comments.sql`),
with the time of each field and each cell; what existed before is recorded once by the migration. Two routes give and take
them, for the members of the space: `GET /api/sync/:space/changes?since=…` and `POST /api/sync/:space/push`
(`apps/server/src/routes/sync.ts`). Merging (`apps/server/src/sync.ts`) keeps the latest change of each field or cell,
and merges the text of pages as the live editor does (Yjs), so that two people writing in the same page both keep
what they wrote. A change is never sent back to where it came from. Files are uploaded before the push that adds
them (`PUT /api/sync/:space/attachments/:id`) and downloaded from `/api/attachments/:id`. A push can only add, change
or delete the pusher's own comments.

The people named by the changes come with them: the computer gets a disabled account, which can't sign in, for each
author it doesn't know, and the account the space was linked with on the server is taken as the computer's own.

The computer's Nootion links a space through the server's OAuth, as Claude's connectors do
(`apps/server/src/desktop-sync.ts`): it registers as an app, opens the server's consent page, and gets back a token
limited to the spaces picked there (stored encrypted with `APP_SECRET`). The space is created on the computer with the
same id, then synced every 20 seconds, and 4 seconds after a change made on the computer. *Stop syncing* forgets the
token on both sides and keeps the space, as it is, on the computer.

`scripts/prepare-local-server.mjs` gathers what is shipped, before each build: the server with its production
dependencies and the web app in `local-server/`, and Node (checked against its published checksum) in
`src-tauri/binaries/`. It runs by itself before `tauri build` and `tauri dev`. **Pages from a server get no access to the
app**: Tauri only lets the built-in picker call the app's commands (`capabilities/default.json` lists local pages
only), and a page from a server that tries is refused. A Nootion server, or a page pretending to be one, can't read
the list of servers or open anything on the computer.

Saved servers live in `profiles.json`, in `%APPDATA%\app.nootion.desktop` (Windows),
`~/Library/Application Support/app.nootion.desktop` (macOS) or `~/.config/app.nootion.desktop` (Linux). No password
is stored there: the session is the web view's cookie, as in a browser.

## Running it from the code

Rust (stable, 1.90 or newer) and, on Linux, the WebKitGTK libraries:

```sh
# Debian, Ubuntu
sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libayatana-appindicator3-dev
```

Windows needs WebView2 (already there on Windows 10 and 11) and the Visual Studio C++ build tools; macOS needs the
Xcode command line tools. See [Tauri's prerequisites](https://tauri.app/start/prerequisites/).

```sh
pnpm install
pnpm --filter @nootion/desktop desktop:dev     # the app, with a server to connect to (pnpm dev runs one on :5173)
cd apps/desktop/src-tauri && cargo test        # tests of the Rust side
```

## Building the installers

`pnpm --filter @nootion/desktop desktop:build` builds the installers of the current system in
`apps/desktop/src-tauri/target/release/bundle/`.

For the three systems at once, push a tag: the [Desktop workflow](../.github/workflows/desktop.yml) builds them on
GitHub Actions. The tag of a Nootion release (`v3.5.0`) attaches them to that release on GitHub, created as a draft
if it doesn't exist yet. A `desktop-v…` tag builds them for a test, in a separate draft pre-release.

```sh
git tag desktop-v3.5.0-test && git push github desktop-v3.5.0-test
```

| System  | Files                                    |
| ------- | ---------------------------------------- |
| Windows | `.exe` (installs for the user), `.msi`   |
| macOS   | `.dmg`, one for Apple chips, one for Intel |
| Linux   | `.AppImage`, `.deb`, `.rpm`              |
| Android | `.apk` (Googlebooks, Intel and Arm)      |

"Run workflow" on the Actions tab builds them too, without a release: they are kept as the run's artifacts. On a
public repository, GitHub Actions runners (macOS included) cost nothing.

## Signing

Unsigned, Windows shows a SmartScreen warning ("More info > Run anyway") and macOS refuses to open the app at
first (right-click > Open, or System Settings > Privacy & Security > Open Anyway). The Desktop workflow signs both
once their settings exist in the repository (Settings > Secrets and variables > Actions).

### macOS

An Apple Developer account, a "Developer ID Application" certificate and four secrets: `APPLE_CERTIFICATE` (the
certificate with its private key, as a .p12 file in base64), `APPLE_CERTIFICATE_PASSWORD` (the .p12's password),
`APPLE_ID` (the Apple account's e-mail) and `APPLE_PASSWORD` (an app-specific password from account.apple.com, for
notarization). The signing identity and the team ID are read from the certificate. The workflow signs the local
server's native modules, then the app and Node with the hardened runtime
([Entitlements.plist](../apps/desktop/src-tauri/Entitlements.plist): Node compiles JavaScript as it runs), and has
Apple notarize it: a green build means Apple accepted it. The certificate can be made without a Mac, with OpenSSL.

### Windows

[SignPath Foundation](https://signpath.org) signs open source projects for free, with its own certificate. The
installers are built on GitHub Actions, sent to SignPath, and the signed ones replace them in the release (or in the
run's artifacts). Setting it up, once SignPath has accepted the project:

1. On SignPath, the project `nootion` with:
   - its repository linked through the SignPath GitHub app (trusted build system: GitHub.com);
   - an artifact configuration `windows-installers`, whose content is
     [.signpath/artifact-configuration.xml](../.signpath/artifact-configuration.xml);
   - the signing policies `test-signing` (builds without a release tag) and `release-signing` (tags `v1.2.3`),
     the latter approved by a person for each release.
2. In the repository: the secret `SIGNPATH_API_TOKEN` (a SignPath CI user's token, submitter on both policies) and
   the variable `SIGNPATH_ORGANIZATION_ID`. Without that variable, Windows installers stay unsigned.

A release waits on GitHub until its signing request is approved on SignPath (two hours at most). The setup program
and the .msi are signed; the app it installs isn't yet, which SmartScreen doesn't check.

## Googlebooks

Googlebooks, Google's laptops, run Android apps; their Linux terminal shows graphical apps in a single window only.
So the Desktop workflow also builds the app for Android: one `.apk` for Intel and Arm processors, installed by
opening it on the Googlebook. The web app is also a PWA, which Chrome on a Googlebook can install without it.

- It connects to Nootion servers, as on a computer. "On this computer" isn't offered: Android has no Node to run
  the server. There is no menu bar: the back button returns from a server to the list of servers.
- Plain HTTP servers (`http://192.168.1.20:3000`) are allowed, as on a computer.
- The Android project (`src-tauri/gen/android`) isn't in the repository: the workflow generates it
  (`tauri android init`), with the app's icon. What differs from the desktop build is in
  [tauri.android.conf.json](../apps/desktop/src-tauri/tauri.android.conf.json) (identifier `app.nootion.android`,
  no local server) and behind `#[cfg(desktop)]` in the Rust code.
- Android draws apps under the status bar and the navigation bar. The generated `MainActivity` is replaced by
  [android/MainActivity.kt](../apps/desktop/android/MainActivity.kt), which keeps the page clear of them, of the
  camera cutout and of the keyboard.
- Android only installs signed apps, and only updates an app with one signed by the same key. Make the key once
  and keep it safe (losing it means users must uninstall to update):

  ```sh
  keytool -genkeypair -keystore nootion-android.p12 -storetype PKCS12 -alias nootion -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Nootion"
  base64 -w0 nootion-android.p12 # the ANDROID_KEYSTORE secret
  ```

  then the secrets `ANDROID_KEYSTORE`, `ANDROID_KEYSTORE_PASSWORD` and `ANDROID_KEY_ALIAS` (`nootion`). Without
  them, each build is signed with a key of its own: fine for a test, but it won't update the previous one.

To build it on a computer: Android Studio (SDK and NDK, `ANDROID_HOME` and `NDK_HOME` set), then
`pnpm --filter @nootion/desktop tauri android init` once and `pnpm --filter @nootion/desktop tauri android build --apk`.

## What comes next

See the plan: system notifications for reminders, a global shortcut for quick capture and automatic
updates.
