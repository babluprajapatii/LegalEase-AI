import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const REPO_ROOT = process.cwd();
const requireFromHere = createRequire(path.join(REPO_ROOT, 'package.json'));
const emulatorNodeModules = process.env.EMULATOR_NODE_MODULES;
const resolvePkg = (pkg: string) =>
  emulatorNodeModules ? requireFromHere(path.join(emulatorNodeModules, pkg)) : requireFromHere(pkg);

const {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} = resolvePkg('@firebase/rules-unit-testing') as {
  initializeTestEnvironment: (config: {
    projectId: string;
    firestore?: { host: string; port: number; rules: string };
    storage?: { host: string; port: number; rules: string };
  }) => Promise<TestEnvironmentLike>;
  assertSucceeds: <T>(pr: Promise<T>) => Promise<T>;
  assertFails: <T>(pr: Promise<T>) => Promise<T>;
};

const {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
} = resolvePkg('firebase/firestore') as {
  doc: (db: unknown, pathStr: string, ...segments: string[]) => unknown;
  getDoc: (ref: unknown) => Promise<unknown>;
  setDoc: (ref: unknown, data: Record<string, unknown>) => Promise<void>;
  updateDoc: (ref: unknown, data: Record<string, unknown>) => Promise<void>;
  deleteDoc: (ref: unknown) => Promise<void>;
};

const {
  ref: storageRef,
  uploadBytes,
  getBytes,
  deleteObject,
} = resolvePkg('firebase/storage') as {
  ref: (storage: unknown, pathStr: string) => unknown;
  uploadBytes: (
    r: unknown,
    data: Uint8Array,
    metadata?: { contentType?: string },
  ) => Promise<unknown>;
  getBytes: (r: unknown) => Promise<ArrayBuffer>;
  deleteObject: (r: unknown) => Promise<void>;
};

interface TestEnvironmentLike {
  authenticatedContext: (uid: string, tokenOptions?: Record<string, unknown>) => {
    firestore: () => unknown;
    storage: () => unknown;
  };
  unauthenticatedContext: () => {
    firestore: () => unknown;
    storage: () => unknown;
  };
  withSecurityRulesDisabled: (
    cb: (context: { firestore: () => unknown; storage: () => unknown }) => Promise<void>,
  ) => Promise<void>;
  clearFirestore: () => Promise<void>;
  cleanup: () => Promise<void>;
}

const PROJECT_ID = 'demo-legalease-ai';
const FIRESTORE_RULES_PATH = path.join(REPO_ROOT, 'firestore.rules');
const STORAGE_RULES_PATH = path.join(REPO_ROOT, 'storage.rules');

const OWNER_UID = 'demo_user_alice';
const OTHER_UID = 'demo_user_bob';
const DOC_ID = 'doc_demo_001';
const ANALYSIS_ID = 'an_demo_001';
const QA_ID = 'qa_demo_001';
const CMP_ID = 'cmp_demo_001';
const STORAGE_PATH = `users/${OWNER_UID}/documents/${DOC_ID}/original`;

let testEnv: TestEnvironmentLike;

test.before(async () => {
  // Enforce strict isolation: refuse any non-demo project ID or missing emulator env.
  assert.ok(PROJECT_ID.startsWith('demo-'), 'Project ID must start with demo-');
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
  assert.equal(process.env.FIREBASE_STORAGE_EMULATOR_HOST, '127.0.0.1:9199');

  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      host: '127.0.0.1',
      port: 8080,
      rules: fs.readFileSync(FIRESTORE_RULES_PATH, 'utf-8'),
    },
    storage: {
      host: '127.0.0.1',
      port: 9199,
      rules: fs.readFileSync(STORAGE_RULES_PATH, 'utf-8'),
    },
  });
});

