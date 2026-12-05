# Mirave Drop

Instant local Wi-Fi file, photo, video, and clipboard transfer between mobile devices and PCs (Linux, macOS, and Windows) with zero compression and no file-size cap.

## Key Features
- **Uncompressed File Transfer (Up to 2 GB/file)** — Send photos, videos, APKs, archives, and documents at original quality with real-time upload progress (`MB / Total • %`).
- **Instant QR Connect & Smart LAN Detection** — Scan the QR code from your phone camera to connect immediately; automatically filters out virtual network adapters (`WSL`, `vEthernet`, `Docker`, `utun`) on Linux, macOS, and Windows.
- **Real-Time Sync (SSE)** — New transfers, deletions, and online device status sync instantaneously across all connected screens without refreshing.
- **Connected Devices List & Custom Names** — View all active devices (OS, Android model, browser, LAN IP, connection time) and set a custom name per device.
- **Instant Clipboard & Link Sharing** — Send text or links with `Ctrl+Enter`, or press `Ctrl+V` anywhere on the page to upload pasted screenshots or text directly.
- **3D Depth & Custom Wallpaper Studio** — Interactive 3D perspective background with frosted-glass panels, or upload your own image/video wallpaper (`.mp4`/`.webm`) stored in IndexedDB with Blur, Brightness, Overlay, and 3D Parallax controls.

## Getting Started

### Linux & macOS
```bash
./start.sh
```

### Windows
Double-click `start.bat` (automatically checks Node.js, installs dependencies, and opens `http://localhost:3030` in your browser).

> Requires **Node.js >= 18**. If your phone cannot reach the LAN URL, allow port `3030` through your firewall (`sudo ufw allow 3030/tcp` on Linux, or allow Node.js in Windows Defender Firewall).
