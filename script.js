const observer = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add('visible');
      observer.unobserve(entry.target);
    }
  });
}, { threshold: 0.12 });
document.querySelectorAll('.reveal').forEach(el => observer.observe(el));

const menuButton = document.querySelector('.menu-toggle');
const nav = document.querySelector('.topbar nav');
menuButton.addEventListener('click', () => nav.classList.toggle('open'));
nav.querySelectorAll('a').forEach(link => link.addEventListener('click', () => nav.classList.remove('open')));

// Лёгкий параллакс для декоративного зимнего свечения.
window.addEventListener('pointermove', (event) => {
  const x = (event.clientX / window.innerWidth - .5) * 10;
  const y = (event.clientY / window.innerHeight - .5) * 10;
  document.querySelector('.aurora-one').style.transform = `translate(${x}px, ${y}px)`;
}, { passive: true });

// Личный кабинет: вход по игровому нику и паролю, загрузка MP3 в каталог и плейлист.
(() => {
  const root = document.getElementById('musicCabinet');
  if (!root) return;

  // Адрес API музыкального кабинета (папка gomazing-music-cabinet на PHP-хостинге).
  // Локально: http://127.0.0.1:8099/api.php — запускается через «Запустить-сайт.bat».
  const API = 'http://127.0.0.1:8099/api.php';
  const STORAGE_KEY = 'ymazing_music_cabinet';
  const CHUNK = 512 * 1024;

  const loginForm = document.getElementById('musicLoginForm');
  const nickInput = document.getElementById('musicNick');
  const passInput = document.getElementById('musicPass');
  const loginBtn = document.getElementById('musicLoginBtn');
  const accountBox = document.getElementById('musicAccount');
  const who = document.getElementById('musicWho');
  const logoutBtn = document.getElementById('musicLogout');
  const drop = document.getElementById('musicDrop');
  const fileInput = document.getElementById('musicFile');
  const fileName = document.getElementById('musicFileName');
  const titleInput = document.getElementById('musicTitle');
  const artistInput = document.getElementById('musicArtist');
  const uploadBtn = document.getElementById('musicUploadBtn');
  const progress = document.getElementById('musicProgress');
  const progressBar = document.getElementById('musicProgressBar');
  const tracksBox = document.getElementById('musicTracksBox');
  const tracksCount = document.getElementById('musicTracksCount');
  const tracksList = document.getElementById('musicTracksList');
  const status = document.getElementById('musicStatus');

  // Резервный режим: кабинет недоступен — грузим файл на файл-хостинг и выдаём ссылку.
  const FALLBACK_UPLOAD = 'https://litterbox.catbox.moe/resources/internals/api.php';
  const FALLBACK_MAX = 100 * 1024 * 1024;
  const fallbackBox = document.getElementById('musicFallback');
  const fbDrop = document.getElementById('musicDrop2');
  const fbInput = document.getElementById('musicFile2');
  const fbName = document.getElementById('musicFileName2');
  const fbBtn = document.getElementById('musicFallbackBtn');
  const fbResult = document.getElementById('musicFallbackResult');
  const fbLink = document.getElementById('musicFallbackLink');
  const fbCopy = document.getElementById('musicFallbackCopy');
  let fbFile = null;
  let fbBusy = false;

  const state = { token: '', nickname: '', limit: 20, maxBytes: 25 * 1024 * 1024 };
  let file = null;
  let busy = false;

  function showStatus(text, kind) {
    status.textContent = text || '';
    status.className = 'music-status' + (kind ? ' ' + kind : '');
  }

  function saveState() {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
        token: state.token, nickname: state.nickname, limit: state.limit, maxBytes: state.maxBytes,
      }));
    } catch (e) { /* приватный режим — просто не запоминаем вход */ }
  }

  function loadState() {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved && saved.token) {
        state.token = String(saved.token);
        state.nickname = String(saved.nickname || '');
        if (saved.limit) state.limit = Number(saved.limit) || state.limit;
        if (saved.maxBytes) state.maxBytes = Number(saved.maxBytes) || state.maxBytes;
      }
    } catch (e) { /* битые данные — пропускаем */ }
  }

  function clearState() {
    state.token = '';
    try { sessionStorage.removeItem(STORAGE_KEY); } catch (e) {}
  }

  function setBusy(value) {
    busy = value;
    loginBtn.disabled = value;
    uploadBtn.disabled = value;
  }

  function showLoggedIn(logged) {
    loginForm.hidden = logged;
    accountBox.hidden = !logged;
    if (logged) who.textContent = state.nickname || 'игрок';
    if (!logged) tracksBox.hidden = true;
  }

  async function request(action, formData, query) {
    let url = API + '?action=' + encodeURIComponent(action);
    if (query) url += '&' + query;
    const options = formData ? { method: 'POST', body: formData } : { method: 'GET' };
    let response;
    try {
      response = await fetch(url, options);
    } catch (e) {
      throw new Error('NO_CONNECTION');
    }
    let data = null;
    try { data = await response.json(); } catch (e) { data = null; }
    if (!data || typeof data !== 'object') {
      throw new Error('Некорректный ответ сервера кабинета (код ' + response.status + ').');
    }
    if (!response.ok || !data.ok) {
      const err = new Error(data.message || ('Ошибка ' + response.status));
      err.httpStatus = response.status;
      throw err;
    }
    return data;
  }

  function describeError(err) {
    if (!err) return 'Неизвестная ошибка.';
    if (err.message === 'NO_CONNECTION') return 'Личный кабинет сейчас недоступен — нет связи с сервером кабинета.';
    return err.message;
  }

  function enableFallback() {
    loginForm.hidden = true;
    accountBox.hidden = true;
    if (fallbackBox) fallbackBox.hidden = false;
    showStatus('');
  }

  function fbSetFile(selected) {
    if (!selected) return;
    const isMp3 = /\.mp3$/i.test(selected.name) || selected.type === 'audio/mpeg' || selected.type === 'audio/mp3';
    if (!isMp3) {
      fbFile = null;
      fbName.textContent = 'Выбрать MP3-файл';
      showStatus('Нужен файл в формате MP3.', 'error');
      return;
    }
    if (selected.size > FALLBACK_MAX) {
      fbFile = null;
      fbName.textContent = 'Выбрать MP3-файл';
      showStatus('Файл больше 100 МБ — выбери файл поменьше.', 'error');
      return;
    }
    fbFile = selected;
    fbName.textContent = selected.name;
    if (fbResult) fbResult.hidden = true;
    showStatus('');
  }

  async function fbUploadGoFile(file) {
    const sres = await fetch('https://api.gofile.io/servers');
    const sj = await sres.json();
    const servers = sj && sj.data && sj.data.servers;
    const server = servers && servers[0] && servers[0].name;
    if (!server) throw new Error('gofile: нет сервера');
    const body = new FormData();
    body.append('file', file, file.name);
    const r = await fetch('https://' + server + '.gofile.io/uploadFile', { method: 'POST', body });
    let j = null;
    try { j = await r.json(); } catch (e) { j = null; }
    const link = j && j.data && j.data.downloadPage;
    if (!link) throw new Error('gofile: код ' + r.status);
    return link;
  }

  async function fbUploadTmpfiles(file) {
    const body = new FormData();
    body.append('file', file, file.name);
    const r = await fetch('https://tmpfiles.org/api/v1/upload', { method: 'POST', body });
    let j = null;
    try { j = await r.json(); } catch (e) { j = null; }
    const link = j && j.data && j.data.url;
    if (!link) throw new Error('tmpfiles: код ' + r.status);
    return link;
  }

  async function fbUploadLitterbox(file) {
    const body = new FormData();
    body.append('reqtype', 'fileupload');
    body.append('time', '72h');
    body.append('fileToUpload', file, file.name);
    const r = await fetch(FALLBACK_UPLOAD, { method: 'POST', body });
    const text = (await r.text()).trim();
    if (!/^https?:\/\//.test(text)) throw new Error('litterbox: код ' + r.status);
    return text;
  }

  async function fbUpload() {
    if (fbBusy) return;
    if (!fbFile) {
      showStatus('Сначала выбери MP3-файл.', 'error');
      return;
    }
    fbBusy = true;
    fbBtn.disabled = true;
    showStatus('Загружаю трек…');
    const hosts = [fbUploadTmpfiles, fbUploadGoFile, fbUploadLitterbox];
    const errors = [];
    try {
      let link = '';
      for (const host of hosts) {
        try {
          link = await host(fbFile);
          if (link) break;
        } catch (e) {
          errors.push(e && e.message ? e.message : 'ошибка');
        }
      }
      if (!link) {
        throw new Error('хостинги не приняли файл (' + errors.join('; ') + ')');
      }
      fbLink.value = link;
      fbResult.hidden = false;
      showStatus('Готово! Ссылка на трек получена.', 'ok');
    } catch (err) {
      showStatus('Не удалось загрузить: ' + (err && err.message ? err.message : 'ошибка сети') + '. Попробуй ещё раз.', 'error');
    } finally {
      fbBusy = false;
      fbBtn.disabled = false;
    }
  }

  async function apiAvailable() {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    try {
      const r = await fetch(API + '?action=ping', { signal: ctrl.signal });
      clearTimeout(timer);
      if (!r.ok) return false;
      const j = await r.json();
      return !!(j && j.ok);
    } catch (e) {
      clearTimeout(timer);
      return false;
    }
  }

  function fmtDuration(ms) {
    const total = Math.max(0, Math.round((ms || 0) / 1000));
    return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
  }

  function fmtBytes(bytes) {
    if (bytes >= 1048576) return (bytes / 1048576).toFixed(1) + ' МБ';
    return Math.max(1, Math.ceil(bytes / 1024)) + ' КБ';
  }

  function renderTracks(tracks, limit) {
    const list = Array.isArray(tracks) ? tracks : [];
    if (limit) state.limit = limit;
    tracksBox.hidden = false;
    tracksCount.textContent = '(' + list.length + ' / ' + state.limit + ')';
    tracksList.textContent = '';
    if (!list.length) {
      const li = document.createElement('li');
      li.className = 'music-empty';
      li.textContent = 'Пока нет загруженных треков — выбери MP3 выше.';
      tracksList.appendChild(li);
      return;
    }
    list.forEach(track => {
      const li = document.createElement('li');
      li.className = 'music-track';

      const num = document.createElement('span');
      num.className = 'mt-num';
      num.textContent = '#' + track.id;

      const main = document.createElement('span');
      main.className = 'mt-main';
      const name = document.createElement('b');
      name.textContent = track.title || 'Без названия';
      const sub = document.createElement('small');
      sub.textContent = (track.artist ? track.artist + ' · ' : '') + fmtDuration(track.duration_ms) + ' · ' + fmtBytes(track.bytes);
      main.appendChild(name);
      main.appendChild(sub);

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'mt-del';
      del.textContent = 'Удалить';
      del.addEventListener('click', () => removeTrack(track));

      li.appendChild(num);
      li.appendChild(main);
      li.appendChild(del);
      tracksList.appendChild(li);
    });
  }

  async function refreshTracks() {
    try {
      const data = await request('tracks', null, 'token=' + encodeURIComponent(state.token));
      renderTracks(data.tracks, data.limit);
    } catch (err) {
      if (err.httpStatus === 401) {
        clearState();
        showLoggedIn(false);
        showStatus('Сессия истекла — войди в кабинет заново.', 'error');
      } else if (err.message === 'NO_CONNECTION') {
        enableFallback();
      } else {
        showStatus(describeError(err), 'error');
      }
    }
  }

  async function removeTrack(track) {
    if (busy) return;
    if (!window.confirm('Удалить трек «' + (track.title || '') + '» из каталога и плейлиста?')) return;
    setBusy(true);
    const body = new FormData();
    body.append('token', state.token);
    body.append('id', String(track.id));
    try {
      const data = await request('delete', body);
      renderTracks(data.tracks, state.limit);
      showStatus(data.message || 'Трек удалён.', 'ok');
    } catch (err) {
      if (err.httpStatus === 401) {
        clearState();
        showLoggedIn(false);
        showStatus('Сессия истекла — войди в кабинет заново.', 'error');
      } else {
        showStatus(describeError(err), 'error');
      }
    } finally {
      setBusy(false);
    }
  }

  function setFile(selected) {
    if (!selected) return;
    const isMp3 = /\.mp3$/i.test(selected.name) || selected.type === 'audio/mpeg' || selected.type === 'audio/mp3';
    if (!isMp3) {
      file = null;
      fileName.textContent = 'Выбрать MP3-файл';
      showStatus('Нужен файл в формате MP3.', 'error');
      return;
    }
    if (selected.size > state.maxBytes) {
      file = null;
      fileName.textContent = 'Выбрать MP3-файл';
      showStatus('Файл больше ' + Math.round(state.maxBytes / 1048576) + ' МБ — выбери файл поменьше.', 'error');
      return;
    }
    file = selected;
    fileName.textContent = selected.name;
    showStatus('');
  }

  function randomHex(bytes) {
    const arr = new Uint8Array(bytes);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(arr);
    } else {
      for (let i = 0; i < bytes; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  async function uploadTrack() {
    if (busy) return;
    if (!file) {
      showStatus('Сначала выбери MP3-файл.', 'error');
      return;
    }
    setBusy(true);
    showStatus('Загружаю трек… 0%');
    progress.classList.add('on');
    progressBar.style.width = '0%';
    const total = Math.max(1, Math.ceil(file.size / CHUNK));
    const uploadId = randomHex(16);
    const title = titleInput.value.trim();
    const artist = artistInput.value.trim();
    const selected = file;
    try {
      let result = null;
      for (let index = 0; index < total; index++) {
        const body = new FormData();
        body.append('token', state.token);
        body.append('chunk_upload', '1');
        body.append('upload_id', uploadId);
        body.append('chunk_index', String(index));
        body.append('chunk_total', String(total));
        body.append('filename', selected.name);
        body.append('title', title);
        body.append('artist', artist);
        body.append('chunk', selected.slice(index * CHUNK, Math.min((index + 1) * CHUNK, selected.size)), 'chunk.bin');
        result = await request('upload', body);
        const pct = Math.min(100, Math.round((index + 1) * 100 / total));
        progressBar.style.width = pct + '%';
        showStatus(index < total - 1 ? 'Загружаю трек… ' + pct + '%' : 'Сохраняю трек в каталоге…');
        if (result && result.done) break;
      }
      if (result && result.done) {
        file = null;
        fileInput.value = '';
        fileName.textContent = 'Выбрать MP3-файл';
        titleInput.value = '';
        artistInput.value = '';
        renderTracks(result.tracks, state.limit);
        showStatus(result.message || 'Трек загружен.', 'ok');
      } else {
        showStatus('Не удалось завершить загрузку. Попробуй ещё раз.', 'error');
      }
    } catch (err) {
      if (err.httpStatus === 401) {
        clearState();
        showLoggedIn(false);
        showStatus('Сессия истекла — войди в кабинет заново.', 'error');
      } else {
        showStatus(describeError(err), 'error');
      }
    } finally {
      setBusy(false);
      setTimeout(() => { progress.classList.remove('on'); }, 800);
    }
  }

  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    const nick = nickInput.value.trim();
    const pass = passInput.value;
    if (!nick || !pass) {
      showStatus('Введи игровой ник и пароль.', 'error');
      return;
    }
    setBusy(true);
    showStatus('Проверяю ник и пароль…');
    const body = new FormData();
    body.append('nickname', nick);
    body.append('password', pass);
    try {
      const data = await request('login', body);
      state.token = String(data.token || '');
      state.nickname = String(data.nickname || nick);
      state.limit = Number(data.limit) || 20;
      state.maxBytes = Number(data.max_file_bytes) || state.maxBytes;
      saveState();
      passInput.value = '';
      showLoggedIn(true);
      renderTracks(data.tracks, state.limit);
      showStatus('');
    } catch (err) {
      if (err && err.message === 'NO_CONNECTION') {
        enableFallback();
      } else {
        showStatus(describeError(err), 'error');
      }
    } finally {
      setBusy(false);
    }
  });

  logoutBtn.addEventListener('click', () => {
    clearState();
    file = null;
    fileInput.value = '';
    fileName.textContent = 'Выбрать MP3-файл';
    showLoggedIn(false);
    showStatus('');
  });

  fileInput.addEventListener('change', () => setFile(fileInput.files[0]));
  ['dragover', 'dragenter'].forEach(type => drop.addEventListener(type, event => {
    event.preventDefault();
    drop.classList.add('is-drag');
  }));
  ['dragleave', 'dragend'].forEach(type => drop.addEventListener(type, () => drop.classList.remove('is-drag')));
  drop.addEventListener('drop', event => {
    event.preventDefault();
    drop.classList.remove('is-drag');
    setFile(event.dataTransfer.files[0]);
  });
  uploadBtn.addEventListener('click', uploadTrack);

  // Резервная форма: файл уходит на файл-хостинг, игрок получает ссылку.
  fbInput.addEventListener('change', () => fbSetFile(fbInput.files[0]));
  ['dragover', 'dragenter'].forEach(type => fbDrop.addEventListener(type, event => {
    event.preventDefault();
    fbDrop.classList.add('is-drag');
  }));
  ['dragleave', 'dragend'].forEach(type => fbDrop.addEventListener(type, () => fbDrop.classList.remove('is-drag')));
  fbDrop.addEventListener('drop', event => {
    event.preventDefault();
    fbDrop.classList.remove('is-drag');
    fbSetFile(event.dataTransfer.files[0]);
  });
  fbBtn.addEventListener('click', fbUpload);
  fbCopy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(fbLink.value);
    } catch (e) {
      fbLink.select();
      document.execCommand('copy');
    }
    fbCopy.textContent = 'Скопировано ✓';
    setTimeout(() => { fbCopy.textContent = 'Скопировать'; }, 2000);
  });

  loadState();
  apiAvailable().then(available => {
    if (!available) {
      enableFallback();
      return;
    }
    if (state.token) {
      showLoggedIn(true);
      refreshTracks();
    }
  });
})();