test.beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users', OWNER_UID), { uid: OWNER_UID, email: 'alice@demo.local' });
    await setDoc(doc(db, 'users', OTHER_UID), { uid: OTHER_UID, email: 'bob@demo.local' });
    await setDoc(doc(db, 'documents', DOC_ID), {
      id: DOC_ID,
      userId: OWNER_UID,
      filename: 'synthetic-lease.pdf',
    });
    await setDoc(doc(db, 'documents', DOC_ID, 'text_chunks', 'chunk_0000'), {
      userId: OWNER_UID,
      documentId: DOC_ID,
      chunkIndex: 0,
      algorithm: 'aes-256-gcm',
      keyId: 'v1',
      iv: 'synthetic-iv',
      authTag: 'synthetic-tag',
      ciphertext: 'synthetic-ciphertext',
    });
    await setDoc(doc(db, 'analyses', ANALYSIS_ID), {
      id: ANALYSIS_ID,
      documentId: DOC_ID,
      userId: OWNER_UID,
      summary: 'Synthetic analysis',
    });
    await setDoc(doc(db, 'qa_sessions', QA_ID), {
      id: QA_ID,
      documentId: DOC_ID,
      userId: OWNER_UID,
      question: 'Synthetic question?',
    });
    await setDoc(doc(db, 'comparisons', CMP_ID), {
      id: CMP_ID,
      userId: OWNER_UID,
      documentId1: DOC_ID,
      documentId2: 'doc_demo_002',
    });
    await uploadBytes(
      storageRef(ctx.storage(), STORAGE_PATH),
      new TextEncoder().encode('%PDF-1.4 synthetic'),
      { contentType: 'application/pdf' },
    );
  });
});

test.after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

test('Active rules — Firestore: rejects unauthenticated read/write/delete on all collections', async () => {
  const db = testEnv.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(db, 'users', OWNER_UID)));
  await assertFails(getDoc(doc(db, 'documents', DOC_ID)));
  await assertFails(getDoc(doc(db, 'analyses', ANALYSIS_ID)));
  await assertFails(getDoc(doc(db, 'qa_sessions', QA_ID)));
  await assertFails(getDoc(doc(db, 'comparisons', CMP_ID)));
  await assertFails(setDoc(doc(db, 'documents', 'unauth_doc'), { userId: OWNER_UID }));
  await assertFails(setDoc(doc(db, 'users', 'unauth_user'), { uid: 'unauth_user' }));
  await assertFails(deleteDoc(doc(db, 'documents', DOC_ID)));
});

test('Active rules — Firestore: allows owner read and blocks cross-user read on all collections', async () => {
  const aliceDb = testEnv.authenticatedContext(OWNER_UID).firestore();
  const bobDb = testEnv.authenticatedContext(OTHER_UID).firestore();

  await assertSucceeds(getDoc(doc(aliceDb, 'users', OWNER_UID)));
  await assertSucceeds(getDoc(doc(aliceDb, 'documents', DOC_ID)));
  await assertSucceeds(getDoc(doc(aliceDb, 'analyses', ANALYSIS_ID)));
  await assertSucceeds(getDoc(doc(aliceDb, 'qa_sessions', QA_ID)));
  await assertSucceeds(getDoc(doc(aliceDb, 'comparisons', CMP_ID)));

  await assertFails(getDoc(doc(bobDb, 'users', OWNER_UID)));
  await assertFails(getDoc(doc(bobDb, 'documents', DOC_ID)));
  await assertFails(getDoc(doc(bobDb, 'analyses', ANALYSIS_ID)));
  await assertFails(getDoc(doc(bobDb, 'qa_sessions', QA_ID)));
  await assertFails(getDoc(doc(bobDb, 'comparisons', CMP_ID)));
  await assertFails(getDoc(doc(aliceDb, 'unknown_collection', 'x')));
});

