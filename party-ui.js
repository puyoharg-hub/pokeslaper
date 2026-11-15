
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('service-worker.js').catch((err) => {
      console.warn('Service Workerの登録に失敗しました（画像キャッシュは無効になります）', err);
    });
  });
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const STORAGE_KEY = 'partyEditor.allPresets';

function saveAllPresetsToStorage() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(allPresets));
  } catch (e) {
    console.error('localStorageへの保存に失敗しました', e);
  }
}

function loadAllPresetsFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length === 3) return parsed;
    return null;
  } catch (e) {
    console.error('localStorageの読み込みに失敗しました', e);
    return null;
  }
}

const SAVED_PARTIES_KEY = 'partyEditor.savedParties';

function loadSavedPartiesFromStorage() {
  try {
    const raw = localStorage.getItem(SAVED_PARTIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    console.error('保存済みパーティの読み込みに失敗しました', e);
    return [];
  }
}

function saveSavedPartiesToStorage() {
  try {
    localStorage.setItem(SAVED_PARTIES_KEY, JSON.stringify(savedParties));
  } catch (e) {
    console.error('保存済みパーティの書き込みに失敗しました', e);
  }
}

let savedParties = loadSavedPartiesFromStorage();

const SAVED_POKEMON_KEY = 'partyEditor.savedPokemon';

function loadSavedPokemonFromStorage() {
  try {
    const raw = localStorage.getItem(SAVED_POKEMON_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(sp => sp && sp.entry && sp.entry.pokemonSlug);
  } catch (e) {
    console.error('保存済みポケモンの読み込みに失敗しました', e);
    return [];
  }
}

function saveSavedPokemonToStorage() {
  try {
    localStorage.setItem(SAVED_POKEMON_KEY, JSON.stringify(savedPokemon));
  } catch (e) {
    console.error('保存済みポケモンの書き込みに失敗しました', e);
  }
}

let savedPokemon = loadSavedPokemonFromStorage();
let loadTab = 'party';

const LOAD_TAB_KEY = 'partyEditor.loadTab';

function loadLoadTabFromStorage() {
  try {
    const v = localStorage.getItem(LOAD_TAB_KEY);
    return v === 'pokemon' ? 'pokemon' : 'party';
  } catch (e) {
    return 'party';
  }
}

function saveLoadTabToStorage(tab) {
  try {
    localStorage.setItem(LOAD_TAB_KEY, tab);
  } catch (e) {
    console.error('呼び出しタブの保存に失敗しました', e);
  }
}

let savedPokemonFilter = null;
let pokemonPickerMode = 'draft';

let allPresets = loadAllPresetsFromStorage() || [
  [null, null, null, null, null, null],
  [null, null, null, null, null, null],
  [null, null, null, null, null, null],
];
let currentPreset = 0;
let party = allPresets[currentPreset];

let editingSlot = null;
let editingMoveIdx = null;
let draft = null;
let dragFromIndex = null;

function emptyDraft() {
  return {
    pokemonSlug: null,
    ability: '',
    item: '',
    moves: ['', '', '', ''],
    ev: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    natureUp: null,
    natureDown: null,
  };
}

function clearDropHighlights() {
  document.querySelectorAll('.slot-drop-target, .side-btn-drop-target')
    .forEach(el => el.classList.remove('slot-drop-target', 'side-btn-drop-target'));
}

function startSlotDrag(e, i) {
  dragFromIndex = i;
  e.dataTransfer.effectAllowed = 'copyMove';
  e.dataTransfer.setData('text/plain', String(i));
  e.currentTarget.classList.add('slot-dragging');
}

function endSlotDrag() {
  dragFromIndex = null;
  document.querySelectorAll('.slot-dragging').forEach(el => el.classList.remove('slot-dragging'));
  clearDropHighlights();
}

function moveOrSwapSlot(from, to) {
  if (from === null || from === to) return;
  if (!party[from]) return;
  const tmp = party[to];
  party[to] = party[from];
  party[from] = tmp;
  renderGrid();
  saveAllPresetsToStorage();
}

function attachDropTarget(el, i) {
  el.addEventListener('dragover', (e) => {
    if (dragFromIndex === null) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  });
  el.addEventListener('dragenter', (e) => {
    if (dragFromIndex === null || dragFromIndex === i) return;
    e.preventDefault();
    clearDropHighlights();
    el.classList.add('slot-drop-target');
  });
  el.addEventListener('dragleave', (e) => {
    if (el.contains(e.relatedTarget)) return;
    el.classList.remove('slot-drop-target');
  });
  el.addEventListener('drop', (e) => {
    if (dragFromIndex === null) return;
    e.preventDefault();
    const from = dragFromIndex;
    endSlotDrag();
    moveOrSwapSlot(from, i);
  });
}

function renderGrid() {
  const grid = document.getElementById('slotGrid');
  grid.innerHTML = '';
  party.forEach((entry, i) => {
    let el;
    if (!entry) {
      el = document.createElement('div');
      el.className = 'slot-empty';
      el.addEventListener('click', () => {
        openModal(i);
      });
    } else {
      el = renderFilledCard(entry, i);
    }
    attachDropTarget(el, i);
    grid.appendChild(el);
  });
}

function renderFilledCard(entry, i) {
  const el = document.createElement('div');
  el.className = 'slot-filled';
  const p = PARTY_POKEMON_BY_SLUG[entry.pokemonSlug];
  if (!p) return el; // データ不整合ガード

  el.draggable = true;
  el.addEventListener('dragstart', (e) => startSlotDrag(e, i));
  el.addEventListener('dragend', endSlotDrag);

  const typePills = p.types.map(t =>
    `<span class="type-pill" style="background:${TYPE_COLORS[t] || '#555'}">${t}</span>`).join('');

  let statRows = '';
  const entryEvTotal = sumEv(entry.ev);
  STAT_KEYS.forEach(k => {
    const ev = entry.ev[k];
    const nat = entry.natureUp === k ? 'up' : (entry.natureDown === k ? 'down' : null);
    const rv = calcRealStat(p.base[k], ev, k, nat);
    const cls = nat === 'up' ? 'stat-up' : (nat === 'down' ? 'stat-down' : '');
    const evDisplay = (ev === 0 && entryEvTotal >= EV_MAX_TOTAL) ? 'ー' : ev;
    statRows += `<tr><td class="row-label ${cls}">${STAT_LABELS[k]}</td><td class="sf-value-cell ${cls}">${rv}</td><td class="sf-ev-cell">${evDisplay}</td></tr>`;
  });

  const item = entry.item ? findItemByName(entry.item) : null;
  const itemHtml = item
    ? `<img src="${ITEM_SPRITE_URL(item.slug, item.category)}" alt="${item.name}" loading="lazy" onerror="handleItemSpriteError(this,'${item.slug}','${item.category}')" draggable="false"><span class="sf-item-name">${item.name}</span>`
    : '－';

  const movesHtml = entry.moves.map(mName => {
    const move = mName ? findMoveByName(mName) : null;
    const iconHtml = move ? `<img class="sf-move-type-icon" src="${TYPE_ICON_URL(move.type)}" draggable="false">` : '';
    return `<div class="sf-move-cell ${mName ? '' : 'empty'}">${iconHtml}${mName || ''}</div>`;
  }).join('');

  el.innerHTML = `
  <button class="slot-remove" data-remove="${i}">&times;</button>
  <div class="sf-sprite"><img src="${BULBA_SPRITE_URL(p.dex, p.slug)}" alt="${p.name}" referrerpolicy="no-referrer" draggable="false"></div>
  <div class="sf-left">
    <div class="sf-info">
      <div class="sf-row">
        <div class="sf-box sf-name-type-box">
          <span class="sf-name-text">${p.name}</span>
          <div class="sf-type-pills">${typePills}</div>
        </div>
      </div>
      <div class="sf-box sf-ability-box ${entry.ability ? '' : 'empty'}">${entry.ability || '－'}</div>
    </div>
    <table class="sf-stat-table"><tbody>${statRows}</tbody></table>
  </div>
  <div class="sf-right-wrap">
    <div class="sf-box sf-item-box ${item ? '' : 'empty'}">${itemHtml}</div>
    <div class="sf-moves-wrap">
      <div class="sf-moves-flex">${movesHtml}</div>
    </div>
  </div>
`;
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-remove]')) return;
    openModal(i);
  });
  el.querySelector('.slot-remove').addEventListener('click', (e) => {
    e.stopPropagation();
    party[i] = null;
    renderGrid();
    saveAllPresetsToStorage();
  });
  return el;
}

