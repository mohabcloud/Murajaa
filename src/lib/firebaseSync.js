// src/lib/firebaseSync.js
import { initializeApp, getApps } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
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

// ✅ إعدادات مشروع MurajaaApp (بدون Analytics + توجيه المصادقة عبر murajaa.pages.dev)
const firebaseConfig = {
  apiKey: "AIzaSyDdYMUplqU2ATNSBXPopZ0o70IMvrDP5g0",
  // ✅ عرض نطاق التطبيق الرسمي بدلاً من murajaaapp-9667e.firebaseapp.com في شاشة دخول Google
  authDomain: "murajaa.pages.dev",
  projectId: "murajaaapp-9667e",
  storageBucket: "murajaaapp-9667e.firebasestorage.app",
  messagingSenderId: "239356475817",
  appId: "1:239356475817:web:60bcf48b435c2bcf31ecb8",
};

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

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

let currentUser = auth.currentUser || null;

onAuthStateChanged(auth, (user) => {
  currentUser = user || null;
});

function isBrowserOnline() {
  return typeof navigator === "undefined" ? true : navigator.onLine;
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

// ✅ ١. مراقبة حالة تسجيل الدخول (تستعيد الجلسة تلقائياً حتى بعد إغلاق التطبيق ولأسابيع)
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

// ✅ ٢. تسجيل الدخول بحساب Google (بجلسة دائمة دون قيد الساعة)
export async function signInWithGoogle() {
  if (!isBrowserOnline()) {
    throw new Error(
      "أنت غير متصل بالإنترنت حالياً. ستبقى بياناتك محفوظة على جهازك حتى يعود الاتصال."
    );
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

  try {
    const result = await signInWithPopup(auth, googleProvider);
    currentUser = result.user;
    return result.user;
  } catch (err) {
    const code = err?.code || "";
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
      const cancelError = new Error("تم إلغاء تسجيل الدخول.");
      cancelError.isCancelled = true;
      throw cancelError;
    }
    if (code === "auth/popup-blocked") {
      throw new Error("حظر المتصفح نافذة تسجيل الدخول. يرجى السماح بالنوافذ المنبثقة لهذا الموقع والمحاولة مجدداً.");
    }
    if (code === "auth/unauthorized-domain") {
      throw new Error("هذا النطاق غير مضاف في Authorized domains داخل إعدادات Firebase Authentication.");
    }
    if (code === "auth/network-request-failed") {
      throw new Error("تعذّر الاتصال بخوادم Google. تأكّد من اتصالك بالإنترنت وحاول مجدداً.");
    }
    throw new Error(err?.message || "تعذّر تسجيل الدخول بحساب Google.");
  }
}

// ✅ ٣. تسجيل الخروج (يُعيد Promise بشكل متسق وتبقى البيانات المحلية محفوظة)
export async function signOutFromCloud() {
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
