# build_mushaf_lines.py
"""
يحوّل ملفات QUL (تخطيط ١٥ سطراً + كلمات KFGQPC Hafs)
إلى ملف JSON خفيف ومضغوط في: public/mushaf_lines.json
"""

import json
import os
import sqlite3
import tempfile
import zipfile
from pathlib import Path

RAW_DIR = Path("mushaf_raw")
OUTPUT_PATH = Path("public/mushaf_lines.json")


def collect_source_files(raw_dir: Path, tmp_dir: Path):
    """جمع ملفات sqlite/db/json مع فك ضغط أي ملفات zip تلقائياً."""
    files = []
    for p in sorted(raw_dir.rglob("*")):
        if not p.is_file():
            continue
        ext = p.suffix.lower()
        if ext == ".zip":
            with zipfile.ZipFile(p, "r") as zf:
                zf.extractall(tmp_dir)
        elif ext in (".sqlite", ".sqlite3", ".db", ".json"):
            files.append(p)

    for p in sorted(tmp_dir.rglob("*")):
        if p.is_file() and p.suffix.lower() in (".sqlite", ".sqlite3", ".db", ".json"):
            files.append(p)
    return files


def get_sqlite_tables(conn):
    cur = conn.execute("SELECT name FROM sqlite_master WHERE type='table'")
    return {row[0] for row in cur.fetchall()}


def get_table_columns(conn, table):
    cur = conn.execute(f"PRAGMA table_info({table})")
    return [row[1] for row in cur.fetchall()]


def load_layout_from_sqlite(path: Path):
    conn = sqlite3.connect(str(path))
    conn.row_factory = sqlite3.Row
    tables = get_sqlite_tables(conn)
    if "pages" not in tables:
        conn.close()
        return None

    cols = set(get_table_columns(conn, "pages"))
    if not {"page_number", "line_number", "line_type"}.issubset(cols):
        conn.close()
        return None

    cur = conn.execute(
        "SELECT * FROM pages ORDER BY CAST(page_number AS INTEGER), CAST(line_number AS INTEGER)"
    )
    rows = [dict(r) for r in cur.fetchall()]
    conn.close()
    return rows


def load_words_from_sqlite(path: Path):
    conn = sqlite3.connect(str(path))
    conn.row_factory = sqlite3.Row
    tables = get_sqlite_tables(conn)
    if "words" not in tables:
        conn.close()
        return None

    cols = set(get_table_columns(conn, "words"))
    id_col = "id" if "id" in cols else ("word_index" if "word_index" in cols else None)
    text_col = "text" if "text" in cols else ("text_uthmani" if "text_uthmani" in cols else None)
    surah_col = "surah" if "surah" in cols else ("sura" if "sura" in cols else None)
    ayah_col = "ayah" if "ayah" in cols else ("aya" if "aya" in cols else None)
    loc_col = "location" if "location" in cols else ("word_key" if "word_key" in cols else None)

    if not id_col or not text_col:
        conn.close()
        return None

    cur = conn.execute(f"SELECT * FROM words ORDER BY CAST({id_col} AS INTEGER)")
    words = {}
    for r in cur.fetchall():
        wid = int(r[id_col])
        text = str(r[text_col] or "").strip()
        if surah_col and ayah_col and r[surah_col] is not None and r[ayah_col] is not None:
            surah = int(r[surah_col])
            ayah = int(r[ayah_col])
        elif loc_col and r[loc_col]:
            parts = str(r[loc_col]).split(":")
            surah = int(parts[0])
            ayah = int(parts[1])
        else:
            continue
        words[wid] = (surah, ayah, text)

    conn.close()
    return words


def load_words_from_json(path: Path):
    with open(path, "r", encoding="utf-8") as f:
        data = json.load(f)

    words = {}
    items = data.values() if isinstance(data, dict) else (data if isinstance(data, list) else [])
    for item in items:
        if not isinstance(item, dict):
            continue
        wid = item.get("id") or item.get("word_index")
        text = item.get("text") or item.get("text_uthmani")
        if wid is None or text is None:
            continue
        surah = item.get("surah") or item.get("sura")
        ayah = item.get("ayah") or item.get("aya")
        if (surah is None or ayah is None) and item.get("location"):
            parts = str(item["location"]).split(":")
            surah, ayah = int(parts[0]), int(parts[1])
        if surah is None or ayah is None:
            continue
        words[int(wid)] = (int(surah), int(ayah), str(text).strip())

    return words if len(words) > 50000 else None


