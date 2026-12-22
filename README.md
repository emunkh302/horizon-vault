# Horizon

Horizon is a local-first, zero-knowledge reminder and password vault for iOS, Android, and a browser preview. It keeps tasks, checklists, and passwords encrypted on the device behind a master PIN or biometrics. It has no accounts, cloud sync, analytics, crash reporting, or remote API calls.

**Live web preview:** https://emunkh302.github.io/horizon-vault/

**Stack:** React Native 0.88 / Expo SDK 58, React 19, TypeScript (strict), `expo-sqlite`, `expo-secure-store`, `expo-local-authentication`, `expo-notifications`, `expo-crypto`, `@noble/hashes`, `lucide-react-native`, and a small state-based tab shell (no navigation library).

## Live GitHub Pages preview

Every push to `main` runs `.github/workflows/deploy-pages.yml`. The workflow installs dependencies, checks types, runs the tests, exports the static web build to `dist-web`, copies the latest Android test APK into the site, and deploys it to GitHub Pages. The web base path is `/horizon-vault`, set by `experiments.baseUrl` in `app.json`. The workflow also runs after each Android test APK build, so the APK link on the Pages site gets the newest build.

The live page is a browser preview only. It keeps keys and data in memory, writes nothing to browser storage, and loses all preview data on refresh. Do not enter real secrets on the live page.

## Android test APK

Download the test build on an Android phone:

**https://emunkh302.github.io/horizon-vault/horizon-android-test.apk**

Backup link: https://github.com/emunkh302/horizon-vault/releases/tag/android-test

The APK is served from the same GitHub Pages site as the web preview. The Pages workflow copies the latest APK from the rolling `android-test` release into the site after each successful Android build, so the link above stays stable and does not redirect to another domain.

- The APK is a standalone release build with the JavaScript bundle inside. It does not need Metro, Expo Go, or an internet connection at runtime.
- The APK is signed with the standard Android debug key. Use it for testing only. Do not publish it to a store, and do not treat it as a production-signed build.
- Every push to `main` that changes app code or config runs `.github/workflows/build-android-apk.yml`. The workflow generates the native Android project with `expo prebuild`, runs `./gradlew assembleRelease`, uploads an Actions artifact, and replaces the APK in the rolling `android-test` prerelease. You can also start it by hand with `gh workflow run build-android-apk.yml`.
- No Expo account, Apple account, or signing key is needed for this test APK.
- To publish a production build later, create your own upload keystore (or use EAS Build with an Expo account) and sign the release with that key. Keep the keystore and its passwords safe: Android needs the same key for every future update.

Install steps on the phone:

1. Open the APK link in the phone browser.
2. When Android asks, allow the browser to install unknown apps.
3. Open the downloaded APK and tap Install. Android may warn that the app is from an unknown developer; that is expected for a test-signed build.
4. Open Horizon, create a vault, and allow notifications. On Android 12 and newer, also allow Alarms and reminders when Horizon asks, so reminders can fire at the exact time.

## Quick start

Requirements: Node 22.13+ or 24 LTS (Expo SDK 58), plus Android Studio or Xcode for native builds. The project was developed with Bun; npm works too.

```bash
bun install            # or: npm install
bun run start          # Expo dev server
bun run android        # native debug build on an Android device/emulator (needs Android Studio + JDK 17)
bun run ios            # native debug build on an iOS simulator/device (macOS, needs Xcode)
bun run web            # browser preview at http://localhost:8081
```

Checks and bundles:

```bash
bun run typecheck      # tsc --noEmit
bun run test           # 58 unit tests (bun test)
bun run export:web     # static web export to dist-web/
bun run export:android # Android JS bundle to dist-android/ (not an APK)
```

For native security checks, use the Android test APK or a development build (`bun run android`, `bun run ios`, or an EAS development build). Expo Go is enough for quick UI work, but it does not represent the final native manifest or signing setup. `android/` and `ios/` are generated native folders; they are ignored by git and recreated by `expo prebuild`. No app has been signed for a store.

## Folder structure

