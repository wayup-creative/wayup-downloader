/* ============================================================
   cobalt client — resolve a video link through a cobalt API instance.
   Works in the browser (window.WayUpCobalt) and in node (module.exports),
   so the exact same code that ships is the code that gets tested.
   ============================================================ */
(function (root) {
  'use strict';

  const INSTANCES = ['https://cobaltapi.cjs.nz'];
  const LADDER = ['2160', '1440', '1080', '720', '480', '360'];

  const ERRORS = {
    'error.api.youtube.login': 'يوتيوب رفض الجودة دي من غير تسجيل دخول. جرّب 1080p أو أقل.',
    'error.api.fetch.fail': 'السيرفر مش قادر يجيب الفيديو ده (يمكن محتاج تسجيل دخول أو اتحذف).',
    'error.api.fetch.empty': 'السيرفر رجع رد فاضي. الفيديو يمكن خاص أو محتاج تسجيل دخول.',
    'error.api.fetch.rate': 'الطلبات كتير على السيرفر. استنى دقيقة وجرّب تاني.',
    'error.api.fetch.critical': 'السيرفر وقع وهو بيجيب الفيديو. جرّب تاني.',
    'error.api.link.unsupported': 'المنصة دي مش مدعومة.',
    'error.api.link.invalid': 'اللينك مش صحيح.',
    'error.api.rate_exceeded': 'الطلبات كتير على السيرفر. استنى دقيقة وجرّب تاني.',
    'error.api.auth.jwt.missing': 'السيرفر محتاج مفتاح. جرّب تاني بعد شوية.',
    'error.api.content.video.unavailable': 'الفيديو مش متاح أو محجوب في المنطقة.',
    'error.api.content.video.livestream': 'ده بث مباشر، مش مدعوم.',
    'error.api.content.video.live': 'ده بث مباشر، مش مدعوم.',
    'error.api.content.video.too_long': 'الفيديو طويل أوي على السيرفر.',
    'error.api.service.disabled': 'الخدمة دي متقفلة على السيرفر.'
  };

  function ladderFor(q) {
    if (q === 'audio') return ['audio'];
    const i = LADDER.indexOf(q);
    return i === -1 ? LADDER.slice() : LADDER.slice(i);
  }

  function actualQuality(filename, fallback) {
    const m = String(filename || '').match(/\((\d{3,4})p\s*[,)]/);
    return m ? m[1] + 'p' : fallback;
  }

  function safeName(name, fallback) {
    const n = String(name || fallback || 'video.mp4')
      .replace(/[\\/:*?"<>|\r\n\t]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return n.length > 120 ? n.slice(0, 116) + '.mp4' : n;
  }

  async function post(base, payload, timeoutMs) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs || 60000) : null;
    try {
      const resp = await fetch(String(base).replace(/\/$/, '') + '/', {
        method: 'POST',
        headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: ctrl ? ctrl.signal : undefined
      });
      const text = await resp.text();
      try {
        return JSON.parse(text);
      } catch (e) {
        throw new Error('السيرفر رجّع رد غير مفهوم.');
      }
    } catch (e) {
      if (e && e.name === 'AbortError') throw new Error('السيرفر اتأخر في الرد. جرّب تاني.');
      throw e;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /**
   * resolve(url, quality) -> {url, filename, quality, proxied, instance}
   * quality: '1080' | '2160' | '1440' | '720' | '480' | '360' | 'audio'
   * Walks down the quality ladder when YouTube refuses (login wall above 1080p).
   */
  async function resolve(rawUrl, quality) {
    const audio = quality === 'audio';
    let lastErr = null;

    for (const base of INSTANCES) {
      for (const q of ladderFor(quality)) {
        const payload = audio
          ? { url: rawUrl, downloadMode: 'audio', audioFormat: 'mp3', filenameStyle: 'basic' }
          : { url: rawUrl, videoQuality: q, filenameStyle: 'basic', alwaysProxy: true };

        let data;
        try {
          data = await post(base, payload, 60000);
        } catch (e) {
          lastErr = e;
          break;
        }

        if (data.status === 'tunnel' || data.status === 'redirect') {
          return {
            url: data.url,
            filename: safeName(data.filename, audio ? 'audio.mp3' : 'video.mp4'),
            quality: audio ? 'MP3' : actualQuality(data.filename, q + 'p'),
            requested: audio ? 'audio' : q,
            proxied: data.status === 'tunnel',
            instance: base
          };
        }

        if (data.status === 'picker' && Array.isArray(data.picker) && data.picker.length) {
          const v = data.picker.find((p) => p.type !== 'photo') || data.picker[0];
          return {
            url: v.url,
            filename: safeName(audio ? 'audio.mp3' : 'video.mp4'),
            quality: audio ? 'MP3' : q + 'p',
            requested: audio ? 'audio' : q,
            proxied: false,
            instance: base
          };
        }

        const code = (data.error && data.error.code) || '';
        lastErr = new Error(ERRORS[code] || 'السيرفر مردّش على اللينك ده. جرّب تاني.');

        if (code === 'error.api.youtube.login') continue;
        break;
      }
    }
    throw lastErr || new Error('حصلت مشكلة. جرّب تاني.');
  }

  const api = { INSTANCES, LADDER, ERRORS, resolve, ladderFor, safeName, actualQuality };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WayUpCobalt = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
