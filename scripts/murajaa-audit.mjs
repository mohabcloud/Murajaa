// scripts/murajaa-audit.mjs
// ✅ فاحص آلي شامل لتطبيق «مُراجِع» (Playwright) يختبر جميع المزايا والـ ٦٠٤ صفحات للمصحف ويولّد تقريراً عربياً مفصلاً
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const TARGET_URL = process.env.AUDIT_URL || "http://127.0.0.1:4173";
const OUT_DIR = path.resolve("audit-report");
const SHOTS_DIR = path.join(OUT_DIR, "screenshots");

fs.mkdirSync(SHOTS_DIR, { recursive: true });

const ARABIC_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
const toArabic = (n) =>
  String(n).replace(/[0-9]/g, (d) => ARABIC_DIGITS[Number(d)]);

const KEY_MUSHAF_PAGES = new Set([1, 2, 3, 565, 579, 585, 591, 597, 598, 604]);

const report = {
  targetUrl: TARGET_URL,
  timestamp: new Date().toISOString(),
  checks: [],
  overflowFindings: [],
  asciiDigitFindings: [],
  consoleErrors: [],
  consoleWarnings: [],
  pageErrors: [],
  networkErrors: [],
  mushaf604: {
    totalChecked: 0,
    wrappedPages: [],
    clippedPages: [],
    verticalOverflowPages: [],
    fontSizes: {},
    headerHeights: {},
    headerFontSizes: {},
    scaledLinesCount: 0,
    minScaleX: 1,
    minScaleXPage: null,
    sampleScreenshots: [],
    failureScreenshots: [],
  },
  screenshots: [],
};

function addCheck(id, name, status, details = "") {
  report.checks.push({ id, name, status, details });
  const icon = status === "pass" ? "✅" : status === "warn" ? "⚠️" : "❌";
  console.log(`${icon} [${id}] ${name}${details ? ` — ${details}` : ""}`);
}

async function saveShot(page, filename) {
  const fullPath = path.join(SHOTS_DIR, filename);
  await page.screenshot({ path: fullPath, fullPage: false });
  report.screenshots.push(filename);
  return filename;
}

