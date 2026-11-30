// src/components/QuranInteractivePicker.jsx
import React, { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  getQuranData,
  initQuranData,
  getSurahName,
  getSurahList,
} from "@/lib/quranData";
import {
  initMushafLines,
  getMushafLinesData,
  getPageLines,
  getPageUniqueAyahs,
  getPageFirstAndLastAyah,
} from "@/lib/mushafLines";
import { toArabicNumbers, formatQuranUnits } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  ChevronLeft,
  ChevronRight,
  X,
  Check,
  RotateCcw,
  BookOpen,
  Search,
  FileCheck2,
  ArrowDownToLine,
  ChevronDown,
} from "lucide-react";

const normalizeDigits = (val) => {
  const map = {
    "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
    "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
    "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4",
    "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
  };
  return String(val).replace(/[٠-٩۰-۹]/g, (d) => map[d] || d);
};

// ✅ فصل زخرفة ورقم نهاية الآية بأمان دون تفكيك حروف OpenType في خط QPC Hafs
const AYAH_MARKER_SPLIT_RE = /(\u06DD?[\u0660-\u0669\u06F0-\u06F9]+\u06DD?|\u06DD)/g;

// ✅ الصفحات القياسية المرجعية (بعد الصفحة الثانية مباشرةً) لتوحيد حجم الخط في كامل المصحف
const REFERENCE_MUSHAF_PAGES = [3, 4, 5];

