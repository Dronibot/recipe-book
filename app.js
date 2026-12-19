/* Книга рецептів — логіка інтерфейсу. Залежить від RecipeDB (storage.js) */
(function () {
  'use strict';

  const STICKER_NAMES = { red: 'Червоний', yellow: 'Жовтий', green: 'Зелений', blue: 'Синій', purple: 'Фіолетовий' };
  const $ = (id) => document.getElementById(id);
  const mq = window.matchMedia('(max-width: 799px)');

  let all = [];        // усі рецепти
  let pages = [];      // поточний набір сторінок (рецепти + службові)
  let cur = 0;         // індекс першої видимої сторінки
  let editing = null;  // рецепт, що редагується (null = новий)
  let formPhoto = null;
  let formSticker = null;

  // ---------- Налаштування ----------
  const SETTINGS_KEY = 'recipe-book-settings';
  const BG_PRESETS = {
    ochre:     { name: 'Вохра',          a: '#8a4a0c', b: '#6b3a12', glow: '255, 196, 120' },
    caramel:   { name: 'Карамель',       a: '#9a6414', b: '#7a4a1a', glow: '255, 214, 140' },
    chocolate: { name: 'Шоколад',        a: '#5e3418', b: '#432410', glow: '230, 160, 100' },
    nut:       { name: 'Горіх',          a: '#7c5a3a', b: '#5c4129', glow: '240, 200, 150' },
    dark:      { name: 'Темний шоколад', a: '#3b2316', b: '#261408', glow: '200, 130, 80' }
  };
  const FONTS_BODY = {
    georgia:   { name: 'Georgia',    css: 'Georgia, "Times New Roman", serif' },
    palatino:  { name: 'Palatino',   css: '"Palatino Linotype", "Book Antiqua", Palatino, serif' },
    cambria:   { name: 'Cambria',    css: 'Cambria, "Hoefler Text", Georgia, serif' },
    garamond:  { name: 'Garamond',   css: 'Garamond, "EB Garamond", "Apple Garamond", "Times New Roman", serif' },
    constantia:{ name: 'Constantia', css: 'Constantia, "Lucida Bright", Georgia, serif' },
    system:    { name: 'Системний',  css: 'system-ui, "Segoe UI", Roboto, sans-serif' }
  };
  const FONTS_HEAD = {
    script:   { name: 'Segoe Script', css: '"Segoe Script", "Bradley Hand", "Brush Script MT", cursive' },
    print:    { name: 'Segoe Print',  css: '"Segoe Print", "Bradley Hand", "Chalkboard SE", cursive' },
    gabriola: { name: 'Gabriola',     css: 'Gabriola, "Snell Roundhand", "Apple Chancery", "Brush Script MT", cursive' },
    georgia:  { name: 'Georgia',      css: 'Georgia, "Times New Roman", serif' },
    palatino: { name: 'Palatino',     css: '"Palatino Linotype", "Book Antiqua", Palatino, serif' },
    system:   { name: 'Системний',    css: 'system-ui, "Segoe UI", Roboto, sans-serif' }
  };
  const DEFAULTS = { bg: 'ochre', fs: 100, fb: 'georgia', fh: 'script', hs: 100, age: 50, mode: 'auto', flip: true, photos: true, sort: 'date', cat: '',
    ratio: 'fill', bw: 100, bh: 680, pad: 30, tpl: null, v: 2 };
  const RATIOS = { a5: 1.41, square: 1, wide: 0.75 }; // висота / ширина сторінки
  let settings = Object.assign({}, DEFAULTS);

  function loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem(SETTINGS_KEY));
      if (s && typeof s === 'object') settings = Object.assign({}, DEFAULTS, s);
      const num = (v, lo, hi, d) => { v = Math.round(Number(v)); return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
      settings.bw = num(settings.bw, 60, 100, 100); settings.bh = num(settings.bh, 400, 1100, 680); settings.pad = num(settings.pad, 10, 50, 30);
      // Перехід на v2: за замовчуванням книга заповнює екран
      if (!s || !s.v) { settings.ratio = 'fill'; settings.bw = 100; settings.v = 2; }
      if (!RATIOS[settings.ratio] && settings.ratio !== 'free' && settings.ratio !== 'fill') settings.ratio = 'fill';
    } catch (e) { settings = Object.assign({}, DEFAULTS); }
  }
  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* сховище недоступне */ }
  }
  function applySettings() {
    const root = document.documentElement.style;
    const p = BG_PRESETS[settings.bg] || BG_PRESETS.ochre;
    root.setProperty('--bg-a', p.a); root.setProperty('--bg-b', p.b); root.setProperty('--bg-glow', p.glow);
    root.setProperty('--fs', String(settings.fs / 100));
    root.setProperty('--hs', String(settings.hs / 100));
    root.setProperty('--font-body', (FONTS_BODY[settings.fb] || FONTS_BODY.georgia).css);
    root.setProperty('--font-head', (FONTS_HEAD[settings.fh] || FONTS_HEAD.script).css);
    root.setProperty('--age', String(0.4 + settings.age / 100 * 1.2)); // 0.4 … 1.6
    document.body.classList.toggle('no-flip', !settings.flip);
    document.body.classList.toggle('no-photos', !settings.photos);
    applyBookSize();
  }

  // Розмір книги й внутрішні поля сторінки
  function applyBookSize() {
    const book = $('book'), stage = book.parentNode;
    const mobile = window.matchMedia('(max-width: 799px)').matches;
    const scs = getComputedStyle(stage);
    const availW = (stage.clientWidth - (parseFloat(scs.paddingLeft) || 0) - (parseFloat(scs.paddingRight) || 0));
    if (availW <= 0) return;
    const bw = Math.round(availW * settings.bw / 100);
    const bord = parseFloat(getComputedStyle(book).borderLeftWidth) || 0;
    // Висота: екран мінус реальна висота верхньої панелі і місце під лічильник/стрілки
    const bar = document.querySelector('.topbar');
    const maxH = Math.max(320, window.innerHeight - (bar ? bar.offsetHeight : 90) - (mobile ? 86 : 70));
    let h;
    if (settings.ratio === 'fill') h = maxH;            // на весь екран
    else if (settings.ratio === 'free' || !RATIOS[settings.ratio]) h = settings.bh;
    else h = (bw - 2 * bord) / (isSingle() ? 1 : 2) * RATIOS[settings.ratio] + 2 * bord;
    h = Math.round(Math.max(320, Math.min(h, maxH)));
    book.style.width = bw + 'px'; book.style.height = h + 'px'; book.style.minHeight = '0';
    document.documentElement.style.setProperty('--pad', (settings.pad * (mobile ? .55 : 1)).toFixed(1) + 'px');
  }
  function syncSettingsUI() {
    document.querySelectorAll('#setBg .swatch').forEach((b) => b.classList.toggle('on', b.dataset.v === settings.bg));
    $('setFs').value = settings.fs; $('fsVal').textContent = settings.fs + '%';
    $('setHs').value = settings.hs; $('hsVal').textContent = settings.hs + '%';
    document.querySelectorAll('#setFontBody .font-opt').forEach((b) => b.classList.toggle('on', b.dataset.v === settings.fb));
    document.querySelectorAll('#setFontHead .font-opt').forEach((b) => b.classList.toggle('on', b.dataset.v === settings.fh));
    $('setAge').value = settings.age; $('ageVal').textContent = settings.age + '%';
    ['setMode:mode', 'setSort:sort'].forEach((x) => {
      const [id, key] = x.split(':');
      $(id).querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === settings[key]));
    });
    $('setFlip').setAttribute('aria-checked', String(settings.flip));
    $('setPhotos').setAttribute('aria-checked', String(settings.photos));
    $('setCat').value = settings.cat || RecipeDB.CATEGORIES[0];
    $('setRatio').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === settings.ratio));
    $('setBw').value = settings.bw; $('bwVal').textContent = settings.bw + '%';
    $('setBh').value = settings.bh; $('bhVal').textContent = settings.bh + ' px';
    $('setBh').disabled = settings.ratio !== 'free'; $('rowBh').classList.toggle('dim', settings.ratio !== 'free');
    $('setPad').value = settings.pad; $('padVal').textContent = settings.pad + ' px';
    $('tplState').textContent = settings.tpl ? 'Власний шаблон розташування' : 'Типовий шаблон';
    $('btnTplReset').disabled = !settings.tpl;
  }
  function changedBook() { changed(false); if (!animating) render(); }
  function changed(relayout) { saveSettings(); applySettings(); syncSettingsUI(); if (relayout) applyFilters(); }
  let resizeT = null;
  function bindSettings() {
    const bg = $('setBg');
    Object.keys(BG_PRESETS).forEach((k) => {
      const b = el('button', 'swatch');
      b.type = 'button'; b.dataset.v = k; b.title = BG_PRESETS[k].name; b.setAttribute('aria-label', BG_PRESETS[k].name);
      b.style.background = 'linear-gradient(135deg,' + BG_PRESETS[k].a + ',' + BG_PRESETS[k].b + ')';
      b.onclick = () => { settings.bg = k; changed(false); };
      bg.appendChild(b);
    });
    RecipeDB.CATEGORIES.forEach((c) => $('setCat').appendChild(new Option(c, c)));
    [['setFontBody', FONTS_BODY, 'fb'], ['setFontHead', FONTS_HEAD, 'fh']].forEach(([id, map, key]) => {
      Object.keys(map).forEach((k) => {
        const b = el('button', 'font-opt');
        b.type = 'button'; b.dataset.v = k;
        b.appendChild(el('small', null, map[k].name));
        const sp = el('span', null, 'Смачного борщу 123');
        sp.style.fontFamily = map[k].css;
        b.appendChild(sp);
        b.onclick = () => { settings[key] = k; changed(false); };
        $(id).appendChild(b);
      });
    });
    $('setHs').addEventListener('input', (e) => { settings.hs = +e.target.value; changed(false); });
    $('setFs').addEventListener('input', (e) => { settings.fs = +e.target.value; changed(false); });
    $('setAge').addEventListener('input', (e) => { settings.age = +e.target.value; changed(false); });
    $('setMode').addEventListener('click', (e) => { const v = e.target.dataset.v; if (v) { settings.mode = v; changed(true); } });
    $('setSort').addEventListener('click', (e) => { const v = e.target.dataset.v; if (v) { settings.sort = v; changed(true); } });
    $('setRatio').addEventListener('click', (e) => { const v = e.target.dataset.v; if (v) { settings.ratio = v; changedBook(); } });
    $('setBw').addEventListener('input', (e) => { settings.bw = +e.target.value; changedBook(); });
    $('setBh').addEventListener('input', (e) => { settings.bh = +e.target.value; changedBook(); });
    $('setPad').addEventListener('input', (e) => { settings.pad = +e.target.value; changedBook(); });
    $('btnTplReset').onclick = () => { settings.tpl = null; changedBook(); };
    window.addEventListener('resize', () => {
      applyBookSize();
      clearTimeout(resizeT);
      resizeT = setTimeout(() => { if (booted && !animating && !(ed && ed.busy)) render(); }, 150);
    });
    $('setFlip').onclick = () => { settings.flip = !settings.flip; changed(false); };
    $('setPhotos').onclick = () => { settings.photos = !settings.photos; changedBook(); };
    $('setCat').addEventListener('change', (e) => { settings.cat = e.target.value; changed(false); });
    // Повноекранний режим (ховає панелі браузера/вікна)
    const fsBtn = $('btnFull');
    if (fsBtn) {
      if (!document.fullscreenEnabled) fsBtn.hidden = true;
      fsBtn.onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {});
      document.addEventListener('fullscreenchange', () => {
        fsBtn.textContent = document.fullscreenElement ? '🗗' : '⛶';
        fsBtn.title = document.fullscreenElement ? 'Вийти з повного екрана' : 'На весь екран';
        setTimeout(applyBookSize, 120);
      });
    }
    $('btnReset').onclick = () => { settings = Object.assign({}, DEFAULTS); changed(true); };
    $('btnWipe').onclick = async () => {
      const where = RecipeDB.isCloud ? 'з акаунта (і з усіх твоїх пристроїв)' : 'з цього пристрою';
      if (!confirm('Видалити ВСІ рецепти ' + where + '? Цю дію неможливо скасувати.')) return;
      for (const r of all) await RecipeDB.remove(r.id);
      await reload();
    };
    $('btnSettings').onclick = () => { syncSettingsUI(); updateWipeLabel(); $('settings').hidden = false; };
    $('setClose').onclick = () => { $('settings').hidden = true; };
    $('settings').addEventListener('mousedown', (e) => { if (e.target === $('settings')) $('settings').hidden = true; });
  }

  // Допоміжна функція створення елементів (безпечно, без innerHTML)
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // ---------- Власний випадаючий список ----------
  const valDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  let openDD = null;

  function closeDD() {
    if (!openDD) return;
    const d = openDD; openDD = null;
    d.panel.classList.remove('open');
    d.wrap.classList.remove('open');
    d.btn.setAttribute('aria-expanded', 'false');
    setTimeout(() => d.panel.remove(), 180);
  }
  document.addEventListener('pointerdown', (e) => { if (openDD && !openDD.panel.contains(e.target) && !openDD.wrap.contains(e.target)) closeDD(); });
  window.addEventListener('resize', closeDD);
  window.addEventListener('scroll', (e) => { if (openDD && !openDD.panel.contains(e.target)) closeDD(); }, true);

  function enhanceSelect(sel) {
    const wrap = el('div', 'dd');
    const btn = el('button', 'dd-btn');
    btn.type = 'button';
    btn.setAttribute('aria-haspopup', 'listbox'); btn.setAttribute('aria-expanded', 'false');
    const lab = sel.getAttribute('aria-label'); if (lab) btn.setAttribute('aria-label', lab);
    sel.style.display = 'none';
    sel.parentNode.insertBefore(wrap, sel.nextSibling);
    wrap.appendChild(btn);
    const refresh = () => { const o = sel.options[sel.selectedIndex]; btn.textContent = o ? o.text : ''; };
    Object.defineProperty(sel, 'value', {
      configurable: true,
      get() { return valDesc.get.call(sel); },
      set(v) { valDesc.set.call(sel, v); refresh(); }
    });
    refresh();

    function choose(i) {
      if (sel.selectedIndex !== i) { sel.selectedIndex = i; refresh(); sel.dispatchEvent(new Event('change', { bubbles: true })); }
      closeDD();
      btn.focus();
    }

    function open() {
      if (openDD && openDD.btn === btn) return;
      closeDD();
      const panel = el('div', 'dd-panel');
      panel.setAttribute('role', 'listbox');
      const items = Array.from(sel.options).map((o, i) => {
        const it = el('div', 'dd-item' + (i === sel.selectedIndex ? ' sel' : ''), o.text);
        it.setAttribute('role', 'option'); it.id = 'dd' + Math.random().toString(36).slice(2, 8);
        it.setAttribute('aria-selected', String(i === sel.selectedIndex));
        it.addEventListener('mouseenter', () => setActive(i));
        it.addEventListener('click', () => choose(i));
        panel.appendChild(it);
        return it;
      });
      let act = Math.max(0, sel.selectedIndex);
      function setActive(i) {
        act = i;
        items.forEach((x, j) => x.classList.toggle('active', j === i));
        btn.setAttribute('aria-activedescendant', items[i] ? items[i].id : '');
        if (items[i]) items[i].scrollIntoView({ block: 'nearest' });
      }
      document.body.appendChild(panel);
      // позиція: під кнопкою або над нею, не виходить за край екрана
      const r = btn.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
      const w = Math.min(Math.max(r.width, 200), vw - 16);
      panel.style.width = w + 'px';
      panel.style.left = Math.max(8, Math.min(r.left, vw - w - 8)) + 'px';
      const natural = Math.min(panel.scrollHeight, 320);
      const below = vh - r.bottom - 12, above = r.top - 12;
      const up = below < natural && above > below;
      const maxH = Math.max(120, Math.min(320, up ? above : below));
      panel.style.maxHeight = maxH + 'px';
      panel.classList.toggle('up', up);
      if (up) panel.style.bottom = (vh - r.top + 6) + 'px'; else panel.style.top = (r.bottom + 6) + 'px';
      openDD = { wrap, btn, panel, items, move(d) { setActive(Math.max(0, Math.min(items.length - 1, act + d))); }, pick() { choose(act); } };
      wrap.classList.add('open');
      btn.setAttribute('aria-expanded', 'true');
      setActive(act);
      panel.getBoundingClientRect(); // reflow для плавної появи
      panel.classList.add('open');
    }

    btn.addEventListener('click', () => { if (openDD && openDD.btn === btn) closeDD(); else open(); });
    btn.addEventListener('keydown', (e) => {
      const isOpen = openDD && openDD.btn === btn;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!isOpen) open(); else openDD.move(e.key === 'ArrowDown' ? 1 : -1);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (isOpen) openDD.pick(); else open();
      } else if (e.key === 'Escape' && isOpen) {
        e.preventDefault(); e.stopPropagation(); closeDD();
      } else if (e.key === 'Tab' && isOpen) closeDD();
    });
  }

  // ---------- Ініціалізація ----------
  async function start() {
    loadSettings();
    fillSelects();
    bind();
    bindSettings();
    bindAccount();
    document.querySelectorAll('select').forEach(enhanceSelect);
    applySettings();
    showLoading();
    await RecipeDB.init();
    await Promise.race([RecipeDB.ready, new Promise((res) => setTimeout(res, 4000))]);
    if (!RecipeDB.isCloud && (await RecipeDB.count()) === 0 && Array.isArray(window.SAMPLE_RECIPES)) {
      for (const r of window.SAMPLE_RECIPES) await RecipeDB.save(Object.assign({}, r));
    }
    await addPack();
    booted = true;
    updateWipeLabel();
    await reload();
  }

  // Вбудований набір рецептів: один раз на кожну книгу (локальну чи акаунт).
  // Додає лише ті, яких ще немає (за id або назвою); видалені потім не повертаються на цьому пристрої.
  let packBusy = false;
  async function addPack() {
    const pack = window.RECIPE_PACK;
    if (!pack || !Array.isArray(pack.recipes) || packBusy) return false;
    const u = RecipeDB.isCloud && window.Cloud && Cloud.state && Cloud.state.user;
    if (RecipeDB.isCloud && !u) return false;
    const key = 'recipe-pack:' + pack.id + ':' + (u ? u.uid : 'local');
    const ver = String(pack.version || 1);
    let done;
    try { done = localStorage.getItem(key); } catch (e) { return false; }
    if (done && done.split('|')[1] === ver) return false;
    const firstTime = !done;
    packBusy = true;
    try {
      const have = await RecipeDB.getAll();
      const byId = new Map(have.map((r) => [r.id, r]));
      const titles = new Set(have.map((r) => (r.title || '').trim().toLowerCase()));
      let added = 0;
      for (const r of pack.recipes) {
        const old = byId.get(r.id);
        if (old) {
          // Нова версія набору: оновлюємо текст, якщо користувач цей рецепт сам не редагував
          const untouched = !old.updatedAt || !old.createdAt || old.updatedAt - old.createdAt < 60000;
          if (untouched && (old.steps !== r.steps || JSON.stringify(old.ingredients) !== JSON.stringify(r.ingredients))) {
            // createdAt: 0 → normalize поставить createdAt = updatedAt, тож рецепт і далі вважається «не редагованим»
            await RecipeDB.save(Object.assign({}, old, { steps: r.steps, ingredients: r.ingredients, title: r.title, createdAt: 0 }));
            added++;
          }
          continue;
        }
        if (!firstTime || titles.has(r.title.trim().toLowerCase())) continue; // видалені не повертаємо
        await RecipeDB.save(Object.assign({}, r));
        added++;
      }
      localStorage.setItem(key, Date.now() + '|' + ver);
      return added > 0;
    } finally { packBusy = false; }
  }

  let booted = false;
  function showLoading() {
    const book = $('book');
    book.textContent = '';
    const box = el('div', 'loading');
    box.appendChild(el('div', 'spinner'));
    box.appendChild(el('p', null, 'Відкриваємо книгу…'));
    book.appendChild(box);
    $('pageInfo').textContent = '';
  }

  // ---------- Зміни з хмари (вхід, вихід, інший пристрій) ----------
  let pendingChange = false;
  async function onDbChange() {
    if (!booted) return;
    if (!$('modal').hidden) { pendingChange = true; return; } // форма відкрита — не чіпаємо
    pendingChange = false;
    const p = pages[cur];
    const keepId = p && p.type === 'recipe' ? p.r.id : null;
    const keepIdx = cur;
    try { await addPack(); } catch (e) { console.error(e); }
    all = await RecipeDB.getAll();
    applyFilters();
    let i = keepId ? pages.findIndex((x) => x.type === 'recipe' && x.r.id === keepId) : -1;
    cur = i >= 0 ? i : Math.min(keepIdx, pages.length - 1);
    render();
    updateWipeLabel();
    renderAccount();
  }
  window.addEventListener('recipedb:change', () => { onDbChange().catch(console.error); });
  new MutationObserver(() => { if ($('modal').hidden && pendingChange) onDbChange().catch(console.error); })
    .observe($('modal'), { attributes: true, attributeFilter: ['hidden'] });

  function updateWipeLabel() {
    $('btnWipe').textContent = RecipeDB.isCloud ? 'Видалити всі рецепти з акаунта' : 'Видалити всі рецепти з пристрою';
  }

  // ---------- Особистий кабінет ----------
  let accTab = 'in';         // in | up
  let accView = 'main';      // main | pass | delete
  let accMsg = null;         // { text, kind: 'err'|'ok' }
  let accBusy = false;
  let resendUntil = 0, resendTimer = null;
  let unsubCloud = null, cloudHooked = false;
  let localN = 0;

  function cloudState() { return (window.Cloud && window.Cloud.state) || { user: null, syncing: false, error: null }; }
  function cloudOk() { return !!(window.Cloud && window.Cloud.available !== false); }

  function updateAvatar() {
    const u = cloudOk() ? cloudState().user : null;
    $('avatarChar').textContent = u && u.email ? u.email.charAt(0).toUpperCase() : '👤';
    $('btnAccount').classList.toggle('in', !!u);
    const mode = $('avatarMode');
    const cloud = RecipeDB.isCloud;
    mode.textContent = cloud ? '☁' : '📱';
    mode.classList.toggle('cloud', cloud);
    mode.title = cloud ? 'Рецепти в акаунті' : 'Лише на цьому пристрої';
  }

  function hookCloud() {
    if (cloudHooked || !window.Cloud || typeof window.Cloud.onChange !== 'function') return;
    cloudHooked = true;
    unsubCloud = window.Cloud.onChange(() => { updateAvatar(); updateWipeLabel(); renderAccount(); });
  }

  function bindAccount() {
    $('btnAccount').onclick = () => {
      hookCloud(); accView = 'main'; accMsg = null;
      openAccount();
    };
    $('accClose').onclick = () => { $('account').hidden = true; };
    $('account').addEventListener('mousedown', (e) => { if (e.target === $('account')) $('account').hidden = true; });
    window.addEventListener('cloud:auth', () => { hookCloud(); updateAvatar(); updateWipeLabel(); renderAccount(); });
    RecipeDB.ready.then(() => { hookCloud(); updateAvatar(); });
    updateAvatar();
  }

  async function openAccount() {
    $('account').hidden = false;
    if (cloudOk() && cloudState().user && cloudState().user.verified) {
      try { localN = await window.Cloud.localCount(); } catch (e) { localN = 0; }
    }
    renderAccount();
  }

  function accField(label, type, name, ac, ph) {
    const lb = el('label', null, label);
    const wrap = el('div', 'pw-wrap');
    const inp = el('input');
    inp.type = type; inp.name = name; inp.autocomplete = ac; inp.required = true;
    if (ph) inp.placeholder = ph;
    if (type === 'email') { inp.inputMode = 'email'; inp.autocapitalize = 'none'; inp.spellcheck = false; }
    wrap.appendChild(inp);
    if (type === 'password') {
      const eye = el('button', 'pw-eye', '👁');
      eye.type = 'button'; eye.title = 'Показати пароль'; eye.setAttribute('aria-label', 'Показати пароль');
      eye.onclick = () => { const show = inp.type === 'password'; inp.type = show ? 'text' : 'password'; eye.classList.toggle('on', show); };
      wrap.appendChild(eye);
    }
    lb.appendChild(wrap);
    return { lb, inp };
  }

  function msgBox() {
    const m = el('div', 'acc-msg' + (accMsg ? ' ' + accMsg.kind : ''), accMsg ? accMsg.text : '');
    m.setAttribute('role', 'alert');
    m.hidden = !accMsg;
    return m;
  }

  function setBusy(btn, busy, text) {
    btn.disabled = busy;
    btn.classList.toggle('busy', busy);
    if (text) btn.textContent = text;
  }

  // Виконати дію з індикатором і показом помилки
  async function runAcc(btn, label, fn) {
    if (accBusy) return;
    accBusy = true; accMsg = null;
    const old = btn.textContent;
    setBusy(btn, true, label);
    try { await fn(); }
    catch (err) { accMsg = { text: (err && err.message) || 'Щось пішло не так', kind: 'err' }; }
    accBusy = false;
    renderAccount();
    if (!btn.isConnected) return;
    setBusy(btn, false, old);
  }

  function renderAccount() {
    const body = $('accBody');
    if (!body || $('account').hidden) return;
    // не перемальовуємо, поки користувач щось вводить у відкритій формі без причини
    const act = document.activeElement;
    const typing = act && body.contains(act) && act.tagName === 'INPUT' && act.value && !accBusy && accMsg === null && body.dataset.key === viewKey();
    if (typing) return;
    const keepEmail = body.querySelector('input[name=email]');
    const savedEmail = keepEmail && body.dataset.key === viewKey() ? keepEmail.value : '';
    body.textContent = '';
    body.dataset.key = viewKey();
    setTimeout(() => { const ne = body.querySelector('input[name=email]'); if (ne && savedEmail && !ne.value) ne.value = savedEmail; }, 0);
    const C = window.Cloud;
    if (!cloudOk()) return renderOffline(body, C);
    const st = cloudState();
    if (!st.user) return renderAuth(body);
    if (!st.user.verified) return renderUnverified(body, st);
    if (accView === 'pass') return renderPassForm(body);
    if (accView === 'delete') return renderDeleteForm(body);
    renderProfile(body, st);
  }
  function viewKey() {
    const u = cloudOk() ? cloudState().user : null;
    return [cloudOk(), u ? (u.verified ? 'v' : 'u') : 'o', accTab, accView].join('|');
  }

  function renderOffline(body, C) {
    body.appendChild(el('div', 'acc-status', '📱 Лише на цьому пристрої'));
    body.appendChild(el('p', 'acc-note', 'Вхід в акаунт ще не налаштовано або немає інтернету. Рецепти зберігаються тільки на цьому пристрої.'));
    if (C && C.error) body.appendChild(el('p', 'acc-note small', String(C.error)));
  }

  function renderAuth(body) {
    const tabs = el('div', 'seg');
    [['in', 'Вхід'], ['up', 'Реєстрація']].forEach(([k, t]) => {
      const b = el('button', accTab === k ? 'on' : '', t);
      b.type = 'button';
      b.onclick = () => { accTab = k; accMsg = null; renderAccount(); };
      tabs.appendChild(b);
    });
    body.appendChild(tabs);
    body.appendChild(el('p', 'acc-note', 'Рецепти зберігатимуться в акаунті й будуть доступні на всіх твоїх пристроях.'));

    const up = accTab === 'up';
    const form = el('form', 'acc-form');
    form.noValidate = false;
    const e = accField('Пошта', 'email', 'email', 'email', 'name@example.com');
    const p = accField('Пароль', 'password', 'password', up ? 'new-password' : 'current-password', up ? 'Мінімум 6 символів' : '');
    form.appendChild(e.lb); form.appendChild(p.lb);
    let p2 = null;
    if (up) { p2 = accField('Повтори пароль', 'password', 'password2', 'new-password'); form.appendChild(p2.lb); }
    form.appendChild(msgBox());
    const go = el('button', 'btn primary', up ? 'Створити акаунт' : 'Увійти');
    go.type = 'submit';
    form.appendChild(go);
    if (!up) {
      const f = el('button', 'link', 'Забув пароль?');
      f.type = 'button';
      f.onclick = () => {
        const mail = e.inp.value.trim();
        if (!mail) { accMsg = { text: 'Спершу введи пошту у поле вище', kind: 'err' }; renderAccount(); return; }
        runAcc(f, 'Надсилаємо…', async () => {
          await window.Cloud.resetPassword(mail);
          accMsg = { text: 'Лист для відновлення пароля надіслано на ' + mail, kind: 'ok' };
        });
      };
      form.appendChild(f);
    }
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const mail = e.inp.value.trim(), pw = p.inp.value;
      if (up) {
        if (pw.length < 6) { accMsg = { text: 'Пароль має містити щонайменше 6 символів', kind: 'err' }; renderAccount(); return; }
        if (pw !== p2.inp.value) { accMsg = { text: 'Паролі не збігаються', kind: 'err' }; renderAccount(); return; }
      }
      runAcc(go, up ? 'Створюємо…' : 'Входимо…', async () => {
        if (up) { await window.Cloud.signUp(mail, pw); startResendTimer(); } else await window.Cloud.signIn(mail, pw);
      });
    });
    body.appendChild(form);
  }

  function startResendTimer() {
    resendUntil = Date.now() + 60000;
    clearInterval(resendTimer);
    resendTimer = setInterval(() => {
      const left = Math.ceil((resendUntil - Date.now()) / 1000);
      const b = $('accResend');
      if (left <= 0) { clearInterval(resendTimer); resendTimer = null; if (b) { b.disabled = false; b.textContent = 'Надіслати лист ще раз'; } return; }
      if (b) { b.disabled = true; b.textContent = 'Надіслати ще раз (' + left + ' с)'; }
    }, 500);
  }

  function renderUnverified(body, st) {
    body.appendChild(el('div', 'acc-status', '✉ Підтверди пошту'));
    body.appendChild(el('p', 'acc-note', 'Ми надіслали лист на ' + st.user.email + '. Перейди за посиланням у листі, потім натисни "Я підтвердив".'));
    body.appendChild(msgBox());
    const acts = el('div', 'acc-actions');
    const ok = el('button', 'btn primary', 'Я підтвердив'); ok.type = 'button';
    ok.onclick = () => runAcc(ok, 'Перевіряємо…', async () => {
      const v = await window.Cloud.checkVerified();
      if (!v) accMsg = { text: 'Пошту ще не підтверджено. Перевір також папку «Спам».', kind: 'err' };
    });
    const re = el('button', 'btn'); re.type = 'button'; re.id = 'accResend';
    re.textContent = 'Надіслати лист ще раз';
    re.onclick = () => runAcc(re, 'Надсилаємо…', async () => {
      await window.Cloud.resendVerification();
      startResendTimer();
      accMsg = { text: 'Лист надіслано повторно', kind: 'ok' };
    });
    const out = el('button', 'btn', 'Вийти'); out.type = 'button';
    out.onclick = () => runAcc(out, 'Виходимо…', () => window.Cloud.signOut());
    acts.appendChild(ok); acts.appendChild(re); acts.appendChild(out);
    body.appendChild(acts);
    if (resendUntil > Date.now()) { re.disabled = true; startResendTimer(); }
  }

  function renderProfile(body, st) {
    body.appendChild(el('div', 'acc-email', st.user.email));
    const sy = el('div', 'acc-sync' + (st.error ? ' err' : ''));
    sy.textContent = st.error ? '⚠ ' + st.error : (st.syncing ? '☁ Синхронізація…' : '☁ Синхронізовано');
    body.appendChild(sy);
    body.appendChild(el('p', 'acc-note', 'Рецептів в акаунті: ' + all.length));

    if (localN > 0) {
      const box = el('div', 'acc-local');
      box.appendChild(el('p', null, 'На цьому пристрої є ' + localN + ' ' + plural(localN) + ' без акаунта'));
      const up = el('button', 'btn primary small', 'Перенести в акаунт'); up.type = 'button';
      up.onclick = () => runAcc(up, 'Переносимо…', async () => {
        const n = await window.Cloud.uploadLocal();
        localN = await window.Cloud.localCount();
        accMsg = { text: 'Перенесено рецептів: ' + n, kind: 'ok' };
      });
      box.appendChild(up);
      body.appendChild(box);
    }
    body.appendChild(msgBox());
    const acts = el('div', 'acc-actions');
    const cp = el('button', 'btn', 'Змінити пароль'); cp.type = 'button';
    cp.onclick = () => { accView = 'pass'; accMsg = null; renderAccount(); };
    const out = el('button', 'btn', 'Вийти'); out.type = 'button';
    out.onclick = () => runAcc(out, 'Виходимо…', () => window.Cloud.signOut());
    acts.appendChild(cp); acts.appendChild(out);
    body.appendChild(acts);

    const dz = el('div', 'danger-zone');
    dz.appendChild(el('div', 'set-group', 'Небезпечна зона'));
    const del = el('button', 'btn danger', 'Видалити акаунт'); del.type = 'button';
    del.onclick = () => { accView = 'delete'; accMsg = null; renderAccount(); };
    dz.appendChild(del);
    body.appendChild(dz);
  }
  function plural(n) {
    const m = n % 10, h = n % 100;
    if (m === 1 && h !== 11) return 'рецепт';
    if (m >= 2 && m <= 4 && (h < 12 || h > 14)) return 'рецепти';
    return 'рецептів';
  }

  function backBtn() {
    const b = el('button', 'link', '‹ Назад'); b.type = 'button';
    b.onclick = () => { accView = 'main'; accMsg = null; renderAccount(); };
    return b;
  }

  function renderPassForm(body) {
    body.appendChild(backBtn());
    body.appendChild(el('h3', 'acc-sub', 'Змінити пароль'));
    const form = el('form', 'acc-form');
    const o = accField('Старий пароль', 'password', 'old', 'current-password');
    const n = accField('Новий пароль', 'password', 'new', 'new-password', 'Мінімум 6 символів');
    form.appendChild(o.lb); form.appendChild(n.lb); form.appendChild(msgBox());
    const go = el('button', 'btn primary', 'Зберегти пароль'); go.type = 'submit';
    form.appendChild(go);
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      if (n.inp.value.length < 6) { accMsg = { text: 'Новий пароль має містити щонайменше 6 символів', kind: 'err' }; renderAccount(); return; }
      runAcc(go, 'Зберігаємо…', async () => {
        await window.Cloud.changePassword(o.inp.value, n.inp.value);
        accView = 'main';
        accMsg = { text: 'Пароль змінено', kind: 'ok' };
      });
    });
    body.appendChild(form);
  }

  function renderDeleteForm(body) {
    body.appendChild(backBtn());
    body.appendChild(el('h3', 'acc-sub', 'Видалити акаунт'));
    body.appendChild(el('p', 'acc-note', 'Усі рецепти в акаунті буде видалено назавжди. Для підтвердження введи пароль.'));
    const form = el('form', 'acc-form');
    const p = accField('Пароль', 'password', 'password', 'current-password');
    form.appendChild(p.lb); form.appendChild(msgBox());
    const go = el('button', 'btn danger', 'Видалити акаунт назавжди'); go.type = 'submit';
    form.appendChild(go);
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      if (!confirm('Усі рецепти в акаунті буде видалено назавжди. Продовжити?')) return;
      runAcc(go, 'Видаляємо…', async () => {
        await window.Cloud.deleteAccount(p.inp.value);
        accView = 'main';
      });
    });
    body.appendChild(form);
  }

  function fillSelects() {
    const cf = $('catFilter');
    cf.appendChild(new Option('Усі категорії', ''));
    RecipeDB.CATEGORIES.forEach((c) => cf.appendChild(new Option(c, c)));
    const sf = $('stickerFilter');
    sf.appendChild(new Option('Усі рецепти', ''));
    sf.appendChild(new Option('★ Тільки улюблені', 'any'));
    RecipeDB.STICKERS.forEach((s) => sf.appendChild(new Option(STICKER_NAMES[s] || s, s)));
    RecipeDB.CATEGORIES.forEach((c) => $('fCat').appendChild(new Option(c, c)));
  }

  async function reload() {
    all = await RecipeDB.getAll();
    applyFilters();
  }

  // ---------- Фільтрація ----------
  function applyFilters() {
    closeEdit();
    const q = $('search').value.trim().toLowerCase();
    const cat = $('catFilter').value;
    const st = $('stickerFilter').value;
    const list = all.filter((r) => {
      if (cat && r.category !== cat) return false;
      if (st === 'any' && !r.sticker) return false;
      if (st && st !== 'any' && r.sticker !== st) return false;
      if (q) {
        const hay = (r.title + ' ' + (r.ingredients || []).join(' ')).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (settings.sort === 'title') list.sort((a, b) => a.title.localeCompare(b.title, 'uk'));
    else if (settings.sort === 'sticker') list.sort((a, b) => (b.sticker ? 1 : 0) - (a.sticker ? 1 : 0));
    pages = list.length ? list.map((r) => ({ type: 'recipe', r })) : [{ type: 'none' }];
    pages.push({ type: 'new' });
    cur = 0;
    render();
  }

  // ---------- Малювання ----------
  function isSingle() { return settings.mode === 'one' || (settings.mode === 'auto' && mq.matches); }
  function step() { return isSingle() ? 1 : 2; }

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let animating = false;

  function pageNode(idx, side) {
    const p = pages[idx];
    return p ? buildPage(p, side) : el('section', 'page ' + side); // порожня сторінка
  }

  function updateNav() {
    const total = pages.length;
    const single = isSingle();
    const last = Math.min(cur + step(), total);
    $('pageInfo').textContent = single || last === cur + 1
      ? 'Сторінка ' + (cur + 1) + ' з ' + total
      : 'Сторінки ' + (cur + 1) + '–' + last + ' з ' + total;
    $('prev').disabled = cur <= 0;
    $('next').disabled = cur + step() >= total;
  }

  function render() {
    const book = $('book');
    applyBookSize();
    book.textContent = '';
    const single = isSingle();
    book.classList.toggle('single', single);
    if (!single && cur % 2) cur -= 1; // розворот починається з парного індексу
    const spread = el('div', 'spread');
    if (single) spread.appendChild(pageNode(cur, ''));
    else { spread.appendChild(pageNode(cur, 'page-left')); spread.appendChild(pageNode(cur + 1, 'page-right')); }
    book.appendChild(spread);
    updateNav();
  }

  function buildPage(p, side) {
    const pg = el('section', 'page ' + side);
    if (p.type === 'none') {
      pg.classList.add('empty-page');
      pg.appendChild(el('h2', null, 'Нічого не знайдено'));
      pg.appendChild(el('p', null, 'Змініть пошук або фільтри.'));
      return pg;
    }
    if (p.type === 'new') {
      pg.classList.add('empty-page');
      pg.appendChild(el('h2', null, 'Записати новий рецепт'));
      const b = el('button', 'btn primary', '＋ Новий рецепт');
      b.onclick = () => openForm(null);
      pg.appendChild(b);
      return pg;
    }
    const r = p.r;
    const editingThis = !!(ed && ed.id === r.id);
    if (editingThis) pg.classList.add('editing');
    if (r.sticker) pg.appendChild(el('div', 'sticker ' + r.sticker));
    const edit = el('button', 'edit', '✎');
    edit.title = 'Редагувати';
    edit.onclick = () => openForm(r);
    pg.appendChild(edit);
    const lb = el('button', 'edit edit2', '✥');
    lb.title = 'Розташування блоків';
    lb.setAttribute('aria-label', 'Розташування блоків');
    lb.onclick = () => startEdit(r);
    pg.appendChild(lb);

    // Вміст блоків
    const content = {
      photo: () => {
        const photo = el('div', 'photo');
        if (r.photo) photo.style.backgroundImage = 'url("' + r.photo + '")';
        else photo.textContent = 'Додати фото';
        photo.onclick = () => openForm(r);
        return [photo];
      },
      header: () => [el('h2', null, r.title), el('div', 'cat', r.category || '')],
      stickers: () => {
        // Палітра стікерів: клік ставить/знімає колір
        const pal = el('div', 'palette');
        RecipeDB.STICKERS.forEach((c) => {
          const d = el('button', 'dot ' + c + (r.sticker === c ? ' on' : ''));
          d.type = 'button';
          d.title = STICKER_NAMES[c] || c;
          d.onclick = async () => {
            r.sticker = r.sticker === c ? null : c;
            await RecipeDB.save(r);
            keepPage(r.id);
          };
          pal.appendChild(d);
        });
        return [pal];
      },
      ingredients: () => {
        const ul = el('ul');
        (r.ingredients || []).forEach((i) => ul.appendChild(el('li', null, i)));
        return [el('h3', null, 'Інгредієнти'), ul];
      },
      steps: () => [el('h3', null, 'Приготування'), el('div', 'steps', r.steps || '')]
    };

    let lay = editingThis ? ed.blocks : getLayout(r);
    if (!editingThis && !settings.photos) {
      lay = cloneBlocks(lay); lay.photo.hidden = true; lay = compactUp(lay);
    }
    const stack = !editingThis && isNarrow(lay);
    const grid = el('div', 'lgrid' + (editingThis ? ' editing' : '') + (stack ? ' stack' : ''));
    if (editingThis) { ed.grid = grid; ed.nodes = {}; }
    BKEYS.filter((k) => editingThis || !lay[k].hidden)
      .sort((a, b) => lay[a].y - lay[b].y || lay[a].x - lay[b].x || BKEYS.indexOf(a) - BKEYS.indexOf(b))
      .forEach((k) => {
        const blk = el('div', 'blk blk-' + k);
        const bc = el('div', 'bc');
        content[k]().forEach((n) => bc.appendChild(n));
        blk.appendChild(bc);
        setPos(blk, lay[k]);
        if (editingThis) {
          blk.classList.add('ed');
          const tag = el('div', 'tag', BLABEL[k]);
          const eye = el('button', 'eye');
          eye.type = 'button';
          eye.addEventListener('click', (e) => { e.stopPropagation(); toggleHidden(k); });
          const rz = el('div', 'rz');
          rz.title = 'Змінити розмір';
          blk.appendChild(tag); blk.appendChild(eye); blk.appendChild(rz);
          ed.nodes[k] = blk;
          bindBlockDrag(blk, k);
        }
        grid.appendChild(blk);
      });
    pg.appendChild(grid);
    if (editingThis) paint();
    const idx = pages.indexOf(p);
    pg.appendChild(el('div', 'num', String(idx + 1)));
    return pg;
  }

  // ---------- Розташування блоків ----------
  const BKEYS = ['photo', 'header', 'stickers', 'ingredients', 'steps'];
  const BLABEL = { photo: 'Фото', header: 'Заголовок', stickers: 'Закладки', ingredients: 'Інгредієнти', steps: 'Приготування' };
  const DEF_BLOCKS = {
    photo: { x: 0, y: 0, w: 12, h: 8 }, header: { x: 0, y: 8, w: 12, h: 3 }, stickers: { x: 0, y: 11, w: 12, h: 2 },
    ingredients: { x: 0, y: 13, w: 12, h: 4 }, steps: { x: 0, y: 17, w: 12, h: 5 }
  };
  let ed = null; // стан режиму розташування: { id, r, blocks, grid, nodes, reset, busy }

  function cleanBlocks(src) {
    const o = {};
    const n = (v, lo, hi, d) => { v = Math.round(Number(v)); return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
    BKEYS.forEach((k) => {
      const d = DEF_BLOCKS[k];
      const s = (src && src.blocks && src.blocks[k]) || {};
      const w = n(s.w, 1, 12, d.w);
      o[k] = { x: n(s.x, 0, 12 - w, d.x), y: n(s.y, 0, 150, d.y), w, h: n(s.h, 1, 60, d.h), hidden: s.hidden === true };
    });
    return o;
  }
  function cloneBlocks(b) { const o = {}; BKEYS.forEach((k) => { o[k] = Object.assign({}, b[k]); }); return o; }
  function toSaved(b) {
    const o = {};
    BKEYS.forEach((k) => { o[k] = { x: b[k].x, y: b[k].y, w: b[k].w, h: b[k].h, hidden: !!b[k].hidden }; });
    return { blocks: o };
  }
  function collide(a, b) { return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h; }
  // Блоки не перекриваються: рухомий (moved) лишається на місці, решта зсувається вниз
  function resolveLayout(blocks, moved) {
    const out = {}, placed = [], order = [];
    const vis = BKEYS.filter((k) => !blocks[k].hidden);
    if (moved && !blocks[moved].hidden) order.push(moved);
    vis.filter((k) => k !== moved)
      .sort((a, b) => blocks[a].y - blocks[b].y || blocks[a].x - blocks[b].x || BKEYS.indexOf(a) - BKEYS.indexOf(b))
      .forEach((k) => order.push(k));
    order.forEach((k) => {
      const b = Object.assign({}, blocks[k]);
      while (placed.some((q) => collide(b, q))) b.y++;
      placed.push(b); out[k] = b;
    });
    BKEYS.forEach((k) => { if (blocks[k].hidden) out[k] = Object.assign({}, blocks[k]); });
    return out;
  }
  // Підтягнути видимі блоки вгору, поки не впруться в інші
  function compactUp(blocks) {
    const out = {}, placed = [];
    BKEYS.filter((k) => !blocks[k].hidden)
      .sort((a, b) => blocks[a].y - blocks[b].y || blocks[a].x - blocks[b].x)
      .forEach((k) => {
        const b = Object.assign({}, blocks[k]);
        while (b.y > 0 && !placed.some((q) => collide(Object.assign({}, b, { y: b.y - 1 }), q))) b.y--;
        placed.push(b); out[k] = b;
      });
    BKEYS.forEach((k) => { if (blocks[k].hidden) out[k] = Object.assign({}, blocks[k]); });
    return out;
  }
  function getLayout(r) {
    const src = r && r.layout && r.layout.blocks ? r.layout : settings.tpl;
    return resolveLayout(cleanBlocks(src), null);
  }
  function setPos(node, b) {
    node.style.gridColumn = (b.x + 1) + ' / span ' + b.w;
    node.style.gridRow = (b.y + 1) + ' / span ' + b.h;
  }
  // Чи надто вузькі текстові блоки (< ~120px) — тоді показуємо їх на всю ширину стовпчиком
  function isNarrow(lay) {
    const book = $('book');
    const pad = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--pad')) || 30;
    const pw = book.clientWidth / (isSingle() ? 1 : 2) - 2 * pad;
    const col = (pw - 11 * 8) / 12;
    return ['header', 'ingredients', 'steps'].some((k) => !lay[k].hidden && lay[k].w * col + (lay[k].w - 1) * 8 < 120);
  }

  function paint() {
    if (!ed) return;
    BKEYS.forEach((k) => {
      const n = ed.nodes[k]; if (!n) return;
      const b = ed.blocks[k];
      setPos(n, b);
      n.classList.toggle('off', !!b.hidden);
      const eye = n.querySelector('.eye');
      eye.textContent = b.hidden ? '🚫' : '👁';
      eye.title = b.hidden ? 'Показати блок' : 'Сховати блок';
      eye.setAttribute('aria-label', eye.title);
    });
  }
  function toggleHidden(key) {
    if (!ed) return;
    const b = ed.blocks[key];
    ed.reset = false;
    if (!b.hidden) {
      const bottom = Math.max(0, ...BKEYS.filter((k) => k !== key).map((k) => ed.blocks[k].y + ed.blocks[k].h));
      b.hidden = true; b.y = Math.min(150, bottom);
    } else {
      b.hidden = false; ed.blocks = resolveLayout(ed.blocks, key);
    }
    paint();
  }

  function nearestRow(tops, pos) {
    let best = 0, bd = Infinity;
    for (let i = 0; i < tops.length; i++) { const d = Math.abs(tops[i] - pos); if (d < bd) { bd = d; best = i; } }
    return best;
  }
  function bindBlockDrag(blk, key) {
    let g = null;
    blk.addEventListener('pointerdown', (e) => {
      if (!ed || e.target.closest('.eye')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const isRz = !!e.target.closest('.rz');
      // на дотик тягнемо лише за мітку й маркер — решта блока лишається для прокрутки
      if (e.pointerType === 'touch' && !isRz && !e.target.closest('.tag')) return;
      e.preventDefault(); e.stopPropagation();
      const cs = getComputedStyle(ed.grid), gr = ed.grid.getBoundingClientRect();
      const cg = parseFloat(cs.columnGap) || 8, rg = parseFloat(cs.rowGap) || 4;
      const tops = [0];
      (cs.gridTemplateRows || '').split(' ').forEach((t) => { const v = parseFloat(t); if (isFinite(v)) tops.push(tops[tops.length - 1] + v + rg); });
      while (tops.length < 260) tops.push(tops[tops.length - 1] + 24 + rg);
      g = { id: e.pointerId, x: e.clientX, y: e.clientY, rz: isRz, cell: (gr.width + cg) / 12, tops, base: cloneBlocks(ed.blocks), b0: Object.assign({}, ed.blocks[key]) };
      try { blk.setPointerCapture(e.pointerId); } catch (_) {}
      blk.classList.add('active'); ed.busy = true;
    });
    blk.addEventListener('pointermove', (e) => {
      if (!g || e.pointerId !== g.id || !ed) return;
      const dx = e.clientX - g.x, dy = e.clientY - g.y, b0 = g.b0;
      const nb = Object.assign({}, b0);
      if (g.rz) {
        nb.w = Math.max(1, Math.min(12 - b0.x, b0.w + Math.round(dx / g.cell)));
        nb.h = Math.max(1, Math.min(60, nearestRow(g.tops, g.tops[b0.y + b0.h] + dy) - b0.y));
      } else {
        nb.x = Math.max(0, Math.min(12 - b0.w, b0.x + Math.round(dx / g.cell)));
        nb.y = Math.max(0, Math.min(150, nearestRow(g.tops, g.tops[b0.y] + dy)));
      }
      ed.reset = false;
      const tmp = cloneBlocks(g.base); tmp[key] = nb;
      ed.blocks = resolveLayout(tmp, key);
      paint();
    });
    const end = (e) => {
      if (!g || e.pointerId !== g.id) return;
      g = null; blk.classList.remove('active');
      if (ed) ed.busy = false;
      try { blk.releasePointerCapture(e.pointerId); } catch (_) {}
    };
    blk.addEventListener('pointerup', end);
    blk.addEventListener('pointercancel', end);
  }

  function startEdit(r) {
    if (ed || animating) return;
    ed = { id: r.id, r, blocks: cloneBlocks(getLayout(r)), grid: null, nodes: {}, reset: false, busy: false };
    document.body.classList.add('layout-editing');
    render();
    showBar();
  }
  function closeEdit() {
    ed = null;
    document.body.classList.remove('layout-editing');
    const bar = $('layoutBar'); if (bar) bar.remove();
  }
  function exitEdit() { closeEdit(); render(); }
  function showBar() {
    const old = $('layoutBar'); if (old) old.remove();
    const bar = el('div', 'layout-bar');
    bar.id = 'layoutBar';
    bar.setAttribute('role', 'toolbar');
    bar.appendChild(el('span', 'lb-title', '✥ Розташування блоків'));
    [['Зберегти для цього рецепта', saveForRecipe, ' primary'], ['Зберегти як шаблон для всіх', saveAsTemplate, ''],
     ['Скинути до шаблону', resetToTemplate, ''], ['Скасувати', exitEdit, '']].forEach(([t, fn, c]) => {
      const b = el('button', 'btn' + c, t); b.type = 'button'; b.onclick = fn; bar.appendChild(b);
    });
    document.body.appendChild(bar);
  }
  async function saveForRecipe() {
    if (!ed) return;
    const rec = Object.assign({}, ed.r);
    rec.layout = ed.reset ? null : toSaved(ed.blocks);
    const id = ed.r.id;
    closeEdit();
    try { await RecipeDB.save(rec); } catch (err) { alert('Не вдалося зберегти розташування: ' + err.message); }
    await keepPage(id);
  }
  async function saveAsTemplate() {
    if (!ed) return;
    settings.tpl = toSaved(ed.blocks);
    saveSettings(); syncSettingsUI();
    const r = ed.r, id = r.id;
    closeEdit();
    if (r.layout) { // власна розкладка цього рецепта більше не потрібна — вона збігається з шаблоном
      try { await RecipeDB.save(Object.assign({}, r, { layout: null })); } catch (err) { /* лишаємо як є */ }
    }
    await keepPage(id);
  }
  function resetToTemplate() {
    if (!ed) return;
    ed.blocks = resolveLayout(cleanBlocks(settings.tpl), null);
    ed.reset = true;
    render();
  }


  // Оновити дані й залишитись на сторінці з рецептом id
  async function keepPage(id) {
    const keep = cur;
    all = await RecipeDB.getAll();
    const old = pages;
    applyFilters();
    // повертаємо позицію (набір міг змінитись через фільтр стікера)
    cur = Math.min(keep, pages.length - 1);
    const i = pages.findIndex((p) => p.type === 'recipe' && p.r.id === id);
    if (i >= 0 && old.length === pages.length) cur = keep;
    render();
  }

  // ---------- Гортання ----------
  function easeIO(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }

  function go(delta) {
    if (animating || ed) return;
    const n = cur + delta * step();
    if (n < 0 || n >= pages.length) return;
    const old = cur;
    cur = n;
    if (!settings.flip || reduceMotion.matches) { render(); return; }
    const book = $('book');
    const fl = buildFlip(old, n, delta > 0);
    updateNav();
    animating = true;
    animateFlip(fl, fl.reverse ? 0 : 1, 1050, easeIO, () => { animating = false; render(); book.scrollTop = fl.scroll; });
  }

  function animateFlip(fl, target, ms, ease, done) {
    const u0 = fl.u, dist = Math.abs(target - u0);
    if (dist < 0.002) { fl.setU(target); done(); return; }
    const dur = ms * Math.max(.3, dist), t0 = performance.now();
    function frame(now) {
      const t = Math.min(1, (now - t0) / dur);
      fl.setU(u0 + (target - u0) * ease(t));
      if (t < 1) requestAnimationFrame(frame); else done();
    }
    requestAnimationFrame(frame);
  }

  // Аркуш — ланцюжок вкладених вертикальних смуг; кути накопичуються й папір гнеться дугою.
  // u = кут/180 (0 — лежить на своєму боці, 1 — перевернутий).
  function buildFlip(old, n, fwd) {
    const N = 24, MAXC = 85, SHARE = .25;
    const book = $('book');
    const single = isSingle();
    const oldSpread = book.querySelector('.spread');
    const scroll = book.scrollTop;
    const spread = el('div', 'spread');
    spread.style.minHeight = oldSpread.offsetHeight + 'px';
    const sheet = el('div', 'sheet');
    let s = 1, frontNode, backNode;
    if (single) {
      sheet.style.left = '0'; sheet.style.width = '100%';
      if (fwd) { spread.appendChild(pageNode(n, '')); frontNode = pageNode(old, ''); }
      else { spread.appendChild(pageNode(old, '')); frontNode = pageNode(n, ''); }
      backNode = el('section', 'page');
    } else if (fwd) {
      spread.appendChild(pageNode(old, 'page-left'));
      spread.appendChild(pageNode(n + 1, 'page-right'));
      sheet.style.left = '50%'; sheet.style.width = '50%';
      frontNode = pageNode(old + 1, 'page-right'); backNode = pageNode(n, 'page-left');
    } else {
      s = -1;
      spread.appendChild(pageNode(n, 'page-left'));
      spread.appendChild(pageNode(old + 1, 'page-right'));
      sheet.style.left = '0'; sheet.style.width = '50%';
      frontNode = pageNode(old, 'page-left'); backNode = pageNode(n + 1, 'page-right');
    }
    const cast = el('div', 'cast');
    const spine = el('div', 'spine-shadow');
    spread.appendChild(cast); spread.appendChild(spine); spread.appendChild(sheet);
    book.textContent = '';
    book.classList.toggle('single', single);
    book.appendChild(spread);
    book.scrollTop = scroll;

    const W = single ? spread.clientWidth : spread.clientWidth / 2;
    const w = W / N, spineX = single ? 0 : W, castW = W * .5;
    cast.style.width = castW + 'px';
    spine.style.transform = 'translateX(' + (spineX - 20) + 'px)';
    const side = s > 0 ? 'left' : 'right';
    const mkFace = (cls, node, off) => {
      const f = el('div', cls);
      const c = node.cloneNode(true);
      c.style.cssText = 'position:absolute;top:0;height:100%;margin:0;width:' + W + 'px;left:' + off.toFixed(2) + 'px';
      f.appendChild(c); f.appendChild(el('div', 'sh')); f.appendChild(el('div', 'gl'));
      return f;
    };
    const strips = [];
    let parent = sheet;
    for (let i = 0; i < N; i++) {
      const st = el('div', 'strip');
      st.style.width = w + 'px';
      st.style[side] = i ? '100%' : '0';
      st.style.transformOrigin = side + ' center';
      st.style.willChange = 'transform';
      const offF = s > 0 ? -i * w : -(W - (i + 1) * w);
      const offB = s > 0 ? -(W - (i + 1) * w) : -i * w;
      const f = mkFace('sf', frontNode, offF), b = mkFace('sb', backNode, offB);
      st.appendChild(f); st.appendChild(b);
      parent.appendChild(st); parent = st;
      strips.push({ st, sh: [f.children[1], b.children[1]], gl: [f.children[2], b.children[2]] });
    }

    const fl = { u: 0, W, single, fwd, reverse: single && !fwd, scroll, spread, setU };
    let lastSide = 0;
    function setU(u) {
      u = Math.max(0, Math.min(1, u)); fl.u = u;
      const sn = Math.sin(Math.PI * u), c = sn * MAXC;
      const phi0 = 180 * u + SHARE * c;
      let prev = 0, xs = 0, phiPrev = 0;
      for (let i = 0; i < N; i++) {
        let phi = phi0 - c * Math.pow(i / (N - 1), 1.6);
        phi = Math.max(0, Math.min(180, phi));
        const th = phi - prev; prev = phi;
        const r = phi * Math.PI / 180, cs = Math.cos(r);
        xs += w * cs;
        const o = strips[i];
        o.st.style.transform = (i ? '' : 'translateZ(' + (sn * 14).toFixed(1) + 'px) ') + 'rotateY(' + (-s * th).toFixed(2) + 'deg)';
        // Плавна світлотінь: градієнт від значення попередньої смуги до поточної — без «жалюзі»
        const sh = a => { const c2 = Math.cos(a * Math.PI / 180); return [.5 * (1 - c2), .5 * (1 + c2) + .08]; };
        const gl = a => [Math.max(0, 1 - Math.abs(a - 55) / 40) * .32, Math.max(0, 1 - Math.abs(a - 125) / 40) * .22];
        const pa = i ? phiPrev : phi, A = sh(pa), B = sh(phi), GA = gl(pa), GB = gl(phi);
        const dF = s > 0 ? '90deg' : '270deg', dBk = s > 0 ? '270deg' : '90deg';
        const grad = (d, col, a0, a1) => 'linear-gradient(' + d + ',rgba(' + col + ',' + a0.toFixed(3) + '),rgba(' + col + ',' + a1.toFixed(3) + '))';
        o.sh[0].style.background = grad(dF, '45,22,4', A[0], B[0]);
        o.sh[1].style.background = grad(dBk, '45,22,4', A[1], B[1]);
        o.gl[0].style.background = grad(dF, '255,247,222', GA[0], GB[0]);
        o.gl[1].style.background = grad(dBk, '255,247,222', GA[1], GB[1]);
        o.sh[0].style.opacity = o.sh[1].style.opacity = o.gl[0].style.opacity = o.gl[1].style.opacity = 1;
        phiPrev = phi;
      }
      const edge = s * xs, sd = edge >= 0 ? 1 : -1;
      if (sd !== lastSide) { lastSide = sd; cast.className = 'cast ' + (sd > 0 ? 'r' : 'l'); cast.style.transformOrigin = sd > 0 ? 'left center' : 'right center'; }
      cast.style.transform = 'translateX(' + (spineX + edge - (sd > 0 ? 0 : castW)).toFixed(1) + 'px) scaleX(' + (.35 + .65 * sn).toFixed(3) + ')';
      cast.style.opacity = (sn * .85).toFixed(3);
      spine.style.opacity = (sn * .6).toFixed(3);
    }
    fl.setU(fl.reverse ? 1 : 0);
    return fl;
  }

  // Перетягування сторінки мишкою/пальцем за край
  function initDrag() {
    const book = $('book');
    let drag = null, noClick = false;
    const clamp = (v) => Math.max(-1, Math.min(1, v));
    function uAt(e) {
      const fl = drag.fl, rect = fl.spread.getBoundingClientRect(), W = fl.W;
      let cs;
      if (fl.single) cs = fl.fwd ? (e.clientX - rect.left) / W : 2 * (e.clientX - rect.left) / W - 1;
      else { const sp = rect.left + W; cs = fl.fwd ? (e.clientX - sp) / W : (sp - e.clientX) / W; }
      return Math.acos(clamp(cs)) / Math.PI;
    }
    book.addEventListener('pointerdown', (e) => {
      if (animating || (e.pointerType === 'mouse' && e.button !== 0)) return;
      if (ed || e.target.closest('button,input,textarea,select,a,label,.dd')) return;
      drag = { x: e.clientX, y: e.clientY, fl: null };
    });
    book.addEventListener('pointermove', (e) => {
      if (!drag) return;
      if (!drag.fl) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dy) > Math.abs(dx)) { drag = null; return; }
        if (animating || !settings.flip || reduceMotion.matches) { drag = null; return; }
        const fwd = dx < 0, n = cur + (fwd ? 1 : -1) * step();
        if (n < 0 || n >= pages.length) { drag = null; return; }
        if (!isSingle()) {
          const r = book.querySelector('.spread').getBoundingClientRect(), rel = (drag.x - r.left) / r.width;
          if (fwd ? rel < .6 : rel > .4) { drag = null; return; }
        }
        drag.n = n;
        drag.fl = buildFlip(cur, n, fwd);
        animating = true;
        book.classList.add('dragging');
        try { book.setPointerCapture(e.pointerId); } catch (_) {}
      }
      drag.fl.setU(uAt(e));
    });
    function end(e, cancel) {
      if (!drag) return;
      const d = drag; drag = null;
      if (!d.fl) return;
      const fl = d.fl;
      noClick = true; setTimeout(() => { noClick = false; }, 0);
      const commit = !cancel && (fl.reverse ? fl.u < .5 : fl.u > .5);
      const target = commit ? (fl.reverse ? 0 : 1) : (fl.reverse ? 1 : 0);
      animateFlip(fl, target, 700, easeOut, () => {
        if (commit) cur = d.n;
        animating = false; book.classList.remove('dragging');
        render(); book.scrollTop = fl.scroll;
      });
    }
    book.addEventListener('pointerup', (e) => end(e, false));
    book.addEventListener('pointercancel', (e) => end(e, true));
    book.addEventListener('click', (e) => { if (noClick) { e.stopPropagation(); e.preventDefault(); } }, true);
  }

  // ---------- Форма ----------
  function openForm(r) {
    editing = r;
    formPhoto = r ? r.photo : null;
    formSticker = r ? r.sticker : null;
    $('formTitle').textContent = r ? 'Редагувати рецепт' : 'Новий рецепт';
    $('fTitle').value = r ? r.title : '';
    $('fCat').value = r ? r.category : (settings.cat || RecipeDB.CATEGORIES[0]);
    $('fIngr').value = r ? (r.ingredients || []).join('\n') : '';
    $('fSteps').value = r ? r.steps : '';
    $('fPhoto').value = '';
    $('fDelete').hidden = !r;
    drawPreview();
    drawFormStickers();
    $('modal').hidden = false;
    $('fTitle').focus();
  }

  function drawPreview() {
    const p = $('fPreview');
    p.textContent = '';
    if (formPhoto) { const im = el('img'); im.src = formPhoto; p.appendChild(im); }
    $('fPhotoDel').hidden = !formPhoto;
  }

  function drawFormStickers() {
    const box = $('fStickers');
    box.textContent = '';
    const none = el('button', 'dot none' + (formSticker ? '' : ' on'), '✕');
    none.type = 'button';
    none.onclick = () => { formSticker = null; drawFormStickers(); };
    box.appendChild(none);
    RecipeDB.STICKERS.forEach((c) => {
      const d = el('button', 'dot ' + c + (formSticker === c ? ' on' : ''));
      d.type = 'button';
      d.onclick = () => { formSticker = c; drawFormStickers(); };
      box.appendChild(d);
    });
  }

  async function submitForm(e) {
    e.preventDefault();
    const rec = Object.assign({}, editing || {}, {
      title: $('fTitle').value.trim(),
      category: $('fCat').value,
      ingredients: $('fIngr').value.split('\n').map((s) => s.trim()).filter(Boolean),
      steps: $('fSteps').value.trim(),
      photo: formPhoto,
      sticker: formSticker
    });
    if (!rec.title) return;
    const saved = await RecipeDB.save(rec);
    $('modal').hidden = true;
    all = await RecipeDB.getAll();
    applyFilters();
    // переходимо до збереженої сторінки
    const i = pages.findIndex((p) => p.type === 'recipe' && p.r.id === saved.id);
    if (i >= 0) { cur = i; render(); }
  }

  // ---------- Експорт / імпорт ----------
  async function doExport() {
    const text = await RecipeDB.exportJSON();
    const a = el('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = 'recipes-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function doImport(file) {
    if (!file) return;
    try {
      const n = await RecipeDB.importJSON(await file.text());
      alert('Імпортовано рецептів: ' + n);
      await reload();
    } catch (err) {
      alert('Не вдалося імпортувати файл: ' + err.message);
    }
    $('importFile').value = '';
  }

  // ---------- Події ----------
  function bind() {
    $('search').addEventListener('input', applyFilters);
    $('catFilter').addEventListener('change', applyFilters);
    $('stickerFilter').addEventListener('change', applyFilters);
    $('btnNew').onclick = () => openForm(null);
    $('prev').onclick = () => go(-1);
    $('next').onclick = () => go(1);
    $('form').addEventListener('submit', submitForm);
    $('fCancel').onclick = () => { $('modal').hidden = true; };
    $('fDelete').onclick = async () => {
      if (editing && confirm('Видалити рецепт «' + editing.title + '»?')) {
        await RecipeDB.remove(editing.id);
        $('modal').hidden = true;
        await reload();
      }
    };
    $('fPhoto').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try { formPhoto = await RecipeDB.compressImage(f); drawPreview(); }
      catch (err) { alert('Не вдалося обробити фото'); }
    });
    $('fPhotoDel').onclick = () => { formPhoto = null; $('fPhoto').value = ''; drawPreview(); };

    $('btnExport').onclick = doExport;
    $('btnImport').onclick = () => $('importFile').click();
    $('importFile').addEventListener('change', (e) => doImport(e.target.files[0]));

    // Клавіші ←/→ (не під час введення тексту)
    document.addEventListener('keydown', (e) => {
      if (ed && e.key === 'Escape' && $('modal').hidden && $('settings').hidden && $('account').hidden) { exitEdit(); return; }
      if (ed) return;
      if (!$('modal').hidden || !$('settings').hidden || !$('account').hidden) { if (e.key === 'Escape') { $('modal').hidden = true; $('settings').hidden = true; $('account').hidden = true; } return; }
      const t = e.target.tagName;
      if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT' || e.target.closest('.dd')) return;
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'ArrowRight') go(1);
    });

    initDrag();
    // Свайп на телефоні
    let sx = null, sy = null;
    const book = $('book');
    book.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    book.addEventListener('touchend', (e) => {
      if (sx == null || ed) return;
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      sx = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
    });

    // Зміна режиму одна/дві сторінки
    mq.addEventListener('change', () => render());
  }

  start().catch((e) => { console.error(e); alert('Помилка запуску: ' + e.message); });
})();
