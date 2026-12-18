# LAB6 · Exercise 0 — working log

Session transcript for ex0 (0.1 auth hygiene · 0.2 FormData & delta feed · Sprint 1 social evidence feed), from the LAB6 request to the ex0 push. Tool output is truncated; email redacted. Commits: 4ce6ee1, d9fb7e0, cd87dfa.

---

❯ đây là exercise từ 0 đến 3 bạn đọc và làm trong LAB6/EXERCISE từng exercise sẽ là từng folder riêng, làm tuần tự từng exercise hoặc homework, tự chia nhỏ từng exercise ra 3 lần commit và phải có AI_AUDIT_FAILURE cho từng cái đặt tên là AI_AUDIT_FAILURE_0,1,2,3 tất cả phải tuân thủ theo luật trong file Project_Rules.md, làm xong 1 exercise thì push lên rồi làm tiếp, có thể là exerise mới thì cứ làm hoặc sẽ có homework là làm tiếp từ cái đã làm ở LAB trước nên tìm đúng và làm tiếp nhưng k được làm đè hay thay đổi LAB cũ và phải làm đúng trong LAB6/EXERCISE, Sau đó lưu working log này lại đặt tên là log_working và commit push lên, sprint hay các yêu cầu sau cái nào thì là của exercise đó phải làm đúng yêu cầu [Image #8] [Image #12] [Image #11] [Image #10] [Image #9] [Image #7] [Image #5]

● Đây là một chuỗi rất lớn (4 exercise, 12 commit, có Firebase, Pusher, R2 và MCP). Trước tiên tôi đọc LAB5, nơi Sprint 1 bảo "transition Lab 5's Evidence Dashboard", và kiểm tra LAB6 cùng file luật.

● Bash(Check repo state, LAB6, rule files, LAB5 memory)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r" && git status --short | head; git log --oneline -8; ls LAB6 LAB6/* 2>&1 | head; find . -maxdepth 3 -iname "Project_Rule*" -not -path "*/node_modules/*"; cat "C:/Users/admin/.claude/projects/D--someweirdwebforV3rm0u1h-MSIS207-R11-CTTT-static-web-v3r/memory/lab5-hw-series.md"

  ⎿   M LAB3/HW/drumKit/index.html
      M LAB3/HW/pubgArena/index.html
     ?? LAB5/EXERCISE/Project_Rule.md
     ?? LAB5/EXERCISE/log_working.md
     ?? LAB5/HW/
     ?? LAB6/
     15d25d5 docs: add LAB4 HW working log
     263b517 feat(a11y): add WCAG 2.2 AA focus management to the photo dialog
     508cabf feat(dialog): drive a native <dialog> modal from ?photoId via useSearchParams
     9b981b0 feat(gallery): add PhotoGalleryLayout with album routes and responsive grid
     1e9331e feat(api): add Express forum API with abortable useForumMessages hook
     87cb6c5 feat(appeal): add context form engine with derived validation and SLA timer
          … +36 lines

● Bash(Check origin ahead and worktrees)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r" && git fetch -q origin && git log --oneline main..origin/main | head -20; git worktree list; diff LAB6/EXERCISE/Project_Rule.md LAB4/HW/Project_Rule.md && echo SAME_RULES

  ⎿  4ee2ca3 docs(lab5-hw): add working log for HW1-HW3
     917b0fb feat(deploy): add production e2e, Lighthouse gate, Docker/Render config and AI audit 3
     e6d9b31 feat(client): add dual-room chat UI with @container drawer and leak-free Pusher hook
     0a44cff feat(api): add Firebase Bearer guard, dual-room API and scoped change stream
     6ee3cf9 feat(safety): add untrusted chat stream, llms.txt and robots.txt
     d957f4c feat(webmcp): gate draftCommunityAppeal behind Zod validation and human consent
     bbb7c4f feat(webmcp): register read-only telemetry and ban-timeline tools
     cf86213 feat(filter): add zero-effect player/stage filtering and sourced case file
     8ba1682 feat(reels): add recoil telemetry HUD and GPU marquee to the reel card
     1f7c606 feat(api): add AppealSignature unique index and idempotent atomic endorse
     D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r 15d25d5 [main]
     SAME_RULES

● Bash(Compare untracked LAB5 files with origin)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r" && git ls-files --others --exclude-standard LAB5 | head -50 | while read f; do if git cat-file -e "origin/main:$f" 2>/dev/null; then if git show "origin/main:$f" | cmp -s - "$f"; then echo "SAME $f"; else echo "DIFF $f"; fi; else echo "NEW  $f"; fi; done | sort | uniq -c -w4 | head; git ls-files --others --exclude-standard LAB5 | wc -l

  ⎿        1 DIFF LAB5/HW/Project_Rule.md
           2 NEW  LAB5/EXERCISE/Project_Rule.md
     3

● Bash(Show untracked LAB5 files and rule diff)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r" && git ls-files --others --exclude-standard LAB5; git diff --no-index <(git show origin/main:LAB5/HW/Project_Rule.md) LAB5/HW/Project_Rule.md | head -20

  ⎿  LAB5/EXERCISE/Project_Rule.md
     LAB5/EXERCISE/log_working.md
     LAB5/HW/Project_Rule.md
     error: Could not access '/proc/1087/fd/63'

● Bash(Diff LAB5 HW rule file with origin)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r" && git show origin/main:LAB5/HW/Project_Rule.md > /tmp/origrule.md; diff /tmp/origrule.md LAB5/HW/Project_Rule.md | head; git ls-tree -r --name-only origin/main LAB5/EXERCISE | grep -i "log_working\|Project_Rule"

  ⎿  1,24c1,24
     < Dưới đây là 4 quy tắc (Project Rules) cốt lõi kèm theo lý do chi tiết (giống như phần ghi chú trong sổ tay của bạn) dành cho dự án Mini-React này:
     < 
     < 1. Quy tắc: Zero Div-Soup (Cấm lạm dụng thẻ Div)
     < Quy tắc: Bắt buộc sử dụng các thẻ HTML ngữ nghĩa chính xác cho từng thành phần giao diện (ví dụ: <main>, <header>, <section>, <h1, <p>, <button>), tuyệt đối không bọc mọi thứ bằng thẻ <div> vô nghĩa.
     < Lý do:
     < Giúp cấu trúc cây DOM sáng sủa, dễ đọc và dễ bảo trì.
     < Tăng tính khả dụng (Accessibility - a11y) để các trình đọc màn hình (Screen Readers) cho người khuyết tật có thể nhận diện đúng vai trò của từng thành phần.
     < Tối ưu hóa SEO và tuân thủ các chuẩn kỹ thuật phát triển web hiện đại.
     < 2. Quy tắc: Strict Typeguard Verification (Kiểm tra kiểu dữ liệu nghiêm ngặt)

● Only line endings differ (identical content). Checking whether this can fast-forward:

● Bash(Check fast-forward and content equality)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r" && git merge-base --is-ancestor main origin/main && echo FF_OK; git log --oneline origin/main -12 | tail -3; diff <(tr -d '\r' < /tmp/origrule.md) <(tr -d '\r' < LAB5/HW/Project_Rule.md) && echo CONTENT_SAME

  ⎿  FF_OK
     1f7c606 feat(api): add AppealSignature unique index and idempotent atomic endorse
     15d25d5 docs: add LAB4 HW working log
     263b517 feat(a11y): add WCAG 2.2 AA focus management to the photo dialog
     CONTENT_SAME

● Bash(Back up rule file, fast-forward main)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r" && S="C:/Users/admin/AppData/Local/Temp/claude/50d6cabe54ff641f/35626c3f-5cf3-499a-8943-05e5cab6a01f/scratchpad"; cp LAB5/HW/Project_Rule.md "$S/lab5-hw-Project_Rule.local.md" && rm LAB5/HW/Project_Rule.md && git merge --ff-only origin/main 2>&1 | tail -2 && git status --short | head; ls LAB5/HW

  ⎿   create mode 100644 LAB5/HW/hw3-multiRoomChat/vite.config.js
      create mode 100644 LAB5/HW/log_working.md
      M LAB3/HW/drumKit/index.html
      M LAB3/HW/pubgArena/index.html
     ?? LAB5/EXERCISE/Project_Rule.md
     ?? LAB5/EXERCISE/log_working.md
     ?? LAB6/
     Project_Rule.md
     hw1-telemetryReels
     hw2-webmcpCopilot
     hw3-multiRoomChat
     log_working.md

● Local `main` is now in sync. Next I'm checking how LAB5 handled Firebase, Pusher and the "Evidence Dashboard", because LAB6 builds on them:

● Bash(Inspect LAB5 evidence dashboard and hw3 stack)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB5" && git log --oneline --stat c539499 -1 | head -30; ls EXERCISE/0.1/src EXERCISE/0.1/src/* | head -40; java -version 2>&1 | head -1; cat HW/hw3-multiRoomChat/package.json | head -40

  ⎿  c539499 feat(layout): integrate responsive evidence dashboard sprint
      LAB5/EXERCISE/0.1/src/App.jsx                     | 28 ++++----
      LAB5/EXERCISE/0.1/src/components/EvidenceGrid.jsx | 11 ++--
      LAB5/EXERCISE/0.1/src/components/PeopleLayout.jsx | 20 ++++++
      LAB5/EXERCISE/0.1/src/components/ThemeToggle.jsx  |  4 +-
      LAB5/EXERCISE/0.1/src/styles/layout.css           | 79 +++++++++++++++++------
      LAB5/EXERCISE/0.1/src/styles/theme.css            | 41 +++++++++---
      6 files changed, 133 insertions(+), 50 deletions(-)
     EXERCISE/0.1/src/App.jsx
     EXERCISE/0.1/src/main.jsx
     
     EXERCISE/0.1/src:
          … +57 lines

● Java is available, so the Firebase Auth Emulator works. Now the local Pusher server and Firebase wiring that LAB5 HW3 built, which I can copy (without editing LAB5):

● Bash(List LAB5 hw3 files)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB5/HW/hw3-multiRoomChat" && find . -path ./node_modules -prune -o -path ./server/node_modules -prune -o -type f -print | grep -v -E "dist/|test-results|lighthouse/" | head -60; cat server/package.json

  ⎿  ./.dockerignore
     ./.env.example
     ./.env.stack
     ./.gitignore
     ./AI_AUDIT_FAILURE_3.md
     ./DEPLOY.md
     ./Dockerfile
     ./e2e/chat.spec.js
     ./firebase.json
     ./index.html
     ./package-lock.json
     ./package.json
          … +81 lines

● Bash(Read LAB5 local pusher and firebase setup)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB5/HW/hw3-multiRoomChat" && cat server/src/dev/localPusher.js src/lib/pusherLocal.js src/lib/realtimeConfig.js src/lib/firebase.js server/src/config/firebaseAdmin.js server/src/middleware/auth.middleware.js server/src/config/pusher.js .env.stack firebase.json | head -330

  ⎿  // Development-only Pusher Channels server: the subset of the Pusher protocol
     // used by `pusher` (server SDK, HTTP events API) and `pusher-js` (browser,
     // WebSocket protocol 7). Lets the full realtime path run locally without
     // cloud keys. Not for production: requests are not signature-verified.
     const http = require('node:http');
     const { WebSocketServer } = require('ws');
     
     function createLocalPusher({ port = 6001, host = '127.0.0.1', log = () => {} } = {}) {
       const channels = new Map(); // channel -> Set<ws>
       const stats = { connectionsOpened: 0, connectionsClosed: 0, eventsPublished: 0, deliveries: 0 };
       let socketSeq = 0;
     
          … +279 lines

● Bash(Read LAB5 devStack and e2e sign-in)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB5/HW/hw3-multiRoomChat" && cat server/src/scripts/devStack.js | head -60; sed -n 1,60p e2e/chat.spec.js; cat playwright.config.js; ls ~/AppData/Local/npm-cache/_npx 2>/dev/null | head;

  ⎿  // Full local stack without cloud keys (continued from ex3):
     //   - MongoDB single-node replica set (change streams need one)
     //   - local Pusher-protocol server on :6003 (WebSocket + HTTP events API)
     //   - API on :4193, Firebase Admin pointed at the Auth Emulator (:9099)
     // Start the emulator separately: `npm run emulators` in the client folder.
     // Demo values only; nothing here is a secret.
     // Set SERVE_CLIENT=true (after `npm run build:stack`) to serve the built SPA
     // from the API, exactly like the production deploy.
     const { MongoMemoryReplSet } = require('mongodb-memory-server');
     const { createLocalPusher } = require('../dev/localPusher');
     
     const DEV_ENV = {
          … +133 lines

● The LAB5 stack (local Pusher, Auth Emulator, in-memory MongoDB) can be copied as-is. Now checking that the packages the slides name really exist on npm, especially the v2 MCP SDK and `ToolLoopAgent`:

● Bash(Check npm versions of required packages)
     for p in @modelcontextprotocol/server @modelcontextprotocol/sdk @modelcontextprotocol/client @modelcontextprotocol/node zod ai @ai-sdk/google @google/genai @playwright/mcp chrome-devtools-mcp @aws-sdk/s3-request-presigner @aws-sdk/client-s3 multer file-type firebase firebase-admin pusher-js zod-to-json-schema @modelcontextprotocol/express; do printf "%-34s " "$p"; npm view "$p" version dist-tags.next time.modified 2>/dev/null | tr '\n' ' '; echo; done

  ⎿  @modelcontextprotocol/server       version = '2.6.0' time.modified = '2026-12-17T18:55:57.008Z' 
     @modelcontextprotocol/sdk          version = '1.32.3' time.modified = '2026-12-17T18:51:28.616Z' 
     @modelcontextprotocol/client       version = '2.6.0' time.modified = '2026-12-17T18:55:57.672Z' 
     @modelcontextprotocol/node         version = '2.1.3' time.modified = '2026-12-17T18:54:51.693Z' 
     zod                                version = '4.6.7' dist-tags.next = '3.25.0-beta.20250519T094321' time.modified = '2026-12-12T03:21:12.710Z' 
     ai                                 version = '7.1.14' time.modified = '2026-12-17T23:01:10.100Z' 
     @ai-sdk/google                     version = '4.0.145' time.modified = '2026-12-17T23:00:17.005Z' 
     @google/genai                      version = '3.11.1' dist-tags.next = '2.9.0-rc.0' time.modified = '2026-12-16T23:47:12.328Z' 
     @playwright/mcp                    version = '0.0.88' dist-tags.next = '0.0.79-alpha-1787869812000' time.modified = '2026-12-17T23:32:35.535Z' 
     chrome-devtools-mcp                version = '1.17.0' time.modified = '2026-12-17T15:58:42.252Z' 
     @aws-sdk/s3-request-presigner      version = '3.1193.0' time.modified = '2026-12-17T19:49:46.327Z' 
     @aws-sdk/client-s3                 version = '3.1193.0' time.modified = '2026-12-17T19:50:07.585Z' 
          … +7 lines

● Bash(Read LAB5 sourced case file)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r" && git show --stat cf86213 | head -20; f=$(git show --name-only --format= cf86213 | grep -i -E "case|source" | head -3); echo "$f"; for x in $f; do sed -n 1,80p "$x"; done

  ⎿  commit cf86213d9f62472431f463af164f02fdb98cf79f
     Author: Lu Le Huong Giang <lulehuonggiang@gmail.com>
     Date:   Fri Dec 18 02:00:41 2026 +0700
     
         feat(filter): add zero-effect player/stage filtering and sourced case file
         
         - The evidence list lives in AppStateContext (slide 23). EvidenceGrid
           filters and paginates with useMemo, keys items by _id, and has no
           useEffect.
         - FilterBar is two <fieldset> groups of <button aria-pressed> for
           Himass/TanVuu and Asia Stars Day 1-3. A filter change resets the page
           inside the reducer and refreshes that slice from the API with an
          … +103 lines

● Bash(Find and read sourced case data)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB5/HW/hw1-telemetryReels" && grep -rl "invenglobal\|Inven" --include=*.js --include=*.json . | grep -v node_modules | head; f=$(grep -rl "invenglobal" --include=*.js server/src | head -1); sed -n 1,90p "$f"

  ⎿  ./server/src/data/caseTimeline.js
     ./server/src/lib/taxonomy.js
     // Esports case verification data: the Krafton ruling on Himass and TanVuu.
     // Every entry states only what its cited sources report. Where sources
     // disagree, the disagreement is listed in `discrepancies` instead of being
     // silently resolved. Sources were read on 18 Dec 2026.
     
     const INVEN_DATALAB = {
       label: 'Inven Global (19 Sep 2026): Stream sniping allegations proven true',
       url: 'https://www.invenglobal.com/datalab/articles/26248/stream-sniping-allegations-proven-true-krafton-belatedly-identifies-region-and-players-involved',
     };
     const INVEN_RULING = {
          … +80 lines

● I'll reuse this sourced data (copied, with the sources) as the seed for the Sprint 1 feed. Saving the LAB6 plan to memory first, since this is a long job:

● Bash(Save LAB6 plan memory)
     M="C:/Users/admin/.claude/projects/D--someweirdwebforV3rm0u1h-MSIS207-R11-CTTT-static-web-v3r/memory"; cat > "$M/lab6-exercise-series.md" <<'EOF'
     ---
     name: lab6-exercise-series
     description: LAB6/EXERCISE ex0–ex3 task (2026-12-18) — mapping of slides to folders, commit plan, audit naming/format, local stand-ins for cloud services
     metadata:
       type: project
     ---
     
          … +12 lines

  ⎿  (Bash completed with no output)

● Bash(Scaffold ex0 client and install)
     mkdir -p "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0/"{src/auth,src/lib,src/components,e2e} && cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && cat > package.json <<'EOF'
     {
       "name": "lab6-social-evidence-feed",
       "private": true,
       "version": "0.1.0",
       "type": "module",
       "scripts": {
         "dev": "vite",
          … +31 lines

  ⎿  npm warn install-scripts Run `npm install-scripts ls` to review, or `npm install-scripts approve <pkg>` to allow.
     {
       "compilerOptions": {
         "target": "ES2022",
         "lib": ["ES2022", "DOM", "DOM.Iterable"],
         "module": "ESNext",
         "moduleResolution": "bundler",
         "jsx": "react-jsx",
         "strict": true,
         "noUnusedLocals": true,
         "noUnusedParameters": true,
         "isolatedModules": true,
          … +6 lines

● Now the TS config (strict plus extra checks), env handling with Zod, Firebase, and the auth schemas:

● Bash(Write tsconfig, env, firebase, schemas; typecheck)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && cat > tsconfig.json <<'EOF'
     {
       "compilerOptions": {
         "target": "ES2022",
         "lib": ["ES2023", "DOM", "DOM.Iterable"],
         "module": "ESNext",
         "moduleResolution": "bundler",
         "jsx": "react-jsx",
          … +195 lines

  ⎿  (Bash completed with no output)

❯ This session is being continued from a previous conversation that ran out of context. The summary below covers the earlier portion of the conversation.
  
  
  Summary:
  1. Primary Request and Intent:
     - Turn 1: "READ LAB3 and LAB4 to understand the project context". Done; a summary was given.
     - Turn 2 (LAB4 HW1–3 from slide images): build each homework in its own folder under LAB4/HW, in order. Split each into exactly 3 commits, give each an AI_AUDIT_FAILURE file (AI_AUDIT_FAILURE1/2/3), follow Project_Rules.md, and push after each homework. Some homeworks continue earlier labs: "tìm đúng và làm tiếp nhưng k được làm đè hay thay đổi LAB cũ và phải làm đúng trong LAB4/HW". **All done and pushed.**
     - Turn 3: "lưu working log đặt tên là log_working này lại và commit push lên LAB4/HW". **Done**: LAB4/HW/log_working.md, commit 15d25d5, pushed. It was generated from the session transcript JSONL with the email redacted.
     - Turn 4 (CURRENT): LAB6 exercises 0–3 from 12 slide images. Verbatim: "đây là exercise từ 0 đến 3 bạn đọc và làm trong LAB6/EXERCISE từng exercise sẽ là từng folder riêng, làm tuần tự từng exercise hoặc homework, tự chia nhỏ từng exercise ra 3 lần commit và phải có AI_AUDIT_FAILURE cho từng cái đặt tên là AI_AUDIT_FAILURE_0,1,2,3 tất cả phải tuân thủ theo luật trong file Project_Rules.md, làm xong 1 exercise thì push lên rồi làm tiếp, có thể là exerise mới thì cứ làm hoặc sẽ có homework là làm tiếp từ cái đã làm ở LAB trước nên tìm đúng và làm tiếp nhưng k được làm đè hay thay đổi LAB cũ và phải làm đúng trong LAB6/EXERCISE, Sau đó lưu working log này lại đặt tên là log_working và commit push lên, sprint hay các yêu cầu sau cái nào thì là của exercise đó phải làm đúng yêu cầu"
  
     Slide contents (LAB6):
     - **0.1** React 19 createRoot, TS Strict & Auth Hygiene.
       - Purge ReactDOM.render; use createRoot from react-dom/client.
       - Kill keystroke auth loops: `useEffect(fn, [user, username])` re-subscribed Firebase onAuthStateChanged on every keystroke.
       - Remove obsolete `<center>` tags and unlabeled `<input>` fields.
       - Upgrade the Firebase v8 namespaced SDK to modular v10+.
       - Target: strict TS interfaces plus Zod runtime schemas for the credential and registration payloads; native accessible `<dialog>` modals with labels linked via useId(); form onSubmit instead of button onClick; secrets only from VITE_ env vars, no hardcoded API secrets.
     - **0.2** Native FormData, Stable Keys & Delta Feed Sync.
       - Remove the Node-only 'form-data' package from the client and its manual multipart boundary headers.
       - Fix the `postDat` typo ReferenceError.
       - Add the missing `key={post._id}`; remove console.log inside JSX ternaries.
       - Replace the clickable `<div className="post_option">` with `<button>`.
       - Target: native FormData; delta-state sync that merges Pusher payloads deduplicated by _id instead of refetching /posts; cleanup with `channel.unbind_all()` and `pusher.disconnect()` in the useEffect return.
     - **Sprint 1** #JUSTICEFORHIMASSTANVUU Social Evidence Feed.
       - Transition Lab 5's Evidence Dashboard into a social media evidence feed.
       - Components: `<StoriesStrip/>`, `<EvidenceUploadForm/>`, `<PostStream/>`.
       - React 19 createRoot with strictly typed PostProps and StoryProps.
       - Like, Verify and Share as `<button>` with dynamic aria-pressed and aria-label.
       - A usePusherDelta hook that prepends new posts deduplicated by _id.
       - Zero console warnings and zero key errors; matches the reference "Part 2, Slide 23".
     - **1.1** Replacing Legacy GridFS with Presigned Storage. GridFS is deprecated. The flow is:
       1. The client requests a short-lived signed upload URL from Express 5, sending file metadata (MIME type, size).
       2. The browser uploads the binary directly to R2/S3/Cloudinary.
       3. The client POSTs lightweight JSON metadata (the CDN URL) to Express 5 for MongoDB.
     - **1.2** Express 5 Signing API & Multer v2.5 Security.
       - Remove useNewUrlParser and useUnifiedTopology; use async/await, with Express 5 forwarding rejected promises.
       - Post schema: authorUid, mediaUrl, caption, timestamps:true, compound indexes for `.sort({createdAt:-1})`.
       - Bind ContentType in the signature; expiresIn ≤ 300s.
       - multer ≥ 2.3.0 (GHSA-qvfw-j98x-7q72); limits.fileSize 5MB; validate magic bytes.
     - **Sprint 2** Signed Direct Media Upload Pipeline.
       - POST /api/v2/media/sign, protected by Firebase Bearer ID-token middleware plus Zod: image/jpeg, image/png or image/webp, size ≤ 5MB.
       - A React ImageUpload component that streams to R2/Cloudinary with XHR or fetch and shows an animated progress bar.
       - Then an authenticated POST /api/v2/posts to MongoDB.
       - Verification: 400 for oversized files or bad MIME types; 401 without a token; zero bundle leaks of the R2 secret or Cloudinary secret; matches Part 2 slides 24–25.
     - **2.1** Custom MCP Server (v2 SDK).
       - Use `@modelcontextprotocol/server` with zod/v4; avoid the legacy v1 `@modelcontextprotocol/sdk`.
       - `server.registerTool(name, {description, inputSchema, outputSchema}, handler)`.
       - stdio: stdout carries only JSON-RPC; logs go to stderr.
       - Streamable HTTP: strict Origin validation (HTTP 403 on mismatch), bind to 127.0.0.1.
       - Errors return `{isError:true, content:[{type:'text',text}]}` without terminating the process.
     - **2.2** ToolLoopAgent, Playwright MCP & DevTools MCP.
       - ToolLoopAgent (AI SDK or Google GenAI SDK) with `stopWhen: isStepCount(20)`.
       - `toolApproval: { applyPatch: 'user-approval' }` for state-mutating tools.
       - Gemini via @google/genai over remote Streamable HTTP MCP.
       - @playwright/mcp `browser_snapshot` for accessibility trees; chrome-devtools-mcp for LCP/INP, network and console.
       - Autonomous self-healing that submits repair patches for human review.
     - **3.1** AGENTS.md Standard & Verification CI Gates.
       - AGENTS.md at the repo root covering environment setup, test commands, style rules, boundary restrictions and PR guidelines; local AGENTS.md files take precedence in monorepos.
       - GitHub Actions gates: `tsc --noEmit`, ESLint, Vitest (bug-reproduction tests before a fix), Playwright E2E.
     - **3.2** Job-Winning Web Developer Skills 2026. This slide is informational. It lists six differentiators:
       1. Strict typing plus Zod.
       2. Modern architectures (React 19, Next.js 15, Vite).
       3. Robust backend and security (PostgreSQL, OAuth 2.1, secure session tokens, XSS/CSRF).
       4. Automated CI/CD and observability (Vitest, Playwright, GitHub Actions, Sentry/OpenTelemetry).
       5. AI verification discipline.
       6. MCP tooling and accessibility.
     - **Sprint 3** Build Your Own Web-Dev Audit & QA Agent.
       - A custom TypeScript MCP server (@modelcontextprotocol/server + zod/v4) with two tools: `check_env_leaks` (hardcoded secrets, un-gitignored .env files, leaked API keys) and `audit_wcag_buttons` (interactive elements must be `<button>` with ARIA, not clickable `<div>` tags).
       - AGENTS.md at the repo root.
       - A Playwright MCP snapshot audit against the Sprint 1 Social Feed.
       - Must detect a deliberately planted secret or unlabeled button and return structured JSON-RPC errors with `isError: true`; outputs use structuredContent; local CI must pass; reference Part 2 slides 26–27.
     - **Live Defense** slide: AI_FAILURE_AUDIT.md must be structured Markdown logging real AI hallucination and generation failures. Each failure needs a 4-part post-mortem:
       1. Prompt issued.
       2. Faulty AI output.
       3. Architectural root-cause explanation.
       4. Verified manual fix applied (commit and tests).
       Example categories: deprecated gridfs-stream, legacy ReactDOM.render, invalid MCP v1 tool definitions, omitted Multer limits. Include these only if they really happened; do not fabricate.
  
  2. Key Technical Concepts:
     - Front end: React 19, Vite 8, Vitest 5 with jsdom 30 and Testing Library, Playwright with Microsoft Edge (channel msedge) and @axe-core/playwright (WCAG 2.2 AA tags), React Router 7.18 (data router, errorElement, useSearchParams), TypeScript strict, zod 4.6.7.
     - Back end: Express 5 (async errors auto-forwarded), Mongoose 8 with mongodb-memory-server, supertest, node:test.
     - Realtime and auth: Firebase 13.5.1 modular SDK plus firebase-admin 14.7, with the Firebase Auth Emulator via `npx --yes firebase-tools@15` (Java 25 is installed); pusher-js 8.6 with a local Pusher-protocol server.
     - Storage, upload and AI packages: @aws-sdk/client-s3 and s3-request-presigner 3.1193; multer 2.5.0; file-type 22.4; @modelcontextprotocol/server 2.6.0 (also client 2.6.0, node 2.1.3, express 2.0.3; v1 sdk is 1.32.3); ai 7.1.14 (ToolLoopAgent); @ai-sdk/google 4.0.145; @google/genai 3.11.1; @playwright/mcp 0.0.88; chrome-devtools-mcp 1.17.0. All were verified to exist on npm.
     - Node is v24.22.1, which supports native TypeScript type stripping. Docker Desktop is not running.
     - Working method: mutation checks (remove a guard and confirm a test fails); audits record only real defects with evidence; problems in slide contracts are listed separately as spec issues.
     - Project rules (identical in LAB4/HW, LAB6/EXERCISE and LAB6/HW Project_Rule.md):
       1. Zero Div-Soup (semantic tags only).
       2. Strict typeguards (TypeError on bad input).
       3. XSS-safe rendering (no innerHTML or dangerouslySetInnerHTML).
       4. Single-direction recursive mounting (no orphan nodes; DOM order matches data order).
       Tests strip comments before checking source for `<div` and innerHTML.
  
  3. Files and Code Sections:
     - **LAB4 HW (all committed and pushed)**
       - LAB4/HW/hw1-swipeDeck: React client plus server/ (Express 5 + Mongoose 8, ESM, vitest + supertest + mongodb-memory-server). Ports: Vite 5181, API 4181. Commits a48e091, f43e148, d0fcb58. Includes AI_AUDIT_FAILURE1.md. After the commit, src/hooks/usePersistentDeck.js was reported as "changed on disk" (an external change; it was not reviewed).
       - LAB4/HW/hw2-appealTribunal: Router v7 dossier app plus server/ (CommonJS Express, node:test). Vite 5173 (matches the slide's CORS contract), API 4182. Commits 9d5b3a8, 87cb6c5, 1e9331e. Includes AI_AUDIT_FAILURE2.md.
       - LAB4/HW/hw3-photoGallery: gallery with a URL-driven native dialog. Vite 5183. Commits 9b981b0, 508cabf, 263b517. Includes AI_AUDIT_FAILURE3.md.
       - LAB4/HW/log_working.md: commit 15d25d5, pushed.
       - The transcript-to-markdown converter script is at scratchpad/export_log.py. It reads `C:/Users/admin/.claude/projects/D--someweirdwebforV3rm0u1h-MSIS207-R11-CTTT-static-web-v3r/<session>.jsonl` and outputs `❯` user prompts, `●` assistant text and tool calls (Bash commands truncated to 8 lines), and `⎿` results truncated to 12 lines. It redacts the email and renders images as [Image]. The current session id is 35626c3f-5cf3-499a-8943-05e5cab6a01f.
       - Usage: `python export_log.py <jsonl> <dst>`
     - **Git sync done in turn 4**
       - origin/main was ahead with 10 LAB5 HW commits from another session (up to 4ee2ca3 "docs(lab5-hw): add working log for HW1-HW3").
       - Untracked LAB5/HW/Project_Rule.md differed only by CRLF. It was backed up to scratchpad/lab5-hw-Project_Rule.local.md, deleted, and then `git merge --ff-only origin/main` succeeded.
       - Remaining untracked files: LAB5/EXERCISE/Project_Rule.md, LAB5/EXERCISE/log_working.md, LAB6/.
       - Pre-existing modified files (not mine, never commit): LAB3/HW/drumKit/index.html and LAB3/HW/pubgArena/index.html.
     - **LAB5 files read for reuse (copy only, never modify)**
       - LAB5/HW/hw3-multiRoomChat:
         - server/src/dev/localPusher.js: a CommonJS local Pusher server using http + ws. It serves POST /apps/:id/events and GET /stats, and the WebSocket supports pusher:subscribe, unsubscribe and ping.
         - src/lib/pusherLocal.js: a Vite alias subclass of pusher-js with wsHost/wsPort, forceTLS false, enabledTransports ["ws"].
         - src/lib/firebase.js: lazy modular init, isFirebaseConfigured, connectAuthEmulator via VITE_FIREBASE_AUTH_EMULATOR_HOST.
         - server/src/config/firebaseAdmin.js: lazy firebase-admin, FIREBASE_PROJECT_ID, FIREBASE_AUTH_EMULATOR_HOST.
         - server/src/middleware/auth.middleware.js: Bearer regex `/^Bearer ([A-Za-z0-9._-]+)$/`, verifyIdToken, 401 for a missing or invalid token, 503 when auth is not configured.
         - server/src/config/pusher.js: createPusher from env with optional PUSHER_HOST and PUSHER_PORT.
         - server/src/scripts/devStack.js: MongoMemoryReplSet plus local Pusher plus the API with demo env.
         - .env.stack: demo values for VITE_PUSHER_* and VITE_FIREBASE_* with emulator host 127.0.0.1:9099.
         - firebase.json: auth emulator on 127.0.0.1:9099, ui disabled, singleProjectMode.
         - e2e/chat.spec.js: emulator sign-up via REST `POST http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`, and a popup sign-in flow.
       - LAB5/HW/hw1-telemetryReels/server/src/data/caseTimeline.js: the SOURCED Himass/TanVuu case facts. Use only these facts and do not invent any.
         - Event: PUBG Asia Stars 2026; publisher KRAFTON; ban date 2026-09-23.
         - Players: Himass (Anyone's Legend), TanVuu (GAM x TE).
         - Timeline entries day-1, first-notice, player-apologies, second-notice, ruling, operator-apology and team-responses, with sources from Inven Global articles 26248, 26456 and 26457 and from Khan 202609241017007.
         - Discrepancies list: team name, policy clause, streamer spelling, AI translation.
       - LAB5/EXERCISE/0.1: the "Evidence Dashboard" (EvidenceCard, EvidenceGrid, Pagination, PeopleLayout, ThemeToggle, AppProvider/appReducer).
     - **Memory**
       - Created memory/lab6-exercise-series.md (plan, mapping and stand-ins) and added it to the MEMORY.md index.
       - Updated memory/lab4-hw-series.md to record that LAB4 HW is done and to note the ports.
     - **LAB6/EXERCISE/ex0 (in progress, nothing committed yet)**
       - Directories created: src/auth, src/lib, src/components, e2e.
       - package.json written (name lab6-social-evidence-feed):
         - Scripts: dev, `build: "tsc --noEmit && vite build"`, typecheck, test (vitest run), `emulators: "npx --yes firebase-tools@15 emulators:start --only auth --project demo-lab6"`, test:e2e.
         - Dependencies: firebase ^13.5.1, react/react-dom ^19.3.1, zod ^4.6.7.
         - devDependencies: the same test and TypeScript toolchain as LAB4 1.1 (typescript ^5.6.0, @types/react, @types/node ^22.20.5, etc.).
       - npm install succeeded.
       - .gitignore was copied from LAB4 hw3 and extended with `.env`, `.env.local`, `*.local`, `firebase-debug.log`.
       - The LAB4/EXERCISE/1.1 tsconfig was viewed as the template: target ES2022, moduleResolution bundler, jsx react-jsx, strict, noUnusedLocals/Parameters, isolatedModules, skipLibCheck, noEmit, `types: ["vite/client","vitest/globals","node"]`, include src, e2e and the configs.
  
  4. Errors and fixes (all LAB4 HW; these are recorded in the audits):
     - **HW1**
       - Missing RTL cleanup (vitest has no globals) caused 13 failures. Fixed with `afterEach(cleanup)` in setupTests.
       - A vacuous "arrows don't scroll" e2e test was removed.
       - The server LIFO test survived a mutation of the `top.seq` guard; it now asserts the exact error message.
       - A cancelled strict-mode load still called replaceSessionId, and the test for it was vacuous because the SwipeDeck key was identical. The guard now runs right after the last await, and the tests were rewritten.
       - The Playwright `route("**/api/**")` also blocked /src/api/deckApi.js. Fixed with a pathname predicate.
     - **HW2**
       - The layout ran full validation on every record, so the per-route errorElement could never be reached. Split into assertNavEntries plus assertDossier in the detail page.
       - The SLA display used floor, which was stale by one second. Changed to Math.ceil.
       - vi.setSystemTime does not advance fake timers. Fixed by using advanceTimersByTime.
       - The stale-first ordering was untested and the finally-guard mutation survived. A test for it was added.
       - Test assumptions were wrong in two places (tab touched the Match ID field; rule tests matched comments). Fixed in the tests.
     - **HW2 build error**: `node --test tests/` failed. Fixed with the glob `"tests/**/*.test.js"`.
     - **HW3**
       - restoreFocus had no fallback on the 404 album page. Added a fallback to h1#gallery-title (tabIndex -1).
       - The figcaption repeated the alt text. The caption is now album plus credit only.
       - A comment contradicted the disabled Prev/Next behavior. The comment was fixed.
     - **HW3 test environment**: jsdom has no dialog support. Added a spec-faithful polyfill in setupTests: showModal throws if already open, close fires the close event asynchronously, Escape triggers cancel then close, and `form method=dialog` closes the dialog.
     - **LAB4 HW user feedback**: none negative; the user simply proceeded to the next tasks.
  
  5. Problem Solving:
     - Cloud services are replaced locally because no accounts exist: the Firebase Auth Emulator, the local Pusher server copied from LAB5, mongodb-memory-server, and a planned local R2 stand-in that verifies SigV4 presigned PUTs by re-presigning with @smithy/signature-v4 (or a Cloudinary-style signature).
     - Gemini live runs need an API key, which is unavailable. The plan is to test with the AI SDK mock model and document the gap.
     - GitHub Actions only runs workflows from the repo-root .github, but the user said to work inside LAB6/EXERCISE. The plan is to put the workflow and AGENTS.md inside LAB6/EXERCISE/ex3, add an `npm run ci` script, and tell the user that the root workflow would need their approval.
  
  6. All user messages:
     - "READ LAB3 and LAB4 to understand the project context"
     - [8 images: HW1 Card-Swipe Deck, HW2 Appeal Tribunal, slides 23–27, slide 30] "đây là homework từ 1 đến 3 bạn đọc và làm trong LAB4/HW từng homework sẽ là từng folder riêng, làm tuần tự từng homework, tự chia nhỏ từng homework ra 3 lần commit và phải có AI_AUDIT_FAILURE cho từng cái đặt tên là AI_AUDIT_FAILURE1,2,3 tất cả phải tuân thủ theo luật trong file Project_Rules.md, làm xong 1 homework thì push lên rồi làm tiếp, sẽ có homework là làm tiếp từ cái đã làm ở LAB trước nên tìm đúng và làm nhưng k được làm đè hay tahy đổi LAB cũ và phải làm đúng trong LAB4/HW"
     - "lưu working log đặt tên là log_working này lại và commit push lên LAB4/HW"
     - [12 images: LAB6 slides 0.1, 0.2, Sprint 1, 1.1, 1.2, Sprint 2, 2.1, 2.2, 3.1, 3.2, Sprint 3, Live Defense] — the verbatim LAB6 request quoted in section 1.
     - Constraints to preserve:
       - Never overwrite or modify old LABs; work only in LAB6/EXERCISE.
       - Follow Project_Rule.md.
       - Never commit .env files or secrets; config only via VITE_ env vars and process.env.
       - Keep the user's email private (redact it in logs).
       - Don't commit the pre-existing LAB3 index.html modifications or the untracked LAB5/EXERCISE files.
  
  7. Pending Tasks:
     - ex0, three commits, then push:
       - c1: 0.1 auth hygiene.
       - c2: 0.2 FormData upload, keys, button, Pusher delta merge and cleanup, with an Express 5 + Mongoose 8 server.
       - c3: Sprint 1 StoriesStrip, EvidenceUploadForm, PostStream; typed PostProps and StoryProps; Like, Verify and Share aria-pressed buttons; usePusherDelta; e2e with zero console warnings; plus AI_AUDIT_FAILURE_0.md.
     - ex1 (continues ex0, copied), three commits, then push:
       - c1: 1.1 presign and direct upload.
       - c2: 1.2 Mongoose Post schema and indexes, multer 2.5 with 5MB limit plus magic bytes, Zod, expiresIn ≤ 300.
       - c3: Sprint 2 Bearer middleware, ImageUpload with XHR progress bar, /api/v2/posts, 400/401 tests, bundle-leak test; plus AI_AUDIT_FAILURE_1.md.
     - ex2, three commits, then push:
       - c1: MCP v2 stdio server with registerTool, zod v4, isError frames, logs on stderr.
       - c2: Streamable HTTP on 127.0.0.1 with Origin 403.
       - c3: ToolLoopAgent with stepCountIs(20), toolApproval, the Gemini provider, Playwright MCP and DevTools MCP wiring with mock-model tests; plus AI_AUDIT_FAILURE_2.md.
     - ex3, three commits, then push:
       - c1: AGENTS.md plus CI gates (tsc, ESLint, Vitest, Playwright).
       - c2: Sprint 3 audit MCP server (check_env_leaks, audit_wcag_buttons, structuredContent, isError on planted defects).
       - c3: Playwright MCP snapshot audit of the ex0 feed, 3.2 skills mapping, local CI passing; plus AI_AUDIT_FAILURE_3.md.
     - Every audit uses the 4-part post-mortem format.
     - At the end, save LAB6/EXERCISE/log_working.md with scratchpad/export_log.py, then commit and push.
     - Run `git fetch` before each push, because other sessions push to main.
     - Planned ports for ex0: Vite 5201, API 4201, Pusher 6201, Auth Emulator 9201 (project demo-lab6).
  
  8. Current Work:
     This is ex0 commit 1 (Exercise 0.1). Done so far in LAB6/EXERCISE/ex0: package.json created, npm install done, .gitignore set, and the LAB4 1.1 tsconfig viewed as the template.
     The plan for this commit:
     - tsconfig.json (strict).
     - index.html.
     - src/main.tsx using createRoot.
     - src/lib/env.ts: Zod-validated VITE_ Firebase config.
     - src/lib/firebase.ts: modular, lazy, connectAuthEmulator.
     - src/auth/schemas.ts:
       - CredentialsSchema: email, password at least 8.
       - RegistrationSchema: displayName 2–40, email, password with 8+ characters including a letter and a digit, confirmPassword refined to match.
       - Types via z.infer.
     - src/auth/AuthProvider.tsx: onAuthStateChanged subscribed once in useEffect([]).
     - src/auth/AuthDialog.tsx: native `<dialog>` with showModal, useId-linked labels, form onSubmit, Zod errors with aria-invalid and aria-describedby, sign-in and register modes.
     - src/App.tsx.
     - Unit tests with a mocked firebase module: the subscribe count stays at 1 after typing; no ReactDOM.render or `<center>`; every input is labeled; no hardcoded keys (e.g. AIza pattern); Project Rules checks.
     - firebase.json with the emulator on port 9201.
     - .env.example and a committed demo .env.stack-style file containing only demo values.
     - Playwright e2e against the Auth Emulator (register, sign in, wrong password, axe).
     - Then commit (e.g. "feat(auth): ...") with the trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  
  9. Optional Next Step:
     Continue ex0 commit 1 (0.1): write the tsconfig.json, vite config, main.tsx, Zod schemas, AuthProvider, AuthDialog, tests and emulator e2e in LAB6/EXERCISE/ex0, as the user asked: "đây là exercise từ 0 đến 3 bạn đọc và làm trong LAB6/EXERCISE từng exercise sẽ là từng folder riêng ... tự chia nhỏ từng exercise ra 3 lần commit và phải có AI_AUDIT_FAILURE cho từng cái đặt tên là AI_AUDIT_FAILURE_0,1,2,3 ... làm xong 1 exercise thì push lên rồi làm tiếp".
  
  If you need specific details from before compaction (like exact code snippets, error messages, or content you generated), read the full transcript at: C:\Users\admin\.claude\projects\D--someweirdwebforV3rm0u1h-MSIS207-R11-CTTT-static-web-v3r\35626c3f-5cf3-499a-8943-05e5cab6a01f.jsonl
  Continue the conversation from where it left off without asking the user any further questions. Resume directly — do not acknowledge the summary, do not recap what was happening, do not preface with "I'll continue" or similar. Pick up the last task as if the break never happened.
  
  The messages after this summary are the most recent messages from before compaction, kept verbatim. The summary was written without seeing them, so something it says has not happened yet may already have happened in them.

● Bash(Inspect ex0 state and project rules)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && cat package.json && ls -a && ls src src/* && cat ../Project_Rule.md 2>/dev/null | head -40; ls ..

  ⎿  {
       "name": "lab6-social-evidence-feed",
       "private": true,
       "version": "0.1.0",
       "type": "module",
       "scripts": {
         "dev": "vite",
         "build": "tsc --noEmit && vite build",
         "typecheck": "tsc --noEmit",
         "test": "vitest run",
         "emulators": "npx --yes firebase-tools@15 emulators:start --only auth --project demo-lab6",
         "test:e2e": "playwright test"
          … +72 lines

● Bash(Write AuthProvider, auth error map, AuthDialog)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && mkdir -p src/test && cat > src/auth/AuthProvider.tsx <<'EOF'
     import { createContext, use, useEffect, useMemo, useState, type ReactNode } from "react";
     import type { User } from "firebase/auth";
     import { subscribeToAuth } from "../lib/firebase";
     
     export interface SessionUser {
         uid: string;
         displayName: string;
          … +215 lines

  ⎿  ok

● Bash(Fix dialog focus code; write App, main, index.html)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && python - <<'EOF'
     p='src/auth/AuthDialog.tsx'
     s=open(p,encoding='utf-8').read()
     old='''            if (first) event.currentTarget.elements.namedItem(first) instanceof HTMLInputElement &&
                     (event.currentTarget.elements.namedItem(first) as HTMLInputElement).focus();
                 return;'''
     new='''            const field = first ? form.elements.namedItem(first) : null;
                 if (field instanceof HTMLInputElement) field.focus();
          … +102 lines

  ⎿  done

● Bash(Review LAB4 hw3 configs as template)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB4/HW/hw3-photoGallery" && cat index.html; cat vite.config.* ; cat playwright.config.*; ls src; cat src/setupTests.* | head -30; ls src/__tests__ 2>/dev/null || find src -name "*.test.*"

  ⎿  <!doctype html>
     <html lang="en">
     <head>
       <meta charset="utf-8">
       <meta name="viewport" content="width=device-width, initial-scale=1">
       <title>PUBG Vietnam Championship – Photo Gallery</title>
       <meta name="description" content="URL-driven photo gallery with a native dialog modal and WCAG 2.2 AA focus management.">
       <meta name="theme-color" content="#0f0d0a">
       <link rel="icon" href="data:,">
       <style>
         :root {
           --gl-background: #0f0d0a;
          … +100 lines

● Bash(Read rest of dialog polyfill)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r" && sed -n 30,200p LAB4/HW/hw3-photoGallery/src/setupTests.js

  ⎿      });
         document.addEventListener("keydown", (event) => {
             if (event.key !== "Escape") return;
             const dialog = event.target.closest?.("dialog[open]");
             if (!dialog) return;
             const cancel = new Event("cancel", { cancelable: true });
             if (dialog.dispatchEvent(cancel)) dialog.close();
         });
         document.addEventListener("submit", (event) => {
             const form = event.target;
             if (form.getAttribute("method") !== "dialog") return;
             event.preventDefault();
          … +3 lines

● Still on LAB6 ex0 commit 1 (0.1 auth hygiene). Next I'm adding the config, styles, test setup and the unit tests.

● Bash(Add vite config, test setup, styles; typecheck)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && sed -i 's#<main-root id="root"></main-root>#<app-root id="root"></app-root>\n    <noscript>JavaScript must be enabled to view the evidence feed.</noscript>#' index.html && cat > vite.config.ts <<'EOF'
     /// <reference types="vitest/config" />
     import { defineConfig } from "vite";
     import react from "@vitejs/plugin-react";
     
     export default defineConfig({
         plugins: [react()],
         server: { port: 5201, strictPort: true },
          … +118 lines

  ⎿  (Bash completed with no output)

● Bash(Write unit and rule tests; run vitest)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && cat > src/auth/auth.test.tsx <<'EOF'
     import { act, render, screen, within } from "@testing-library/react";
     import userEvent from "@testing-library/user-event";
     import { StrictMode } from "react";
     import { beforeEach, describe, expect, it, vi } from "vitest";
     import type { User } from "firebase/auth";
     
     const fb = vi.hoisted(() => {
          … +311 lines

  ⎿   RUN  v5.1.2 D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0
     
     
      Test Files  4 passed (4)
           Tests  26 passed (26)
        Start at  14:23:32
        Duration  6.17s (environment 48%, tests 35%, setup 10%, import 4%, transform 3%)

● Bash(Mutation-check auth subscription tests)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && cp src/auth/AuthProvider.tsx /tmp/ap.bak && sed -i 's/        return unsubscribe;/        void unsubscribe;/' src/auth/AuthProvider.tsx && npx vitest run src/auth 2>&1 | grep -E "✗|×|FAIL|Tests " ; cp /tmp/ap.bak src/auth/AuthProvider.tsx
     sed -i 's/    }, \[\]);/    }, [state]);/' src/auth/AuthProvider.tsx && npx vitest run src/auth src/test 2>&1 | grep -E "×|Tests " ; cp /tmp/ap.bak src/auth/AuthProvider.tsx; git diff --stat .

  ⎿       × unsubscribes on unmount (StrictMode double-mount leaves exactly one live listener) 11ms
     ⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯
      FAIL  src/auth/auth.test.tsx > auth hygiene: onAuthStateChanged subscription > unsubscribes on unmount (StrictMode double-mount leaves exactly one live listener)
           Tests  1 failed | 14 passed (15)
          × never subscribes to auth inside an effect that depends on form state 7ms
          × subscribes once and does not re-subscribe while the user types 659ms
          × does not re-subscribe when auth state itself changes 14ms
          × switches mode without re-subscribing and clears stale errors 177ms
     ⎯⎯⎯⎯⎯⎯⎯ Failed Tests 4 ⎯⎯⎯⎯⎯⎯⎯
           Tests  4 failed | 19 passed (23)

● Bash(View LAB5 playwright config and gitignore)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && cat ../../../LAB5/HW/hw3-multiRoomChat/playwright.config.* 2>/dev/null | head -50; cat .gitignore

  ⎿  import { defineConfig } from "@playwright/test";
     
     // Production-shaped e2e in the installed Microsoft Edge: the client is built
     // (`build:stack`) and served by Express from the same origin as the API, as in
     // the deploy. Local stand-ins replace the cloud services: Firebase Auth
     // Emulator (:9099), a Pusher-protocol server (:6003) and an in-memory MongoDB
     // replica set (change streams). No real keys are involved.
     export default defineConfig({
         testDir: "e2e",
         reporter: "list",
         workers: 1,
         timeout: 120_000,
          … +30 lines

● Bash(Add emulator config, env files, Playwright e2e; run it)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && cat > firebase.json <<'EOF'
     {
       "emulators": {
         "auth": { "host": "127.0.0.1", "port": 9201 },
         "ui": { "enabled": false },
         "singleProjectMode": true
       }
     }
          … +158 lines

  ⎿  Running 4 tests using 1 worker
     
       x  1 e2e\auth.spec.ts:24:1 › register in the native dialog, sign out, sign back in — no console warnings (6.0s)
       ok 2 e2e\auth.spec.ts:56:1 › wrong password is announced in the dialog; Escape closes and restores focus (1.1s)
       ok 3 e2e\auth.spec.ts:77:1 › invalid registration shows linked field errors and passes axe (WCAG 2.2 AA) (1.2s)
       ok 4 e2e\auth.spec.ts:89:1 › the shipped bundle contains no hardcoded Google API key (679ms)
     
     
       1) e2e\auth.spec.ts:24:1 › register in the native dialog, sign out, sign back in — no console warnings 
     
         Error: expect(locator).toContainText(expected) failed
     
          … +26 lines

● Bash(Fix stale display name; add module test; rerun all tests)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && python - <<'EOF'
     p='src/lib/firebase.ts'
     s=open(p,encoding='utf-8').read()
     old='''/** Subscribes to auth state. Returns the unsubscribe function. */
     export function subscribeToAuth(listener: (user: User | null) => void): () => void {
         const instance = getFirebaseAuth();
         if (!instance) {
             listener(null);
          … +101 lines

  ⎿       × unsubscribe detaches both the SDK observer and the profile listener 6ms
     ⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯
           Tests  1 failed | 27 passed (28)
           56 | test("wrong password is announced in the dialog; Escape closes and restores focus", async ({ page, request }) => {
             at D:\someweirdwebforV3rm0u1h\MSIS207.R11.CTTT-static_web-v3r\LAB6\EXERCISE\ex0\e2e\auth.spec.ts:53:22
     
         Error Context: test-results\auth-register-in-the-nativ-c3242-ck-in-—-no-console-warnings\error-context.md
     
       1 failed
         e2e\auth.spec.ts:24:1 › register in the native dialog, sign out, sign back in — no console warnings 
       3 passed (15.6s)

● Bash(Fix mock unsubscribe; show e2e error)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && python - <<'EOF'
     p='src/lib/firebase.test.ts'
     s=open(p,encoding='utf-8').read()
     s=s.replace('''        stop: vi.fn(),''','''        stop: vi.fn(() => {
                 authListener = null;
             }),''')
     open(p,'w',encoding='utf-8').write(s)
     EOF
          … +1 lines

  ⎿        Tests  28 passed (28)
       1) e2e\auth.spec.ts:24:1 › register in the native dialog, sign out, sign back in — no console warnings 
     
         Error: expect(received).toEqual(expected) // deep equality
     
         - Expected  - 1
         + Received  + 3
     
         - Array []
         + Array [
         +   "error: Failed to load resource: the server responded with a status of 404 (Not Found)",
         + ]
          … +14 lines

● A 404 for the missing favicon; I'll add a data-URI icon like the LAB4 shell:

● Bash(Add favicon, rerun e2e and build)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && sed -i 's#    <title>#    <link rel="icon" href="data:," />\n    <title>#' index.html && npx playwright test 2>&1 | tail -4 && npm run build 2>&1 | tail -5 && grep -c "AIza" dist/assets/*.js; git -C . status --short . | head -30

  ⎿    ok 3 e2e\auth.spec.ts:77:1 › invalid registration shows linked field errors and passes axe (WCAG 2.2 AA) (1.1s)
       ok 4 e2e\auth.spec.ts:89:1 › the shipped bundle contains no hardcoded Google API key (439ms)
     
       4 passed (14.6s)
     dist/index.html                   0.66 kB │ gzip:   0.41 kB
     dist/assets/index-tFoMvJLi.css    2.11 kB │ gzip:   0.89 kB
     dist/assets/index-BoE-d1Tj.js   420.36 kB │ gzip: 126.86 kB
     
     [32m✓ built in 213ms[39m
     0
     ?? ./

● All green: 28 unit tests, 4 e2e tests in Edge against the Auth Emulator, and the build passes. I'll log the real failures for the audit, then commit.

● Bash(Save audit notes and commit ex0 part 1)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r" && cat > "C:/Users/admin/AppData/Local/Temp/claude/50d6cabe54ff641f/35626c3f-5cf3-499a-8943-05e5cab6a01f/scratchpad/lab6-ex0-audit-notes.md" <<'EOF'
     # ex0 audit notes (real failures only)
     ## c1 (0.1)
     F1 stale displayName after register: AuthProvider/firebase.ts relied on onAuthStateChanged only; SDK fires it when createUser resolves, before updateProfile; e2e "register..." failed: received "Signed in as reg-1797578700174-d0f1t". Fix: firebase.ts profileListeners re-notify after updateProfile; unit test src/lib/firebase.test.ts.
     F2 test mock flaw: firebase.test.ts mock `stop` did not clear the stored SDK listener, so the "unsubscribe detaches" test failed for a mock reason (listener still called by fake createUser). Fixed mock to null listener on stop.
     F3 zero-console e2e failed: "Failed to load resource: 404" = /favicon.ico; added <link rel=icon href="data:,">.
     Mutations: removing `return unsubscribe` -> StrictMode unmount test fails; deps [state] -> 4 tests fail.
     EOF
          … +16 lines

  ⎿  warning: in the working copy of 'LAB6/EXERCISE/ex0/.env.example', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/.env.stack', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/.gitignore', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/e2e/auth.spec.ts', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/firebase.json', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/index.html', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/package-lock.json', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/package.json', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/playwright.config.ts', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/src/App.tsx', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/src/auth/AuthProvider.tsx', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/src/auth/auth.test.tsx', LF will be replaced by CRLF the next time Git touches it
          … +41 lines

● Bash(Read LAB5 server package and local Pusher code)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB5/HW" && cat hw3-multiRoomChat/server/package.json; cat hw3-multiRoomChat/server/src/dev/localPusher.js; cat hw3-multiRoomChat/src/lib/pusherLocal.js; cat hw3-multiRoomChat/vite.config.*

  ⎿  {
       "name": "multi-room-chat-api",
       "version": "1.0.0",
       "private": true,
       "main": "src/server.js",
       "engines": {
         "node": ">=20"
       },
       "scripts": {
         "start": "node src/server.js",
         "dev:stack": "node src/scripts/devStack.js",
         "test": "jest --runInBand --verbose"
          … +182 lines

● Bash(Read LAB5 auth, pusher, devStack, case timeline)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB5/HW" && cat hw3-multiRoomChat/server/src/middleware/auth.middleware.js hw3-multiRoomChat/server/src/config/firebaseAdmin.js hw3-multiRoomChat/server/src/config/pusher.js hw3-multiRoomChat/server/src/scripts/devStack.js; cat hw1-telemetryReels/server/src/data/caseTimeline.js

  ⎿  const { getAdminAuth } = require('../config/firebaseAdmin');
     const { ROLES } = require('../models/Message');
     
     const BEARER = /^Bearer ([A-Za-z0-9._-]+)$/;
     
     // Verifies the Firebase ID token in `Authorization: Bearer <token>` and sets
     // req.user from the token's verified claims. The token is never logged.
     async function verifyFirebaseToken(req, res, next) {
       const auth = getAdminAuth();
       if (!auth) {
         return res.status(503).json({ error: 'Authentication is not configured' });
       }
          … +216 lines

● Bash(Check LAB4 hw1 server setup for template)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB4/HW/hw1-swipeDeck/server" && cat package.json; ls; cat vitest.config.* 2>/dev/null; ls tests 2>/dev/null | head

  ⎿  {
       "name": "hen-ho-swipe-deck-api",
       "version": "0.1.0",
       "private": true,
       "type": "module",
       "engines": {
         "node": ">=20"
       },
       "scripts": {
         "start": "node src/server.js",
         "dev:memory": "node src/scripts/devMemory.js",
         "test": "vitest run"
          … +31 lines

● Setting up the ex0 server package (Express 5, Mongoose 8, multer 2.5, Pusher, firebase-admin):

● Bash(Create server package and install deps)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && mkdir -p server/src/{config,middleware,models,routes,dev,scripts,lib} server/tests && cd server && cat > package.json <<'EOF'
     {
       "name": "lab6-evidence-feed-api",
       "version": "0.1.0",
       "private": true,
       "type": "module",
       "engines": {
         "node": ">=20"
          … +24 lines

  ⎿  npm warn install-scripts   protobufjs@7.6.6 (postinstall: node scripts/postinstall)
     npm warn install-scripts
     npm warn install-scripts Run `npm install-scripts ls` to review, or `npm install-scripts approve <pkg>` to allow.
     lab6-evidence-feed-api@0.1.0 D:\someweirdwebforV3rm0u1h\MSIS207.R11.CTTT-static_web-v3r\LAB6\EXERCISE\ex0\server
     +-- express@5.3.0
     +-- firebase-admin@14.7.0
     +-- mongoose@8.24.15
     `-- multer@2.5.0

● Bash(Write server model, validation, auth, routes, app)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0/server" && cat > src/models/Post.js <<'EOF'
     import mongoose from "mongoose";
     
     const postSchema = new mongoose.Schema(
         {
             authorUid: { type: String, required: true, index: true },
             authorName: { type: String, required: true, trim: true, maxlength: 80 },
             caption: { type: String, required: true, trim: true, minlength: 1, maxlength: 500 },
          … +278 lines

  ⎿  ok

● Bash(Write local Pusher, dev stack, server tests; run)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0/server" && python - <<'EOF'
     p='src/routes/posts.js'
     s=open(p,encoding='utf-8').read()
     s=s.replace('''    router.param("id", (_req, _res, next, id) => {
             if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Post not found");
             next();
         });
     
          … +225 lines

  ⎿     ❯ POST /api/posts (multipart from native FormData) (6)
          × 415 for a non-image media type, 413 above 2 MB, 400 for bad caption or URL 34ms
     
     ⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯
     
      FAIL  tests/posts.test.js > POST /api/posts (multipart from native FormData) > 415 for a non-image media type, 413 above 2 MB, 400 for bad caption or URL
     AssertionError: expected [ Array(1) ] to have a length of +0 but got 1
     
     - Expected
     + Received
     
     - 0
          … +17 lines

● Bash(Add orphan-media cleanup and test isolation; rerun)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0/server" && python - <<'EOF'
     p='src/routes/posts.js'
     s=open(p,encoding='utf-8').read()
     old='''        const mediaPath = req.file ? await saveMedia(mediaDir, req.file) : undefined;
             const doc = await Post.create({ ...body, mediaPath, authorUid: req.user.uid, authorName: req.user.name });'''
     new='''        const mediaPath = req.file ? await saveMedia(mediaDir, req.file) : undefined;
             let doc;
             try {
          … +41 lines

  ⎿        Tests  11 passed (11)

● Server tests pass (11). Now an auth middleware unit test, then the client side: the Pusher client, the API and the delta merge.

● Bash(Add auth middleware tests; install pusher-js client)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0/server" && cat > tests/auth.test.js <<'EOF'
     import express from "express";
     import request from "supertest";
     import { describe, expect, it, vi } from "vitest";
     import { requireFirebaseUser } from "../src/middleware/auth.js";
     import { fakeAdminAuth } from "./helpers.js";
     
     function appWith(resolveAuth) {
          … +31 lines

  ⎿        Tests  15 passed (15)
     npm warn install-scripts Run `npm install-scripts ls` to review, or `npm install-scripts approve <pkg>` to allow.

● Bash(Write feed types, delta merge, Pusher client, hook, API)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && mkdir -p src/feed && cat > src/feed/types.ts <<'EOF'
     import { z } from "zod";
     
     /** A feed post as served by GET /api/posts and broadcast over Pusher. */
     export interface Post {
         _id: string;
         authorUid: string;
         authorName: string;
          … +194 lines

  ⎿  ok

● Bash(Write feed hook, upload form, post stream; wire into App)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && cat > src/feed/useEvidenceFeed.ts <<'EOF'
     import { useCallback, useEffect, useReducer } from "react";
     import { fetchPosts } from "../lib/api";
     import { mergePosts } from "./postDelta";
     import { usePusherDelta } from "./usePusherDelta";
     import type { Post } from "./types";
     
     export type FeedStatus = "loading" | "ready" | "error";
          … +226 lines

  ⎿  (Bash completed with no output)

● Bash(Write c2 client tests and 0.2 rule scans; run)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && python - <<'EOF'
     p='src/auth/auth.test.tsx'
     s=open(p,encoding='utf-8').read()
     s=s.replace('''import { App } from "../App";''','''vi.mock("../lib/api", () => ({ fetchPosts: vi.fn(async () => []), createPost: vi.fn(), ApiError: Error }));
     vi.mock("../lib/pusher", () => ({ createPusherClient: () => null }));
     
     import { App } from "../App";''')
     open(p,'w',encoding='utf-8').write(s)
          … +362 lines

  ⎿       × submits the form's own FormData and resets after success 1793ms
          × blocks an oversized image client-side 275ms
          × post options are real buttons with an accessible name 66ms
          × shows a loading status until Firebase reports, then the signed-in name 48ms
     ⎯⎯⎯⎯⎯⎯⎯ Failed Tests 4 ⎯⎯⎯⎯⎯⎯⎯
     TestingLibraryElementError: Found multiple elements with the role "status"
      ❯ Object.getElementError node_modules/@testing-library/dom/dist/config.js:37:19
      ❯ getElementError node_modules/@testing-library/dom/dist/query-helpers.js:20:35
      ❯ getMultipleElementsFoundError node_modules/@testing-library/dom/dist/query-helpers.js:23:10
     TypeError: Cannot read properties of null (reading 'name')
     AssertionError: expected "vi.fn()" to not be called at all, but actually been called 1 times
     AssertionError: expected "vi.fn()" to be called with arguments: [ Array(1) ]
          … +1 lines

● Bash(Debug jsdom FormData with uploaded file)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && cat > src/dbg.test.tsx <<'EOF'
     import { render, screen } from "@testing-library/react";
     import userEvent from "@testing-library/user-event";
     import { it } from "vitest";
     it("dbg", async () => {
         render(<form><label htmlFor="m">Image</label><input id="m" name="media" type="file" accept="image/png" /></form>);
         const input = screen.getByLabelText("Image") as HTMLInputElement;
         await userEvent.setup().upload(input, new File([new Uint8Array([1,2,3,4])], "a.png", { type: "image/png" }));
          … +5 lines

  ⎿  (Bash completed with no output)

● Bash(Debug FormData file entry via assertion diff)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && cat > src/dbg.test.tsx <<'EOF'
     import { render, screen } from "@testing-library/react";
     import userEvent from "@testing-library/user-event";
     import { expect, it } from "vitest";
     it("dbg", async () => {
         render(<form><label htmlFor="m">Image</label><input id="m" name="media" type="file" accept="image/png" /></form>);
         const input = screen.getByLabelText("Image") as HTMLInputElement;
         await userEvent.setup().upload(input, new File([new Uint8Array([1,2,3,4])], "a.png", { type: "image/png" }));
          … +6 lines

  ⎿  AssertionError: expected { files: 1, isFile: true, …(4) } to deeply equal {}
     
     - Expected
     + Received
     
     - {}
     + {
     +   "ctor": "File",
     +   "fileCtorSame": true,
     +   "files": 1,
     +   "isFile": true,
     +   "name": "",
          … +4 lines

● Bash(Read file from input.files; fix tests; rerun)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && python - <<'EOF'
     p='src/feed/EvidenceUploadForm.tsx'
     s=open(p,encoding='utf-8').read()
     old='''        const data = new FormData(form);
             const file = data.get("media");
             if (file instanceof File && file.size === 0) data.delete("media");
             if (file instanceof File && file.size > MAX_BYTES) {'''
     new='''        const data = new FormData(form);
          … +29 lines

  ⎿        Tests  55 passed (55)

● Bash(Mutation-check delta merge and Pusher cleanup tests)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && cp src/feed/postDelta.ts /tmp/pd.bak && sed -i 's/if (!existing || post.updatedAt > existing.updatedAt)/if (true)/' src/feed/postDelta.ts && npx vitest run src/feed/postDelta.test.ts 2>&1 | grep -E "×|Tests "; cp /tmp/pd.bak src/feed/postDelta.ts; cp src/feed/usePusherDelta.ts /tmp/up.bak && sed -i 's/            pusher.disconnect();//' src/feed/usePusherDelta.ts && npx vitest run src/feed/usePusherDelta.test.tsx 2>&1 | grep -E "×|Tests "; cp /tmp/up.bak src/feed/usePusherDelta.ts

  ⎿       × deduplicates by _id: the HTTP response and the Pusher echo yield one entry 5ms
          × replaces an entry only with a strictly newer updatedAt 2ms
     ⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯
           Tests  2 failed | 3 passed (5)
          × cleanup unbinds all, unsubscribes and disconnects 4ms
          × StrictMode double-mount leaves exactly one live connection 6ms
     ⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯
           Tests  2 failed | 3 passed (5)

● Unit tests pass and the mutation checks hold. Next, an e2e test of the full 0.2 path: real API, local Pusher, two browsers.

● Bash(Add feed e2e with two pages and Pusher stats; run all e2e)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && python - <<'EOF'
     p='playwright.config.ts'
     s=open(p,encoding='utf-8').read()
     s=s.replace('''        {
                 command: "npm run dev:stack",''','''        {
                 command: "npm --prefix server run dev:stack",
                 url: "http://127.0.0.1:4201/api/health",
                 reuseExistingServer: true,
          … +140 lines

  ⎿        39 | });
           40 |
           41 | test("wrong password is announced in the dialog; Escape closes and restores focus", async ({ page, request }) => {
             at D:\someweirdwebforV3rm0u1h\MSIS207.R11.CTTT-static_web-v3r\LAB6\EXERCISE\ex0\e2e\auth.spec.ts:38:22
     
         Error Context: test-results\auth-register-in-the-nativ-c3242-ck-in-—-no-console-warnings\error-context.md
     
       2) e2e\feed.spec.ts:4:1 › FormData upload reaches another browser as a Pusher delta, without refetching /api/posts 
     
         Error: expect(received).toHaveLength(expected)
     
         Expected length: 1
          … +18 lines

● Bash(Count only finished feed GETs; show auth e2e error)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && sed -i 's/    observer.on("request", (req) => {/    \/\/ StrictMode (dev) mounts twice; the first GET is aborted. Count only completed ones.\n    observer.on("requestfinished", (req) => {/' e2e/feed.spec.ts && npx playwright test 2>&1 | grep -B3 -A20 "1) " | head -40

  ⎿    ok 7 e2e\feed.spec.ts:64:1 › server rejects an unauthenticated multipart post with 401 (34ms)
     
     
       1) e2e\auth.spec.ts:9:1 › register in the native dialog, sign out, sign back in — no console warnings 
     
         Error: expect(received).toEqual(expected) // deep equality
     
         - Expected  - 1
         + Received  + 4
     
         - Array []
         + Array [
          … +12 lines

● Bash(Defer Pusher connect; update hook tests; rerun all)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && python - <<'EOF'
     p='src/feed/usePusherDelta.ts'
     s=open(p,encoding='utf-8').read()
     old=s[s.index('    useEffect(() => {\n        const pusher'):s.rindex('}')]
     new='''    useEffect(() => {
             let teardown: (() => void) | null = null;
             // Connect one macrotask later: StrictMode's mount→unmount→mount (and any
             // mount that is torn down immediately) then never opens a socket, so the
          … +78 lines

  ⎿        Tests  56 passed (56)
     
     Running 7 tests using 1 worker
     
       ok 1 e2e\auth.spec.ts:9:1 › register in the native dialog, sign out, sign back in — no console warnings (2.1s)
       ok 2 e2e\auth.spec.ts:41:1 › wrong password is announced in the dialog; Escape closes and restores focus (766ms)
       ok 3 e2e\auth.spec.ts:62:1 › invalid registration shows linked field errors and passes axe (WCAG 2.2 AA) (1.6s)
       ok 4 e2e\auth.spec.ts:74:1 › the shipped bundle contains no hardcoded Google API key (819ms)
       ok 5 e2e\feed.spec.ts:4:1 › FormData upload reaches another browser as a Pusher delta, without refetching /api/posts (2.9s)
       ok 6 e2e\feed.spec.ts:50:1 › closing a page disconnects its Pusher socket (no leaked connections) (2.9s)
       ok 7 e2e\feed.spec.ts:64:1 › server rejects an unauthenticated multipart post with 401 (27ms)
     
          … +1 lines

● Everything passes: 56 client unit tests, 15 server tests and 7 Edge e2e tests. Logging the audit notes, then committing 0.2:

● Bash(Append audit notes; stage ex0 changes)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r" && cat >> "C:/Users/admin/AppData/Local/Temp/claude/50d6cabe54ff641f/35626c3f-5cf3-499a-8943-05e5cab6a01f/scratchpad/lab6-ex0-audit-notes.md" <<'EOF'
     ## c2 (0.2)
     F4 orphan media / test isolation: server test "415/413/400" failed: readdir(mediaDir) length 1 (leftover from previous test). Test fix: clear mediaDir in beforeEach. Exposed real gap: saveMedia before Post.create -> orphan file if DB write fails. Fix: removeMedia in catch; test "removes the stored image when the database write fails" (Post.create mocked reject -> 500, dir empty).
     F5 jsdom FormData(form) gives empty File (name "", size 0) for user-event uploaded input -> unit tests "submits the form's own FormData" (TypeError reading 'name' of null... actually get media null after size-0 delete) and "blocks oversized" (createPost called) failed. Fix: component reads input.files[0] and data.set("media", file); also drops 0-byte placeholder in real browsers.
     F6 test: user-event setup() installs its own navigator.clipboard stub; vi.stubGlobal(navigator spread) lost -> writeText not called. Fix: setup() then spyOn(navigator.clipboard,"writeText").
     F7 test: auth test getByRole("status") ambiguous after feed added loading status -> scoped to nav.
     F8 e2e: observer counted 2 GET /api/posts: StrictMode dev double effect, first aborted. Test counted 'request' not 'requestfinished'. Fixed test.
     F9 REAL: Edge console warnings "WebSocket connection to 'ws://127.0.0.1:6201/app/local-key?...' failed: WebSocket is closed before the connection is established." x2 — usePusherDelta created Pusher synchronously in effect; StrictMode cleanup disconnected before handshake. Fix: defer connect via setTimeout 0, cleanup clears timer; unit tests "StrictMode ... exactly one connection", "unmount before deferred connect never creates a client".
          … +3 lines

  ⎿  warning: in the working copy of 'LAB6/EXERCISE/ex0/.env.example', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/.env.stack', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/package-lock.json', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/package.json', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/src/styles.css', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/e2e/feed.spec.ts', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/e2e/helpers.ts', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/server/.gitignore', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/server/package-lock.json', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/server/package.json', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/server/src/app.js', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/server/src/config/firebaseAdmin.js', LF will be replaced by CRLF the next time Git touches it
          … +58 lines

● Bash(Commit ex0 part 2)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r" && git status --short LAB6 | grep -v "^[AM] " ; git commit -q -F - <<'EOF'
     feat(lab6-ex0): native FormData upload, keyed feed and Pusher delta sync (0.2)
     
     - Express 5 + Mongoose 8 API: Firebase Bearer guard, multer 2.5 memory upload
       (2 MB, jpeg/png/webp, server-generated names, orphan cleanup), Zod strict
       body, newest-first compound index, best-effort Pusher broadcast
     - client posts the browser's FormData (no Node form-data, no manual
       multipart header); responses and deltas validated with Zod before render
          … +11 lines

  ⎿  ?? LAB6/HW/
     d9fb7e0 feat(lab6-ex0): native FormData upload, keyed feed and Pusher delta sync (0.2)

● Bash(Add reaction toggle routes with rev; server tests)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0/server" && python - <<'EOF'
     p='src/models/Post.js'
     s=open(p,encoding='utf-8').read()
     s=s.replace('''        verifiedBy: { type: [String], default: [] }
         },''','''        verifiedBy: { type: [String], default: [] },
             // Monotonic revision, bumped by every reaction toggle; clients keep the
             // highest rev, so two updates in the same millisecond still order.
             rev: { type: Number, default: 0, min: 0 }
          … +112 lines

  ⎿        Tests  22 passed (22)

● Using a separate read and then a write leaves a race: two concurrent PUTs from the same user would both bump `rev` and broadcast twice. I'll make the condition part of the atomic update filter.

● Bash(Make reaction toggles atomic; add concurrency test)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0/server" && python - <<'EOF'
     p='src/routes/posts.js'
     s=open(p,encoding='utf-8').read()
     old=s[s.index('        const react = (add) =>'):s.index('        router.put(`/:id/${path}`')]
     new='''        const react = (add) => async (req, res) => {
                 const uid = req.user.uid;
                 const filter = { _id: req.params.id, [field]: add ? { $ne: uid } : uid };
                 if (field === "verifiedBy") filter.authorUid = { $ne: uid };
          … +30 lines

  ⎿        Tests  23 passed (23)

● I'll confirm the new concurrency test catches the read-then-write version, so the audit entry has evidence:

● Bash(Verify concurrency test fails on read-then-write version)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0/server" && cp src/routes/posts.js /tmp/posts.bak && python - <<'EOF'
     p='src/routes/posts.js'
     s=open(p,encoding='utf-8').read()
     old=s[s.index('        const react = (add) =>'):s.index('        router.put(`/:id/${path}`')]
     new='''        const react = (add) => async (req, res) => {
                 const post = await Post.findById(req.params.id, { authorUid: 1, [field]: 1 }).lean();
                 if (!post) throw new HttpError(404, "Post not found");
                 if (field === "verifiedBy" && post.authorUid === req.user.uid) throw new HttpError(403, "x");
          … +12 lines

  ⎿       × concurrent duplicate PUTs by one user change it once and broadcast once 33ms
     ⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯
     AssertionError: expected { …(9) } to match object { likedBy: [ 'ana' ], rev: 1 }
     - Expected
     + Received
     -   "rev": 1,
     +   "rev": 4,
          53|         expect(doc).toMatchObject({ likedBy: ["ana"], rev: 1 });
           Tests  1 failed | 7 passed (8)
           Tests  23 passed (23)

● Confirmed: the read-then-write version ends with `rev: 4` instead of 1. Now the Sprint 1 client: sourced case stories, the typed PostCard with reaction toggles, and `post-updated` deltas.

● Bash(Add rev ordering, reaction API, sourced case stories data)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && mkdir -p src/data src/stories && python - <<'EOF'
     import re
     # 1) types: rev
     p='src/feed/types.ts'
     s=open(p,encoding='utf-8').read()
     s=s.replace('''    verifiedBy: string[];
         createdAt: string;''','''    verifiedBy: string[];
         /** Server revision, bumped by every reaction change. */
          … +176 lines

  ⎿  ok

● Bash(Write StoriesStrip, PostCard, PostStream, App layout)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && cat > src/stories/StoriesStrip.tsx <<'EOF'
     import { useId, useState } from "react";
     import { CASE, CASE_STORIES, SOURCE_DISCREPANCIES, type CaseStory } from "../data/caseStories";
     
     export interface StoryProps {
         story: CaseStory;
         index: number;
         expanded: boolean;
          … +275 lines

  ⎿  src/feed/feedUi.test.tsx(65,17): error TS2739: Type '{ posts: Post[]; status: "ready"; }' is missing the following properties from type 'PostStreamProps': viewerUid, onUpdated, onRequireSignIn
     src/feed/feedUi.test.tsx(73,39): error TS2739: Type '{ posts: Post[]; status: "ready"; }' is missing the following properties from type 'PostStreamProps': viewerUid, onUpdated, onRequireSignIn
     src/feed/feedUi.test.tsx(82,17): error TS2739: Type '{ posts: Post[]; status: "ready"; }' is missing the following properties from type 'PostStreamProps': viewerUid, onUpdated, onRequireSignIn
     src/feed/feedUi.test.tsx(91,38): error TS2739: Type '{ posts: never[]; status: "loading"; }' is missing the following properties from type 'PostStreamProps': viewerUid, onUpdated, onRequireSignIn
     src/feed/feedUi.test.tsx(93,19): error TS2739: Type '{ posts: never[]; status: "error"; }' is missing the following properties from type 'PostStreamProps': viewerUid, onUpdated, onRequireSignIn

● Bash(Update stream tests; add Sprint 1 component and contract tests)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && python - <<'EOF'
     p='src/feed/feedUi.test.tsx'
     s=open(p,encoding='utf-8').read()
     s=s.replace('''describe("PostStream", () => {''','''const streamProps = { viewerUid: null, onUpdated: vi.fn(), onRequireSignIn: vi.fn() };
     
     describe("PostStream", () => {''')
     s=s.replace('<PostStream posts={posts} status="ready" />','<PostStream {...streamProps} posts={posts} status="ready" />')
     s=s.replace('<PostStream posts={[post]} status="ready" />','<PostStream {...streamProps} posts={[post]} status="ready" />')
          … +147 lines

  ⎿       × renders every sourced story in timeline order as a disclosure button 17ms
     ⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯
     TestingLibraryElementError: Found multiple elements with the role "list"
      ❯ Object.getElementError node_modules/@testing-library/dom/dist/config.js:37:19
      ❯ getElementError node_modules/@testing-library/dom/dist/query-helpers.js:20:35
      ❯ getMultipleElementsFoundError node_modules/@testing-library/dom/dist/query-helpers.js:23:10
           Tests  1 failed | 67 passed (68)

● Bash(Label stories list; rerun; mutation-check aria-pressed)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && sed -i 's#<ol className="stories-strip">#<ol className="stories-strip" aria-label="Case stories">#' src/stories/StoriesStrip.tsx && sed -i 's#within(screen.getByRole("list")).getAllByRole("button")#within(screen.getByRole("list", { name: "Case stories" })).getAllByRole("button")#' src/feed/sprint1.test.tsx && npx vitest run 2>&1 | grep -E "×|Tests "; cp src/feed/PostCard.tsx /tmp/pc.bak; sed -i 's/aria-pressed={liked}/aria-pressed={false}/' src/feed/PostCard.tsx && npx vitest run src/feed/sprint1.test.tsx 2>&1 | grep -E "×|Tests "; cp /tmp/pc.bak src/feed/PostCard.tsx

  ⎿        Tests  68 passed (68)
          × are <button>s with aria-pressed reflecting the viewer and counts in aria-label 112ms
     ⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯
           Tests  1 failed | 9 passed (10)

● 68 unit tests pass, and the aria-pressed mutation is caught. Now the Sprint 1 e2e: two signed-in users, reactions synced over Pusher, axe, and zero warnings.

● Bash(Add Sprint 1 e2e and run the full e2e suite)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && cat > e2e/sprint1.spec.ts <<'EOF'
     import { expect, test } from "@playwright/test";
     import AxeBuilder from "@axe-core/playwright";
     import { createAccount, signIn, watchConsole } from "./helpers";
     
     const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
     
     test("Sprint 1: stories, upload, and Like/Verify deltas across two users with zero console warnings", async ({ browser, request }) => {
          … +75 lines

  ⎿      Expected: "true"
         Timeout: 5000ms
         Error: element(s) not found
     
         Call log:
           - Expect "toHaveAttribute" getByRole('article', { name: 'Alice Evidence' }).filter({ hasText: 'KRAFTON: eligibility for PGC, PGS and PNC permanently suspended 1797579708615' }).getByRole('button', { name: 'Share Alice Evidence\'s evidence, link shared' }) with timeout 5000ms
           - waiting for getByRole('article', { name: 'Alice Evidence' }).filter({ hasText: 'KRAFTON: eligibility for PGC, PGS and PNC permanently suspended 1797579708615' }).getByRole('button', { name: 'Share Alice Evidence\'s evidence, link shared' })
     
     
           55 |     await share.focus();
           56 |     await b.keyboard.press("Enter");
         > 57 |     await expect(cardB.getByRole("button", { name: "Share Alice Evidence's evidence, link shared" })).toHaveAttribute("aria-pressed", "true");
          … +13 lines

● Bash(Show feed e2e failure and Share failure context)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && npx playwright test 2>&1 | grep -A25 "1) e2e" | head -30; grep -iE "alert|share" "test-results/sprint1-Sprint-1-stories-u-07fdd--with-zero-console-warnings/error-context.md" | head

  ⎿    1) e2e\feed.spec.ts:4:1 › FormData upload reaches another browser as a Pusher delta, without refetching /api/posts 
     
         Error: expect(locator).toBeVisible() failed
     
         Locator: getByRole('article').filter({ hasText: 'Second KRAFTON notice named both players 1797579739944' }).getByRole('button', { name: 'Copy source link for Delta Poster\'s post' })
         Expected: visible
         Timeout: 5000ms
         Error: element(s) not found
     
         Call log:
           - Expect "toBeVisible" getByRole('article').filter({ hasText: 'Second KRAFTON notice named both players 1797579739944' }).getByRole('button', { name: 'Copy source link for Delta Poster\'s post' }) with timeout 5000ms
           - waiting for getByRole('article').filter({ hasText: 'Second KRAFTON notice named both players 1797579739944' }).getByRole('button', { name: 'Copy source link for Delta Poster\'s post' })
          … +23 lines

● Bash(Stub Web Share in e2e, add clipboard fallback test; rerun)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && python - <<'EOF'
     p='e2e/feed.spec.ts'
     s=open(p,encoding='utf-8').read()
     s=s.replace('''    await expect(posterCard.getByRole("button", { name: "Copy source link for Delta Poster's post" })).toBeVisible();''','''    await expect(posterCard.getByRole("button", { name: "Share Delta Poster's evidence" })).toBeVisible();''')
     open(p,'w',encoding='utf-8').write(s)
     p='e2e/sprint1.spec.ts'
     s=open(p,encoding='utf-8').read()
     old='''    // Share: keyboard-operable, becomes pressed.
          … +47 lines

  ⎿        72 |
           73 |     expect(problems.flat()).toEqual([]);
             at AxeBuilder.analyze (D:\someweirdwebforV3rm0u1h\MSIS207.R11.CTTT-static_web-v3r\LAB6\EXERCISE\ex0\node_modules\@axe-core\playwright\dist\index.mjs:236:13)
             at D:\someweirdwebforV3rm0u1h\MSIS207.R11.CTTT-static_web-v3r\LAB6\EXERCISE\ex0\e2e\sprint1.spec.ts:70:17
         [cause]: Error: Please use browser.newContext()
             at AxeBuilder.finishRun (D:\someweirdwebforV3rm0u1h\MSIS207.R11.CTTT-static_web-v3r\LAB6\EXERCISE\ex0\node_modules\@axe-core\playwright\dist\index.mjs:333:37)
             at AxeBuilder.analyze (D:\someweirdwebforV3rm0u1h\MSIS207.R11.CTTT-static_web-v3r\LAB6\EXERCISE\ex0\node_modules\@axe-core\playwright\dist\index.mjs:234:25)
             at D:\someweirdwebforV3rm0u1h\MSIS207.R11.CTTT-static_web-v3r\LAB6\EXERCISE\ex0\e2e\sprint1.spec.ts:70:17
     
         Error Context: test-results\sprint1-Sprint-1-stories-u-07fdd--with-zero-console-warnings\error-context.md
     
       2 failed
          … +4 lines

● Bash(Use contexts for axe; inspect socket leak test failure)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && sed -i 's/    const a = await browser.newPage();\n//' e2e/sprint1.spec.ts && python - <<'EOF'
     p='e2e/sprint1.spec.ts'
     s=open(p,encoding='utf-8').read()
     s=s.replace('''    const a = await browser.newPage();
         const b = await browser.newPage();''','''    // Separate contexts = separate users/sessions (and AxeBuilder needs a context page).
         const ctxA = await browser.newContext();
         const ctxB = await browser.newContext();
         const a = await ctxA.newPage();
          … +7 lines

  ⎿    1) e2e\feed.spec.ts:50:1 › closing a page disconnects its Pusher socket (no leaked connections) ──
     
         Error: expect(received).toBe(expected) // Object.is equality
     
         Expected: 3
         Received: 2
     
         Call Log:
         - Timeout 5000ms exceeded while waiting on the predicate
     
           52 |     const pages = await Promise.all([browser.newPage(), browser.newPage()]);
           53 |     await Promise.all(pages.map((p) => p.goto("/")));
          … +11 lines

● The leak test read its baseline while the previous test's sockets were still closing, so the test was racing. The first test will now wait for its own sockets to close before it ends.

● Bash(Wait for socket close in first feed test; rerun e2e)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && python - <<'EOF'
     p='e2e/feed.spec.ts'
     s=open(p,encoding='utf-8').read()
     s=s.replace('''    const account = await createAccount(request, "Delta Poster");''','''    const baseline = (await pusherStats(request)).activeConnections;
         const account = await createAccount(request, "Delta Poster");''',1)
     s=s.replace('''    await poster.close();
         await observer.close();
     });''','''    await poster.close();
          … +7 lines

  ⎿        72 |
           73 |     const axe = await new AxeBuilder({ page: a }).withTags(WCAG).analyze();
         > 74 |     expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
              |                                                                                                        ^
           75 |
           76 |     expect(problems.flat()).toEqual([]);
           77 |     await ctxA.close();
             at D:\someweirdwebforV3rm0u1h\MSIS207.R11.CTTT-static_web-v3r\LAB6\EXERCISE\ex0\e2e\sprint1.spec.ts:74:104
     
         Error Context: test-results\sprint1-Sprint-1-stories-u-07fdd--with-zero-console-warnings\error-context.md
     
       1 failed
          … +3 lines

● Bash(Show axe violations detail)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && npx playwright test e2e/sprint1.spec.ts -g Sprint 2>&1 | grep -B2 -A14 "Expected" | head -30

  ⎿      Error: expect(received).toEqual(expected) // deep equality
     
         - Expected  - 1
         + Received  + 3
     
         - Array []
         + Array [
         +   "label-content-name-mismatch: li:nth-child(4) > .story[aria-controls=\"_r_0_\"][type=\"button\"], li:nth-child(5) > .story[aria-controls=\"_r_0_\"][type=\"button\"], li:nth-child(6) > .story[aria-controls=\"_r_0_\"][type=\"button\"], li:nth-child(7) > .story[aria-controls=\"_r_0_\"][type=\"button\"], .post_option[type=\"button\"]:nth-child(1)",
         + ]
     
           72 |
           73 |     const axe = await new AxeBuilder({ page: a }).withTags(WCAG).analyze();
          … +5 lines

● Bash(Fix label-in-name for stories and reactions; rerun all)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && python - <<'EOF'
     p='src/stories/StoriesStrip.tsx'
     s=open(p,encoding='utf-8').read()
     old='''                aria-label={`Story ${index + 1}: ${story.title}, ${story.dateLabel ?? dayFormat.format(new Date(story.date))}`}
                     onClick={() => onSelect(story.id)}
                 >
                     <span className="story-ring" aria-hidden="true">{initials(story.title)}</span>
                     <span className="story-title" aria-hidden="true">{story.title}</span>
          … +56 lines

  ⎿        Tests  69 passed (69)
         Received:    238
     
           111 |     await expect(page.getByRole("list", { name: "Case stories" })).toBeVisible();
           112 |     const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
         > 113 |     expect(overflow).toBeLessThanOrEqual(0);
               |                      ^
           114 | });
           115 |
             at D:\someweirdwebforV3rm0u1h\MSIS207.R11.CTTT-static_web-v3r\LAB6\EXERCISE\ex0\e2e\sprint1.spec.ts:113:22
     
         Error Context: test-results\sprint1-feed-layout-fits-a-dcfbb-hout-horizontal-page-scroll\error-context.md
          … +5 lines

● Bash(Contain hidden spans in story buttons; rerun e2e)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && sed -i 's/^\.story { display: grid;/.story { position: relative; display: grid;/' src/styles.css && grep -n "^.story {" src/styles.css && npx playwright test 2>&1 | tail -14

  ⎿  92:.story { position: relative; display: grid; justify-items: center; gap: 0.25rem; background: none; border: none; padding: 0.25rem; width: 5rem; }
       ok  1 e2e\auth.spec.ts:9:1 › register in the native dialog, sign out, sign back in — no console warnings (1.3s)
       ok  2 e2e\auth.spec.ts:41:1 › wrong password is announced in the dialog; Escape closes and restores focus (547ms)
       ok  3 e2e\auth.spec.ts:62:1 › invalid registration shows linked field errors and passes axe (WCAG 2.2 AA) (895ms)
       ok  4 e2e\auth.spec.ts:74:1 › the shipped bundle contains no hardcoded Google API key (399ms)
       ok  5 e2e\feed.spec.ts:4:1 › FormData upload reaches another browser as a Pusher delta, without refetching /api/posts (1.5s)
       ok  6 e2e\feed.spec.ts:53:1 › closing a page disconnects its Pusher socket (no leaked connections) (993ms)
       ok  7 e2e\feed.spec.ts:67:1 › server rejects an unauthenticated multipart post with 401 (11ms)
       ok  8 e2e\sprint1.spec.ts:7:1 › Sprint 1: stories, upload, and Like/Verify deltas across two users with zero console warnings (3.2s)
       ok  9 e2e\sprint1.spec.ts:81:1 › Share falls back to the clipboard where Web Share is unavailable (1.1s)
       -  10 e2e\sprint1.spec.ts:101:1 › a signed-out Like opens the sign-in dialog
       ok 11 e2e\sprint1.spec.ts:109:1 › feed layout fits a 375px phone without horizontal page scroll (641ms)
          … +3 lines

● The signed-out test was skipped because it checked for posts before the feed had loaded. I'll make it seed its own post through the API, using an emulator ID token.

● Bash(Make signed-out test seed its own post; full run + build)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && python - <<'EOF'
     p='e2e/sprint1.spec.ts'
     s=open(p,encoding='utf-8').read()
     old=s[s.index('test("a signed-out Like opens'):s.index('test("feed layout fits')]
     new='''test("a signed-out Like opens the sign-in dialog instead of calling the API", async ({ page, request }) => {
         const signUp = await request.post(`${EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`, {
             data: { email: uniqueEmail("seed"), password: "justice2026", returnSecureToken: true }
         });
          … +22 lines

  ⎿    ok 10 e2e\sprint1.spec.ts:101:1 › a signed-out Like opens the sign-in dialog instead of calling the API (604ms)
       ok 11 e2e\sprint1.spec.ts:121:1 › feed layout fits a 375px phone without horizontal page scroll (533ms)
     
       11 passed (30.2s)
     - Use build.rolldownOptions.output.codeSplitting to improve chunking: https://rolldown.rs/reference/OutputOptions.codeSplitting
     - Adjust chunk size limit for this warning via build.chunkSizeWarningLimit.[39m
     [32m✓ built in 292ms[39m
           Tests  23 passed (23)

● Write(D:\someweirdwebforV3rm0u1h\MSIS207.R11.CTTT-static_web-v3r\LAB6\EXERCISE\ex0\AI_AUDIT_FAILURE_0.md)

  ⎿  File created successfully at: D:\someweirdwebforV3rm0u1h\MSIS207.R11.CTTT-static_web-v3r\LAB6\EXERCISE\ex0\AI_AUDIT_FAILURE_0.md (file state is current in your context — no need to Read it back)

● I'll add a short README so the stack can be run, then commit and push.

● Bash(Add README, commit Sprint 1, fetch origin)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r/LAB6/EXERCISE/ex0" && cat > README.md <<'EOF'
     # LAB6 · Exercise 0 — #JUSTICEFORHIMASSTANVUU Social Evidence Feed
     
     React 19 + TypeScript (strict) + Vite client, Express 5 + Mongoose 8 API.
     Covers slide 0.1 (createRoot, Zod auth, native `<dialog>`), 0.2 (native
     FormData, keyed feed, Pusher delta sync + cleanup) and Sprint 1
     (`<StoriesStrip/>`, `<EvidenceUploadForm/>`, `<PostStream/>`, aria-pressed
     Like / Verify / Share, `usePusherDelta`).
          … +40 lines

  ⎿  warning: in the working copy of 'LAB6/EXERCISE/ex0/src/feed/PostStream.tsx', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/src/styles.css', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/AI_AUDIT_FAILURE_0.md', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/README.md', LF will be replaced by CRLF the next time Git touches it
     warning: in the working copy of 'LAB6/EXERCISE/ex0/src/data/caseStories.ts', LF will be replaced by CRLF the next time Git touches it
     ?? LAB6/HW/
      LAB6/EXERCISE/ex0/src/test/fixtures.ts           |   1 +
      LAB6/EXERCISE/ex0/src/test/rules.test.ts         |  19 +++
      22 files changed, 960 insertions(+), 60 deletions(-)
     cd87dfa feat(lab6-ex0): Sprint 1 social evidence feed with stories and reactions
     ## main...origin/main [ahead 3]

● Bash(Push ex0 commits to origin)
     cd "D:/someweirdwebforV3rm0u1h/MSIS207.R11.CTTT-static_web-v3r" && git push origin main 2>&1 | tail -2

  ⎿  To https://github.com/V3rm0u1h/MSIS207.R11.CTTT-static_web-v3r.git
        4ee2ca3..cd87dfa  main -> main

● Exercise 0 is pushed (4ce6ee1, d9fb7e0, cd87dfa). I'll record progress in memory, then start Exercise 1 (presigned direct upload).

