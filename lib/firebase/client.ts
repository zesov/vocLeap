import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  type Auth,
  signInWithPopup,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  type UserCredential,
} from "firebase/auth";

let firebaseApp: FirebaseApp | null = null;
let firebaseAuth: Auth | null = null;
let googleProvider: GoogleAuthProvider | null = null;

export function getFirebaseClient(): { app: FirebaseApp; auth: Auth } {
  if (firebaseApp && firebaseAuth) {
    return { app: firebaseApp, auth: firebaseAuth };
  }

  const firebaseConfig = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  };

  if (!firebaseConfig.apiKey || !firebaseConfig.projectId) {
    throw new Error(
      "Firebase Client config not set. Set NEXT_PUBLIC_FIREBASE_API_KEY, NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN, NEXT_PUBLIC_FIREBASE_PROJECT_ID, NEXT_PUBLIC_FIREBASE_APP_ID"
    );
  }

  firebaseApp =
    getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  firebaseAuth = getAuth(firebaseApp);
  googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: "select_account" });

  return { app: firebaseApp, auth: firebaseAuth };
}

export async function signInWithGoogle(): Promise<UserCredential> {
  const { auth } = getFirebaseClient();
  if (!googleProvider) {
    throw new Error("Google provider not initialized");
  }
  return signInWithPopup(auth, googleProvider);
}

export async function signInWithEmailPassword(
  email: string,
  password: string
): Promise<UserCredential> {
  const { auth } = getFirebaseClient();
  return signInWithEmailAndPassword(auth, email, password);
}

export async function signUpWithEmailPassword(
  email: string,
  password: string
): Promise<UserCredential> {
  const { auth } = getFirebaseClient();
  return createUserWithEmailAndPassword(auth, email, password);
}

export async function signOutUser(): Promise<void> {
  const { auth } = getFirebaseClient();
  return signOut(auth);
}

export function getIdTokenResult(user: UserCredential["user"]): Promise<string> {
  return user.getIdToken();
}