async function waitFrames(page, count = 2) {
  await page.evaluate(
    (n) =>
      new Promise((resolve) => {
        let i = 0;
        const step = () => {
          i++;
          if (i >= n) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    count
  );
}

async function waitForAppReady(page) {
  // ✅ انتظار انتهاء شاشة البداية (٣.٥ ثانية) وظهور الواجهة الرئيسية
  await page.waitForFunction(
    () => {
      const h1 = document.querySelector("header h1");
      return Boolean(h1 && h1.textContent && h1.textContent.includes("مُراجِع"));
    },
    { timeout: 15000 }
  );
  await waitFrames(page, 3);
}

async function inspectViewportHealth(page, screenName, viewportLabel) {
  const result = await page.evaluate(() => {
    const docEl = document.documentElement;
    const scrollWidth = docEl.scrollWidth;
    const innerWidth = window.innerWidth;
    const hasOverflow = scrollWidth > innerWidth + 2;

    // فحص الأرقام الإنجليزية الظاهرة في النصوص العربية (مع استبعاد الروابط/البريد)
    const rawText = document.body?.innerText || "";
    const cleaned = rawText
      .replace(/https?:\/\/\S+/g, "")
      .replace(/\S+@\S+\.\S+/g, "");
    const asciiMatches = [...new Set(cleaned.match(/\b\d+\b/g) || [])].slice(0, 8);

    const themeAttr = docEl.getAttribute("data-plan-theme") || "review";
    const isDark = docEl.classList.contains("dark");
    const primaryVar = getComputedStyle(docEl).getPropertyValue("--primary").trim();

    return {
      scrollWidth,
      innerWidth,
      hasOverflow,
      asciiMatches,
      themeAttr,
      isDark,
      primaryVar,
    };
  });

  if (result.hasOverflow) {
    report.overflowFindings.push({
      screen: screenName,
      viewport: viewportLabel,
      scrollWidth: result.scrollWidth,
      innerWidth: result.innerWidth,
    });
  }
  if (result.asciiMatches.length > 0) {
    report.asciiDigitFindings.push({
      screen: `${screenName} (${viewportLabel})`,
      samples: result.asciiMatches,
    });
  }
  return result;
}

function attachListeners(page, isOfflineRef) {
  page.on("console", (msg) => {
    const text = msg.text();
    if (msg.type() === "error") {
      if (isOfflineRef.value && /ERR_INTERNET_DISCONNECTED|Failed to fetch/i.test(text)) {
        return;
      }
      report.consoleErrors.push(text);
    } else if (msg.type() === "warning" && /aria-hidden|React|Hydration|Warning:/i.test(text)) {
      report.consoleWarnings.push(text);
    }
  });

  page.on("pageerror", (err) => {
    report.pageErrors.push(String(err?.message || err));
  });

  page.on("response", (res) => {
    const url = res.url();
    if (url.startsWith(TARGET_URL) && res.status() >= 400) {
      report.networkErrors.push(`${res.status()} ${url}`);
    }
  });

  page.on("requestfailed", (req) => {
    const url = req.url();
    if (isOfflineRef.value) return;
    if (url.startsWith(TARGET_URL)) {
      report.networkErrors.push(`FAILED ${url} (${req.failure()?.errorText || "unknown"})`);
    }
  });
}

async function runAudit() {
  const browser = await chromium.launch({ headless: true });
  const isOfflineRef = { value: false };

  try {
    // =========================================================================
    // المرحلة ١: اختبار الهاتف الضيق (360x800) - الرحلة الكاملة + الـ ٦٠٤ صفحات
    // =========================================================================
    const mobileContext = await browser.newContext({
      viewport: { width: 360, height: 800 },
      locale: "ar-EG",
      acceptDownloads: true,
    });
    const page = await mobileContext.newPage();
    attachListeners(page, isOfflineRef);

    await page.goto(TARGET_URL, { waitUntil: "networkidle" });
    await waitForAppReady(page);
    addCheck("boot-mobile", "تشغيل التطبيق وتجاوز شاشة البداية (360×800)", "pass");

    // التحقق من صحة شاشة إنشاء خطة المراجعة الأولى
    const createHealth = await inspectViewportHealth(page, "إنشاء خطة مراجعة", "360x800");
    if (createHealth.themeAttr === "review") {
      addCheck("theme-review-create", "عزل ثيم خطة المراجعة (زمردي فقط)", "pass", `--primary: ${createHealth.primaryVar}`);
    } else {
      addCheck("theme-review-create", "عزل ثيم خطة المراجعة (زمردي فقط)", "fail", `تم رصد data-plan-theme=${createHealth.themeAttr}`);
    }

    // ١) إنشاء خطة مراجعة (بالمعدل اليومي · بدون إجازة جمعة لضمان نشاط اليوم دائماً)
    await page.getByPlaceholder(/مثال: مراجعة/).fill("خطة اختبار مراجعة");
    await page.getByRole("button", { name: "تحديد الورد اليومي" }).click();
    await page.getByRole("button", { name: "الجمعة", exact: true }).click();
    await waitFrames(page, 2);

    // اختبار فتح تقويم التاريخ العربي مؤقتاً في وضع "تحديد تاريخ النهاية" ثم العودة لوضع الورد اليومي
    await page.getByRole("button", { name: "تحديد تاريخ النهاية" }).click();
    const dateBtn = page.getByRole("button", { name: /تاريخ النهاية/ }).first();
    if (await dateBtn.isVisible().catch(() => false)) {
      await dateBtn.click();
      await waitFrames(page, 2);
      await inspectViewportHealth(page, "تقويم التاريخ العربي", "360x800");
      await page.keyboard.press("Escape");
    }
    await page.getByRole("button", { name: "تحديد الورد اليومي" }).click();
    await page.getByRole("button", { name: "معاينة الخطة" }).click();
    await page.getByRole("button", { name: "بدء خطة مراجعة" }).waitFor({ state: "visible", timeout: 8000 });
    await page.getByRole("button", { name: "بدء خطة مراجعة" }).click();

    await page.getByText("مهمة اليوم").waitFor({ state: "visible", timeout: 8000 });
    await inspectViewportHealth(page, "لوحة المتابعة (مراجعة)", "360x800");
    await saveShot(page, "01-dashboard-review-light.png");
    addCheck("create-review-plan", "إنشاء خطة مراجعة بالمعدل اليومي وفتح لوحة المتابعة", "pass");

    // ٢) اختبار الإتمام السريع + التراجع من الإشعار (Toast Undo)
    const quickCompleteBtn = page.getByRole("button", { name: "أتممت الورد" }).first();
    await quickCompleteBtn.click();
    await page.getByText("تم إتمام ورد اليوم بنجاح").waitFor({ state: "visible", timeout: 5000 });
    const toastUndoBtn = page.locator(".murajaa-toast button", { hasText: "تراجع" }).first();
    if (await toastUndoBtn.isVisible().catch(() => false)) {
      await toastUndoBtn.click();
      await page.getByRole("button", { name: "أتممت الورد" }).first().waitFor({ state: "visible", timeout: 5000 });
      addCheck("quick-complete-undo", "الإتمام السريع للورد والتراجع من الإشعار", "pass");
    } else {
      addCheck("quick-complete-undo", "الإتمام السريع للورد والتراجع من الإشعار", "warn", "تم الإتمام لكن لم يُعثر على زر التراجع داخل الإشعار");
    }

    // ٣) اختبار التسجيل المرن (تعبئة الورد -> حفظ -> تعديل -> تراجع -> تخطي -> تراجع)
    await page.getByRole("button", { name: "تخصيص" }).first().click();
    await page.getByText("تسجيل إنجاز اليوم").waitFor({ state: "visible", timeout: 5000 });
    await inspectViewportHealth(page, "نافذة التسجيل المرن", "360x800");
    await page.getByRole("button", { name: "تعبئة الورد" }).click();
    await page.getByRole("button", { name: "حفظ" }).click();
    await page.getByText("تسجيل إنجاز اليوم").waitFor({ state: "hidden", timeout: 5000 });

    // فتح التعديل ثم التراجع
    await page.locator('button:has-text("تعديل")').first().click();
    await page.getByRole("button", { name: "تراجع" }).click();
    await page.getByRole("button", { name: "تخصيص" }).first().waitFor({ state: "visible", timeout: 5000 });

    // اختبار التخطي ثم التراجع
    await page.getByRole("button", { name: "تخصيص" }).first().click();
    await page.getByRole("button", { name: "تخطي اليوم" }).click();
    await page.locator('button:has-text("تم التخطي")').first().waitFor({ state: "visible", timeout: 5000 });
    await page.locator('button:has-text("تم التخطي")').first().click();
    await page.getByRole("button", { name: "تراجع" }).click();
    await page.getByRole("button", { name: "تخصيص" }).first().waitFor({ state: "visible", timeout: 5000 });
    addCheck("flexible-entry-cycle", "التسجيل المرن (تعبئة الورد + حفظ + تخطي + تراجع)", "pass");

    // ٤) فتح المصحف التفاعلي وفحص لوحة القفز السريع + فحص الـ ٦٠٤ صفحات
    await page.getByRole("button", { name: "تخصيص" }).first().click();
    await page.getByRole("button", { name: "واجهة المصحف" }).click();
    const mushafDialog = page.locator('[role="dialog"]:has(.mushaf-paper)');
    await mushafDialog.waitFor({ state: "visible", timeout: 10000 });
    await mushafDialog.locator('[data-mushaf-ayah-line="true"]').first().waitFor({ state: "visible", timeout: 10000 });
    await page.evaluate(() => document.fonts?.ready);
    await waitFrames(page, 3);

    // اختبار لوحة القفز السريع وعدم انضغاط المصحف خلفها
    const mushafHeightBeforeJump = await mushafDialog
      .locator(".mushaf-font")
      .evaluate((el) => el.getBoundingClientRect().height);

    const jumpTrigger = mushafDialog.locator('header button:has-text("ص")').first();
    await jumpTrigger.click();
    await mushafDialog.getByPlaceholder(/ابحث باسم السورة/).waitFor({ state: "visible", timeout: 5000 });
    const mushafHeightDuringJump = await mushafDialog
      .locator(".mushaf-font")
      .evaluate((el) => el.getBoundingClientRect().height);

    if (Math.abs(mushafHeightBeforeJump - mushafHeightDuringJump) <= 2) {
      addCheck("mushaf-jump-overlay", "ثبات ارتفاع المصحف خلف لوحة القفز السريع", "pass");
    } else {
      addCheck(
        "mushaf-jump-overlay",
        "ثبات ارتفاع المصحف خلف لوحة القفز السريع",
        "fail",
        `تغيّر الارتفاع من ${Math.round(mushafHeightBeforeJump)}px إلى ${Math.round(mushafHeightDuringJump)}px`
      );
    }

    // البحث عن سورة العلق والانتقال لها
    await mushafDialog.getByPlaceholder(/ابحث باسم السورة/).fill("علق");
    await mushafDialog.locator('button:has-text("العلق")').first().click();
    await waitFrames(page, 3);
    const headerAfterJump = await jumpTrigger.innerText();
    if (headerAfterJump.includes(toArabic(597))) {
      addCheck("mushaf-surah-search", "البحث عن السورة والانتقال إلى صفحة ٥٩٧", "pass");
    } else {
      addCheck("mushaf-surah-search", "البحث عن السورة والانتقال إلى صفحة ٥٩٧", "fail", `العنوان الحالي: ${headerAfterJump}`);
    }

    // الانتقال إلى صفحة ١ لبدء المسح الشامل للـ ٦٠٤ صفحات
    await jumpTrigger.click();
    await mushafDialog.getByRole("button", { name: "رقم الصفحة" }).click();
    await mushafDialog.getByPlaceholder(/أدخل رقم الصفحة/).fill("1");
    await mushafDialog.getByRole("button", { name: "انتقال" }).click();
    await waitFrames(page, 3);

    // ✅ مسح جميع صفحات المصحف (١ إلى ٦٠٤) على عرض الهاتف 360x800
    for (let p = 1; p <= 604; p++) {
      await waitFrames(page, 2);

      const metrics = await page.evaluate(() => {
        const paper = document.querySelector(".mushaf-paper");
        const container = document.querySelector(".mushaf-paper .mushaf-font");
        if (!paper || !container) return null;

        const paperRect = paper.getBoundingClientRect();
        const containerRect = container.getBoundingClientRect();
        const fontSize = Math.round(parseFloat(getComputedStyle(container).fontSize) * 100) / 100;

        const ayahLines = Array.from(container.querySelectorAll('[data-mushaf-ayah-line="true"]'));
        let wrappedCount = 0;
        let clippedCount = 0;
        let scaledCount = 0;
        let minScale = 1;

        for (const el of ayahLines) {
          const r = el.getBoundingClientRect();
          if (r.height > fontSize * 2.35) {
            wrappedCount++;
          }
          if (r.left < paperRect.left - 3 || r.right > paperRect.right + 3) {
            clippedCount++;
          }
          const tf = el.style.transform || "";
          const m = tf.match(/scaleX\(([\d.]+)\)/);
          if (m) {
            scaledCount++;
            const sc = parseFloat(m[1]);
            if (sc < minScale) minScale = sc;
          }
        }

        const headers = Array.from(container.querySelectorAll('[data-mushaf-header="true"]')).map((h) => {
          const span = h.querySelector("span.font-heading");
          return {
            rowH: Math.round(h.getBoundingClientRect().height),
            fontSz: span ? Math.round(parseFloat(getComputedStyle(span).fontSize) * 10) / 10 : 0,
          };
        });

        const lastChild = container.lastElementChild;
        const lastBottom = lastChild ? lastChild.getBoundingClientRect().bottom : containerRect.bottom;
        const verticalOverflow =
          container.scrollHeight > container.clientHeight + 3 ||
          lastBottom > containerRect.bottom + 3;

        return {
          fontSize,
          wrappedCount,
          clippedCount,
          scaledCount,
          minScale,
          headers,
          verticalOverflow,
        };
      });

      if (metrics) {
        report.mushaf604.totalChecked++;
        const fsKey = String(metrics.fontSize);
        report.mushaf604.fontSizes[fsKey] = (report.mushaf604.fontSizes[fsKey] || 0) + 1;

        if (metrics.wrappedCount > 0) {
          report.mushaf604.wrappedPages.push({ page: p, count: metrics.wrappedCount });
        }
        if (metrics.clippedCount > 0) {
          report.mushaf604.clippedPages.push({ page: p, count: metrics.clippedCount });
        }
        if (metrics.verticalOverflow) {
          report.mushaf604.verticalOverflowPages.push(p);
        }
        if (metrics.scaledCount > 0) {
          report.mushaf604.scaledLinesCount += metrics.scaledCount;
          if (metrics.minScale < report.mushaf604.minScaleX) {
            report.mushaf604.minScaleX = metrics.minScale;
            report.mushaf604.minScaleXPage = p;
          }
        }
        for (const h of metrics.headers) {
          const hk = `${h.rowH}px`;
          const fk = `${h.fontSz}px`;
          report.mushaf604.headerHeights[hk] = (report.mushaf604.headerHeights[hk] || 0) + 1;
          report.mushaf604.headerFontSizes[fk] = (report.mushaf604.headerFontSizes[fk] || 0) + 1;
        }

        const hasIssue = metrics.wrappedCount > 0 || metrics.clippedCount > 0 || metrics.verticalOverflow;
        if (KEY_MUSHAF_PAGES.has(p)) {
          const shot = await saveShot(page, `mushaf-light-p${String(p).padStart(3, "0")}.png`);
          report.mushaf604.sampleScreenshots.push(shot);
        } else if (hasIssue && report.mushaf604.failureScreenshots.length < 12) {
          const shot = await saveShot(page, `mushaf-issue-p${String(p).padStart(3, "0")}.png`);
          report.mushaf604.failureScreenshots.push(shot);
        }
      }

      if (p < 604) {
        await page.keyboard.press("ArrowLeft");
      }
    }

    const fontCount = Object.keys(report.mushaf604.fontSizes).length;
    const headerHCount = Object.keys(report.mushaf604.headerHeights).length;
    const mushafHasFail =
      report.mushaf604.wrappedPages.length > 0 ||
      report.mushaf604.clippedPages.length > 0 ||
      report.mushaf604.verticalOverflowPages.length > 0 ||
      fontCount > 1 ||
      headerHCount > 1;

    addCheck(
      "mushaf-604-scan",
      "فحص جميع صفحات المصحف الـ ٦٠٤ (360×800)",
      mushafHasFail ? "fail" : "pass",
      `تم فحص ${report.mushaf604.totalChecked} صفحة · التفاف: ${report.mushaf604.wrappedPages.length} · قص أفقي: ${report.mushaf604.clippedPages.length} · فائض رأسي: ${report.mushaf604.verticalOverflowPages.length} · عدد أحجام الخط: ${fontCount}`
    );

    // ٥) اختبار تحديد صفحة كاملة من المصحف وتأكيدها
    await mushafDialog.getByRole("button", { name: "تحديد الصفحة" }).click();
    await mushafDialog.getByRole("button", { name: "تأكيد" }).click();
    await mushafDialog.waitFor({ state: "hidden", timeout: 5000 });
    await page.getByText("اضغط للتعديل من المصحف").waitFor({ state: "visible", timeout: 5000 });
    await page.getByRole("button", { name: "حفظ" }).click();
    await page.getByText("تسجيل إنجاز اليوم").waitFor({ state: "hidden", timeout: 5000 });
    addCheck("mushaf-select-save", "تحديد نطاق من المصحف التفاعلي وحفظه في اليوم", "pass");

    // ٦) اختبار الوضع المظلم في الرئيسية والمصحف
    await page.locator('button[aria-label="تفعيل الوضع المظلم"]').click();
    await waitFrames(page, 2);
    const darkCheck = await inspectViewportHealth(page, "لوحة المتابعة (الوضع المظلم)", "360x800");
    await saveShot(page, "02-dashboard-review-dark.png");
    if (darkCheck.isDark) {
      addCheck("dark-mode-toggle", "تفعيل الوضع المظلم", "pass");
    } else {
      addCheck("dark-mode-toggle", "تفعيل الوضع المظلم", "fail", "لم يُضف كلاس dark إلى html");
    }

    // لقطة للمصحف في الوضع المظلم (صفحة ٥٩٧)
    await page.locator('button:has-text("تعديل")').first().click();
    await page.getByRole("button", { name: "واجهة المصحف" }).click();
    await mushafDialog.waitFor({ state: "visible", timeout: 8000 });
    const darkJumpTrigger = mushafDialog.locator('header button:has-text("ص")').first();
    await darkJumpTrigger.click();
    await mushafDialog.getByRole("button", { name: "رقم الصفحة" }).click();
    await mushafDialog.getByPlaceholder(/أدخل رقم الصفحة/).fill("597");
    await mushafDialog.getByRole("button", { name: "انتقال" }).click();
    await waitFrames(page, 3);
    await saveShot(page, "03-mushaf-dark-p597.png");
    await mushafDialog.locator('button[aria-label="إغلاق المصحف"]').click();
    await page.getByRole("button", { name: "إلغاء" }).click();
    await page.locator('button[aria-label="تفعيل الوضع الفاتح"]').click();

    // ٧) إنشاء خطة حفظ مع تفعيل نظام التناوب + التحقق من عزل الثيم الذهبي
    await page.locator('button:has-text("خطة اختبار مراجعة")').first().click();
    await page.getByRole("menuitem", { name: /خطة جديدة/ }).click();
    await page.getByRole("button", { name: /خطة حفظ/ }).click();
    await waitFrames(page, 2);

    const memoCreateHealth = await inspectViewportHealth(page, "إنشاء خطة حفظ", "360x800");
    if (memoCreateHealth.themeAttr === "memorization") {
      addCheck("theme-memo-create", "عزل ثيم خطة الحفظ (ذهبي فقط)", "pass", `--primary: ${memoCreateHealth.primaryVar}`);
    } else {
      addCheck("theme-memo-create", "عزل ثيم خطة الحفظ (ذهبي فقط)", "fail", `data-plan-theme=${memoCreateHealth.themeAttr}`);
    }

    await page.getByPlaceholder(/مثال: حفظ/).fill("خطة اختبار حفظ");
    await page.getByRole("button", { name: "تحديد الورد اليومي" }).click();
    await page.getByRole("button", { name: "الجمعة", exact: true }).click();
    // تفعيل نظام التناوب (يومين حفظ / يومين تثبيت)
    await page.locator('h3:text-is("نظام التناوب")').locator("..").locator("button").first().click();
    await waitFrames(page, 2);
    await page.getByRole("button", { name: "معاينة الخطة" }).click();
    await page.getByRole("button", { name: "بدء خطة حفظ" }).click();

    await page.getByText("مهمة اليوم").waitFor({ state: "visible", timeout: 8000 });
    const memoDashHealth = await inspectViewportHealth(page, "لوحة المتابعة (حفظ)", "360x800");
    await saveShot(page, "04-dashboard-memorization-light.png");
    if (memoDashHealth.themeAttr === "memorization") {
      addCheck("create-memo-plan", "إنشاء خطة حفظ بنظام التناوب وثبات الثيم الذهبي", "pass");
    } else {
      addCheck("create-memo-plan", "إنشاء خطة حفظ بنظام التناوب وثبات الثيم الذهبي", "fail", `data-plan-theme=${memoDashHealth.themeAttr}`);
    }

    // ٨) اختبار تعديل الخطة (Edit Sheet) باستخدام aria-label الدلالي
    await page.getByRole("button", { name: "تعديل الخطة" }).first().click();
    await page.getByText("تعديل الخطة").first().waitFor({ state: "visible", timeout: 5000 });
    await inspectViewportHealth(page, "نافذة تعديل الخطة", "360x800");
    await page.getByRole("button", { name: "إلغاء" }).first().click();
    addCheck("edit-plan-sheet", "فتح وإغلاق نافذة تعديل الخطة", "pass");

    // ٩) اختبار تصدير النسخة الاحتياطية JSON
    await page.locator('button[aria-label="خيارات النسخ الاحتياطي والمزامنة"]').click();
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 8000 }),
      page.getByRole("menuitem", { name: "تصدير نسخة احتياطية" }).click(),
    ]);
    const downloadPath = await download.path();
    const exportedJson = JSON.parse(fs.readFileSync(downloadPath, "utf8"));
    if (Array.isArray(exportedJson) && exportedJson.length === 2) {
      addCheck("export-backup-json", "تصدير النسخة الاحتياطية JSON والتحقق من محتواها", "pass", `عدد الخطط المصدّرة: ${exportedJson.length}`);
    } else {
      addCheck("export-backup-json", "تصدير النسخة الاحتياطية JSON والتحقق من محتواها", "fail", "الملف المصدّر لا يحتوي على الخطتين");
    }

    // ١٠) اختبار التبديل بين الخطط وحذف خطة عبر AlertDialog باستخدام aria-label الدلالي
    await page.locator('button:has-text("خطة اختبار حفظ")').first().click();
    await page.getByRole("menuitem", { name: /خطة اختبار مراجعة/ }).click();
    await waitFrames(page, 2);
    const switchedTheme = await page.evaluate(() => document.documentElement.getAttribute("data-plan-theme") || "review");
    if (switchedTheme === "review") {
      addCheck("switch-plan-theme", "التبديل بين خطة الحفظ والمراجعة وعودة الثيم الزمردي", "pass");
    } else {
      addCheck("switch-plan-theme", "التبديل بين خطة الحفظ والمراجعة وعودة الثيم الزمردي", "fail", `بقي الثيم على: ${switchedTheme}`);
    }

    await page.getByRole("button", { name: "حذف الخطة" }).first().click();
    await page.getByRole("alertdialog").waitFor({ state: "visible", timeout: 5000 });
    await page.getByRole("alertdialog").getByRole("button", { name: "حذف" }).click();
    await page.getByText("تم حذف الخطة").waitFor({ state: "visible", timeout: 5000 });
    addCheck("delete-plan", "حذف خطة والانتقال تلقائياً للخطة المتبقية", "pass");

    // ١١) اختبار العمل بدون إنترنت (Offline Resilience)
    isOfflineRef.value = true;
    await mobileContext.setOffline(true);
    await waitFrames(page, 2);
    const offlineBadgeVisible = await page.getByText("أوفلاين").isVisible().catch(() => false);
    // التحقق من عمل الإتمام السريع أثناء انقطاع الشبكة
    await page.getByRole("button", { name: "أتممت الورد" }).first().click();
    await page.getByText("تم إتمام ورد اليوم بنجاح").waitFor({ state: "visible", timeout: 5000 });
    addCheck(
      "offline-resilience",
      "العمل وتسجيل الإنجاز في وضع عدم الاتصال (Offline)",
      "pass",
      offlineBadgeVisible ? "ظهرت شارة أوفلاين بنجاح" : "تم التسجيل محلياً بنجاح"
    );
    await mobileContext.setOffline(false);
    isOfflineRef.value = false;
    await mobileContext.close();

    // =========================================================================
    // المرحلة ٢: اختبار سطح المكتب (1280x800)
    // =========================================================================
    const desktopContext = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      locale: "ar-EG",
    });
    const dPage = await desktopContext.newPage();
    attachListeners(dPage, isOfflineRef);

    await dPage.goto(TARGET_URL, { waitUntil: "networkidle" });
    await waitForAppReady(dPage);
    await dPage.getByPlaceholder(/مثال: مراجعة/).fill("خطة سطح المكتب");
    await dPage.getByRole("button", { name: "تحديد الورد اليومي" }).click();
    await dPage.getByRole("button", { name: "الجمعة", exact: true }).click();
    await dPage.getByRole("button", { name: "معاينة الخطة" }).click();
    await dPage.getByRole("button", { name: "بدء خطة مراجعة" }).click();
    await dPage.getByText("مهمة اليوم").waitFor({ state: "visible", timeout: 8000 });
    await inspectViewportHealth(dPage, "لوحة المتابعة", "1280x800");
    await saveShot(dPage, "05-desktop-dashboard.png");

    // فتح المصحف على سطح المكتب وفحص صفحات مرجعية
    await dPage.getByRole("button", { name: "تخصيص" }).first().click();
    await dPage.getByRole("button", { name: "واجهة المصحف" }).click();
    const dMushaf = dPage.locator('[role="dialog"]:has(.mushaf-paper)');
    await dMushaf.waitFor({ state: "visible", timeout: 8000 });
    await dMushaf.locator('[data-mushaf-ayah-line="true"]').first().waitFor({ state: "visible", timeout: 8000 });
    await dPage.evaluate(() => document.fonts?.ready);
    await waitFrames(dPage, 3);
    await saveShot(dPage, "06-desktop-mushaf-p001.png");
    addCheck("desktop-check", "اختبار عرض سطح المكتب (1280×800) والمصحف التفاعلي", "pass");

    await desktopContext.close();
  } catch (err) {
    addCheck("fatal-exception", "استكمال جميع مراحل الفحص دون توقف مفاجئ", "fail", String(err?.message || err));
  } finally {
    await browser.close();
  }

  // فحوصات الجودة الشاملة المجمّعة
  addCheck(
    "overflow-audit",
    "عدم وجود تمرير أفقي غير مقصود (Horizontal Overflow)",
    report.overflowFindings.length === 0 ? "pass" : "fail",
    report.overflowFindings.length === 0
      ? "جميع الشاشات منضبطة على عرض 360px و1280px"
      : `رُصد في ${report.overflowFindings.length} شاشة`
  );

  addCheck(
    "arabic-numerals-audit",
    "توحيد الأرقام العربية في الواجهة",
    report.asciiDigitFindings.length === 0 ? "pass" : "warn",
    report.asciiDigitFindings.length === 0
      ? "لا توجد أرقام إنجليزية ظاهرة"
      : `رُصدت أرقام إنجليزية في ${report.asciiDigitFindings.length} شاشة`
  );

  addCheck(
    "runtime-errors-audit",
    "سلامة الـ Console والشبكة من الأخطاء",
    report.consoleErrors.length === 0 && report.pageErrors.length === 0 && report.networkErrors.length === 0
      ? "pass"
      : "fail",
    `Console: ${report.consoleErrors.length} · PageErrors: ${report.pageErrors.length} · Network: ${report.networkErrors.length}`
  );

  // كتابة ملفات التقرير (JSON + Markdown عربي)
  fs.writeFileSync(path.join(OUT_DIR, "report.json"), JSON.stringify(report, null, 2), "utf8");

  const lines = [];
  lines.push("# تقرير الفحص الآلي الشامل لتطبيق «مُراجِع»");
  lines.push("");
  lines.push(`- **الرابط المفحوص:** \`${report.targetUrl}\``);
  lines.push(`- **وقت الفحص:** \`${report.timestamp}\``);
  lines.push("");

  const passCount = report.checks.filter((c) => c.status === "pass").length;
  const warnCount = report.checks.filter((c) => c.status === "warn").length;
  const failCount = report.checks.filter((c) => c.status === "fail").length;
  lines.push(`## الملخص التنفيذي: ✅ ${passCount} ناجح · ⚠️ ${warnCount} تنبيه · ❌ ${failCount} فشل`);
  lines.push("");
  lines.push("| الحالة | الاختبار | التفاصيل |");
  lines.push("| :---: | :--- | :--- |");
  for (const c of report.checks) {
    const icon = c.status === "pass" ? "✅" : c.status === "warn" ? "⚠️" : "❌";
    lines.push(`| ${icon} | ${c.name} | ${c.details || "—"} |`);
  }

  lines.push("");
  lines.push("## نتائج فحص الـ ٦٠٤ صفحات في المصحف التفاعلي (عرض 360×800)");
  lines.push(`- **إجمالي الصفحات المفحوصة:** ${report.mushaf604.totalChecked} / 604`);
  lines.push(`- **توزيع أحجام الخط:** \`${JSON.stringify(report.mushaf604.fontSizes)}\``);
  lines.push(`- **توزيع ارتفاعات لافتات السور:** \`${JSON.stringify(report.mushaf604.headerHeights)}\``);
  lines.push(`- **توزيع أحجام خط أسماء السور:** \`${JSON.stringify(report.mushaf604.headerFontSizes)}\``);
  lines.push(`- **عدد الأسطر التي احتاجت تكثيفاً أفقياً لطيفاً (\`scaleX\`):** ${report.mushaf604.scaledLinesCount} (أدنى نسبة: \`${report.mushaf604.minScaleX}\` في صفحة ${report.mushaf604.minScaleXPage ?? "—"})`);
  lines.push(
    `- **صفحات بها التفاف سطور (${report.mushaf604.wrappedPages.length}):** ${
      report.mushaf604.wrappedPages.length
        ? report.mushaf604.wrappedPages.slice(0, 25).map((x) => `ص${x.page}(${x.count})`).join("، ")
        : "لا يوجد ✅"
    }`
  );
  lines.push(
    `- **صفحات بها قص أفقي (${report.mushaf604.clippedPages.length}):** ${
      report.mushaf604.clippedPages.length
        ? report.mushaf604.clippedPages.slice(0, 25).map((x) => `ص${x.page}(${x.count})`).join("، ")
        : "لا يوجد ✅"
    }`
  );
  lines.push(
    `- **صفحات بها فائض رأسي (${report.mushaf604.verticalOverflowPages.length}):** ${
      report.mushaf604.verticalOverflowPages.length
        ? report.mushaf604.verticalOverflowPages.slice(0, 25).map((p) => `ص${p}`).join("، ")
        : "لا يوجد ✅"
    }`
  );

  if (report.overflowFindings.length > 0) {
    lines.push("");
    lines.push("## مشاكل التمرير الأفقي (Horizontal Overflow)");
    for (const o of report.overflowFindings) {
      lines.push(`- **${o.screen}** (${o.viewport}): \`scrollWidth=${o.scrollWidth}px\` > \`innerWidth=${o.innerWidth}px\``);
    }
  }

  if (report.asciiDigitFindings.length > 0) {
    lines.push("");
    lines.push("## أرقام إنجليزية مرصودة في الواجهة");
    for (const a of report.asciiDigitFindings) {
      lines.push(`- **${a.screen}:** \`${a.samples.join(", ")}\``);
    }
  }

  if (report.consoleErrors.length || report.pageErrors.length || report.networkErrors.length || report.consoleWarnings.length) {
    lines.push("");
    lines.push("## أخطاء وتحذيرات المتصفح");
    for (const e of report.pageErrors) lines.push(`- ❌ **PageError:** \`${e}\``);
    for (const e of report.consoleErrors) lines.push(`- ❌ **Console Error:** \`${e}\``);
    for (const e of report.networkErrors) lines.push(`- ❌ **Network Error:** \`${e}\``);
    for (const w of report.consoleWarnings.slice(0, 15)) lines.push(`- ⚠️ **Warning:** \`${w}\``);
  }

  const md = lines.join("\n") + "\n";
  fs.writeFileSync(path.join(OUT_DIR, "REPORT.md"), md, "utf8");

  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md, "utf8");
  }

  console.log("\n================ AUDIT REPORT ================\n");
  console.log(md);

  if (failCount > 0) {
    process.exitCode = 1;
  }
}

runAudit();
