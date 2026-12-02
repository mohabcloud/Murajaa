// src/lib/nativeBridge.js
import { Capacitor } from "@capacitor/core";

let backListenerRegistered = false;

// ✅ التحقق مما إذا كان التطبيق يعمل داخل حزمة أندرويد (Capacitor) أم في المتصفح
export function isNativeApp() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

// ✅ مزامنة لون وأيقونات شريط الحالة الأصلي في أندرويد مع ثيم التطبيق والوضع المظلم
export async function syncNativeStatusBar(hexColor, useLightIcons = false) {
  if (!isNativeApp()) return;
  try {
    const { StatusBar, Style } = await import("@capacitor/status-bar");
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setBackgroundColor({ color: hexColor });
    await StatusBar.setStyle({ style: useLightIcons ? Style.Dark : Style.Light });
  } catch (err) {
    console.warn("⚠️ Native StatusBar sync skipped:", err);
  }
}

// ✅ معالجة زر الرجوع في أندرويد لإغلاق المصحف أو النوافذ المنبثقة بسلاسة قبل تصغير التطبيق
export async function initNativeAndroidHandlers() {
  if (!isNativeApp() || backListenerRegistered) return;
  backListenerRegistered = true;

  try {
    const { App } = await import("@capacitor/app");
    await App.addListener("backButton", () => {
      const openOverlay = document.querySelector(
        '[role="dialog"], [role="alertdialog"], [data-radix-popper-content-wrapper]'
      );

      if (openOverlay) {
        const target = document.activeElement || document.body;
        target.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Escape",
            code: "Escape",
            keyCode: 27,
            bubbles: true,
            cancelable: true,
          })
        );
        return;
      }

      App.minimizeApp();
    });
  } catch (err) {
    console.warn("⚠️ Native backButton handler skipped:", err);
  }
}

// ✅ تصدير ومشاركة ملف النسخة الاحتياطية JSON عبر نظام مشاركة أندرويد الأصلي دون أذونات تخزين
export async function exportJsonNative(filename, jsonString) {
  if (!isNativeApp()) return false;
  const { Filesystem, Directory, Encoding } = await import("@capacitor/filesystem");
  const { Share } = await import("@capacitor/share");

  const result = await Filesystem.writeFile({
    path: filename,
    data: jsonString,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
  });

  await Share.share({
    title: "نسخة احتياطية لتطبيق مُراجِع",
    text: "ملف النسخة الاحتياطية لخطط حفظ ومراجعة القرآن",
    url: result.uri,
    dialogTitle: "حفظ أو مشاركة النسخة الاحتياطية",
  });

  return true;
}

// ✅ تسجيل الدخول الأصلي بحساب Google داخل تطبيق أندرويد (يُعيد رموز Google لإنشاء جلسة Firebase الدائمة)
export async function nativeGoogleSignIn() {
  const { FirebaseAuthentication } = await import("@capacitor-firebase/authentication");
  const result = await FirebaseAuthentication.signInWithGoogle();
  return {
    idToken: result?.credential?.idToken || null,
    accessToken: result?.credential?.accessToken || null,
  };
}

// ✅ تسجيل الخروج من جلسة Google الأصلية في أندرويد لإتاحة تبديل الحساب لاحقاً
export async function nativeGoogleSignOut() {
  if (!isNativeApp()) return;
  try {
    const { FirebaseAuthentication } = await import("@capacitor-firebase/authentication");
    await FirebaseAuthentication.signOut();
  } catch (err) {
    console.warn("⚠️ Native Google signOut skipped:", err);
  }
}
