// Хмарне збереження рецептів: Firebase Auth (пошта + пароль) + Firestore.
// Кожен користувач бачить лише власні рецепти: users/{uid}/recipes/{id} (див. firestore.rules).
// Підключається як <script type="module">, ПІСЛЯ storage.js і firebase-config.js.
const V = '11.0.2';
const CDN = `https://www.gstatic.com/firebasejs/${V}`;
const FIELDS = ['id', 'title', 'category', 'ingredients', 'steps', 'photo', 'sticker', 'createdAt', 'updatedAt', 'layout'];
const MAX_PHOTO = 800000; // символів dataURL; ліміт документа Firestore — 1 МіБ

const listeners = new Set();
const state = { user: null, syncing: false, error: null };
function emit() {
  listeners.forEach(cb => { try { cb(state); } catch (e) { console.error(e); } });
  window.dispatchEvent(new CustomEvent('cloud:auth', { detail: state }));
}

// Зрозумілі повідомлення про помилки
const MSG = {
  'auth/invalid-email': 'Невірний формат пошти.',
  'auth/missing-password': 'Введи пароль.',
  'auth/weak-password': 'Пароль занадто простий: мінімум 6 символів.',
  'auth/email-already-in-use': 'Ця пошта вже зареєстрована. Спробуй увійти.',
  'auth/invalid-credential': 'Невірна пошта або пароль.',
  'auth/wrong-password': 'Невірний пароль.',
  'auth/user-not-found': 'Користувача з такою поштою не знайдено.',
  'auth/too-many-requests': 'Забагато спроб. Зачекай кілька хвилин.',
  'auth/network-request-failed': 'Немає зʼєднання з інтернетом.',
  'auth/requires-recent-login': 'З міркувань безпеки увійди ще раз і повтори дію.',
  'auth/unauthorized-domain': 'Цей сайт не додано до дозволених доменів у Firebase.',
  'permission-denied': 'Немає доступу. Підтвердь пошту і увійди знову.'
};
function fail(e) {
  const err = new Error(MSG[e && e.code] || (e && e.message) || 'Невідома помилка');
  err.code = e && e.code;
  throw err;
}
const reqUser = () => { if (!state.user) throw new Error('Спершу увійди в акаунт.'); };

