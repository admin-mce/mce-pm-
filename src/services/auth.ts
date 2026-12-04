import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
const auth = initializeAuth(app, {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence],
  popupRedirectResolver: browserPopupRedirectResolver,
});

export const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];

export type SheetsAuthMode = 'service_account' | 'client_oauth';

export interface SheetsBackendStatus {
  configured: boolean;
  mode: SheetsAuthMode;
  serviceAccountEmail: string | null;
  defaultSpreadsheetId?: string;
}

let cachedBackendStatus: SheetsBackendStatus | null = null;
let pendingBackendStatusPromise: Promise<SheetsBackendStatus> | null = null;
let pendingStatusHadUser = false;

export async function getSheetsBackendStatus(
  forceRefresh = false,
  userForToken?: User | null
): Promise<SheetsBackendStatus> {
  const effectiveUser = userForToken ?? auth.currentUser;
  const needsAuthedRefresh = Boolean(
    effectiveUser &&
      cachedBackendStatus?.mode === 'service_account' &&
      !cachedBackendStatus.serviceAccountEmail
  );

  if (cachedBackendStatus && !forceRefresh && !needsAuthedRefresh) {
    return cachedBackendStatus;
  }

  if (
    pendingBackendStatusPromise &&
    !forceRefresh &&
    (!effectiveUser || pendingStatusHadUser)
  ) {
    return pendingBackendStatusPromise;
  }

  pendingStatusHadUser = Boolean(effectiveUser);

  const runFetch = async (): Promise<SheetsBackendStatus> => {
    try {
      const targetUser = effectiveUser ?? auth.currentUser;
      const headers: Record<string, string> = {};
      if (targetUser) {
        try {
          const idToken = await targetUser.getIdToken();
          if (idToken) {
            headers.Authorization = `Bearer ${idToken}`;
          }
        } catch {
          // ignore if token unavailable
        }
      }

      const res = await fetch('/api/sheets/status', {
        credentials: 'same-origin',
        cache: 'no-store',
        headers,
      });
      if (!res.ok) {
        throw new Error(`Status HTTP ${res.status}`);
      }
      const data = (await res.json()) as Partial<SheetsBackendStatus>;
      const status: SheetsBackendStatus = {
        configured: Boolean(data.configured),
        mode: data.mode === 'service_account' ? 'service_account' : 'client_oauth',
        serviceAccountEmail:
          typeof data.serviceAccountEmail === 'string' ? data.serviceAccountEmail : null,
        defaultSpreadsheetId:
          typeof data.defaultSpreadsheetId === 'string' ? data.defaultSpreadsheetId : undefined,
      };
      cachedBackendStatus = status;
      return status;
    } catch {
      const fallback: SheetsBackendStatus = cachedBackendStatus ?? {
        configured: false,
        mode: 'client_oauth',
        serviceAccountEmail: null,
      };
      cachedBackendStatus = fallback;
      return fallback;
    }
  };

  pendingBackendStatusPromise = runFetch().finally(() => {
    pendingBackendStatusPromise = null;
    pendingStatusHadUser = false;
  });

  return pendingBackendStatusPromise;
}

function buildProvider(
  mode: SheetsAuthMode,
  options?: { loginHint?: string | null; forceSelectAccount?: boolean }
) {
  const provider = new GoogleAuthProvider();
  if (mode === 'client_oauth') {
    SCOPES.forEach((scope) => provider.addScope(scope));
  }
  if (options?.forceSelectAccount) {
    provider.setCustomParameters({ prompt: 'select_account' });
  } else if (options?.loginHint) {
    provider.setCustomParameters({ login_hint: options.loginHint });
  }
  return provider;
}

// Flag to indicate if we are in the middle of a sign-in flow.
let isSigningIn = false;
// Cache the client OAuth access token strictly in memory (only used in client_oauth fallback mode).
let cachedAccessToken: string | null = null;

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null) => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    const status = await getSheetsBackendStatus(false, user);

    if (user) {
      if (status.mode === 'service_account') {
        try {
          const idToken = await user.getIdToken();
          if (onAuthSuccess) onAuthSuccess(user, idToken);
          return;
        } catch {
          if (onAuthFailure) onAuthFailure(user);
          return;
        }
      }

      if (cachedAccessToken) {
        if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        if (onAuthFailure) onAuthFailure(user);
      }
    } else {
      cachedAccessToken = null;
      if (onAuthFailure) onAuthFailure(null);
    }
  });
};

export const googleSignIn = async (options?: {
  loginHint?: string | null;
  forceSelectAccount?: boolean;
}): Promise<{
  user: User;
  accessToken: string;
} | null> => {
  try {
    isSigningIn = true;
    const status = await getSheetsBackendStatus();
    const provider = buildProvider(status.mode, options);
    const result = await signInWithPopup(auth, provider);

    if (status.mode === 'service_account') {
      const idToken = await result.user.getIdToken();
      await getSheetsBackendStatus(true, result.user);
      return { user: result.user, accessToken: idToken };
    }

    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('ไม่ได้รับสิทธิ์เข้าถึง Google Sheets กรุณาอนุญาตสิทธิ์และลองใหม่อีกครั้ง');
    }

    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = async (forceRefresh = false): Promise<string | null> => {
  const status = await getSheetsBackendStatus();
  if (status.mode === 'service_account') {
    if (!auth.currentUser) return null;
    try {
      return await auth.currentUser.getIdToken(forceRefresh);
    } catch {
      return null;
    }
  }
  return cachedAccessToken;
};

export const clearAccessToken = () => {
  cachedAccessToken = null;
};

export const logout = async () => {
  await auth.signOut();
  cachedAccessToken = null;
};