```text
.
├── App.tsx                      Root: providers, status routing, privacy shield
├── index.ts                     Registers the root component
├── app.json                     Native permissions, plugins, blocked network permissions
├── assets/                      App icon and favicon (generated from BrandMark SVG)
├── scripts/generate-assets.mjs  Regenerates the PNG assets from the in-app mark
└── src/
    ├── components/              Shared UI: buttons, PIN keypad, task card, privacy shield,
    │                            screen modal, date/time picker, repeat picker, dialogs
    ├── core/                    Pure, unit-tested logic
    │   ├── priority.ts          On-device keyword priority and category detection
    │   ├── recurrence.ts        Repeating date engine with EOM/leap-year anchors
    │   ├── horizons.ts          Overdue/Today/Soon/Week/Month/Year/Later/Someday sorting
    │   ├── reminders.ts         Notification plan, early/overdue escalation, snooze math, masking, budget caps
    │   ├── taskSchedule.ts      Early-reminder defaults, routine steps, next-action timing
    │   ├── dates.ts             Local date/time helpers
    │   ├── encoding.ts          UTF-8, base64, hex, constant-time compare
    │   ├── pin.ts               PIN validation and strength hints
    │   ├── backup.ts            Backup envelope and snapshot validation
    │   └── __tests__/           Unit tests for the pure modules
    ├── data/
    │   ├── database.ts          SQLite schema and native encrypted-row store
    │   ├── database.web.ts      In-memory store for the browser preview only
    │   └── repository.ts        Encrypt/decrypt records, CRUD, transactional replace
    ├── security/
    │   ├── crypto.ts            AES-256-GCM, PBKDF2, random IDs/salts/keys
    │   └── authService.ts       Master key, PIN wrap, biometrics, PIN throttle
    ├── services/
    │   ├── reminderService.ts   Local notification scheduling and channels/actions
    │   └── backupService.ts     Encrypted export, file picking, backup decryption
    ├── state/AppProvider.tsx    Session, auto-lock, clipboard timer, CRUD, restore
    ├── screens/                 Boot, Setup, Lock, Dashboard, Vault, Settings, AppShell
    ├── modals/                  Task editor, vault item editor, change PIN, backup passphrase
    ├── theme/index.ts           Dark and light themes plus priority/category tones
    ├── types/models.ts          Shared data models and defaults
    └── platform.ts              IS_WEB flag
```

## Features

- **Home todo list:** the Home tab shows the todo list only. With no todos it shows a "No todos" card and an **Add todo** button, which opens the add screen. Filters and search sit behind a filter button, so they stay out of the way. On wide screens (960 px and up), a left navigation rail replaces the bottom tab bar; on phones and narrow windows, the app uses the bottom tab bar.
- **Time-horizon sections:** Overdue is pinned first and highlighted; then Today, Soon (next 3 days), This Week (through Sunday), This Month, This Year, and Someday. Dates in later years go to a **Later** bucket so they do not disappear.
- **Sorting:** Overdue first, then High > Medium > Low, then the soonest due time; undated tasks sort after dated ones with the same priority.
- **Filters:** Priority (High/Medium/Low), category (Bills & Finance, Birthdays & Anniversaries, Personal, Checklists, Vault), and text search over titles and notes.
- **Tasks:** title, notes, due date/time (or none), priority, category, repeat rule, early-reminder lead time, keep-alerting switch, optional routine steps, checklist items, and an optional vault link. Recurring tasks spawn their next occurrence on completion; completed tasks stay encrypted but leave the dashboard.
- **Early and escalating alerts:** dated tasks get an early reminder (bills and rent default to 3 days early; other tasks default to 2 hours early). With **Keep alerting until done** on, alerts repeat closer to the due time, become critical at the due time, and repeat on the siren channel after it is overdue until the task is marked done. High-priority tasks turn this on by default.
- **Routine steps:** add ordered steps with a wait after each non-last step (for example, three medicine doses with 15-minute waits). Steps must be marked done in order; each step alerts on the critical channel until marked done; the todo cannot be completed early, and completing the last step finishes it and resets the steps for the next daily occurrence.
- **Smart priority:** on-device keyword matching while typing the title. It suggests priority and category and shows the matched keyword. Manual priority/category changes are never overwritten by later suggestions.
  - High + Bills & Finance: `credit card`, `loan`, `mortgage`, `rent`, `tax`, `bill`, `insurance`, `payment`, `due`, `deadline`
  - High + Personal: `passport`, `visa`, `medical`, `pick up`, `pickup`, `medicine`, `medication`, `pill`, `dose`
  - High + Birthdays & Anniversaries: `birthday`, `anniversary`, `wedding`
  - Medium + Personal: `appointment`, `renewal`, `grocery`, `order`, `meeting`, `call`
  - Default: Low + Personal
