# Sprint 3: Playwright MCP snapshot audit of the Sprint 1 Social Feed

- Target: http://localhost:5201 (LAB6/EXERCISE/ex0 on its local stack: Auth Emulator, in-memory Mongo, local Pusher)
- Result: **PASS**
- Browser console over the whole run: 0 errors, 0 warnings

## Live DOM (accessibility tree via `browser_snapshot`)

| State | Roles in tree | Findings |
|---|---|---|
| 1. signed out: feed + stories | banner 1, heading 4, navigation 1, button 12, main 1, region 2, article 1 | none |
| 2. sign-in dialog open | banner 1, heading 5, navigation 1, button 15, main 1, region 2, article 1, dialog 1, textbox 2 | none |
| 3. signed in: upload form + reactions | banner 1, heading 5, navigation 1, button 13, main 1, region 2, form 1, textbox 2, article 1 | none |

Checks per state: every button/link/textbox/checkbox/etc. has an accessible name, images have alternatives, dialogs are named, banner/main/navigation landmarks exist, exactly one h1 with no skipped heading levels, and no action word ("Like", "Share", ...) is exposed as plain generic text.

## Source audit (Sprint 3 MCP server over stdio, `AUDIT_ROOT=LAB6/EXERCISE/ex0`)

- `check_env_leaks`: PASS (64 files, isError=false)
  - info env-file-not-gitignored `.env.stack:1`: .env.stack is not git-ignored (only placeholder values found; keep it that way)
- `audit_wcag_buttons`: PASS (11 buttons in 8 files, isError=false)

## Signed-in snapshot (evidence)

```yaml
- generic [ref=e2]:
  - banner [ref=e3]:
    - heading "#JUSTICEFORHIMASSTANVUU" [level=1] [ref=e4]
    - navigation "Account" [ref=e5]:
      - paragraph [ref=e52]:
        - text: Signed in as
        - strong [ref=e84]: Audit Viewer
        - button "Sign out" [ref=e85] [cursor=pointer]
  - main [ref=e7]:
    - region "Case timeline · PUBG Asia Stars 2026" [ref=e8]:
      - heading "Case timeline · PUBG Asia Stars 2026" [level=2] [ref=e9]
      - list "Case stories" [ref=e10]:
        - listitem [ref=e11]:
          - button "Day 1 , 17 Sept" [ref=e12] [cursor=pointer]:
            - generic [aria-hidden] [ref=e13]: D1
            - generic [ref=e14]: Day 1
            - generic [ref=e15]: ", 17 Sept"
        - listitem [ref=e16]:
          - button "First notice , 17–19 Sep 2026 (exact date not reported)" [ref=e17] [cursor=pointer]:
            - generic [aria-hidden] [ref=e18]: FN
            - generic [ref=e19]: First notice
            - generic [ref=e20]: ", 17–19 Sep 2026 (exact date not reported)"
        - listitem [ref=e21]:
          - button "Apologies , 17–19 Sep 2026 (exact date not reported)" [ref=e22] [cursor=pointer]:
            - generic [aria-hidden] [ref=e23]: A
            - generic [ref=e24]: Apologies
            - generic [ref=e25]: ", 17–19 Sep 2026 (exact date not reported)"
        - listitem [ref=e26]:
          - button "Players named , 19 Sept" [ref=e27] [cursor=pointer]:
            - generic [aria-hidden] [ref=e28]: PN
            - generic [ref=e29]: Players named
            - generic [ref=e30]: ", 19 Sept"
        - listitem [ref=e31]:
          - button "Permanent ban , 23 Sept" [ref=e32] [cursor=pointer]:
            - generic [aria-hidden] [ref=e33]: PB
            - generic [ref=e34]: Permanent ban
            - generic [ref=e35]: ", 23 Sept"
        - listitem [ref=e36]:
          - button "KRAFTON apology , 23 Sept" [ref=e37] [cursor=pointer]:
            - generic [aria-hidden] [ref=e38]: KA
            - generic [ref=e39]: KRAFTON apology
            - generic [ref=e40]: ", 23 Sept"
        - listitem [ref=e41]:
          - button "Team responses , 23 Sept" [ref=e42] [cursor=pointer]:
            - generic [aria-hidden] [ref=e43]: TR
            - generic [ref=e44]: Team responses
            - generic [ref=e45]: ", 23 Sept"
      - group [ref=e46]:
        - generic "Where sources disagree" [ref=e47] [cursor=pointer]
    - region "Evidence feed" [ref=e48]:
      - heading "Evidence feed" [level=2] [ref=e49]
      - form "Post evidence" [ref=e86]:
        - heading "Post evidence" [level=3] [ref=e87]
        - paragraph [ref=e88]:
          - generic [ref=e89]: Caption
          - textbox "Caption" [required] [ref=e90]
        - paragraph [ref=e91]:
          - generic [ref=e92]: Source link (optional)
          - textbox "Source link (optional)" [ref=e93]:
            - /placeholder: https://
        - paragraph [ref=e94]:
          - generic [ref=e95]: Image (JPEG, PNG or WebP, up to 2 MB)
          - button "Image (JPEG, PNG or WebP, up to 2 MB)" [ref=e96]
        - button "Post evidence" [ref=e97] [cursor=pointer]
      - list "Evidence posts" [ref=e55]:
        - listitem [ref=e56]:
          - article [ref=e57]:
            - generic [ref=e58]:
              - heading "Audit Poster" [level=3] [ref=e59]
              - time [ref=e60]: 18 Dec 2026, 08:28 UTC
            - paragraph [ref=e61]: Sprint 3 accessibility audit probe 2026-12-18T08:28:31.843Z
            - generic [ref=e62]:
              - button "Like Audit Poster's evidence, 0 likes" [ref=e63] [cursor=pointer]: ♡ Like
              - generic [aria-hidden] [ref=e64]: "0"
              - button "Verify Audit Poster's evidence, 0 verifications" [ref=e65] [cursor=pointer]: ✓ Verify
              - generic [aria-hidden] [ref=e66]: "0"
              - button "Share Audit Poster's evidence" [ref=e67] [cursor=pointer]: ↗ Share
```