function openModal(i) {
  editingSlot = i;
  const existing = party[i];
  draft = existing ? JSON.parse(JSON.stringify(existing)) : emptyDraft();

  updateNameUI();
  updateAbilityUI();
  updateItemUI();
  updateMoveUI();
  renderStatTable();

  document.getElementById('editModal').classList.add('show');
}

function closeModal() {
  document.getElementById('editModal').classList.remove('show');
  editingSlot = null;
  draft = null;
}

function saveAndClose() {
  if (draft.pokemonSlug) {
    party[editingSlot] = draft;
    renderGrid();
    saveAllPresetsToStorage();
  }
  closeModal();
}

function currentDraftPokemon() {
  return draft.pokemonSlug ? PARTY_POKEMON_BY_SLUG[draft.pokemonSlug] : null;
}

function updateNameUI() {
  const p = currentDraftPokemon();
  const nameEl = document.getElementById('npName');
  const spriteEl = document.getElementById('npSprite');
  const typesEl = document.getElementById('npTypes');

  if (p) {
    nameEl.textContent = p.name; nameEl.classList.remove('placeholder');
    spriteEl.innerHTML = `<img src="${BULBA_SPRITE_URL(p.dex, p.slug)}" alt="${p.name}" referrerpolicy="no-referrer">`;
    typesEl.innerHTML = p.types.map(t => `<span class="np-type-pill" style="background:${TYPE_COLORS[t]}">${t}</span>`).join('');
  } else {
    nameEl.textContent = 'ポケモンを選択'; nameEl.classList.add('placeholder');
    spriteEl.innerHTML = ''; typesEl.innerHTML = '';
  }
}

function updateAbilityUI() {
  const p = currentDraftPokemon();
  const combo = document.getElementById('abilityCombo');
  const input = document.getElementById('abilityInput');
  const panel = document.getElementById('abilityPanel');

  if (!p) {
    draft.ability = '';
    input.value = '';
    input.disabled = true;
    combo.classList.add('disabled');
    panel.innerHTML = '';
    return;
  }

  input.disabled = false;
  combo.classList.remove('disabled');

  // 今のポケモンで無効な特性(別のポケモンのものが残っている等)なら先頭にリセット
  if (!isValidAbilityForPokemon(p, draft.ability)) {
    draft.ability = p.abilities[0]?.name || '';
  }
  input.value = draft.ability;

  panel.innerHTML = p.abilities
    .filter(a => a.name !== draft.ability)
    .map(a => `<div class="ability-option" data-value="${a.name}">${a.name}</div>`)
    .join('');

  panel.querySelectorAll('.ability-option').forEach(el => {
    el.addEventListener('click', () => {
      draft.ability = el.dataset.value;
      updateAbilityUI();
      combo.classList.remove('open');
    });
  });
}