- **Recurrence:** daily, weekly, bi-weekly, monthly, yearly, and custom intervals in days/weeks/months/years. Monthly and yearly rules keep an anchor day/month, so Jan 31 becomes Feb 28 and returns to Mar 31; Feb 29 becomes Feb 28 and returns on the next leap year. Completing early advances from the due date; completing late skips missed occurrences.
- **Vault:** service/title, username, password masked by default, URL, notes, and an optional link to an active reminder. Copying a password shows a 30-second countdown and clears the clipboard afterward. Passwords are hidden again on lock.
- **Backups:** export and restore through a passphrase-encrypted `.horizonbackup` file; restore validates the snapshot and asks for confirmation before replacing data.
- **Settings:** auto-lock timeout (immediate, 30 s, 1 min, 5 min), local notification switch, exact-alarm prompt on Android, slow overdue interval (30 min, 1 hour, 2 hours, 4 hours), biometric toggle when available, theme (System/Light/Dark), change master PIN, lock now, backup export/restore.

## Notifications

All reminders are local notifications. Visible text is always masked: titles are generic ("Upcoming reminder", "Reminder due now", "Overdue reminder", "Routine step due", "Routine step overdue", "Reminder due") and the body is always "Unlock Horizon to view details." Task titles, notes, amounts, step names, service names, and passwords never appear in a notification.

- **Early reminders:** each dated task stores an early-reminder lead time. New bills and rent default to 3 days early; other tasks default to 2 hours early. Choices are at due time, 15 min, 1 hour, 2 hours, 1 day, or 3 days early. A single-alert task gets one advance alert at that lead time and one at the due time (if those times are still in the future).
- **Keep alerting until done:** on by default for High-priority tasks and always on for routine steps. Early alerts start at the lead time, then repeat closer to the due time at 2 days, 1 day, 12 hours, 6 hours, 2 hours, 1 hour, 30 minutes, and 15 minutes before due (only anchors allowed by the lead time are used). At the due time the critical channel starts. After due, alerts use 15-minute, 30-minute, 1-hour, 2-hour, 4-hour, 8-hour, and 12-hour stages, then repeat at the slow overdue interval from Settings. An already-overdue task alerts 1 minute after reminders are rebuilt. Marking it done or snoozing cancels stale alerts.
- **Critical siren:** due, overdue, and routine-step alerts use Android channel `horizon-critical` (max importance, short custom `siren.wav`; vibration enabled) and the iOS custom sound `siren.wav`. Pre-due alerts use the high-priority channel with the default sound. The critical channel and siren need the new Android APK; the sound plays on each alert (it is not a continuous alarm service).
- **Routine steps:** step 1 is due at the task due time. After a step is marked done, the next step becomes due after that step's wait (for example, 15 minutes). Each step keeps alerting on the critical channel until marked done. The todo has no one-tap complete button while steps remain; finishing the last step completes it. A daily (or other recurring) routine spawns its next occurrence with all steps reset.
- **Birthdays & Anniversaries:** advance alerts at 7 days before and 1 day before (already-past slots are skipped), plus the day-of alert. A High-priority date event gets those advance alerts plus repeating day-of alerts on the high-priority channel with the default sound.
- **Medium / Low priority:** one due alert (plus one early alert if set), or one alert at the snooze time, unless **Keep alerting until done** is turned on for that task.
- **Actions:** `Snooze 1h`, `Snooze tomorrow` (next calendar day at 09:00 local), and `Mark done`. All actions open the app. Because the database key is not available while locked, the action is queued and applied after the next successful unlock. On a routine, `Mark done` marks the current step.
- **Limits:** the planner respects the OS pending-notification budget (64 on iOS, 160 on Android/other), caps persistent alerts at 96 per task across a 7-day window, and shares the remaining budget fairly across tasks. Local notifications are rebuilt on changes, unlock, and app open. If a device stays unopened past the scheduled window, alerts stop until the next rebuild. Android exact alarms need the system permission, and battery optimization can still delay or block alerts on some devices. Constant alarm tones are limited by Android and iOS notification rules.

