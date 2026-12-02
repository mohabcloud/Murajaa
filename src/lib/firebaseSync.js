// src/lib/firebaseSync.js
import { initializeApp, getApps } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithCredential,
  signOut,
  onAuthStateChanged,
} from "firebase/auth";
import {
  initializeFirestore,
  getFirestore,
  doc,
  getDoc,
  setDoc,
  onSnapshot,
} from "firebase/firestore";
import {
  isNativeApp,
  nativeGoogleSignIn,
  nativeGoogleSignOut,
} from "@/lib/nativeBridge";

// ✅ إعدادات مشروع MurajaaApp (بدون Analytics للحفاظ على الخصوصية)
const firebaseConfig = {
  apiKey: "AIzaSyDdYMUplqU2ATNSBXPopZ0o70IMvrDP5g0",
  authDomain: "murajaaapp-9667e.firebaseapp.com",
  projectId: "murajaaapp-9667e",
  storageBucket: "murajaaapp-9667e.firebasestorage.app",
  messagingSenderId: "239356475817",
  appId: "1:239356475817:web:60bcf48b435c2bcf31ecb8",
};

// ✅ معرّف عميل OAuth الخاص بمشروع MurajaaApp لتسجيل الدخول المباشر عبر GIS في المتصفح
const GOOGLE_CLIENT_ID =
  import.meta.env.VITE_FIREBASE_GOOGLE_CLIENT_ID ||
  "239356475817-fcvslua714r749suoh6oe3u8duj8vkuh.apps.googleusercontent.com";
const GOOGLE_SCOPES = "openid email profile";
const GIS_SCRIPT_SRC = "https://accounts.google.com/gsi/client";

const PLANS_KEY = "quran_review_plans_v2";
const ACTIVE_KEY = "quran_active_plan_id";
const DELETED_KEY = "quran_deleted_plan_ids_v1";

// ✅ تهيئة أحادية آمنة للتطبيق وخدمات Auth وFirestore
const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

let db;
try {
  db = initializeFirestore(app, {
    ignoreUndefinedProperties: true,
  });
} catch {
  db = getFirestore(app);
}

let currentUser = auth.currentUser || null;

// ✅ حارس تهيئة أحادي لمكتبة Google Identity Services على الويب
let gisInitPromise = null;
let tokenClient = null;
let activeTokenCallbacks = null;

onAuthStateChanged(auth, (user) => {
  currentUser = user || null;
});

function isBrowserOnline() {
  return typeof navigator === "undefined" ? true : navigator.onLine;
}

function mapAuthError(err) {
  const code = String(err?.code || err?.error || err?.type || "");
  const message = String(err?.message || "");

  if (
    code === "popup_closed" ||
    code === "access_denied" ||
    code === "auth/popup-closed-by-user" ||
    code === "auth/cancelled-popup-request" ||
    /cancel|canceled|cancelled|12501/i.test(`${code} ${message}`)
  ) {
    const cancelError = new Error("تم إلغاء تسجيل الدخول.");
    cancelError.isCancelled = true;
    return cancelError;
  }
  if (code === "popup_failed_to_open" || code === "auth/popup-blocked") {
    return new Error(
      "حظر المتصفح نافذة تسجيل الدخول. يرجى السماح بالنوافذ المنبثقة لهذا الموقع والمحاولة مجدداً."
    );
  }
  if (code === "auth/network-request-failed" || /network|offline|internet/i.test(message)) {
    return new Error("تعذّر الاتصال بخوادم Google. تأكّد من اتصالك بالإنترنت وحاول مجدداً.");
  }
  if (code === "invalid_client") {
    return new Error("معرّف عميل Google OAuth غير مطابق. تأكّد من صحة Client ID في الإعدادات.");
  }
  if (
    isNativeApp() &&
    /default_web_client_id|10:|DEVELOPER_ERROR|No credentials available|google-services/i.test(`${code} ${message}`)
  ) {
    return new Error(
      "يلزم ربط ملف google-services.json وبصمة SHA-1 في Firebase Console لتفعيل تسجيل الدخول داخل تطبيق الأندرويد."
    );
  }
  return new Error(message || "تعذّر تسجيل الدخول بحساب Google.");
}

