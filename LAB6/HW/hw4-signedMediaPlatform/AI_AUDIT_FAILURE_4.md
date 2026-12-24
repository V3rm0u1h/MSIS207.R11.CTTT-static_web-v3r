# AI_AUDIT_FAILURE_4: HW4 Signed Media Social Platform

Scope: `LAB6/HW/hw4-signedMediaPlatform`, a continuation of HW1. `LAB6/HW/hw1-mediaSocialPlatform` was copied and is unchanged. Commits:

- **C1** `f9963e1`: the copy, with `POST /api/v2/media/sign-cloudinary` (`server/src/routes/cloudinarySign.ts`). The client, the Cloudinary stand-in and the tests were migrated to it.
- **C2** `b43b449`: `src/components/EvidencePostCard.tsx`, used by `PostCard`. Share becomes a plain action.
- **C3**: the HW4 E2E spec, route source rules, README, `.env.example` and this file (the commit that adds this file).

This file lists only what actually went wrong while the AI (Claude) built HW4, with the output that exposed it. HW4 is a small delta on a tested codebase, so the honest count is short: **one real product failure**, three test-harness faults, and six defects in the slide's contract code. The contract defects were caught before any of that code ran and are listed as spec notes, not as AI failures.

The usual rubric categories were checked against what really happened:

- **Secret in the client bundle**: not generated. `npm run check:bundle` passes with 7 canaries.
- **Unauthenticated signing**: not generated. A test confirms 401 before any signature on every path.
- **Label-changing toggle shipped**: not generated. It was fixed from the contract before C2, and a mutation that brings it back fails 2 tests.

Verification stack (no cloud accounts):

- Vitest: 108 client tests and 66 API tests, with in-memory MongoDB and a local Cloudinary stand-in that verifies signatures independently.
- Playwright in Microsoft Edge: 23 E2E tests against the Firebase Auth emulator, the local Pusher server and the stand-in.
- axe-core with the WCAG 2.2 AA tags.

---

## Failure 1: after the move to `evidence-feed`, the post form silently refused to post an uploaded image

1. **Prompt issued.** HW4 contract: sign uploads into `folder = 'evidence-feed'`. Migrating HW1's `evidence/<uid>/<uuid>` ids to `evidence-feed/<uid>/<uuid>` (folder + server-chosen `public_id`) touched the server policy, the sign response schema, the upload result check and the fixtures.
2. **Faulty AI output.** C1 (before the fix): the client's `SignedUploadSchema` and the upload check were migrated. A second schema was not. `NewPostSchema` in `src/lib/api.ts` still validated `mediaPublicId` with the old pattern:
   ```ts
   mediaPublicId: z.string().regex(PUBLIC_ID).optional(),   // PUBLIC_ID now = "<uid>/<uuid>", without the folder
   ```
   `src/feed/feedUi.test.tsx`:
   ```
   FAIL  src/feed/feedUi.test.tsx > EvidenceUploadForm (image already in storage → JSON post)
         > posts JSON with the uploaded public_id after ImageUpload finishes, then resets
   AssertionError: expected "vi.fn()" to be called with arguments: [ { …(4) } ]
   Number of calls: 0
   ```
   The image uploaded, "Image uploaded." was announced, and **Post evidence** then did nothing: client-side validation rejected the asset id, so `createPost` was never called.
3. **Root cause.** The id format was defined in several places. Each Zod schema carried its own regex, and nothing tied the stored asset id (`folder/public_id`) to the signed `public_id`. Migrating "the" schema left a second, independent copy behind. The type system could not help, because both are plain `string`.
4. **Verified fix (C1 `f9963e1`).**
   - One derived pattern: `ASSET_ID = new RegExp(`^${EVIDENCE_FOLDER}/${PUBLIC_ID.source.slice(1)}`)`. `NewPostSchema.mediaPublicId` and `SignedUploadSchema.assetId` both use it.
   - `signUpload` also checks `assetId === folder + "/" + publicId` ("Signed asset id mismatch"; `api.test.ts`).
   - The server's `isOwnPublicId` checks the same shape (`posts.test.js`: foreign, relative and folder-less ids are all rejected).
   - The failing test passes. The full flow is covered end to end by `feed.spec.ts`, where the stored URL has the form `…/evidence-feed/<uid>/<uuid>.png`.

---

## Test-harness faults (the test was wrong, not the product)