function updateItemUI() {
  const nameEl = document.getElementById('ipName');
  const iconEl = document.getElementById('ipIcon');
  const item = draft.item ? findItemByName(draft.item) : null;
  if (item) {
    nameEl.textContent = item.name; nameEl.classList.remove('placeholder');
    iconEl.innerHTML = `<img src="${ITEM_SPRITE_URL(item.slug, item.category)}" alt="${item.name}" loading="lazy" onerror="handleItemSpriteError(this,'${item.slug}','${item.category}')">`;
  } else {
    nameEl.textContent = 'ー'; nameEl.classList.add('placeholder'); iconEl.innerHTML = '－';
  }
}

function updateMoveUI() {
  for (let idx = 0; idx < 4; idx++) {
    const mName = draft.moves[idx];
    const nameEl = document.getElementById(`mpName${idx}`);
    const iconEl = document.getElementById(`mpIcon${idx}`);
    if (mName) {
      nameEl.textContent = mName;
      nameEl.classList.remove('placeholder');
      const move = findMoveByName(mName);
      if (move) {
        iconEl.src = TYPE_ICON_URL(move.type);
        iconEl.style.display = '';
      } else {
        iconEl.style.display = 'none';
      }
    } else {
      nameEl.textContent = 'ー';
      nameEl.classList.add('placeholder');
      iconEl.style.display = 'none';
    }
  }
}