## Security model

### Data at rest

- SQLite (`horizon.db`) has four tables: `tasks`, `checklist_items`, `vault_items`, `settings`. Every row stores only an opaque UUID/key plus a `ciphertext` column containing a JSON envelope `{ v: 1, alg: "AES-256-GCM", data }`.
- Payloads are encrypted **before** they reach SQLite with AES-256-GCM through `expo-crypto`, using a random 12-byte IV per write, a 16-byte authentication tag, and additional authenticated data bound to the table and record ID (for example `horizon:v1:task:<id>`). Swapping a ciphertext between rows or tables fails authentication.
- Checklist text, task notes, vault passwords, and all settings (including theme and timeouts) live inside encrypted envelopes. No task, checklist, password, or setting is stored as plaintext in SQLite, `AsyncStorage`, `SharedPreferences`, `localStorage`, or IndexedDB. `PRAGMA secure_delete = ON` is set on SQLite.
- On iOS, files are protected by the app sandbox; Android backup is disabled (`allowBackup: false`, SecureStore backup configuration off).

### Keys, PIN, and biometrics

- First launch generates a random 256-bit master key with `expo-crypto`.
- The master key is stored in `expo-secure-store` under `keychainService: "com.horizon.vault.keystore"` with `WHEN_UNLOCKED_THIS_DEVICE_ONLY` (iOS Keychain / Android Keystore-backed storage; hardware backing depends on the device).
- A copy of the master key is wrapped by the master PIN: AES-256-GCM with a key derived from the PIN using PBKDF2-HMAC-SHA256, 310,000 iterations and a random 16-byte salt. The PIN itself is never stored. It must be 6–12 digits.
- Wrong PIN attempts are throttled in memory: after 5 failures the app locks for 15 seconds, doubling up to 5 minutes. Every attempt pays the full PBKDF2 cost.
- Biometric unlock uses `expo-local-authentication` and an app-level prompt, then reads the master key from SecureStore. Per-read SecureStore `requireAuthentication` is intentionally not enabled, so the same key can still be unlocked with the PIN and the wrapped copy can restore a missing direct key. If biometrics are unavailable or fail, the PIN remains the fallback.
- **There is no recovery path for a lost PIN combined with lost biometrics.** Zero-knowledge means nobody, including the app, can unwrap the data without the key. Clearing app data resets the vault and erases its contents.

### Locking and screen privacy

- On launch the app shows the Lock screen (or Setup on first run). No task or vault data is loaded before unlock.
- Moving the app to the background starts the configured auto-lock timer (default 30 seconds). On expiry, or immediately with the "Immediate" setting, in-memory keys, the repository, and decrypted tasks/vault items are cleared.
- An app-level privacy shield covers content whenever the app is inactive, in the app switcher, or in the background. iOS layers a blur; Android and web use an opaque shield.
- On native builds, `expo-screen-capture` calls `preventScreenCaptureAsync()` at startup (Android `FLAG_SECURE`; blocks screenshots/recording on both platforms) and, on iOS, `enableAppSwitcherProtectionAsync()` as a second layer for the app switcher.
- The clipboard is cleared with an empty string 30 seconds after a password is copied. Locking hides revealed passwords.

### Local-only and permissions

