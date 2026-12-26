(() => {
  const STORAGE_KEY = 'mirave_drop_lang';

  const dict = {
    en: {
      drag_drop_anywhere: 'Drop files anywhere to send',
      copy_lan_title: 'Copy room/LAN URL to open on phone',
      devices_title: 'View connected devices',
      connecting: 'Connecting...',
      reconnecting: 'Reconnecting...',
      offline: 'Offline',
      connected_one: '{n} Device Connected',
      connected_many: '{n} Devices Connected',
      bg_studio_title: 'Customize 3D Background & Custom Wallpaper',
      bg_studio_btn: '3D Bg',
      connect_phone_title: 'Connect phone via QR Code',
      connect_phone_btn: 'Connect Phone',
      send_files_title: 'Send Files & Media',
      send_files_sub: 'Uncompressed • Max 2 GB/file',
      pick_files_btn: 'Choose Files from Device',
      dropzone_hint: 'Or drag files / press Ctrl+V to paste images',
      uploading: 'Uploading...',
      send_text_title: 'Send Text / Link',
      text_ph: 'Paste link, note, or code snippet...',
      paste_send_btn: 'Paste & Send',
      send_text_btn: 'Send Text',
      open_phone_title: 'Open on Phone',
      open_phone_sub: 'Scan QR with your phone camera to join this room.',
      copy_url_title: 'Copy URL',
      filter_all: 'All',
      filter_media: 'Media',
      filter_files: 'Files',
      filter_text: 'Text',
      search_ph: 'Search...',
      clear_all_title: 'Clear all shared items',
      clear_all_btn: 'Clear',
      empty_title: 'No items yet',
      empty_sub: 'Send files, photos, videos, or text from your phone or PC — everything syncs here.',
      studio_title: '3D Background & Wallpaper Studio',
      studio_sub: 'Use the interactive 3D background or upload your own photo/video wallpaper.',
      upload_bg_btn: 'Upload Photo / Video Wallpaper',
      reset_bg_btn: 'Use Default 3D Background',
      bg_blur: 'Background Blur',
      bg_bright: 'Brightness',
      bg_dim: 'Dim Overlay',
      bg_3d_parallax: '3D Parallax Depth Effect',
      devices_modal_title: 'Connected Devices',
      devices_modal_sub: 'Devices currently connected to this Mirave Drop room in real time.',
      device_name_ph: 'This device name (optional)...',
      save_btn: 'Save',
      qr_modal_title: 'Connect Phone',
      qr_modal_sub: 'Scan this QR Code using your phone camera.',
      preview_dl: 'Download',
      close_label: 'Close',
      confirm_clear: 'Delete all shared files and text?',
      toast_cleared: 'All items cleared.',
      toast_clear_fail: 'Failed to clear all items.',
      toast_url_copied: 'URL copied!',
      toast_files_sent: '{n} file(s) sent!',
      toast_upload_fail: 'Failed to upload file.',
      toast_conn_lost: 'Connection lost while uploading.',
      toast_text_sent: 'Text sent!',
      toast_text_fail: 'Failed to send text.',
      toast_delete_fail: 'Failed to delete item.',
      toast_text_copied: 'Text copied!',
      toast_name_saved: 'Device name updated.',
      toast_bg_saved: 'Custom wallpaper applied!',
      toast_bg_reset: 'Reset to default 3D background.',
      toast_clip_empty: 'Clipboard is empty.',
      toast_clip_denied: 'Clipboard access denied by browser.',
      device_label: 'Device',
      this_device_tag: 'This device',
      item_link: 'Link',
      item_note: 'Text Note',
      copy_text_title: 'Copy Text',
      delete_title: 'Delete',
      preview_title: 'Preview',
      download_file_title: 'Download File',
      no_devices: 'No devices connected yet.'
    },
    id: {
      drag_drop_anywhere: 'Lepas file di mana saja untuk mengirim',
      copy_lan_title: 'Salin alamat room/LAN untuk dibuka di HP',
      devices_title: 'Lihat daftar perangkat yang terhubung',
      connecting: 'Menghubungkan...',
      reconnecting: 'Menghubungkan ulang...',
      offline: 'Offline',
      connected_one: '{n} Perangkat Terhubung',
      connected_many: '{n} Perangkat Terhubung',
      bg_studio_title: 'Atur Background 3D & Wallpaper Custom',
      bg_studio_btn: 'Latar 3D',
      connect_phone_title: 'Hubungkan HP via QR Code',
      connect_phone_btn: 'Hubungkan HP',
      send_files_title: 'Kirim File & Media',
      send_files_sub: 'Tanpa kompresi • Maks 2 GB/file',
      pick_files_btn: 'Pilih File dari Perangkat',
      dropzone_hint: 'Atau seret file / tekan Ctrl+V untuk tempel gambar',
      uploading: 'Mengunggah...',
      send_text_title: 'Kirim Teks / Tautan',
      text_ph: 'Tempel link, catatan, atau snippet kode...',
      paste_send_btn: 'Tempel & Kirim',
      send_text_btn: 'Kirim Teks',
      open_phone_title: 'Buka di HP',
      open_phone_sub: 'Scan QR dengan kamera HP untuk masuk ke room ini.',
      copy_url_title: 'Salin alamat',
      filter_all: 'Semua',
      filter_media: 'Media',
      filter_files: 'File',
      filter_text: 'Teks',
      search_ph: 'Cari...',
      clear_all_title: 'Hapus semua kiriman',
      clear_all_btn: 'Bersihkan',
      empty_title: 'Belum ada kiriman',
      empty_sub: 'Kirim file, foto, video, atau teks dari HP atau PC — semuanya langsung tersinkron di sini.',
      studio_title: 'Studio Latar 3D & Wallpaper',
      studio_sub: 'Gunakan latar 3D interaktif atau unggah foto/video wallpaper pilihan Anda.',
      upload_bg_btn: 'Unggah Foto / Video Wallpaper',
      reset_bg_btn: 'Gunakan Latar 3D Default',
      bg_blur: 'Blur Latar',
      bg_bright: 'Kecerahan',
      bg_dim: 'Gelapkan Overlay',
      bg_3d_parallax: 'Efek Kedalaman 3D Parallax',
      devices_modal_title: 'Perangkat Terhubung',
      devices_modal_sub: 'Daftar perangkat yang sedang membuka room Mirave Drop ini secara real-time.',
      device_name_ph: 'Nama perangkat ini (opsional)...',
      save_btn: 'Simpan',
      qr_modal_title: 'Hubungkan HP',
      qr_modal_sub: 'Scan QR Code ini menggunakan kamera HP.',
      preview_dl: 'Unduh',
      close_label: 'Tutup',
      confirm_clear: 'Hapus semua file dan teks yang dibagikan?',
      toast_cleared: 'Semua kiriman dibersihkan.',
      toast_clear_fail: 'Gagal menghapus semua item.',
      toast_url_copied: 'Alamat disalin!',
      toast_files_sent: '{n} file terkirim!',
      toast_upload_fail: 'Gagal mengunggah file.',
      toast_conn_lost: 'Koneksi terputus saat mengunggah.',
      toast_text_sent: 'Teks terkirim!',
      toast_text_fail: 'Gagal mengirim teks.',
      toast_delete_fail: 'Gagal menghapus item.',
      toast_text_copied: 'Teks disalin!',
      toast_name_saved: 'Nama perangkat diperbarui.',
      toast_bg_saved: 'Wallpaper kustom diterapkan!',
      toast_bg_reset: 'Kembali ke latar 3D default.',
      toast_clip_empty: 'Clipboard kosong.',
      toast_clip_denied: 'Akses clipboard ditolak browser.',
      device_label: 'Perangkat',
      this_device_tag: 'Perangkat ini',
      item_link: 'Tautan',
      item_note: 'Catatan Teks',
      copy_text_title: 'Salin Teks',
      delete_title: 'Hapus',
      preview_title: 'Pratinjau',
      download_file_title: 'Unduh File',
      no_devices: 'Belum ada perangkat terhubung.'
    }
  };

  let currentLang = 'en';
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'id') currentLang = saved;
  } catch {}

  function t(key, vars = {}) {
    const table = dict[currentLang] || dict.en;
    let str = table[key] ?? dict.en[key] ?? key;
    for (const [k, v] of Object.entries(vars)) {
      str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    }
    return str;
  }

  function applyLang(lang) {
    currentLang = lang === 'id' ? 'id' : 'en';
    try {
      localStorage.setItem(STORAGE_KEY, currentLang);
    } catch {}
    document.documentElement.lang = currentLang;

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (key) el.textContent = t(key);
    });
    document.querySelectorAll('[data-i18n-ph]').forEach((el) => {
      const key = el.getAttribute('data-i18n-ph');
      if (key) el.setAttribute('placeholder', t(key));
    });
    document.querySelectorAll('[data-i18n-title]').forEach((el) => {
      const key = el.getAttribute('data-i18n-title');
      if (key) el.setAttribute('title', t(key));
    });
    document.querySelectorAll('[data-i18n-aria]').forEach((el) => {
      const key = el.getAttribute('data-i18n-aria');
      if (key) el.setAttribute('aria-label', t(key));
    });

    document.querySelectorAll('.lang-opt').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.lang === currentLang);
    });

    window.dispatchEvent(new CustomEvent('mirave-drop-lang-change', { detail: { lang: currentLang } }));
  }

  window.miraveDropI18n = {
    t,
    getLang: () => currentLang,
    setLang: applyLang
  };

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.lang-opt').forEach((btn) => {
      btn.addEventListener('click', () => applyLang(btn.dataset.lang));
    });
    applyLang(currentLang);
  });
})();