def to_int_or_none(val):
    if val is None or str(val).strip() == "":
        return None
    return int(val)


def main():
    if not RAW_DIR.exists():
        print(f"❌ المجلد {RAW_DIR} غير موجود. أنشئه وضع فيه ملفي QUL (التخطيط والكلمات).")
        return

    with tempfile.TemporaryDirectory() as tmp:
        sources = collect_source_files(RAW_DIR, Path(tmp))
        if not sources:
            print("❌ لم يتم العثور على أي ملفات sqlite/db/json/zip داخل mushaf_raw/")
            return

        layout_rows = None
        layout_file = None
        words_map = None
        words_file = None

        for src in sources:
            if src.suffix.lower() in (".sqlite", ".sqlite3", ".db"):
                if layout_rows is None:
                    res = load_layout_from_sqlite(src)
                    if res:
                        layout_rows = res
                        layout_file = src.name
                        continue
                if words_map is None:
                    res = load_words_from_sqlite(src)
                    if res:
                        words_map = res
                        words_file = src.name
            elif src.suffix.lower() == ".json" and words_map is None:
                res = load_words_from_json(src)
                if res:
                    words_map = res
                    words_file = src.name

        if not layout_rows:
            print("❌ لم يُعثر على قاعدة بيانات التخطيط (جدول pages).")
            return
        if not words_map:
            print("❌ لم يُعثر على ملف كلمات المصحف (جدول words).")
            return

        print(f"✅ ملف التخطيط: {layout_file} ({len(layout_rows)} سطر)")
        print(f"✅ ملف الكلمات: {words_file} ({len(words_map)} كلمة)")

        pages = {}
        seen_ayahs = set()
        missing_words = 0

        for row in layout_rows:
            p_num = str(int(row["page_number"]))
            l_type = str(row["line_type"]).strip()
            centered = 1 if int(row.get("is_centered") or 0) else 0
            pages.setdefault(p_num, [])

            if l_type == "surah_name":
                s_num = to_int_or_none(row.get("surah_number"))
                pages[p_num].append({"t": "h", "s": s_num, "c": 1})
            elif l_type == "basmallah":
                pages[p_num].append({"t": "b", "c": 1})
            elif l_type == "ayah":
                first_id = to_int_or_none(row.get("first_word_id"))
                last_id = to_int_or_none(row.get("last_word_id"))
                if first_id is None or last_id is None:
                    continue

                # تجميع الكلمات المتتالية لنفس الآية داخل السطر الواحد لتقليل الحجم وتسريع العرض
                segments = []
                for wid in range(first_id, last_id + 1):
                    w = words_map.get(wid)
                    if not w:
                        missing_words += 1
                        continue
                    s_id, a_num, w_text = w
                    seen_ayahs.add((s_id, a_num))
                    if segments and segments[-1][0] == s_id and segments[-1][1] == a_num:
                        segments[-1][2] += " " + w_text
                    else:
                        segments.append([s_id, a_num, w_text])

                pages[p_num].append({"t": "a", "c": centered, "g": segments})

        OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
        with open(OUTPUT_PATH, "w", encoding="utf-8") as f:
            json.dump(pages, f, ensure_ascii=False, separators=(",", ":"))

        size_mb = OUTPUT_PATH.stat().st_size / (1024 * 1024)
        print("--------------------------------------------------")
        print(f"🎉 تم إنشاء {OUTPUT_PATH} بنجاح ({size_mb:.2f} MB)")
        print(f"📖 عدد الصفحات: {len(pages)} (المتوقع 604)")
        print(f"📜 عدد الآيات الفريدة: {len(seen_ayahs)} (المتوقع 6236)")
        print(f"⚠️ كلمات مفقودة: {missing_words}")

        # فحص سريع لعينة صفحات
        for sample_p in ("1", "2", "50", "604"):
            lines = pages.get(sample_p, [])
            print(f"   • ص {sample_p}: {len(lines)} سطر")


if __name__ == "__main__":
    main()