# Fakulteti Android wrapper

Version: 1.0.13-preview (versionCode 14). Package: io.github.grenthoxha.fakultetionline.

The APK loads the published GitHub Pages app. An upgrade refreshes WebView resources once, without clearing local accounts or Web Storage. YouTube uses its own controls; fullscreen opens through WebChromeClient and returns with Back. Rotation keeps the current player.

Three Android home-screen widgets are available: next lecture, free classrooms and Pomodoro. Open Profile → Settings → Home screen widgets, or hold a blank area on the launcher and choose Widgets → Fakulteti. The Android launcher confirms placement; these are home-screen widgets, not lock-screen widgets.

Widgets use a private local snapshot of the active approved account. Course sessions follow the selected programme, and room windows include the same replacements as the app. Room availability is recalculated from the saved timetable; the refresh button opens the app and requests a source refresh. After eight hours without a successful source check the widget asks for a refresh instead of claiming current availability. No separate background network service is added.

Widgets provide compact, normal and expanded RemoteViews for Android 12+ and size-aware fallback on Android 10/11. Minimum resize widths are 150dp; small cards hide secondary headings, truncate long labels and keep their action separate from the text.

Pomodoro uses timestamp deadlines and the system chronometer while running. Focus sessions lead to a short break, with a long break after the configured cadence (default four). The goal stops after the final break. Automatic breaks and automatic focus are independent; automatic focus is off by default for new settings. A delayed wake advances one phase and pauses instead of inventing work sessions. Completion IDs are stable and acknowledged only after history is saved locally.

Android advances the same timer when the web page is in the background, including when no launcher widget is placed. Native notifications are optional and follow Android's notification permission, sound and vibration settings. Enabling them offers the exact-alarm setting for on-time background reminders. Without that grant, Android may defer the boundary notification. Widget progress refreshes do not wake a sleeping phone. Sign-out, account switching and approval suspension clear private widget content.

Build with JDK 17+ and Android SDK platform 35/build tools:

```powershell
./android-native/build.ps1 -JavaHome <JDK> -Platform <SDK-platform> -BuildTools <SDK-build-tools>
```

Install updates over the previous app signed with the same private keystore. The signing keystore is excluded from source and releases. Keep the original key locally to preserve upgrade compatibility.

Run the native lifecycle test with JAVA_HOME set:

```powershell
python tests/native-video-lifecycle.py
```

The native test uses the production method bodies with JVM doubles. Signing and Android API compatibility are also checked during the APK build; a physical-device playback test is separate.

Widget checks:

```powershell
node tests/pomodoro.cjs
node tests/android-widgets.cjs
# WIDGET_JSON_JAR points to org.json:json:20250517 from Maven Central (test-only).
python tests/native-widgets.py
```

Run these checks from the full repository checkout. The widget test exercises production snapshot validation, responsive rendering, phase transitions and Java/JavaScript timer parity with JVM doubles. Real Samsung launcher placement and physical-device behaviour are separate checks.

## Personal notifications for registered users

Every registered account, including one still awaiting approval, can enable notifications from the waiting screen. A separate read-only device credential checks only that user's approval/readiness status about every 15 minutes. Approval, assigned academic context becoming ready, rejection and suspension generate a private notification with the app logo; unchanged states and token renewals do not generate duplicate notices. Tapping refreshes only the matching authenticated account. Logout/account switching clears this job. Password recovery revokes old-device credentials, and a suspended/rejected account has its native study reminders/widgets cleared on the next successful check.

Notification permission is shared by the app, so granting it also enables already-configured personal exam, deadline and task reminders to be scheduled. Academic data remains local. Pomodoro notifications default on for new settings; existing explicit settings, including opt-outs, are preserved. **Cilësimet e njoftimeve → Përditësimet e llogarisë** controls personal account alerts independently of study reminders and administrator requests. Older APKs show the 1.0.12 upgrade link. Browser account notices are checked only while the page is running; there is no server Web Push or Firebase.

```sh
node tests/account-alerts.cjs
node --test server/account-approvals/tests/account-alerts.test.mjs
python tests/native-account-alerts.py
```

Android battery/network restrictions can delay background checks. Reopen the app to renew the 30-day credential. The APK is signed with the existing update key; physical-device delivery remains separate from JVM/build verification.

## Administrator approval alerts