function renderFormattedAyahText(text) {
  if (!text) return null;
  const parts = String(text).split(AYAH_MARKER_SPLIT_RE);
  if (parts.length === 1) return text;

  return parts.map((part, idx) => {
    if (!part) return null;
    if (idx % 2 === 1) {
      return (
        <span key={idx} className="mushaf-ayah-marker">
          {part}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

// ✅ قياس أكبر حجم خط قياسي يناسب صفحة ١٥ سطراً كاملة داخل أبعاد الورقة الحالية
function measureReferencePageFitSize(probeEl, lines, availH, minSize, maxSize) {
  probeEl.innerHTML = "";
  const lineEls = [];

  for (const line of lines) {
    if (line.t !== "a") continue;
    const div = document.createElement("div");
    div.className = `shrink-0 w-full leading-[1.58] ${
      line.c === 1 ? "text-center" : "mushaf-line-justify"
    }`;

    const segments = Array.isArray(line.g) ? line.g : [];
    const fullText = segments.map((seg) => seg[2] || "").join(" ");
    const parts = fullText.split(AYAH_MARKER_SPLIT_RE);
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (!part) continue;
      if (i % 2 === 1) {
        const span = document.createElement("span");
        span.className = "mushaf-ayah-marker";
        span.textContent = part;
        div.appendChild(span);
      } else {
        div.appendChild(document.createTextNode(part));
      }
    }

    probeEl.appendChild(div);
    lineEls.push(div);
  }

  if (lineEls.length === 0) return maxSize;

  const fitsProbe = (candidateSize) => {
    probeEl.style.fontSize = `${candidateSize}px`;
    const maxSingleLineH = candidateSize * 2.4;
    let totalH = 0;
    for (const el of lineEls) {
      const h = el.getBoundingClientRect().height;
      if (h > maxSingleLineH) return false;
      totalH += h;
    }
    const projected15LinesH = (totalH / lineEls.length) * 15;
    return projected15LinesH <= availH - 2;
  };

  if (fitsProbe(maxSize)) {
    return Math.max(minSize, Math.floor(maxSize * 4) / 4);
  }

  let low = minSize;
  let high = maxSize;
  let best = minSize;
  for (let i = 0; i < 10; i++) {
    const mid = (low + high) / 2;
    if (fitsProbe(mid)) {
      best = mid;
      low = mid;
    } else {
      high = mid;
    }
  }
  return Math.max(minSize, Math.floor(best * 4) / 4);
}

function normalizeArabic(text) {
  if (!text) return "";
  return text
    .replace(/[أإآ]/g, "ا")
    .replace(/[ىئ]/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim();
}

function formatArabicVersesCount(count) {
  if (count === 1) return "آية واحدة";
  if (count === 2) return "آيتان";
  const ar = toArabicNumbers(count);
  const mod100 = count % 100;
  if (mod100 >= 3 && mod100 <= 10) return `${ar} آيات`;
  return `${ar} آية`;
}

// ✅ تنظيف اسم السورة لمنع تكرار كلمة "سورة"
function getCleanSurahName(surahId) {
  const raw = getSurahName(surahId) || `سورة ${toArabicNumbers(surahId)}`;
  return raw.replace(/^سورة\s+/u, "").trim();
}

// ✅ تنسيق ملخص التحديد باسم السورة ورقم الآية بالأرقام العربية
function formatSurahAyahRange(start, end) {
  if (!start) return "";
  const startName = getCleanSurahName(start.surah);
  if (!end) {
    return `${startName} · آية ${toArabicNumbers(start.ayah)}`;
  }
  const endName = getCleanSurahName(end.surah);
  if (start.surah === end.surah) {
    if (start.ayah === end.ayah) {
      return `سورة ${startName} · آية ${toArabicNumbers(start.ayah)}`;
    }
    return `سورة ${startName} · من آية ${toArabicNumbers(start.ayah)} إلى ${toArabicNumbers(end.ayah)}`;
  }
  return `من ${startName} ${toArabicNumbers(start.ayah)} إلى ${endName} ${toArabicNumbers(end.ayah)}`;
}

export default function QuranInteractivePicker({
  open = false,
  onOpenChange,
  targetStartPage = 1,
  targetEndPage = 604,
  startVerseOffset = 0,
  planStartPage = 1,
  planEndPage = 604,
  presetRange = null,
  initialSelection = null,
  onConfirm,
}) {
  // ✅ عدم إعادة إظهار شاشة التحميل إذا كانت بيانات المصحف والسطور محمّلة مسبقاً
  const [dataReady, setDataReady] = useState(() => Boolean(getQuranData() && getMushafLinesData()));
  const [loading, setLoading] = useState(() => !(getQuranData() && getMushafLinesData()));
  const [error, setError] = useState(null);

  const [currentPage, setCurrentPage] = useState(targetStartPage || planStartPage || 1);
  const [startSelection, setStartSelection] = useState(null); // { surah, ayah, page }
  const [endSelection, setEndSelection] = useState(null);     // { surah, ayah, page }

  // ✅ تظليل الآية كاملة عبر جميع أسطرها عند التأشير بالماوس أو اللمس + تظليل إرشادي مؤقت لآية البداية
  const [hoveredAyah, setHoveredAyah] = useState(null);
  const [pressedAyah, setPressedAyah] = useState(null);
  const [hintAyahKey, setHintAyahKey] = useState(null);
  const hintTimerRef = useRef(null);

  // ✅ لوحة القفز السريع (صفحة / سورة / جزء)
  const [showJumpPanel, setShowJumpPanel] = useState(false);
  const [jumpTab, setJumpTab] = useState("surah"); // 'surah' | 'page' | 'juz'
  const [surahSearch, setSurahSearch] = useState("");
  const [pageInput, setPageInput] = useState("");

  // ✅ قياس العرض والارتفاع معاً وتخزين حجم الخط المرجعي الموحّد لحجم الشاشة الحالي
  const pageLinesRef = useRef(null);
  const standardFontCacheRef = useRef({ key: "", size: 0 });
  const [linesBoxSize, setLinesBoxSize] = useState({ width: 0, height: 0 });

  // ✅ تتبع السحب باللمس لتقليب الصفحات مثل المصحف الورقي
  const touchStartRef = useRef(null);

  const clearHint = useCallback(() => {
    if (hintTimerRef.current) {
      clearTimeout(hintTimerRef.current);
      hintTimerRef.current = null;
    }
    setHintAyahKey(null);
  }, []);

  // تنظيف المؤقت عند الإغلاق أو إلغاء التركيب
  useEffect(() => {
    if (!open) clearHint();
    return () => {
      if (hintTimerRef.current) {
        clearTimeout(hintTimerRef.current);
        hintTimerRef.current = null;
      }
    };
  }, [open, clearHint]);

  // تحميل بيانات المصحف وسطوره وخط مجمع الملك فهد عند فتح النافذة
  useEffect(() => {
    if (!open) return;
    let active = true;
    const alreadyCached = Boolean(getQuranData() && getMushafLinesData());

    async function loadAll() {
      try {
        if (!alreadyCached) setLoading(true);
        setError(null);
        await Promise.all([initQuranData(), initMushafLines()]);
        if (!active) return;
        setDataReady(true);
        setLoading(false);
      } catch (err) {
        if (!active) return;
        setError(err.message || "تعذّر تحميل واجهة المصحف");
        setLoading(false);
      }
    }
    loadAll();
    return () => {
      active = false;
    };
  }, [open]);

  // ✅ مسح حالة التأشير عند تغيير الصفحة أو إغلاق النافذة
  useEffect(() => {
    setHoveredAyah(null);
    setPressedAyah(null);
  }, [currentPage, open]);

  const quranData = useMemo(() => (dataReady ? getQuranData() : null), [dataReady]);
  const surahList = useMemo(() => (dataReady ? getSurahList() : []), [dataReady]);

  // ✅ بناء جدول الترتيب العالمي التراكمي للآيات (١ إلى ٦٢٣٦) لدقة المقارنة والعدّ عبر السور والصفحات
  const surahCumulativeStart = useMemo(() => {
    if (!quranData?.surahVersesCount) return {};
    const map = {};
    let acc = 0;
    for (let s = 1; s <= 114; s++) {
      map[s] = acc;
      acc += quranData.surahVersesCount[s] || 0;
    }
    return map;
  }, [quranData]);

  const getGlobalIndex = useCallback(
    (surah, ayah) => (surahCumulativeStart[surah] ?? 0) + (ayah || 0),
    [surahCumulativeStart]
  );

  // ✅ تهيئة الصفحة والتظليل الإرشادي المؤقت لآية البداية (١.٨ ثانية) عند فتح المصحف
  useEffect(() => {
    if (!open || !dataReady) return;

    clearHint();
    setShowJumpPanel(false);
    setSurahSearch("");

    if (initialSelection?.start && initialSelection?.end) {
      setStartSelection(initialSelection.start);
      setEndSelection(initialSelection.end);
      setCurrentPage(
        Math.max(planStartPage, Math.min(planEndPage, initialSelection.start.page || targetStartPage || 1))
      );
      return;
    }

    if (presetRange?.startPage && presetRange?.endPage) {
      const sPage = Math.max(planStartPage, Math.min(planEndPage, presetRange.startPage));
      const ePage = Math.max(sPage, Math.min(planEndPage, presetRange.endPage));
      const { first } = getPageFirstAndLastAyah(sPage);
      const { last } = getPageFirstAndLastAyah(ePage);
      if (first && last) {
        setStartSelection(first);
        setEndSelection(last);
        setCurrentPage(sPage);
        return;
      }
    }

    const startPage = Math.max(planStartPage, Math.min(planEndPage, targetStartPage || planStartPage || 1));
    setStartSelection(null);
    setEndSelection(null);
    setCurrentPage(startPage);

    const pageAyahs = getPageUniqueAyahs(startPage);
    const startAyah = pageAyahs[startVerseOffset] || pageAyahs[0] || null;
    if (startAyah) {
      setHintAyahKey(`${startAyah.surah}:${startAyah.ayah}`);
      hintTimerRef.current = setTimeout(() => {
        setHintAyahKey(null);
        hintTimerRef.current = null;
      }, 1800);
    }
  }, [open, dataReady, initialSelection, presetRange, targetStartPage, startVerseOffset, planStartPage, planEndPage, clearHint]);

  // ✅ مراقبة عرض وارتفاع صندوق السطور الفعلي لتكييف حجم الخط بدقة
  useEffect(() => {
    if (!open || !dataReady) return;
    const node = pageLinesRef.current;
    if (!node) return;

    const updateSize = () => {
      const width = node.clientWidth;
      const height = node.clientHeight;
      if (width > 0 && height > 0) {
        setLinesBoxSize((prev) =>
          Math.abs(prev.width - width) < 1 && Math.abs(prev.height - height) < 1
            ? prev
            : { width, height }
        );
      }
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(node);
    return () => observer.disconnect();
  }, [open, dataReady, showJumpPanel]);

  const pageLines = useMemo(
    () => (dataReady ? getPageLines(currentPage) : []),
    [dataReady, currentPage]
  );

  const pageInfo = quranData?.pageMap?.[currentPage] || null;
  const headerSurahName = pageInfo?.startChapter ? getCleanSurahName(pageInfo.startChapter) : "القرآن الكريم";
  const isOpeningPage = currentPage === 1 || currentPage === 2;

  // ✅ توحيد حجم الخط عبر الفاتحة وبداية البقرة والسور القصيرة والصفحات العادية بالاعتماد على قياس الصفحات القياسية (٣-٥)
  useLayoutEffect(() => {
    const container = pageLinesRef.current;
    if (!container || !linesBoxSize.width || !linesBoxSize.height || pageLines.length === 0) return;

    const fitLines = (forceRecalcRef = false) => {
      const availW = Math.max(220, container.clientWidth);
      const availH = Math.max(220, container.clientHeight);
      const minSize = 11.5;

      const rawMaxSize = Math.max(
        minSize,
        Math.min(28, availW / 12, (availH / 15) / 1.56)
      );

      const fontReadyFlag = document.fonts?.check?.('16px "QPC Hafs"') ? "1" : "0";
      const cacheKey = `${Math.round(availW)}x${Math.round(availH)}x${fontReadyFlag}`;

      let standardSize = standardFontCacheRef.current.size;
      if (forceRecalcRef || standardFontCacheRef.current.key !== cacheKey || !standardSize) {
        const probe = document.createElement("div");
        probe.dir = "rtl";
        probe.className = "mushaf-font flex flex-col px-0.5";
        probe.style.cssText = `position:fixed;top:-9999px;left:-9999px;width:${availW}px;box-sizing:border-box;visibility:hidden;pointer-events:none;z-index:-1;`;
        document.body.appendChild(probe);

        try {
          const measured = [];
          for (const refPage of REFERENCE_MUSHAF_PAGES) {
            const refLines = getPageLines(refPage);
            if (refLines && refLines.length > 0) {
              measured.push(
                measureReferencePageFitSize(probe, refLines, availH, minSize, rawMaxSize)
              );
            }
          }
          if (measured.length > 0) {
            measured.sort((a, b) => a - b);
            standardSize = measured[Math.floor(measured.length / 2)];
          } else {
            standardSize = Math.floor(rawMaxSize * 4) / 4;
          }
        } finally {
          probe.remove();
        }

        standardFontCacheRef.current = { key: cacheKey, size: standardSize };
      }

      // ✅ اعتماد الحجم القياسي الموحّد كحد أقصى وهدف أول لجميع الصفحات (الفاتحة، البقرة، السور القصيرة، والصفحات العادية)
      const maxSize = Math.max(minSize, Math.min(rawMaxSize, standardSize));
      const ayahLines = container.querySelectorAll('[data-mushaf-ayah-line="true"]');
      const allLineNodes = Array.from(container.children);
      const openingGapPx = isOpeningPage ? (window.innerWidth >= 640 ? 12 : 8) : 0;

      const fits = (candidateSize) => {
        container.style.fontSize = `${candidateSize}px`;

        // ✅ ١) منع التفاف أي سطر آيات لسطرين عبر الارتفاع الهندسي لصندوق السطر
        const maxSingleLineH = candidateSize * 2.4;
        for (const el of ayahLines) {
          if (el.getBoundingClientRect().height > maxSingleLineH) {
            return false;
          }
        }

        // ✅ ٢) التحقق من استيعاب مجموع ارتفاعات السطور كلها داخل ارتفاع الورقة
        let totalHeight = 0;
        for (const node of allLineNodes) {
          totalHeight += node.getBoundingClientRect().height;
        }
        if (isOpeningPage && allLineNodes.length > 1) {
          totalHeight += (allLineNodes.length - 1) * openingGapPx;
        }

        return totalHeight <= availH - 2;
      };

      let best = minSize;
      if (fits(maxSize)) {
        best = maxSize;
      } else {
        let low = minSize;
        let high = maxSize;
        for (let i = 0; i < 10; i++) {
          const mid = (low + high) / 2;
          if (fits(mid)) {
            best = mid;
            low = mid;
          } else {
            high = mid;
          }
        }
      }

      // ✅ تقريب آمن لأسفل بمضاعفات 0.25px لمنع أي التفاف ناتج عن كسور البكسل
      const finalSize = Math.max(minSize, Math.floor(best * 4) / 4);
      container.style.fontSize = `${finalSize}px`;
    };

    fitLines(false);
    let cancelled = false;
    const onFontsDone = () => {
      if (!cancelled) fitLines(true);
    };
    if (document.fonts?.ready) {
      document.fonts.ready.then(onFontsDone);
    }
    document.fonts?.addEventListener?.("loadingdone", onFontsDone);
    return () => {
      cancelled = true;
      document.fonts?.removeEventListener?.("loadingdone", onFontsDone);
    };
  }, [currentPage, pageLines, linesBoxSize, isOpeningPage, open]);

  // حسابات التحديد الحالي
  const startGlobalIdx = startSelection ? getGlobalIndex(startSelection.surah, startSelection.ayah) : null;
  const endGlobalIdx = endSelection ? getGlobalIndex(endSelection.surah, endSelection.ayah) : null;

  const versesCount = useMemo(() => {
    if (startGlobalIdx == null || endGlobalIdx == null || endGlobalIdx < startGlobalIdx) return 0;
    return endGlobalIdx - startGlobalIdx + 1;
  }, [startGlobalIdx, endGlobalIdx]);

  const selectionLabel = useMemo(
    () => formatSurahAyahRange(startSelection, endSelection),
    [startSelection, endSelection]
  );

  // النقر على أي كلمة/آية داخل الصفحة
  const handleAyahClick = (surah, ayah) => {
    clearHint();
    setPressedAyah(null);
    const clicked = { surah, ayah, page: currentPage };

    // بدء تحديد جديد إذا لم يبدأ أو كان هناك نطاق مكتمل مسبقاً
    if (!startSelection || (startSelection && endSelection)) {
      setStartSelection(clicked);
      setEndSelection(null);
      return;
    }

    const clickedIdx = getGlobalIndex(surah, ayah);
    if (clickedIdx >= startGlobalIdx) {
      setEndSelection(clicked);
    } else {
      // إذا اختار آية تسبق البداية، يجعلها هي نقطة البداية الجديدة
      setStartSelection(clicked);
      setEndSelection(null);
    }
  };

  // ✅ زر سريع: تحديد الصفحة الحالية كاملة بضغطة واحدة
  const handleSelectFullPage = () => {
    clearHint();
    const { first, last } = getPageFirstAndLastAyah(currentPage);
    if (!first || !last) return;
    setStartSelection(first);
    setEndSelection(last);
  };

  // ✅ زر سريع: تمديد التحديد من نقطة البداية السابقة حتى نهاية الصفحة الحالية
  const handleExtendToPageEnd = () => {
    clearHint();
    if (!startSelection) return;
    const { last } = getPageFirstAndLastAyah(currentPage);
    if (!last) return;
    const lastIdx = getGlobalIndex(last.surah, last.ayah);
    if (lastIdx >= startGlobalIdx) {
      setEndSelection(last);
    }
  };

  const handleClearSelection = () => {
    clearHint();
    setStartSelection(null);
    setEndSelection(null);
  };

  const handleConfirm = () => {
    if (!startSelection || !endSelection || versesCount <= 0) return;
    const startPage = Math.min(startSelection.page, endSelection.page);
    const endPage = Math.max(startSelection.page, endSelection.page);

    if (onConfirm) {
      onConfirm({
        type: "verses",
        startPage,
        endPage,
        startSurah: startSelection.surah,
        startAyah: startSelection.ayah,
        endSurah: endSelection.surah,
        endAyah: endSelection.ayah,
        start: startSelection,
        end: endSelection,
        versesCount,
        displayLabel: selectionLabel,
      });
    }
    if (onOpenChange) onOpenChange(false);
  };

  const goToPage = useCallback(
    (p) => {
      clearHint();
      const clamped = Math.max(planStartPage || 1, Math.min(planEndPage || 604, p));
      setCurrentPage(clamped);
    },
    [planStartPage, planEndPage, clearHint]
  );

  const handlePrevPage = useCallback(() => goToPage(currentPage - 1), [currentPage, goToPage]);
  const handleNextPage = useCallback(() => goToPage(currentPage + 1), [currentPage, goToPage]);

  // اختصارات لوحة المفاتيح على الكمبيوتر (الأسهم في اتجاه RTL)
  useEffect(() => {
    if (!open || showJumpPanel) return;
    const onKeyDown = (e) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        handleNextPage();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handlePrevPage();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, showJumpPanel, handleNextPage, handlePrevPage]);

  // ✅ السحب باللمس لتقليب الصفحات (يميناً = الصفحة التالية، يساراً = الصفحة السابقة كالمصحف الورقي)
  const handleTouchStart = (e) => {
    if (e.touches.length !== 1) return;
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleTouchMove = (e) => {
    if (!touchStartRef.current || e.touches.length !== 1) return;
    const dx = Math.abs(e.touches[0].clientX - touchStartRef.current.x);
    const dy = Math.abs(e.touches[0].clientY - touchStartRef.current.y);
    if (dx > 12 || dy > 12) {
      setPressedAyah(null);
    }
  };

  const handleTouchEnd = (e) => {
    setPressedAyah(null);
    if (!touchStartRef.current || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      if (dx > 0) {
        handleNextPage();
      } else {
        handlePrevPage();
      }
    }
  };

  // تصفية السور في لوحة القفز السريع
  const filteredSurahs = useMemo(() => {
    if (!surahSearch.trim()) return surahList;
    const q = surahSearch.trim();
    const qNorm = normalizeDigits(q);
    const qAr = normalizeArabic(q);
    return surahList.filter((s) => {
      const idStr = String(s.id);
      const idAr = toArabicNumbers(s.id);
      return (
        idStr.includes(qNorm) ||
        idAr.includes(q) ||
        normalizeArabic(s.name).includes(qAr)
      );
    });
  }, [surahSearch, surahList]);

  const handlePageJumpSubmit = (e) => {
    e.preventDefault();
    const num = parseInt(normalizeDigits(pageInput).replace(/[^0-9]/g, ""), 10);
    if (!isNaN(num) && num >= 1 && num <= 604) {
      goToPage(num);
      setPageInput("");
      setShowJumpPanel(false);
    }
  };

  const handleJuzJump = (juzNum) => {
    const boundaryPage = quranData?.juzBoundaries?.[juzNum]?.page;
    if (boundaryPage) {
      goToPage(boundaryPage);
      setShowJumpPanel(false);
    }
  };

  const canExtendToPageEnd = useMemo(() => {
    if (!startSelection || !dataReady) return false;
    const { last } = getPageFirstAndLastAyah(currentPage);
    if (!last) return false;
    const lastIdx = getGlobalIndex(last.surah, last.ayah);
    if (lastIdx < startGlobalIdx) return false;
    if (endGlobalIdx !== null && endGlobalIdx === lastIdx) return false;
    return currentPage > startSelection.page || !endSelection;
  }, [startSelection, endSelection, dataReady, currentPage, startGlobalIdx, endGlobalIdx, getGlobalIndex]);

  const activeHoverKey = hoveredAyah || pressedAyah;

  const renderClickableSegment = (seg, st, extraClass = "") => {
    const [surah, ayah, text] = seg;
    return (
      <span
        role="button"
        tabIndex={0}
        onClick={() => handleAyahClick(surah, ayah)}
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse") setHoveredAyah(st.key);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") {
            setHoveredAyah((prev) => (prev === st.key ? null : prev));
          }
        }}
        onPointerDown={(e) => {
          if (e.pointerType !== "mouse") setPressedAyah(st.key);
        }}
        onPointerUp={() => setPressedAyah(null)}
        onPointerCancel={() => setPressedAyah(null)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleAyahClick(surah, ayah);
          }
        }}
        className={`mushaf-ayah-segment cursor-pointer ${extraClass}`}
      >
        {renderFormattedAyahText(text)}
      </span>
    );
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[60] bg-background/95 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          dir="rtl"
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="fixed inset-0 z-[60] flex flex-col w-full h-[100dvh] bg-background text-foreground outline-none overflow-hidden"
        >
          <DialogPrimitive.Title className="sr-only">
            المصحف التفاعلي لاختيار الآيات
          </DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">
            تصفّح صفحات مصحف المدينة ذات الخمسة عشر سطراً وانقر لتحديد البداية والنهاية
          </DialogPrimitive.Description>

          {/* ١. الشريط العلوي المدمج (اسم السورة + الجزء + رقم الصفحة + القفز السريع + إغلاق) */}
          <header className="shrink-0 bg-card border-b border-border/60 px-2.5 sm:px-4 py-1.5 flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handlePrevPage}
                disabled={currentPage <= (planStartPage || 1)}
                aria-label="الصفحة السابقة"
                className="h-8 w-8 rounded-xl border border-input bg-background flex items-center justify-center text-foreground transition-colors duration-150 hover:border-primary hover:text-primary disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleNextPage}
                disabled={currentPage >= (planEndPage || 604)}
                aria-label="الصفحة التالية"
                className="h-8 w-8 rounded-xl border border-input bg-background flex items-center justify-center text-foreground transition-colors duration-150 hover:border-primary hover:text-primary disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>

            {/* زر فتح لوحة القفز السريع (السورة / الجزء / رقم الصفحة) */}
            <button
              type="button"
              onClick={() => setShowJumpPanel((prev) => !prev)}
              className="flex-1 min-w-0 max-w-sm h-8 px-2.5 rounded-xl border border-input bg-background flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold text-foreground transition-colors duration-150 hover:border-primary"
            >
              <span className="truncate leading-normal">{headerSurahName}</span>
              {pageInfo?.juzu ? (
                <>
                  <span className="text-muted-foreground/60 shrink-0">·</span>
                  <span className="text-muted-foreground font-medium whitespace-nowrap shrink-0">
                    ج{"\u00A0"}{toArabicNumbers(pageInfo.juzu)}
                  </span>
                </>
              ) : null}
              <span className="text-muted-foreground/60 shrink-0">·</span>
              <span className="text-primary font-bold whitespace-nowrap shrink-0">
                ص{"\u00A0"}{toArabicNumbers(currentPage)}
              </span>
              <ChevronDown className={`w-3.5 h-3.5 text-muted-foreground shrink-0 transition-transform ${showJumpPanel ? "rotate-180" : ""}`} />
            </button>

            <button
              type="button"
              onClick={() => onOpenChange && onOpenChange(false)}
              aria-label="إغلاق المصحف"
              className="h-8 w-8 rounded-xl border border-input bg-background flex items-center justify-center text-muted-foreground transition-colors duration-150 hover:border-primary hover:text-foreground shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </header>

          {/* لوحة القفز السريع (تنسدل أسفل الشريط العلوي عند الضغط على العنوان) */}
          {showJumpPanel && (
            <div className="shrink-0 bg-card border-b border-border/60 px-3 sm:px-4 py-3 shadow-md z-20">
              <div className="max-w-md mx-auto space-y-3">
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-muted/60 border border-border/50">
                  {[
                    { id: "surah", label: "السور" },
                    { id: "page", label: "رقم الصفحة" },
                    { id: "juz", label: "الأجزاء" },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setJumpTab(tab.id)}
                      className={`py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        jumpTab === tab.id
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {jumpTab === "surah" && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 h-9 px-3 rounded-xl border border-input bg-background transition-colors duration-150 hover:border-primary focus-within:border-primary">
                      <Search className="w-4 h-4 text-muted-foreground shrink-0" />
                      <input
                        type="text"
                        value={surahSearch}
                        onChange={(e) => setSurahSearch(e.target.value)}
                        placeholder="ابحث باسم السورة أو رقمها..."
                        className="w-full bg-transparent outline-none text-sm text-foreground placeholder:text-muted-foreground"
                        dir="rtl"
                      />
                    </div>
                    <div className="max-h-48 overflow-y-auto grid grid-cols-2 gap-1.5 pe-1">
                      {filteredSurahs.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => {
                            goToPage(s.startPage);
                            setShowJumpPanel(false);
                          }}
                          className="flex items-center justify-between gap-1 px-2.5 py-2 rounded-xl border border-border/50 bg-background text-xs font-medium text-foreground hover:border-primary hover:bg-primary/10 hover:text-primary transition-colors text-right"
                        >
                          <span className="truncate">{toArabicNumbers(s.id)}. {getCleanSurahName(s.id)}</span>
                          <span className="text-[10px] text-muted-foreground shrink-0">ص{"\u00A0"}{toArabicNumbers(s.startPage)}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {jumpTab === "page" && (
                  <form onSubmit={handlePageJumpSubmit} className="flex items-center gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={pageInput}
                      onChange={(e) => setPageInput(e.target.value)}
                      placeholder={`أدخل رقم الصفحة (١ - ${toArabicNumbers(604)})`}
                      className="flex-1 h-10 px-3 rounded-xl border border-input bg-background text-sm text-foreground text-center outline-none transition-colors duration-150 hover:border-primary focus-visible:border-primary"
                      dir="rtl"
                    />
                    <Button type="submit" className="h-10 rounded-xl px-5 text-sm font-semibold">
                      انتقال
                    </Button>
                  </form>
                )}

                {jumpTab === "juz" && (
                  <div className="max-h-48 overflow-y-auto grid grid-cols-5 gap-1.5 pe-1">
                    {Array.from({ length: 30 }, (_, i) => i + 1).map((j) => (
                      <button
                        key={j}
                        type="button"
                        onClick={() => handleJuzJump(j)}
                        className={`py-2 rounded-xl border text-xs font-semibold transition-colors ${
                          pageInfo?.juzu === j
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-background text-foreground border-border/60 hover:border-primary hover:text-primary"
                        }`}
                      >
                        ج{"\u00A0"}{toArabicNumbers(j)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ٢. جسم صفحة المصحف (استغلال كامل لعرض الهاتف + ورقة مصحف دافئة بلا هوامش مزدوجة) */}
          <div
            className="flex-1 min-h-0 overflow-hidden flex items-center justify-center px-1 py-1 sm:px-4 sm:py-2 touch-pan-x"
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
          >
            {loading ? (
              <div className="flex flex-col items-center justify-center gap-3 m-auto">
                <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
                <p className="text-sm text-muted-foreground">جاري تحميل صفحات المصحف...</p>
              </div>
            ) : error ? (
              <div className="flex flex-col items-center justify-center gap-3 m-auto text-center px-4">
                <p className="text-sm text-destructive font-semibold">{error}</p>
                <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange && onOpenChange(false)}>
                  إغلاق
                </Button>
              </div>
            ) : (
              <div className="mushaf-paper w-full max-w-[500px] h-full max-h-full rounded-xl sm:rounded-2xl border border-primary/20 shadow-sm flex flex-col justify-between px-2.5 py-1.5 sm:px-5 sm:py-2.5 overflow-hidden select-none">
                {/* محتوى السطور الـ ١٥ (بحجم خط موحّد مطابق للصفحات القياسية بعد الصفحة الثانية) */}
                <div
                  ref={pageLinesRef}
                  dir="rtl"
                  className={`mushaf-font flex-1 min-h-0 overflow-hidden flex flex-col w-full px-0.5 ${
                    isOpeningPage ? "justify-center gap-2 sm:gap-3" : "justify-between"
                  }`}
                >
                  {pageLines.map((line, lineIdx) => {
                    // ١) سطر عنوان السورة (ارتفاع مضبوط على سطر واحد لمنع تصغير خط صفحات السور المتعددة)
                    if (line.t === "h") {
                      const sName = getCleanSurahName(line.s);
                      return (
                        <div
                          key={`h-${lineIdx}`}
                          data-mushaf-header="true"
                          className="shrink-0 w-full h-[1.54em] flex items-center justify-center"
                        >
                          <div className="w-full max-w-[94%] h-[1.36em] px-3 rounded-xl bg-primary/10 border border-primary/30 flex items-center justify-center gap-2.5">
                            <span className="w-1.5 h-1.5 rotate-45 bg-primary/70 shrink-0" />
                            <span className="font-heading font-bold text-[0.72em] text-foreground leading-none">
                              سورة {sName}
                            </span>
                            <span className="w-1.5 h-1.5 rotate-45 bg-primary/70 shrink-0" />
                          </div>
                        </div>
                      );
                    }

                    // ٢) سطر البسملة
                    if (line.t === "b") {
                      return (
                        <div
                          key={`b-${lineIdx}`}
                          className="shrink-0 w-full text-center leading-[1.58] text-[0.94em]"
                        >
                          بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ
                        </div>
                      );
                    }

                    // ٣) سطر آيات (تظليل فوري موحّد بلا فواصل أو تقطّع بين الآيات)
                    const isCentered = line.c === 1;
                    const segments = Array.isArray(line.g) ? line.g : [];

                    const segStates = segments.map((seg) => {
                      const [surah, ayah] = seg;
                      const key = `${surah}:${ayah}`;
                      const gIdx = getGlobalIndex(surah, ayah);
                      const isStartOnly =
                        startGlobalIdx !== null &&
                        endGlobalIdx === null &&
                        gIdx === startGlobalIdx;
                      const isInRange =
                        startGlobalIdx !== null &&
                        endGlobalIdx !== null &&
                        gIdx >= startGlobalIdx &&
                        gIdx <= endGlobalIdx;
                      const isSelected = isStartOnly || isInRange;
                      const isHint = !isSelected && hintAyahKey === key;
                      const isHovered = !isSelected && !isHint && activeHoverKey === key;
                      return { key, isStartOnly, isInRange, isSelected, isHint, isHovered };
                    });

                    // ✅ إذا كان السطر بالكامل ضمن النطاق المحدد، يُظلَّل السطر ككتلة واحدة متصلة من الحافة للحافة
                    const isFullLineInRange =
                      segments.length > 0 && segStates.every((s) => s.isInRange);

                    if (isFullLineInRange) {
                      return (
                        <div
                          key={`a-${lineIdx}`}
                          data-mushaf-ayah-line="true"
                          className={`shrink-0 w-full leading-[1.58] rounded-[5px] bg-primary/20 ${
                            isCentered ? "text-center" : "mushaf-line-justify"
                          }`}
                        >
                          {segments.map((seg, segIdx) => (
                            <React.Fragment key={`${segStates[segIdx].key}:${segIdx}`}>
                              {renderClickableSegment(seg, segStates[segIdx])}
                              {segIdx < segments.length - 1 ? " " : null}
                            </React.Fragment>
                          ))}
                        </div>
                      );
                    }

                    // ✅ للسطور الجزئية: تجميع الآيات المتجاورة داخل النطاق في عنصر واحد متصل لمنع أي فجوات أو تقطّع
                    const runs = [];
                    for (let i = 0; i < segments.length; i++) {
                      const seg = segments[i];
                      const st = segStates[i];
                      if (st.isInRange) {
                        if (runs.length > 0 && runs[runs.length - 1].type === "range") {
                          runs[runs.length - 1].items.push({ seg, st, idx: i });
                        } else {
                          runs.push({ type: "range", items: [{ seg, st, idx: i }] });
                        }
                      } else {
                        runs.push({ type: "single", items: [{ seg, st, idx: i }] });
                      }
                    }

                    return (
                      <div
                        key={`a-${lineIdx}`}
                        data-mushaf-ayah-line="true"
                        className={`shrink-0 w-full leading-[1.58] ${
                          isCentered ? "text-center" : "mushaf-line-justify"
                        }`}
                      >
                        {runs.map((run, runIdx) => (
                          <React.Fragment key={`r-${runIdx}`}>
                            {run.type === "range" ? (
                              <span className="bg-primary/20 text-inherit rounded-[5px] py-[1px]">
                                {run.items.map((item, itemIdx) => (
                                  <React.Fragment key={`${item.st.key}:${item.idx}`}>
                                    {renderClickableSegment(item.seg, item.st)}
                                    {itemIdx < run.items.length - 1 ? " " : null}
                                  </React.Fragment>
                                ))}
                              </span>
                            ) : (
                              (() => {
                                const item = run.items[0];
                                let singleClass = "py-[1px]";
                                if (item.st.isStartOnly) {
                                  singleClass = "bg-primary/25 text-inherit rounded-[5px] py-[1px]";
                                } else if (item.st.isHint) {
                                  singleClass = "bg-primary/25 text-inherit rounded-[5px] py-[1px] ring-1 ring-primary/40";
                                } else if (item.st.isHovered) {
                                  singleClass = "bg-primary/10 text-inherit rounded-[5px] py-[1px]";
                                }
                                return renderClickableSegment(item.seg, item.st, singleClass);
                              })()
                            )}
                            {runIdx < runs.length - 1 ? " " : null}
                          </React.Fragment>
                        ))}
                      </div>
                    );
                  })}
                </div>

                {/* ✅ رقم الصفحة داخل زخرفة مدمجة أسفل الورقة بخط Scheherazade New الواضح */}
                <div className="shrink-0 pt-1 mt-0.5 flex items-center justify-center gap-3">
                  <span className="h-px flex-1 max-w-[68px] bg-gradient-to-l from-primary/35 to-transparent" />
                  <span className="font-serif inline-flex items-center justify-center px-3 py-0.5 rounded-full bg-primary/10 border border-primary/25 text-xs sm:text-sm font-bold leading-none text-foreground">
                    {toArabicNumbers(currentPage)}
                  </span>
                  <span className="h-px flex-1 max-w-[68px] bg-gradient-to-r from-primary/35 to-transparent" />
                </div>
              </div>
            )}
          </div>

          {/* ٣. الشريط السفلي الثابت (سطر واحد مضغوط للأزرار السريعة لا يغيّر ارتفاع المصحف أبداً) */}
          <footer className="shrink-0 bg-card border-t border-border/60 px-2.5 sm:px-4 py-2">
            <div className="max-w-[500px] mx-auto space-y-2">
              {/* شريط الأدوات السريعة في سطر واحد ثابت */}
              <div className="flex items-center justify-between gap-1.5 flex-nowrap">
                <div className="flex items-center gap-1.5 min-w-0 flex-nowrap">
                  <button
                    type="button"
                    onClick={handleSelectFullPage}
                    disabled={!dataReady}
                    className="h-7 px-2.5 rounded-xl bg-primary/10 border border-primary/25 text-primary text-[11px] sm:text-xs font-semibold flex items-center gap-1 hover:bg-primary/15 active:scale-95 transition-all disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
                    <span>تحديد الصفحة</span>
                  </button>

                  {canExtendToPageEnd && (
                    <button
                      type="button"
                      onClick={handleExtendToPageEnd}
                      className="h-7 px-2.5 rounded-xl bg-accent/10 border border-accent/25 text-accent text-[11px] sm:text-xs font-semibold flex items-center gap-1 hover:bg-accent/15 active:scale-95 transition-all whitespace-nowrap shrink-0"
                    >
                      <ArrowDownToLine className="w-3.5 h-3.5 shrink-0" />
                      <span>لنهاية الصفحة</span>
                    </button>
                  )}
                </div>

                {startSelection && (
                  <button
                    type="button"
                    onClick={handleClearSelection}
                    className="h-7 px-2 rounded-xl text-[11px] sm:text-xs font-medium text-muted-foreground hover:text-destructive hover:bg-destructive/10 flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>مسح</span>
                  </button>
                )}
              </div>

              {/* ملخص التحديد وزر التأكيد */}
              <div className="flex items-center justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  {startSelection && endSelection && versesCount > 0 ? (
                    <div className="space-y-0.5">
                      <p className="text-xs sm:text-sm font-bold text-foreground truncate leading-normal">
                        {selectionLabel}
                      </p>
                      <p className="text-[11px] text-primary font-semibold">
                        {formatQuranUnits(versesCount, Math.min(startSelection.page, endSelection.page))}
                        {" · "}
                        {formatArabicVersesCount(versesCount)}
                      </p>
                    </div>
                  ) : startSelection ? (
                    <div className="space-y-0.5">
                      <p className="text-xs font-bold text-primary truncate leading-normal">
                        البداية: {selectionLabel}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        انقر على آية النهاية (أو نفس الآية لآية واحدة)
                      </p>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <BookOpen className="w-3.5 h-3.5 text-primary shrink-0" />
                      <span className="truncate">انقر على آية البداية أو اسحب للتقليب</span>
                    </div>
                  )}
                </div>

                <Button
                  type="button"
                  onClick={handleConfirm}
                  disabled={!startSelection || !endSelection || versesCount <= 0}
                  className="h-9 sm:h-10 px-4 sm:px-5 rounded-xl text-sm font-semibold shrink-0 gap-1.5"
                >
                  <Check className="w-4 h-4 shrink-0" />
                  <span>تأكيد</span>
                </Button>
              </div>
            </div>
          </footer>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
