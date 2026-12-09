import { initializeApp, getApps, cert, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";

let adminApp: App | null = null;
let adminAuth: Auth | null = null;

export function getFirebaseAdmin(): { app: App; auth: Auth } {
  if (adminApp && adminAuth) {
    return { app: adminApp, auth: adminAuth };
  }

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      "Firebase Admin credentials not configured. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY"
    );
  }

  adminApp =
    getApps().length > 0
      ? getApps()[0]
      : initializeApp({
          credential: cert({
            projectId,
            clientEmail,
            privateKey,
          }),
        });

  adminAuth = getAuth(adminApp);
  return { app: adminApp, auth: adminAuth };
}

export async function verifyIdToken(idToken: string) {
  const { auth } = getFirebaseAdmin();
  return auth.verifyIdToken(idToken);
}

export async function getUserByEmail(email: string) {
  const { auth } = getFirebaseAdmin();
  try {
    return await auth.getUserByEmail(email);
  } catch (error: unknown) {
    if (error instanceof Error && "code" in error && error.code === "auth/user-not-found") {
      return null;
    }
    throw error;
  }
}

export async function getUserByUid(uid: string) {
  const { auth } = getFirebaseAdmin();
  try {
    return await auth.getUser(uid);
  } catch (error: unknown) {
    if (error instanceof Error && "code" in error && error.code === "auth/user-not-found") {
      return null;
    }
    throw error;
  }
}