| # | Where | What went wrong | Fix |
|---|---|---|---|
| T1 | `e2e/hw4.spec.ts` | The "zero console artifacts" check counted every `info` message and failed on `info: Images loaded lazily and replaced with placeholders. Load events are deferred.` That message is Edge's own intervention for `loading="lazy"`, which is the contract's requirement. Its location is the document at line 0, not a script. | Count only console calls from app scripts (script URL, line > 0). A mutation that adds `console.debug` to `EvidencePostCard` fails the test with `(…/src/components/EvidencePostCard.tsx:25)`. |
| T2 | `server/tests/cloudinarySign.test.js` | The first non-null-assertion rule, `/[\w)\]]!(?![=.])/`, excluded `!.`, which is the commonest form (`credentials!.apiKey`). The guard was vacuous for exactly the contract's pattern. Found by reading the regex before relying on it. | `/[\w)\]]!(?!=)/`. Mutation: `apiKey: credentials!.apiKey` fails the rule (1 failed, 65 passed). |
| T3 | `e2e/hw4.spec.ts` | `tsc --noEmit` failed: `Type '{ Authorization?: undefined; }' is not assignable to type '{ [key: string]: string; }'` (an inferred union of header objects). | An explicit `Record<string, string>[]`. |

## Mutation checks (each guard has a test that fails without it)

| Guard | Mutation | Result |
|---|---|---|
| Signature binds `public_id`, `allowed_formats`, `overwrite` | Sign only `{ timestamp, folder }`, as in the contract | 3 API tests fail (independent signer, replay adds nothing, full flow) |
| Constant toggle label (APG) | Label switches to "Evidence Verified" when pressed | 2 `EvidencePostCard` tests fail |
| Alt text does not repeat the caption | `alt={post.caption}`, as in the contract | 1 `EvidencePostCard` test fails |
| No console output from the card | `console.debug` in the render | `hw4.spec.ts` fails, naming the source line |
| No non-null assertion on credentials | `credentials!.apiKey` | route source rule fails |
| Single asset-id pattern | `NewPostSchema` back to `PUBLIC_ID` | `feedUi.test.tsx` fails (Failure 1) |

## Contract defects fixed in the code (spec notes, not AI failures)

Each note comes with a test that demonstrates the defect or guards the fix.

- **S1. The signature over `{ timestamp, folder }` can be replayed.** Nothing else is signed, so for one hour a single signature uploads any number of files, of any type Cloudinary accepts, under any random id. That contradicts the slide's own "prevent URL replay exploits". Proof: `cloudinarySign.test.js` uploads 3 assets with one contract-shaped signature. Fix: also sign a server-chosen `public_id` under the caller's uid, `allowed_formats=jpg,png,webp` and `overwrite=false`. A replay then returns the existing asset and adds nothing. After upload, the API still re-reads the asset through the Admin API (owner, format, ≤ 5 MB), because Cloudinary cannot sign a size limit.
- **S2. `process.env.CLOUDINARY_API_SECRET!` with the variable unset does not fail.** The Cloudinary SDK appends the secret as a string, so it signs with `"undefined"`. Proof: `api_sign_request({ timestamp, folder }, undefined)` equals `sha1("folder=evidence-feed&timestamp=…undefined")`, a value anyone can compute. Fix: credentials are injected only when all three are present; otherwise the route answers 503. A source rule bans `process.env`, `!` and `any` in the route.
- **S3. `aria-pressed` combined with a label that toggles between 'Verify Evidence' and 'Evidence Verified'.** A screen reader then announces "Evidence Verified, toggle button, pressed", which reads as a double state. The WAI-ARIA APG button pattern says the label must not change when `aria-pressed` is used. Fix: a constant "Verify Evidence" label, with the state in `aria-pressed` and a visible "Evidence Verified" badge outside the button. HW1's Share button had the same flaw (`aria-pressed` plus ", link shared" in its name). It is an action, not a toggle, so it is now a plain button with "Link shared." as status text.
- **S4. `alt={post.caption}` next to `<p>{post.caption}</p>`.** Screen-reader users hear the caption twice. The alt text now names the image ("Evidence photo posted by <author>"). The pending card had the same duplication and was fixed too.
- **S5. `key={post._id}` on the `<article>` inside the component.** A key only works on the element returned by `map`, so there it does nothing. The key sits on the `<li>` at the map site (`PostStream`).
- **S6. `useState(false)` for the verified state.** The state is lost on remount, never reaches the server, and never reaches other viewers. HW1 already persists verifications, with optimistic updates and Pusher deltas, so the card takes `verified` and `onToggleVerified` from `PostCard`. The E2E test verifies, reloads, and finds the button still pressed, and the author sees the count live.
- **Minor.**
  - `new Date(...).toLocaleDateString()` depends on the machine's locale and time zone. The card uses a fixed `en-GB`/UTC formatter, so tests and screenshots are deterministic.
  - `Math.round(Date.now() / 1000)` is kept as written.
  - The contract imports a ready-made `verifyFirebaseToken`. Here it is injected (`requireFirebaseUser(getAdminAuth)`) so tests can use a fake `verifyIdToken`.
  - The route is TypeScript inside HW1's JavaScript server. It runs on Node ≥ 22.18 type stripping and is checked by `npm --prefix server run typecheck`.