The verified administrator receives real pending-account notifications from the existing approval service. Open **Profili → Cilësimet → Aprovimet dhe qasja → Njoftimet në telefon** and allow notifications. On a supported APK registration is automatic for the verified admin; the control can disable/revoke it or open Android permission settings. Other users cannot enroll.

A persisted JobScheduler job with network access checks about every 15 minutes, including while the WebView is closed. Android battery management, force-stop, disabled notifications or no internet can delay delivery. A 30-day read-only device credential is refreshed when the app is used; reopen the app periodically to renew it. No password or private signing key is stored in the native job. Requests already seen do not alert again, dismissed notices are not reposted without a new request, and approving all requests clears the notice. Tapping it opens the verified administrator's approval panel. The app logo is used and lock-screen contents are private. Sign-out, account switching and server-side admin/session revocation stop access.

```sh
node tests/admin-alerts.cjs
node --test server/account-approvals/tests/admin-alerts.test.mjs
python tests/native-admin-alerts.py
```

The JVM test uses production scheduling/checking logic with Android doubles and synthetic HTTPS replies. APK signature/API compilation are checked during build; no physical Samsung delivery test was performed.

## Academic reminders

Version 1.0.9 adds private local alarms for real exams, deadlines, selected timetable sessions and task reminders. In the bell panel choose **Aktivizo kujtesat**, grant Android notification permission, and optionally allow **Alarmet dhe kujtesat** for precise delivery. Exam reminders use the saved date/time (one day and one hour ahead); a date without an exam time uses 09:00 as the reminder time and explicitly says no exam time was supplied. Lessons default to 15 minutes ahead. Tasks follow their own chosen reminder, date, recurrence and completion status.

The phone stores the approved account's queue, restores it after reboot/update and cancels/replaces alarms when the app supplies edited/deleted records. Sign-out, account switching and approval suspension clear the queue on the next app check. A timestamp fingerprint prevents duplicate alerts and lets a changed exam date create a new reminder. Notification taps open the matching section. The app logo and private lock-screen visibility are used.

Exams can be planned up to one year ahead; timetable and recurring task snapshots cover 14 days and refresh when the app is opened. At most 60 upcoming reminders are retained, reserving slots for academic deadlines. Timetable notifications use the last locally saved official schedule; receiving later official changes requires reopening/syncing the app. Without exact-alarm permission Android may delay alerts. Force-stopping the app or disabling notifications can suppress delivery until it is reopened.

Browser notifications use the service worker while the app page is running; no server Web Push or online message storage is introduced. The separate Flutter preview also schedules local reminders and the active Pomodoro phase through the native notification plugin. Its iOS build still needs Apple signing for installation.

```sh
node tests/notifications.cjs
python tests/native-reminders.py
```

The JVM reminder test requires JAVA_HOME and the same local org.json jar used by the widget tests. It executes production receiver code with Android doubles. No physical Samsung/iPhone delivery test was performed.

## Njoftimet e zgjedhura te Sallat e Lira

Vetëm administratori i verifikuar shikon **Sallat e Lira → Njoftimet e orarit**. Zgjidh lëndët ose profesorët, ose përputhjen e të dyve, dhe kohën para fillimit (15 minuta si parazgjedhje). Kërkimi dhe zgjedhjet këtu nuk ndryshojnë filtrat e sallave. Kryetarët dhe përdoruesit e tjerë nuk e kanë këtë mundësi. Prekja e njoftimit hap Sallat e Lira.

Në APK 1.0.12 kujtesat ruhen në një radhë të veçantë me logon e app-it dhe ndjekin lejen e njoftimeve të Android-it. Orari dhe rezervimet e datuara përditësohen kur hapet app-i; hape pas ndryshimeve të orarit. Pa lejen e alarmit të saktë Android mund ta vonojë njoftimin. Njoftimet varen edhe nga verifikimi periodik online i administratorit; pas 8 orësh pa verifikim ndalen deri në rilidhje. Dalja, heqja e rolit ose çaktivizimi i njoftimeve të administratorit i ndal. Në browser kontrollohen vetëm sa app-i është i hapur. Zgjedhjet ruhen për llogarinë në këtë pajisje.


1.0.13 adds private administrator access-activity notifications from the revocable read-only endpoint. While the verified admin is using the app, new web activity triggers an immediate native check; the persisted background job still runs around every 15 minutes. IDs are deduplicated across retries and rotations. The lock-screen public view contains no applicant name/email. Logout, suspension, expired credentials and account changes clear both approval and access notices. Notification permission is required. This remains polling, not Firebase push.
