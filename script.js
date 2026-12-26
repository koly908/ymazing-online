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

// Загрузка музыки: MP3 уходит на файл-хостинг, игрок получает готовую ссылку.
(() => {
  const form = document.getElementById('musicForm');
  if (!form) return;
  const fileInput = document.getElementById('musicFile');
  const fileName = document.getElementById('musicFileName');
  const nickInput = document.getElementById('musicNick');
  const submit = document.getElementById('musicSubmit');
  const drop = document.getElementById('musicDrop');
  const status = document.getElementById('musicStatus');
  const result = document.getElementById('musicResult');
  const linkInput = document.getElementById('musicLink');
  const copyBtn = document.getElementById('musicCopy');
  const resultNote = document.getElementById('musicResultNote');
  const UPLOAD_URL = 'https://litterbox.catbox.moe/resources/internals/api.php';
  const MAX_SIZE = 100 * 1024 * 1024;
  let file = null;

  function showStatus(text, kind) {
    status.textContent = text;
    status.className = 'music-status' + (kind ? ' ' + kind : '');
  }

  function escapeHtml(text) {
    return text.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function setFile(selected) {
    if (!selected) return;
    const isMp3 = /\.mp3$/i.test(selected.name) || selected.type === 'audio/mpeg' || selected.type === 'audio/mp3';
    if (!isMp3) {
      file = null;
      fileName.textContent = 'Выбрать MP3-файл';
      result.hidden = true;
      showStatus('Нужен файл в формате MP3.', 'error');
      return;
    }
    if (selected.size > MAX_SIZE) {
      file = null;
      fileName.textContent = 'Выбрать MP3-файл';
      result.hidden = true;
      showStatus('Файл больше 100 МБ — выбери файл поменьше.', 'error');
      return;
    }
    file = selected;
    fileName.textContent = selected.name;
    result.hidden = true;
    showStatus('');
  }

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

  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(linkInput.value);
    } catch (error) {
      linkInput.select();
      document.execCommand('copy');
    }
    copyBtn.textContent = 'Скопировано ✓';
    setTimeout(() => { copyBtn.textContent = 'Скопировать'; }, 2000);
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!file) {
      showStatus('Сначала выбери MP3-файл.', 'error');
      return;
    }
    submit.disabled = true;
    result.hidden = true;
    showStatus('Загружаю трек… 0%');
    const body = new FormData();
    body.append('reqtype', 'fileupload');
    body.append('time', '72h');
    body.append('fileToUpload', file, file.name);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', UPLOAD_URL);
    xhr.upload.addEventListener('progress', e => {
      if (e.lengthComputable) showStatus('Загружаю трек… ' + Math.round(e.loaded / e.total * 100) + '%');
    });
    xhr.addEventListener('load', () => {
      submit.disabled = false;
      const text = (xhr.responseText || '').trim();
      if (xhr.status >= 200 && xhr.status < 300 && /^https?:\/\//.test(text)) {
        const link = text;
        linkInput.value = link;
        const nick = nickInput.value.trim();
        resultNote.innerHTML = 'Ссылка действует 72 часа — администрация скачает файл и добавит трек в игру насовсем.' +
          (nick ? ' Отправь ссылку вместе с ником <b>' + escapeHtml(nick) + '</b>.' : ' Отправь ссылку администрации проекта вместе со своим игровым ником.') +
          ' После добавления в игре: <b>/music</b> → выбрать трек → <b>/audio</b> (или <b>/boombox</b>).';
        result.hidden = false;
        showStatus('Готово! Трек загружен.', 'ok');
      } else {
        showStatus('Не получилось загрузить (ответ ' + xhr.status + '). Попробуй ещё раз.', 'error');
      }
    });
    xhr.addEventListener('error', () => {
      submit.disabled = false;
      showStatus('Нет связи с файл-хостингом. Проверь интернет и попробуй ещё раз.', 'error');
    });
    xhr.send(body);
  });
})();