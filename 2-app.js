'use strict';

/* WayUp Downloader — UI layer. Resolution lives in cobalt-client.js. */

const CO = window.WayUpCobalt;

const QUALITIES = [
  { key: '1080', label: '1080p' },
  { key: '2160', label: '4K' },
  { key: '1440', label: '2K' },
  { key: '720', label: '720p' },
  { key: '480', label: '480p' },
  { key: '360', label: '360p' },
  { key: 'audio', label: 'صوت MP3' }
];

const $ = (s) => document.querySelector(s);
const input = $('#url');
const hint = $('#hint');
const goBtn = $('#go');
const result = $('#result');
const quals = $('#quals');

let selected = '1080';

QUALITIES.forEach((q) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'q' + (q.key === selected ? ' on' : '');
  b.textContent = q.label;
  b.dataset.key = q.key;
  b.addEventListener('click', () => {
    selected = q.key;
    quals.querySelectorAll('.q').forEach((el) => el.classList.toggle('on', el.dataset.key === selected));
  });
  quals.appendChild(b);
});

function setHint(text, kind) {
  hint.textContent = text || '';
  hint.className = 'hint' + (kind ? ' ' + kind : '');
}

function fmtSize(bytes) {
  if (!bytes || bytes < 0) return '';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return (mb / 1024).toFixed(2) + ' جيجا';
  if (mb >= 1) return mb.toFixed(1).replace(/\.0$/, '') + ' ميجا';
  return Math.max(1, Math.round(bytes / 1024)) + ' كيلو';
}

async function fetchFile(url, onProgress) {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error('http ' + resp.status);
  const total = Number(
    resp.headers.get('Estimated-Content-Length') || resp.headers.get('Content-Length') || 0
  );
  const type = resp.headers.get('content-type') || 'video/mp4';

  if (!resp.body || !resp.body.getReader) {
    const blob = await resp.blob();
    onProgress(100);
    return blob;
  }

  const reader = resp.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    onProgress(total ? (got / total) * 100 : Math.min(95, got / 300000));
  }
  return new Blob(chunks, { type });
}

function saveBlob(blob, filename) {
  const file = new File([blob], filename, { type: blob.type || 'video/mp4' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], title: filename }).catch(() => {
      const a = document.createElement('a');
      const u = URL.createObjectURL(blob);
      a.href = u;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(u); a.remove(); }, 4000);
    });
    return 'share';
  }
  const a = document.createElement('a');
  const u = URL.createObjectURL(blob);
  a.href = u;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(u); a.remove(); }, 4000);
  return 'download';
}

function render(item) {
  result.innerHTML = '';

  const head = document.createElement('div');
  head.className = 'res-head';
  const box = document.createElement('div');
  const title = document.createElement('b');
  title.textContent = item.filename;
  const tag = document.createElement('span');
  tag.className = 'res-tag';
  tag.textContent = item.quality;
  box.appendChild(title);
  box.appendChild(tag);
  const sub = document.createElement('small');
  sub.textContent = item.proxied ? 'جاهز للتنزيل عبر السيرفر الوسيط' : 'لينك مباشر';
  box.appendChild(sub);
  head.appendChild(box);
  result.appendChild(head);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'dl';
  btn.textContent = 'حمّل';
  result.appendChild(btn);

  const bar = document.createElement('div');
  bar.className = 'bar hidden';
  bar.innerHTML = '<i></i>';
  result.appendChild(bar);

  const pct = document.createElement('div');
  pct.className = 'pct';
  result.appendChild(pct);

  btn.addEventListener('click', async () => {
    btn.disabled = true;
    btn.innerHTML = '<span class="spin"></span>بيحمّل…';
    bar.classList.remove('hidden');
    setHint('بنحمّل الملف…', '');
    try {
      const blob = await fetchFile(item.url, (p) => {
        bar.firstElementChild.style.width = Math.max(2, Math.min(100, p)) + '%';
        pct.textContent = Math.round(p) + '%';
      });
      bar.firstElementChild.style.width = '100%';
      pct.textContent = fmtSize(blob.size);
      const how = saveBlob(blob, item.filename);
      setHint(how === 'share' ? 'اتجهز. اختار «حفظ في الملفات» من القائمة.' : 'اتحفظ في التنزيلات.', 'ok');
    } catch (e) {
      setHint('مش قادر أسحب الملف من المتصفح. بفتحه في تاب جديد، دوس زر المشاركة ← حفظ.', '');
      window.open(item.url, '_blank', 'noopener');
    } finally {
      btn.disabled = false;
      btn.textContent = 'حمّل';
    }
  });

  result.classList.remove('hidden');
}

goBtn.addEventListener('click', async () => {
  const raw = input.value.trim();
  if (!raw) {
    setHint('حط اللينك الأول.', 'err');
    input.focus();
    return;
  }
  if (!/^https?:\/\//i.test(raw)) {
    setHint('اللينك لازم يبدأ بـ http أو https.', 'err');
    return;
  }

  result.classList.add('hidden');
  goBtn.disabled = true;
  goBtn.innerHTML = '<span class="spin"></span>بيدوّر على الفيديو…';
  setHint('بنكلم السيرفر… يوتيوب ساعات بياخد ١٠–٣٠ ثانية.', '');

  try {
    const item = await CO.resolve(raw, selected);
    render(item);
    setHint('لقيته بجودة ' + item.quality + '. دوس «حمّل».', 'ok');
  } catch (e) {
    setHint((e && e.message) || 'حصلت مشكلة. جرّب تاني.', 'err');
  } finally {
    goBtn.disabled = false;
    goBtn.textContent = 'هات الفيديو';
  }
});

input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') goBtn.click();
});

$('#paste').addEventListener('click', async () => {
  try {
    const text = await navigator.clipboard.readText();
    if (text) {
      input.value = text.trim();
      input.focus();
      setHint('جاهز. دوس «هات الفيديو».', '');
    }
  } catch (e) {
    input.focus();
    setHint('الصق اللينك بإيدك (المتصفح مش سامح بالقراءة من الحافظة).', '');
  }
});
