import fs from "fs";
import path from "path";

const messagesDir = path.resolve(process.cwd(), "messages");
const en = JSON.parse(fs.readFileSync(path.join(messagesDir, "en.json"), "utf8"));

function flattenKeys(obj, prefix = "") {
  const keys = [];
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      keys.push(...flattenKeys(v, full));
    } else {
      keys.push(full);
    }
  }
  return keys;
}

const enKeys = flattenKeys(en);
let hasError = false;

for (const lang of ["fr", "ar"]) {
  const filePath = path.join(messagesDir, `${lang}.json`);
  if (!fs.existsSync(filePath)) {
    console.error(`MISSING FILE: ${filePath}`);
    hasError = true;
    continue;
  }
  const data = JSON.parse(fs.readFileSync(filePath, "utf8"));
  const targetKeys = new Set(flattenKeys(data));
  const missing = enKeys.filter((k) => !targetKeys.has(k));
  const extra = [...targetKeys].filter((k) => !enKeys.includes(k));
  console.log(
    `[${lang}.json] total=${targetKeys.size}, missing=${missing.length}, extra=${extra.length}`
  );
  if (missing.length > 0) {
    console.error(`  Missing in ${lang}.json:`, missing);
    hasError = true;
  }
  if (extra.length > 0) {
    console.warn(`  Extra in ${lang}.json:`, extra);
  }
}

console.log(`[en.json] total=${enKeys.length}`);
if (hasError) process.exit(1);
console.log("ALL i18n KEYS MATCH.");
