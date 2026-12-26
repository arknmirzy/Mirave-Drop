// Meminta PIN kalau server memakai MIRAVE_PIN. Sesi disimpan sebagai cookie oleh server.
(async () => {
  try {
    const s = await (await fetch('/api/session', { cache: 'no-store' })).json();
    if (!s.required || s.ok) return;
    let message = 'PIN Mirave:';
    for (;;) {
      const pin = window.prompt(message);
      if (pin === null) return;
      const r = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin }),
      });
      if (r.ok) return window.location.reload();
      message = r.status === 429 ? 'Terlalu banyak percobaan. Tunggu 10 menit.' : 'PIN salah, coba lagi:';
    }
  } catch {}
})();
