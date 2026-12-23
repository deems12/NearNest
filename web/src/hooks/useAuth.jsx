import { createContext, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  getRedirectResult,
  onAuthStateChanged,
  RecaptchaVerifier,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, googleProvider, isFirebaseConfigured } from '../firebase/config';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isGuest, setIsGuest] = useState(() => localStorage.getItem('nearnest-guest') === 'true');
  const [isAdmin, setIsAdmin] = useState(false);
  const [role, setRole] = useState('customer');

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setLoading(false);
      return;
    }
    // Complete redirect sign-in if fallback was triggered
    getRedirectResult(auth).catch(() => {
      /* errors are surfaced on the Auth page when applicable */
    });
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      if (fbUser) {
        setIsGuest(false);
        localStorage.removeItem('nearnest-guest');
        try {
          const userRef = doc(db, 'users', fbUser.uid);
          const snap = await getDoc(userRef);
          if (snap.exists()) {
            setProfile(snap.data());
          } else {
            const newProfile = {
              uid: fbUser.uid,
              displayName: fbUser.displayName || fbUser.email?.split('@')[0] || 'NearNest User',
              email: fbUser.email || '',
              phoneNumber: fbUser.phoneNumber || '',
              photoURL: fbUser.photoURL || '',
              role: 'user',
              createdAt: serverTimestamp(),
            };
            await setDoc(userRef, newProfile, { merge: true });
            setProfile(newProfile);
            setRole('customer');
          }
          if (snap.exists()) {
            const storedRole = snap.data()?.role;
            setRole(storedRole === 'shop_owner' || storedRole === 'admin' ? storedRole : 'customer');
          }
          const adminSnap = await getDoc(doc(db, 'adminUsers', fbUser.uid));
          const adminActive = adminSnap.exists() && adminSnap.data()?.active !== false;
          setIsAdmin(adminActive);
          if (adminActive) setRole('admin');
        } catch {
          setIsAdmin(false);
          setRole('customer');
        }
      } else {
        setProfile(null);
        setIsAdmin(false);
        setRole('customer');
      }
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const ensureConfigured = () => {
    if (!isFirebaseConfigured || !auth) {
      throw new Error(
        'Firebase is not configured yet. Add your VITE_FIREBASE_* keys to web/.env to enable accounts.'
      );
    }
  };

  const registerEmail = async (name, email, password) => {
    ensureConfigured();
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    if (name) await updateProfile(cred.user, { displayName: name });
    await setDoc(
      doc(db, 'users', cred.user.uid),
      {
        uid: cred.user.uid,
        displayName: name || email.split('@')[0],
        email,
        role: 'customer',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    setRole('customer');
    return cred.user;
  };

  const loginEmail = async (email, password) => {
    ensureConfigured();
    const cred = await signInWithEmailAndPassword(auth, email, password);
    return cred.user;
  };

  const loginGoogle = async () => {
    ensureConfigured();
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      return cred.user;
    } catch (err) {
      if (err?.code === 'auth/popup-blocked') {
        await signInWithRedirect(auth, googleProvider);
        return null;
      }
      throw err;
    }
  };

  const setupRecaptcha = (elementId) => {
    ensureConfigured();
    if (window._nnRecaptcha) {
      try { window._nnRecaptcha.clear(); } catch { /* ignore */ }
    }
    window._nnRecaptcha = new RecaptchaVerifier(auth, elementId, { size: 'invisible' });
    return window._nnRecaptcha;
  };

  const sendPhoneOtp = async (phoneNumber, recaptchaId = 'recaptcha-container') => {
    ensureConfigured();
    const verifier = setupRecaptcha(recaptchaId);
    return signInWithPhoneNumber(auth, phoneNumber, verifier);
  };

  const resetPassword = async (email) => {
    ensureConfigured();
    await sendPasswordResetEmail(auth, email);
  };

  const continueAsGuest = () => {
    setIsGuest(true);
    localStorage.setItem('nearnest-guest', 'true');
  };

  const logout = async () => {
    setIsGuest(false);
    localStorage.removeItem('nearnest-guest');
    if (auth) await signOut(auth);
  };

  const deleteAccount = async () => {
    ensureConfigured();
    if (!auth.currentUser) throw new Error('No signed-in user.');
    await deleteUser(auth.currentUser);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        isGuest,
        isAdmin,
        role,
        isShopOwner: role === 'shop_owner' || isAdmin,
        setRole,
        firebaseConfigured: isFirebaseConfigured,
        registerEmail,
        loginEmail,
        loginGoogle,
        sendPhoneOtp,
        resetPassword,
        continueAsGuest,
        logout,
        deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