// Зменшує фото, якщо воно не влазить у документ
function shrink(dataUrl) {
  if (!dataUrl || dataUrl.length <= MAX_PHOTO) return Promise.resolve(dataUrl);
  return new Promise(res => {
    const img = new Image();
    img.onload = () => {
      let side = 1000, q = 0.75, out = dataUrl;
      while (side >= 400) {
        const k = Math.min(1, side / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        out = c.toDataURL('image/jpeg', q);
        if (out.length <= MAX_PHOTO) break;
        side -= 150; q = Math.max(0.5, q - 0.08);
      }
      res(out.length <= MAX_PHOTO ? out : null);
    };
    img.onerror = () => res(null);
    img.src = dataUrl;
  });
}
const BLOCKS = ['photo', 'header', 'stickers', 'ingredients', 'steps'];
// Розкладка блоків сторінки: лише відомі блоки й поля x, y, w, h (числа), hidden (boolean)
function cleanLayout(l) {
  if (!l || typeof l !== 'object' || !l.blocks || typeof l.blocks !== 'object') return null;
  const blocks = {};
  for (const k of BLOCKS) {
    const b = l.blocks[k];
    if (!b || typeof b !== 'object') continue;
    const n = v => Math.max(0, Math.min(500, Math.round(Number(v) || 0)));
    blocks[k] = { x: n(b.x), y: n(b.y), w: Math.max(1, n(b.w)), h: Math.max(1, n(b.h)), hidden: !!b.hidden };
  }
  return Object.keys(blocks).length ? { blocks } : null;
}
const pick = o => {
  const r = {};
  FIELDS.forEach(k => { if (o[k] !== undefined) r[k] = o[k]; });
  r.layout = cleanLayout(o.layout);
  return r;
};

async function start() {
  const cfg = window.FIREBASE_CONFIG;
  if (!cfg || !cfg.apiKey) { window.Cloud = { available: false }; RecipeDB.markReady(); return; }

  const [{ initializeApp }, A, F] = await Promise.all([
    import(`${CDN}/firebase-app.js`), import(`${CDN}/firebase-auth.js`), import(`${CDN}/firebase-firestore.js`)
  ]);
  const app = initializeApp(cfg);
  const auth = A.getAuth(app);
  auth.languageCode = 'uk';
  // Офлайн-кеш: рецепти доступні без інтернету й синхронізуються, коли мережа зʼявиться
  let db;
  try {
    db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  } catch (e) { db = F.getFirestore(app); }

  const col = () => F.collection(db, 'users', state.user.uid, 'recipes');
  let unsub = null;

  // Бекенд для RecipeDB. Запис не чекає сервера: зберігається в кеш миттєво і синхронізується у фоні.
  const backend = {
    async getAll() {
      const snap = await F.getDocs(col());
      return snap.docs.map(d => d.data()).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    },
    async get(id) { const d = await F.getDoc(F.doc(col(), id)); return d.exists() ? d.data() : undefined; },
    async save(recipe) {
      const o = RecipeDB.normalize(recipe);
      o.photo = await shrink(o.photo);
      F.setDoc(F.doc(col(), o.id), pick(o)).catch(onWriteError);
      return o;
    },
    async remove(id) { F.deleteDoc(F.doc(col(), id)).catch(onWriteError); },
    async count() { return (await F.getDocs(col())).size; },
    async saveMany(items) {
      for (let i = 0; i < items.length; i += 20) {           // пачками, щоб не впертися в ліміт 10 МБ на запит
        const batch = F.writeBatch(db);
        for (const r of items.slice(i, i + 20)) {
          const o = Object.assign({}, r, { photo: await shrink(r.photo) });
          batch.set(F.doc(col(), o.id), pick(o));
        }
        batch.commit().catch(onWriteError);
      }
    }
  };
  function onWriteError(e) {
    console.error(e);
    state.error = (MSG[e.code] || 'Не вдалося зберегти в хмару: ') + (MSG[e.code] ? '' : e.message);
    emit();
  }

  function attach() {
    if (unsub) { unsub(); unsub = null; }
    const verified = state.user && state.user.verified;
    RecipeDB.useBackend(verified ? backend : null);
    if (!verified) return;
    // Живе оновлення: зміни з іншого пристрою зʼявляються одразу
    let first = true;
    unsub = F.onSnapshot(col(), { includeMetadataChanges: true }, snap => {
      const syncing = snap.metadata.hasPendingWrites;
      if (syncing !== state.syncing) { state.syncing = syncing; emit(); }
      if (first) { first = false; return; }
      if (!snap.metadata.hasPendingWrites && snap.docChanges().length) {
        window.dispatchEvent(new CustomEvent('recipedb:change', { detail: { cloud: true, remote: true } }));
      }
    }, e => onWriteError(e));
  }

  A.onAuthStateChanged(auth, u => {
    state.user = u ? { uid: u.uid, email: u.email, verified: u.emailVerified } : null;
    state.error = null;
    attach();
    emit();
  });

  window.Cloud = {
    available: true,
    get state() { return state; },
    onChange(cb) { listeners.add(cb); cb(state); return () => listeners.delete(cb); },

    async signUp(email, password) {
      try {
        const { user } = await A.createUserWithEmailAndPassword(auth, email.trim(), password);
        await A.sendEmailVerification(user);
      } catch (e) { fail(e); }
    },
    async signIn(email, password) {
      try { await A.signInWithEmailAndPassword(auth, email.trim(), password); } catch (e) { fail(e); }
    },
    async signOut() { await A.signOut(auth); },
    async resetPassword(email) {
      try { await A.sendPasswordResetEmail(auth, email.trim()); } catch (e) { fail(e); }
    },
    async resendVerification() {
      reqUser();
      try { await A.sendEmailVerification(auth.currentUser); } catch (e) { fail(e); }
    },
    // Після кліку по посиланню в листі: оновлює статус, повертає true, якщо пошту підтверджено
    async checkVerified() {
      reqUser();
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);          // новий токен з email_verified=true для правил доступу
      state.user.verified = auth.currentUser.emailVerified;
      attach(); emit();
      return state.user.verified;
    },
    async changePassword(oldPassword, newPassword) {
      reqUser();
      try {
        const u = auth.currentUser;
        await A.reauthenticateWithCredential(u, A.EmailAuthProvider.credential(u.email, oldPassword));
        await A.updatePassword(u, newPassword);
      } catch (e) { fail(e); }
    },
    // Видаляє всі рецепти з хмари і сам акаунт (локальні рецепти пристрою не чіпає)
    async deleteAccount(password) {
      reqUser();
      try {
        const u = auth.currentUser;
        await A.reauthenticateWithCredential(u, A.EmailAuthProvider.credential(u.email, password));
        if (state.user.verified) {
          const snap = await F.getDocs(col());
          for (let i = 0; i < snap.docs.length; i += 400) {
            const b = F.writeBatch(db);
            snap.docs.slice(i, i + 400).forEach(d => b.delete(d.ref));
            await b.commit();
          }
        }
        if (unsub) { unsub(); unsub = null; }
        await A.deleteUser(u);
      } catch (e) { fail(e); }
    },
    // Скільки рецептів лежить локально на цьому пристрої (поза акаунтом)
    localCount() { return RecipeDB.local.count(); },
    // Переносить локальні рецепти пристрою в акаунт (за id: однакові не дублюються)
    async uploadLocal() {
      reqUser();
      if (!state.user.verified) throw new Error('Спершу підтвердь пошту.');
      const list = await RecipeDB.local.getAll();
      await backend.saveMany(list);
      window.dispatchEvent(new CustomEvent('recipedb:change', { detail: { cloud: true } }));
      return list.length;
    }
  };
  emit();
}

start().catch(e => {
  console.error('Хмара недоступна:', e);
  window.Cloud = { available: false, error: 'Немає зʼєднання з сервером входу. Книга працює локально.' };
  RecipeDB.markReady();
  window.dispatchEvent(new CustomEvent('cloud:auth', { detail: null }));
});