test('Active rules — Firestore: blocks all direct client writes on documents, analyses, qa_sessions, and comparisons', async () => {
  const aliceDb = testEnv.authenticatedContext(OWNER_UID).firestore();
  const bobDb = testEnv.authenticatedContext(OTHER_UID).firestore();

  for (const [col, id] of [
    ['documents', DOC_ID],
    ['analyses', ANALYSIS_ID],
    ['qa_sessions', QA_ID],
    ['comparisons', CMP_ID],
  ] as const) {
    await assertFails(setDoc(doc(aliceDb, col, 'new_id'), { userId: OWNER_UID }));
    await assertFails(updateDoc(doc(aliceDb, col, id), { tampered: true }));
    await assertFails(deleteDoc(doc(aliceDb, col, id)));
    await assertFails(updateDoc(doc(bobDb, col, id), { tampered: true }));
    await assertFails(deleteDoc(doc(bobDb, col, id)));
  }
});

test('Active rules — Firestore: denies all direct client access to encrypted text_chunks', async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const aliceDb = testEnv.authenticatedContext(OWNER_UID).firestore();
  const bobDb = testEnv.authenticatedContext(OTHER_UID).firestore();

  const chunkRef = (db: unknown) => doc(db, 'documents', DOC_ID, 'text_chunks', 'chunk_0000');

  // Unauthenticated denied
  await assertFails(getDoc(chunkRef(unauthDb)));
  await assertFails(setDoc(chunkRef(unauthDb), { ciphertext: 'tampered' }));
  await assertFails(deleteDoc(chunkRef(unauthDb)));

  // Document owner denied (encrypted chunks are backend Admin SDK only)
  await assertFails(getDoc(chunkRef(aliceDb)));
  await assertFails(setDoc(doc(aliceDb, 'documents', DOC_ID, 'text_chunks', 'chunk_9999'), { userId: OWNER_UID }));
  await assertFails(updateDoc(chunkRef(aliceDb), { ciphertext: 'tampered' }));
  await assertFails(deleteDoc(chunkRef(aliceDb)));

  // Cross-user denied
  await assertFails(getDoc(chunkRef(bobDb)));
  await assertFails(setDoc(chunkRef(bobDb), { userId: OTHER_UID }));
  await assertFails(deleteDoc(chunkRef(bobDb)));
});

test('Active rules — Firestore: blocks all direct client user profile writes and deletes', async () => {
  const aliceDb = testEnv.authenticatedContext(OWNER_UID).firestore();
  const bobDb = testEnv.authenticatedContext(OTHER_UID).firestore();

  await assertFails(updateDoc(doc(bobDb, 'users', OWNER_UID), { email: 'evil@demo.local' }));
  await assertFails(deleteDoc(doc(aliceDb, 'users', OWNER_UID)));
  await assertFails(
    setDoc(doc(aliceDb, 'users', 'new_profile'), { uid: 'new_profile', role: 'admin' }),
  );
  await assertFails(
    updateDoc(doc(aliceDb, 'users', OWNER_UID), { arbitraryField: 'injected', role: 'admin' }),
  );
});

test('Active rules — Storage: enforces auth, ownership, and blocks all direct client uploads and deletes', async () => {
  const unauthStorage = testEnv.unauthenticatedContext().storage();
  const aliceStorage = testEnv.authenticatedContext(OWNER_UID).storage();
  const bobStorage = testEnv.authenticatedContext(OTHER_UID).storage();
  const pdfBytes = new TextEncoder().encode('%PDF-1.4 demo upload');

  // Unauthenticated access denied
  await assertFails(getBytes(storageRef(unauthStorage, STORAGE_PATH)));
  await assertFails(
    uploadBytes(storageRef(unauthStorage, STORAGE_PATH), pdfBytes, {
      contentType: 'application/pdf',
    }),
  );
  await assertFails(deleteObject(storageRef(unauthStorage, STORAGE_PATH)));

  // Owner read allowed; cross-user read/write/delete denied
  await assertSucceeds(getBytes(storageRef(aliceStorage, STORAGE_PATH)));
  await assertFails(getBytes(storageRef(bobStorage, STORAGE_PATH)));
  await assertFails(
    uploadBytes(storageRef(bobStorage, STORAGE_PATH), pdfBytes, {
      contentType: 'application/pdf',
    }),
  );
  await assertFails(deleteObject(storageRef(bobStorage, STORAGE_PATH)));

  // Invalid content type always denied
  await assertFails(
    uploadBytes(
      storageRef(aliceStorage, `users/${OWNER_UID}/documents/${DOC_ID}/evil.exe`),
      pdfBytes,
      { contentType: 'application/x-msdownload' },
    ),
  );

  // Default path outside user scope always denied
  await assertFails(
    uploadBytes(storageRef(aliceStorage, 'shared/public.pdf'), pdfBytes, {
      contentType: 'application/pdf',
    }),
  );

  await assertFails(
    uploadBytes(
      storageRef(aliceStorage, `users/${OWNER_UID}/documents/${DOC_ID}/client-write.pdf`),
      pdfBytes,
      { contentType: 'application/pdf' },
    ),
  );
  await assertFails(deleteObject(storageRef(aliceStorage, STORAGE_PATH)));
});

