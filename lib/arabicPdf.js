/**
 * Pure-JS Arabic contextual reshaper + visual BiDi reorderer for pdf-lib.
 *
 * pdf-lib does not perform OpenType GSUB Arabic shaping or Unicode BiDi reordering.
 * This module converts Arabic letters to Unicode Presentation Forms-B (0xFE70-0xFEFF)
 * with Lam-Alef ligatures, then reorders RTL visual runs while preserving LTR runs
 * (Latin text, Western digits 0-9, dates, matricules, and emails).
 */

// [isolated, final, initial, medial]
const ARABIC_FORMS = {
  0x0621: [0xfe80, 0xfe80, 0xfe80, 0xfe80], // ء
  0x0622: [0xfe81, 0xfe82, null, null], // آ
  0x0623: [0xfe83, 0xfe84, null, null], // أ
  0x0624: [0xfe85, 0xfe86, null, null], // ؤ
  0x0625: [0xfe87, 0xfe88, null, null], // إ
  0x0626: [0xfe89, 0xfe8a, 0xfe8b, 0xfe8c], // ئ
  0x0627: [0xfe8d, 0xfe8e, null, null], // ا
  0x0628: [0xfe8f, 0xfe90, 0xfe91, 0xfe92], // ب
  0x0629: [0xfe93, 0xfe94, null, null], // ة
  0x062a: [0xfe95, 0xfe96, 0xfe97, 0xfe98], // ت
  0x062b: [0xfe99, 0xfe9a, 0xfe9b, 0xfe9c], // ث
  0x062c: [0xfe9d, 0xfe9e, 0xfe9f, 0xfea0], // ج
  0x062d: [0xfea1, 0xfea2, 0xfea3, 0xfea4], // ح
  0x062e: [0xfea5, 0xfea6, 0xfea7, 0xfea8], // خ
  0x062f: [0xfea9, 0xfeaa, null, null], // د
  0x0630: [0xfeab, 0xfeac, null, null], // ذ
  0x0631: [0xfead, 0xfeae, null, null], // ر
  0x0632: [0xfeaf, 0xfeb0, null, null], // ز
  0x0633: [0xfeb1, 0xfeb2, 0xfeb3, 0xfeb4], // س
  0x0634: [0xfeb5, 0xfeb6, 0xfeb7, 0xfeb8], // ش
  0x0635: [0xfeb9, 0xfeba, 0xfebb, 0xfebc], // ص
  0x0636: [0xfebd, 0xfebe, 0xfebf, 0xfec0], // ض
  0x0637: [0xfec1, 0xfec2, 0xfec3, 0xfec4], // ط
  0x0638: [0xfec5, 0xfec6, 0xfec7, 0xfec8], // ظ
  0x0639: [0xfec9, 0xfeca, 0xfecb, 0xfecc], // ع
  0x063a: [0xfecd, 0xfece, 0xfecf, 0xfed0], // غ
  0x0640: [0x0640, 0x0640, 0x0640, 0x0640], // ـ tatweel
  0x0641: [0xfed1, 0xfed2, 0xfed3, 0xfed4], // ف
  0x0642: [0xfed5, 0xfed6, 0xfed7, 0xfed8], // ق
  0x0643: [0xfed9, 0xfeda, 0xfedb, 0xfedc], // ك
  0x0644: [0xfedd, 0xfede, 0xfedf, 0xfee0], // ل
  0x0645: [0xfee1, 0xfee2, 0xfee3, 0xfee4], // م
  0x0646: [0xfee5, 0xfee6, 0xfee7, 0xfee8], // ن
  0x0647: [0xfee9, 0xfeea, 0xfeeb, 0xfeec], // ه
  0x0648: [0xfeed, 0xfeee, null, null], // و
  0x0649: [0xfeef, 0xfef0, null, null], // ى
  0x064a: [0xfef1, 0xfef2, 0xfef3, 0xfef4], // ي
};

