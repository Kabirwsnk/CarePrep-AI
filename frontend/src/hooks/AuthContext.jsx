import { createContext, useContext, useEffect, useState } from "react";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  updateProfile,
} from "firebase/auth";
import { doc, setDoc, getDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "../config/firebase";

const AuthContext = createContext({});

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [userData, setUserData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      try {
        if (firebaseUser) {
          setUser(firebaseUser);
          try {
            const userDoc = await getDoc(doc(db, "users", firebaseUser.uid));
            setUserData(userDoc.exists() ? userDoc.data() : null);
          } catch (firestoreErr) {
            // Never hang the app loading gate if Firestore profile fetch fails
            console.warn("Could not fetch user metadata:", firestoreErr?.message);
            setUserData(null);
          }
        } else {
          setUser(null);
          setUserData(null);
        }
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  const login = async (email, password) => {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    return cred.user;
  };

  const register = async (email, password, name) => {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    const firebaseUser = cred.user;
    await updateProfile(firebaseUser, { displayName: name });

    await setDoc(doc(db, "users", firebaseUser.uid), {
      uid: firebaseUser.uid,
      name,
      email,
      createdAt: serverTimestamp(),
    });

    setUserData({ uid: firebaseUser.uid, name, email });
    return firebaseUser;
  };

  const logout = async () => {
    await signOut(auth);
    setUser(null);
    setUserData(null);
    localStorage.removeItem("careprep_active_profile");
  };

  return (
    <AuthContext.Provider value={{ user, userData, loading, login, register, logout }}>
      {!loading && children}
    </AuthContext.Provider>
  );
};

export default AuthContext;