test('Active rules — Backend Admin SDK: full CRUD compatibility works under emulator rules', async () => {
  const adminAppModule = requireFromHere('firebase-admin/app') as {
    initializeApp: (opts: Record<string, unknown>, name: string) => unknown;
    deleteApp: (app: unknown) => Promise<void>;
  };
  const adminFsModule = requireFromHere('firebase-admin/firestore') as {
    getFirestore: (app: unknown) => {
      collection: (name: string) => {
        doc: (id: string) => {
          set: (data: Record<string, unknown>, opts?: { merge?: boolean }) => Promise<void>;
          get: () => Promise<{ exists: boolean; data: () => Record<string, unknown> | undefined }>;
          delete: () => Promise<void>;
        };
      };
    };
  };
  const adminStorageModule = requireFromHere('firebase-admin/storage') as {
    getStorage: (app: unknown) => {
      bucket: (name: string) => {
        file: (name: string) => {
          save: (data: Buffer, opts?: Record<string, unknown>) => Promise<void>;
          download: () => Promise<[Buffer]>;
          delete: (opts?: Record<string, unknown>) => Promise<void>;
        };
      };
    };
  };

  const app = adminAppModule.initializeApp(
    {
      projectId: PROJECT_ID,
      storageBucket: `${PROJECT_ID}.appspot.com`,
    },
    `admin-emulator-check-active`,
  );

  try {
    const db = adminFsModule.getFirestore(app);
    const userRef = db.collection('users').doc(OWNER_UID);
    await userRef.set({ uid: OWNER_UID, email: 'alice@demo.local', syncedBy: 'admin' }, { merge: true });
    const userSnap = await userRef.get();
    assert.equal(userSnap.exists, true);
    assert.equal(userSnap.data()?.syncedBy, 'admin');

    const docRef = db.collection('documents').doc('admin_doc_001');
    await docRef.set({ id: 'admin_doc_001', userId: OWNER_UID, filename: 'admin.pdf' });
    assert.equal((await docRef.get()).exists, true);

    const chunkRef = db.collection('documents').doc('admin_doc_001').collection('text_chunks').doc('chunk_0000');
    await chunkRef.set({
      userId: OWNER_UID,
      documentId: 'admin_doc_001',
      chunkIndex: 0,
      algorithm: 'aes-256-gcm',
      keyId: 'v1',
      iv: 'admin-iv',
      authTag: 'admin-tag',
      ciphertext: 'admin-ciphertext',
    });
    assert.equal((await chunkRef.get()).exists, true);
    await chunkRef.delete();
    assert.equal((await chunkRef.get()).exists, false);

    await docRef.delete();
    assert.equal((await docRef.get()).exists, false);

    const bucket = adminStorageModule.getStorage(app).bucket(`${PROJECT_ID}.appspot.com`);
    const file = bucket.file(`users/${OWNER_UID}/documents/admin_doc_001/original`);
    await file.save(Buffer.from('%PDF-1.4 admin upload'), { contentType: 'application/pdf' });
    const [downloaded] = await file.download();
    assert.ok(downloaded.toString('utf-8').includes('admin upload'));
    await file.delete({ ignoreNotFound: true });
  } finally {
    await adminAppModule.deleteApp(app);
  }
});
