const dropT = (key, vars) => (window.miraveDropI18n ? window.miraveDropI18n.t(key, vars) : key);

class MiraveDropApp {
  constructor() {
    this.items = [];
    this.devices = [];
    this.selfId = null;
    this.customDeviceName = (localStorage.getItem('mirave_drop_device_name') || '').trim();
    this._eventSource = null;
    this.filter = 'all';
    this.searchQuery = '';
    this.lanUrl = window.location.origin;
    this.roomId = this.initRoomId();
    this.deviceId = this.initDeviceId();
    this._localBlobUrls = new Map();
    this._deletedIds = this.loadDeletedIds();
    this._dragCounter = 0;

    this.dragOverlay = document.getElementById('drag-overlay');
    this.dropzone = document.getElementById('dropzone');
    this.fileInput = document.getElementById('file-input');
    this.pickBtn = document.getElementById('btn-pick-files');
    this.progressWrap = document.getElementById('upload-progress-wrap');
    this.progressFill = document.getElementById('upload-progress-fill');
    this.progressPct = document.getElementById('upload-pct-label');
    this.progressLabel = document.getElementById('upload-status-label');

    this.textInput = document.getElementById('text-input');
    this.sendTextBtn = document.getElementById('btn-send-text');
    this.pasteSendBtn = document.getElementById('btn-paste-send');

    this.feedList = document.getElementById('feed-list');
    this.emptyState = document.getElementById('empty-state');
    this.clearAllBtn = document.getElementById('btn-clear-all');
    this.filterChips = document.querySelectorAll('#filter-chips .chip');
    this.searchInput = document.getElementById('search-input');

    this.statusPill = document.getElementById('status-pill');
    this.clientCountText = document.getElementById('client-count-text');
    this.devicesModal = document.getElementById('devices-modal');
    this.devicesList = document.getElementById('devices-list');

    this.qrInlineBox = document.getElementById('qr-inline-box');
    this.lanUrlText = document.getElementById('lan-url-text');
    this.lanUrlTop = document.getElementById('lan-url-top');
    this.qrModal = document.getElementById('qr-modal');
    this.qrModalBox = document.getElementById('qr-modal-box');
    this.lanUrlModalText = document.getElementById('lan-url-modal-text');

    this.previewModal = document.getElementById('preview-modal');
    this.previewTitle = document.getElementById('preview-title');
    this.previewBody = document.getElementById('preview-body');
    this.previewDownloadBtn = document.getElementById('preview-download-btn');

    this.bindEvents();
    this.restoreCachedItems();
    this.loadInfo();
    this.loadItems(true);
    this.connectSSE();
    setInterval(() => {
      if (!document.hidden) this.loadItems(false);
    }, 2500);
    window.addEventListener('pagehide', () => {
      if (this._eventSource) {
        this._eventSource.close();
        this._eventSource = null;
      }
    });
    window.addEventListener('mirave-drop-lang-change', () => {
      this.updateClientCount(this.devices?.length || 1);
      this.renderDevices();
      this.renderItems();
    });
  }

  _cacheKey() {
    return `mirave_drop_items_${this.roomId || 'lan'}`;
  }

  _deletedKey() {
    return `mirave_drop_deleted_${this.roomId || 'lan'}`;
  }

