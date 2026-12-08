# BacaKu, versi SIAP DEPLOY

Sama dengan versi lokal, ditambah Dockerfile, render.yaml, dan petunjuk ini. Ini server Node, jadi hosting statis (GitHub Pages, Netlify biasa) TIDAK cukup. Butuh host yang menjalankan Node atau Docker, dengan HTTPS otomatis (wajib untuk kamera HP) dan penyimpanan permanen di /data (tanpa itu, akun dan buku hilang saat restart).

Variabel lingkungan: ADMIN_PASSWORD (wajib), ADMIN_EMAIL (opsional), DATA_DIR=/data, NODE_ENV=production. PORT diisi host.

## Render (contoh)
1. Unggah folder ini ke repositori GitHub baru.
2. render.com, New, Blueprint, pilih repositori (render.yaml dibaca otomatis).
3. Isi ADMIN_PASSWORD, deploy.
4. Buka https://....onrender.com di HP, masuk sebagai admin, unggah buku.
Disk permanen di Render setahu saya berbayar dan ketentuan bisa berubah, jadi cek halaman harga. Railway, Fly.io, atau VPS yang mendukung Docker dan volume juga bisa memakai Dockerfile yang sama.

Cek /healthz untuk memastikan server hidup. Cadangkan data.json di /data secara berkala.

## Unggah berkas di menu Scan
Di menu Scan ada tombol **Unggah berkas** untuk membaca foto (JPG/PNG, lewat OCR), PDF (teks, atau hasil scan lewat OCR untuk 10 halaman pertama), dan TXT.
Hasilnya disimpan sebagai entri **Riwayat (Scan)** milik pengguna itu sendiri dan langsung dibuka di pembaca suara. Tidak masuk ke Perpustakaan, jadi tidak terlihat pengguna lain.
Batas: berkas maksimal 25 MB, teks yang disimpan maksimal 100.000 karakter per berkas. OCR memuat Tesseract dari internet saat pertama dipakai.
