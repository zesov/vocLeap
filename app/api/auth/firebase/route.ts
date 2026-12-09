import { NextRequest, NextResponse } from "next/server";
import { verifyIdToken } from "@/lib/firebase/admin";
import { createSession, type SessionUser } from "@/lib/auth/session";
import { db, initDatabase } from "@/lib/db/init";
import { claimLegacyWords } from "@/lib/auth/claim";

export async function POST(request: NextRequest) {
  try {
    await initDatabase();

    const body = await request.json().catch(() => null);
    const idToken = typeof body?.idToken === "string" ? body.idToken : null;

    if (!idToken) {
      return NextResponse.json(
        { error: "Missing ID token" },
        { status: 400 }
      );
    }

    // Verify Firebase ID token
    const decodedToken = await verifyIdToken(idToken);
    const firebaseUid = decodedToken.uid;
    const email = decodedToken.email?.toLowerCase();

    if (!email) {
      return NextResponse.json(
        { error: "Firebase account has no email" },
        { status: 400 }
      );
    }

    // Look up user by firebase_uid first
    let row = await db
      .prepare("SELECT id, email, firebase_uid FROM users WHERE firebase_uid = ?")
      .get(firebaseUid);

    if (row) {
      // Existing Firebase-linked user
      const user: SessionUser = {
        id: Number(row.id),
        email: String(row.email),
      };
      await createSession(user);
      await claimLegacyWords(user);
      return NextResponse.json({ user });
    }

    // Auto-link by email: check if email exists in local DB
    row = await db
      .prepare("SELECT id, email FROM users WHERE email = ?")
      .get(email);

    if (row) {
      // Link Firebase UID to existing local account
      await db
        .prepare("UPDATE users SET firebase_uid = ? WHERE id = ?")
        .run(firebaseUid, row.id);

      const user: SessionUser = {
        id: Number(row.id),
        email: String(row.email),
      };
      await createSession(user);
      await claimLegacyWords(user);
      return NextResponse.json({ user, linked: true });
    }

    // Create new user with Firebase UID
    const result = await db
      .prepare(
        "INSERT INTO users (email, password_hash, firebase_uid) VALUES (?, ?, ?)"
      )
      .run(email, "", firebaseUid); // Empty password_hash for Firebase-only users

    const user: SessionUser = {
      id: Number(result.lastInsertRowid),
      email,
    };

    await createSession(user);
    await claimLegacyWords(user);

    return NextResponse.json({ user, created: true }, { status: 201 });
  } catch (error) {
    console.error("Firebase auth error:", error);
    if (error instanceof Error && error.message.includes("Firebase Admin")) {
      return NextResponse.json(
        { error: "Firebase not configured" },
        { status: 503 }
      );
    }
    // firebase-admin throws errors with a `code` such as `auth/argument-error`,
    // `auth/id-token-expired`, or `auth/id-token-revoked` when the token cannot
    // be verified. That is a client problem, not a server failure.
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? String((error as { code: unknown }).code)
        : "";
    if (code.startsWith("auth/")) {
      return NextResponse.json(
        { error: "Invalid or expired ID token" },
        { status: 401 }
      );
    }
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}