  loadDeletedIds() {
    try {
      const raw = localStorage.getItem(this._deletedKey());
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr.slice(-200) : []);
    } catch {
      return new Set();
    }
  }

  saveDeletedIds() {
    try {
      localStorage.setItem(this._deletedKey(), JSON.stringify(Array.from(this._deletedIds).slice(-200)));
    } catch {}
  }

  saveCachedItems() {
    try {
      const slim = this.items.slice(0, 120);
      localStorage.setItem(this._cacheKey(), JSON.stringify(slim));
    } catch {}
  }

  restoreCachedItems() {
    try {
      const raw = localStorage.getItem(this._cacheKey());
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length) {
        this.items = parsed
          .filter((it) => it?.id && !this._deletedIds.has(it.id))
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        this.renderItems();
      }
    } catch {}
  }

  initRoomId() {
    const h = window.location.hostname || '';
    const isLocal = ['localhost', '127.0.0.1'].includes(h) || /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h);
    if (isLocal) return '';
    try {
      const params = new URLSearchParams(window.location.search);
      let room = (params.get('room') || '').trim();
      if (!/^[a-zA-Z0-9_-]{4,32}$/.test(room)) {
        room = (localStorage.getItem('mirave_drop_room') || '').trim();
      }
      if (!/^[a-zA-Z0-9_-]{4,32}$/.test(room)) {
        const bytes = new Uint8Array(6);
        crypto.getRandomValues(bytes);
        room = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      }
      localStorage.setItem('mirave_drop_room', room);
      if (params.get('room') !== room) {
        params.set('room', room);
        const nextUrl = `${window.location.pathname}?${params.toString()}${window.location.hash || ''}`;
        window.history.replaceState(null, '', nextUrl);
      }
      return room;
    } catch {
      return '';
    }
  }

  apiUrl(pathStr) {
    const u = new URL(pathStr, window.location.origin);
    if (this.roomId) u.searchParams.set('room', this.roomId);
    return `${u.pathname}${u.search}`;
  }

  initDeviceId() {
    try {
      let id = (localStorage.getItem('mirave_drop_device_id') || '').trim();
      if (!/^[a-zA-Z0-9_-]{6,48}$/.test(id)) {
        const bytes = new Uint8Array(8);
        crypto.getRandomValues(bytes);
        id = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
        localStorage.setItem('mirave_drop_device_id', id);
      }
      return id;
    } catch {
      return 'web-' + Math.random().toString(36).slice(2, 10);
    }
  }

  bindEvents() {
    this.pickBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.fileInput?.click();
    });

    this.dropzone?.addEventListener('click', () => this.fileInput?.click());
    this.dropzone?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.fileInput?.click();
      }
    });

    this.fileInput?.addEventListener('change', () => {
      if (this.fileInput.files?.length) {
        this.uploadFiles(this.fileInput.files);
        this.fileInput.value = '';
      }
    });

    // Global window drag & drop
    window.addEventListener('dragenter', (e) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
      this._dragCounter++;
      this.dragOverlay?.classList.remove('hidden');
    });

    window.addEventListener('dragover', (e) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
    });

    window.addEventListener('dragleave', (e) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      this._dragCounter = Math.max(0, this._dragCounter - 1);
      if (this._dragCounter === 0) {
        this.dragOverlay?.classList.add('hidden');
      }
    });

    window.addEventListener('drop', (e) => {
      e.preventDefault();
      this._dragCounter = 0;
      this.dragOverlay?.classList.add('hidden');
      const files = e.dataTransfer?.files;
      if (files?.length) {
        this.uploadFiles(files);
      }
    });

    // Ctrl+V paste image/files anywhere when not typing in inputs
    window.addEventListener('paste', (e) => {
      const activeTag = document.activeElement?.tagName;
      const files = Array.from(e.clipboardData?.files || []);
      if (files.length > 0) {
        e.preventDefault();
        this.uploadFiles(files);
        return;
      }
      if (activeTag !== 'TEXTAREA' && activeTag !== 'INPUT') {
        const text = e.clipboardData?.getData('text/plain') || '';
        if (text.trim()) {
          e.preventDefault();
          this.textInput.value = text;
          this.sendText();
        }
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.qrModal?.classList.add('hidden');
        this.devicesModal?.classList.add('hidden');
        document.getElementById('bg-studio-modal')?.classList.add('hidden');
        this.closePreview();
      }
    });

    this.statusPill?.addEventListener('click', () => {
      const nameInput = document.getElementById('device-name-input');
      if (nameInput) nameInput.value = this.customDeviceName;
      this.renderDevices();
      this.devicesModal?.classList.remove('hidden');
    });
    document.getElementById('btn-save-device-name')?.addEventListener('click', () => {
      const nameInput = document.getElementById('device-name-input');
      const next = (nameInput?.value || '').trim().slice(0, 32);
      this.customDeviceName = next;
      if (next) localStorage.setItem('mirave_drop_device_name', next);
      else localStorage.removeItem('mirave_drop_device_name');
      this.connectSSE();
      this.showToast(next ? `Nama perangkat diubah ke "${next}"` : 'Nama perangkat kembali ke otomatis');
    });
    document.getElementById('device-name-input')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        document.getElementById('btn-save-device-name')?.click();
      }
    });
    document.getElementById('btn-close-devices')?.addEventListener('click', () => {
      this.devicesModal?.classList.add('hidden');
    });
    this.devicesModal?.addEventListener('click', (e) => {
      if (e.target === this.devicesModal) this.devicesModal.classList.add('hidden');
    });

    this.sendTextBtn?.addEventListener('click', () => this.sendText());

    this.textInput?.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        this.sendText();
      }
    });

    this.pasteSendBtn?.addEventListener('click', async () => {
      try {
        const clip = await navigator.clipboard.readText();
        if (!clip.trim()) {
          this.showToast('Clipboard kosong.');
          return;
        }
        this.textInput.value = clip;
        await this.sendText();
      } catch {
        this.showToast('Izin clipboard ditolak. Tempel manual atau tekan Ctrl+V.');
        this.textInput?.focus();
      }
    });

    this.filterChips.forEach(chip => {
      chip.addEventListener('click', () => {
        this.filterChips.forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        this.filter = chip.dataset.filter || 'all';
        this.renderItems();
      });
    });

    this.searchInput?.addEventListener('input', () => {
      this.searchQuery = (this.searchInput.value || '').trim().toLowerCase();
      this.renderItems();
    });

    this.clearAllBtn?.addEventListener('click', async () => {
      if (this.items.length === 0) return;
      if (!confirm(dropT('confirm_clear'))) return;
      try {
        await fetch(this.apiUrl('/api/items'), { method: 'DELETE' });
        for (const it of this.items) {
          if (it?.id) this._deletedIds.add(it.id);
        }
        this.saveDeletedIds();
        this.items = [];
        this.saveCachedItems();
        this.renderItems();
        this.showToast(dropT('toast_cleared'));
      } catch {
        this.showToast(dropT('toast_clear_fail'));
      }
    });

    document.getElementById('btn-show-qr')?.addEventListener('click', () => {
      this.qrModal?.classList.remove('hidden');
    });

    document.getElementById('btn-close-qr')?.addEventListener('click', () => {
      this.qrModal?.classList.add('hidden');
    });

    this.qrModal?.addEventListener('click', (e) => {
      if (e.target === this.qrModal) this.qrModal.classList.add('hidden');
    });

    document.getElementById('btn-copy-lan-top')?.addEventListener('click', () => this.copyText(this.lanUrl, dropT('toast_url_copied')));
    document.getElementById('btn-copy-lan-url')?.addEventListener('click', () => this.copyText(this.lanUrl, dropT('toast_url_copied')));
    document.getElementById('btn-copy-lan-modal')?.addEventListener('click', () => this.copyText(this.lanUrl, dropT('toast_url_copied')));

    document.getElementById('btn-close-preview')?.addEventListener('click', () => this.closePreview());
    this.previewModal?.addEventListener('click', (e) => {
      if (e.target === this.previewModal) this.closePreview();
    });
  }

  async loadInfo() {
    try {
      const res = await fetch(this.apiUrl('/api/info'));
      const data = await res.json();
      if (data.lanUrl) {
        this.lanUrl = data.lanUrl;
        if (this.lanUrlText) this.lanUrlText.textContent = data.lanUrl;
        if (this.lanUrlTop) {
          this.lanUrlTop.textContent = data.lanUrl.startsWith('https://')
            ? new URL(data.lanUrl).host
            : `${data.lanIp}:${data.port}`;
        }
        if (this.lanUrlModalText) this.lanUrlModalText.textContent = data.lanUrl;
      }
      if (data.qrSvg && typeof data.qrSvg === 'string' && data.qrSvg.trim().startsWith('<svg') && !/<script|on\w+\s*=/i.test(data.qrSvg)) {
        if (this.qrInlineBox) this.qrInlineBox.innerHTML = data.qrSvg;
        if (this.qrModalBox) this.qrModalBox.innerHTML = data.qrSvg;
      }
      if (Array.isArray(data.devices)) {
        this.devices = data.devices;
        this.renderDevices();
      }
      this.updateClientCount(data.clientCount || 1);
    } catch {}
  }

  async loadItems(allowFastRetry = false) {
    try {
      const res = await fetch(this.apiUrl('/api/items'), { cache: 'no-store' });
      const data = await res.json();
      if (Array.isArray(data.items)) {
        const merged = new Map();
        for (const it of this.items) {
          if (it?.id && !this._deletedIds.has(it.id)) merged.set(it.id, it);
        }
        for (const it of data.items) {
          if (it?.id && !this._deletedIds.has(it.id)) merged.set(it.id, it);
        }
        this.items = Array.from(merged.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        this.saveCachedItems();
        this.renderItems();
        if (allowFastRetry && data.items.length === 0 && this.roomId) {
          setTimeout(() => this.loadItems(false), 600);
          setTimeout(() => this.loadItems(false), 1500);
        }
      }
    } catch {}
  }

  connectSSE() {
    if (this._eventSource) {
      this._eventSource.close();
      this._eventSource = null;
    }
    const params = new URLSearchParams();
    if (this.customDeviceName) params.set('name', this.customDeviceName);
    if (this.deviceId) params.set('deviceId', this.deviceId);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const es = new EventSource(this.apiUrl(`/api/events${qs}`));
    this._eventSource = es;

    es.addEventListener('connected', (e) => {
      this.statusPill?.classList.remove('offline');
      try {
        const d = JSON.parse(e.data);
        if (d.selfId) this.selfId = d.selfId;
        if (Array.isArray(d.devices)) {
          this.devices = d.devices;
          this.renderDevices();
        }
        this.updateClientCount(d.clientCount || 1);
      } catch {}
    });

    es.addEventListener('clients', (e) => {
      try {
        const d = JSON.parse(e.data);
        if (Array.isArray(d.devices)) {
          this.devices = d.devices;
          this.renderDevices();
        }
        this.updateClientCount(d.clientCount || 1);
      } catch {}
    });

    es.addEventListener('items_added', (e) => {
      try {
        const d = JSON.parse(e.data);
        const incoming = d.items || [];
        let changed = false;
        for (let i = incoming.length - 1; i >= 0; i--) {
          const item = incoming[i];
          if (!this.items.some(x => x.id === item.id)) {
            this.items.unshift(item);
            changed = true;
          }
        }
        if (changed) {
          this.items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
          this.saveCachedItems();
          this.renderItems();
        }
      } catch {}
    });

    es.addEventListener('item_deleted', (e) => {
      try {
        const d = JSON.parse(e.data);
        if (d.id) {
          this._deletedIds.add(d.id);
          this.saveDeletedIds();
        }
        this.items = this.items.filter(x => x.id !== d.id);
        this.saveCachedItems();
        this.renderItems();
      } catch {}
    });

    es.addEventListener('items_cleared', () => {
      for (const it of this.items) {
        if (it?.id) this._deletedIds.add(it.id);
      }
      this.saveDeletedIds();
      this.items = [];
      this.saveCachedItems();
      this.renderItems();
    });

    es.onerror = () => {
      this.statusPill?.classList.add('offline');
      if (this.clientCountText) this.clientCountText.textContent = dropT('reconnecting');
    };
  }

  updateClientCount(count) {
    if (!this.clientCountText) return;
    this.clientCountText.textContent = count === 1 ? dropT('connected_one', { n: count }) : dropT('connected_many', { n: count });
  }

  renderDevices() {
    if (!this.devicesList) return;
    if (!this.devices || this.devices.length === 0) {
      this.devicesList.innerHTML = `<div class="empty-state" style="padding:24px"><p>${this.escapeHtml(dropT('no_devices'))}</p></div>`;
      return;
    }

    const frag = document.createDocumentFragment();
    for (const dev of this.devices) {
      const isSelf = this.selfId && dev.id === this.selfId;
      const isMobile = dev.kind === 'mobile';
      const row = document.createElement('div');
      row.className = 'device-row';
      row.innerHTML = `
        <div class="device-row-icon">
          ${isMobile
            ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="2" width="12" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>'
            : '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>'}
        </div>
        <div class="device-row-info">
          <div class="device-row-name">
            <span>${this.escapeHtml(dev.device || dropT('device_label'))}</span>
            ${isSelf ? `<span class="device-self-tag">${this.escapeHtml(dropT('this_device_tag'))}</span>` : ''}
          </div>
          <div class="device-row-meta">${this.escapeHtml(dev.browser || 'Browser')} • ${this.escapeHtml(dev.ip || 'LAN')} • ${this.formatTime(dev.connectedAt)}</div>
        </div>
        <span class="device-live-dot" title="Online"></span>
      `;
      frag.appendChild(row);
    }

    this.devicesList.innerHTML = '';
    this.devicesList.appendChild(frag);
  }

  async uploadFiles(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    const isCloud = Boolean(this.roomId);
    const VERCEL_SAFE_LIMIT = 4.2 * 1024 * 1024;
    if (isCloud) {
      const tooBig = files.find((f) => (f.size || 0) > VERCEL_SAFE_LIMIT);
      if (tooBig) {
        this.showToast(`"${tooBig.name}" > 4 MB (Vercel limit). Run locally for up to 2 GB/file.`);
      }
    }

    const sendBatch = (batch) => new Promise((resolve) => {
      const formData = new FormData();
      let totalBytes = 0;
      for (const f of batch) {
        const name = f.name || `clipboard-${Date.now()}.png`;
        formData.append('files', f, name);
        totalBytes += f.size || 0;
      }

      this.progressWrap?.classList.remove('hidden');
      if (this.progressFill) this.progressFill.style.width = '0%';
      if (this.progressPct) this.progressPct.textContent = '0%';
      if (this.progressLabel) {
        this.progressLabel.textContent = batch.length === 1
          ? `${batch[0].name || 'File'}`
          : `${batch.length} file (${this.formatSize(totalBytes)})`;
      }

      const xhr = new XMLHttpRequest();
      xhr.open('POST', this.apiUrl('/api/upload'));
      if (this.customDeviceName) {
        xhr.setRequestHeader('X-Device-Name', this.customDeviceName);
      }

      xhr.upload.onprogress = (e) => {
        if (!e.lengthComputable) return;
        const pct = Math.min(100, Math.round((e.loaded / e.total) * 100));
        if (this.progressFill) this.progressFill.style.width = `${pct}%`;
        if (this.progressPct) this.progressPct.textContent = `${this.formatSize(e.loaded)} / ${this.formatSize(e.total)} (${pct}%)`;
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const res = JSON.parse(xhr.responseText);
            if (Array.isArray(res.items)) {
              for (let i = res.items.length - 1; i >= 0; i--) {
                const it = res.items[i];
                const matchingFile = batch[i] || batch[0];
                if (matchingFile && (it.category === 'image' || it.category === 'video')) {
                  try { this._localBlobUrls.set(it.id, URL.createObjectURL(matchingFile)); } catch {}
                }
                if (!this.items.some(x => x.id === it.id)) {
                  this.items.unshift(it);
                }
              }
              this.items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
              this.saveCachedItems();
              this.renderItems();
            }
          } catch {}
          resolve({ ok: true, count: batch.length });
        } else {
          let errMsg = dropT('toast_upload_fail');
          if (xhr.status === 413) errMsg = 'File exceeds 4.5 MB web limit.';
          else {
            try { errMsg = JSON.parse(xhr.responseText)?.error || errMsg; } catch {}
          }
          resolve({ ok: false, error: errMsg });
        }
      };

      xhr.onerror = () => resolve({ ok: false, error: dropT('toast_conn_lost') });
      xhr.send(formData);
    });

    const eligible = isCloud ? files.filter((f) => (f.size || 0) <= VERCEL_SAFE_LIMIT) : files;
    if (eligible.length === 0) return;

    let sentCount = 0;
    let lastError = '';
    if (isCloud && eligible.length > 1) {
      for (const f of eligible) {
        const r = await sendBatch([f]);
        if (r.ok) sentCount += r.count;
        else lastError = r.error;
      }
    } else {
      const r = await sendBatch(eligible);
      if (r.ok) sentCount += r.count;
      else lastError = r.error;
    }

    setTimeout(() => this.progressWrap?.classList.add('hidden'), 500);
    if (sentCount > 0) this.showToast(dropT('toast_files_sent', { n: sentCount }));
    else if (lastError) this.showToast(lastError);
  }

  async sendText() {
    const text = (this.textInput?.value || '').trim();
    if (!text) return;

    this.sendTextBtn.disabled = true;
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (this.customDeviceName) {
        headers['X-Device-Name'] = this.customDeviceName;
      }
      const res = await fetch(this.apiUrl('/api/text'), {
        method: 'POST',
        headers,
        body: JSON.stringify({ text })
      });
      const data = await res.json();
      if (res.ok && data.item) {
        if (!this.items.some(x => x.id === data.item.id)) {
          this.items.unshift(data.item);
          this.items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
          this.saveCachedItems();
          this.renderItems();
        }
        this.textInput.value = '';
        this.showToast(dropT('toast_text_sent'));
      } else {
        this.showToast(data.error || dropT('toast_text_fail'));
      }
    } catch {
      this.showToast(dropT('toast_text_fail'));
    } finally {
      this.sendTextBtn.disabled = false;
    }
  }

  async deleteItem(id) {
    try {
      const res = await fetch(this.apiUrl(`/api/items/${encodeURIComponent(id)}`), { method: 'DELETE' });
      if (res.ok) {
        this._deletedIds.add(id);
        this.saveDeletedIds();
        this.items = this.items.filter(x => x.id !== id);
        this.saveCachedItems();
        this.renderItems();
      }
    } catch {
      this.showToast(dropT('toast_delete_fail'));
    }
  }

  updateCounts() {
    const allCount = this.items.length;
    const mediaCount = this.items.filter(it => it.type === 'file' && (it.category === 'image' || it.category === 'video')).length;
    const filesCount = this.items.filter(it => it.type === 'file' && it.category !== 'image' && it.category !== 'video').length;
    const textCount = this.items.filter(it => it.type === 'text').length;

    const set = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    set('count-all', allCount);
    set('count-media', mediaCount);
    set('count-files', filesCount);
    set('count-text', textCount);
  }

  getFilteredItems() {
    let list = this.items;
    if (this.filter === 'text') list = list.filter(it => it.type === 'text');
    else if (this.filter === 'media') list = list.filter(it => it.type === 'file' && (it.category === 'image' || it.category === 'video'));
    else if (this.filter === 'files') list = list.filter(it => it.type === 'file' && it.category !== 'image' && it.category !== 'video');

    if (this.searchQuery) {
      list = list.filter(it => {
        const hay = `${it.name || ''} ${it.text || ''} ${it.device || ''}`.toLowerCase();
        return hay.includes(this.searchQuery);
      });
    }
    return list;
  }

  renderItems() {
    if (!this.feedList) return;
    this.updateCounts();
    const filtered = this.getFilteredItems();

    if (filtered.length === 0) {
      this.feedList.innerHTML = '';
      if (this.emptyState) {
        this.emptyState.classList.remove('hidden');
        this.feedList.appendChild(this.emptyState);
      }
      return;
    }

    this.emptyState?.classList.add('hidden');
    const frag = document.createDocumentFragment();

    for (const item of filtered) {
      const card = document.createElement('article');
      card.className = 'item-card';
      const timeStr = this.formatTime(item.createdAt);
      const device = this.escapeHtml(item.device || dropT('device_label'));

      if (item.type === 'text') {
        const safeText = this.escapeHtml(item.text);
        const safeHref = (item.isUrl && /^https?:\/\//i.test(item.text || '')) ? this.escapeHtml(item.text) : '';
        card.innerHTML = `
          <div class="item-row">
            <div class="item-icon-box">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
                ${safeHref
                  ? '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>'
                  : '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>'}
              </svg>
            </div>
            <div class="item-info">
              <div class="item-title">${safeHref ? dropT('item_link') : dropT('item_note')}</div>
              <div class="item-meta">
                <span class="device-badge">${device}</span>
                <span>${timeStr}</span>
              </div>
            </div>
            <div class="item-actions">
              ${safeHref ? `<a class="icon-btn" href="${safeHref}" target="_blank" rel="noopener noreferrer" title="Open Link">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
              </a>` : ''}
              <button type="button" class="icon-btn btn-copy-item" title="${this.escapeHtml(dropT('copy_text_title'))}">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
              </button>
              <button type="button" class="icon-btn delete btn-delete-item" title="${this.escapeHtml(dropT('delete_title'))}">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
              </button>
            </div>
          </div>
          <div class="item-text-box">${safeText}</div>
        `;
        card.querySelector('.btn-copy-item')?.addEventListener('click', () => this.copyText(item.text, dropT('toast_text_copied')));
        card.querySelector('.btn-delete-item')?.addEventListener('click', () => this.deleteItem(item.id));
      } else {
        const fileUrl = this.apiUrl(`/api/files/${encodeURIComponent(item.id)}`);
        const previewUrl = this._localBlobUrls.get(item.id) || fileUrl;
        const downloadUrl = `${fileUrl}${fileUrl.includes('?') ? '&' : '?'}download=1`;
        const safeName = this.escapeHtml(item.name);
        const isImg = item.category === 'image';
        const isVid = item.category === 'video';
        const isAud = item.category === 'audio';

        const thumbHtml = isImg
          ? `<img class="item-thumb" src="${previewUrl}" alt="${safeName}" loading="lazy">`
          : `<div class="item-icon-box ${isVid ? 'previewable' : ''}">${this.getCategoryIcon(item.category)}</div>`;

        card.innerHTML = `
          <div class="item-row">
            ${thumbHtml}
            <div class="item-info">
              <div class="item-title" title="${safeName}">${safeName}</div>
              <div class="item-meta">
                <span class="device-badge">${device}</span>
                <span>${this.formatSize(item.size)}</span>
                <span>•</span>
                <span>${timeStr}</span>
              </div>
            </div>
            <div class="item-actions">
              ${(isImg || isVid) ? `<button type="button" class="icon-btn btn-preview-item" title="${this.escapeHtml(dropT('preview_title'))}">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
              </button>` : ''}
              <a class="icon-btn" href="${downloadUrl}" download="${safeName}" title="${this.escapeHtml(dropT('download_file_title'))}">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              </a>
              <button type="button" class="icon-btn delete btn-delete-item" title="${this.escapeHtml(dropT('delete_title'))}">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
              </button>
            </div>
          </div>
          ${isAud ? `<audio class="item-audio-player" controls preload="metadata" src="${fileUrl}"></audio>` : ''}
        `;

        if (isImg || isVid) {
          const imgEl = card.querySelector('.item-thumb');
          if (imgEl) {
            imgEl.addEventListener('error', () => {
              const fallback = this._localBlobUrls.get(item.id);
              if (fallback && imgEl.src !== fallback) {
                imgEl.src = fallback;
              } else {
                const box = document.createElement('div');
                box.className = 'item-icon-box';
                box.innerHTML = this.getCategoryIcon(item.category);
                imgEl.replaceWith(box);
              }
            });
          }
          card.querySelector('.item-thumb, .previewable')?.addEventListener('click', () => this.openPreview(item, previewUrl, downloadUrl));
          card.querySelector('.btn-preview-item')?.addEventListener('click', () => this.openPreview(item, previewUrl, downloadUrl));
        }
        card.querySelector('.btn-delete-item')?.addEventListener('click', () => this.deleteItem(item.id));
      }

      frag.appendChild(card);
    }

    this.feedList.innerHTML = '';
    this.feedList.appendChild(frag);
  }

  openPreview(item, fileUrl, downloadUrl) {
    if (!this.previewModal || !this.previewBody) return;
    this.previewTitle.textContent = item.name;
    this.previewDownloadBtn.href = downloadUrl;
    this.previewDownloadBtn.download = item.name;
    this.previewBody.innerHTML = '';

    if (item.category === 'image') {
      const img = document.createElement('img');
      img.src = fileUrl;
      img.alt = item.name;
      this.previewBody.appendChild(img);
    } else if (item.category === 'video') {
      const vid = document.createElement('video');
      vid.src = fileUrl;
      vid.controls = true;
      vid.autoplay = true;
      vid.playsInline = true;
      this.previewBody.appendChild(vid);
    }

    this.previewModal.classList.remove('hidden');
  }

  closePreview() {
    if (this.previewBody) this.previewBody.innerHTML = '';
    this.previewModal?.classList.add('hidden');
  }

  getCategoryIcon(category) {
    if (category === 'video') {
      return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>';
    }
    if (category === 'audio') {
      return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>';
    }
    if (category === 'archive') {
      return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 8v13H3V8"/><path d="M1 3h22v5H1z"/><path d="M10 12h4"/></svg>';
    }
    return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>';
  }

  async copyText(text, successMsg = 'Disalin!') {
    try {
      await navigator.clipboard.writeText(text);
      this.showToast(successMsg);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      this.showToast(successMsg);
    }
  }

  showToast(message) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 2500);
  }

  formatSize(bytes = 0) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  formatTime(ts) {
    try {
      return new Date(ts).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  }

  escapeHtml(str = '') {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}

class WallpaperStudio {
  constructor(app) {
    this.app = app;
    this.STORAGE_KEY = 'mirave_drop_bg_cfg';
    this.DB_NAME = 'mirave_drop_bg_db';
    this.objectUrl = null;

    this.cfg = this.loadConfig();
    this.modal = document.getElementById('bg-studio-modal');
    this.fileInput = document.getElementById('bg-file-input');
    this.imgLayer = document.getElementById('bg-image-layer');
    this.vidLayer = document.getElementById('bg-video-layer');

    this.blurInput = document.getElementById('range-bg-blur');
    this.brightInput = document.getElementById('range-bg-bright');
    this.dimInput = document.getElementById('range-bg-dim');
    this.parallaxToggle = document.getElementById('toggle-bg-3d');

    this.bindEvents();
    this.applyConfig();
    this.restoreMedia();
  }

  loadConfig() {
    try {
      const saved = JSON.parse(localStorage.getItem(this.STORAGE_KEY) || '{}');
      return {
        blur: saved.blur ?? 12,
        bright: saved.bright ?? 85,
        dim: saved.dim ?? 45,
        parallax: saved.parallax !== false
      };
    } catch {
      return { blur: 12, bright: 85, dim: 45, parallax: true };
    }
  }

  saveConfig() {
    try {
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.cfg));
    } catch {}
  }

  applyConfig() {
    const root = document.documentElement;
    root.style.setProperty('--bg-blur', `${this.cfg.blur}px`);
    root.style.setProperty('--bg-bright', (this.cfg.bright / 100).toFixed(2));
    root.style.setProperty('--bg-dim', (this.cfg.dim / 100).toFixed(2));

    if (this.blurInput) this.blurInput.value = this.cfg.blur;
    if (this.brightInput) this.brightInput.value = this.cfg.bright;
    if (this.dimInput) this.dimInput.value = this.cfg.dim;
    if (this.parallaxToggle) this.parallaxToggle.checked = this.cfg.parallax;

    const setVal = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    setVal('val-bg-blur', `${this.cfg.blur}px`);
    setVal('val-bg-bright', `${this.cfg.bright}%`);
    setVal('val-bg-dim', `${this.cfg.dim}%`);

    if (!this.cfg.parallax) {
      root.style.setProperty('--tilt-x', '0deg');
      root.style.setProperty('--tilt-y', '0deg');
    }
  }

  bindEvents() {
    document.getElementById('btn-open-bg-studio')?.addEventListener('click', () => {
      this.modal?.classList.remove('hidden');
    });
    document.getElementById('btn-close-bg-studio')?.addEventListener('click', () => {
      this.modal?.classList.add('hidden');
    });
    this.modal?.addEventListener('click', (e) => {
      if (e.target === this.modal) this.modal.classList.add('hidden');
    });

    document.getElementById('btn-upload-bg')?.addEventListener('click', () => {
      this.fileInput?.click();
    });

    this.fileInput?.addEventListener('change', async () => {
      const file = this.fileInput.files?.[0];
      this.fileInput.value = '';
      if (!file) return;
      await this.saveMedia(file);
      this.setMediaBlob(file, file.type);
      this.app?.showToast('Wallpaper custom diterapkan!');
    });

    document.getElementById('btn-reset-bg')?.addEventListener('click', async () => {
      await this.clearMedia();
      this.clearMediaLayers();
      this.app?.showToast('Kembali ke latar 3D default.');
    });

    this.blurInput?.addEventListener('input', () => {
      this.cfg.blur = Number(this.blurInput.value);
      this.applyConfig();
      this.saveConfig();
    });

    this.brightInput?.addEventListener('input', () => {
      this.cfg.bright = Number(this.brightInput.value);
      this.applyConfig();
      this.saveConfig();
    });

    this.dimInput?.addEventListener('input', () => {
      this.cfg.dim = Number(this.dimInput.value);
      this.applyConfig();
      this.saveConfig();
    });

    this.parallaxToggle?.addEventListener('change', () => {
      this.cfg.parallax = this.parallaxToggle.checked;
      this.applyConfig();
      this.saveConfig();
    });

    // Subtle 3D perspective tilt on pointer movement
    window.addEventListener('pointermove', (e) => {
      if (!this.cfg.parallax || window.innerWidth <= 768) return;
      const nx = (e.clientX / window.innerWidth) - 0.5;
      const ny = (e.clientY / window.innerHeight) - 0.5;
      const root = document.documentElement;
      root.style.setProperty('--tilt-y', `${(nx * 3.2).toFixed(2)}deg`);
      root.style.setProperty('--tilt-x', `${(-ny * 2.6).toFixed(2)}deg`);
    }, { passive: true });
  }

  openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(this.DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains('wallpapers')) {
          req.result.createObjectStore('wallpapers');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async saveMedia(blob) {
    try {
      const db = await this.openDB();
      await new Promise((resolve) => {
        const tx = db.transaction('wallpapers', 'readwrite');
        tx.objectStore('wallpapers').put({ blob, type: blob.type }, 'active');
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {}
  }

  async restoreMedia() {
    try {
      const db = await this.openDB();
      const entry = await new Promise((resolve) => {
        const tx = db.transaction('wallpapers', 'readonly');
        const req = tx.objectStore('wallpapers').get('active');
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
      if (entry && entry.blob) {
        this.setMediaBlob(entry.blob, entry.type || entry.blob.type);
      }
    } catch {}
  }

  async clearMedia() {
    try {
      const db = await this.openDB();
      await new Promise((resolve) => {
        const tx = db.transaction('wallpapers', 'readwrite');
        tx.objectStore('wallpapers').delete('active');
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {}
  }

  clearMediaLayers() {
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
    this.imgLayer?.classList.add('hidden');
    if (this.imgLayer) this.imgLayer.removeAttribute('src');
    this.vidLayer?.classList.add('hidden');
    if (this.vidLayer) {
      this.vidLayer.pause();
      this.vidLayer.removeAttribute('src');
      this.vidLayer.load();
    }
  }

  setMediaBlob(blob, mime = '') {
    this.clearMediaLayers();
    this.objectUrl = URL.createObjectURL(blob);
    if (mime.startsWith('video/')) {
      if (this.vidLayer) {
        this.vidLayer.src = this.objectUrl;
        this.vidLayer.classList.remove('hidden');
        this.vidLayer.play().catch(() => {});
      }
    } else {
      if (this.imgLayer) {
        this.imgLayer.src = this.objectUrl;
        this.imgLayer.classList.remove('hidden');
      }
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.miraveDrop = new MiraveDropApp();
  window.wallpaperStudio = new WallpaperStudio(window.miraveDrop);
});
