// 旅程(檢視 + 編輯)— Trippin/Wandr 風格 v2:真實地圖、波浪小徑、點擊放大轉場、至頂鈕。
const $ = (s) => document.querySelector(s);
const DEV = ['localhost', '127.0.0.1', ''].indexOf(location.hostname) !== -1;
const DEMO = (window.DEMO_DATA || { trips: [] });
const CFG = (window.CONFIG || {});
const LS = window.localStorage;

const esc = (s) => (s ?? '').toString().replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function linkify(t) {
  t = (t ?? '').toString();
  const re = /(https?:\/\/[^\s]+)/g; let out = '', last = 0, m;
  while ((m = re.exec(t))) { out += esc(t.slice(last, m.index)); out += `<a href="${m[1].replace(/"/g, '%22')}" target="_blank" rel="noopener">開啟 ↗</a>`; last = m.index + m[1].length; }
  out += esc(t.slice(last)); return out;
}
// 把 [[img:檔名]] 標記換成圖片(檔案放 web/image/ticket/);沒放圖時 onerror 顯示佔位框,不會壞版。點圖放大。
function richText(t) {
  return linkify(t).replace(/\[\[img:([\w.\-]+)\]\]/g, (m, f) =>
    `<img class="inlineimg" src="image/ticket/${f}" alt="說明圖" loading="lazy" onclick="openNoteLightbox('image/ticket/${f}')" onerror="this.classList.add('imgmiss')"/>`);
}
const ICONS = { '每日行程': '📅', '匯率': '💱', '住宿推薦': '🏨', '美食建議': '🍜', '雨天避暑方案': '🌧️', '預算開銷': '💰', 'LCK彈性方案': '🎮', '交通指南': '🚇', '出發前預約清單': '✅', '景點重點資訊': '📌' };
const THEMES = [
  { light: '#d9f3ec', base: '#19b89a', dark: '#0c7d70', sun: '#ffc857' },
  { light: '#ffe6dd', base: '#ff7a5c', dark: '#e0563a', sun: '#ffd27a' },
  { light: '#e2f0fb', base: '#5ab0e2', dark: '#2f86bd', sun: '#ffd27a' },
  { light: '#ece8ff', base: '#8b7cf6', dark: '#6a5ad6', sun: '#ffd27a' },
  { light: '#fdeaf2', base: '#e1467c', dark: '#b92e60', sun: '#ffd27a' },
  { light: '#fff2d6', base: '#f4b740', dark: '#cf9213', sun: '#ff9f5c' },
];
function orbSvg(t) {
  return `<svg viewBox="0 0 16 16" shape-rendering="crispEdges" preserveAspectRatio="none" aria-hidden="true">
    <rect width="16" height="16" fill="${t.light}"/>
    <rect x="12" y="2" width="3" height="3" fill="${t.sun}"/>
    <rect x="2" y="3" width="3" height="1" fill="#ffffff"/><rect x="3" y="2" width="2" height="1" fill="#ffffff"/>
    <rect x="6" y="6" width="1" height="1" fill="#ffffff"/><rect x="7" y="5" width="2" height="1" fill="#ffffff"/><rect x="9" y="6" width="1" height="1" fill="#ffffff"/>
    <rect x="0" y="10" width="16" height="6" fill="${t.base}"/>
    <rect x="0" y="13" width="16" height="3" fill="${t.dark}"/>
    <rect x="3" y="9" width="3" height="1" fill="${t.base}"/><rect x="10" y="9" width="3" height="1" fill="${t.base}"/>
  </svg>`;
}

let TRIP = null, curSheet = null, mode = 'view', editModel = null, dirty = false, MAP = null;
let PENDING_TICKET_SCROLL = false;   // 從搶票通知信連結(#...&go=ticket)進來,渲染後捲到搶票說明
let USER = null;  // 登入後的帳號 { email, name };本機 DEV 用示範帳號

// 預設頭像:之後把圖檔放進 web/avatars/ 資料夾,再把「檔名」列在這裡即可,例:
// const AVATARS = ['cat.png', 'dog.png', 'bear.png'];
const AVATAR_DIR = 'avatars/';
const AVATARS = ['1-removebg-preview.png', '2-removebg-preview.png', '3-removebg-preview.png'];
let SEASON = 'summer';
let ID_TOKEN = null;  // Google 登入取得的憑證,只用在「第一次登入」換 session(本機 DEV 不需要)
let SESSION = null;   // 後端簽發的登入憑證,可維持約一週;之後每次請求都帶這個
// 各季圖釘:檔名 + 顯示尺寸 + 綠底圓心(% 相對圖釘),數字壓在圓心
const PINS = {
  spring: { file: 'pin-spring', w: 66, h: 76, cx: 49.9, cy: 37.3 },
  summer: { file: 'pin-summer', w: 66, h: 76, cx: 48.3, cy: 35.7 },
  autumn: { file: 'pin-fall',   w: 66, h: 76, cx: 48.8, cy: 37.7 },
  winter: { file: 'pin-winter', w: 66, h: 79, cx: 47.5, cy: 41.6 },
};

if (DEV) $('#env-badge').hidden = false;

// ---------- 側邊欄 + 頭像 ----------
// 依帳號固定配一隻小動物(email 雜湊 → 清單),頭像佔位與筆記作者標籤共用
const ANIMALS = ['🐶', '🐱', '🐰', '🦊', '🐻', '🐼', '🐨', '🐯', '🐮', '🐷', '🐸', '🐹', '🐤', '🐧', '🦉', '🐿️'];
// 指定名單:想固定誰用哪個圖示,在這裡加一行「'email(小寫)': '圖示'」;沒列的帳號自動從上面清單配
const ANIMAL_OVERRIDES = {
  'a20819z@gmail.com': '🦄',
  // 'leelin36942@gmail.com': '🐶',
};
function animalOf(email) {
  const s = String(email || '').toLowerCase();
  if (ANIMAL_OVERRIDES[s]) return ANIMAL_OVERRIDES[s];
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return ANIMALS[h % ANIMALS.length];
}
// ---- 頭像:跟著帳號存在後端,同旅程的人也看得到 ----
// 值的格式:'preset:檔名'(web/avatars/ 裡的預設圖)、雲端硬碟檔案 ID(自己上傳的)、data:(本機示範)
let AVATAR_OF = {};   // email(小寫)→ 頭像;登入時由後端帶回自己和旅伴的
const avatarVal = (email) => AVATAR_OF[String(email || '').toLowerCase()] || '';
function avatarUrl(v) {
  if (v.indexOf('preset:') === 0) return AVATAR_DIR + v.slice(7);
  return v.indexOf('data:') === 0 ? v : `https://drive.google.com/thumbnail?id=${encodeURIComponent(v)}&sz=w256`;
}
// 名字旁邊的小頭像(HTML);沒設定或圖片載入失敗就用小動物
function avatarTag(email) {
  const v = avatarVal(email), pet = animalOf(email);
  return v ? `<img src="${esc(avatarUrl(v))}" alt="" onerror="this.replaceWith('${pet}')" style="width:1.6em;height:1.6em;border-radius:50%;object-fit:cover;vertical-align:-.4em"/>` : pet;
}
const canSetAvatar = () => DEV || homeTrips().length > 0;   // 有旅程的人才能換(後端也會驗證)
function applyAvatar() {
  const img = $('#avatar-img'), ph = $('#avatar-ph'), em = (USER && USER.email) || 'demo', v = avatarVal(em);
  ph.textContent = animalOf(em);   // 沒選頭像時,顯示自己帳號的小動物
  if (v) {
    img.onerror = () => { img.hidden = true; ph.hidden = false; };
    img.src = avatarUrl(v); img.hidden = false; ph.hidden = true;
  } else { img.hidden = true; ph.hidden = false; }
}
function refreshSideUser() {
  $('#side-name').textContent = (USER && USER.name) || (DEV ? '本機示範' : '未登入');
  $('#side-email').textContent = (USER && USER.email) || '';
  $('#menu-chiikawa').hidden = !canSeeChiikawa();   // 隱藏頁:非指定帳號不顯示選單項目
  applyAvatar();
}
// ---- 掀頁動畫(corner fold):摺線從「頂邊 95% 寬」斜到「左邊 92% 高」(陡角度),
//      白色頁角尖端停在約 (0.8 寬, 0.5 高),邊緣帶紙張弧線。p = 動畫進度 0~1 ----
const FOLD = { D0: 88, extX: 0.95, extY: 0.92, extXd: 0.55, extYd: 0.62, tipX: 0.80, tipY: 0.50, dur: 750 };
let foldCur = 0, foldRaf = null;
function drawFold(p) {
  const W = innerWidth, H = innerHeight;
  const desk = W > 760;                              // 桌機:翻到一半就好,頁角才不會變形
  const exX = desk ? FOLD.extXd : FOLD.extX;
  const exY = desk ? FOLD.extYd : FOLD.extY;
  const DyT = desk ? Math.max(exY * H, 470) : exY * H;   // 矮視窗保底,選單項目不被摺線切到
  const Dx = FOLD.D0 + (exX * W - FOLD.D0) * p;
  const Dy = FOLD.D0 + (DyT - FOLD.D0) * p;
  const tx = (0.82 + (FOLD.tipX - 0.82) * p) * Dx;   // 尖端從按鈕形狀漸變到定位
  const ty = (0.82 + (FOLD.tipY - 0.82) * p) * Dy;
  // 摺線是直線;頁角兩側是「內凹」的紙張弧線(尖端銳利,像紙被拉緊)
  $('#menu-page').style.clipPath = `polygon(0 0, ${Dx}px 0, 0 ${Dy}px)`;
  const u1x = (Dx + tx) / 2 - 0.05 * Dx, u1y = ty / 2 - 0.05 * Dy;
  const l1x = tx / 2 - 0.05 * Dx, l1y = (ty + Dy) / 2 - 0.05 * Dy;
  $('#flap-path').setAttribute('d',
    `M${Dx} 0 Q ${u1x} ${u1y} ${tx} ${ty} Q ${l1x} ${l1y} 0 ${Dy} Z`);
}
function foldAnim(opening, done) {
  cancelAnimationFrame(foldRaf);
  const from = foldCur, to = opening ? 1 : 0;
  const ease = x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  let t0 = null;
  const step = (ts) => {
    if (!t0) t0 = ts;
    const q = Math.min((ts - t0) / FOLD.dur, 1);
    foldCur = from + (to - from) * ease(q);
    drawFold(foldCur);
    if (q < 1) foldRaf = requestAnimationFrame(step); else if (done) done();
  };
  foldRaf = requestAnimationFrame(step);
}
window.addEventListener('resize', () => {
  if ($('#menu-page').classList.contains('open')) drawFold(foldCur);
});

function openSide() {
  refreshSideUser();
  $('#menu-page').classList.add('open'); $('#menu-page').setAttribute('aria-hidden', 'false');
  $('#menu-btn').classList.add('hide');       // 點了小摺角就消失,交給摺片
  $('#page-flap').classList.add('show');
  $('#side-mask').hidden = false;
  foldAnim(true);
}
function closeSide() {
  $('#menu-page').classList.remove('open'); $('#menu-page').setAttribute('aria-hidden', 'true');
  $('#side-mask').hidden = true;
  foldAnim(false, () => {                     // 收回到角落後,恢復小摺角
    $('#menu-page').style.clipPath = 'polygon(0 0,0 0,0 0)';
    $('#page-flap').classList.remove('show');
    $('#menu-btn').classList.remove('hide');
  });
}
$('#menu-btn').onclick = openSide;
$('#side-close').onclick = closeSide;
$('#side-mask').onclick = closeSide;
$('#menu-home').onclick = () => { closeSide(); if (guardDirty()) { showLoading(); showHome(); hideLoading(); } };
$('#menu-wish').onclick = () => { closeSide(); if (guardDirty()) { showWish(); } };  // showWish 會自行管理 loading(等圖載完)
$('#menu-chiikawa').onclick = () => { closeSide(); if (guardDirty()) { showChiikawa(); } };
$('#chiikawa-back').onclick = () => { showLoading(); showHome(); hideLoading(); };
$('#wish-back').onclick = () => { showLoading(); showHome(); hideLoading(); };
$('#wish-input').oninput = () => { $('#wish-btn').disabled = !$('#wish-input').value.trim() || WISH_BUSY; };
$('#wish-btn').onclick = async () => {
  const val = $('#wish-input').value.trim();
  if (!val || WISH_BUSY || DOG_THROWING) return;
  WISH_BUSY = true; $('#wish-btn').disabled = true;
  let animRes; const animDone = new Promise(r => { animRes = r; });
  playWishThrow(() => { floatWishText(); animRes(); });   // 動畫播完 → 飄字
  try {
    await saveWishRow([nowWishStr(), val, wishUser(), '', '']);
    $('#wish-input').value = '';
    WISH_PAGE = 0; renderWishBoard();
  } catch (e) { alert('許願送出失敗:' + e.message); }
  await animDone;
  WISH_BUSY = false;
  $('#wish-btn').disabled = !$('#wish-input').value.trim();
};

// 上傳前先在瀏覽器裁成正方形 256×256,檔案小、也不會變形
function squareImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const s = Math.min(img.width, img.height), cv = document.createElement('canvas');
      cv.width = cv.height = 256;
      const g = cv.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);   // 透明背景補白
      g.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 256, 256);
      resolve(cv.toDataURL('image/jpeg', 0.88));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('無法讀取這張圖片,請換一張 JPG 或 PNG')); };
    img.src = url;
  });
}
let AVATAR_BUSY = false;
async function setAvatar(getParams) {
  if (AVATAR_BUSY) return;
  AVATAR_BUSY = true;
  const st = $('#avatar-status'); st.textContent = '儲存中…';
  try {
    const p = await getParams(), em = ((USER && USER.email) || 'demo').toLowerCase();
    if (DEV) {
      AVATAR_OF[em] = p.dataURL || (p.preset ? 'preset:' + p.preset : '');
      LS.setItem('avatar2:demo', AVATAR_OF[em]);
    } else {
      const body = p.dataURL ? { image: { mime: 'image/jpeg', dataB64: p.dataURL.split(',')[1] } } : p;
      AVATAR_OF[em] = (await apiPost('saveAvatar', body)).avatar;
    }
    applyAvatar();
    $('#avatar-modal').hidden = true;
  } catch (e) { st.textContent = '更換失敗:' + e.message; }
  AVATAR_BUSY = false;
}
function openAvatarModal() {
  const grid = $('#avatar-grid'), em = (USER && USER.email) || 'demo', cur = avatarVal(em);
  $('#avatar-modal').hidden = false;
  if (!canSetAvatar()) { grid.innerHTML = '<p class="muted" style="grid-column:1/-1;margin:4px 2px">加入旅程之後,就可以更換頭像。</p>'; return; }
  const opt = (sel, attr, title, inner) => `<button class="avatar-opt ${sel ? 'sel' : ''}" ${attr} title="${esc(title)}" aria-label="${esc(title)}">${inner}</button>`;
  const mine = cur && cur.indexOf('preset:') !== 0;
  grid.innerHTML = opt(false, 'data-up', '上傳圖片', '<span style="font-size:24px">📷</span>')
    + (mine ? opt(true, 'data-keep', '目前的頭像', `<img src="${esc(avatarUrl(cur))}" alt=""/>`) : '')
    + opt(!cur, 'data-pet', '使用小動物', `<span style="font-size:26px">${animalOf(em)}</span>`)
    + AVATARS.map((f, i) => opt(cur === 'preset:' + f, `data-f="${esc(f)}"`, '預設頭像 ' + (i + 1), `<img src="${AVATAR_DIR}${esc(f)}" alt=""/>`)).join('')
    + '<p id="avatar-status" class="muted small" style="grid-column:1/-1;margin:4px 2px">點 📷 上傳自己的圖片,新的會取代原本那張。</p>'
    + '<input id="avatar-file" type="file" accept="image/*" hidden/>';
  const file = $('#avatar-file');
  file.onchange = () => { const f = file.files[0]; file.value = ''; if (f) setAvatar(async () => ({ dataURL: await squareImage(f) })); };
  grid.querySelector('[data-up]').onclick = () => { if (!AVATAR_BUSY) file.click(); };
  if (mine) grid.querySelector('[data-keep]').onclick = () => { $('#avatar-modal').hidden = true; };
  grid.querySelector('[data-pet]').onclick = () => setAvatar(async () => ({}));
  grid.querySelectorAll('[data-f]').forEach(b => b.onclick = () => setAvatar(async () => ({ preset: b.dataset.f })));
}
$('#side-avatar').onclick = openAvatarModal;
$('#avatar-cancel').onclick = () => { $('#avatar-modal').hidden = true; };
$('#avatar-modal').onclick = (e) => { if (e.target.id === 'avatar-modal') $('#avatar-modal').hidden = true; };

// ---------- 至頂按鈕 ----------
const toTop = $('#to-top');
window.addEventListener('scroll', () => { toTop.hidden = window.scrollY < 300; });
toTop.onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });
if (window.lottie && window.TOTOP_ANIM) {
  lottie.loadAnimation({
    container: $('#to-top-anim'),
    renderer: 'svg', loop: true, autoplay: true,
    animationData: window.TOTOP_ANIM,
  });
}

// 依目前季節自動選首頁背景(北半球;3-5 春 6-8 夏 9-11 秋 其餘 冬)
(function () {
  const m = new Date().getMonth() + 1;
  const s = (m >= 3 && m <= 5) ? 'spring' : (m >= 6 && m <= 8) ? 'summer' : (m >= 9 && m <= 11) ? 'autumn' : 'winter';
  const img = document.getElementById('hero-img');
  const mq = window.matchMedia('(min-width:761px)');
  const deskName = { spring: 'spring-d', summer: 'summer-d', autumn: 'fall-d', winter: 'winter-d' }[s];
  function setSrc(){ if (img) img.src = 'bg/' + (mq.matches ? deskName : s) + '.png'; }
  setSrc();
  if (mq.addEventListener) mq.addEventListener('change', setSrc);
  else if (mq.addListener) mq.addListener(setSrc);
  SEASON = s;
  const h = document.getElementById('hero'); if (h) h.classList.add('s-' + s);
})();

// ---------- 資料來源 ----------
function homeTrips() { return DEV ? DEMO.trips : ((USER && USER.trips) || []); }   // 正式站:後端只回傳自己有參加的旅程
// 登入後呼叫:記下帳號、旅程、頭像,並清掉這台裝置上「已經沒有權限」的旅程快取
function setUser(me) {
  USER = me; AVATAR_OF = me.avatars || {};
  const keep = homeTrips().map(t => 'tcache2:' + t.spreadsheetId);
  try { Object.keys(LS).forEach(k => { if (k.indexOf('tcache2:') === 0 && keep.indexOf(k) === -1) LS.removeItem(k); }); } catch (e) {}
}
function devClone(id) {
  const c = LS.getItem('demo:' + id); if (c) { try { return JSON.parse(c); } catch (e) {} }
  const t = DEMO.trips.find(x => x.id === id); return t ? JSON.parse(JSON.stringify(t)) : null;
}
function devPersist() { if (DEV && TRIP) LS.setItem('demo:' + TRIP.id, JSON.stringify(TRIP)); }
async function loadTrip(meta) {
  if (DEV) return devClone(meta.id) || meta;
  const key = 'tcache2:' + meta.spreadsheetId;
  const fetchFresh = (async () => {
    const data = await apiRaw('dump', { spreadsheetId: meta.spreadsheetId });
    try { localStorage.setItem(key, JSON.stringify(data.sheets)); } catch (e) {}
    return data.sheets;
  })();
  let cached = null; try { const s = localStorage.getItem(key); if (s) cached = JSON.parse(s); } catch (e) {}
  if (cached) { fetchFresh.catch(() => {}); return Object.assign({}, meta, { sheets: cached }); }
  return Object.assign({}, meta, { sheets: await fetchFresh });
}
async function saveSheetRemote(name, sheet) {
  if (DEV) { TRIP.sheets[name] = sheet; devPersist(); return; }
  await apiRaw('saveSheet', { spreadsheetId: TRIP.spreadsheetId, sheetName: name, headers: sheet.headers, rows: sheet.rows });
  TRIP.sheets[name] = sheet;
  try { localStorage.setItem('tcache2:' + TRIP.spreadsheetId, JSON.stringify(TRIP.sheets)); } catch (e) {}
}

// ---------- 首頁(波浪小徑 + 腳印)----------
function showHome() {
  setHash(null);
  stopFountain();
  $('#trip-view').hidden = true; $('#wish-view').hidden = true; $('#chiikawa-view').hidden = true; $('#home-view').hidden = false;
  const trips = homeTrips();
  const items = trips.map((t, i) => {
    const th = THEMES[i % THEMES.length];
    const intro = t.intro || `${t.days || ''} 天行程,從 ${t.origin || ''} 到 ${t.dest || ''}。`;
    return `<div class="bubble" data-id="${esc(t.id)}" data-i="${i}">
      <div class="orb" data-open="${esc(t.id)}">${orbSvg(th)}<span class="code">${esc(t.dest || t.origin || '')}</span></div>
      <div class="bn">${esc(t.name)}</div><div class="bd">${esc(t.dateRange || '')}</div>
      <div class="pop"><div class="pr"><span>${esc(t.origin || '')}</span> ✈ <span>${esc(t.dest || '')}</span> · ${esc(t.days || '')}天</div>
        <div class="px">${esc(intro)}</div><button class="btn" data-open="${esc(t.id)}">查看行程 →</button></div>
    </div>`;
  });
  if (!trips.length) {   // 登入了但沒有旅程:仍可使用許願池
    $('#add-help').hidden = true;
    $('#passes').innerHTML = '<p class="add-help">目前沒有你的旅程。請旅伴把你的登入 email 加進名單,再重新整理這一頁。</p>';
    return;
  }
  items.push(`<div class="bubble add" id="addbubble"><div class="orb">＋</div><div class="bn">新增行程</div><div class="bd">建立新試算表</div></div>`);
  $('#passes').innerHTML = items.join('<span class="paw" aria-hidden="true">👣</span>');
  $('#passes').querySelectorAll('.bubble:not(.add)').forEach(el => {
    const id = el.dataset.id, th = THEMES[(+el.dataset.i) % THEMES.length];
    el.querySelectorAll('[data-open]').forEach(o => o.onclick = (e) => { e.stopPropagation(); flyToTrip(el, id, th); });
    el.onclick = () => flyToTrip(el, id, th);
  });
  $('#addbubble').onclick = () => {
    const el = $('#add-help'); el.hidden = !el.hidden;
    el.textContent = '新增行程:\n1. 把現有試算表「製作副本」當範本,填入新行程(每日行程記得填「緯度/經度」才會出現在地圖)。\n2. 複製新試算表 ID(網址 /d/ 後那段)。\n3. 在「Trippin 旅程清單」試算表新增一列,填入試算表 ID 和可看的 email,重新整理就會出現。';
  };
}

