# Phase 1 · GitHub Pages

Review branch `codex/phase-1-github-optimization`. The remote tag `backup/phase-1-2026-12-10` identifies production commit `94877ae19a8a1db882b78c000e20b918c0456693`. Pages serves the existing repository root at `/fakulteti-online/`. The PR workflow builds, compares and tests files with read-only repository permission. Publishing the existing feed branches and building a signed APK remain separate operations.

## 1. Baseline and audit

The baseline contains 448 tracked files. The inventory covers 7 root files, 323 asset files (including generated study materials, media, fonts and vendors), 29 Android files, 31 server files, 6 scripts, 51 test files and one workflow. The main sources reviewed were both entry points, asset loaders, signed account and storage bridges, admin and notification flows, service worker, native navigation, D1 endpoints and schema, feed tooling and the release path.

| Confirmed at baseline | Change and verification |
| --- | --- |
| Both public entry points contain the same 2.59 MB HTML program. A signed-out visitor downloads the classroom application, runtime Tailwind compiler and third-party startup dependencies. | One canonical source tree builds both aliases. Local fonts, precompiled styles, separate production React libraries, lazy signed-in workspace and Academy screen. The mobile browser test verifies the workspace has not loaded at sign-in. |
| The story rail mounts one component per available post and performs repeated linear lookups. | A windowed React rail mounts the visible items and an overscan region. It retains native scrolling, thumbnail dimensions and the original ordering. The browser test scrolls through 400 posts, activates the last post, resizes and returns to the first by keyboard. |
| Service worker provides the network-only navigation fallback and re-fetches public application code. | Allowlist scoped to each Pages installation and release. Only successful same-origin public builds with matching digests enter the cache. Cache misses, quota failures and updates still use the network. API requests, personal data, partial downloads and HTML remain outside that cache. |
| Authentication and profile routes could buffer an unbounded request body before JSON validation. Fixed-window throttling rows accumulated. A concurrent enrollment needed an ownership condition on the device update. | Limits count bytes while streaming. JSON must be an object. Rolling counter keys preserve the remaining allowance at upgrade and expire through bounded cleanup. Device linking checks ownership and revision. The existing scrypt format, P-256 signing protocol and recovery flow stay compatible. |
| Expiry sweeps, email lookups, device-to-account lookup and activity deduplication lacked supporting indexes. The administrator list returned at most 1,000 requests and selected the whole cloud profile. | Index-only migration 0004, narrower projection and signed keyset pagination with an ID tie-breaker. The new client understands the old single-response server. Legacy clients keep their first response contract. Tests verify tied timestamps, distinct rows, the query plans and a populated database restore. |
| The public repo's original tests depended on directories, binaries, generated mirrors or line endings specific to a development laptop. | Portable fixture paths, deterministic build comparison, CI and end-to-end tests on the actual generated files. The first baseline run passed 41 of 60 test groups. Its other results include missing fixtures and tooling, and cannot establish 19 product defects. |

Changed file groups are `src/`, `scripts/build-web.mjs`, `scripts/app-source.cjs`, the generated HTML/CSS/JS and font assets, `sw*.js`, account and phone entry assets, the existing academic-catalog script, D1 schema/migration and account services, tests, dependency manifests and `.github/workflows/verify-phase1.yml`. The PR's Files changed tab is the complete file-level inventory.

## 2. Architecture and performance

Edit the legacy screen implementation in `src/features/academy.js`, shared runtime in `src/runtime.js`, application gate in `src/app.js` and boot in `src/entry.ts`. Shared registration, modal, identity, installation and error handling have individual sources. The build emits style utilities by scanning the actual component sources, bundles and tree-shakes imported libraries, minifies JavaScript and CSS, and assigns revision URLs to the release files. Relative URLs and a classic-script fallback retain the downloaded HTML and native WebView entry points. esbuild can emit both classic files and a lazy module while preserving the existing React runtime. Additional screen-by-screen extraction can follow the same boundary.

Three cold Lighthouse mobile navigations per version ran locally on the same Windows machine, Chrome executable, simulated mobile throttling, compression and Pages base path. Baseline assets came from the backup tag. Values below are medians. The URL exercised the public entry screen.

| Metric | Before | After |
| --- | ---: | ---: |
| Lighthouse performance | 39 | 98 |
| Largest Contentful Paint | 7.66 s | 1.81 s |
| Cumulative Layout Shift | 0.0182 | 0 |
| Total Blocking Time | 764 ms | 59 ms |
| Network requests | 70 | 13 |
| Script-file transfer, all origins | 352,068 B | 80,236 B |
| HTML transfer, including inline application code | 570,571 B | 2,282 B |

The independent gzip budget check measures **80,585 B of initial JavaScript**, including inline snippets. The workspace and Academy chunks cost another **264,011 B** and **282,105 B** compressed when needed. A returning authenticated visitor needs both to reach the dashboard. The single lab form interaction measured 56 ms before and 72 ms after. These samples do not establish a field INP percentile. No telemetry was added. In a separate authenticated fixture run, navigation through the five main screens took 189–311 ms per action including Playwright waiting and rendering. Real devices, network conditions and user state will affect these results.

A separate before/after comparison signed in the same synthetic student on both versions at 390 × 844. The header, bottom navigation, main panel position, width and height, Albanian navigation labels and font family matched on all five primary screens. No horizontal page overflow was detected. This comparison measures the page structure and typography, not every pixel or every state.