- No cloud services, Firebase, analytics, crash reporting, advertising IDs, or remote API calls are included.
- `app.json` blocks `android.permission.INTERNET`, `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, and `SYSTEM_ALERT_WINDOW`. Requested Android permissions are limited to notifications, exact alarms, boot reschedule for notifications, biometrics (with the legacy fingerprint permission for older Android), and vibration. iOS asks only for Face ID usage. Expo updates are disabled. Verify the merged manifest after `expo prebuild` on your toolchain.
- `expo-notifications` is configured with `enableRemoteNotifications: false` and `enableBackgroundRemoteNotifications: false`; only local scheduling is used.

### Encrypted backups

- A backup is a JSON envelope: `format: "horizon.encrypted-backup"`, `version: 1`, `kdf` (`PBKDF2-HMAC-SHA256`, 310,000 iterations, random 16-byte salt), and `cipher` (`AES-256-GCM`, base64 of IV + ciphertext + tag). AAD is `horizon:backup:v1`.
- The passphrase must be at least 10 characters. It is never stored.
- Restore checks the envelope, requires 100,000–2,000,000 PBKDF2 iterations, decrypts, validates every record and ID, rejects duplicate IDs and orphan checklist items, drops dangling task/vault links, sanitizes settings, and replaces all data in one SQLite transaction after confirmation.
- The native export writes a temporary file to the app cache, opens the system share sheet, then deletes the cache copy. On web, the preview triggers a normal browser download.

## Browser preview

The web build is a UI preview, not the security target:

- Keys and "database" rows are held in memory only; nothing is written to localStorage, IndexedDB, or cookies. Items survive lock/unlock within the page session but disappear on refresh.
- Notifications, biometrics, screen-capture protection, and the native share sheet are unavailable. The reminders toggle explains this and stays off.
- The exported backup still uses real AES-256-GCM/PBKDF2 via `expo-crypto` on web (verified in the preview), and restore works through the browser file picker.
- Do not use the web preview for real secrets.

## Data models

- **Task:** `id`, `title`, `notes`, `dueAt`, `priority`, `category`, `recurrence`, `remindBeforeMinutes`, `keepAlerting`, `steps`, `vaultItemId`, `seriesId`, `createdAt`, `updatedAt`, `completedAt`, `snoozedUntil`.
- **TaskStep:** `id`, `text`, `waitMinutes` (wait after this step before the next one), and `completedAt` (null until marked done). Stored inside the encrypted task record.
- **ChecklistItem:** `id`, `taskId`, `text`, `done`, `position`, timestamps.
- **VaultItem:** `id`, `title`, `username`, `password`, `url`, `notes`, `linkedTaskId`, timestamps.
- **Settings:** `autoLockSeconds`, `nagIntervalMinutes`, `biometricEnabled`, `notificationsEnabled`, `theme`.
- **VaultSnapshot:** backup-only aggregate of tasks, checklist items, vault items, settings, version, and export time.

## Verification status

Verified by running in this workspace:

- `tsc --noEmit` passes.
- `bun test`: 71 tests pass across priority detection and PIN rules, recurrence edge cases, horizon classification/sorting/filtering, early/overdue escalation, routine-step timing, notification privacy/budget/snooze, encoding, and backup parsing/validation.
- `expo export --platform web` and `expo export --platform android` complete. `expo config --type public` resolves the config.
- Browser preview flows were exercised: first-run setup, PIN confirmation, dashboard, smart suggestion with automatic High priority / 3-days-early defaults, date/time picker, repeat picker, checklist item, task creation, routine with three steps and 15-minute waits, validation for missing step times and labels, step completion in order with wait toast, last step completing and spawning the next daily occurrence with fresh steps, filters, vault create/reveal/copy countdown, 30-second banner expiry, theme switch, encrypted backup export, encrypted restore round-trip, wrong-PIN error, lock/unlock, and item persistence across lock/unlock.

Not verified here:

- No native iOS or Android runtime was launched. Biometrics, OS secure storage, SQLite on disk, real notification delivery/repetition/actions, exact alarms, `FLAG_SECURE`, the iOS app-switcher blur, the native share sheet, file picking, and actual native clipboard clearing are implemented and bundle cleanly but were not exercised on a device or emulator.
- The web clipboard test confirmed the copy banner, countdown, and its expiry; it did not read back the OS clipboard to confirm the empty-string write. Native clipboard clearing also needs device verification.
- The Android test APK is built in GitHub Actions but has not been installed or run on a physical device by the developer. Device checks still needed: early and escalating reminder delivery, the custom siren channel sound, routine step alerts after each wait, snooze and done actions, exact alarms, biometric unlock, SQLite persistence, clipboard clearing, backup share sheet, and screen-capture blocking.
- No independent security audit, penetration test, or store-signed release build has been done.