// ---------- 點擊放大轉場 ----------
async function flyToTrip(bubbleEl, id, theme) {
  if (!guardDirty()) return;
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion:reduce)').matches;
  const orb = bubbleEl.querySelector('.orb');
  const r = orb ? orb.getBoundingClientRect() : { width: 0 };
  if (reduce || !r.width) { await openTrip(id); window.scrollTo(0, 0); return; }
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const ov = document.createElement('div'); ov.className = 'fly2';
  const cp0 = `circle(0px at ${cx}px ${cy}px)`;
  ov.style.clipPath = cp0; ov.style.webkitClipPath = cp0;
  ov.innerHTML = `<span class="cloud" style="top:13%;left:9%;font-size:74px">☁</span>
    <span class="cloud" style="top:24%;right:11%;font-size:92px;color:#e7eef0">☁</span>
    <span class="cloud" style="bottom:16%;left:16%;font-size:56px;color:#e7eef0">☁</span>
    <span class="cloud" style="bottom:28%;right:18%;font-size:70px">☁</span>
    <span class="plane">✈</span><span class="fly-load">讀取中…</span>`;
  document.body.appendChild(ov);
  const R = Math.hypot(innerWidth, innerHeight);
  requestAnimationFrame(() => { const cp = `circle(${R}px at ${cx}px ${cy}px)`; ov.style.clipPath = cp; ov.style.webkitClipPath = cp; });
  window.scrollTo(0, 0);
  const started = Date.now();
  const loadTimer = setTimeout(() => { const l = ov.querySelector('.fly-load'); if (l) l.style.opacity = '1'; }, 1700);
  try { await openTrip(id); } catch (e) {}
  clearTimeout(loadTimer);
  const minMs = 1500, elapsed = Date.now() - started;
  if (elapsed < minMs) await new Promise(res => setTimeout(res, minMs - elapsed));
  ov.style.transition = 'transform .55s ease-in, opacity .5s';
  ov.style.transform = 'translateY(-110%)'; ov.style.opacity = '0';
  setTimeout(() => ov.remove(), 600);
}

$('#home-link').onclick = () => { if (guardDirty()) { showLoading(); showHome(); hideLoading(); } };
$('#back').onclick = () => { if (guardDirty()) { showLoading(); showHome(); hideLoading(); } };
function guardDirty() { return !(mode === 'edit' && dirty) || confirm('有未儲存的修改,確定離開並放棄?'); }

// ---------- 通用讀取遮罩(所有換頁/等待時顯示)----------
let LOAD_N = 0, LOAD_EL = null, LOAD_AT = 0;
function showLoading(text) {
  LOAD_N++;
  if (LOAD_EL) return;
  LOAD_AT = Date.now();
  const ov = document.createElement('div');
  ov.className = 'fly2 loading-ov';
  ov.innerHTML = `<span class="cloud" style="top:13%;left:9%;font-size:74px">☁</span>
    <span class="cloud" style="top:24%;right:11%;font-size:92px;color:#e7eef0">☁</span>
    <span class="cloud" style="bottom:16%;left:16%;font-size:56px;color:#e7eef0">☁</span>
    <span class="cloud" style="bottom:28%;right:18%;font-size:70px">☁</span>
    <span class="plane">✈</span><span class="fly-load">讀取中…</span>`;
  if (text) ov.querySelector('.fly-load').textContent = text;
  document.body.appendChild(ov);
  LOAD_EL = ov;
}
async function hideLoading() {
  if (LOAD_N > 0) LOAD_N--;
  if (LOAD_N > 0 || !LOAD_EL) return;
  const el = LOAD_EL; LOAD_EL = null;
  const wait = 500 - (Date.now() - LOAD_AT);   // 至少顯示 0.5 秒,避免閃一下
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  el.style.opacity = '0';
  setTimeout(() => el.remove(), 400);
}

// ---------- 網址狀態(重整後停留在同一行程/同一分頁)----------
function setHash(tripId, sheet) {
  const h = tripId ? '#t=' + encodeURIComponent(tripId) + (sheet ? '&s=' + encodeURIComponent(sheet) : '') : '';
  try { history.replaceState(null, '', h || location.pathname + location.search); } catch (e) {}
}
function parseHash() {
  const out = {};
  location.hash.slice(1).split('&').forEach(kv => {
    const i = kv.indexOf('=');
    if (i > 0) { try { out[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1)); } catch (e) {} }
  });
  return out;
}
async function restoreFromHash() {
  const h = parseHash();
  if (h.p === 'wish') { showWish(); return; }
  if (h.p === 'chiikawa' && canSeeChiikawa()) { showChiikawa(); return; }   // 沒權限就落到首頁
  if (h.t && homeTrips().some(t => t.id === h.t)) { await openTrip(h.t, h.s); return; }
  showHome();
}

// ---------- 功能許願池(噴泉 4x2 循環;小狗待機 4x2 循環/投幣 5x5 播一次)----------
let WISH_TIMER = null, THROW_TIMER = null, DOG_THROWING = false;
// 預先載入所有精靈圖並解碼,避免動畫開始時圖片還沒顯示(只做一次,之後走瀏覽器快取)
let WISH_ASSETS_P = null;
function preloadWishAssets() {
  if (WISH_ASSETS_P) return WISH_ASSETS_P;
  const files = ['image/fountain_spritesheet_4x2.png', 'image/dog_idle_4x2.png', 'image/throw_coins_no_well.png'];
  WISH_ASSETS_P = Promise.all(files.map(src => new Promise(resolve => {
    const img = new Image();
    const done = () => resolve();
    img.onload = () => { (img.decode ? img.decode() : Promise.resolve()).then(done, done); };
    img.onerror = done;                 // 載入失敗也放行,避免卡住 loading
    img.src = src;
  })));
  return WISH_ASSETS_P;
}
function startFountain() {
  stopFountain();
  const el = $('#fountain'), dog = $('#idle-dog');
  const pos = (i) => `${(i % 4) * 100 / 3}% ${Math.floor(i / 4) * 100}%`;
  let i = 0, j = 0, tick = 0;
  WISH_TIMER = setInterval(() => {
    tick++;
    i = (i + 1) % 8;                                  // 噴泉:每格 130ms
    el.style.backgroundPosition = pos(i);
    if (!DOG_THROWING && tick % 2 === 0) {            // 投幣中暫停待機動畫
      j = (j + 1) % 8; dog.style.backgroundPosition = pos(j);
    }
  }, 130);
}
function stopFountain() {
  if (WISH_TIMER) { clearInterval(WISH_TIMER); WISH_TIMER = null; }
  if (THROW_TIMER) { clearInterval(THROW_TIMER); THROW_TIMER = null; }
  DOG_THROWING = false; WISH_BUSY = false;
  const dog = $('#idle-dog');
  if (dog) { dog.classList.remove('throw'); dog.style.backgroundPosition = '0% 0%'; }
  const fl = $('#wish-float'); if (fl) fl.hidden = true;
}
// 許願:投幣 5x5 共 25 格,只播一次,播完換回待機循環,結束時呼叫 onDone
function playWishThrow(onDone) {
  if (DOG_THROWING) { if (onDone) onDone(); return; }
  DOG_THROWING = true;
  const dog = $('#idle-dog');
  dog.classList.add('throw');
  dog.style.backgroundPosition = '0% 0%';
  let k = 0;
  THROW_TIMER = setInterval(() => {
    k++;
    if (k >= 25) {
      clearInterval(THROW_TIMER); THROW_TIMER = null;
      dog.classList.remove('throw');
      dog.style.backgroundPosition = '0% 0%';   // 回到待機第 1 格,循環由主計時器接手
      DOG_THROWING = false;
      if (onDone) onDone();
      return;
    }
    dog.style.backgroundPosition = `${(k % 5) * 25}% ${Math.floor(k / 5) * 25}%`;
  }, 110);
}

// ---------- 許願資料(所有登入的人共用;正式站走後端的 wishes / addWish)----------
let WISHES = [], WISH_PAGE = 0, WISH_BUSY = false;
const wishUser = () => (USER && (USER.name || USER.email)) || '訪客';   // 只有本機示範用;正式站由後端依登入帳號填
function nowWishStr() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
async function loadWishes() {
  if (DEV) { try { WISHES = JSON.parse(LS.getItem('wishes')) || []; } catch (e) { WISHES = []; } return; }
  WISHES = (await apiPost('wishes')).rows || [];
}
async function saveWishRow(row) {
  if (DEV) { WISHES.push(row); LS.setItem('wishes', JSON.stringify(WISHES)); return; }
  WISHES = (await apiPost('addWish', { text: row[1] })).rows || [];   // 後端只新增一列,不會動到別人的願望
}

// ---------- 願望看板(最新在上,每頁 10 筆)----------
function renderWishBoard() {
  const list = WISHES.slice().reverse();
  const pages = Math.max(1, Math.ceil(list.length / 10));
  if (WISH_PAGE >= pages) WISH_PAGE = pages - 1;
  const rows = list.slice(WISH_PAGE * 10, WISH_PAGE * 10 + 10);
  const stamp = v => { const t = String(v == null ? '' : v).trim(); return t ? `<span class="wb-ok">${esc(t)}</span>` : '<span class="wb-no">─</span>'; };  // 直接顯示格子內容(表情/文字),空的才 ─
  const short = s => (s || '').replace(/^\d{4}-/, '').slice(0, 11);   // 顯示 MM-DD HH:mm
  $('#wb-rows').innerHTML = rows.length ? rows.map(w => `
    <div class="wb-row"><span class="wb-pin"></span>
      <span class="wd">${esc(short(w[0]))}</span>
      <span class="wc" title="${esc(w[1])}">${esc(w[1])}</span>
      <span class="wu" title="${esc(w[2])}">${esc(w[2])}</span>
      <span class="ws">${stamp(w[3])}</span>
      <span class="ws">${stamp(w[4])}</span>
    </div>`).join('') : '<p class="wb-empty">還沒有願望,當第一個許願的人!</p>';
  $('#wb-info').textContent = (WISH_PAGE + 1) + ' / ' + pages;
}
async function loadWishBoard() {
  $('#wb-rows').innerHTML = '<p class="wb-empty">載入中…</p>';
  try { await loadWishes(); } catch (e) { $('#wb-rows').innerHTML = '<p class="wb-empty">讀取失敗:' + esc(e.message) + '</p>'; return; }
  renderWishBoard();
}
$('#wb-prev').onclick = () => { if (WISH_PAGE > 0) { WISH_PAGE--; renderWishBoard(); } };
$('#wb-next').onclick = () => { const pages = Math.ceil(WISHES.length / 10); if (WISH_PAGE < pages - 1) { WISH_PAGE++; renderWishBoard(); } };

