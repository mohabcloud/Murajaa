// src/lib/mushafLines.js
/**
 * محمّل بيانات سطور مصحف المدينة (١٥ سطراً · ٦٠٤ صفحة)
 * مصدر البيانات: QUL (qpc-v1-15-lines + qpc-hafs-word-by-word)
 */

const MUSHAF_LINES_URL = `${import.meta.env.BASE_URL}mushaf_lines.json`;

let _linesData = null;
let _loadingPromise = null;

// ✅ تحميل خط مجمع الملك فهد مسبقاً قبل عرض الصفحة لمنع تبدّل القياسات عند أول فتح للمصحف
async function preloadMushafFont() {
  if (typeof document === "undefined" || !document.fonts?.load) return;
  try {
    await document.fonts.load('16px "QPC Hafs"');
  } catch {
    // تجاهل أي تعذّر في التحميل المسبق والاعتماد على @font-face
  }
}

// ✅ تحميل كسول (Lazy) عند فتح واجهة المصحف فقط حتى لا يؤثّر على سرعة إقلاع التطبيق
export async function initMushafLines() {
  if (_linesData) {
    await preloadMushafFont();
    return _linesData;
  }
  if (_loadingPromise) return _loadingPromise;

  _loadingPromise = (async () => {
    try {
      const [response] = await Promise.all([
        fetch(MUSHAF_LINES_URL),
        preloadMushafFont(),
      ]);
      if (!response.ok) {
        throw new Error(`تعذّر تحميل ملف سطور المصحف (${response.status})`);
      }
      const parsed = await response.json();
      if (!parsed || typeof parsed !== "object" || !parsed["1"]) {
        throw new Error("هيكل ملف سطور المصحف غير صالح.");
      }
      _linesData = parsed;
      return _linesData;
    } catch (err) {
      _linesData = null;
      _loadingPromise = null;
      throw err;
    }
  })();

  return _loadingPromise;
}

export function getMushafLinesData() {
  return _linesData;
}

export function getPageLines(pageNum) {
  if (!_linesData) return [];
  return _linesData[String(pageNum)] || [];
}

// ✅ استخراج قائمة الآيات الفريدة بالترتيب داخل صفحة معينة لتحديد موضع آية البداية بدقة
export function getPageUniqueAyahs(pageNum) {
  const lines = getPageLines(pageNum);
  const ayahs = [];
  const seen = new Set();

  for (const line of lines) {
    if (line.t !== "a" || !Array.isArray(line.g)) continue;
    for (const seg of line.g) {
      const surah = seg[0];
      const ayah = seg[1];
      const key = `${surah}:${ayah}`;
      if (!seen.has(key)) {
        seen.add(key);
        ayahs.push({ surah, ayah, page: pageNum });
      }
    }
  }

  return ayahs;
}

// ✅ استخراج أول وآخر آية في صفحة معينة (لدعم التحديد السريع لصفحة كاملة أو نطاق صفحات)
export function getPageFirstAndLastAyah(pageNum) {
  const ayahs = getPageUniqueAyahs(pageNum);
  if (ayahs.length === 0) return { first: null, last: null };
  return {
    first: ayahs[0],
    last: ayahs[ayahs.length - 1],
  };
}
