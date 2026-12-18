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
  const DEFAULTS = { bg: 'ochre', fs: 100, fb: 'georgia', fh: 'script', hs: 100, age: 50, mode: 'auto', flip: true, photos: true, sort: 'date', cat: '' };
  let settings = Object.assign({}, DEFAULTS);

  function loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem(SETTINGS_KEY));
      if (s && typeof s === 'object') settings = Object.assign({}, DEFAULTS, s);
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
  }
  function changed(relayout) { saveSettings(); applySettings(); syncSettingsUI(); if (relayout) applyFilters(); }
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
    $('setFlip').onclick = () => { settings.flip = !settings.flip; changed(false); };
    $('setPhotos').onclick = () => { settings.photos = !settings.photos; changed(false); };
    $('setCat').addEventListener('change', (e) => { settings.cat = e.target.value; changed(false); });
    $('btnReset').onclick = () => { settings = Object.assign({}, DEFAULTS); changed(true); };
    $('btnWipe').onclick = async () => {
      if (!confirm('Видалити ВСІ рецепти? Цю дію неможливо скасувати.')) return;
      for (const r of all) await RecipeDB.remove(r.id);
      await reload();
    };
    $('btnSettings').onclick = () => { syncSettingsUI(); $('settings').hidden = false; };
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
    await RecipeDB.init();
    if ((await RecipeDB.count()) === 0 && Array.isArray(window.SAMPLE_RECIPES)) {
      for (const r of window.SAMPLE_RECIPES) await RecipeDB.save(Object.assign({}, r));
    }
    loadSettings();
    fillSelects();
    bind();
    bindSettings();
    document.querySelectorAll('select').forEach(enhanceSelect);
    applySettings();
    await reload();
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
    if (r.sticker) pg.appendChild(el('div', 'sticker ' + r.sticker));
    const edit = el('button', 'edit', '✎');
    edit.title = 'Редагувати';
    edit.onclick = () => openForm(r);
    pg.appendChild(edit);

    const photo = el('div', 'photo');
    if (r.photo) photo.style.backgroundImage = 'url("' + r.photo + '")';
    else photo.textContent = 'Додати фото';
    photo.onclick = () => openForm(r);
    pg.appendChild(photo);

    pg.appendChild(el('h2', null, r.title));
    pg.appendChild(el('div', 'cat', r.category || ''));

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
    pg.appendChild(pal);

    pg.appendChild(el('h3', null, 'Інгредієнти'));
    const ul = el('ul');
    (r.ingredients || []).forEach((i) => ul.appendChild(el('li', null, i)));
    pg.appendChild(ul);
    pg.appendChild(el('h3', null, 'Приготування'));
    pg.appendChild(el('div', 'steps', r.steps || ''));
    const idx = pages.indexOf(p);
    pg.appendChild(el('div', 'num', String(idx + 1)));
    return pg;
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
    if (animating) return;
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
      if (e.target.closest('button,input,textarea,select,a,label,.dd')) return;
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
      if (!$('modal').hidden || !$('settings').hidden) { if (e.key === 'Escape') { $('modal').hidden = true; $('settings').hidden = true; } return; }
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
      if (sx == null) return;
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