// ---------- 「心願已送達」飄字:整串字沿波浪曲線(約1.5個波)從雕像右上方出發,騎在波浪上一路往右滑行、右邊界淡出 ----------
function floatWishText() {
  const el = $('#wish-float'), box = $('#fountain');
  el.innerHTML = '心願已送達'.split('').map(ch => `<span>${ch}</span>`).join('');
  el.hidden = false; el.style.opacity = 1;
  el.style.left = '0'; el.style.top = '0'; el.style.transform = 'none';   // 交給各字自行定位
  const spans = el.children;
  const W = box.clientWidth, H = box.clientHeight;
  const fs = parseFloat(getComputedStyle(spans[0]).fontSize) || 20;
  const spacing = Math.max(fs * 1.15, W * 0.032);   // 字距
  const baseY = H * 0.26;                            // 波浪中線(與雕像上緣齊高)
  const amp = Math.max(12, H * 0.075);              // 振幅
  const startX = W * 0.58;                           // 起點:小狗雕像右側
  const endX = W + spacing * spans.length + 20;      // 終點:整串飄出右邊界
  const dist = endX - startX;
  const k = (2 * Math.PI * 1.5) / dist;             // 全程約 1.5 個波
  const waveY = (x) => baseY + amp * Math.sin(k * (x - startX) - Math.PI / 2); // 起點在波峰(字先高後下沉)
  const DUR = 2600;
  let t0 = null;
  const step = (ts) => {
    if (!t0) t0 = ts;
    const p = (ts - t0) / DUR;
    if (p >= 1) { el.hidden = true; return; }
    const head = startX + dist * p;                  // 領頭字(達,最右)目前的 x
    el.style.opacity = p > .82 ? (1 - p) / .18 : 1;  // 尾段淡出
    for (let i = 0; i < spans.length; i++) {
      const cx = head - (spans.length - 1 - i) * spacing; // 心在最左、達在最右(閱讀順序正確)
      const s = spans[i].style;
      s.position = 'absolute';
      s.left = cx + 'px';
      s.top = (waveY(cx) - fs / 2) + 'px';
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
async function showWish() {
  try { history.replaceState(null, '', '#p=wish'); } catch (e) {}
  $('#home-view').hidden = true; $('#trip-view').hidden = true; $('#chiikawa-view').hidden = true; $('#wish-view').hidden = false;
  window.scrollTo(0, 0);
  showLoading();
  try { await preloadWishAssets(); }           // 等噴泉/小狗/投幣三張圖都載入解碼完
  finally { startFountain(); hideLoading(); }   // 圖備妥才開始動畫、收掉 loading
  loadWishBoard();                              // 看板資料另外載入,不擋動畫
}

// ---------- 吉伊卡哇圖鑑(隱藏頁:只有 CHIIKAWA_VIEWERS 的登入者看得到選單項目)----------
const CHIIKAWA_VIEWERS = ['a20819z@gmail.com'];   // 要加人就往這裡加(小寫)
const canSeeChiikawa = () => DEV || CHIIKAWA_VIEWERS.indexOf(((USER && USER.email) || '').toLowerCase()) !== -1;
function showChiikawa() {
  if (!canSeeChiikawa()) { showHome(); return; }
  try { history.replaceState(null, '', '#p=chiikawa'); } catch (e) {}
  stopFountain();
  $('#home-view').hidden = true; $('#trip-view').hidden = true; $('#wish-view').hidden = true; $('#chiikawa-view').hidden = false;
  window.scrollTo(0, 0);
  CK_EDIT = false;
  loadChiikawa().then(renderChiikawa)
    .catch(e => { $('#chiikawa-body').innerHTML = '<p class="muted">讀取圖鑑失敗:' + esc(e.message) + '</p>'; });
}
// 圖鑑資料:存在第一個行程試算表的「圖鑑」工作表,後端只回傳給 CHIIKAWA_VIEWERS;讀一次就留在記憶體
let CHIIKAWA_DATA = null;   // { headers, rows }
let CK_ITEMS = [];          // 每筆商品 { i, r(原始列), no, tab, role, type, name, img, size, got }
const ckGet = (r, n) => { const i = (CHIIKAWA_DATA.headers || []).indexOf(n); return i === -1 ? '' : (r[i] || ''); };
function ckFill(x) {   // 由原始列算出畫面要用的欄位
  const r = x.r;
  Object.assign(x, { no: ckGet(r, '編號'), tab: ckGet(r, '分頁') || ckGet(r, '角色') || '未分類', role: ckGet(r, '角色'), type: ckGet(r, '類型'),
    name: ckGet(r, '名稱'), img: ckGet(r, '圖片'), size: ckGet(r, '尺寸'), got: ckOn(ckGet(r, '已收集')) });
  return x;
}
async function loadChiikawa(force) {
  if (CHIIKAWA_DATA && !force) return CHIIKAWA_DATA;
  if (DEV) {   // 本機示範:放幾筆假資料試版面(真資料只放在雲端試算表,不進 git)
    CHIIKAWA_DATA = { headers: ['編號', '分頁', '角色', '類型', '名稱', '貨號', '圖片', '網址', '尺寸', '日韓名', '備註', '已收集'],
      rows: [['1', '吉伊', '吉伊', '吊娃', '基礎小腳', '', '', '', '110x90x55', '', '', 'V'], ['2', '吉伊', '吉伊', '吊娃', '樂園迷你', '', '', '', '90x70x50', '', '', ''],
        ['3', '吉伊', '吉伊', '娃', '小腳S娃', '', '', '', '200x150x100', '', '', ''], ['4', '小八', '小八', '吊娃', '基礎小腳', '', '', '', '110x90x55', '', '', ''],
        ['5', '其他角色', '甲蟲', '', '基礎', '', '', '', '80x70x50', '', '', '']] };
  } else {
    showLoading();
    try { CHIIKAWA_DATA = await apiPost('chiikawa'); }
    finally { hideLoading(); }
  }
  CK_ITEMS = (CHIIKAWA_DATA.rows || []).map((r, i) => ckFill({ i, r }));
  return CHIIKAWA_DATA;
}

// ---------- 圖鑑畫面(仿原圖鑑:類型導覽列 + 角色圓圈 + 分類卡片格)----------
// 平常只能看;按右上「✎ 修改」進入編輯模式,才能點卡片切換已收集、點 ✎ 改資料。各分類標題右邊的 ＋ 隨時可新增商品。
const CK_TABS = ['吉伊', '小八', '兔兔', '小桃', '師傅', '栗子', '獅薩', '古本', '其他角色'];
const CK_LABEL = { 吉伊: '吉', 小八: '八', 兔兔: '兔', 小桃: '桃', 師傅: '師', 栗子: '栗', 獅薩: '獅', 古本: '古', 其他角色: '★' };
const CK_COLOR = { 吉伊: '#f2a7b8', 小八: '#7aa9d9', 兔兔: '#e8c46a', 小桃: '#b9a6e0', 師傅: '#c9a27a', 栗子: '#d8a35d', 獅薩: '#e0b04a', 古本: '#e59aa6', 其他角色: '#8fc7a6' };
const CK_DEFAULT_IMG = 'image/demo.png';   // 沒填圖片時的預設圖
const ckOn = (v) => !!String(v || '').trim() && !/^(false|0|n|no|否)$/i.test(String(v).trim());
let CK_TAB = (() => { try { return LS.getItem('ckTab') || '吉伊'; } catch (e) { return '吉伊'; } })();
let CK_EDIT = false;   // 編輯模式(切換角色就自動關閉)
// 篩選:all=全部 / got=已收集 / miss=未收集(記在本機,下次開啟沿用)
const CK_FILTERS = [['all', '全部'], ['got', '已收集'], ['miss', '未收集']];
let CK_FILTER = (() => { try { const v = LS.getItem('ckFilter'); return CK_FILTERS.some(f => f[0] === v) ? v : 'all'; } catch (e) { return 'all'; } })();
const ckPass = (x) => CK_FILTER === 'all' || (CK_FILTER === 'got' ? x.got : !x.got);
const ckFilterLabel = () => (CK_FILTERS.find(f => f[0] === CK_FILTER) || CK_FILTERS[0])[1];
function ckGroups(list) {   // 依類型(其他角色依角色)分組,保留原始順序
  const groups = [];
  list.forEach(x => { const g = ckGroup(x); let o = groups.find(z => z.name === g); if (!o) groups.push(o = { name: g, list: [] }); o.list.push(x); });
  return groups;
}
const ckTabs = () => CK_TABS.concat([...new Set(CK_ITEMS.map(x => x.tab))].filter(t => CK_TABS.indexOf(t) === -1));
const ckIsOther = (tab) => tab === '其他角色';
const ckGroup = (x) => (ckIsOther(x.tab) ? x.role : x.type) || x.type || x.role || '未分類';   // 「其他角色」沒有類型,用角色分組
const ckCount = (list) => `${list.filter(x => x.got).length}/${list.length}`;

function renderChiikawa() {
  const tabs = ckTabs();
  if (tabs.indexOf(CK_TAB) === -1) CK_TAB = tabs[0];
  const color = CK_COLOR[CK_TAB] || 'var(--green)';
  const mine = CK_ITEMS.filter(x => x.tab === CK_TAB);
  // 分組用完整清單(計數不受篩選影響),卡片只顯示符合篩選的;篩選後沒卡片的分類整段隱藏
  const groups = ckGroups(mine).map(g => Object.assign(g, { shown: g.list.filter(ckPass) })).filter(g => CK_FILTER === 'all' || g.shown.length);

  const tabHtml = tabs.map(t => {
    const list = CK_ITEMS.filter(x => x.tab === t), pct = list.length ? list.filter(x => x.got).length / list.length * 100 : 0;
    return `<button class="ck-tab${t === CK_TAB ? ' active' : ''}" data-tab="${esc(t)}">
      <span class="ck-ring" style="--c:${CK_COLOR[t] || 'var(--green)'};--p:${pct.toFixed(1)}%"><span class="ck-face">${esc(CK_LABEL[t] || t.slice(0, 1))}</span></span>
      <span class="ck-tn">${esc(t)}</span><span class="ck-tc" data-tc="${esc(t)}">${ckCount(list)}</span></button>`;
  }).join('');

  const navHtml = groups.map((g, k) => `<button class="ck-nav-i" data-go="${k}">${esc(g.name)}</button>`).join('');
  const secHtml = groups.map((g, k) => `<section class="ck-sec" id="ck-sec-${k}" data-g="${esc(g.name)}">
      <div class="ck-h"><span>${esc(g.name)} <span class="ck-hc">(${ckCount(g.list)})</span></span>
        <button class="ck-add" data-add="${esc(g.name)}" title="在「${esc(g.name)}」新增商品" aria-label="新增商品">＋</button></div>
      <div class="ck-grid">${g.shown.map(ckCardHtml).join('')}</div>
    </section>`).join('');

  $('#chiikawa-body').innerHTML = `
    <nav class="ck-nav">${navHtml}</nav>
    <div class="ck-tabs">${tabHtml}</div>
    <div class="ck-bar${CK_EDIT ? ' editing' : ''}">
      <span class="ck-bar-t">${esc(CK_TAB)} <span class="ck-hc" data-tc-bar>(${ckCount(mine)})</span></span>
      <span class="ck-bar-r">
        ${CK_EDIT ? '<button class="btn-ghost ck-reset" id="ck-reset">↺ 清空收集</button>' : ''}
        <button class="btn ck-edit" id="ck-edit">${CK_EDIT ? '✔ 完成' : '✎ 修改'}</button>
      </span>
    </div>
    <div class="ck-filter">
      <span class="ck-seg" role="group" aria-label="篩選">${CK_FILTERS.map(([k, t]) => `<button class="ck-f${k === CK_FILTER ? ' active' : ''}" data-filter="${k}" aria-pressed="${k === CK_FILTER}">${t}</button>`).join('')}</span>
      <button class="btn-ghost ck-pdf" id="ck-pdf" title="把目前角色、目前篩選的內容匯出成 PDF">🖨 匯出 PDF</button>
    </div>
    <p class="ck-status muted small" id="ck-status">${CK_EDIT ? '編輯中:點卡片切換已收集,點 ✎ 修改商品資料' : '按「✎ 修改」後才能勾選已收集、編輯商品'}</p>
    <div class="ck-secs${CK_EDIT ? ' editing' : ''}" style="--c:${color}">${secHtml || (mine.length
      ? `<p class="muted">「${esc(CK_TAB)}」沒有${esc(ckFilterLabel())}的項目</p>`
      : `<p class="muted">這個角色還沒有資料 <button class="ck-add" data-add="" aria-label="新增商品">＋</button></p>`)}</div>`;
}
function ckCardHtml(x) {
  return `<div class="ck-card${x.got ? ' on' : ''}${x.no ? '' : ' nono'}" data-i="${x.i}" role="button" tabindex="0"${x.no ? '' : ' title="缺少編號,無法記錄收集"'}>
    <span class="ck-check" aria-hidden="true">✔</span>
    ${x.no ? `<button class="ck-pen" data-pen="${x.i}" title="修改商品資料" aria-label="修改商品資料">✎</button>` : ''}
    <img src="${esc(x.img || CK_DEFAULT_IMG)}" alt="" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='${CK_DEFAULT_IMG}'">
    <span class="ck-name">${esc(x.name || '(未命名)')}</span><span class="ck-size">${esc(x.size)}</span></div>`;
}
function ckRefreshCounts() {   // 勾選後只更新數字與圓圈進度,不整頁重畫
  ckTabs().forEach(t => {
    const list = CK_ITEMS.filter(x => x.tab === t), el = document.querySelector(`[data-tc="${CSS.escape(t)}"]`);
    if (el) { el.textContent = ckCount(list); el.parentNode.querySelector('.ck-ring').style.setProperty('--p', (list.length ? list.filter(x => x.got).length / list.length * 100 : 0).toFixed(1) + '%'); }
  });
  const bar = document.querySelector('[data-tc-bar]'); if (bar) bar.textContent = `(${ckCount(CK_ITEMS.filter(x => x.tab === CK_TAB))})`;
  document.querySelectorAll('.ck-sec[data-g]').forEach(sec => {   // 用資料算(畫面上可能只有篩選後的卡片)
    const el = sec.querySelector('.ck-hc');
    if (el) el.textContent = `(${ckCount(CK_ITEMS.filter(x => x.tab === CK_TAB && ckGroup(x) === sec.dataset.g))})`;
  });
}

// 勾選先改畫面,0.8 秒內的連續點擊合併成一次寫回;失敗就還原
let CK_PENDING = {}, CK_TIMER = null, CK_SAVING = 0;
function ckSetStatus(t) { const el = $('#ck-status'); if (el) el.textContent = t; }
function ckQueue(x) { CK_PENDING[x.no] = x.got; clearTimeout(CK_TIMER); CK_TIMER = setTimeout(ckFlush, 800); ckSetStatus('儲存中…'); }
function ckSetGot(x, got) { x.got = got; const i = CHIIKAWA_DATA.headers.indexOf('已收集'); if (i !== -1) x.r[i] = got ? 'V' : ''; }
async function ckFlush() {
  clearTimeout(CK_TIMER); CK_TIMER = null;
  const batch = CK_PENDING; CK_PENDING = {};
  const items = Object.keys(batch).map(no => ({ no, got: batch[no] }));
  if (!items.length) return;
  CK_SAVING++;
  try {
    if (!DEV) await apiPost('chiikawaCollect', { items });
    if (CK_SAVING === 1 && !CK_TIMER) ckSetStatus('已儲存 ✔');   // 最後一批存完才顯示
  } catch (e) {
    items.forEach(it => CK_ITEMS.filter(x => x.no === it.no).forEach(x => ckSetGot(x, !it.got)));   // 還原
    if (!$('#chiikawa-view').hidden) renderChiikawa();
    ckSetStatus('儲存失敗,已還原:' + e.message);
  } finally { CK_SAVING--; }
}
window.addEventListener('beforeunload', (e) => { if (CK_TIMER || CK_SAVING) { ckFlush(); e.preventDefault(); e.returnValue = ''; } });

// ---------- 新增 / 修改商品(共用同一個表單)----------
function ckOpenForm(x, group) {
  const isNew = !x, tab = isNew ? CK_TAB : x.tab, other = ckIsOther(tab);
  const v = (n) => isNew ? '' : ckGet(x.r, n);
  const groupField = other ? '角色' : '類型';
  const groupVal = isNew ? (group || '') : v(groupField);
  const opts = [...new Set(CK_ITEMS.filter(z => z.tab === tab).map(z => other ? z.role : z.type).filter(Boolean))];
  const ov = document.createElement('div');
  ov.className = 'nmodal ck-modal';
  ov.innerHTML = `
    <div class="nmodal-card">
      <div class="nmodal-title">${isNew ? '＋ 新增商品' : '✎ 修改商品'} — ${esc(tab)}${isNew ? '' : ` <span class="muted small">#${esc(x.no)}</span>`}</div>
      <div class="nmodal-sec">${groupField}</div>
      <input id="ckf-group" list="ckf-groups" value="${esc(groupVal)}" placeholder="例:${esc(opts[0] || '吊娃')}"/>
      <datalist id="ckf-groups">${opts.map(o => `<option value="${esc(o)}">`).join('')}</datalist>
      <div class="nmodal-sec">名稱 <span class="muted small">(必填)</span></div>
      <input id="ckf-name" maxlength="100" value="${esc(v('名稱'))}"/>
      <div class="ck-form-row">
        <div><div class="nmodal-sec">貨號</div><input id="ckf-code" maxlength="60" value="${esc(v('貨號'))}"/></div>
        <div><div class="nmodal-sec">尺寸</div><input id="ckf-size" maxlength="60" value="${esc(v('尺寸'))}" placeholder="110x90x55"/></div>
      </div>
      <div class="nmodal-sec">圖片網址 <span class="muted small">(留空顯示預設圖)</span></div>
      <div class="ck-form-img"><img id="ckf-prev" src="${esc(v('圖片') || CK_DEFAULT_IMG)}" alt="" onerror="this.src='${CK_DEFAULT_IMG}'"/><input id="ckf-img" value="${esc(v('圖片'))}" placeholder="https://…"/></div>
      <div class="nmodal-sec">商品網址</div>
      <input id="ckf-url" value="${esc(v('網址'))}" placeholder="https://…"/>
      <div class="nmodal-sec">日韓名</div>
      <input id="ckf-jp" maxlength="200" value="${esc(v('日韓名'))}"/>
      <div class="nmodal-sec">備註</div>
      <input id="ckf-note" maxlength="300" value="${esc(v('備註'))}"/>
      <div class="nmodal-btns">
        <button id="ckf-cancel" class="btn-ghost">取消</button>
        <button id="ckf-save" class="btn">${isNew ? '＋ 新增' : '儲存'}</button>
      </div>
      <p id="ckf-status" class="muted small" hidden></p>
    </div>`;
  document.body.appendChild(ov);
  const q = (s) => ov.querySelector(s);
  ov.onclick = (e) => { if (e.target === ov) ov.remove(); };
  q('#ckf-cancel').onclick = () => ov.remove();
  q('#ckf-img').oninput = () => { q('#ckf-prev').src = q('#ckf-img').value.trim() || CK_DEFAULT_IMG; };
  q('#ckf-name').focus();
  q('#ckf-save').onclick = async () => {
    const st = q('#ckf-status');
    const item = { 名稱: q('#ckf-name').value.trim(), 貨號: q('#ckf-code').value.trim(), 尺寸: q('#ckf-size').value.trim(),
      圖片: q('#ckf-img').value.trim(), 網址: q('#ckf-url').value.trim(), 日韓名: q('#ckf-jp').value.trim(), 備註: q('#ckf-note').value.trim() };
    item[groupField] = q('#ckf-group').value.trim();
    if (!item.名稱) { st.hidden = false; st.textContent = '請填寫名稱'; q('#ckf-name').focus(); return; }
    if (isNew) { item.分頁 = tab; if (!other) item.角色 = tab; }
    q('#ckf-save').disabled = true; st.hidden = false; st.textContent = '儲存中…';
    try {
      let row;
      if (DEV) {   // 本機示範:只改記憶體
        const h = CHIIKAWA_DATA.headers;
        row = isNew ? h.map(n => n === '編號' ? String(Math.max(0, ...CK_ITEMS.map(z => +z.no || 0)) + 1) : (item[n] || '')) : x.r.map((c, j) => item[h[j]] !== undefined ? item[h[j]] : c);
      } else {
        row = (await apiPost(isNew ? 'chiikawaAdd' : 'chiikawaUpdate', isNew ? { item } : { no: x.no, item })).row;
      }
      ckSyncHeaders(row);
      if (isNew) { const n = { i: CK_ITEMS.length, r: row }; CHIIKAWA_DATA.rows.push(row); CK_ITEMS.push(ckFill(n)); }
      else { x.r = row; CHIIKAWA_DATA.rows[x.i] = row; ckFill(x); }
      ov.remove();
      renderChiikawa();
      ckSetStatus(isNew ? `已新增「${item.名稱}」✔` : `已更新「${item.名稱}」✔`);
    } catch (e) {
      q('#ckf-save').disabled = false; st.textContent = '儲存失敗:' + e.message;
    }
  };
}
function ckSyncHeaders(row) {   // 後端回傳的列可能比前端多一欄(例如剛自動補上「已收集」)
  while (CHIIKAWA_DATA.headers.length < row.length) CHIIKAWA_DATA.headers.push('');
}

// ---------- 匯出 PDF:只印目前角色 + 目前篩選的內容,用瀏覽器列印「另存為 PDF」----------
async function ckExportPdf() {
  const mine = CK_ITEMS.filter(x => x.tab === CK_TAB);
  const groups = ckGroups(mine).map(g => Object.assign(g, { shown: g.list.filter(ckPass) })).filter(g => g.shown.length);
  const total = groups.reduce((n, g) => n + g.shown.length, 0);
  if (!total) { ckSetStatus(`「${CK_TAB}」沒有${ckFilterLabel()}的項目可以匯出`); return; }
  const d = new Date(), pad = (n) => String(n).padStart(2, '0');
  const today = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const pct = (list) => list.length ? Math.round(list.filter(x => x.got).length / list.length * 100) : 0;
  const color = CK_COLOR[CK_TAB] || '#46c5a1';
  // 卡片:左上方框(已收集打勾、未收集留空可手寫打勾)、圖、名稱、尺寸
  const card = (x) => `<div class="ckp-card${x.got ? ' on' : ''}"><span class="ckp-box">${x.got ? '✔' : ''}</span>
      <div class="ckp-img"><img src="${esc(x.img || CK_DEFAULT_IMG)}" alt="" onerror="this.onerror=null;this.src='${CK_DEFAULT_IMG}'"></div>
      <div class="ckp-name">${esc(x.name || '(未命名)')}</div>${x.size ? `<div class="ckp-size">${esc(x.size)}</div>` : ''}</div>`;
  let box = $('#ck-print'); if (box) box.remove();
  box = document.createElement('div');
  box.id = 'ck-print';
  box.style.setProperty('--c', color);
  box.innerHTML = `<header class="ckp-head">
      <div class="ckp-badge">${esc(CK_LABEL[CK_TAB] || CK_TAB.slice(0, 1))}</div>
      <div class="ckp-hd"><div class="ckp-kicker">吉伊卡哇圖鑑</div><div class="ckp-title">${esc(CK_TAB)}</div>
        <div class="ckp-meta"><span>篩選:${esc(ckFilterLabel())}</span><span>本份 ${total} 項</span><span>${today}</span></div></div>
      <div class="ckp-prog"><div class="ckp-pct">${pct(mine)}<small>%</small></div>
        <div class="ckp-bar"><i style="width:${pct(mine)}%"></i></div><div class="ckp-pn">已收集 ${ckCount(mine)}</div></div>
    </header>
    ${groups.map(g => `<section class="ckp-sec"><div class="ckp-h"><span class="ckp-hn">${esc(g.name)}</span>
        <span class="ckp-hbar"><i style="width:${pct(g.list)}%"></i></span><span class="ckp-hc">${ckCount(g.list)}</span></div>
      <div class="ckp-grid">${g.shown.map(card).join('')}</div></section>`).join('')}`;
  document.body.appendChild(box);
  // 頁首/頁碼用 @page 邊界區塊(Chrome 131+ / Edge 131+;不支援的瀏覽器會忽略)
  let pg = $('#ck-print-page'); if (pg) pg.remove();
  pg = document.createElement('style');
  pg.id = 'ck-print-page';
  const cssStr = (t) => '"' + String(t).replace(/["\\]/g, '\\$&') + '"';
  pg.textContent = `@media print{@page{size:A4;margin:14mm 11mm 13mm;
    @top-left{content:${cssStr('吉伊卡哇圖鑑 · ' + CK_TAB + ' · ' + ckFilterLabel())};font:9px sans-serif;color:#999}
    @top-right{content:${cssStr(today)};font:9px sans-serif;color:#999}
    @bottom-center{content:counter(page) " / " counter(pages);font:9px sans-serif;color:#999}}}`;
  document.head.appendChild(pg);
  ckSetStatus('準備匯出中…');
  // 等圖片載入完(最多 8 秒)才開列印視窗,避免 PDF 出現空白圖
  await Promise.race([
    Promise.all([...box.querySelectorAll('img')].map(img => img.complete ? 0 : new Promise(r => { img.onload = img.onerror = r; }))),
    new Promise(r => setTimeout(r, 8000))]);
  const oldTitle = document.title;
  document.title = `吉伊卡哇圖鑑_${CK_TAB}_${ckFilterLabel()}_${today}`;   // 多數瀏覽器用這個當預設檔名
  document.body.classList.add('ck-printing');
  const done = () => { document.body.classList.remove('ck-printing'); document.title = oldTitle; box.remove(); pg.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  ckSetStatus('在列印視窗選「另存為 PDF」即可儲存(若出現網址/日期,把「頁首和頁尾」取消勾選)');
  window.print();
  setTimeout(() => { if (!window.matchMedia('print').matches && document.body.classList.contains('ck-printing')) done(); }, 1500);   // 部分手機瀏覽器不觸發 afterprint
}

$('#chiikawa-body').addEventListener('click', (e) => {
  const tab = e.target.closest('.ck-tab[data-tab]');
  if (tab) { if (tab.dataset.tab !== CK_TAB) CK_EDIT = false; CK_TAB = tab.dataset.tab; try { LS.setItem('ckTab', CK_TAB); } catch (er) {} renderChiikawa(); return; }
  const f = e.target.closest('.ck-f[data-filter]');
  if (f) { if (CK_TIMER || Object.keys(CK_PENDING).length) ckFlush(); CK_FILTER = f.dataset.filter; try { LS.setItem('ckFilter', CK_FILTER); } catch (er) {} renderChiikawa(); return; }
  if (e.target.closest('#ck-pdf')) { ckExportPdf(); return; }
  if (e.target.closest('#ck-edit')) { if (CK_EDIT && (CK_TIMER || Object.keys(CK_PENDING).length)) ckFlush(); CK_EDIT = !CK_EDIT; renderChiikawa(); return; }
  if (e.target.closest('#ck-reset')) {
    const list = CK_ITEMS.filter(x => x.tab === CK_TAB && x.got && x.no);
    if (!list.length || !confirm(`確定把「${CK_TAB}」的 ${list.length} 筆收集紀錄全部清空?`)) return;
    list.forEach(x => { ckSetGot(x, false); CK_PENDING[x.no] = false; });
    renderChiikawa(); ckSetStatus('儲存中…'); ckFlush(); return;
  }
  const add = e.target.closest('.ck-add');
  if (add) { ckOpenForm(null, add.dataset.add); return; }
  const go = e.target.closest('.ck-nav-i');
  if (go) { const sec = $('#ck-sec-' + go.dataset.go); if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  const pen = e.target.closest('.ck-pen');
  if (pen) { if (CK_EDIT) ckOpenForm(CK_ITEMS[+pen.dataset.pen]); return; }
  const card = e.target.closest('.ck-card');
  if (card && CK_EDIT && !card.classList.contains('nono')) {
    const x = CK_ITEMS[+card.dataset.i]; if (!x) return;
    ckSetGot(x, !x.got); card.classList.toggle('on', x.got);
    ckRefreshCounts(); ckQueue(x);
  }
});
$('#chiikawa-body').addEventListener('keydown', (e) => {   // 卡片改成 div 後,鍵盤 Enter/空白鍵也能切換
  if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('ck-card')) { e.preventDefault(); e.target.click(); }
});

// ---------- 開啟行程 ----------
async function openTrip(id, wantSheet) {
  if (parseHash().go === 'ticket') PENDING_TICKET_SCROLL = true;   // 先記下,稍後 setHash 會把 go 清掉
  const meta = homeTrips().find(t => t.id === id); if (!meta) { showHome(); return; }
  try { TRIP = await loadTrip(meta); } catch (e) { alert('讀取失敗:' + e.message); showHome(); return; }
  stopFountain();
  $('#home-view').hidden = true; $('#wish-view').hidden = true; $('#chiikawa-view').hidden = true; $('#trip-view').hidden = false;
  $('#trip-head').innerHTML = `<span class="tn">${esc(TRIP.name)}</span>
    <span class="troute">${esc(TRIP.origin || '')} ✈ ${esc(TRIP.dest || '')}</span>
    <span class="tm">${esc(TRIP.dateRange || '')} · ${esc(TRIP.days || '')} 天</span>`;
  renderMap();
  const names = Object.keys(TRIP.sheets || {}).filter(n => n !== '支出' && n !== '拆帳' && n !== '購物清單' && n !== '願望清單' && n !== '旅遊筆記' && n !== '行李清單' && n !== '圖鑑' && n !== '選單' && n !== '說明');
  let tabsHtml = names.map((n, i) =>
    `<button class="tab ${i === 0 ? 'active' : ''}" data-s="${esc(n)}"><span class="ic">${ICONS[n] || '•'}</span><span class="lab">${esc(n)}</span></button>`).join('');
  tabsHtml += `<button class="tab" data-s="__exp__"><span class="ic">💵</span><span class="lab">支出</span></button>`;
  tabsHtml += `<button class="tab" data-s="__split__"><span class="ic">💸</span><span class="lab">拆帳</span></button>`;
  tabsHtml += `<button class="tab" data-s="__shop__"><span class="ic">🛒</span><span class="lab">購物清單</span></button>`;
  tabsHtml += `<button class="tab" data-s="__notes__"><span class="ic">📓</span><span class="lab">旅遊筆記</span></button>`;
  tabsHtml += `<button class="tab" data-s="__pack__"><span class="ic">🧳</span><span class="lab">行李清單</span></button>`;
  $('#sectionnav').innerHTML = tabsHtml;
  $('#sectionnav').querySelectorAll('.tab').forEach(t => t.onclick = () => selectSheet(t.dataset.s));
  const special = ['__exp__', '__split__', '__shop__', '__notes__', '__pack__'];
  const target = (wantSheet && (names.indexOf(wantSheet) !== -1 || special.indexOf(wantSheet) !== -1)) ? wantSheet : names[0];
  curSheet = target; setActiveTab(target); setHash(id, target);
  if (target === '__exp__') { $('#toolbar').hidden = true; showLoading(); renderExpenses().finally(hideLoading); }
  else if (target === '__split__') { $('#toolbar').hidden = true; showLoading(); renderSplits().finally(hideLoading); }
  else if (target === '__shop__') { $('#toolbar').hidden = true; showLoading(); renderShopping().finally(hideLoading); }
  else if (target === '__notes__') { $('#toolbar').hidden = true; showLoading(); renderNotes().finally(hideLoading); }
  else if (target === '__pack__') { $('#toolbar').hidden = true; showLoading(); renderPacking().finally(hideLoading); }
  else { $('#toolbar').hidden = false; setMode('view'); }
}
function setActiveTab(name) { $('#sectionnav').querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.s === name)); }
function selectSheet(name) {
  if (!guardDirty()) return;
  curSheet = name; setActiveTab(name); setHash(TRIP && TRIP.id, name);
  if (name === '__exp__') { $('#toolbar').hidden = true; showLoading(); renderExpenses().finally(hideLoading); }
  else if (name === '__split__') { $('#toolbar').hidden = true; showLoading(); renderSplits().finally(hideLoading); }
  else if (name === '__shop__') { $('#toolbar').hidden = true; showLoading(); renderShopping().finally(hideLoading); }
  else if (name === '__notes__') { $('#toolbar').hidden = true; showLoading(); renderNotes().finally(hideLoading); }
  else if (name === '__pack__') { $('#toolbar').hidden = true; showLoading(); renderPacking().finally(hideLoading); }
  else { $('#toolbar').hidden = false; showLoading(); setMode('view'); hideLoading(); }
}

// ---------- 真實地圖(Leaflet)----------
function mapPoints() {
  const sh = TRIP.sheets['每日行程']; if (!sh) return [];
  const H = sh.headers, idx = (l) => H.indexOf(l);
  const cD = idx('日期'), cT = idx('時間'), cA = idx('行程'), cL = idx('地點/地址'), cLa = idx('緯度'), cLn = idx('經度');
  if (cLa === -1 || cLn === -1) return [];
  let di = -1, curD = '', out = [];
  sh.rows.forEach(r => {
    if (r[cD]) { curD = r[cD]; di++; }
    const la = parseFloat(r[cLa]), ln = parseFloat(r[cLn]);
    if (!isNaN(la) && !isNaN(ln)) out.push({ lat: la, lng: ln, day: Math.max(di, 0), date: curD, time: r[cT] || '', act: r[cA] || '', loc: r[cL] || '' });
  });
  return out;
}
function renderMap() {
  const host = $('#tripmap');
  if (MAP) { try { MAP.remove(); } catch (e) {} MAP = null; }
  host.innerHTML = '';
  if (typeof L === 'undefined') { host.innerHTML = '<div style="padding:16px" class="muted">地圖元件需要網路連線才能載入。</div>'; return; }
  const pts = mapPoints();
  if (!pts.length) { host.innerHTML = '<div style="padding:16px" class="muted">「每日行程」尚未填經緯度,無法顯示地圖。在試算表加「緯度」「經度」欄即可。</div>'; return; }
  MAP = L.map(host, { scrollWheelZoom: false }).setView([pts[0].lat, pts[0].lng], 11);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(MAP);
  const latlngs = [], seen = {};
  pts.forEach((p, i) => {
    const key = p.lat.toFixed(4) + ',' + p.lng.toFixed(4);
    const k = (seen[key] = (seen[key] || 0) + 1);
    const off = (k - 1) * 0.0013;
    const la = p.lat + off, ln = p.lng + off;
    latlngs.push([la, ln]);
    const pc = PINS[SEASON] || PINS.summer;
    const icon = L.divIcon({ className: '', iconSize: [pc.w, pc.h], iconAnchor: [pc.w / 2, pc.h], popupAnchor: [0, -pc.h + 6],
      html: `<div style="width:${pc.w}px;height:${pc.h}px;position:relative;background:url('pins/${pc.file}.png') center/contain no-repeat">`
          + `<span style="position:absolute;left:${pc.cx}%;top:${pc.cy}%;width:${Math.round(pc.w*0.5)}px;height:${Math.round(pc.w*0.5)}px;transform:translate(-50%,-50%);display:flex;align-items:center;justify-content:center;font-family:var(--px,monospace);font-size:13px;color:#ffffff;line-height:1;text-shadow:0 1px 2px rgba(20,45,32,.55)">${i + 1}</span></div>` });
    L.marker([la, ln], { icon }).addTo(MAP).bindPopup(
      `<div class="map-pop"><div class="mt">${esc(p.date)} ${esc(p.time)}</div><div class="ma">${esc(p.act)}</div><div class="ml">${esc(p.loc)}</div><button class="pjump" onclick="window.__jumpDay(${p.day})">跳到當天行程 →</button></div>`);
  });
  L.polyline(latlngs, { color: '#13a594', weight: 3, opacity: .85, dashArray: '1 9', lineCap: 'round' }).addTo(MAP);
  MAP.fitBounds(L.latLngBounds(latlngs).pad(0.18));
  setTimeout(() => { try { MAP.invalidateSize(); } catch (e) {} }, 60);
}
window.__jumpDay = (i) => { if (MAP) MAP.closePopup(); jumpToDay(i); };
function jumpToDay(i) {
  if (!guardDirty()) return;
  if (curSheet !== '每日行程') { curSheet = '每日行程'; setActiveTab(curSheet); setHash(TRIP && TRIP.id, curSheet); setMode('view'); }
  const el = document.getElementById('day-' + i); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------- 模式 ----------
$('#mode-view').onclick = () => { if (guardDirty()) setMode('view'); };
$('#mode-edit').onclick = () => setMode('edit');
$('#add-row').onclick = () => { editModel.rows.push(new Array(editModel.cols).fill('')); dirty = true; renderEdit(); };
$('#save-btn').onclick = saveCurrent;
function setMode(m) {
  mode = m; dirty = false;
  $('#mode-view').classList.toggle('active', m === 'view');
  $('#mode-edit').classList.toggle('active', m === 'edit');
  $('#edit-actions').hidden = m !== 'edit';
  if (m === 'view') renderView(); else enterEdit();
}

// ---------- 檢視 ----------
// ---------- 支出頁 ----------
const EXP_CATS = ['餐飲', '交通', '住宿', '購物', '門票/娛樂', '體驗', '其他'];
const EXP_COLORS = ['#ff7a5c', '#5aa0d8', '#8b7cf6', '#f6cf63', '#e0728a', '#46c5a1', '#9aa6a0'];
let EXP = [];
let EXPCHART = null;

function getDefaultRate() {
  const sh = TRIP && TRIP.sheets && TRIP.sheets['匯率'];
  if (!sh) return 1;
  const j = sh.headers.indexOf('數值'); const col = j === -1 ? 1 : j;
  for (const r of sh.rows) { const v = parseFloat(r[col]); if (!isNaN(v) && v > 0) return v; }
  return 1;
}
async function loadExpenses() {
  if (DEV) { try { return JSON.parse(localStorage.getItem('exp:' + TRIP.id)) || []; } catch (e) { return []; } }
  const d = await apiPost('expenses', { spreadsheetId: TRIP.spreadsheetId }); return d.items || [];
}
async function persistExpenses() {
  if (DEV) { localStorage.setItem('exp:' + TRIP.id, JSON.stringify(EXP)); return; }
  await apiPost('saveExpenses', { spreadsheetId: TRIP.spreadsheetId, items: EXP });
}
const twdOf = (e) => Math.round((Number(e.amount) || 0) * (Number(e.qty) || 1) * (Number(e.rate) || 0));
const totOf = (e) => (Number(e.amount) || 0) * (Number(e.qty) || 1);

async function renderExpenses() {
  const rate0 = getDefaultRate();
  try { EXP = await loadExpenses(); } catch (e) { $('#content').innerHTML = '<p class="muted">讀取支出失敗:' + esc(e.message) + '</p>'; return; }
  drawExpenses(rate0);
}
function drawExpenses(rate0) {
  const sorted = EXP.map((e, i) => ({ e, i })).sort((a, b) => twdOf(b.e) - twdOf(a.e));
  const totalTwd = EXP.reduce((s, e) => s + twdOf(e), 0);
  const catSum = {}; EXP_CATS.forEach(c => catSum[c] = 0);
  EXP.forEach(e => { const c = EXP_CATS.indexOf(e.category) === -1 ? '其他' : e.category; catSum[c] += twdOf(e); });
  const catList = EXP_CATS.map(c => ({ c, v: catSum[c] })).filter(x => x.v > 0).sort((a, b) => b.v - a.v);
  const catRows = catList.map(x => { const pct = totalTwd ? Math.round(x.v / totalTwd * 100) : 0; const col = EXP_COLORS[EXP_CATS.indexOf(x.c)];
    return `<div class="expcat-row"><span class="cdot" style="background:${col}"></span><span class="cnm">${x.c}</span><span class="camt">NT$${x.v.toLocaleString()}</span><span class="cpct">${pct}%</span></div>`; }).join('');
  const opts = EXP_CATS.map(c => `<option value="${c}">${c}</option>`).join('');
  const rows = sorted.map(({ e, i }) => `
    <tr>
      <td class="ex-name">${esc(e.name)}${e.splitId ? ' <span class="ecat ecat-src" title="來自拆帳,請到拆帳分頁管理">💸拆帳</span>' : ''}</td>
      <td class="ex-cat"><span class="ecat">${esc(e.category || '其他')}</span></td>
      <td class="ex-calc">${(Number(e.amount) || 0).toLocaleString()} × ${e.qty || 1} = ${totOf(e).toLocaleString()}</td>
      <td class="num ex-qty">${e.qty || 1}</td>
      <td class="num ex-price">${(Number(e.amount) || 0).toLocaleString()}</td>
      <td class="num ex-total">${totOf(e).toLocaleString()}</td>
      <td class="num ex-twd">NT$${twdOf(e).toLocaleString()}</td>
      <td class="rowdel">${e.splitId ? '' : `<button class="delbtn" data-del="${i}" title="刪除" aria-label="刪除">✕</button>`}</td>
    </tr>`).join('');
  $('#content').innerHTML = `
    <div class="section-title">💵 支出 <span class="muted small">(只有你自己看得到)</span></div>
    <div class="expform">
      <input id="e-name" placeholder="商品名稱"/>
      <select id="e-cat">${opts}</select>
      <input id="e-qty" type="number" min="1" placeholder="數量(預設1)" inputmode="numeric"/>
      <input id="e-amt" type="number" min="0" placeholder="金額(單價)" inputmode="decimal"/>
      <input id="e-rate" type="number" step="0.0001" value="${rate0}" title="匯率"/>
      <button id="e-add" class="btn">＋ 新增</button>
    </div>
    <div class="exptotal">台幣總計 <b>NT$${totalTwd.toLocaleString()}</b></div>
    <div class="expchart-wrap">${EXP.length ? '<canvas id="expchart"></canvas>' : '<p class="muted" style="padding:16px">還沒有支出,先在上面新增一筆。</p>'}</div>
    ${EXP.length ? `<div class="expcats">${catRows}</div>` : ''}
    <div class="tablewrap expwrap"${EXP.length ? '' : ' hidden'}>
      <table class="tbl"><thead><tr><th>商品</th><th>分類</th><th>數量</th><th>單價</th><th>總額</th><th>台幣</th><th></th></tr></thead>
      <tbody>${rows}</tbody></table>
    </div>`;
  $('#e-add').onclick = onAddExpense;
  $('#content').querySelectorAll('[data-del]').forEach(b => b.onclick = () => onDelExpense(+b.dataset.del));
  drawExpChart();
}
async function onAddExpense() {
  const name = $('#e-name').value.trim();
  const amount = parseFloat($('#e-amt').value);
  if (!name || isNaN(amount)) { alert('請至少輸入商品名稱和金額'); return; }
  const qty = parseInt($('#e-qty').value, 10); const rate = parseFloat($('#e-rate').value);
  EXP.push({ name, category: $('#e-cat').value, qty: (qty > 0 ? qty : 1), amount, rate: (isNaN(rate) ? getDefaultRate() : rate), splitId: '' });
  $('#e-add').disabled = true;
  try { await persistExpenses(); } catch (e) { alert('儲存失敗:' + e.message); EXP.pop(); }
  $('#e-add').disabled = false;
  drawExpenses(getDefaultRate());
}
async function onDelExpense(i) {
  if (!confirm('確定刪除這筆支出?')) return;
  const removed = EXP.splice(i, 1);
  try { await persistExpenses(); } catch (e) { alert('刪除失敗:' + e.message); EXP.splice(i, 0, removed[0]); }
  drawExpenses(getDefaultRate());
}
function drawExpChart() {
  if (EXPCHART) { try { EXPCHART.destroy(); } catch (e) {} EXPCHART = null; }
  if (!EXP.length || typeof Chart === 'undefined') return;
  const sums = {}; EXP_CATS.forEach(c => sums[c] = 0);
  EXP.forEach(e => { const c = EXP_CATS.indexOf(e.category) === -1 ? '其他' : e.category; sums[c] += twdOf(e); });
  const labels = EXP_CATS.filter(c => sums[c] > 0);
  const data = labels.map(c => sums[c]);
  const colors = labels.map(c => EXP_COLORS[EXP_CATS.indexOf(c)]);
  const ctx = document.getElementById('expchart'); if (!ctx) return;
  EXPCHART = new Chart(ctx, { type: 'pie', data: { labels, datasets: [{ data, backgroundColor: colors, borderColor: '#fff', borderWidth: 2 }] },
    options: { plugins: { legend: { position: 'bottom', labels: { font: { family: 'DotGothic16' } } } } } });
}

// ---------- 拆帳頁(付款人與被分帳人都看得到;記一筆會自動寫進各人的支出)----------
let SPLITS = [], SPLIT_EMAILS = [], SPLIT_ME = '';
let SPLIT_IMGS = [];        // 新增彈窗裡待上傳的收據(壓縮後)
let SPLIT_EDIT = null;      // 事後補收據:{ id, keep:[檔案ID], add:[壓縮後的圖] }
let SPLIT_BUSY = false;
const SPLIT_MAX = 3;        // 每筆拆帳的收據張數上限(與後端 SPLIT_IMG_MAX 一致)
const myEmail = () => String((USER && USER.email) || 'demo@local').toLowerCase();

async function loadSplits() {
  if (DEV) { try { return JSON.parse(localStorage.getItem('split:' + TRIP.id)) || []; } catch (e) { return []; } }
  const d = await apiPost('splits', { spreadsheetId: TRIP.spreadsheetId }); return d.items || [];
}
// DEV 模式:直接操作 localStorage 的支出,模擬「自動寫進支出」
function devAddExpense(item, splitId) {
  let arr = []; try { arr = JSON.parse(localStorage.getItem('exp:' + TRIP.id)) || []; } catch (e) {}
  arr.push({ name: item.name, category: item.category, qty: 1, amount: item.amount, rate: item.rate, splitId });
  localStorage.setItem('exp:' + TRIP.id, JSON.stringify(arr));
}
function devDelExpenseBySplit(splitId) {
  let arr = []; try { arr = JSON.parse(localStorage.getItem('exp:' + TRIP.id)) || []; } catch (e) {}
  localStorage.setItem('exp:' + TRIP.id, JSON.stringify(arr.filter(e => e.splitId !== splitId)));
}

// 依「未結清」的分攤算出每人淨額 + 最少還款次數的轉帳清單
function computeSettlement(splits) {
  const net = {};
  splits.forEach(sp => {
    const payer = String(sp.payer).toLowerCase();
    (sp.shares || []).forEach(s => {
      const em = String(s.email).toLowerCase();
      if (em === payer) return;                 // 付款人自己那份不算欠款
      if (sp.settled && sp.settled[em]) return; // 已結清的不列入
      const twd = Math.round((Number(s.amount) || 0) * (Number(sp.rate) || 0));
      net[em] = (net[em] || 0) - twd;
      net[payer] = (net[payer] || 0) + twd;
    });
  });
  const debtors = [], creditors = [];
  Object.keys(net).forEach(em => { const v = Math.round(net[em]); if (v < 0) debtors.push({ em, amt: -v }); else if (v > 0) creditors.push({ em, amt: v }); });
  debtors.sort((a, b) => b.amt - a.amt); creditors.sort((a, b) => b.amt - a.amt);
  const transfers = [];
  let di = 0, ci = 0;
  const D = debtors.map(x => ({ ...x })), C = creditors.map(x => ({ ...x }));
  while (di < D.length && ci < C.length) {
    const pay = Math.min(D[di].amt, C[ci].amt);
    if (pay > 0) transfers.push({ from: D[di].em, to: C[ci].em, amt: pay });
    D[di].amt -= pay; C[ci].amt -= pay;
    if (D[di].amt === 0) di++;
    if (C[ci].amt === 0) ci++;
  }
  return { net, transfers };
}

async function loadRoster() {
  if (DEV) return [((USER && USER.email) || 'demo@local'), 'a20819z@gmail.com', 'leelin36942@gmail.com'];
  const d = await apiPost('roster', { spreadsheetId: TRIP.spreadsheetId });
  return d.emails || [];
}
async function renderSplits() {
  try {
    SPLIT_EMAILS = await loadRoster();
    SPLITS = await loadSplits();
    SPLIT_ME = myEmail();
  } catch (e) { $('#content').innerHTML = '<p class="muted">讀取拆帳失敗:' + esc(e.message) + '</p>'; return; }
  drawSplits();
}

function drawSplits() {
  const me = SPLIT_ME;

  // 結算摘要
  const { net, transfers } = computeSettlement(SPLITS);
  const nameOf = (em) => `<span title="${esc(em)}">${avatarTag(em)} ${esc(shortEmail(em))}</span>`;
  let summaryHtml;
  if (!transfers.length) {
    summaryHtml = '<p class="muted small" style="padding:4px 0">目前沒有待結清的款項。</p>';
  } else {
    summaryHtml = transfers.map(t =>
      `<div class="settle-row"><span class="settle-from">${nameOf(t.from)}</span><span class="settle-arrow">還</span><span class="settle-to">${nameOf(t.to)}</span><span class="settle-amt">NT$${t.amt.toLocaleString()}</span></div>`).join('');
  }

  // 清單
  const rows = SPLITS.slice().reverse().map(sp => {
    const payer = String(sp.payer).toLowerCase();
    const iAmPayer = payer === me;
    const detail = (sp.shares || []).map(s => {
      const em = String(s.email).toLowerCase();
      const twd = Math.round((Number(s.amount) || 0) * (Number(sp.rate) || 0));
      const line = `<span class="sp-who">${avatarTag(em)} ${esc(shortEmail(em))}</span><span class="sp-share">${(Number(s.amount) || 0).toLocaleString()}(NT$${twd.toLocaleString()})</span>`;
      if (em === payer) return `<div class="sp-line">${line}<span class="ecat ecat-state">自己</span></div>`;
      const done = !!(sp.settled && sp.settled[em]);
      const canToggle = iAmPayer || em === me;
      const badge = canToggle
        ? `<button class="btn-ghost sp-settle" data-sid="${esc(sp.id)}" data-em="${esc(em)}" data-done="${done ? 1 : 0}">${done ? '已還✔' : '標記已還'}</button>`
        : `<span class="ecat ecat-state${done ? ' is-done' : ''}">${done ? '已還✔' : '未還'}</span>`;
      return `<div class="sp-line">${line}${badge}</div>`;
    }).join('');
    // 收據:縮圖放在「分攤明細」欄最底部 → 手機卡片版自然就落在每筆項目的最下面
    const imgs = sp.images || [];
    const thumbs = imgs.length ? `<div class="notepics sp-pics">${imgs.map(im =>
      `<button class="notepic" data-full="${esc(noteFull(im))}"><img src="${esc(noteThumb(im))}" loading="lazy" alt="收據照片"/></button>`).join('')}</div>` : '';
    const picBtn = iAmPayer
      ? `<div class="sp-picbar"><button class="btn-ghost sp-pic-edit" data-sid="${esc(sp.id)}">📷 ${imgs.length ? `收據(${imgs.length}/${SPLIT_MAX})` : '加收據'}</button></div>`
      : '';
    return `<tr>
      <td class="sp-item">${esc(sp.item || '(未命名)')}<div class="sp-sub muted small">${esc(sp.category || '')}${sp.note ? ' · ' + esc(sp.note) : ''}</div></td>
      <td class="sp-payer-cell">${avatarTag(payer)} ${esc(shortEmail(payer))}${iAmPayer ? '(我)' : ''}</td>
      <td class="num sp-total">NT$${(Number(sp.totalTwd) || Math.round((Number(sp.totalOrig) || 0) * (Number(sp.rate) || 0))).toLocaleString()}</td>
      <td class="sp-detail" data-label="分攤明細">${detail}${thumbs}${picBtn}</td>
      <td class="rowdel">${iAmPayer ? `<button class="delbtn" data-delsplit="${esc(sp.id)}" title="刪除" aria-label="刪除">✕</button>` : ''}</td>
    </tr>`;
  }).join('');

  $('#content').innerHTML = `
    <div class="section-title">💸 拆帳 <span class="muted small">(付款人與被分帳的人都看得到)</span></div>
    <div class="addbar"><button id="k-open" class="btn">＋ 記一筆拆帳</button></div>
    <div class="section-title" style="margin-top:8px">💰 結算(最少還款次數)</div>
    <div class="settle-box">${summaryHtml}</div>
    <div class="tablewrap splitwrap"${SPLITS.length ? '' : ' hidden'}>
      <table class="tbl"><thead><tr><th>項目</th><th>付款人</th><th>台幣總額</th><th>分攤明細</th><th></th></tr></thead>
      <tbody>${rows}</tbody></table>
    </div>
    ${SPLITS.length ? '' : '<p class="muted" style="padding:8px 0">還沒有拆帳紀錄,先在上面記一筆。</p>'}`;

  $('#k-open').onclick = openSplitModal;
  $('#content').querySelectorAll('.sp-settle').forEach(b => b.onclick = () => onToggleSettle(b.dataset.sid, b.dataset.em, b.dataset.done !== '1'));
  $('#content').querySelectorAll('[data-delsplit]').forEach(b => b.onclick = () => onDelSplit(b.dataset.delsplit));
  $('#content').querySelectorAll('.sp-pics .notepic').forEach(b => b.onclick = () => openNoteLightbox(b.dataset.full));
  $('#content').querySelectorAll('.sp-pic-edit').forEach(b => b.onclick = () => openSplitPicModal(b.dataset.sid));
}
function shortEmail(em) { const s = String(em || ''); const i = s.indexOf('@'); return i === -1 ? s : s.slice(0, i); }
function openSplitModal() {
  const rate0 = getDefaultRate();
  const me = SPLIT_ME;
  const cats = EXP_CATS.map(c => `<option value="${c}">${c}</option>`).join('');
  const payerOpts = SPLIT_EMAILS.map(em => { const low = String(em).toLowerCase();
    return `<option value="${esc(low)}"${low === me ? ' selected' : ''}>${animalOf(em)} ${esc(shortEmail(em))}${low === me ? '(我)' : ''}</option>`; }).join('');
  const partRows = SPLIT_EMAILS.map(em => { const low = String(em).toLowerCase();
    return `<div class="split-part" data-em="${esc(low)}">
      <input type="checkbox" class="sp-on" checked data-em="${esc(low)}"/>
      <span class="sp-nm">${avatarTag(em)} ${esc(shortEmail(em))} <b class="sp-payer" data-em="${esc(low)}"${low === me ? '' : ' hidden'}>(付款人)</b></span>
      <input type="number" min="0" step="0.01" class="sp-amt" data-em="${esc(low)}" placeholder="分攤金額" inputmode="decimal"/>
    </div>`; }).join('');
  const ov = document.createElement('div');
  ov.className = 'nmodal addmodal';
  ov.innerHTML = `
    <div class="nmodal-card">
      <div class="nmodal-title">💸 記一筆拆帳</div>
      <div class="nmodal-sec">項目名稱</div>
      <input id="s-item" placeholder="例:第一天晚餐"/>
      <div class="nmodal-sec">分類 / 付款人</div>
      <div class="noterow1">
        <select id="s-cat">${cats}</select>
        <select id="s-payer">${payerOpts}</select>
      </div>
      <div class="nmodal-sec">總金額 / 匯率</div>
      <div class="noterow1">
        <input id="s-total-input" type="number" min="0" step="0.01" placeholder="總金額(原幣)" inputmode="decimal"/>
        <input id="s-rate" type="number" step="0.0001" value="${rate0}" title="匯率(原幣換台幣)"/>
      </div>
      <div class="nmodal-sec">分配方式</div>
      <div class="split-mode seg">
        <button type="button" class="seg-btn active" data-mode="free">自由分配</button>
        <button type="button" class="seg-btn" data-mode="avg">平均分配</button>
      </div>
      <div id="s-avg-hint" class="split-hint" hidden>💡 平均分配:總金額 ÷ 參與人數,除不盡時每人無條件進位</div>
      <div class="nmodal-sec">參與者(勾選誰要分攤;黃底=自動計算,可自行修改)</div>
      <div class="split-parts">${partRows}</div>
      <div id="s-alloc" class="split-alloc muted small"></div>
      <div class="exptotal">原幣總額 <b id="s-total">0</b> · 台幣約 <b id="s-total-twd">NT$0</b></div>
      <div class="nmodal-sec">備註(選填)</div>
      <input id="s-note" placeholder="備註"/>
      <div class="nmodal-sec">收據照片(選填,最多${SPLIT_MAX}張)</div>
      <div class="noterow2">
        <label class="notepick" for="sp-files">📷 ＋ 加收據</label>
        <input id="sp-files" type="file" accept="image/*" multiple hidden/>
        <div id="sp-previews" class="notepreviews"></div>
      </div>
      <div class="nmodal-btns">
        <button id="s-cancel" class="btn-ghost">取消</button>
        <button id="s-add" class="btn">＋ 記一筆拆帳</button>
      </div>
      <p id="s-status" class="muted small" hidden></p>
    </div>`;
  document.body.appendChild(ov);
  ov.onclick = (e) => { if (e.target === ov) ov.remove(); };
  ov.querySelector('#s-cancel').onclick = () => ov.remove();
  SPLIT_IMGS = [];
  ov.querySelector('#sp-files').onchange = onPickSplitImgs;
  drawSplitPreviews();

  let mode = 'free';
  const round2 = (v) => Math.round(v * 100) / 100;
  const rateVal = () => parseFloat(ov.querySelector('#s-rate').value) || 0;
  const totalVal = () => { const v = parseFloat(ov.querySelector('#s-total-input').value); return isNaN(v) ? 0 : v; };
  const rows = () => Array.from(ov.querySelectorAll('.split-part'));
  const setAuto = (amt, val) => { amt.value = round2(val <= 0 ? 0 : val); amt.dataset.auto = '1'; amt.classList.add('auto'); };
  const clearAuto = (amt) => { delete amt.dataset.auto; amt.classList.remove('auto'); };

  function averageFill() {
    const t = totalVal();
    rows().forEach(r => { const on = r.querySelector('.sp-on').checked; const amt = r.querySelector('.sp-amt'); if (!on) { amt.value = ''; clearAuto(amt); delete amt.dataset.manual; } });
    const checked = rows().filter(r => r.querySelector('.sp-on').checked);
    if (t > 0 && checked.length) { const per = Math.ceil(t / checked.length); checked.forEach(r => { const amt = r.querySelector('.sp-amt'); setAuto(amt, per); delete amt.dataset.manual; }); }
  }
  function freeAutoFill() {
    rows().forEach(r => { if (!r.querySelector('.sp-on').checked) { const a = r.querySelector('.sp-amt'); a.value = ''; clearAuto(a); delete a.dataset.manual; } });
    const t = totalVal();
    const checked = rows().filter(r => r.querySelector('.sp-on').checked);
    if (t <= 0) { checked.forEach(r => { const a = r.querySelector('.sp-amt'); if (a.dataset.auto) { a.value = ''; clearAuto(a); } }); return; }
    const manual = checked.filter(r => { const a = r.querySelector('.sp-amt'); return a.dataset.manual === '1' && a.value.trim() !== ''; });
    const autoCands = checked.filter(r => manual.indexOf(r) === -1);
    const filledSum = manual.reduce((s, r) => s + (parseFloat(r.querySelector('.sp-amt').value) || 0), 0);
    if (autoCands.length === 1) { setAuto(autoCands[0].querySelector('.sp-amt'), t - filledSum); }
    else { autoCands.forEach(r => { const a = r.querySelector('.sp-amt'); if (a.dataset.auto) { a.value = ''; clearAuto(a); } }); }
  }
  function recalcTotals() {
    let sum = 0;
    rows().forEach(r => { if (r.querySelector('.sp-on').checked) { const v = parseFloat(r.querySelector('.sp-amt').value); if (!isNaN(v) && v > 0) sum += v; } });
    sum = round2(sum);
    ov.querySelector('#s-total').textContent = sum.toLocaleString();
    ov.querySelector('#s-total-twd').textContent = 'NT$' + Math.round(sum * rateVal()).toLocaleString();
    const t = totalVal(); const alloc = ov.querySelector('#s-alloc');
    if (t > 0) {
      const rem = round2(t - sum);
      let msg = `已分配 ${sum.toLocaleString()} / 剩餘 ${rem.toLocaleString()}`;
      const bad = Math.abs(rem) > 0.005;
      if (bad) msg += ' ⚠ 與總金額不符(仍可送出)';
      alloc.textContent = msg; alloc.classList.toggle('mismatch', bad);
    } else { alloc.textContent = ''; alloc.classList.remove('mismatch'); }
  }
  function refresh() { if (mode === 'avg') averageFill(); else freeAutoFill(); recalcTotals(); }

  ov.querySelector('#s-total-input').oninput = refresh;
  ov.querySelector('#s-rate').oninput = recalcTotals;
  rows().forEach(r => {
    const cb = r.querySelector('.sp-on'), amt = r.querySelector('.sp-amt');
    cb.onchange = () => { amt.disabled = !cb.checked; refresh(); };
    amt.oninput = () => { if (amt.value.trim() === '') delete amt.dataset.manual; else { amt.dataset.manual = '1'; clearAuto(amt); } if (mode === 'free') freeAutoFill(); recalcTotals(); };
  });
  ov.querySelectorAll('.split-mode .seg-btn').forEach(b => b.onclick = () => {
    ov.querySelectorAll('.split-mode .seg-btn').forEach(x => x.classList.remove('active')); b.classList.add('active');
    mode = b.dataset.mode;
    ov.querySelector('#s-avg-hint').hidden = mode !== 'avg';
    if (mode === 'avg') rows().forEach(r => delete r.querySelector('.sp-amt').dataset.manual);
    refresh();
  });
  ov.querySelector('#s-payer').onchange = () => { const p = ov.querySelector('#s-payer').value; ov.querySelectorAll('.sp-payer').forEach(el => { el.hidden = el.dataset.em !== p; }); };
  ov.querySelector('#s-add').onclick = onAddSplit;
  recalcTotals();
}

function splitStatus(msg) { const p = $('#s-status'); if (!p) return; p.textContent = msg || ''; p.hidden = !msg; }

async function onPickSplitImgs(e) {
  const files = Array.from(e.target.files || []); e.target.value = '';
  if (!files.length) return;
  if (SPLIT_IMGS.length + files.length > SPLIT_MAX) { alert('每筆拆帳最多 ' + SPLIT_MAX + ' 張收據'); return; }
  splitStatus('圖片壓縮中…');
  try { for (const f of files) SPLIT_IMGS.push(await compressImage(f)); splitStatus(''); }
  catch (err) { splitStatus(''); alert(err.message); }
  drawSplitPreviews();
}
function drawSplitPreviews() {
  const host = $('#sp-previews'); if (!host) return;
  host.innerHTML = SPLIT_IMGS.map((im, i) =>
    `<span class="notepv new"><img src="${esc(im.dataURL)}" alt="${esc(im.name)}"/><button data-adel="${i}" title="移除">✕</button></span>`).join('');
  host.querySelectorAll('[data-adel]').forEach(b => b.onclick = () => { SPLIT_IMGS.splice(+b.dataset.adel, 1); drawSplitPreviews(); });
}

// 事後補/刪收據(只有付款人看得到入口;後端會再驗一次)
function openSplitPicModal(sid) {
  const sp = SPLITS.find(s => s.id === sid);
  if (!sp || String(sp.payer).toLowerCase() !== SPLIT_ME || SPLIT_BUSY) return;
  SPLIT_EDIT = { id: sid, keep: (sp.images || []).slice(), add: [] };
  const ov = document.createElement('div');
  ov.className = 'nmodal addmodal';
  ov.innerHTML = `
    <div class="nmodal-card">
      <div class="nmodal-title">📷 收據 — ${esc(sp.item || '(未命名)')}</div>
      <div class="nmodal-sec">目前的收據(點 ✕ 移除,存檔後才會真的刪掉)</div>
      <div id="spe-pics" class="notekeeps"></div>
      <div class="noterow2">
        <label class="notepick" for="spe-files">📷 ＋ 加收據</label>
        <input id="spe-files" type="file" accept="image/*" multiple hidden/>
      </div>
      <p class="muted small">每筆最多 ${SPLIT_MAX} 張。</p>
      <div class="nmodal-btns">
        <button id="spe-cancel" class="btn-ghost">取消</button>
        <button id="spe-save" class="btn">儲存</button>
      </div>
      <p id="spe-status" class="muted small" hidden></p>
    </div>`;
  document.body.appendChild(ov);
  const close = () => { SPLIT_EDIT = null; ov.remove(); };
  ov.onclick = (e) => { if (e.target === ov && !SPLIT_BUSY) close(); };   // 儲存中不讓關,免得中途斷掉
  ov.querySelector('#spe-cancel').onclick = () => { if (!SPLIT_BUSY) close(); };
  ov.querySelector('#spe-files').onchange = onPickSplitEditImgs;
  ov.querySelector('#spe-save').onclick = () => onSaveSplitPics(close);
  drawSplitEditPreviews();
}
function spEditStatus(msg) { const p = $('#spe-status'); if (!p) return; p.textContent = msg || ''; p.hidden = !msg; }
function splitEditCount() { return SPLIT_EDIT ? SPLIT_EDIT.keep.length + SPLIT_EDIT.add.length : 0; }
async function onPickSplitEditImgs(e) {
  const files = Array.from(e.target.files || []); e.target.value = '';
  if (!files.length || !SPLIT_EDIT) return;
  if (splitEditCount() + files.length > SPLIT_MAX) { alert('每筆拆帳最多 ' + SPLIT_MAX + ' 張收據'); return; }
  spEditStatus('圖片壓縮中…');
  try {
    for (const f of files) {
      const im = await compressImage(f);
      if (!SPLIT_EDIT) return;   // 壓縮途中視窗被關掉就安靜收工
      SPLIT_EDIT.add.push(im);
    }
    spEditStatus('');
  } catch (err) { spEditStatus(''); alert(err.message); }
  drawSplitEditPreviews();
}
function drawSplitEditPreviews() {
  const host = $('#spe-pics'); if (!host || !SPLIT_EDIT) return;
  const html = SPLIT_EDIT.keep.map((im, i) =>
    `<span class="notepv"><img src="${esc(noteThumb(im))}" alt="收據"/><button data-kdel="${i}" title="移除">✕</button></span>`).join('')
    + SPLIT_EDIT.add.map((im, i) =>
    `<span class="notepv new"><img src="${esc(im.dataURL)}" alt="${esc(im.name)}"/><button data-adel="${i}" title="移除">✕</button></span>`).join('');
  host.innerHTML = html || '<span class="muted small">還沒有收據。</span>';
  host.querySelectorAll('[data-kdel]').forEach(b => b.onclick = () => { SPLIT_EDIT.keep.splice(+b.dataset.kdel, 1); drawSplitEditPreviews(); });
  host.querySelectorAll('[data-adel]').forEach(b => b.onclick = () => { SPLIT_EDIT.add.splice(+b.dataset.adel, 1); drawSplitEditPreviews(); });
}
async function onSaveSplitPics(close) {
  if (!SPLIT_EDIT || SPLIT_BUSY) return;
  const { id, keep, add } = SPLIT_EDIT;
  SPLIT_BUSY = true;
  const btn = $('#spe-save'); if (btn) btn.disabled = true;
  spEditStatus(add.length ? '上傳中…(圖片較多要等一下)' : '儲存中…');
  try {
    if (DEV) {
      // 先寫 localStorage、成功了才改記憶體;不然配額爆掉會留下「畫面有圖但其實沒存」的假象
      const imgs = keep.concat(add.map(im => im.dataURL));
      const next = SPLITS.map(s => s.id === id ? Object.assign({}, s, { images: imgs }) : s);
      localStorage.setItem('split:' + TRIP.id, JSON.stringify(next));
      SPLITS = next;
    } else {
      const imgs = add.map(im => ({ name: im.name, mime: 'image/jpeg', dataB64: im.dataURL.split(',')[1] }));
      await apiPost('splitImages', { spreadsheetId: TRIP.spreadsheetId, splitId: id, keep, add: imgs });
      SPLITS = await loadSplits();
    }
  } catch (e) { alert('儲存失敗:' + e.message); SPLIT_BUSY = false; if (btn) btn.disabled = false; spEditStatus(''); return; }
  SPLIT_BUSY = false;
  close();
  drawSplits();
}

async function onAddSplit() {
  const item = $('#s-item').value.trim();
  const category = $('#s-cat').value;
  const rate = parseFloat($('#s-rate').value) || getDefaultRate();
  const note = $('#s-note').value.trim();
  const payer = ($('#s-payer') ? $('#s-payer').value : SPLIT_ME).toLowerCase() || SPLIT_ME;
  const shares = [];
  document.querySelectorAll('.split-part').forEach(r => {
    const cb = r.querySelector('.sp-on'); if (!cb || !cb.checked) return;
    const a = r.querySelector('.sp-amt'); const v = parseFloat(a.value);
    if (!isNaN(v) && v > 0) shares.push({ email: a.dataset.em.toLowerCase(), amount: v });
  });
  if (!item) { alert('請填項目名稱'); return; }
  if (!shares.length) { alert('請至少填一個人的分攤金額'); return; }
  if (SPLIT_BUSY) return;
  SPLIT_BUSY = true;
  const btn = $('#s-add'); btn.disabled = true;
  splitStatus(SPLIT_IMGS.length ? '上傳中…(圖片較多要等一下)' : '儲存中…');
  try {
    if (DEV) {
      const id = 'S' + Date.now();
      const totalOrig = shares.reduce((a, s) => a + s.amount, 0);
      // 先寫 localStorage、成功了才改記憶體(配額爆掉時不會留下幽靈紀錄)
      const rec = { id, createdAt: new Date().toISOString(), payer, item, category, rate, totalOrig, totalTwd: Math.round(totalOrig * rate), shares, settled: {}, note, images: SPLIT_IMGS.map(im => im.dataURL) };
      const next = SPLITS.concat([rec]);
      localStorage.setItem('split:' + TRIP.id, JSON.stringify(next));
      SPLITS = next;
      const mine = shares.find(s => s.email === SPLIT_ME);
      if (mine) devAddExpense({ name: item, category, amount: mine.amount, rate }, id);
    } else {
      const images = SPLIT_IMGS.map(im => ({ name: im.name, mime: 'image/jpeg', dataB64: im.dataURL.split(',')[1] }));
      await apiPost('addSplit', { spreadsheetId: TRIP.spreadsheetId, split: { item, category, rate, note, shares, payer, images } });
      SPLITS = await loadSplits();
    }
  } catch (e) { SPLIT_BUSY = false; btn.disabled = false; splitStatus(''); alert('儲存失敗:' + e.message); return; }
  SPLIT_BUSY = false;
  SPLIT_IMGS = [];
  closeAddModal();
  drawSplits();
}

async function onToggleSettle(sid, em, settled) {
  try {
    if (DEV) {
      const sp = SPLITS.find(s => s.id === sid); if (sp) { sp.settled = sp.settled || {}; sp.settled[em] = settled; }
      localStorage.setItem('split:' + TRIP.id, JSON.stringify(SPLITS));
    } else {
      await apiPost('settleSplit', { spreadsheetId: TRIP.spreadsheetId, splitId: sid, target: em, settled });
      SPLITS = await loadSplits();
    }
  } catch (e) { alert('更新失敗:' + e.message); return; }
  drawSplits();
}

async function onDelSplit(sid) {
  if (!confirm('確定刪除這筆拆帳?各人支出裡連動的紀錄也會一起刪除。')) return;
  try {
    if (DEV) {
      SPLITS = SPLITS.filter(s => s.id !== sid);
      localStorage.setItem('split:' + TRIP.id, JSON.stringify(SPLITS));
      devDelExpenseBySplit(sid);
    } else {
      await apiPost('deleteSplit', { spreadsheetId: TRIP.spreadsheetId, splitId: sid });
      SPLITS = await loadSplits();
    }
  } catch (e) { alert('刪除失敗:' + e.message); return; }
  drawSplits();
}

// ---------- 旅遊筆記(圖片存雲端硬碟,試算表記檔案ID)----------
// 兩種檢視:mine=自己的旅行筆記(含私人,可新增/編輯/刪除) / public=大家的旅行筆記(所有人的公開筆記,只有自己的可編輯)
let NOTES = [], NOTES_DESC = true, NOTE_IMGS = [], NOTE_BUSY = false, NOTES_SCOPE = 'mine', NOTE_EDIT = null;
const NOTE_MAX = 10;
const noteThumb = (x) => x.indexOf('data:') === 0 ? x : `https://drive.google.com/thumbnail?id=${encodeURIComponent(x)}&sz=w400`;
const noteFull = (x) => x.indexOf('data:') === 0 ? x : `https://drive.google.com/thumbnail?id=${encodeURIComponent(x)}&sz=w1600`;
function todayStr() { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }

// 上傳前先在瀏覽器壓縮:最長邊 1600px、JPEG 85%
function compressImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const MAXS = 1600, sc = Math.min(1, MAXS / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * sc)), h = Math.max(1, Math.round(img.height * sc));
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      cv.getContext('2d').drawImage(img, 0, 0, w, h);
      resolve({ name: file.name || 'photo.jpg', dataURL: cv.toDataURL('image/jpeg', 0.85) });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('無法讀取圖片:' + (file.name || ''))); };
    img.src = url;
  });
}

function devNotesAll() { try { return JSON.parse(LS.getItem('notes:' + TRIP.id)) || []; } catch (e) { return []; } }
function devNotesSave(all) { LS.setItem('notes:' + TRIP.id, JSON.stringify(all)); }
async function loadNotes() {
  if (DEV) {
    const all = devNotesAll().map(n => Object.assign({ mine: true, author: (USER && USER.email) || 'demo@local', isPublic: false }, n));
    NOTES = NOTES_SCOPE === 'public' ? all.filter(n => n.isPublic) : all.filter(n => n.mine);
    return;
  }
  const d = await apiPost('notes', { spreadsheetId: TRIP.spreadsheetId, scope: NOTES_SCOPE });
  NOTES = d.items || [];
}
function sortedNotes() {
  const list = NOTES.slice().sort((a, b) => {
    const k = (a.date || '').localeCompare(b.date || '') || (a.updatedAt || '').localeCompare(b.updatedAt || '');
    return NOTES_DESC ? -k : k;
  });
  return list;
}
async function renderNotes() {
  NOTE_EDIT = null;
  try { await loadNotes(); } catch (e) { $('#content').innerHTML = '<p class="muted">讀取筆記失敗:' + esc(e.message) + '</p>'; return; }
  NOTE_IMGS = [];
  drawNotes();
}
async function switchNoteScope(scope) {
  if (NOTES_SCOPE === scope || NOTE_BUSY) return;
  NOTES_SCOPE = scope;
  showLoading();
  try { await renderNotes(); } finally { hideLoading(); }
}
const noteAuthorName = (n) => n.mine ? '我' : esc(String(n.author || '').split('@')[0] || '旅伴');
function noteCardHtml(n) {
  if (NOTE_EDIT && NOTE_EDIT.id === n.id) return noteEditHtml(n);
  const pub = n.isPublic ? '<span class="notepub is-pub">🌏 公開</span>' : '<span class="notepub">🔒 私人</span>';
  return `
    <div class="notecard${n.mine ? '' : ' other'}">
      <div class="notehead">
        <span class="notedate">${esc((n.date || '').replace(/^\d{4}-/, ''))}</span>
        ${NOTES_SCOPE === 'public' ? `<span class="noteauthor" title="${esc(n.author || '')}">${avatarTag(n.author)} ${noteAuthorName(n)}</span>` : ''}
        ${n.title ? `<span class="notetitle">${esc(n.title)}</span>` : ''}
        ${pub}
        ${n.mine ? `<button class="noteedit-btn" data-nedit="${esc(n.id)}" title="編輯這篇筆記">✎ 編輯</button>
        <button class="notedel" data-ndel="${esc(n.id)}" title="刪除這篇筆記">✕</button>` : ''}
      </div>
      ${n.text ? `<div class="notetext">${linkify(n.text)}</div>` : ''}
      ${n.images && n.images.length ? `<div class="notepics">${n.images.map(im =>
        `<button class="notepic" data-full="${esc(noteFull(im))}"><img src="${esc(noteThumb(im))}" loading="lazy" alt="筆記照片"/></button>`).join('')}</div>` : ''}
    </div>`;
}
function noteEditHtml(n) {
  return `
    <div class="notecard editing">
      <div class="noterow1">
        <input id="ne-date" type="date" value="${esc(n.date || todayStr())}"/>
        <input id="ne-title" maxlength="60" value="${esc(n.title || '')}" placeholder="標題"/>
      </div>
      <textarea id="ne-text" rows="3" maxlength="2000" placeholder="在金魚腦忘記之前記點筆記吧!">${esc(n.text || '')}</textarea>
      <div class="notekeeps" id="ne-keeps">${NOTE_EDIT.keep.map((im, i) =>
        `<span class="notepv"><img src="${esc(noteThumb(im))}" alt="照片"/><button data-kdel="${i}" title="移除這張照片">✕</button></span>`).join('')}${NOTE_EDIT.add.map((im, i) =>
        `<span class="notepv new"><img src="${esc(im.dataURL)}" alt="${esc(im.name)}"/><button data-adel="${i}" title="移除">✕</button></span>`).join('')}</div>
      <div class="noterow2">
        <label class="notepick" for="ne-files">📷 ＋ 加照片</label>
        <input id="ne-files" type="file" accept="image/*" multiple hidden/>
        <label class="notetog"><input id="ne-pub" type="checkbox" ${n.isPublic ? 'checked' : ''}/> 🌏 公開給大家看</label>
        <span class="notebtns">
          <button id="ne-cancel" class="btn-ghost">取消</button>
          <button id="ne-save" class="btn">儲存修改</button>
        </span>
      </div>
      <p id="ne-status" class="muted small" hidden></p>
    </div>`;
}
function drawNotes() {
  const list = sortedNotes();
  const mineView = NOTES_SCOPE === 'mine';
  const form = mineView
    ? `<div class="addbar"><button id="n-open" class="btn">✎ 寫筆記</button></div>`
    : `<p class="notehint muted small">這裡是大家公開的筆記;想新增或修改,切回「${avatarTag((USER && USER.email) || '')} 自己的旅行筆記」。你自己的公開筆記在這裡也能編輯。</p>`;
  $('#content').innerHTML = `
    <div class="section-title">📓 旅遊筆記 <span class="muted small">${mineView ? '(私人筆記只有你自己看得到)' : '(所有人的公開筆記)'}</span></div>
    <div class="seg noteseg">
      <button id="ns-mine" class="seg-btn ${mineView ? 'active' : ''}">${avatarTag((USER && USER.email) || '')} 自己的旅行筆記</button>
      <button id="ns-all" class="seg-btn ${mineView ? '' : 'active'}">🌏 大家的旅行筆記</button>
    </div>
    ${form}
    <div class="notebar">
      <span class="muted small">共 ${list.length} 篇</span>
      <button id="n-sort" class="btn-ghost notesort">日期 ${NOTES_DESC ? '新 → 舊' : '舊 → 新'} ⇅</button>
    </div>
    ${list.map(noteCardHtml).join('') || `<p class="muted noteempty">${mineView ? '還沒有筆記,寫下這趟旅程的第一篇吧!' : '還沒有人公開筆記,當第一個分享的人!'}</p>`}`;
  $('#ns-mine').onclick = () => switchNoteScope('mine');
  $('#ns-all').onclick = () => switchNoteScope('public');
  $('#n-sort').onclick = () => { NOTES_DESC = !NOTES_DESC; drawNotes(); };
  if (mineView) $('#n-open').onclick = openNoteModal;
  $('#content').querySelectorAll('[data-ndel]').forEach(b => b.onclick = () => onDelNote(b.dataset.ndel));
  $('#content').querySelectorAll('[data-nedit]').forEach(b => b.onclick = () => startNoteEdit(b.dataset.nedit));
  $('#content').querySelectorAll('[data-full]').forEach(b => b.onclick = () => openNoteLightbox(b.dataset.full));
  bindNoteEdit();
}
// ---- 編輯自己的筆記(兩種檢視都可,但只限自己的)----
function startNoteEdit(id) {
  const n = NOTES.find(x => x.id === id);
  if (!n || !n.mine || NOTE_BUSY) return;
  NOTE_EDIT = { id, keep: (n.images || []).slice(), add: [] };
  drawNotes();
}
function bindNoteEdit() {
  if (!NOTE_EDIT) return;
  const host = $('#content');
  host.querySelectorAll('[data-kdel]').forEach(b => b.onclick = () => { NOTE_EDIT.keep.splice(+b.dataset.kdel, 1); drawNotes(); });
  host.querySelectorAll('[data-adel]').forEach(b => b.onclick = () => { NOTE_EDIT.add.splice(+b.dataset.adel, 1); drawNotes(); });
  const files = $('#ne-files');
  if (files) files.onchange = async (e) => {
    const fs = Array.from(e.target.files || []); e.target.value = '';
    if (!fs.length) return;
    if (NOTE_EDIT.keep.length + NOTE_EDIT.add.length + fs.length > NOTE_MAX) { alert('一篇筆記最多 ' + NOTE_MAX + ' 張照片'); return; }
    // 先記住表單目前的值,重畫後回填
    const cur = { date: $('#ne-date').value, title: $('#ne-title').value, text: $('#ne-text').value, pub: $('#ne-pub').checked };
    try { for (const f of fs) NOTE_EDIT.add.push(await compressImage(f)); } catch (err) { alert(err.message); }
    drawNotes();
    $('#ne-date').value = cur.date; $('#ne-title').value = cur.title; $('#ne-text').value = cur.text; $('#ne-pub').checked = cur.pub;
  };
  const cancel = $('#ne-cancel'); if (cancel) cancel.onclick = () => { NOTE_EDIT = null; drawNotes(); };
  const save = $('#ne-save'); if (save) save.onclick = onSaveNoteEdit;
}
async function onSaveNoteEdit() {
  if (NOTE_BUSY || !NOTE_EDIT) return;
  const id = NOTE_EDIT.id;
  const date = $('#ne-date').value, title = $('#ne-title').value.trim(), text = $('#ne-text').value.trim();
  const isPublic = $('#ne-pub').checked;
  if (!date) { alert('請選日期'); return; }
  if (!title && !text && !NOTE_EDIT.keep.length && !NOTE_EDIT.add.length) { alert('筆記是空的:寫點什麼或放張照片吧'); return; }
  NOTE_BUSY = true; $('#ne-save').disabled = true;
  const st = $('#ne-status'); if (st) { st.hidden = false; st.textContent = NOTE_EDIT.add.length ? '上傳中…(照片較多時要等一下)' : '儲存中…'; }
  try {
    const i = NOTES.findIndex(x => x.id === id);
    if (DEV) {
      const all = devNotesAll();
      const j = all.findIndex(x => x.id === id);
      const upd = { date, title, text, isPublic, images: NOTE_EDIT.keep.concat(NOTE_EDIT.add.map(im => im.dataURL)) };
      if (j !== -1) { Object.assign(all[j], upd); devNotesSave(all); }
      if (i !== -1) Object.assign(NOTES[i], upd);
    } else {
      const newImages = NOTE_EDIT.add.map(im => ({ name: im.name, mime: 'image/jpeg', dataB64: im.dataURL.split(',')[1] }));
      const d = await apiPost('updateNote', { spreadsheetId: TRIP.spreadsheetId, noteId: id,
        note: { date, title, text, isPublic, keepImages: NOTE_EDIT.keep, newImages } });
      if (i !== -1) Object.assign(NOTES[i], { date, title, text, isPublic, images: d.images });
    }
    NOTE_EDIT = null;
    if (NOTES_SCOPE === 'public' && !isPublic) NOTES.splice(i, 1);   // 在大家的檢視裡改成私人 → 從清單消失
    drawNotes();
  } catch (e) { alert('儲存失敗:' + e.message); const b = $('#ne-save'); if (b) b.disabled = false; const s2 = $('#ne-status'); if (s2) s2.hidden = true; }
  finally { NOTE_BUSY = false; }
}
function drawNotePreviews() {
  const host = $('#n-previews'); if (!host) return;
  host.innerHTML = NOTE_IMGS.map((im, i) =>
    `<span class="notepv"><img src="${esc(im.dataURL)}" alt="${esc(im.name)}"/><button data-pvdel="${i}" title="移除">✕</button></span>`).join('');
  host.querySelectorAll('[data-pvdel]').forEach(b => b.onclick = () => { NOTE_IMGS.splice(+b.dataset.pvdel, 1); drawNotePreviews(); });
}
async function onPickNoteImgs(e) {
  const files = Array.from(e.target.files || []);
  e.target.value = '';
  if (!files.length) return;
  if (NOTE_IMGS.length + files.length > NOTE_MAX) { alert('一篇筆記最多 ' + NOTE_MAX + ' 張照片'); return; }
  noteStatus('照片壓縮中…');
  try {
    for (const f of files) NOTE_IMGS.push(await compressImage(f));
    noteStatus('');
  } catch (err) { noteStatus(''); alert(err.message); }
  drawNotePreviews();
}
function noteStatus(t) { const el = $('#n-status'); if (el) { el.hidden = !t; el.textContent = t; } }
// 新增用的彈窗:成功送出後由各 onAddXXX 呼叫關閉
function closeAddModal() { document.querySelectorAll('.nmodal.addmodal').forEach(o => o.remove()); }
function openNoteModal() {
  NOTE_IMGS = [];
  const ov = document.createElement('div');
  ov.className = 'nmodal addmodal';
  ov.innerHTML = `
    <div class="nmodal-card">
      <div class="nmodal-title">📓 寫筆記</div>
      <div class="nmodal-sec">日期</div>
      <input id="n-date" type="date" value="${todayStr()}"/>
      <div class="nmodal-sec">標題</div>
      <input id="n-title" maxlength="60" placeholder="標題(例:LCK初體驗!)"/>
      <div class="nmodal-sec">內容</div>
      <textarea id="n-text" rows="4" maxlength="2000" placeholder="在金魚腦忘記之前記點筆記吧!"></textarea>
      <div class="noterow2">
        <label class="notepick" for="n-files">📷 ＋ 加照片(可多張)</label>
        <input id="n-files" type="file" accept="image/*" multiple hidden/>
        <div id="n-previews" class="notepreviews"></div>
      </div>
      <label class="notetog"><input id="n-pub" type="checkbox"/> 🌏 公開給大家看</label>
      <div class="nmodal-btns">
        <button id="n-cancel" class="btn-ghost">取消</button>
        <button id="n-add" class="btn">✎ 記下來</button>
      </div>
      <p id="n-status" class="muted small" hidden></p>
    </div>`;
  document.body.appendChild(ov);
  ov.onclick = (e) => { if (e.target === ov) ov.remove(); };
  ov.querySelector('#n-cancel').onclick = () => ov.remove();
  ov.querySelector('#n-files').onchange = onPickNoteImgs;
  ov.querySelector('#n-add').onclick = onAddNote;
  drawNotePreviews();
}
async function onAddNote() {
  if (NOTE_BUSY) return;
  const date = $('#n-date').value, title = $('#n-title').value.trim(), text = $('#n-text').value.trim();
  const isPublic = $('#n-pub').checked;
  if (!date) { alert('請選日期'); return; }
  if (!title && !text && !NOTE_IMGS.length) { alert('筆記是空的:寫點什麼或放張照片吧'); return; }
  NOTE_BUSY = true; $('#n-add').disabled = true;
  noteStatus(NOTE_IMGS.length ? '上傳中…(照片較多時要等一下)' : '儲存中…');
  try {
    const base = { date, title, text, isPublic, mine: true, author: (USER && USER.email) || '', updatedAt: todayStr() };
    if (DEV) {
      const item = Object.assign({ id: 'n' + Date.now(), images: NOTE_IMGS.map(im => im.dataURL) }, base);
      const all = devNotesAll(); all.push(item); devNotesSave(all);
      NOTES.push(item);
    } else {
      const imgs = NOTE_IMGS.map(im => ({ name: im.name, mime: 'image/jpeg', dataB64: im.dataURL.split(',')[1] }));
      const d = await apiPost('addNote', { spreadsheetId: TRIP.spreadsheetId, note: { date, title, text, isPublic, images: imgs } });
      NOTES.push(Object.assign({ id: d.id, images: d.images }, base));
    }
    NOTE_IMGS = [];
    closeAddModal();
    drawNotes();
  } catch (e) { alert('儲存失敗:' + e.message); }
  finally { NOTE_BUSY = false; const b = $('#n-add'); if (b) b.disabled = false; noteStatus(''); }
}
async function onDelNote(id) {
  const n = NOTES.find(x => x.id === id);
  if (!n || !n.mine) return;
  if (!confirm('確定刪除這篇筆記?照片也會一起刪除。')) return;
  const i = NOTES.findIndex(x => x.id === id); if (i === -1) return;
  const removed = NOTES.splice(i, 1)[0];
  try {
    if (DEV) { devNotesSave(devNotesAll().filter(x => x.id !== id)); }
    else await apiPost('deleteNote', { spreadsheetId: TRIP.spreadsheetId, noteId: id });
  } catch (e) { alert('刪除失敗:' + e.message); NOTES.splice(i, 0, removed); }
  drawNotes();
}
function openNoteLightbox(src) {
  const ov = document.createElement('div');
  ov.className = 'notelight';
  ov.innerHTML = `<img src="${esc(src)}" alt="筆記照片"/><span class="notelight-x">✕ 點一下關閉</span>`;
  ov.onclick = () => ov.remove();
  document.body.appendChild(ov);
}

// ---------- 購物清單(依帳號隔離;可切換公開;圖片縮圖+放大;已購買排到最下)----------
let SHOP = [], SHOP_SCOPE = 'mine', SHOP_IMGS = [], SHOP_BUSY = false, SHOP_EDIT = null, SHOP_EMAILS = [];
let SHOP_TSEL = {};              // 對象選取狀態:{ s: [...], se: [...] }
const SHOP_MAX = 3;
const SHOP_NOTE_MAX = 500;       // 備註字數上限(與後端一致)
const SHOP_TYPES = ['自用', '代購', '送禮'];

function shopNowStr() { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; }
function devShopAll() { try { return JSON.parse(LS.getItem('shop:' + TRIP.id)) || []; } catch (e) { return []; } }
function devShopSave(all) { LS.setItem('shop:' + TRIP.id, JSON.stringify(all)); }
async function loadShopping() {
  if (DEV) {
    const all = devShopAll().map(x => Object.assign({ mine: true, author: myEmail(), isPublic: false, bought: false, note: '', targets: [] }, x));
    SHOP = SHOP_SCOPE === 'public' ? all.filter(x => x.isPublic) : all.filter(x => x.mine);
    return;
  }
  const d = await apiPost('shopping', { spreadsheetId: TRIP.spreadsheetId, scope: SHOP_SCOPE });
  SHOP = d.items || [];
}
async function renderShopping() {
  SHOP_EDIT = null; SHOP_IMGS = []; SHOP_TSEL = {};
  try { SHOP_EMAILS = await loadRoster(); await loadShopping(); }
  catch (e) { $('#content').innerHTML = '<p class="muted">讀取購物清單失敗:' + esc(e.message) + '</p>'; return; }
  drawShopping();
}
async function switchShopScope(scope) {
  if (SHOP_SCOPE === scope || SHOP_BUSY) return;
  SHOP_SCOPE = scope; showLoading();
  try { await renderShopping(); } finally { hideLoading(); }
}
function sortedShop() {
  return SHOP.slice().sort((a, b) => {
    if (!!a.bought !== !!b.bought) return a.bought ? 1 : -1;           // 未購買在上,已購買在下
    return (b.updatedAt || '').localeCompare(a.updatedAt || '');       // 同組內新→舊
  });
}
const shopShortTarget = (t) => String(t || '').indexOf('@') !== -1 ? (avatarTag(t) + ' ' + esc(shortEmail(t))) : esc(t);
function shopBadge(type) {
  const cls = type === '送禮' ? 'gift' : (type === '代購' ? 'proxy' : 'self');
  return `<span class="shop-badge ${cls}">${esc(type || '自用')}</span>`;
}
// ---- 對象(可多人):團員名單勾選 + 自行新增 ----
// 選取狀態放在 SHOP_TSEL[pfx],pfx = 's'(新增彈窗)或 'se'(卡片編輯)
const shopTargetKey = (s) => String(s ?? '').trim().toLowerCase();
const shopTargetSame = (a, b) => shopTargetKey(a) === shopTargetKey(b);
// 字串(逗號/、/;分隔)或陣列 → 去空白、去重複的陣列
function shopTargetList(v) {
  const arr = Array.isArray(v) ? v : String(v ?? '').split(/[,、;;]/);
  const out = [];
  arr.forEach(t => {
    t = String(t ?? '').trim();
    if (t && !out.some(x => shopTargetSame(x, t))) out.push(t);
  });
  return out;
}
const shopTargetsOf = (it) => (it && it.targets && it.targets.length) ? shopTargetList(it.targets) : shopTargetList(it && it.target);

function targetPickerHtml(pfx, curVal) {
  SHOP_TSEL[pfx] = shopTargetList(curVal);
  return `<div class="shop-targets" id="${pfx}-targets">${targetPickerInner(pfx)}</div>`;
}
function targetPickerInner(pfx) {
  const sel = SHOP_TSEL[pfx] || [];
  const on = (em) => sel.some(s => shopTargetSame(s, em));
  const roster = SHOP_EMAILS.map(em =>
    `<label class="shop-tgt-opt${on(em) ? ' on' : ''}"><input type="checkbox" data-tgtem="${esc(em)}"${on(em) ? ' checked' : ''}/><span>${avatarTag(em)} ${esc(shortEmail(em))}</span></label>`).join('');
  const customs = sel.filter(s => !SHOP_EMAILS.some(em => shopTargetSame(em, s)));
  const chips = customs.map(s =>
    `<span class="shop-tgt-chip">${esc(s)}<button type="button" data-tgtdel="${esc(s)}" title="移除">✕</button></span>`).join('');
  return `
    <div class="shop-tgt-head muted small">🎁 對象 ${sel.length ? `<b>已選 ${sel.length} 人</b>` : '(選填,可多選)'}</div>
    <div class="shop-tgt-opts">${roster || '<span class="muted small">(還沒有團員名單)</span>'}</div>
    ${chips ? `<div class="shop-tgt-chips">${chips}</div>` : ''}
    <div class="shop-tgt-add">
      <input type="text" class="shop-tgt-new" maxlength="40" placeholder="其他對象(例:媽媽、同事)"/>
      <button type="button" class="btn-ghost shop-tgt-addbtn">＋ 加入</button>
    </div>`;
}
function bindTargetPicker(pfx) {
  const host = $('#' + pfx + '-targets'); if (!host) return;
  const redraw = () => {
    const pend = (host.querySelector('.shop-tgt-new') || {}).value || '';   // 保留還沒送出的輸入
    host.innerHTML = targetPickerInner(pfx);
    const ni = host.querySelector('.shop-tgt-new'); if (ni) ni.value = pend;
    bindTargetPicker(pfx);
  };
  host.querySelectorAll('[data-tgtem]').forEach(c => c.onchange = () => {
    const em = c.dataset.tgtem;
    const cur = SHOP_TSEL[pfx] || (SHOP_TSEL[pfx] = []);
    const i = cur.findIndex(s => shopTargetSame(s, em));
    if (c.checked) { if (i === -1) cur.push(em); } else if (i !== -1) cur.splice(i, 1);
    redraw();
  });
  host.querySelectorAll('[data-tgtdel]').forEach(b => b.onclick = () => {
    SHOP_TSEL[pfx] = (SHOP_TSEL[pfx] || []).filter(s => !shopTargetSame(s, b.dataset.tgtdel));
    redraw();
  });
  const input = host.querySelector('.shop-tgt-new'), addBtn = host.querySelector('.shop-tgt-addbtn');
  const doAdd = () => {
    const v = (input.value || '').trim();
    if (!v) return;
    const cur = SHOP_TSEL[pfx] || (SHOP_TSEL[pfx] = []);
    if (!cur.some(s => shopTargetSame(s, v))) cur.push(v);
    input.value = '';
    redraw();
    const ni = host.querySelector('.shop-tgt-new'); if (ni) ni.focus();
  };
  if (addBtn) addBtn.onclick = doAdd;
  if (input) input.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); doAdd(); } };
}
function readTargets(pfx) { return shopTargetList(SHOP_TSEL[pfx] || []); }
function readTarget(pfx) { return readTargets(pfx).join(','); }

