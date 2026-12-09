# Firebase Auth Integration Plan

## Overview
Add Firebase Authentication (Google + Email/Password) alongside existing local email/password auth. Auto-link accounts by email.

## Changes Required

### 1. Dependencies
- `firebase-admin` - Server-side token verification
- `firebase` - Client-side auth UI

### 2. Database Schema
- Add `firebase_uid` column to `users` table (nullable, unique)
- Add index on `firebase_uid`

### 3. Environment Variables
```
FIREBASE_PROJECT_ID=...
FIREBASE_CLIENT_EMAIL=...
FIREBASE_PRIVATE_KEY=...
NEXT_PUBLIC_FIREBASE_API_KEY=...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...
NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
NEXT_PUBLIC_FIREBASE_APP_ID=...
```

### 4. New Files
- `lib/firebase/admin.ts` - Firebase Admin SDK initialization
- `lib/firebase/client.ts` - Firebase Client SDK initialization
- `app/api/auth/firebase/route.ts` - Verify ID token, create session
- `app/api/auth/firebase/link/route.ts` - Link Firebase to existing account

### 5. Modified Files
- `lib/db/schema.ts` - Add firebase_uid column migration
- `lib/auth/session.ts` - Support Firebase user creation
- `components/AuthForm.tsx` - Add Firebase sign-in buttons
- `app/(public)/login/page.tsx` - Pass Firebase config to client
- `app/(public)/signup/page.tsx` - Pass Firebase config to client

### 6. Auth Flow
1. User clicks "Sign in with Google" or "Sign in with Firebase Email/Password"
2. Firebase client handles auth flow, returns ID token
3. Client sends ID token to `/api/auth/firebase`
4. Server verifies token with Firebase Admin
5. Look up user by `firebase_uid` OR by email (auto-link)
6. Create session cookie, return user
7. Redirect to protected page

### 7. Account Linking Logic (auto-link by email)
- If Firebase user has `firebase_uid` in DB → existing Firebase user, sign in
- Else if email exists in DB → update user with `firebase_uid`, sign in (link)
- Else → create new user with `firebase_uid`, sign in