// ✅ تهيئة مكتبة Google Identity Services مسبقاً على الويب فقط (تطبيق أندرويد يستخدم المصادقة الأصلية)
export function initGoogleIdentity() {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (isNativeApp()) return Promise.resolve(true);
  if (!isBrowserOnline()) return Promise.resolve(false);
  if (tokenClient) return Promise.resolve(true);
  if (gisInitPromise) return gisInitPromise;

  gisInitPromise = new Promise((resolve, reject) => {
    const setupClient = () => {
      if (!window.google?.accounts?.oauth2) {
        gisInitPromise = null;
        reject(new Error("تعذّر تهيئة خدمة تسجيل الدخول من Google."));
        return;
      }

      tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: GOOGLE_SCOPES,
        callback: (resp) => {
          const handlers = activeTokenCallbacks;
          activeTokenCallbacks = null;
          if (handlers?.onResponse) handlers.onResponse(resp);
        },
        error_callback: (err) => {
          const handlers = activeTokenCallbacks;
          activeTokenCallbacks = null;
          if (handlers?.onError) handlers.onError(err);
        },
      });
      resolve(true);
    };

    if (window.google?.accounts?.oauth2) {
      setupClient();
      return;
    }

    const existingScript = document.querySelector(`script[src="${GIS_SCRIPT_SRC}"]`);
    if (existingScript) {
      existingScript.addEventListener("load", setupClient, { once: true });
      existingScript.addEventListener(
        "error",
        () => {
          existingScript.remove();
          gisInitPromise = null;
          reject(new Error("فشل تحميل خدمة تسجيل الدخول من Google."));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement("script");
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = setupClient;
    script.onerror = () => {
      // ✅ حذف السكربت الفاشل لتنجح إعادة المحاولة تلقائياً عند عودة الإنترنت
      script.remove();
      gisInitPromise = null;
      reject(new Error("فشل تحميل خدمة تسجيل الدخول من Google."));
    };
    document.body.appendChild(script);
  });

  return gisInitPromise;
}

// ✅ تنظيف الكائنات من أي قيم undefined قبل الحفظ في Firestore
function sanitizeForFirestore(value) {
  return JSON.parse(JSON.stringify(value));
}

// ✅ تطبيع أي خطة قديمة أو مستوردة قبل الدمج
function normalizePlanItem(plan) {
  if (!plan || typeof plan !== "object") return null;
  return {
    ...plan,
    id: plan.id || `plan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    planType: plan.planType || "review",
    schedule: Array.isArray(plan.schedule) ? plan.schedule : [],
    updatedAt: plan.updatedAt || plan.createdAt || "1970-01-01T00:00:00.000Z",
  };
}

// ✅ قراءة وحفظ سجل الخطط المحذوفة لمنع عودة خطة محذوفة من جهاز آخر
export function getDeletedPlanIds() {
  try {
    const raw = localStorage.getItem(DELETED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function saveDeletedPlanIds(map) {
  try {
    localStorage.setItem(DELETED_KEY, JSON.stringify(map || {}));
  } catch {
    // تجاهل أي خطأ تخزين غير متوقع
  }
}

export function markPlanDeleted(planId) {
  if (!planId) return;
  const map = getDeletedPlanIds();
  map[planId] = new Date().toISOString();
  saveDeletedPlanIds(map);
}

export function unmarkPlanDeleted(planId) {
  if (!planId) return;
  const map = getDeletedPlanIds();
  if (map[planId]) {
    delete map[planId];
    saveDeletedPlanIds(map);
  }
}

function mergeDeletedMaps(localDeleted = {}, cloudDeleted = {}) {
  const merged = { ...(localDeleted || {}) };
  for (const [id, cloudTime] of Object.entries(cloudDeleted || {})) {
    const localMs = merged[id] ? new Date(merged[id]).getTime() : 0;
    const cloudMs = cloudTime ? new Date(cloudTime).getTime() : 0;
    if (cloudMs > localMs) {
      merged[id] = cloudTime;
    }
  }
  return merged;
}

function getLocalPlansRaw() {
  try {
    const raw = localStorage.getItem(PLANS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function getUserDocRef(uid) {
  return doc(db, "users", uid);
}

// ✅ ١. مراقبة حالة تسجيل الدخول (تستعيد الجلسة الدائمة تلقائياً حتى بعد إغلاق التطبيق ولأسابيع)
export function subscribeToAuthState(callback) {
  return onAuthStateChanged(auth, (user) => {
    currentUser = user || null;
    if (callback) callback(currentUser);
  });
}

export function getCurrentUser() {
  return auth.currentUser || currentUser;
}

export function checkSignedIn() {
  return Boolean(getCurrentUser());
}

// ✅ ٢. تسجيل الدخول بحساب Google (مصادقة أصلية داخل تطبيق أندرويد، وGIS مباشرة في المتصفح وتطبيق PWA)
export async function signInWithGoogle() {
  if (!isBrowserOnline()) {
    throw new Error(
      "أنت غير متصل بالإنترنت حالياً. ستبقى بياناتك محفوظة على جهازك حتى يعود الاتصال."
    );
  }

  // ✅ مسار تطبيق أندرويد (Capacitor)
  if (isNativeApp()) {
    try {
      const { idToken, accessToken } = await nativeGoogleSignIn();
      if (!idToken && !accessToken) {
        throw new Error("لم يتم استلام رمز الدخول من Google.");
      }
      const credential = GoogleAuthProvider.credential(idToken || null, accessToken || null);
      const result = await signInWithCredential(auth, credential);
      currentUser = result.user;
      return result.user;
    } catch (err) {
      throw mapAuthError(err);
    }
  }

  // ⚠️ سياسة Google OAuth ترفض تسجيل الدخول من عناوين الشبكة الداخلية (LAN IPs)
  const host = window.location.hostname;
  const isLanIp =
    /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) ||
    /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host);

  if (isLanIp) {
    throw new Error(
      "سياسة Google تمنع تسجيل الدخول من عنوان الشبكة المحلية. استخدم localhost أو الرابط الرسمي https://murajaa.pages.dev لربط حسابك."
    );
  }

  if (!tokenClient) {
    await initGoogleIdentity();
  }
  if (!tokenClient) {
    throw new Error("خدمة تسجيل الدخول من Google غير جاهزة بعد. حاول مجدداً.");
  }

  const accessToken = await new Promise((resolve, reject) => {
    activeTokenCallbacks = {
      onResponse: (resp) => {
        if (resp?.error) {
          reject(mapAuthError(resp));
          return;
        }
        if (!resp?.access_token) {
          reject(new Error("لم يتم استلام رمز الدخول من Google."));
          return;
        }
        resolve(resp.access_token);
      },
      onError: (err) => {
        reject(mapAuthError(err));
      },
    };

    try {
      tokenClient.requestAccessToken({ prompt: "select_account" });
    } catch (err) {
      activeTokenCallbacks = null;
      reject(mapAuthError(err));
    }
  });

  try {
    // ✅ تحويل رمز Google المؤقت إلى جلسة Firebase دائمة لا تنتهي بعد ساعة
    const credential = GoogleAuthProvider.credential(null, accessToken);
    const result = await signInWithCredential(auth, credential);
    currentUser = result.user;
    return result.user;
  } catch (err) {
    throw mapAuthError(err);
  }
}

// ✅ ٣. تسجيل الخروج (يُعيد Promise بشكل متسق وتبقى البيانات المحلية محفوظة)
export async function signOutFromCloud() {
  activeTokenCallbacks = null;
  await nativeGoogleSignOut();
  await signOut(auth);
  currentUser = null;
}

// ✅ ٤. دمج الخطط المحلية والسحابية حسب updatedAt مع احترام سجل الحذف
export function mergePlans(localPlans, cloudPlans, deletedMap = {}) {
  const localNormalized = (Array.isArray(localPlans) ? localPlans : [])
    .map(normalizePlanItem)
    .filter(Boolean);
  const cloudNormalized = (Array.isArray(cloudPlans) ? cloudPlans : [])
    .map(normalizePlanItem)
    .filter(Boolean);

  const mergedMap = new Map();

  for (const plan of localNormalized) {
    mergedMap.set(plan.id, plan);
  }

  for (const cloudPlan of cloudNormalized) {
    const existing = mergedMap.get(cloudPlan.id);
    if (!existing) {
      mergedMap.set(cloudPlan.id, cloudPlan);
    } else {
      const localTime = new Date(existing.updatedAt || 0).getTime();
      const cloudTime = new Date(cloudPlan.updatedAt || 0).getTime();
      if (cloudTime > localTime) {
        mergedMap.set(cloudPlan.id, cloudPlan);
      }
    }
  }

  // استبعاد أي خطة تم حذفها بعد آخر تعديل لها
  const result = [];
  for (const plan of mergedMap.values()) {
    const deletedAt = deletedMap?.[plan.id];
    if (deletedAt) {
      const deletedMs = new Date(deletedAt).getTime();
      const updatedMs = new Date(plan.updatedAt || 0).getTime();
      if (deletedMs >= updatedMs) {
        continue;
      }
    }
    result.push(plan);
  }

  return result;
}

// ✅ ٥. رفع الخطط إلى Firestore لمستند المستخدم الخاص فقط (users/{uid})
export async function savePlansToCloud(plans) {
  const user = getCurrentUser();
  if (!isBrowserOnline() || !user) return false;

  const normalizedPlans = (Array.isArray(plans) ? plans : [])
    .map(normalizePlanItem)
    .filter(Boolean);

  const payload = sanitizeForFirestore({
    plans: normalizedPlans,
    deletedIds: getDeletedPlanIds(),
    activePlanId: localStorage.getItem(ACTIVE_KEY) || null,
    updatedAt: new Date().toISOString(),
  });

  await setDoc(getUserDocRef(user.uid), payload, { merge: true });
  return true;
}

// ✅ ٦. قراءة حالة المستخدم من Firestore
export async function loadPlansFromCloud() {
  const user = getCurrentUser();
  if (!isBrowserOnline() || !user) return null;

  const snap = await getDoc(getUserDocRef(user.uid));
  if (!snap.exists()) return null;

  const data = snap.data();
  const plans = Array.isArray(data?.plans)
    ? data.plans.map(normalizePlanItem).filter(Boolean)
    : [];
  const deletedIds =
    data?.deletedIds && typeof data.deletedIds === "object" && !Array.isArray(data.deletedIds)
      ? data.deletedIds
      : {};

  return {
    plans,
    deletedIds,
    activePlanId: data?.activePlanId || null,
  };
}

// ✅ ٧. المزامنة الكاملة (جلب السحابة + الدمج الذكي + حفظ النتيجة محلياً وسحابياً)
export async function syncWithCloud() {
  const user = getCurrentUser();
  if (!isBrowserOnline() || !user) return null;

  const localPlans = getLocalPlansRaw();
  const localDeleted = getDeletedPlanIds();
  const cloudData = await loadPlansFromCloud();

  if (!cloudData) {
    if (localPlans.length > 0 || Object.keys(localDeleted).length > 0) {
      await savePlansToCloud(localPlans);
      return localPlans;
    }
    return [];
  }

  const mergedDeleted = mergeDeletedMaps(localDeleted, cloudData.deletedIds);
  const mergedPlans = mergePlans(localPlans, cloudData.plans, mergedDeleted);

  saveDeletedPlanIds(mergedDeleted);
  localStorage.setItem(PLANS_KEY, JSON.stringify(mergedPlans));

  // تحديث الخطة النشطة إن كانت فارغة محلياً وموجودة سحابياً
  if (!localStorage.getItem(ACTIVE_KEY) && cloudData.activePlanId) {
    const exists = mergedPlans.some((p) => p.id === cloudData.activePlanId);
    if (exists) {
      localStorage.setItem(ACTIVE_KEY, cloudData.activePlanId);
    }
  }

  await savePlansToCloud(mergedPlans);
  return mergedPlans;
}

// ✅ ٨. رفع يدوي إجباري للبيانات المحلية إلى السحابة
export async function uploadToCloud() {
  const user = getCurrentUser();
  if (!isBrowserOnline() || !user) return false;
  const localPlans = getLocalPlansRaw();
  return await savePlansToCloud(localPlans);
}

// ✅ ٩. الاستماع اللحظي لتحديثات الأجهزة الأخرى وتطبيقها تلقائياً دون حلقات إعادة رفع
export function subscribeToCloudChanges(onRemoteUpdate) {
  const user = getCurrentUser();
  if (!user) return () => {};

  return onSnapshot(
    getUserDocRef(user.uid),
    (snap) => {
      // تجاهل اللقطات المحلية الصادرة عن نفس هذا الجهاز
      if (!snap.exists() || snap.metadata.hasPendingWrites) return;

      const data = snap.data();
      const cloudPlans = Array.isArray(data?.plans)
        ? data.plans.map(normalizePlanItem).filter(Boolean)
        : [];
      const cloudDeleted =
        data?.deletedIds && typeof data.deletedIds === "object" && !Array.isArray(data.deletedIds)
          ? data.deletedIds
          : {};

      const localPlans = getLocalPlansRaw();
      const localDeleted = getDeletedPlanIds();

      const mergedDeleted = mergeDeletedMaps(localDeleted, cloudDeleted);
      const mergedPlans = mergePlans(localPlans, cloudPlans, mergedDeleted);

      const prevPlansJson = JSON.stringify(localPlans.map(normalizePlanItem).filter(Boolean));
      const nextPlansJson = JSON.stringify(mergedPlans);
      const prevDeletedJson = JSON.stringify(localDeleted);
      const nextDeletedJson = JSON.stringify(mergedDeleted);

      if (prevPlansJson === nextPlansJson && prevDeletedJson === nextDeletedJson) {
        return;
      }

      saveDeletedPlanIds(mergedDeleted);
      localStorage.setItem(PLANS_KEY, JSON.stringify(mergedPlans));
      if (onRemoteUpdate) onRemoteUpdate(mergedPlans);
    },
    (err) => {
      console.warn("⚠️ Firestore realtime listener error:", err);
    }
  );
}