function typeSelectHtml(pfx, curVal) {
  return `<select id="${pfx}-type" class="shop-type">${SHOP_TYPES.map(t => `<option value="${t}"${t === (curVal || '自用') ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
}

function shopMetaLine(it) {
  const bits = [];
  if (it.place) bits.push('📍 ' + esc(it.place));
  const tg = shopTargetsOf(it);
  if (tg.length) {
    const tags = tg.map(t => `<span class="shop-tgt-tag">${shopShortTarget(t)}</span>`).join('');
    bits.push('🎁 ' + (tg.length > 1 ? `對象 ${tg.length} 人:` : '') + tags);
  }
  if (it.amount !== '' && it.amount !== null && it.amount !== undefined && !isNaN(Number(it.amount))) bits.push('💰 NT$' + Number(it.amount).toLocaleString());
  return bits.join(' · ');
}
function shopCardHtml(it) {
  if (SHOP_EDIT && SHOP_EDIT.id === it.id) return shopEditHtml(it);
  const meta = shopMetaLine(it);
  const pub = it.isPublic ? '<span class="notepub is-pub">🌏 公開</span>' : '<span class="notepub">🔒 私人</span>';
  const pics = (it.images && it.images.length) ? `<div class="notepics shoppics">${it.images.map(im =>
    `<button class="notepic" data-full="${esc(noteFull(im))}"><img src="${esc(noteThumb(im))}" loading="lazy" alt="商品照片"/></button>`).join('')}</div>` : '';
  return `
    <div class="shopcard${it.bought ? ' bought' : ''}${it.mine ? '' : ' other'}">
      <label class="shopchk"><input type="checkbox" ${it.bought ? 'checked' : ''} ${it.mine ? '' : 'disabled'} data-shopbuy="${esc(it.id)}"/></label>
      ${pics}
      <div class="shopbody">
        <div class="shophead">
          <span class="shoptitle">${esc(it.name)}</span>
          ${shopBadge(it.type)}
          ${SHOP_SCOPE === 'public' ? `<span class="noteauthor" title="${esc(it.author || '')}">${avatarTag(it.author)} ${it.mine ? '我' : esc(shortEmail(it.author))}</span>` : ''}
          ${pub}
        </div>
        ${meta ? `<div class="shop-meta muted small">${meta}</div>` : ''}
        ${it.note ? `<div class="shop-note">${linkify(it.note)}</div>` : ''}
        ${it.link ? `<div class="shop-link">${linkify(it.link)}</div>` : ''}
      </div>
      ${it.mine ? `<div class="shopactions">
        <button class="btn-ghost" data-sedit="${esc(it.id)}" title="編輯">✎</button>
        <button class="notedel" data-sdel="${esc(it.id)}" title="刪除">✕</button>
      </div>` : ''}
    </div>`;
}
function shopEditHtml(it) {
  return `
    <div class="shopcard editing">
      <div class="noterow1">
        <input id="se-name" maxlength="60" value="${esc(it.name || '')}" placeholder="商品名稱"/>
        <input id="se-place" maxlength="60" value="${esc(it.place || '')}" placeholder="購買地點"/>
      </div>
      <div class="noterow1">
        ${typeSelectHtml('se', it.type)}
        <input id="se-amount" type="number" min="0" step="0.01" value="${esc(it.amount)}" placeholder="金額(選填)" inputmode="decimal"/>
      </div>
      ${targetPickerHtml('se', shopTargetsOf(it))}
      <textarea id="se-note" class="shop-note-input" maxlength="${SHOP_NOTE_MAX}" rows="3" placeholder="備註(選填,可換行:尺寸、顏色、代購交代事項…)">${esc(it.note || '')}</textarea>
      <input id="se-link" maxlength="300" value="${esc(it.link || '')}" placeholder="商品連結(選填)" style="width:100%;box-sizing:border-box;margin-bottom:8px"/>
      <div class="notekeeps" id="se-pics"></div>
      <div class="noterow2">
        <label class="notepick" for="se-files">📷 ＋ 加圖片</label>
        <input id="se-files" type="file" accept="image/*" multiple hidden/>
        <label class="notetog"><input id="se-bought" type="checkbox" ${it.bought ? 'checked' : ''}/> ✔ 已購買</label>
        <label class="notetog"><input id="se-pub" type="checkbox" ${it.isPublic ? 'checked' : ''}/> 🌏 公開給大家看</label>
        <span class="notebtns">
          <button id="se-cancel" class="btn-ghost">取消</button>
          <button id="se-save" class="btn">儲存修改</button>
        </span>
      </div>
      <p id="se-status" class="muted small" hidden></p>
    </div>`;
}
function drawShopping() {
  const list = sortedShop();
  const mineView = SHOP_SCOPE === 'mine';
  const form = mineView
    ? `<div class="addbar"><button id="s-open" class="btn">＋ 新增商品</button></div>`
    : `<p class="notehint muted small">這裡是大家公開的購物清單;想新增或修改,切回「${avatarTag(myEmail())} 自己的購物清單」。你自己公開的項目在這裡也能編輯。</p>`;
  const unbought = list.filter(x => !x.bought), bought = list.filter(x => x.bought);
  const listHtml = list.length
    ? unbought.map(shopCardHtml).join('')
      + (bought.length ? `<div class="shop-sep">— 已購買(${bought.length}) —</div>` + bought.map(shopCardHtml).join('') : '')
    : `<p class="muted noteempty">${mineView ? '還沒有想買的東西,先加一筆吧!' : '還沒有人公開購物清單。'}</p>`;
  $('#content').innerHTML = `
    <div class="section-title">🛒 購物清單 <span class="muted small">${mineView ? '(私人項目只有你自己看得到)' : '(所有人的公開項目)'}</span></div>
    <div class="seg noteseg">
      <button id="ss-mine" class="seg-btn ${mineView ? 'active' : ''}">${avatarTag(myEmail())} 自己的購物清單</button>
      <button id="ss-all" class="seg-btn ${mineView ? '' : 'active'}">🌏 大家的購物清單</button>
    </div>
    ${form}
    <div class="notebar"><span class="muted small">共 ${list.length} 項</span></div>
    ${listHtml}`;
  $('#ss-mine').onclick = () => switchShopScope('mine');
  $('#ss-all').onclick = () => switchShopScope('public');
  if (mineView) $('#s-open').onclick = openShopModal;
  $('#content').querySelectorAll('[data-shopbuy]').forEach(c => c.onchange = () => onToggleBought(c.dataset.shopbuy, c.checked));
  $('#content').querySelectorAll('[data-sedit]').forEach(b => b.onclick = () => startShopEdit(b.dataset.sedit));
  $('#content').querySelectorAll('[data-sdel]').forEach(b => b.onclick = () => onDelShop(b.dataset.sdel));
  $('#content').querySelectorAll('[data-full]').forEach(b => b.onclick = () => openNoteLightbox(b.dataset.full));
  bindShopEdit();
}
function drawShopPreviews() {
  const host = $('#s-previews'); if (!host) return;
  host.innerHTML = SHOP_IMGS.map((im, i) =>
    `<span class="notepv"><img src="${esc(im.dataURL)}" alt="${esc(im.name)}"/><button data-pvdel="${i}" title="移除">✕</button></span>`).join('');
  host.querySelectorAll('[data-pvdel]').forEach(b => b.onclick = () => { SHOP_IMGS.splice(+b.dataset.pvdel, 1); drawShopPreviews(); });
}
function shopStatus(t) { const el = $('#s-status'); if (el) { el.hidden = !t; el.textContent = t; } }
function openShopModal() {
  SHOP_IMGS = [];
  const ov = document.createElement('div');
  ov.className = 'nmodal addmodal';
  ov.innerHTML = `
    <div class="nmodal-card">
      <div class="nmodal-title">🛒 新增商品</div>
      <div class="nmodal-sec">商品名稱</div>
      <input id="s-name" maxlength="60" placeholder="商品名稱"/>
      <div class="nmodal-sec">購買地點</div>
      <input id="s-place" maxlength="60" placeholder="例:Olive Young"/>
      <div class="nmodal-sec">類型 / 金額</div>
      <div class="noterow1">
        ${typeSelectHtml('s', '自用')}
        <input id="s-amount" type="number" min="0" step="0.01" placeholder="金額(選填)" inputmode="decimal"/>
      </div>
      <div class="nmodal-sec">對象(可多選,也可自行新增)</div>
      ${targetPickerHtml('s', '')}
      <div class="nmodal-sec">備註(選填)</div>
      <textarea id="s-note" class="shop-note-input" maxlength="${SHOP_NOTE_MAX}" rows="3" placeholder="尺寸、顏色、代購交代事項…(可換行)"></textarea>
      <div class="nmodal-sec">商品連結(選填)</div>
      <input id="s-link" maxlength="300" placeholder="貼上商品網址"/>
      <div class="noterow2">
        <label class="notepick" for="s-files">📷 ＋ 加圖片(最多${SHOP_MAX}張)</label>
        <input id="s-files" type="file" accept="image/*" multiple hidden/>
        <div id="s-previews" class="notepreviews"></div>
      </div>
      <label class="notetog"><input id="s-pub" type="checkbox"/> 🌏 公開給大家看</label>
      <div class="nmodal-btns">
        <button id="s-cancel" class="btn-ghost">取消</button>
        <button id="s-add" class="btn">＋ 加入清單</button>
      </div>
      <p id="s-status" class="muted small" hidden></p>
    </div>`;
  document.body.appendChild(ov);
  ov.onclick = (e) => { if (e.target === ov) ov.remove(); };
  ov.querySelector('#s-cancel').onclick = () => ov.remove();
  ov.querySelector('#s-files').onchange = onPickShopImgs;
  ov.querySelector('#s-add').onclick = onAddShop;
  bindTargetPicker('s');
  drawShopPreviews();
}
async function onPickShopImgs(e) {
  const files = Array.from(e.target.files || []); e.target.value = '';
  if (!files.length) return;
  if (SHOP_IMGS.length + files.length > SHOP_MAX) { alert('每項最多 ' + SHOP_MAX + ' 張圖片'); return; }
  shopStatus('圖片壓縮中…');
  try { for (const f of files) SHOP_IMGS.push(await compressImage(f)); shopStatus(''); }
  catch (err) { shopStatus(''); alert(err.message); }
  drawShopPreviews();
}
async function onAddShop() {
  if (SHOP_BUSY) return;
  const name = $('#s-name').value.trim();
  if (!name) { alert('請填商品名稱'); return; }
  const place = $('#s-place').value.trim(), link = $('#s-link').value.trim();
  const type = $('#s-type').value, targets = readTargets('s'), target = targets.join(',');
  const note = $('#s-note').value.replace(/\r\n/g, '\n').slice(0, SHOP_NOTE_MAX);
  const amtRaw = $('#s-amount').value.trim(), amount = amtRaw === '' ? '' : Number(amtRaw);
  const isPublic = $('#s-pub').checked;
  SHOP_BUSY = true; $('#s-add').disabled = true;
  shopStatus(SHOP_IMGS.length ? '上傳中…(圖片較多要等一下)' : '儲存中…');
  try {
    const base = { name, place, link, type, target, targets, note, amount, isPublic, bought: false, mine: true, author: myEmail(), updatedAt: shopNowStr() };
    if (DEV) {
      const item = Object.assign({ id: 's' + Date.now(), images: SHOP_IMGS.map(im => im.dataURL) }, base);
      const all = devShopAll(); all.push(item); devShopSave(all); SHOP.push(item);
    } else {
      const imgs = SHOP_IMGS.map(im => ({ name: im.name, mime: 'image/jpeg', dataB64: im.dataURL.split(',')[1] }));
      const d = await apiPost('addShopping', { spreadsheetId: TRIP.spreadsheetId, item: { name, place, link, type, target, targets, note, amount, isPublic, images: imgs } });
      SHOP.push(Object.assign({ id: d.id, images: d.images }, base));
    }
    SHOP_IMGS = [];
    closeAddModal();
    drawShopping();
  } catch (e) { alert('儲存失敗:' + e.message); }
  finally { SHOP_BUSY = false; const b = $('#s-add'); if (b) b.disabled = false; shopStatus(''); }
}
function startShopEdit(id) {
  const it = SHOP.find(x => x.id === id);
  if (!it || !it.mine || SHOP_BUSY) return;
  SHOP_EDIT = { id, keep: (it.images || []).slice(), add: [] };
  drawShopping();
}
function drawShopEditPreviews() {
  const host = $('#se-pics'); if (!host || !SHOP_EDIT) return;
  host.innerHTML = SHOP_EDIT.keep.map((im, i) =>
    `<span class="notepv"><img src="${esc(noteThumb(im))}" alt="圖片"/><button data-kdel="${i}" title="移除">✕</button></span>`).join('')
    + SHOP_EDIT.add.map((im, i) =>
    `<span class="notepv new"><img src="${esc(im.dataURL)}" alt="${esc(im.name)}"/><button data-adel="${i}" title="移除">✕</button></span>`).join('');
  host.querySelectorAll('[data-kdel]').forEach(b => b.onclick = () => { SHOP_EDIT.keep.splice(+b.dataset.kdel, 1); drawShopEditPreviews(); });
  host.querySelectorAll('[data-adel]').forEach(b => b.onclick = () => { SHOP_EDIT.add.splice(+b.dataset.adel, 1); drawShopEditPreviews(); });
}
function bindShopEdit() {
  if (!SHOP_EDIT) return;
  bindTargetPicker('se');
  drawShopEditPreviews();
  const files = $('#se-files');
  if (files) files.onchange = async (e) => {
    const fs = Array.from(e.target.files || []); e.target.value = '';
    if (!fs.length) return;
    if (SHOP_EDIT.keep.length + SHOP_EDIT.add.length + fs.length > SHOP_MAX) { alert('每項最多 ' + SHOP_MAX + ' 張圖片'); return; }
    try { for (const f of fs) SHOP_EDIT.add.push(await compressImage(f)); } catch (err) { alert(err.message); }
    drawShopEditPreviews();
  };
  const cancel = $('#se-cancel'); if (cancel) cancel.onclick = () => { SHOP_EDIT = null; drawShopping(); };
  const save = $('#se-save'); if (save) save.onclick = onSaveShopEdit;
}
async function onSaveShopEdit() {
  if (SHOP_BUSY || !SHOP_EDIT) return;
  const id = SHOP_EDIT.id;
  const name = $('#se-name').value.trim();
  if (!name) { alert('請填商品名稱'); return; }
  const place = $('#se-place').value.trim(), link = $('#se-link').value.trim();
  const type = $('#se-type').value, targets = readTargets('se'), target = targets.join(',');
  const note = $('#se-note').value.replace(/\r\n/g, '\n').slice(0, SHOP_NOTE_MAX);
  const amtRaw = $('#se-amount').value.trim(), amount = amtRaw === '' ? '' : Number(amtRaw);
  const isPublic = $('#se-pub').checked, bought = $('#se-bought').checked;
  SHOP_BUSY = true; $('#se-save').disabled = true;
  const st = $('#se-status'); if (st) { st.hidden = false; st.textContent = SHOP_EDIT.add.length ? '上傳中…' : '儲存中…'; }
  try {
    const i = SHOP.findIndex(x => x.id === id);
    if (DEV) {
      const all = devShopAll(); const j = all.findIndex(x => x.id === id);
      const upd = { name, place, link, type, target, targets, note, amount, isPublic, bought, images: SHOP_EDIT.keep.concat(SHOP_EDIT.add.map(im => im.dataURL)), updatedAt: shopNowStr() };
      if (j !== -1) { Object.assign(all[j], upd); devShopSave(all); }
      if (i !== -1) Object.assign(SHOP[i], upd);
    } else {
      const newImages = SHOP_EDIT.add.map(im => ({ name: im.name, mime: 'image/jpeg', dataB64: im.dataURL.split(',')[1] }));
      const d = await apiPost('updateShopping', { spreadsheetId: TRIP.spreadsheetId, itemId: id,
        item: { name, place, link, type, target, targets, note, amount, isPublic, bought, keepImages: SHOP_EDIT.keep, newImages } });
      if (i !== -1) Object.assign(SHOP[i], { name, place, link, type, target, targets, note, amount, isPublic, bought, images: d.images, updatedAt: shopNowStr() });
    }
    SHOP_EDIT = null;
    if (SHOP_SCOPE === 'public' && !isPublic && i !== -1) SHOP.splice(i, 1);   // 大家的檢視改成私人 → 消失
    drawShopping();
  } catch (e) { alert('儲存失敗:' + e.message); const b = $('#se-save'); if (b) b.disabled = false; const s2 = $('#se-status'); if (s2) s2.hidden = true; }
  finally { SHOP_BUSY = false; }
}
async function onToggleBought(id, bought) {
  const it = SHOP.find(x => x.id === id);
  if (!it || !it.mine) return;
  it.bought = bought; it.updatedAt = shopNowStr();
  try {
    if (DEV) { const all = devShopAll(); const j = all.findIndex(x => x.id === id); if (j !== -1) { all[j].bought = bought; devShopSave(all); } }
    else await apiPost('setShoppingBought', { spreadsheetId: TRIP.spreadsheetId, itemId: id, bought });
  } catch (e) { alert('更新失敗:' + e.message); it.bought = !bought; }
  drawShopping();
}
async function onDelShop(id) {
  const it = SHOP.find(x => x.id === id);
  if (!it || !it.mine) return;
  if (!confirm('確定刪除這個項目?圖片也會一起刪除。')) return;
  const i = SHOP.findIndex(x => x.id === id); if (i === -1) return;
  const removed = SHOP.splice(i, 1)[0];
  try {
    if (DEV) devShopSave(devShopAll().filter(x => x.id !== id));
    else await apiPost('deleteShopping', { spreadsheetId: TRIP.spreadsheetId, itemId: id });
  } catch (e) { alert('刪除失敗:' + e.message); SHOP.splice(i, 0, removed); }
  drawShopping();
}

// ---------- 行李清單(依帳號隔離;打勾=已準備,出發前一天未勾會寄信提醒)----------
let PACK = [], PACK_BUSY = false;
const NOTIFY_ADMINS_FE = ['a20819z@gmail.com'];   // 顯示「寄通知信」按鈕的帳號(後端也會驗證)
const isNotifyAdminFE = () => DEV || NOTIFY_ADMINS_FE.indexOf(((USER && USER.email) || '').toLowerCase()) !== -1;

function sharedPackDefaults() {   // 從「行李清單」分頁抓帳號=「共用」的預設項目
  const sh = TRIP.sheets && TRIP.sheets['行李清單'];
  if (!sh || !sh.headers) return [];
  const cE = sh.headers.indexOf('帳號'), cN = sh.headers.indexOf('物品');
  if (cE === -1 || cN === -1) return [];
  return (sh.rows || []).filter(r => String(r[cE] || '') === '共用' && String(r[cN] || '').trim())
    .map(r => ({ name: String(r[cN]), done: false }));
}
async function loadPacking() {
  if (DEV) {
    const raw = LS.getItem('pack:' + TRIP.id);
    if (raw === null) { PACK = sharedPackDefaults(); return; }   // 沒存過 → 用共用預設清單起手
    try { PACK = JSON.parse(raw) || []; } catch (e) { PACK = []; }
    return;
  }
  const d = await apiPost('packing', { spreadsheetId: TRIP.spreadsheetId });
  PACK = d.items || [];
}
async function persistPacking() {
  if (DEV) { LS.setItem('pack:' + TRIP.id, JSON.stringify(PACK)); return; }
  await apiPost('savePacking', { spreadsheetId: TRIP.spreadsheetId, items: PACK });
}
async function renderPacking() {
  try { await loadPacking(); } catch (e) { $('#content').innerHTML = '<p class="muted">讀取行李清單失敗:' + esc(e.message) + '</p>'; return; }
  drawPacking();
}
function drawPacking() {
  const total = PACK.length, done = PACK.filter(p => p.done).length;
  const pct = total ? Math.round(done / total * 100) : 0;
  const rows = PACK.map((p, i) => `
    <div class="packrow ${p.done ? 'done' : ''}">
      <label class="packchk"><input type="checkbox" data-ptog="${i}" ${p.done ? 'checked' : ''}/><span class="packbox"></span><span class="packname">${esc(p.name)}</span></label>
      <button class="packdel" data-pdel="${i}" title="刪除">✕</button>
    </div>`).join('');
  $('#content').innerHTML = `
    <div class="section-title">🧳 行李清單 <span class="muted small">(只有你自己看得到)</span>
      ${isNotifyAdminFE() ? '<button id="p-notify" class="btn-ghost packnotify">📮 寄通知信</button>' : ''}
    </div>
    <div class="packwrap">
      <div class="packrings">${'<span class="packring"></span>'.repeat(8)}</div>
      <div class="packpad">
        <div class="packhead">
          <span class="packtitle">🧳 行李清單</span>
          <span class="packcount">${done}/${total}</span>
          <span class="padbar"><span class="padbar-fill" style="width:${pct}%"></span></span>
          <span class="packlbl">已準備${total && done === total ? ' 🎉' : ''}</span>
        </div>
        ${rows || '<p class="packempty">本子還是空的,把要帶的東西寫上來吧!<br/><span class="small">出發前一天還沒打勾的項目,會寄Email轟炸你 📨。</span></p>'}
        <div class="packadd">
          <span class="packbox ghost"></span>
          <input id="p-name" maxlength="60" placeholder="✎ 在這行寫下要帶的東西…"/>
          <button id="p-add" class="btn packplus" title="加入">＋</button>
        </div>
      </div>
    </div>
    <p class="muted small packhint">☑ 打勾=已放進行李;出發前一天早上會自動檢查,未打勾的項目前一天我就會寄信轟炸了(「 ゜Д゜)「📨。</p>`;
  $('#p-add').onclick = onAddPack;
  $('#p-name').onkeydown = (e) => { if (e.key === 'Enter') onAddPack(); };
  $('#content').querySelectorAll('[data-ptog]').forEach(b => b.onchange = () => onTogglePack(+b.dataset.ptog));
  $('#content').querySelectorAll('[data-pdel]').forEach(b => b.onclick = () => onDelPack(+b.dataset.pdel));
  const nb = $('#p-notify'); if (nb) nb.onclick = openNotifyModal;
}
async function packSave(revert) {
  if (PACK_BUSY) return false;
  PACK_BUSY = true;
  try { await persistPacking(); return true; }
  catch (e) { alert('儲存失敗:' + e.message); if (revert) revert(); return false; }
  finally { PACK_BUSY = false; }
}
async function onAddPack() {
  const inp = $('#p-name'), name = inp.value.trim();
  if (!name) return;
  PACK.push({ name, done: false });
  inp.value = '';
  await packSave(() => PACK.pop());
  drawPacking();
}
async function onTogglePack(i) {
  if (!PACK[i]) return;
  PACK[i].done = !PACK[i].done;
  await packSave(() => { PACK[i].done = !PACK[i].done; });
  drawPacking();
}
async function onDelPack(i) {
  if (!PACK[i]) return;
  if (!confirm('刪除「' + PACK[i].name + '」?')) return;
  const removed = PACK.splice(i, 1)[0];
  await packSave(() => PACK.splice(i, 0, removed));
  drawPacking();
}

// 載入可寄送名單(管理員)
async function loadNotifyEmails() {
  if (DEV) return [((USER && USER.email) || 'demo@local'), 'a20819z@gmail.com', 'leelin36942@gmail.com'];
  const d = await apiPost('notifyEmails', { spreadsheetId: TRIP.spreadsheetId });
  return d.emails || [];
}
// 收件人區塊(旅程名單勾選 + 全選 + 測試信箱),通知信/搶票說明共用
function recipientBlockHtml(emails) {
  return `
      <div class="nmodal-sec">收件人(這趟旅程的成員):</div>
      <label class="notetog nm-all"><input id="nm-all" type="checkbox"/> 全選</label>
      <div class="nmodal-list">${emails.map(em =>
        `<label class="notetog"><input type="checkbox" class="nm-to" value="${esc(em)}"/> ${avatarTag(em)} ${esc(em)}</label>`).join('')}</div>
      <div class="nmodal-sec">測試寄送(名單以外,逗號分隔,最多5個):</div>
      <input id="nm-extra" placeholder="例:test1@gmail.com, test2@gmail.com"/>`;
}
// 名單載入中的小轉圈(取代全頁 loading)
function recipientLoadingHtml() {
  return '<div class="nm-loading"><span class="spin"></span> 載入名單中…</div>';
}
// 非同步載入名單填入 #nm-rcpt,完成後綁全選、啟用送出鈕
async function fillRecipients(ov) {
  const host = ov.querySelector('#nm-rcpt');
  try {
    const emails = await loadNotifyEmails();
    host.innerHTML = recipientBlockHtml(emails);
    const all = ov.querySelector('#nm-all');
    if (all) all.onchange = (e) => ov.querySelectorAll('.nm-to').forEach(c => { c.checked = e.target.checked; });
    const send = ov.querySelector('#nm-send'); if (send) send.disabled = false;
  } catch (e) { host.innerHTML = '<p class="muted small" style="padding:8px 0">讀取名單失敗:' + esc(e.message) + '</p>'; }
}
// 從收件人區塊收集並驗證;回傳 {to, extra, total} 或 null(驗證失敗已跳 alert)
function collectRecipients(ov) {
  const to = Array.from(ov.querySelectorAll('.nm-to:checked')).map(c => c.value);
  const extraEl = ov.querySelector('#nm-extra');
  const extra = (extraEl ? extraEl.value : '').split(/[,;、\s]+/).map(s => s.trim()).filter(Boolean);
  if (!to.length && !extra.length) { alert('請至少勾選或輸入一個收件人'); return null; }
  if (extra.length > 5) { alert('測試收件人最多 5 個'); return null; }
  const bad = extra.find(t => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t));
  if (bad) { alert('Email 格式不對:' + bad); return null; }
  const total = to.length + extra.filter(t => to.indexOf(t.toLowerCase()) === -1).length;
  return { to, extra, total };
}

