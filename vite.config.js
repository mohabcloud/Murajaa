import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';

// ✅ لون خلفية شاشة بداية أندرويد (إذا أردت تغييره لاحقاً عدّل هذا الكود ونفسه في index.html)
const PWA_SPLASH_BG = '#3F6846';
// ✅ تعطيل Service Worker عند البناء لتطبيق الأندرويد (Capacitor) لأن الملفات محزومة داخله بالفعل
const isCapacitorBuild = process.env.CAPACITOR_BUILD === 'true';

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
    // ✅ بديل فارغ لوحدة virtual:pwa-register عند بناء APK لأن VitePWA معطّل في نسخة أندرويد
    isCapacitorBuild && {
      name: 'stub-pwa-register',
      resolveId(id) {
        if (id === 'virtual:pwa-register') return '\0virtual:pwa-register';
        return null;
      },
      load(id) {
        if (id === '\0virtual:pwa-register') {
          return 'export function registerSW() { return () => {}; }';
        }
        return null;
      },
    },
    // ✅ تفعيل وضع التطبيق التقدمي (Offline-First PWA) على الويب فقط مع إصلاح إعادة توجيه Cloudflare Pages
    !isCapacitorBuild &&
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: false,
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
          // ✅ تخزين ملفات المصحف وخطوط woff2 الحديثة فقط لتسريع تثبيت Service Worker ومنع فشله على الهاتف
          maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2,json}'],
          // ✅ تحويل index.html إلى / مباشرةً لمنع استجابة 308 Redirect في Cloudflare Pages التي تُفشل الفتح أوفلاين
          manifestTransforms: [
            async (manifestEntries) => {
              const manifest = manifestEntries.map((entry) => {
                if (entry.url === 'index.html' || entry.url === '/index.html') {
                  return { ...entry, url: '/' };
                }
                return entry;
              });
              return { manifest, warnings: [] };
            },
          ],
          navigateFallback: '/',
          // ✅ منع اعتراض أي مسارات مصادقة خاصة بـ Firebase
          navigateFallbackDenylist: [/^\/__\//],
        },
        devOptions: {
          enabled: false,
        },
      }),
  ].filter(Boolean),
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
