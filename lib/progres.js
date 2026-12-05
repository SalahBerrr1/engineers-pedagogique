/**
 * Server-only helper for communicating with the PROGRES National System mock container.
 * Uses process.env.PROGRES_MOCK_URL (e.g. http://progres_mock:8001 inside Docker)
 * with a strict 5-second AbortController timeout.
 */

const PROGRES_TIMEOUT_MS = 5000;

export class ProgresUnavailableError extends Error {
  constructor(message = "PROGRES service is unavailable or timed out.") {
    super(message);
    this.name = "ProgresUnavailableError";
    this.code = "PROGRES_UNAVAILABLE";
  }
}

export function getProgresBaseUrl() {
  const url = (process.env.PROGRES_MOCK_URL || "").trim().replace(/\/+$/, "");
  if (!url) {
    throw new ProgresUnavailableError(
      "PROGRES_MOCK_URL environment variable is not configured."
    );
  }
  return url;
}

/**
 * Map N1's English department name (e.g. "Computer Science") to PROGRES French
 * department naming ("Informatique") when querying the national system.
 */
export function mapDepartmentToProgres(deptName) {
  const normalized = String(deptName || "").trim().toLowerCase();
  if (
    !normalized ||
    normalized === "computer science" ||
    normalized === "cs" ||
    normalized === "informatique"
  ) {
    return "Informatique";
  }
  return String(deptName).trim();
}

/**
 * Perform a server-side fetch to the PROGRES mock API with a 5-second timeout.
 * Returns { status, ok, data }.
 * Throws ProgresUnavailableError on network failure, DNS error, timeout, or 5xx.
 */
export async function fetchProgres(path, options = {}) {
  const baseUrl = getProgresBaseUrl();
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${baseUrl}${normalizedPath}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PROGRES_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(options.headers || {}),
      },
      cache: "no-store",
    });

    if (res.status >= 500) {
      throw new ProgresUnavailableError(
        `PROGRES responded with HTTP ${res.status}.`
      );
    }

    let data = null;
    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      data = await res.json();
    } else {
      data = await res.text();
    }

    return { status: res.status, ok: res.ok, data };
  } catch (err) {
    if (err instanceof ProgresUnavailableError) {
      throw err;
    }
    if (err?.name === "AbortError") {
      throw new ProgresUnavailableError(
        "PROGRES request timed out after 5 seconds."
      );
    }
    throw new ProgresUnavailableError(
      err?.message || "Failed to reach PROGRES service."
    );
  } finally {
    clearTimeout(timeout);
  }
}