The repository already uses PDF workers, selective page rendering, paged material searches and feature-triggered native capabilities. Browser testing also covers scroll/resize cleanup, IndexedDB continuity, scoped localStorage, portrait/landscape, both Pages entry URLs, local-file startup and the offline screen. A clean Android resources/Java compilation exercises the native wrapper. The separate local Flutter wrapper's two navigation tests passed. Flutter's source and CI belong to its own project.

## 3. Security and storage

The authorization boundary is the D1-backed service. Signed requests bind the method, path, UTC timestamp, nonce and raw body. Tests cover nonce replay, expiry, role checks, revocation, owner confirmation and CSRF proof, cross-account isolation, academic permissions, recovery, throttling and parameterized queries. scrypt retains its existing per-account salts, parameters and timing-safe comparison. The application continues to scope localStorage and IndexedDB to the account. This release makes no client record/key migration. Synthetic pre-existing data survived approval and reload in the browser test.

The Pages document uses a hashed script policy, restricted worker sources, a referrer policy and restrictions on forms, base URL and embedded objects. Rich text still goes through DOMPurify. The legacy PDF loader disables evaluation when opening documents. The full history scan with Gitleaks 8.30.1 examined all locally fetched refs through the baseline (338 commits) with redaction. It reported zero findings. npm audit on the root and the 3D module reported zero known vulnerabilities at the time of testing. Those checks do not detect every form of personal data or proprietary content. Public feeds include published organization/contact information. Signing stores, private database exports and personal account records belong outside the repository.

**Residual risks and coverage limits**

- Browser device identities use the existing exportable P-256 key stored in the account namespace. A compromise of trusted same-origin JavaScript or the device can expose it. A switch to non-exportable keys requires a separate migration and recovery rehearsal with existing accounts.
- The public ASK given-name lookup limits each peer to 120 uncached upstream queries per minute and caps the number of tracked peers. The Node adapter uses the socket address and the Worker uses the edge-provided peer address. Only aggregate public name counts enter the server cache. An edge deployment may run multiple isolates, so this quota is per process or isolate.
- The approval service trusts authenticated owner headers supplied by its deployment platform. The live reverse-proxy configuration and D1 permissions require operator visibility. A local SQLite fixture proves application behavior and SQL compatibility. It cannot attest to those production controls.
- The legacy PDF.js 3.11 reader still requires its compatibility option. The newer local reader uses a separate worker. Optional CDN scripts and frames remain dependencies for some features. The strict script policy mitigates injection while preserving these features. GitHub Pages does not expose arbitrary per-site HTTP response headers such as CSP frame-ancestors. [PDF.js advisory](https://github.com/advisories/GHSA-wgrm-67xf-hhpq)
- Publicly published release assets can be accessed by people with their URLs. Protected API responses and local student data have different access rules. The separate preview APK build has a conventional preview signing password, and its private keystore must be protected. A production signing change needs a continuity plan for installed devices.
- Browser and native fixtures cannot validate every hardware/OEM notification delivery path, live third-party source or every possible signed-in screen state. Review on a representative physical device before release.

## 4. Repeat the checks

All 62 repository test groups passed locally and in GitHub Actions. Actions also rebuilt the checked-in Pages files, compiled the native Android manifest, resources and 10 Java sources, then ran the Chromium mobile, desktop and offline tests. A Linux CI Lighthouse sample scored 98 with LCP 1.95 s and CLS 0.034. The generated release budget matched the Windows build byte for byte. [CI verification](https://github.com/grenthoxha/fakulteti-online/actions/runs/48756226493)

Use Node 24 and the pinned npm lockfile. Run `npm ci --ignore-scripts`, `npm run build`, `node scripts/check-release.mjs` and `npm test`. The CI workflow lists the pinned OCR packages, language data, Java 21 and the checked Java JSON fixture. Use `npx playwright install chromium` then `node scripts/test-browser.mjs`. Provide `CHROME_PATH` when using an installed Chrome. Reproduce the audit with `node scripts/measure-web.mjs <directory-with-public-entry> 3`. Fetch the baseline from the backup tag for comparisons. Tests use disposable account and database fixtures. Production access is unnecessary.

## 5. Backup, restoration and rollback

1. **Git and Pages.** Before merging, closing the PR leaves the deployed application on its existing revision. After an approved merge, revert the merge on a new branch, verify and submit that revert through a PR. For a squash merge revert the single squash commit. The backup tag provides the original source and public assets. Do not force-reset the production branch. The service worker keeps account stores separate from build caches.
2. **D1 before an approved migration.** Confirm the database identity and record its Time Travel bookmark with `wrangler d1 time-travel info <database>`. Export using `wrangler d1 export <database> --remote --output=<private-path>` to encrypted storage outside the checkout with restricted access. Record the export checksum, UTC time, database identifier, migration ledger and row counts privately. A Git tag does not back up student records. [D1 export](https://developers.cloudflare.com/d1/best-practices/import-export-data/) · [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)
3. **Rehearsal.** Import that export into a separate authorized test database using `wrangler d1 execute <test-database> --remote --file=<private-path>`. Compare row counts, referential integrity and representative reads. Locally, `python tests/database-restore.py` recreates the old schema, seeds 30,000 nonce rows, exports and restores it, applies 0004, compares data and verifies the query plan. The indexed expiry lookup took 0.017 ms versus 3.99 ms in one local 51-sample median comparison.
4. **Backend release and rollback.** Deploying the backend and applying 0004 require a separate approval. The added indexes can coexist with either service version. Prefer rolling back the service binary and keeping these indexes. Preserve intervening writes. Only an explicitly authorized incident restore should rewind a production database to a recorded bookmark. Recheck authentication, account revision, approvals and alert subscriptions following restoration.
