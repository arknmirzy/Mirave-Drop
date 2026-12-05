# 📡 Mirave Drop

Transfer file, foto, video, dan clipboard instan antara **HP & PC (Linux, macOS, Windows)** dalam satu jaringan Wi-Fi lokal tanpa batas, tanpa kabel, dan tanpa kompresi.

## ✨ Fitur Utama
- **Transfer Tanpa Kompresi (Hingga 2 GB/file)** — Kirim foto, video, APK, ZIP, dan dokumen dengan kualitas asli.
- **QR Code Instan & Deteksi LAN Otomatis** — Scan QR dari kamera HP untuk langsung terhubung ke PC (otomatis memprioritaskan IP Wi-Fi/Ethernet fisik di Linux, macOS, dan Windows).
- **Sinkronisasi Real-Time (SSE)** — Kiriman baru, status hapus, dan daftar perangkat yang sedang online langsung tersinkron di semua layar.
- **Daftar & Nama Perangkat** — Lihat perangkat apa saja yang terhubung (OS, model Android, browser, IP LAN) serta ubah nama perangkat secara custom.
- **Clipboard & Teks Instan** — Kirim tautan atau catatan teks dengan `Ctrl+Enter`, atau tekan `Ctrl+V` di mana saja untuk langsung mengirim gambar/teks dari clipboard.
- **Studio Latar 3D & Wallpaper Custom** — Latar perspektif 3D interaktif atau unggah foto/video wallpaper (`.mp4`/`.webm`) yang tersimpan di IndexedDB lengkap dengan pengatur Blur, Kecerahan, Overlay, dan 3D Parallax.

## 🚀 Cara Menjalankan

### Linux & macOS
```bash
./start.sh
```

### Windows
Klik dua kali `start.bat` (otomatis mengecek Node.js, menginstall dependensi, dan membuka browser di `http://localhost:3030`).

> ⚡ Membutuhkan **Node.js >= 18**. Jika HP tidak dapat terhubung, pastikan port `3030` diizinkan di firewall (`sudo ufw allow 3030/tcp` di Linux, atau izinkan Node.js di Windows Defender Firewall).