// ---------- 管理員:寄搶票說明(內建教學步驟 + 日期/時間/備註)----------
const TICKET_STEPS =
`〔開賣前〕
· 售票平台Interpark Global;未開賣的場點「buy now」會顯示幾點開搶
· 第一場07/27開賣;07/30那場可先拿來練手
〔開賣當下〕
· 人多會排隊,不用狂按,等系統自動排進去
· 進場後輸入驗證碼(全大寫)
〔選位〕
· 先選上方General Seat(紫色/綠色常被搶完)
· 選好座位區,下方兩個按鈕才會亮:左=輸入張數自動選位、右=自己手動選位
· 自動選位可連續三次,三次後跳掉要再按一次
〔釋票＆撿漏〕
· 韓國15:00／台灣14:00開賣;不會整場釋票,03分、08分再點進去(有人15分才刷到)
〔刷卡付款〕
· 資料務必正確:Email、電話、護照號碼、刷卡卡號
· 刷卡人姓名要與護照一致;電話格式 +886 9xxxxxxxx(去掉開頭0)`;
// 產生台灣時間下拉選項(12:00–20:00,每30分鐘一格),最後保留「自訂」
function ticketTimeOptions() {
  let opts = '<option value="">請選擇台灣時間</option>';
  for (let m = 12 * 60; m <= 20 * 60; m += 30) {
    const hh = String(Math.floor(m / 60)).padStart(2, '0');
    const mm = String(m % 60).padStart(2, '0');
    opts += `<option value="${hh}:${mm}">台灣 ${hh}:${mm}</option>`;
  }
  opts += '<option value="__custom__">自訂…</option>';
  return opts;
}
// 由台灣時間換算成寄信用字串:韓國HH:MM / 台灣HH:MM(韓國 = 台灣 +1 小時)
function twToTimeStr(tw) {
  const [h, m] = tw.split(':').map(Number);
  const kh = String(h + 1).padStart(2, '0');
  const th = String(h).padStart(2, '0');
  const mm = String(m).padStart(2, '0');
  return `韓國${kh}:${mm} / 台灣${th}:${mm}`;
}

