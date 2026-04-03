import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  signInAnonymously,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { AppUser, Run, Zone } from '../types';

const firebaseConfig = {
  apiKey: 'YOUR_API_KEY',
  authDomain: 'YOUR_AUTH_DOMAIN',
  projectId: 'YOUR_PROJECT_ID',
  storageBucket: 'YOUR_STORAGE_BUCKET',
  messagingSenderId: 'YOUR_MESSAGING_SENDER_ID',
  appId: 'YOUR_APP_ID',
};

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

const ZONE_STEP = 0.003;
const GRID_ROWS = 12;
const GRID_COLS = 12;
const GRID_ORIGIN = { latitude: 37.73, longitude: -122.53 };

export const zoneToId = (row: number, col: number) => `${row}_${col}`;

export const locationToZoneId = (latitude: number, longitude: number): string | null => {
  const row = Math.floor((latitude - GRID_ORIGIN.latitude) / ZONE_STEP);
  const col = Math.floor((longitude - GRID_ORIGIN.longitude) / ZONE_STEP);

  if (row < 0 || col < 0 || row >= GRID_ROWS || col >= GRID_COLS) {
    return null;
  }

  return zoneToId(row, col);
};

export const zoneToPolygon = (zone: Zone) => {
  const minLat = GRID_ORIGIN.latitude + zone.row * ZONE_STEP;
  const minLng = GRID_ORIGIN.longitude + zone.col * ZONE_STEP;

  return [
    { latitude: minLat, longitude: minLng },
    { latitude: minLat + ZONE_STEP, longitude: minLng },
    { latitude: minLat + ZONE_STEP, longitude: minLng + ZONE_STEP },
    { latitude: minLat, longitude: minLng + ZONE_STEP },
  ];
};

export const ensureAnonymousAuth = async () => {
  if (auth.currentUser) return auth.currentUser;
  await signInAnonymously(auth);
  return auth.currentUser;
};

export const waitForUser = async (): Promise<User> => {
  const signedIn = await ensureAnonymousAuth();
  if (signedIn) return signedIn;

  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (user) {
        unsub();
        resolve(user);
      }
    });
  });
};

export const ensureUserDoc = async (userId: string) => {
  const userRef = doc(db, 'users', userId);
  const snap = await getDoc(userRef);

  if (!snap.exists()) {
    const initial: AppUser = {
      id: userId,
      displayName: `Runner-${userId.slice(0, 5)}`,
      totalDistanceMeters: 0,
      territoriesOwned: 0,
      runsCount: 0,
    };
    await setDoc(userRef, initial);
  }
};

export const seedZonesIfNeeded = async () => {
  const snapshot = await getDocs(query(collection(db, 'zones'), limit(1)));
  if (!snapshot.empty) return;

  const zoneWrites = [];
  for (let row = 0; row < GRID_ROWS; row += 1) {
    for (let col = 0; col < GRID_COLS; col += 1) {
      const zone: Zone = {
        id: zoneToId(row, col),
        row,
        col,
        ownerId: null,
        updatedAt: Date.now(),
      };
      zoneWrites.push(setDoc(doc(db, 'zones', zone.id), zone));
    }
  }

  await Promise.all(zoneWrites);
};

export const subscribeZones = (cb: (zones: Zone[]) => void) =>
  onSnapshot(collection(db, 'zones'), (snapshot) => {
    const zones = snapshot.docs.map((d) => d.data() as Zone);
    cb(zones);
  });

export const subscribeUser = (userId: string, cb: (user: AppUser | null) => void) =>
  onSnapshot(doc(db, 'users', userId), (snapshot) => {
    cb(snapshot.exists() ? (snapshot.data() as AppUser) : null);
  });

export const subscribeLeaderboard = (cb: (users: AppUser[]) => void) =>
  onSnapshot(query(collection(db, 'users'), orderBy('territoriesOwned', 'desc'), limit(20)), (snapshot) => {
    cb(snapshot.docs.map((d) => d.data() as AppUser));
  });

export const saveRunAndCaptureZones = async (run: Run) => {
  const uniqueZones = Array.from(new Set(run.capturedZoneIds));
  const runRef = doc(collection(db, 'runs'));

  await runTransaction(db, async (tx) => {
    tx.set(runRef, { ...run, id: runRef.id });

    const currentUserRef = doc(db, 'users', run.userId);
    const currentUserSnap = await tx.get(currentUserRef);
    if (!currentUserSnap.exists()) throw new Error('Current user not found');

    const currentUser = currentUserSnap.data() as AppUser;
    let captureDelta = 0;

    for (const zoneId of uniqueZones) {
      const zoneRef = doc(db, 'zones', zoneId);
      const zoneSnap = await tx.get(zoneRef);
      if (!zoneSnap.exists()) continue;

      const zone = zoneSnap.data() as Zone;
      if (zone.ownerId === run.userId) continue;

      if (zone.ownerId) {
        const prevOwnerRef = doc(db, 'users', zone.ownerId);
        const prevOwnerSnap = await tx.get(prevOwnerRef);
        if (prevOwnerSnap.exists()) {
          const prevOwner = prevOwnerSnap.data() as AppUser;
          tx.update(prevOwnerRef, {
            territoriesOwned: Math.max(0, prevOwner.territoriesOwned - 1),
          });
        }
      }

      tx.update(zoneRef, { ownerId: run.userId, updatedAt: Date.now() });
      captureDelta += 1;
    }

    tx.update(currentUserRef, {
      totalDistanceMeters: currentUser.totalDistanceMeters + run.distanceMeters,
      runsCount: currentUser.runsCount + 1,
      territoriesOwned: currentUser.territoriesOwned + captureDelta,
    });
  });
};

export const getContestedZonesByUser = async (userId: string) => {
  const snapshot = await getDocs(query(collection(db, 'zones'), where('ownerId', '==', userId)));
  return snapshot.docs.length;
};

export const gridMeta = {
  rows: GRID_ROWS,
  cols: GRID_COLS,
  step: ZONE_STEP,
  origin: GRID_ORIGIN,
};
