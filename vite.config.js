import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';

// ✅ لون خلفية شاشة بداية أندرويد (إذا أردت تغييره لاحقاً عدّل هذا الكود ونفسه في index.html)
const PWA_SPLASH_BG = '#3F6846';

export default defineConfig({
  base: '/',
  // ✅ يتيح فتح التطبيق محلياً ومن الهاتف على نفس الشبكة في وضعي التطوير والمعاينة
  server: {
    host: true,
    port: 5173,
  },
  preview: {
    host: true,
    port: 4173,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  plugins: [
    react(),
    // ✅ تفعيل وضع التطبيق التقدمي (Offline-First PWA) مع التحديث الصامت وفصل أيقونة any عن maskable
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['assets/quranicon.png', 'assets/quranicon-maskable.png', 'assets/shadow.png'],
      manifest: {
        id: '/',
        name: 'مُراجِع',
        short_name: 'مُراجِع',
        description: 'تطبيق شخصي لإدارة حفظ ومراجعة القرآن الكريم يعمل بدون إنترنت',
        lang: 'ar',
        dir: 'rtl',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: PWA_SPLASH_BG,
        theme_color: PWA_SPLASH_BG,
        icons: [
          {
            // ✅ الأيقونة الشفافة الأصلية لشاشة البداية بدون مربع أسود
            src: '/assets/quranicon.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/assets/quranicon.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            // ✅ النسخة المربعة الممتلئة للشاشة الرئيسية لتتكيف مع شكل اللانشر بلا حواف أو خلفية بيضاء
            src: '/assets/quranicon-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // ✅ تجاوز تعارض terser مع Node 24 / Termux أثناء توليد sw.js مع كتم سجلات التطوير
        mode: 'development',
        disableDevLogs: true,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        // ✅ تخزين ملف المصحف public/quran_complete_data.json والخطوط مسبقاً للعمل ١٠٠٪ بدون إنترنت
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2,woff,json}'],
        navigateFallback: '/index.html',
        // ✅ منع اعتراض أي مسارات مصادقة خاصة بـ Firebase
        navigateFallbackDenylist: [/^\/__\//],
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
      },
    },
  },
});
