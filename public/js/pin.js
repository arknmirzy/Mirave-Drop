// Private rooms: each PIN has its own files. The server keeps the session in a cookie.
(() => {
  const KNOWN = 'mirave_has_pin';
  const read = () => { try { return localStorage.getItem(KNOWN) === '1'; } catch { return false; } };
  const remember = () => { try { localStorage.setItem(KNOWN, '1'); } catch {} };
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
    input.required = true;
    return input;
  };

  function showPinScreen(needsAccess) {
    clearCache();
    const cover = el('div', 'position:fixed;inset:0;z-index:2147483647;background:#09090b;color:#fff;display:flex;align-items:center;justify-content:center;padding:20px;font-family:system-ui,sans-serif');
    const form = el('form', 'width:100%;max-width:340px');
    const title = el('h2', 'margin:0 0 8px;font-size:22px');
    const help = el('p', 'margin:0;color:#a1a1aa;font-size:14px;line-height:1.5');
    const access = needsAccess ? field('Server access code') : null;
    const pin = field('');
    const again = field('Repeat your PIN');
    const message = el('p', 'min-height:18px;margin:8px 0;font-size:13px');
    const button = el('button', 'width:100%;padding:13px;border:0;border-radius:12px;background:#fff;color:#000;font-weight:700;font-size:15px;cursor:pointer');
    button.type = 'submit';
    const toggle = el('button', 'width:100%;padding:12px;margin-top:8px;border:0;background:none;color:#a1a1aa;font-size:14px;text-decoration:underline;cursor:pointer');
    toggle.type = 'button';
    form.append(title, help);
    if (access) form.append(access);
    form.append(pin, again, message, button, toggle);
    cover.append(form);
    document.body.append(cover);

    let creating = !read();
    const say = (text, ok) => {
      message.textContent = text;
      message.style.color = ok ? '#4ade80' : '#f87171';
    };
    const render = () => {
      title.textContent = creating ? 'Create your PIN' : 'Enter your PIN';
      help.textContent = creating
        ? 'First time here? Make your own PIN. It opens a private space that people with other PINs cannot see.'
        : 'Type the PIN you created. Use the same PIN on your phone and PC to share files.';
      pin.placeholder = creating ? 'New PIN (at least 6 characters)' : 'Your PIN';
      again.style.display = creating ? '' : 'none';
      again.required = creating;
      button.textContent = creating ? 'Create PIN' : 'Sign in';
      toggle.textContent = creating ? 'I already have a PIN' : 'Create a new PIN';
      pin.value = '';
      again.value = '';
      say('');
      pin.focus();
    };
    toggle.addEventListener('click', () => { creating = !creating; render(); });
    render();

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      say('');
      if (creating && pin.value !== again.value) return say('The PINs do not match.');
      try {
        const r = await fetch(creating ? '/api/register' : '/api/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin: pin.value, access: access ? access.value : '' }),
        });
        if (!r.ok) return say((await r.json()).error || 'Something went wrong.');
        remember();
        if (!creating) return window.location.reload();
        creating = false;
        render();
        say('PIN created. Now enter it to sign in.', true);
      } catch {
        say('Cannot reach the server.');
      }
    });
  }

  function showSwitch() {
    remember();
    const button = el('button', 'position:fixed;left:12px;bottom:12px;z-index:9000;padding:8px 14px;border-radius:999px;border:1px solid #52525b;background:#18181b;color:#e4e4e7;font:600 12px system-ui,sans-serif;cursor:pointer', 'Change PIN');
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
      else showPinScreen(s.access);
    } catch {}
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
