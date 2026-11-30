// src/lib/planStorage.js
import {
  savePlansToCloud,
  loadPlansFromCloud,
  checkSignedIn,
  mergePlans,
  markPlanDeleted,
  unmarkPlanDeleted,
} from "./firebaseSync";

const PLANS_KEY = "quran_review_plans_v2";
const ACTIVE_KEY = "quran_active_plan_id";

/** تحميل جميع الخطط من localStorage */
export function loadAllPlans() {
  const raw = localStorage.getItem(PLANS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

/** حفظ جميع الخطط في localStorage + رفع تلقائي إلى Firebase إذا كان الحساب متصلاً */
export function saveAllPlans(plans, syncToCloud = true) {
  localStorage.setItem(PLANS_KEY, JSON.stringify(plans));
  if (syncToCloud && checkSignedIn()) {
    savePlansToCloud(plans).catch((err) => {
      console.warn("⚠️ Could not save to Firebase:", err);
    });
  }
  return plans;
}

/** ✅ دمج خطط مستوردة مع الخطط الحالية دون مسح الخطط الموجودة */
export function mergeImportedPlans(importedPlans) {
  const currentPlans = loadAllPlans();
  const normalizedImported = importedPlans.map((p) => {
    if (p?.id) unmarkPlanDeleted(p.id);
    return {
      ...p,
      planType: p.planType || "review",
      updatedAt: p.updatedAt || new Date().toISOString(),
    };
  });
  const merged = mergePlans(currentPlans, normalizedImported);
  saveAllPlans(merged, true);
  return merged;
}

/** تحميل خطة واحدة */
export function loadPlan(id) {
  const plans = loadAllPlans();
  return plans.find((p) => p.id === id) || null;
}

/** حفظ/تحديث خطة واحدة (مع تحديث updatedAt دائماً عند الحفظ) */
export function savePlan(plan) {
  const plans = loadAllPlans();
  const idx = plans.findIndex((p) => p.id === plan.id);

  // ✅ تحديث updatedAt دائماً لضمان تفوّق النسخة المحلية الأحدث عند المزامنة السحابية
  const updatedPlan = {
    ...plan,
    planType: plan.planType || "review",
    updatedAt: new Date().toISOString(),
  };

  unmarkPlanDeleted(updatedPlan.id);

  if (idx >= 0) {
    plans[idx] = updatedPlan;
  } else {
    plans.push(updatedPlan);
  }
  saveAllPlans(plans);
  setActivePlanId(updatedPlan.id);
  return updatedPlan;
}

/** حذف خطة (مع تسجيل الحذف لمنع عودتها من الأجهزة الأخرى أثناء المزامنة) */
export function deletePlan(id) {
  let plans = loadAllPlans();
  plans = plans.filter((p) => p.id !== id);
  markPlanDeleted(id);
  saveAllPlans(plans);
  if (getActivePlanId() === id) {
    setActivePlanId(plans.length > 0 ? plans[0].id : null);
  }
}

/** معرف الخطة النشطة */
export function getActivePlanId() {
  return localStorage.getItem(ACTIVE_KEY) || null;
}

export function setActivePlanId(id) {
  if (id) {
    localStorage.setItem(ACTIVE_KEY, id);
  } else {
    localStorage.removeItem(ACTIVE_KEY);
  }
}

/** الخطة النشطة */
export function loadActivePlan() {
  const id = getActivePlanId();
  if (!id) {
    const plans = loadAllPlans();
    if (plans.length > 0) {
      setActivePlanId(plans[0].id);
      return plans[0];
    }
    return null;
  }
  const found = loadPlan(id);
  if (!found) {
    const plans = loadAllPlans();
    if (plans.length > 0) {
      setActivePlanId(plans[0].id);
      return plans[0];
    }
    return null;
  }
  return found;
}

// ========== دوال السحابة (Firebase) ==========

/** تحميل الخطط من السحابة وتحديث localStorage */
export async function loadAllPlansFromCloud() {
  if (checkSignedIn()) {
    const cloudData = await loadPlansFromCloud();
    if (cloudData?.plans) {
      localStorage.setItem(PLANS_KEY, JSON.stringify(cloudData.plans));
      return cloudData.plans;
    }
  }
  return loadAllPlans();
}

/** رفع جميع الخطط إلى السحابة */
export async function saveAllPlansToCloud(plans) {
  if (checkSignedIn()) {
    return await savePlansToCloud(plans);
  }
  return false;
}

// 📌 أسماء بديلة للتوافق العكسي مع أي استيرادات سابقة
export const loadAllPlansFromDrive = loadAllPlansFromCloud;
export const saveAllPlansToDrive = saveAllPlansToCloud;
