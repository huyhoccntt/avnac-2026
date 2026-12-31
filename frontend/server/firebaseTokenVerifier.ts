import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export interface VerifiedFirebaseIdentity {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  picture?: string;
}

export type FirebaseTokenVerifierFn = (idToken: string) => Promise<VerifiedFirebaseIdentity | null>;

function resolveFirebaseProjectId(): string | null {
  const fromEnv = (process.env.FIREBASE_PROJECT_ID || '').trim();
  if (fromEnv && fromEnv !== 'remixed-project-id') {
    return fromEnv;
  }
  return null;
}

let cachedProjectId: string | null | undefined;

export function getConfiguredFirebaseProjectId(): string | null {
  if (cachedProjectId === undefined) {
    cachedProjectId = resolveFirebaseProjectId();
  }
  return cachedProjectId;
}

export function isFirebaseAuthVerifierEnabled(): boolean {
  return Boolean(getConfiguredFirebaseProjectId());
}

export async function verifyFirebaseIdToken(
  idToken: string
): Promise<VerifiedFirebaseIdentity | null> {
  if (!idToken || typeof idToken !== 'string' || idToken.length < 40) {
    return null;
  }

  const projectId = getConfiguredFirebaseProjectId();
  if (!projectId) {
    return null;
  }

  try {
    const app = getApps().length > 0 ? getApp() : initializeApp({ projectId });
    const decoded = await getAuth(app).verifyIdToken(idToken);
    if (!decoded?.uid) return null;

    const email = (decoded.email || '').trim().toLowerCase();
    const fallbackName = email ? email.split('@')[0] : 'Anva Member';
    const displayName = (typeof decoded.name === 'string' && decoded.name.trim()
      ? decoded.name.trim()
      : fallbackName
    ).slice(0, 24);

    return {
      uid: decoded.uid,
      email,
      emailVerified: Boolean(decoded.email_verified),
      displayName,
      picture: typeof decoded.picture === 'string' ? decoded.picture : undefined,
    };
  } catch {
    return null;
  }
}