// «Подать трек»: сразу добавляет трек по https-ссылке в каталог и плейлист игрока (API кабинета).
// Вторая кнопка — скопировать готовую заявку «ЗАЯВКА: Название | ссылка | Ник» для Discord-бота.
(() => {
  const box = document.getElementById('musicRequest');
  if (!box) return;
  const API_URL = 'http://127.0.0.1:8099/api.php';
  const title = document.getElementById('reqTitle');
  const nick = document.getElementById('reqNick');
  const link = document.getElementById('reqLink');
  const btn = document.getElementById('reqBtn');
  const botBtn = document.getElementById('reqBotBtn');
  const status = document.getElementById('reqStatus');
  function say(msg, kind) {
    status.textContent = msg || '';
    status.className = 'music-status' + (kind ? ' ' + kind : '');
  }
  function readForm() {
    const t = title.value.trim();
    const u = link.value.trim();
    const n = nick.value.trim();
    if (!t) { say('Напиши название трека.', 'error'); title.focus(); return null; }
    if (!/^https:\/\/\S+$/i.test(u)) { say('Нужна https-ссылка на mp3 (начинается с https://).', 'error'); link.focus(); return null; }
    if (!n || /\s/.test(n)) { say('Напиши свой игровой ник одним словом (как в игре).', 'error'); nick.focus(); return null; }
    return { t, u, n };
  }
  async function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; }
    } catch (e) { /* пробуем резервный способ */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }
  btn.addEventListener('click', async () => {
    const f = readForm();
    if (!f) return;
    btn.disabled = true;
    say('Добавляю трек в игру…');
    try {
      const fd = new FormData();
      fd.append('nickname', f.n);
      fd.append('title', f.t);
      fd.append('url', f.u);
      const r = await fetch(API_URL + '?action=add_link', { method: 'POST', body: fd });
      let data = null;
      try { data = await r.json(); } catch (e) { data = null; }
      if (!data || typeof data !== 'object') throw new Error('Некорректный ответ сервера (код ' + r.status + ').');
      if (!r.ok || !data.ok) throw new Error(data.message || ('Ошибка ' + r.status));
      say(data.message || 'Трек добавлен в игру.', 'ok');
    } catch (e) {
      if (e instanceof TypeError) say('Сервер кабинета недоступен — попробуй позже или скопируй заявку для Discord-бота.', 'error');
      else say((e && e.message) || 'Не получилось добавить трек.', 'error');
    } finally {
      btn.disabled = false;
    }
  });
  if (!botBtn) return;
  botBtn.addEventListener('click', async () => {
    const f = readForm();
    if (!f) return;
    const req = 'ЗАЯВКА: ' + f.t + ' | ' + f.u + ' | ' + f.n;
    const ok = await copyText(req);
    if (ok) say('Заявка скопирована — вставь её в Discord-канал, где сидит бот, и отправь. Бот сам добавит трек в игру.', 'ok');
    else { say('Не удалось скопировать автоматически. Скопируй текст заявки вручную: ' + req, 'error'); status.textContent = req; }
  });
})();