function openTicketModal() {
  const ov = document.createElement('div');
  ov.className = 'nmodal';
  ov.innerHTML = `
    <div class="nmodal-card">
      <div class="nmodal-title">🎫 寄搶票通知</div>
      <div class="nmodal-sec">比賽場次</div>
      <input id="tk-match" maxlength="60" placeholder="例:8/5(三) M1 BRO vs NS"/>
      <div class="nmodal-sec">搶票日期</div>
      <input id="tk-date" type="date"/>
      <div class="nmodal-sec">開賣時間(選台灣時間即可,寄出時會自動換算韓國時間)</div>
      <select id="tk-time-sel">${ticketTimeOptions()}</select>
      <input id="tk-time" maxlength="40" placeholder="例:韓國16:00 / 台灣15:00" hidden style="margin-top:8px"/>
      <p id="tk-time-preview" class="muted small" style="margin:2px 0 8px" hidden></p>
      <div class="nmodal-sec">其他備註(選填,會放在時間下方)</div>
      <textarea id="tk-note" rows="2" maxlength="500" placeholder="例:記得先開好Interpark帳號、刷卡資料備妥"></textarea>
      <div id="nm-rcpt">${recipientLoadingHtml()}</div>
      <p class="muted small" style="margin:8px 0 0">📄 搶票步驟教學已內建,會自動附在信裡並帶「看完整說明」連結,不用重打。</p>
      <div class="nmodal-btns">
        <button id="nm-cancel" class="btn-ghost">取消</button>
        <button id="nm-send" class="btn" disabled>寄出</button>
      </div>
      <p id="nm-status" class="muted small" hidden></p>
    </div>`;
  document.body.appendChild(ov);
  ov.onclick = (e) => { if (e.target === ov) ov.remove(); };
  ov.querySelector('#nm-cancel').onclick = () => ov.remove();
  fillRecipients(ov);   // 名單用小轉圈就地載入,不跳全頁 loading
  // 選「自訂」時顯示自由輸入欄,其餘時候隱藏
  const timeSel = ov.querySelector('#tk-time-sel'), timeInput = ov.querySelector('#tk-time');
  const timePreview = ov.querySelector('#tk-time-preview');
  // 依目前選擇算出寄出的時間字串(自訂=直接用輸入欄)
  const currentTimeStr = () =>
    timeSel.value === '__custom__' ? timeInput.value.trim()
    : timeSel.value ? twToTimeStr(timeSel.value) : '';
  const refreshPreview = () => {
    const str = currentTimeStr();
    timePreview.textContent = str ? '寄出會顯示:' + str : '';
    timePreview.hidden = !str;
  };
  timeSel.onchange = () => {
    const custom = timeSel.value === '__custom__';
    timeInput.hidden = !custom;
    if (custom) timeInput.focus(); else timeInput.value = '';
    refreshPreview();
  };
  timeInput.oninput = refreshPreview;
  ov.querySelector('#nm-send').onclick = async () => {
    const rcpt = collectRecipients(ov); if (!rcpt) return;
    const match = ov.querySelector('#tk-match').value.trim();
    const date = ov.querySelector('#tk-date').value;
    const time = currentTimeStr();
    const note = ov.querySelector('#tk-note').value.trim();
    if (!date && !time) { alert('請至少填搶票日期或開賣時間'); return; }
    const linkUrl = location.origin + location.pathname + '#t=' + encodeURIComponent(TRIP.id) + '&s=' + encodeURIComponent('LCK彈性方案') + '&go=ticket';
    const payload = { match, date, time, note, to: rcpt.to, extra: rcpt.extra, linkUrl };
    const btn = ov.querySelector('#nm-send'), st = ov.querySelector('#nm-status');
    btn.disabled = true; st.hidden = false; st.textContent = '寄送中…';
    try {
      if (DEV) await new Promise(r => setTimeout(r, 600));
      else await apiPost('sendTicketNotify', { spreadsheetId: TRIP.spreadsheetId, payload });
      st.textContent = '已寄出給 ' + rcpt.total + ' 人!';
      setTimeout(() => ov.remove(), 900);
    } catch (e) { btn.disabled = false; st.hidden = true; alert('寄送失敗:' + e.message); }
  };
}