// Lam (0x0644) + Alef variants -> [isolated, final]
const LAM_ALEF = {
  0x0622: [0xfef5, 0xfef6], // لآ
  0x0623: [0xfef7, 0xfef8], // لأ
  0x0625: [0xfef9, 0xfefa], // لإ
  0x0627: [0xfefb, 0xfefc], // لا
};

const MIRROR_BRACKETS = {
  "(": ")",
  ")": "(",
  "[": "]",
  "]": "[",
  "{": "}",
  "}": "{",
  "«": "»",
  "»": "«",
};

function isDiacritic(code) {
  return (code >= 0x064b && code <= 0x065f) || code === 0x0670;
}

function connectsLeft(code) {
  const form = ARABIC_FORMS[code];
  return Boolean(form && form[2] !== null);
}

function connectsRight(code) {
  const form = ARABIC_FORMS[code];
  return Boolean(form && form[1] !== null);
}

export function hasArabic(text) {
  return /[\u0600-\u06FF\uFE70-\uFEFF]/.test(String(text || ""));
}

/**
 * Reshape Arabic letters into contextual Presentation Forms-B.
 */
export function reshapeArabic(input) {
  const str = String(input ?? "");
  const chars = [...str].filter((ch) => !isDiacritic(ch.charCodeAt(0)));
  const out = [];

  for (let i = 0; i < chars.length; i += 1) {
    const code = chars[i].charCodeAt(0);
    if (!ARABIC_FORMS[code]) {
      out.push(chars[i]);
      continue;
    }

    const prevCode = i > 0 ? chars[i - 1].charCodeAt(0) : null;
    const prevConnects = prevCode !== null && connectsLeft(prevCode);

    // Handle Lam-Alef ligature
    if (code === 0x0644 && i + 1 < chars.length) {
      const nextCode = chars[i + 1].charCodeAt(0);
      if (LAM_ALEF[nextCode]) {
        const lig = LAM_ALEF[nextCode][prevConnects ? 1 : 0];
        out.push(String.fromCharCode(lig));
        i += 1;
        continue;
      }
    }

    const nextCode = i + 1 < chars.length ? chars[i + 1].charCodeAt(0) : null;
    const nextConnects = nextCode !== null && connectsRight(nextCode);

    const form = ARABIC_FORMS[code];
    let shaped;
    if (prevConnects && nextConnects && form[3] !== null) {
      shaped = form[3]; // medial
    } else if (prevConnects && form[1] !== null) {
      shaped = form[1]; // final
    } else if (nextConnects && form[2] !== null) {
      shaped = form[2]; // initial
    } else {
      shaped = form[0]; // isolated
    }
    out.push(String.fromCharCode(shaped));
  }

  return out.join("");
}

/**
 * Convert logical Arabic/mixed text into visual LTR-ordered string for pdf-lib drawText().
 * Reverses RTL runs and swaps bracket glyphs while keeping Latin/digit runs in LTR order.
 */
export function prepareArabicForPdf(input) {
  const str = String(input ?? "");
  if (!hasArabic(str)) return str;

  const reshaped = reshapeArabic(str);

  // Split into tokens: LTR runs (Latin/digits/common technical chars) vs RTL/Arabic runs
  const tokenRe = /([A-Za-z0-9@._/:+-]+(?:\s+[A-Za-z0-9@._/:+-]+)*)|([^A-Za-z0-9@._/:+-]+)/g;
  const tokens = [];
  let match;
  while ((match = tokenRe.exec(reshaped)) !== null) {
    if (match[1]) {
      tokens.push({ dir: "ltr", text: match[1] });
    } else if (match[2]) {
      const reversed = [...match[2]]
        .reverse()
        .map((ch) => MIRROR_BRACKETS[ch] || ch)
        .join("");
      tokens.push({ dir: "rtl", text: reversed });
    }
  }

  return tokens
    .reverse()
    .map((t) => t.text)
    .join("");
}
