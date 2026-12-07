# PRD 02 — Firebase v10+ Modular Auth

Exercise 2.1 · Commit 2 · Frontend

## 1. Objective

Replace the deprecated Firebase v8 namespaced SDK (`firebase.initializeApp`, `firebase.auth()`, `new firebase.auth.GoogleAuthProvider()`) with the Firebase v10+ modular SDK. Only signed-in users may post to a room.

## 2. Deliverables

- `src/lib/firebase.js`
- `src/context/AuthProvider.jsx`
- `src/components/AuthButton.jsx`
- Updated `ChatRoom.jsx` (composer locked behind sign-in)
- Firebase variables in `.env.example`

## 3. Functional Requirements

### 3.1 Modular initialisation

`src/lib/firebase.js` must:

- Use `initializeApp`, `getAuth`, `GoogleAuthProvider` and `signInWithPopup` imported from `firebase/app` and `firebase/auth`.
- Read every config value from `import.meta.env.VITE_FIREBASE_*`.
- Initialise only once (reuse `getApps()[0]`).
- Export `isFirebaseConfigured`, so the UI can degrade gracefully when variables are missing.
- Support the local Auth Emulator through `VITE_FIREBASE_AUTH_EMULATOR_HOST` (`connectAuthEmulator`).

### 3.2 Auth state

- An `AuthProvider` subscribes once with `onAuthStateChanged` and unsubscribes on unmount.
- It exposes `{ user, status, signIn, signOut, getIdToken }`.
- `status` is one of `loading`, `signed-out`, `signed-in` or `unconfigured`.
- `signIn` uses `signInWithPopup(auth, new GoogleAuthProvider())`.
- A closed popup (`auth/popup-closed-by-user`) is not an error. Other failures show an accessible message.
- `getIdToken()` returns a fresh Firebase ID token for API calls.

### 3.3 UI

- An `AuthButton` in the header shows "Sign in with Google", or the user's name and "Sign out".
- The chat composer is disabled with an explanation until the user is signed in.
- Buttons have accessible names, 44×44 px targets and visible focus.

## 4. Constraints

- No `firebase/compat/*` imports and no `firebase.` namespace calls.
- No Firebase config literals in source code.
- No ID token stored in `localStorage` or React state. Fetch it on demand.

## 5. Acceptance Criteria

- Only modular imports are used (verified by a test and a grep).
- The auth listener is subscribed once and cleaned up on unmount.
- Sign-in, sign-out and a cancelled popup behave as specified (tested with a mocked SDK).
- Missing configuration produces `status: 'unconfigured'` and no crash.

## 6. Git Commit

`feat(auth): migrate to Firebase v10 modular auth SDK`