// ---------- 管理員:寄通知信(收件人=這趟旅程的名單,勾選寄送)----------
function openNotifyModal() {
  const ov = document.createElement('div');
  ov.className = 'nmodal';
  ov.innerHTML = `
    <div class="nmodal-card">
      <div class="nmodal-title">📮 寄通知信</div>
      <div id="nm-rcpt">${recipientLoadingHtml()}</div>
      <input id="nm-subject" maxlength="60" placeholder="主旨(預設:旅程通知)"/>
      <textarea id="nm-msg" rows="5" maxlength="2000" placeholder="要通知大家什麼?"></textarea>
      <div class="nmodal-btns">
        <button id="nm-cancel" class="btn-ghost">取消</button>
        <button id="nm-send" class="btn" disabled>寄出</button>
      </div>
      <p id="nm-status" class="muted small" hidden></p>
    </div>`;
  document.body.appendChild(ov);
  ov.onclick = (e) => { if (e.target === ov) ov.remove(); };
  ov.querySelector('#nm-cancel').onclick = () => ov.remove();
  fillRecipients(ov);   // 名單用小轉圈就地載入,不跳全頁 loading
  ov.querySelector('#nm-send').onclick = async () => {
    const rcpt = collectRecipients(ov); if (!rcpt) return;
    const subject = ov.querySelector('#nm-subject').value.trim() || '旅程通知';
    const message = ov.querySelector('#nm-msg').value.trim();
    if (!message) { alert('通知內容是空的'); return; }
    const btn = ov.querySelector('#nm-send'), st = ov.querySelector('#nm-status');
    btn.disabled = true; st.hidden = false; st.textContent = '寄送中…';
    try {
      if (DEV) await new Promise(r => setTimeout(r, 600));
      else await apiPost('sendNotify', { spreadsheetId: TRIP.spreadsheetId, to: rcpt.to, extra: rcpt.extra, subject, message });
      st.textContent = '已寄出給 ' + rcpt.total + ' 人!';
      setTimeout(() => ov.remove(), 900);
    } catch (e) { btn.disabled = false; st.hidden = true; alert('寄送失敗:' + e.message); }
  };
}

