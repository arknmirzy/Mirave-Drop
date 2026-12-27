// Ruang pribadi: tiap PIN punya file sendiri. Sesi disimpan sebagai cookie oleh server.
(() => {
  const clearCache = () => {
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith('mirave_drop_items_') || k.startsWith('mirave_drop_deleted_'))
        .forEach((k) => localStorage.removeItem(k));
    } catch {}
  };
  const el = (tag, css, text) => {
    const node = document.createElement(tag);
    node.style.cssText = css;
    if (text) node.textContent = text;
    return node;
  };
  const field = (placeholder) => {
    const input = el('input', 'width:100%;box-sizing:border-box;padding:13px 14px;margin-top:10px;border-radius:12px;border:1px solid #3f3f46;background:#18181b;color:#fff;font-size:16px');
    input.type = 'password';
    input.placeholder = placeholder;
    input.autocomplete = 'off';
    input.maxLength = 64;
    return input;
  };

  function showLogin(needsAccess) {
    clearCache();
    const cover = el('div', 'position:fixed;inset:0;z-index:2147483647;background:#09090b;color:#fff;display:flex;align-items:center;justify-content:center;padding:20px;font-family:system-ui,sans-serif');
    const form = el('form', 'width:100%;max-width:340px');
    form.append(
      el('h2', 'margin:0 0 8px;font-size:22px', 'Masukkan PIN Anda'),
      el('p', 'margin:0;color:#a1a1aa;font-size:14px;line-height:1.5', 'PIN baru membuat ruang pribadi baru. Pakai PIN yang sama di HP dan PC untuk berbagi file. Orang dengan PIN lain tidak bisa melihatnya.')
    );
    const access = needsAccess ? field('Kode akses server') : null;
    if (access) form.append(access);
    const pin = field('PIN pribadi (minimal 6 karakter)');
    const error = el('p', 'min-height:18px;margin:8px 0;color:#f87171;font-size:13px');
    const button = el('button', 'width:100%;padding:13px;border:0;border-radius:12px;background:#fff;color:#000;font-weight:700;font-size:15px;cursor:pointer', 'Masuk');
    button.type = 'submit';
    form.append(pin, error, button);
    cover.append(form);
    document.body.append(cover);
    pin.focus();

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      error.textContent = '';
      try {
        const r = await fetch('/api/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin: pin.value, access: access ? access.value : '' }),
        });
        if (r.ok) return window.location.reload();
        error.textContent = (await r.json()).error || 'Gagal masuk.';
      } catch {
        error.textContent = 'Server tidak bisa dihubungi.';
      }
    });
  }

  function showSwitch() {
    const button = el('button', 'position:fixed;left:12px;bottom:12px;z-index:9000;padding:8px 14px;border-radius:999px;border:1px solid #52525b;background:#18181b;color:#e4e4e7;font:600 12px system-ui,sans-serif;cursor:pointer', 'Ganti PIN');
    button.type = 'button';
    button.addEventListener('click', async () => {
      await fetch('/api/logout', { method: 'POST' }).catch(() => {});
      clearCache();
      window.location.reload();
    });
    document.body.append(button);
  }

  const start = async () => {
    try {
      const s = await (await fetch('/api/session', { cache: 'no-store' })).json();
      if (s.ok) showSwitch();
      else showLogin(s.access);
    } catch {}
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
