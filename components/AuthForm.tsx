"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import {
  signInWithGoogle,
  signInWithEmailPassword,
  signUpWithEmailPassword,
  getIdTokenResult,
} from "@/lib/firebase/client";

type AuthMode = "login" | "signup";

interface AuthFormProps {
  mode: AuthMode;
  next: string;
}

const COPY = {
  login: {
    title: "Sign in",
    submit: "Sign in",
    switchText: "Need an account?",
    switchHref: "/signup",
    switchLabel: "Create one",
  },
  signup: {
    title: "Create account",
    submit: "Create account",
    switchText: "Already have an account?",
    switchHref: "/login",
    switchLabel: "Sign in",
  },
} as const;

const FIREBASE_CONFIGURED = Boolean(
  process.env.NEXT_PUBLIC_FIREBASE_API_KEY &&
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN &&
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID &&
    process.env.NEXT_PUBLIC_FIREBASE_APP_ID
);

export function AuthForm({ mode, next }: AuthFormProps) {
  const copy = COPY[mode];
  const switchHref = `${copy.switchHref}?next=${encodeURIComponent(next)}`;

  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [firebaseLoading, setFirebaseLoading] = useState<"google" | "email" | null>(null);
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    const update = () => setIsOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    // Read the values straight from the form instead of React state. Inputs are
    // uncontrolled so anything typed before hydration finishes still counts.
    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "");
    const password = String(formData.get("password") ?? "");

    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setError(
          typeof data.error === "string" ? data.error : "Something went wrong"
        );
        return;
      }

      // Full navigation rather than a client-side push: the session cookie was
      // just set by this response, and a hard load guarantees the proxy and the
      // protected layout both see it.
      window.location.assign(next);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleFirebaseAuth = async (
    type: "google" | "email",
    email?: string,
    password?: string
  ) => {
    setError("");
    setFirebaseLoading(type);

    try {
      let userCredential;
      if (type === "google") {
        userCredential = await signInWithGoogle();
      } else if (mode === "login") {
        userCredential = await signInWithEmailPassword(email!, password!);
      } else {
        userCredential = await signUpWithEmailPassword(email!, password!);
      }

      const idToken = await getIdTokenResult(userCredential.user);

      const response = await fetch("/api/auth/firebase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (response.status === 503 || data.error === "Firebase not configured") {
          setError("Firebase not configured. Contact administrator.");
          return;
        }
        setError(
          typeof data.error === "string" ? data.error : "Firebase sign-in failed"
        );
        return;
      }

      window.location.assign(next);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Sign-in failed";
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code: unknown }).code)
          : "";

      const FIREBASE_ERRORS: Record<string, string> = {
        "auth/invalid-credential": "Invalid email or password.",
        "auth/invalid-login-credentials": "Invalid email or password.",
        "auth/wrong-password": "Invalid email or password.",
        "auth/user-not-found":
          "No Firebase account for this email. Use “Create account” to sign up.",
        "auth/email-already-in-use":
          "Email already registered. Try signing in instead.",
        "auth/weak-password": "Password is too weak. Use at least 6 characters.",
        "auth/operation-not-allowed":
          "This sign-in method is not enabled in Firebase.",
        "auth/too-many-requests": "Too many attempts. Please try again later.",
        "auth/popup-blocked":
          "Popup blocked. Please allow popups for this site.",
        "auth/popup-closed-by-user":
          "Sign-in popup was closed before completing.",
        "auth/cancelled-popup-request": "Sign-in was cancelled.",
        "auth/account-exists-with-different-credential":
          "An account already exists with this email using a different sign-in method.",
        "auth/network-request-failed":
          "Network error. Check your connection and try again.",
      };

      if (code && FIREBASE_ERRORS[code]) {
        setError(FIREBASE_ERRORS[code]);
      } else if (
        /firebase admin|not configured|credentials not configured/i.test(message)
      ) {
        setError("Firebase not configured. Contact administrator.");
      } else {
        setError(message);
      }
    } finally {
      setFirebaseLoading(null);
    }
  };

  const handleGoogleSignIn = () => handleFirebaseAuth("google");
  const handleEmailSignIn = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "");
    const password = String(formData.get("password") ?? "");
    if (!email || !password) {
      setError("Enter email and password");
      return;
    }
    handleFirebaseAuth("email", email, password);
  };

  return (
    <div className="space-y-4">
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {!FIREBASE_CONFIGURED ? (
        <form onSubmit={handleSubmit} method="post" className="space-y-4">
          <Input
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            required
          />

          <Input
            label="Password"
            name="password"
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            helperText={mode === "signup" ? "At least 8 characters." : undefined}
            required
          />

          <Button type="submit" loading={submitting} className="w-full" size="lg">
            {copy.submit}
          </Button>
        </form>
      ) : !isOnline ? (
        <p className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-center text-sm text-gray-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300">
          You are offline. Signing in requires an internet connection.
        </p>
      ) : (
        <div className="space-y-2">
          <Button
            variant="outline"
            className="w-full"
            size="lg"
            onClick={handleGoogleSignIn}
            loading={firebaseLoading === "google"}
            disabled={firebaseLoading !== null}
          >
            <svg
              className="mr-2 h-5 w-5"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                fill="currentColor"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="currentColor"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="currentColor"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="currentColor"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            Continue with Google
          </Button>

          {mode === "login" && (
            <form onSubmit={handleEmailSignIn} className="space-y-2">
              <Input
                label="Email"
                name="email"
                type="email"
                autoComplete="email"
                required
              />
              <Input
                label="Password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
              <Button
                variant="outline"
                className="w-full"
                size="lg"
                type="submit"
                loading={firebaseLoading === "email"}
                disabled={firebaseLoading !== null}
              >
                Continue with Email
              </Button>
            </form>
          )}

          {mode === "signup" && (
            <form onSubmit={handleEmailSignIn} className="space-y-2">
              <Input
                label="Email"
                name="email"
                type="email"
                autoComplete="email"
                required
              />
              <Input
                label="Password"
                name="password"
                type="password"
                autoComplete="new-password"
                helperText="At least 8 characters"
                required
              />
              <Button
                variant="outline"
                className="w-full"
                size="lg"
                type="submit"
                loading={firebaseLoading === "email"}
                disabled={firebaseLoading !== null}
              >
                Create with Email
              </Button>
            </form>
          )}
        </div>
      )}

      <p className="text-center text-sm text-gray-600 dark:text-gray-400">
        {copy.switchText}{" "}
        <Link
          href={switchHref}
          className="font-medium text-blue-600 hover:underline dark:text-blue-400"
        >
          {copy.switchLabel}
        </Link>
      </p>
    </div>
  );
}