function renderView() {
  const sh = TRIP.sheets[curSheet];
  // LCK彈性方案:管理員可在此寄「搶票說明」通知信(右上角)
  const btn = (curSheet === 'LCK彈性方案' && isNotifyAdminFE())
    ? '<button id="tk-notify" class="btn-ghost packnotify">🎫 寄搶票說明</button>' : '';
  const title = `<div class="section-title">${ICONS[curSheet] || ''} ${esc(curSheet)}${btn}</div>`;
  $('#content').innerHTML = title + (curSheet === '每日行程' ? renderTimeline(sh) : renderTable(sh));
  const tk = $('#tk-notify'); if (tk) tk.onclick = openTicketModal;
  // 從搶票通知信連結進來:捲到搶票說明(旗標只觸發一次)
  if (curSheet === 'LCK彈性方案' && PENDING_TICKET_SCROLL) { PENDING_TICKET_SCROLL = false; scrollToTicket(); }
}
// 捲到搶票說明;內含圖片會邊載入邊撐高,故載入後再校正一次位置
function scrollToTicket() {
  const el = document.getElementById('ticket-guide');
  if (!el) return;
  const go = () => el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  setTimeout(go, 300);
  el.querySelectorAll('img').forEach(img => { if (!img.complete) img.addEventListener('load', () => setTimeout(go, 60), { once: true }); });
}
function renderTimeline(sh) {
  const H = sh.headers, idx = (l, d) => { const i = H.indexOf(l); return i === -1 ? d : i; };
  const cD = idx('日期', 0), cW = idx('星期', 1), cT = idx('時間', 2), cA = idx('行程', 3), cL = idx('地點/地址', 4), cV = idx('交通方式', 5), cN = idx('備註', 6);
  let curD = '', curW = '', groups = [];
  sh.rows.forEach(r => {
    if (r[cD]) { curD = r[cD]; curW = r[cW]; }
    const d = r[cD] || curD;
    if (!groups.length || groups[groups.length - 1].date !== d) groups.push({ date: d, dow: (r[cD] ? r[cW] : curW), slots: [] });
    groups[groups.length - 1].slots.push(r);
  });
  return groups.map((g, gi) => `
    <div class="day" id="day-${gi}">
      <div class="day-head"><span class="day-date">${esc(g.date)}</span><span class="day-dow">${esc(g.dow)}</span></div>
      <div class="slots">
        ${g.slots.map(r => {
          const meta = [];
          if (r[cL] && r[cL] !== '—') meta.push(`<span class="tagpill loc">📍 ${esc(r[cL])}</span>`);
          if (r[cV] && r[cV] !== '—') meta.push(`<span class="tagpill via">🚇 ${esc(r[cV])}</span>`);
          return `<div class="slot"><div class="slot-time">${esc(r[cT])}</div>
            <div class="slot-body"><div class="act">${esc(r[cA])}</div>
              ${meta.length ? `<div class="slot-meta">${meta.join('')}</div>` : ''}
              ${r[cN] && r[cN] !== '—' ? `<div class="slot-note">${linkify(r[cN])}</div>` : ''}
            </div></div>`;
        }).join('')}
      </div>
    </div>`).join('');
}
function renderTable(sh) {
  const all = [sh.headers].concat(sh.rows); let cols = 0;
  all.forEach(r => { for (let i = 0; i < r.length; i++) if ((r[i] ?? '') !== '') cols = Math.max(cols, i + 1); });
  const headers = sh.headers.slice(0, cols); let notes = [], bodyRows = [];
  sh.rows.forEach(r => {
    const filled = r.slice(0, cols).filter(c => (c ?? '') !== '');
    if (filled.length <= 1) { if (filled.length === 1) notes.push(filled[0]); } else bodyRows.push(r.slice(0, cols));
  });
  // 把「搶票教學」那段(從該標題列到最後)抽出來,做成結構化卡片,不跟前面的 note 混在一起
  let guide = [];
  const gi = notes.findIndex(n => /^搶票教學/.test(n));
  if (gi !== -1) { guide = notes.slice(gi); notes = notes.slice(0, gi); }
  const hasHeader = headers.some(h => h !== '');
  const thead = hasHeader ? `<thead><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>` : '';
  const tbody = bodyRows.map(r => `<tr>${r.map(c => { const v = (c ?? '').toString(); return `<td>${/https?:\/\//.test(v) ? linkify(v) : esc(v)}</td>`; }).join('')}</tr>`).join('');
  let html = '';
  if (bodyRows.length) html += `<div class="tablewrap"><table class="tbl">${thead}<tbody>${tbody}</tbody></table></div>`;
  if (notes.length) html += `<div class="notes">${notes.map(n => `<div class="note">${richText(n)}</div>`).join('')}</div>`;
  if (guide.length) html += renderTicketGuide(guide);
  return html || '<p class="muted">這個分頁沒有內容。</p>';
}
// 搶票教學:標題橫幅 + 分組(〔..〕小標)+ 編號步驟 + 內嵌圖(附說明),整段一張卡片
function renderTicketGuide(lines) {
  const head = (lines[0] || '').split('※');
  const title = (head[0] || '搶票教學').replace(/[:：]\s*$/, '').trim();
  const source = head[1] ? head[1].trim() : '';
  let body = '';
  lines.slice(1).forEach(raw => {
    const line = (raw || '').trim(); if (!line) return;
    const sec = line.match(/^〔(.+)〕$/);
    const img = line.match(/^\[\[img:([\w.\-]+)\]\]\s*(.*)$/);
    const step = line.match(/^(\d+)\.\s*(.*)$/);
    if (sec) body += `<div class="tksec">${esc(sec[1])}</div>`;
    else if (img) body += `<figure class="tkfig"><img class="inlineimg" src="image/ticket/${img[1]}" alt="搶票說明圖" loading="lazy" onclick="openNoteLightbox('image/ticket/${img[1]}')" onerror="this.classList.add('imgmiss')"/>${img[2] ? `<figcaption>${esc(img[2])}</figcaption>` : ''}</figure>`;
    else if (step) body += `<div class="tkstep"><span class="tknum">${step[1]}</span><span class="tktext">${richText(step[2])}</span></div>`;
    else body += `<div class="tkline">${richText(line)}</div>`;
  });
  return `<div class="tkguide" id="ticket-guide">
    <div class="tkguide-head">🎫 ${esc(title)}${source ? `<span class="tksrc">${esc(source)}</span>` : ''}</div>
    <div class="tkguide-body">${body}</div>
  </div>`;
}

// ---------- 編輯 ----------
function enterEdit() {
  const sh = TRIP.sheets[curSheet]; let cols = sh.headers.length;
  sh.rows.forEach(r => cols = Math.max(cols, r.length)); cols = Math.max(cols, 1);
  const pad = a => { const x = (a || []).slice(0, cols); while (x.length < cols) x.push(''); return x.map(v => (v ?? '').toString()); };
  editModel = { cols, headers: pad(sh.headers), rows: sh.rows.map(pad) };
  renderEdit();
}
function renderEdit() {
  const em = editModel;
  const title = `<div class="section-title">${ICONS[curSheet] || ''} ${esc(curSheet)} · 編輯</div>`;
  const head = `<thead><tr>${em.headers.map((h, c) => `<th><input data-h="${c}" value="${esc(h)}" placeholder="欄名"/></th>`).join('')}<th class="rowdel"></th></tr></thead>`;
  const body = em.rows.map((row, r) => `<tr>${row.map((cell, c) => `<td><textarea data-r="${r}" data-c="${c}" rows="1">${esc(cell)}</textarea></td>`).join('')}<td class="rowdel"><button data-del="${r}" title="刪除這列">✕</button></td></tr>`).join('');
  $('#content').innerHTML = title + `<div class="editwrap"><table class="grid">${head}<tbody>${body}</tbody></table></div>` +
    `<div class="colbtns"><button class="btn-ghost" id="add-col">＋ 新增欄</button></div>` +
    `<p class="edit-hint">直接點格子修改;空白列在儲存時會自動移除。「每日行程」可在「緯度/經度」欄填座標,該地點就會出現在上方地圖。改完按上方「儲存」。</p>`;
  const c = $('#content');
  c.querySelectorAll('input[data-h]').forEach(el => el.oninput = () => { em.headers[+el.dataset.h] = el.value; dirty = true; });
  c.querySelectorAll('textarea[data-r]').forEach(el => { autosize(el); el.oninput = () => { em.rows[+el.dataset.r][+el.dataset.c] = el.value; dirty = true; autosize(el); }; });
  c.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { em.rows.splice(+b.dataset.del, 1); dirty = true; renderEdit(); });
  $('#add-col').onclick = () => { em.cols++; em.headers.push(''); em.rows.forEach(r => r.push('')); dirty = true; renderEdit(); };
}
function autosize(el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }
async function saveCurrent() {
  const rows = editModel.rows.map(r => r.map(c => (c ?? '').toString())).filter(r => r.some(c => c.trim() !== ''));
  const sheet = { headers: editModel.headers.map(h => (h ?? '').toString()), rows };
  $('#save-btn').disabled = true; $('#save-status').textContent = '儲存中…';
  try {
    await saveSheetRemote(curSheet, sheet); dirty = false; $('#save-status').textContent = '已儲存';
    if (curSheet === '每日行程') renderMap();
    setMode('view');
  } catch (e) { $('#save-status').textContent = '儲存失敗:' + e.message; }
  finally { $('#save-btn').disabled = false; }
}

// ---------- 登入(僅上線時需要;本機 DEV 自動略過)----------
// 登入狀態用後端簽發的 session 憑證(可維持約一週),不再直接用 Google 的 ID token
// ——Google ID token 固定 1 小時過期且不可調整,那是之前「過一陣子就自動登出」的原因。
const SESS_KEY = 'sess';
function saveSession(token, exp) {
  SESSION = token || null;
  try {
    if (SESSION) { LS.setItem(SESS_KEY, SESSION); if (exp) LS.setItem(SESS_KEY + 'Exp', String(exp)); }
    else { LS.removeItem(SESS_KEY); LS.removeItem(SESS_KEY + 'Exp'); }
  } catch (e) {}
}
function loadSession() { try { return LS.getItem(SESS_KEY); } catch (e) { return null; } }
function clearAuth() {
  SESSION = null; ID_TOKEN = null;
  saveSession(null);
  try { LS.removeItem('idt'); } catch (e) {}
}
// 憑證失效時:清掉狀態、跳回登入畫面(而不是在分頁裡丟一句看不懂的紅字)
function onAuthExpired(msg) {
  clearAuth();
  USER = null;
  hideLoading();
  const gate = $('#login-gate');
  if (gate && gate.hidden === false) return;      // 已經在登入畫面就不重複處理
  startLogin();
  showLoginErr(msg || '登入已過期,請重新登入');
}
async function apiRaw(action, params) {
  const body = Object.assign({ action }, params);
  if (SESSION) body.session = SESSION;            // 平常用 session
  if (ID_TOKEN) body.idToken = ID_TOKEN;          // 首次登入才需要 Google 憑證
  const res = await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body) });
  const d = await res.json();
  if (d && d.session) saveSession(d.session, d.sessionExp);   // 後端續期後換上新憑證
  if (!d.ok) {
    const err = new Error(d.error || '錯誤');
    if (d.authFail) { err.authFail = true; onAuthExpired(d.error); }
    throw err;
  }
  return d.data;
}
async function apiPost(action, params) { return apiRaw(action, params); }
function startLogin() {
  const gate = $('#login-gate');
  if (gate) { gate.hidden = false; gate.querySelector('p').textContent = '請用 Google 帳號登入(＊゜ー゜)b'; }   // 現在任何 Google 帳號都能登入
  if (!CFG.GOOGLE_CLIENT_ID) { showLoginErr('尚未設定 GOOGLE_CLIENT_ID(請編輯 config.js)'); return; }
  (function init() {
    if (!(window.google && google.accounts && google.accounts.id)) return setTimeout(init, 200);
    google.accounts.id.initialize({ client_id: CFG.GOOGLE_CLIENT_ID, callback: onCredential, auto_select: true });
    google.accounts.id.renderButton($('#gbtn'), { theme: 'filled_blue', size: 'large', text: 'signin_with', shape: 'rectangular' });
    try { google.accounts.id.prompt(); } catch (e) {}
  })();
}
function showLoginErr(msg) { const e = $('#login-err'); if (e) { e.hidden = false; e.textContent = msg; } }
async function onCredential(resp) {
  ID_TOKEN = resp.credential;
  try {
    setUser(await apiPost('me', {}));      // 後端驗證 Google 憑證,回傳一週有效的 session 和自己的旅程
    if (location.search) history.replaceState(null, '', location.pathname + location.hash);   // 拿掉 ?login=1
    ID_TOKEN = null;                       // 已換到 session,Google 的短命憑證就不留了
    $('#login-gate').hidden = true;
    const err = $('#login-err'); if (err) err.hidden = true;
    showLoading();
    try { await restoreFromHash(); } finally { hideLoading(); }
  } catch (e) {
    ID_TOKEN = null;
    if (!e.authFail) showLoginErr('登入失敗:' + e.message);
  }
}

// ---------- 啟動 ----------
async function boot() {
  showLoading();
  if (DEV) { USER = { email: 'demo@local', name: '本機示範' }; AVATAR_OF = { 'demo@local': LS.getItem('avatar2:demo') || '' }; try { await restoreFromHash(); } finally { hideLoading(); } return; }
  const saved = loadSession();
  if (saved) {
    SESSION = saved;
    try {
      setUser(await apiPost('me', {}));    // 憑證還有效就直接進去,不必再經過 Google
      const g = $('#login-gate'); if (g) g.hidden = true;
      try { await restoreFromHash(); } finally { hideLoading(); }
      return;
    }
    catch (e) {
      clearAuth();
      if (e.authFail) return;              // onAuthExpired 已經把登入畫面帶出來了
    }
  }
  try { LS.removeItem('idt'); } catch (e) {}   // 清掉舊版存的 Google 憑證
  // 沒登入:一般進站先看公開預設頁;按了登入(?login=1)或從通知信連結(#…)進來才直接顯示登入畫面
  if (!saved && !location.hash && !/[?&]login=1/.test(location.search)) { location.replace('landing.html'); return; }
  hideLoading();   // 進登入畫面時收掉遮罩
  startLogin();
}
boot();

