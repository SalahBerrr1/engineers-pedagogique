import fs from "node:fs";
import path from "node:path";

const DOCS_DIR = path.join(process.cwd(), "docs", "university");

const STOPWORDS = new Set([
  // French stopwords
  "le", "la", "les", "un", "une", "des", "du", "de", "d", "l", "et", "ou", "a",
  "au", "aux", "en", "dans", "par", "pour", "sur", "avec", "sans", "sous", "ce",
  "cet", "cette", "ces", "mon", "ma", "mes", "ton", "ta", "tes", "son", "sa",
  "ses", "notre", "nos", "votre", "vos", "leur", "leurs", "je", "tu", "il",
  "elle", "nous", "vous", "ils", "elles", "on", "qui", "que", "quoi", "dont",
  "est", "sont", "etre", "avoir", "ai", "as", "ont", "fait", "faire", "comment",
  "quand", "quel", "quelle", "quels", "quelles", "combien", "si", "ne", "pas",
  "plus", "moins", "tout", "tous", "toute", "toutes", "se", "sa", "mais",
  // English stopwords
  "the", "a", "an", "and", "or", "in", "on", "at", "to", "for", "of", "with",
  "by", "from", "is", "are", "was", "were", "be", "have", "has", "do", "does",
  "my", "your", "our", "their", "what", "when", "where", "how", "who", "which",
  "can", "could", "should", "would", "about", "this", "that", "these", "those",
]);

function normalizeText(str) {
  return String(str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(str) {
  const norm = normalizeText(str);
  if (!norm) return [];
  return norm
    .split(" ")
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

let cachedChunks = null;

function loadChunks() {
  if (cachedChunks) return cachedChunks;

  const chunks = [];
  if (!fs.existsSync(DOCS_DIR)) {
    cachedChunks = chunks;
    return chunks;
  }

  const files = fs
    .readdirSync(DOCS_DIR)
    .filter((f) => f.endsWith(".md") || f.endsWith(".txt"))
    .sort();

  for (const file of files) {
    const fullPath = path.join(DOCS_DIR, file);
    const content = fs.readFileSync(fullPath, "utf8");
    const lines = content.split(/\r?\n/);

    let docTitle = file.replace(/\.(md|txt)$/i, "");
    let currentSection = "Général";
    let buffer = [];

    const flush = () => {
      const text = buffer.join("\n").trim();
      if (text.length > 0) {
        const searchTokens = new Set(
          tokenize(`${docTitle} ${currentSection} ${text}`)
        );
        chunks.push({
          title: docTitle,
          section: currentSection,
          text,
          _tokens: searchTokens,
          _normTitleSection: normalizeText(`${docTitle} ${currentSection}`),
        });
      }
      buffer = [];
    };

    for (const line of lines) {
      if (line.startsWith("# ")) {
        docTitle = line.slice(2).trim();
      } else if (line.startsWith("## ")) {
        flush();
        currentSection = line.slice(3).trim();
      } else if (!line.startsWith("> ")) {
        buffer.push(line);
      }
    }
    flush();
  }

  cachedChunks = chunks;
  return chunks;
}

/**
 * Search university documents by keyword overlap (accent-insensitive, stopwords removed).
 * Returns top `limit` (default 3) chunks with { title, section, text }, or [] if nothing matches.
 */
export function searchUniversityDocs(query, limit = 3) {
  const queryTokens = tokenize(query);
  if (queryTokens.length === 0) return [];

  const chunks = loadChunks();
  const scored = [];

  for (const chunk of chunks) {
    let score = 0;
    for (const qt of queryTokens) {
      if (chunk._tokens.has(qt)) {
        score += 2;
      } else {
        // Prefix match for simple French plurals/conjugations (e.g. absence/absences, justifier/justification)
        for (const ct of chunk._tokens) {
          if (qt.length >= 4 && ct.length >= 4 && (ct.startsWith(qt.slice(0, 5)) || qt.startsWith(ct.slice(0, 5)))) {
            score += 1;
            break;
          }
        }
      }
      if (chunk._normTitleSection.includes(qt)) {
        score += 1.5;
      }
    }

    if (score >= 2) {
      scored.push({
        score,
        title: chunk.title,
        section: chunk.section,
        text: chunk.text,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map(({ title, section, text }) => ({
    title,
    section,
    text,
  }));
}
