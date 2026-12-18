(function () {
  'use strict';

  var DB_NAME = 'recipe-book';
  var STORE = 'recipes';
  var dbPromise = null;

  function reqP(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('IndexedDB недоступна')); return; }
      var r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = function () {
        var db = r.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'id' });
        }
      };
      r.onsuccess = function () { resolve(r.result); };
      r.onerror = function () { reject(r.error); };
      r.onblocked = function () { reject(new Error('Відкриття бази заблоковано')); };
    }).catch(function (e) { dbPromise = null; throw e; });
    return dbPromise;
  }

  // Виконує операцію в транзакції; для запису чекає oncomplete.
  // Запасне сховище в пам'яті, якщо IndexedDB заборонена (дані живуть до перезавантаження).
  var mem = null;
  function memStore() {
    if (!mem) {
      var m = new Map();
      mem = {
        getAll: function () { return Array.from(m.values()); },
        get: function (id) { return m.get(id); },
        put: function (o) { m.set(o.id, o); },
        delete: function (id) { m.delete(id); },
        count: function () { return m.size; }
      };
      window.RecipeDB && (window.RecipeDB.memoryOnly = true);
      console.warn('IndexedDB недоступна — рецепти зберігаються лише до перезавантаження сторінки');
    }
    return mem;
  }

  function tx(mode, fn) {
    if (mem) return Promise.resolve().then(function () { return fn(mem); });
    return openDB().catch(function () { return null; }).then(function (db) {
      if (!db) return fn(memStore());
      return new Promise(function (resolve, reject) {
        var t = db.transaction(STORE, mode);
        var result;
        try { result = fn(t.objectStore(STORE)); } catch (e) { reject(e); return; }
        t.oncomplete = function () {
          if (result && typeof result.result !== 'undefined' && 'readyState' in result) resolve(result.result);
          else resolve(result);
        };
        t.onerror = function () { reject(t.error); };
        t.onabort = function () { reject(t.error || new Error('Транзакцію скасовано')); };
      });
    });
  }

  function uuid() {
    if (window.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  var CATEGORIES = ['Перші страви', 'Другі страви', 'Салати', 'Закуски', 'Випічка', 'Десерти', 'Напої', 'Соуси', 'Інше'];
  var STICKERS = ['red', 'yellow', 'green', 'blue', 'purple'];

  function normalize(r) {
    var now = Date.now();
    var o = {};
    for (var k in r) if (Object.prototype.hasOwnProperty.call(r, k)) o[k] = r[k];
    if (!o.id) o.id = uuid();
    if (!o.createdAt) o.createdAt = now;
    o.updatedAt = now;
    o.title = o.title || '';
    o.category = o.category || 'Інше';
    o.ingredients = Array.isArray(o.ingredients) ? o.ingredients : [];
    o.steps = o.steps || '';
    o.photo = o.photo || null;
    o.sticker = STICKERS.indexOf(o.sticker) >= 0 ? o.sticker : null;
    return o;
  }

  function init() { return openDB().then(function () {}, function () { memStore(); }); }

  function getAll() {
    return tx('readonly', function (s) { return s.getAll(); }).then(function (list) {
      return list.sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
    });
  }

  function get(id) { return tx('readonly', function (s) { return s.get(id); }); }

  function save(recipe) {
    return Promise.resolve().then(function () {
      if (!recipe || typeof recipe !== 'object') throw new Error('Некоректний рецепт');
      var o = normalize(recipe);
      return tx('readwrite', function (s) { s.put(o); }).then(function () { return o; });
    });
  }

  function remove(id) { return tx('readwrite', function (s) { s.delete(id); }).then(function () {}); }

  function count() { return tx('readonly', function (s) { return s.count(); }); }

  function compressImage(file, maxSide, quality) {
    maxSide = maxSide || 1200;
    quality = quality || 0.8;
    return new Promise(function (resolve, reject) {
      if (!file) { reject(new Error('Немає файлу')); return; }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          var w = img.naturalWidth, h = img.naturalHeight;
          var scale = Math.min(1, maxSide / Math.max(w, h));
          var cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
          var c = document.createElement('canvas');
          c.width = cw; c.height = ch;
          var ctx = c.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, cw, ch);
          ctx.drawImage(img, 0, 0, cw, ch);
          var data = c.toDataURL('image/jpeg', quality);
          URL.revokeObjectURL(url);
          resolve(data);
        } catch (e) { URL.revokeObjectURL(url); reject(e); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Не вдалося прочитати зображення')); };
      img.src = url;
    });
  }

  function exportJSON() {
    return getAll().then(function (list) {
      return JSON.stringify({ app: 'recipe-book', version: 1, recipes: list });
    });
  }

  function importJSON(text) {
    return Promise.resolve().then(function () {
      var data = JSON.parse(text);
      var list = Array.isArray(data) ? data : data && data.recipes;
      if (!Array.isArray(list)) throw new Error('Невірний формат файлу');
      var now = Date.now();
      var items = list.filter(function (r) { return r && typeof r === 'object'; }).map(function (r) {
        var o = normalize(r);
        o.createdAt = r.createdAt || now;
        o.updatedAt = r.updatedAt || now;
        return o;
      });
      return tx('readwrite', function (s) { items.forEach(function (o) { s.put(o); }); })
        .then(function () { return items.length; });
    });
  }

  // ===== Перемикання між локальною базою і хмарою (Firebase) =====
  // cloud.js викликає RecipeDB.useBackend(backend) після входу і useBackend(null) після виходу.
  var local = { getAll: getAll, get: get, save: save, remove: remove, count: count };
  var cloud = null;
  function route(name) {
    return function () { var b = cloud || local; return b[name].apply(null, arguments); };
  }
  var readyResolve;
  var ready = new Promise(function (r) { readyResolve = r; });
  // Якщо хмарний модуль не завантажився (немає інтернету/налаштувань) — працюємо локально.
  setTimeout(function () { readyResolve(); }, 4000);

  function exportAny() {
    return route('getAll')().then(function (list) {
      return JSON.stringify({ app: 'recipe-book', version: 1, recipes: list });
    });
  }
  function importAny(text) {
    if (!cloud) return importJSON(text);
    return Promise.resolve().then(function () {
      var data = JSON.parse(text);
      var list = Array.isArray(data) ? data : data && data.recipes;
      if (!Array.isArray(list)) throw new Error('Невірний формат файлу');
      var items = list.filter(function (r) { return r && typeof r === 'object'; }).map(normalize);
      return cloud.saveMany(items).then(function () { return items.length; });
    });
  }

  window.RecipeDB = {
    init: init, getAll: route('getAll'), get: route('get'), save: route('save'),
    remove: route('remove'), count: route('count'),
    compressImage: compressImage, exportJSON: exportAny, importJSON: importAny,
    CATEGORIES: CATEGORIES, STICKERS: STICKERS,
    normalize: normalize,
    local: local,                       // завжди локальна база пристрою (для перенесення в акаунт)
    ready: ready,                       // проміс: вирішено, хмара чи локально
    markReady: function () { readyResolve(); },
    get isCloud() { return !!cloud; },
    useBackend: function (b) {
      cloud = b || null;
      readyResolve();
      window.dispatchEvent(new CustomEvent('recipedb:change', { detail: { cloud: !!cloud } }));
    }
  };
})();
