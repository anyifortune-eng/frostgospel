import { initializeApp } from "firebase/app";
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from "firebase/auth";
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import studioConfig from "../../firebase-applet-config.json";
import ownConfig from "../../firebase-own-config.json";

/** Set by vite.config.ts: true when built on Render (frostgospel.com), false on AI Studio. */
declare const __OWN_HOST__: boolean;
const firebaseConfig = __OWN_HOST__ ? ownConfig : studioConfig;

export const firebaseProjectId = firebaseConfig.projectId;
export const ADMIN_EMAIL = "anyifortune33@gmail.com";

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isVerifiedAdminUser(user: User | null): boolean {
  if (!user || !user.email || !user.emailVerified) return false;
  return user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
}

export async function testFirestoreConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, "studio", "config"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration.");
    }
  }
}

export function isAuthPopupDismissed(err: unknown): boolean {
  const code = (err as { code?: string })?.code || "";
  const msg = err instanceof Error ? err.message : String(err);
  return (
    code === "auth/popup-closed-by-user" ||
    code === "auth/cancelled-popup-request" ||
    msg.includes("auth/popup-closed-by-user") ||
    msg.includes("auth/cancelled-popup-request")
  );
}

export function formatAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || "";
  if (code === "auth/popup-blocked") {
    return "Your browser blocked the sign-in window. Allow popups for this site and try again.";
  }
  if (code === "auth/unauthorized-domain") {
    return "This domain isn't authorized for Google Sign-In yet in Firebase Authentication settings.";
  }
  if (code === "auth/network-request-failed") {
    return "Network error during sign-in. Check your connection and try again.";
  }
  if (code === "auth/account-exists-with-different-credential") {
    return "An account already exists with this email using a different sign-in method.";
  }
  if (
    code === "auth/invalid-credential" ||
    code === "auth/wrong-password" ||
    code === "auth/user-not-found"
  ) {
    return "Incorrect email or password. Please check your details and try again.";
  }
  if (code === "auth/email-already-in-use") {
    return "An account with this email already exists. Switch to Sign in instead.";
  }
  if (code === "auth/weak-password") {
    return "Password must be at least 6 characters long.";
  }
  if (code === "auth/invalid-email") {
    return "Enter a valid email address.";
  }
  if (code === "auth/too-many-requests") {
    return "Too many attempts. Please wait a moment and try again.";
  }
  if (code === "auth/operation-not-allowed") {
    return "Email/Password sign-in must be enabled in Firebase Console (Authentication → Sign-in method → Email/Password).";
  }
  return err instanceof Error ? err.message : "Could not complete sign-in.";
}

let pendingGoogleSignIn: Promise<User | null> | null = null;

export async function signInWithGoogleFree(): Promise<User | null> {
  if (pendingGoogleSignIn) {
    return pendingGoogleSignIn;
  }

  pendingGoogleSignIn = (async () => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await syncUserProfile(cred.user).catch(() => {});
      return cred.user;
    } catch (error) {
      if (isAuthPopupDismissed(error)) {
        return auth.currentUser;
      }
      throw new Error(formatAuthError(error));
    } finally {
      pendingGoogleSignIn = null;
    }
  })();

  return pendingGoogleSignIn;
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  try {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    if (cred.user.emailVerified) {
      await syncUserProfile(cred.user).catch(() => {});
    }
    return cred.user;
  } catch (error) {
    throw new Error(formatAuthError(error));
  }
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName?: string
): Promise<User> {
  try {
    const cleanEmail = email.trim();
    const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    const name = (displayName || cleanEmail.split("@")[0] || "Creator").trim().slice(0, 120);
    if (name) {
      await updateProfile(cred.user, { displayName: name }).catch(() => {});
    }
    await sendEmailVerification(cred.user).catch(() => {});
    return cred.user;
  } catch (error) {
    throw new Error(formatAuthError(error));
  }
}

export async function sendResetPassword(email: string): Promise<void> {
  try {
    await sendPasswordResetEmail(auth, email.trim());
  } catch (error) {
    throw new Error(formatAuthError(error));
  }
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) throw new Error("Sign in first to verify your email.");
  try {
    await sendEmailVerification(auth.currentUser);
  } catch (error) {
    throw new Error(formatAuthError(error));
  }
}

export async function signOutAccount(): Promise<void> {
  await signOut(auth);
}

export async function syncUserProfile(user: User): Promise<void> {
  if (!user.email || !user.emailVerified) return;
  const path = `users/${user.uid}/private/info`;
  const ref = doc(db, "users", user.uid, "private", "info");
  try {
    const snap = await getDoc(ref);
    const displayName = (user.displayName || user.email.split("@")[0] || "Creator").slice(0, 120);
    const photoURL = (user.photoURL || "").slice(0, 500);
    if (!snap.exists()) {
      const role = isVerifiedAdminUser(user) ? "admin" : "user";
      await setDoc(ref, {
        uid: user.uid,
        email: user.email,
        displayName,
        ...(photoURL ? { photoURL } : {}),
        role,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        ...(photoURL ? { photoURL } : {}),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getAuthBearerHeader(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) return {};
  try {
    const token = await user.getIdToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}