function renderStatTable() {
  const body = document.getElementById('statTableBody');
  body.innerHTML = '';
  const p = currentDraftPokemon();
  const base = p ? p.base : { hp: '', atk: '', def: '', spa: '', spd: '', spe: '' };

  const total = sumEv(draft.ev);

  STAT_KEYS.forEach(k => {
    const ev = draft.ev[k];
    const nat = draft.natureUp === k ? 'up' : (draft.natureDown === k ? 'down' : null);
    const rv = p ? calcRealStat(base[k], ev, k, nat) : '';
    const nameCls = nat === 'up' ? 'stat-up' : (nat === 'down' ? 'stat-down' : '');
    const minusDisabled = !p || ev <= 0;
    const plusDisabled = !p || ev >= EV_MAX_EACH || total >= EV_MAX_TOTAL;
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td class="stat-name-cell ${nameCls}" data-stat="${k}" title="左クリック：上昇補正／右クリック：下降補正">${STAT_LABELS[k]}</td>
      <td><span class="base-stat-box">${base[k]}</span></td>
      <td><span class="real-stat-val ${nat === 'up' ? 'up' : nat === 'down' ? 'down' : ''}">${rv}</span></td>
      <td><input type="number" class="ev-input" data-stat="${k}" value="${ev}" min="0" max="${EV_MAX_EACH}" ${!p ? 'disabled' : ''}></td>
      <td>
        <div class="ev-step-btns">
          <button data-stat="${k}" data-delta="-1" ${minusDisabled ? 'disabled' : ''}>－</button>
          <button data-stat="${k}" data-delta="1" ${plusDisabled ? 'disabled' : ''}>＋</button>
        </div>
      </td>
    `;
    body.appendChild(tr);
  });

  document.getElementById('evTotal').textContent = total;
  document.getElementById('evRemain').textContent = EV_MAX_TOTAL - total;
  document.getElementById('evSummary').classList.toggle('over', total > EV_MAX_TOTAL);

  body.querySelectorAll('.ev-step-btns button').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!currentDraftPokemon()) return;
      const k = btn.dataset.stat, d = +btn.dataset.delta;
      const cur = draft.ev[k];
      const total = sumEv(draft.ev);
      let nv = cur + d;
      if (nv < 0) nv = 0;
      if (nv > EV_MAX_EACH) nv = EV_MAX_EACH;
      if (d > 0 && total + d > EV_MAX_TOTAL) return;
      draft.ev[k] = nv;
      renderStatTable();
    });
  });
  body.querySelectorAll('.ev-input').forEach(input => {
    input.addEventListener('change', () => {
      if (!currentDraftPokemon()) return;
      const k = input.dataset.stat;
      const otherTotal = sumEv(draft.ev) - draft.ev[k];
      let nv = parseInt(input.value, 10);
      if (isNaN(nv) || nv < 0) nv = 0;
      if (nv > EV_MAX_EACH) nv = EV_MAX_EACH;
      if (nv > EV_MAX_TOTAL - otherTotal) nv = EV_MAX_TOTAL - otherTotal;
      draft.ev[k] = nv;
      renderStatTable();
      const restored = body.querySelector(`.ev-input[data-stat="${k}"]`);
      if (restored) restored.focus();
    });
    input.addEventListener('dblclick', () => {
      if (!currentDraftPokemon()) return;
      const k = input.dataset.stat;
      const otherTotal = sumEv(draft.ev) - draft.ev[k];
      const nv = draft.ev[k] === 0 ? Math.min(EV_MAX_EACH, EV_MAX_TOTAL - otherTotal) : 0;
      draft.ev[k] = nv;
      renderStatTable();
      const restored = body.querySelector(`.ev-input[data-stat="${k}"]`);
      if (restored) restored.focus();
    });
  });
  body.querySelectorAll('.stat-name-cell').forEach(cell => {
    cell.addEventListener('click', () => {
      if (!currentDraftPokemon()) return;
      const k = cell.dataset.stat;
      if (k === 'hp') return;
      if (draft.natureDown === k) draft.natureDown = null;
      draft.natureUp = (draft.natureUp === k) ? null : k;
      if (draft.natureDown === draft.natureUp) draft.natureDown = null;
      renderStatTable();
    });
    cell.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!currentDraftPokemon()) return;
      const k = cell.dataset.stat;
      if (k === 'hp') return;
      if (draft.natureUp === k) draft.natureUp = null;
      draft.natureDown = (draft.natureDown === k) ? null : k;
      if (draft.natureDown === draft.natureUp) draft.natureUp = null;
      renderStatTable();
    });
  });
}

const ROMAJI_MAP = (() => {
  const m = { '-': 'ー' };
  const V = ['a', 'i', 'u', 'e', 'o'];
  const rows = {
    '': 'アイウエオ', k: 'カキクケコ', s: 'サシスセソ', t: 'タチツテト', n: 'ナニヌネノ',
    h: 'ハヒフヘホ', m: 'マミムメモ', r: 'ラリルレロ', g: 'ガギグゲゴ', z: 'ザジズゼゾ',
    d: 'ダヂヅデド', b: 'バビブベボ', p: 'パピプペポ'
  };
  Object.entries(rows).forEach(([c, kana]) => V.forEach((v, i) => { m[c + v] = kana[i]; }));
  m.ya = 'ヤ'; m.yu = 'ユ'; m.yo = 'ヨ'; m.wa = 'ワ'; m.wo = 'ヲ'; m.wi = 'ウィ'; m.we = 'ウェ';
  m.xa = 'ァ'; m.xi = 'ィ'; m.xu = 'ゥ'; m.xe = 'ェ'; m.xo = 'ォ';
  m.la = 'ァ'; m.li = 'ィ'; m.lu = 'ゥ'; m.le = 'ェ'; m.lo = 'ォ';
  m.xya = 'ャ'; m.xyu = 'ュ'; m.xyo = 'ョ'; m.lya = 'ャ'; m.lyu = 'ュ'; m.lyo = 'ョ';
  m.xtu = 'ッ'; m.ltu = 'ッ'; m.xtsu = 'ッ'; m.ltsu = 'ッ'; m.xwa = 'ヮ';
  const small = { ya: 'ャ', yu: 'ュ', yo: 'ョ' };
  const yoon = { k: 'キ', g: 'ギ', s: 'シ', z: 'ジ', t: 'チ', d: 'ヂ', n: 'ニ', h: 'ヒ', b: 'ビ', p: 'ピ', m: 'ミ', r: 'リ' };
  Object.entries(yoon).forEach(([c, base]) => Object.entries(small).forEach(([y, s]) => { m[c + y] = base + s; }));
  const sp = {
    shi: 'シ', sha: 'シャ', shu: 'シュ', she: 'シェ', sho: 'ショ',
    chi: 'チ', cha: 'チャ', chu: 'チュ', che: 'チェ', cho: 'チョ',
    cya: 'チャ', cyu: 'チュ', cyo: 'チョ',
    tsu: 'ツ', fu: 'フ', ji: 'ジ', ja: 'ジャ', ju: 'ジュ', je: 'ジェ', jo: 'ジョ',
    jya: 'ジャ', jyu: 'ジュ', jyo: 'ジョ', zya: 'ジャ', zyu: 'ジュ', zyo: 'ジョ',
    fa: 'ファ', fi: 'フィ', fe: 'フェ', fo: 'フォ',
    va: 'ヴァ', vi: 'ヴィ', vu: 'ヴ', ve: 'ヴェ', vo: 'ヴォ',
    thi: 'ティ', dhi: 'ディ', twu: 'トゥ', dwu: 'ドゥ',
    si: 'シ', ti: 'チ', tu: 'ツ', hu: 'フ', zi: 'ジ', di: 'ヂ', du: 'ヅ'
  };
  Object.assign(m, sp);
  return m;
})();

const ROMAJI_VOWELS = 'aiueo';

function romajiToKana(src) {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (!/[a-z\-]/.test(c)) {
      out += c;
      i += 1;
      continue;
    }
    if (c === 'n') {
      const next = src[i + 1];
      if (next === 'n' && ROMAJI_MAP[src.slice(i + 1, i + 3)] === undefined && !'aiueoy'.includes(src[i + 2] || '')) {
        out += 'ン';
        i += 2;
        continue;
      }
      if (next === 'n' && 'aiueoy'.includes(src[i + 2] || '')) {
        out += 'ン';
        i += 1;
        continue;
      }
      if (next && !'aiueoy'.includes(next) && /[a-z]/.test(next)) {
        out += 'ン';
        i += 1;
        continue;
      }
      if (next === "'") {
        out += 'ン';
        i += 2;
        continue;
      }
    }
    if (src[i + 1] === c && /[bcdfghjklmpqrstvwxyz]/.test(c)) {
      out += 'ッ';
      i += 1;
      continue;
    }
    let hit = false;
    for (let len = 4; len >= 1; len--) {
      const kana = ROMAJI_MAP[src.slice(i, i + len)];
      if (kana !== undefined) {
        out += kana;
        i += len;
        hit = true;
        break;
      }
    }
    if (!hit) {
      out += c;
      i += 1;
    }
  }
  return out;
}

function hiraganaToKatakana(str) {
  return str.replace(/[\u3041-\u3096]/g, ch => String.fromCharCode(ch.charCodeAt(0) + 0x60));
}

function normalizeName(str) {
  return hiraganaToKatakana(String(str).normalize('NFKC').toLowerCase());
}

function buildSearchMatcher(filterText) {
  const raw = hiraganaToKatakana(String(filterText || '').normalize('NFKC').toLowerCase()).trim();
  if (!raw) return null;
  const converted = romajiToKana(raw);
  const settled = converted.replace(/[a-z]+$/, '');
  if (!settled && converted) return null;
  return name => {
    const n = normalizeName(name);
    return n.includes(converted) || (settled !== '' && n.includes(settled));
  };
}

function renderPokemonGrid(filterText) {
  const grid = document.getElementById('pokemonGrid');
  const matcher = buildSearchMatcher(filterText);
  let source = PARTY_POKEMON_DB;
  if (pokemonPickerMode === 'saved') {
    const savedSlugs = new Set(savedPokemon.map(sp => sp.entry.pokemonSlug));
    source = PARTY_POKEMON_DB.filter(p => savedSlugs.has(p.slug));
  }
  const list = matcher ? source.filter(p => matcher(p.name)) : source;

  if (list.length === 0) {
    grid.innerHTML = `<div class="sub-empty-msg">該当するポケモンがいません</div>`;
    return;
  }
  grid.innerHTML = list.map(p => `
    <div class="sub-grid-item" data-slug="${p.slug}">
      <div class="sub-grid-sprite"><img src="${BULBA_SPRITE_URL(p.dex, p.slug)}" alt="${p.name}" referrerpolicy="no-referrer" loading="lazy"></div>
      <div class="sgi-name">${p.name}</div>
    </div>
  `).join('');
  grid.querySelectorAll('.sub-grid-item').forEach(el => {
    el.addEventListener('click', () => {
      const p = PARTY_POKEMON_BY_SLUG[el.dataset.slug];

      if (pokemonPickerMode === 'saved') {
        savedPokemonFilter = p.slug;
        document.getElementById('pokemonOverlay').classList.remove('show');
        renderSavedPokemonGrid();
        return;
      }

      draft.pokemonSlug = p.slug;
      draft.moves = draft.moves.map(m => (m && isValidMoveForPokemon(p, m)) ? m : '');
      updateMoveUI();
      updateNameUI();
      updateAbilityUI();
      renderStatTable();
      document.getElementById('pokemonOverlay').classList.remove('show');
    });
  });
}

function openPokemonOverlay(mode) {
  pokemonPickerMode = mode === 'saved' ? 'saved' : 'draft';
  const input = document.getElementById('pokemonSearchInput');
  input.value = '';
  renderPokemonGrid('');
  document.getElementById('pokemonOverlay').classList.add('show');
  input.focus();
}

function renderItemGrid(filterText) {
  const grid = document.getElementById('itemGrid');
  const matcher = buildSearchMatcher(filterText);
  const HIDDEN_ITEM_CATEGORIES = ['plate', 'z-crystal'];
  const VISIBLE_BERRY_NAMES = ['カゴのみ', 'ラムのみ', 'オボンのみ', '半減きのみ'];
  const HIDDEN_ITEM_NAMES = [
    'こんごうだま',
    'あいいろのたま',
    'ブレイズカセット',
    'フリーズカセット',
    'あかいいと',
    'アクアカセット',
    'かるいし',
    'はっきんだま',
    'ラッキーパンチ',
    'しらたま',
    'メタルパウダー',
    'べにいろのたま',
    'さびたたて',
    'さびたつるぎ',
    'イナズマカセット',
    'こころのしずく',
    'ふといほね',
    'こだわりハチマキ',
    'こだわりメガネ',
    'くろいヘドロ',
    'あつぞこブーツ',
    'かえんだま',
    'からぶりほけん',
    'かわらずのいし',
    'きゅうこん',
    'きよめのおふだ',
    'くっつきバリ',
    'こうこうのしっぽ',
    'しんかのきせき',
    'じゃくてんほけん',
    'じゅうでんち',
    'スピードパウダー',
    'だっしゅつパック',
    'とつげきチョッキ',
    'どくどくだま',
    'ねばりのかぎづめ',
    'ねらいのまと',
    'のどスプレー',
    'ばんのうがさ',
    'ひかりごけ',
    'びびりだま',
    'パワフルハーブ',
    'ぼうごパッド',
    'ぼうじんゴーグル',
    'ゆきだま',
    'ルームサービス'
  ];
  const visibleItems = ITEM_LIST.filter(it =>
    !HIDDEN_ITEM_CATEGORIES.includes(it.category) &&
    !HIDDEN_ITEM_NAMES.includes(it.name) &&
    (it.category !== 'berry' || VISIBLE_BERRY_NAMES.includes(it.name))
  );
  const list = matcher ? visibleItems.filter(it => matcher(it.name)) : visibleItems;

  if (list.length === 0) {
    grid.innerHTML = `<div class="sub-empty-msg">該当する道具がありません</div>`;
    return;
  }
  const sections = new Map();
  list.forEach(it => {
    const key = it.section || 'その他';
    if (!sections.has(key)) sections.set(key, []);
    sections.get(key).push(it);
  });
  grid.innerHTML = [...sections].map(([sectionName, items]) => `
    <section class="item-section">
      <h3 class="item-section-title">${sectionName}</h3>
      <div class="sub-grid item-section-grid">
        ${items.map(it => `
        <div class="sub-grid-item" data-item="${it.name}">
          <div class="sub-grid-sprite"><img src="${ITEM_SPRITE_URL(it.slug, it.category)}" alt="${it.name}" loading="lazy" onerror="handleItemSpriteError(this,'${it.slug}','${it.category}')"></div>
          <div class="sgi-name">${it.name}</div>
        </div>`).join('')}
      </div>
    </section>
  `).join('');
  grid.querySelectorAll('.sub-grid-item').forEach(el => {
    el.addEventListener('click', () => {
      draft.item = el.dataset.item;
      updateItemUI();
      document.getElementById('itemOverlay').classList.remove('show');
    });
  });
}

function openItemOverlay() {
  const input = document.getElementById('itemSearchInput');
  input.value = '';
  renderItemGrid('');
  document.getElementById('itemOverlay').classList.add('show');
  input.focus();
}

const TYPE_ORDER = [
  "ノーマル","ほのお","みず","でんき","くさ","こおり","かくとう","どく","じめん","ひこう",
  "エスパー","むし","いわ","ゴースト","ドラゴン","あく","はがね","フェアリー"
];

function renderMoveGrid(filterText) {
  const grid = document.getElementById('moveGrid');
  const matcher = buildSearchMatcher(filterText);
  const p = currentDraftPokemon();
  const source = p ? p.moves : MOVE_LIST;
  const filtered = matcher ? source.filter(m => matcher(m.name)) : source;
  const list = [...filtered].sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type));

  if (list.length === 0) {
    grid.innerHTML = `<div class="sub-empty-msg">該当する技がありません</div>`;
    return;
  }
  grid.innerHTML = list.map(m => `
    <div class="sub-grid-item" data-move="${m.name}" style="background: ${TYPE_COLORS[m.type] || 'var(--bg)'}">
      <div class="sgi-name">${m.name}</div>
    </div>
  `).join('');
  grid.querySelectorAll('.sub-grid-item').forEach(el => {
    el.addEventListener('click', () => {
      draft.moves[editingMoveIdx] = el.dataset.move;
      updateMoveUI();
      document.getElementById('moveOverlay').classList.remove('show');
    });
  });
}

function openMoveOverlay(idx) {
  editingMoveIdx = idx;
  const input = document.getElementById('moveSearchInput');
  input.value = '';
  renderMoveGrid('');
  document.getElementById('moveOverlay').classList.add('show');
  input.focus();
}

function renderSavedPartySprites(slots) {
  return slots.map(entry => {
    if (!entry) return `<div class="saved-party-sprite empty">－</div>`;
    const p = PARTY_POKEMON_BY_SLUG[entry.pokemonSlug];
    if (!p) return `<div class="saved-party-sprite empty">?</div>`;
    return `<div class="saved-party-sprite"><img src="${BULBA_SPRITE_URL(p.dex, p.slug)}" alt="${p.name}" referrerpolicy="no-referrer" loading="lazy"></div>`;
  }).join('');
}

function renderSavedPartyGrid() {
  const grid = document.getElementById('savedPartyGrid');

  if (savedParties.length === 0) {
    grid.innerHTML = `<div class="sub-empty-msg">保存済みのパーティがありません</div>`;
    return;
  }
  grid.innerHTML = savedParties.map(sp => `
    <div class="sub-grid-item saved-party-item" data-id="${sp.id}">
      <div class="saved-party-sprites">${renderSavedPartySprites(sp.slots)}</div>
      <div class="saved-party-memo">
        <span class="saved-party-memo-text" contenteditable="true" spellcheck="false" data-memo-id="${sp.id}">${escapeHtml(sp.memo || '')}</span>
      </div>
      <button class="saved-party-delete" data-delete-id="${sp.id}">&times;</button>
    </div>
  `).join('');

  grid.querySelectorAll('.saved-party-item').forEach(el => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-delete-id]')) return;
      if (e.target.closest('.saved-party-memo')) return;
      const sp = savedParties.find(s => String(s.id) === el.dataset.id);
      if (!sp) return;
      allPresets[currentPreset] = JSON.parse(JSON.stringify(sp.slots));
      party = allPresets[currentPreset];
      renderGrid();
      saveAllPresetsToStorage();
      document.getElementById('loadOverlay').classList.remove('show');
    });
  });

  grid.querySelectorAll('.saved-party-delete').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.deleteId;
      savedParties = savedParties.filter(s => String(s.id) !== id);
      saveSavedPartiesToStorage();
      renderSavedPartyGrid();
    });
  });

  grid.querySelectorAll('.saved-party-memo-text').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
    });
    el.addEventListener('blur', () => {
      const id = el.dataset.memoId;
      const sp = savedParties.find(s => String(s.id) === id);
      if (!sp) return;
      sp.memo = el.textContent.trim();
      saveSavedPartiesToStorage();
      el.scrollLeft = 0;
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        el.blur();
      }
    });
  });
}

function renderSavedPokemonGrid() {
  const grid = document.getElementById('savedPartyGrid');
  if (savedPokemonFilter && !savedPokemon.some(sp => sp.entry.pokemonSlug === savedPokemonFilter)) {
    savedPokemonFilter = null;
  }
  const list = savedPokemon.filter(sp =>
    PARTY_POKEMON_BY_SLUG[sp.entry.pokemonSlug] &&
    (!savedPokemonFilter || sp.entry.pokemonSlug === savedPokemonFilter)
  );
  updateSavedPokemonFilterUI();

  if (list.length === 0) {
    grid.innerHTML = `<div class="sub-empty-msg">保存済みのポケモンがいません。スロットのポケモンを「保存」ボタンへドラッグすると登録できます</div>`;
    return;
  }

  grid.innerHTML = list.map(sp => {
    const e = sp.entry;
    const p = PARTY_POKEMON_BY_SLUG[e.pokemonSlug];
    const item = e.item ? findItemByName(e.item) : null;
    const itemHtml = item
      ? `<img class="sp-item-icon" src="${ITEM_SPRITE_URL(item.slug, item.category)}" alt="" loading="lazy" onerror="handleItemSpriteError(this,'${item.slug}','${item.category}')"><span>${escapeHtml(item.name)}</span>`
      : `<span class="sp-none">－</span>`;
    const movesHtml = Array.from({ length: 4 }, (_, k) => {
      const mName = e.moves && e.moves[k];
      const move = mName ? findMoveByName(mName) : null;
      const iconHtml = move ? `<img class="sp-move-icon" src="${TYPE_ICON_URL(move.type)}" alt="">` : '';
      return `<div class="sp-move ${mName ? '' : 'empty'}">${iconHtml}<span>${escapeHtml(mName || '－')}</span></div>`;
    }).join('');
    return `
    <div class="sub-grid-item saved-pokemon-item" data-id="${escapeHtml(sp.id)}">
      <button class="saved-pokemon-edit" data-edit-id="${escapeHtml(sp.id)}" title="型名を編集"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button>
      <button class="saved-pokemon-delete" data-delete-id="${escapeHtml(sp.id)}">&times;</button>
      <div class="sp-head">
        <div class="sub-grid-sprite"><img src="${BULBA_SPRITE_URL(p.dex, p.slug)}" alt="${escapeHtml(p.name)}" referrerpolicy="no-referrer" loading="lazy"></div>
        <div class="sp-head-text">
          <div class="sp-typename ${sp.typeName ? '' : 'empty'}"><span class="sp-typename-text">${escapeHtml(sp.typeName || '型名')}</span></div>
        </div>
      </div>
      <div class="sp-item sp-ability-row"><span>${escapeHtml(e.ability || '－')}</span></div>
      <div class="sp-item">${itemHtml}</div>
      <div class="sp-moves">${movesHtml}</div>
    </div>`;
  }).join('');

  grid.querySelectorAll('.saved-pokemon-item').forEach(el => {
    el.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-delete-id], [data-edit-id], .sp-typename-input')) return;
      const sp = savedPokemon.find(s => String(s.id) === el.dataset.id);
      if (sp) placeSavedPokemon(sp);
    });
  });

  grid.querySelectorAll('.saved-pokemon-edit').forEach(btn => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      startTypeNameEdit(btn.closest('.saved-pokemon-item'));
    });
  });

  grid.querySelectorAll('.saved-pokemon-delete').forEach(btn => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const id = btn.dataset.deleteId;
      savedPokemon = savedPokemon.filter(s => String(s.id) !== id);
      saveSavedPokemonToStorage();
      renderSavedPokemonGrid();
    });
  });
}

function setTypeNameText(box, name) {
  box.classList.remove('editing');
  box.textContent = '';
  const span = document.createElement('span');
  span.className = 'sp-typename-text';
  span.textContent = name || '型名';
  box.appendChild(span);
  box.classList.toggle('empty', !name);
}

function startTypeNameEdit(cardEl) {
  if (!cardEl) return;
  const sp = savedPokemon.find(s => String(s.id) === cardEl.dataset.id);
  const box = cardEl.querySelector('.sp-typename');
  if (!sp || !box || box.querySelector('input')) return;

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'sp-typename-input';
  input.maxLength = 30;
  input.placeholder = '型名';
  input.spellcheck = false;
  input.value = sp.typeName || '';

  box.textContent = '';
  box.classList.remove('empty');
  box.classList.add('editing');
  box.appendChild(input);

  let cancelled = false;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (!cancelled) {
      sp.typeName = input.value.trim();
      saveSavedPokemonToStorage();
    }
    setTypeNameText(box, sp.typeName);
  };

  input.addEventListener('click', (ev) => ev.stopPropagation());
  input.addEventListener('keydown', (ev) => {
    if (ev.isComposing) return;
    if (ev.key === 'Enter') {
      ev.preventDefault();
      input.blur();
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      cancelled = true;
      input.blur();
    }
  });
  input.addEventListener('blur', finish);

  input.focus();
  input.select();
}

function placeSavedPokemon(sp) {
  const idx = party.findIndex(s => !s);
  if (idx === -1) return;
  party[idx] = JSON.parse(JSON.stringify(sp.entry));
  renderGrid();
  saveAllPresetsToStorage();
  document.getElementById('loadOverlay').classList.remove('show');
}

function updateSavedPokemonFilterUI() {
  const btn = document.getElementById('savedPokemonFilterBtn');
  const clearBtn = document.getElementById('savedPokemonFilterClearBtn');
  if (!btn || !clearBtn) return;
  const isPokemonTab = loadTab === 'pokemon';
  const p = savedPokemonFilter ? PARTY_POKEMON_BY_SLUG[savedPokemonFilter] : null;
  btn.hidden = !isPokemonTab;
  clearBtn.hidden = !isPokemonTab || !p;
  btn.textContent = p ? `ポケモン：${p.name}` : 'ポケモンで絞り込み';
}

function setLoadTab(tab) {
  loadTab = tab;
  saveLoadTabToStorage(tab);
  document.querySelectorAll('.load-tab').forEach(b => {
    b.classList.toggle('active', b.dataset.loadTab === tab);
  });
  document.getElementById('savedPartyGrid').classList.toggle('saved-pokemon-grid', tab === 'pokemon');
  if (tab === 'pokemon') {
    savedPokemonFilter = null;
    renderSavedPokemonGrid();
    if (savedPokemon.some(sp => PARTY_POKEMON_BY_SLUG[sp.entry.pokemonSlug])) {
      openPokemonOverlay('saved');
    }
  } else {
    renderSavedPartyGrid();
    updateSavedPokemonFilterUI();
  }
}

function openLoadOverlay() {
  document.getElementById('loadOverlay').classList.add('show');
  setLoadTab(loadLoadTabFromStorage());
}

document.querySelectorAll('.load-tab').forEach(b => {
  b.addEventListener('click', () => {
    if (b.dataset.loadTab === loadTab) return;
    setLoadTab(b.dataset.loadTab);
  });
});

document.getElementById('savedPokemonFilterBtn')?.addEventListener('click', () => {
  openPokemonOverlay('saved');
});
document.getElementById('savedPokemonFilterClearBtn')?.addEventListener('click', () => {
  savedPokemonFilter = null;
  renderSavedPokemonGrid();
});

document.getElementById('namePickerBtn')?.addEventListener('click', () => openPokemonOverlay('draft'));
document.getElementById('itemPickerBtn')?.addEventListener('click', openItemOverlay);
document.querySelectorAll('.move-picker-btn').forEach(btn => {
  btn.addEventListener('click', () => openMoveOverlay(+btn.dataset.moveIdx));
});

document.getElementById('abilityInput')?.addEventListener('click', () => {
  document.getElementById('abilityCombo').classList.toggle('open');
});

document.addEventListener('click', (e) => {
  const combo = document.getElementById('abilityCombo');
  if (combo && !combo.contains(e.target)) {
    combo.classList.remove('open');
  }
});


document.getElementById('savedPartyClearBtn')?.addEventListener('click', () => {
  if (loadTab === 'pokemon') {
    if (savedPokemon.length === 0) return;
    if (!window.confirm('保存済みのポケモンを全て削除します。よろしいですか？')) return;
    savedPokemon = [];
    saveSavedPokemonToStorage();
    renderSavedPokemonGrid();
    return;
  }
  if (savedParties.length === 0) return;
  if (!window.confirm('保存済みのパーティを全て削除します。よろしいですか？')) return;
  savedParties = [];
  saveSavedPartiesToStorage();
  renderSavedPartyGrid();
});

document.getElementById('pokemonSearchInput')?.addEventListener('input', (e) => renderPokemonGrid(e.target.value));
document.getElementById('itemSearchInput')?.addEventListener('input', (e) => renderItemGrid(e.target.value));
document.getElementById('moveSearchInput')?.addEventListener('input', (e) => renderMoveGrid(e.target.value));

document.getElementById('pokemonOverlay')?.addEventListener('click', (e) => {
  if (e.target.id === 'pokemonOverlay') { e.currentTarget.classList.remove('show'); }
});
document.getElementById('itemOverlay')?.addEventListener('click', (e) => {
  if (e.target.id === 'itemOverlay') { e.currentTarget.classList.remove('show'); }
});
document.getElementById('moveOverlay')?.addEventListener('click', (e) => {
  if (e.target.id === 'moveOverlay') e.currentTarget.classList.remove('show');
});
document.getElementById('loadOverlay')?.addEventListener('click', (e) => {
  if (e.target.id === 'loadOverlay') e.currentTarget.classList.remove('show');
});

document.getElementById('editModal')?.addEventListener('click', (e) => {
  if (e.target.id === 'editModal') saveAndClose();
});

// ===== サイドパネル：プリセット/保存/呼び出し/クリア/設定/モード切替 =====
function updatePresetBtnLabel() {
  const btn = document.getElementById('presetSwitchBtn');
  if (btn) btn.textContent = `プリセット ${currentPreset + 1}`;
  document.body.dataset.preset = currentPreset;
}

document.getElementById('presetSwitchBtn')?.addEventListener('click', () => {
  currentPreset = (currentPreset + 1) % allPresets.length;
  party = allPresets[currentPreset];
  updatePresetBtnLabel();
  renderGrid();
});
document.getElementById('saveBtn')?.addEventListener('click', () => {
  savedParties.push({
    id: Date.now(),
    slots: JSON.parse(JSON.stringify(party)),
    memo: '',
  });
  saveSavedPartiesToStorage();
});
(() => {
  const btn = document.getElementById('saveBtn');
  if (!btn) return;
  let flashTimer = null;
  btn.addEventListener('dragover', (e) => {
    if (dragFromIndex === null) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  });
  btn.addEventListener('dragenter', (e) => {
    if (dragFromIndex === null) return;
    e.preventDefault();
    clearDropHighlights();
    btn.classList.add('side-btn-drop-target');
  });
  btn.addEventListener('dragleave', (e) => {
    if (btn.contains(e.relatedTarget)) return;
    btn.classList.remove('side-btn-drop-target');
  });
  btn.addEventListener('drop', (e) => {
    if (dragFromIndex === null) return;
    e.preventDefault();
    btn.classList.remove('side-btn-drop-target');
    const entry = party[dragFromIndex];
    if (!entry) return;
    savedPokemon.push({
      id: Date.now() + '-' + Math.random().toString(36).slice(2, 7),
      entry: JSON.parse(JSON.stringify(entry)),
    });
    saveSavedPokemonToStorage();
    btn.textContent = '登録しました';
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { btn.textContent = '保存'; }, 1000);
  });
})();

document.getElementById('loadBtn')?.addEventListener('click', () => {
  openLoadOverlay();
});
document.getElementById('clearBtn')?.addEventListener('click', () => {
  allPresets[currentPreset] = [null, null, null, null, null, null];
  party = allPresets[currentPreset];
  renderGrid();
  saveAllPresetsToStorage();
});
document.getElementById('settingsBtn')?.addEventListener('click', () => {
  // TODO: 設定モーダルを開く（内容未定）
});

updatePresetBtnLabel();
renderGrid();
