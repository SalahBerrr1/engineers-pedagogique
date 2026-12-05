/**
 * Provider-agnostic LLM layer for the PUI Academic Assistant.
 * Supports OpenRouter (default, OpenAI-compatible) and Google Gemini (optional).
 * Selected via process.env.LLM_PROVIDER ("openrouter" | "gemini").
 */

const LLM_TIMEOUT_MS = 30000;
const DEFAULT_OPENROUTER_MODEL = "nvidia/nemotron-3.5-lightning:free";
const FALLBACK_OPENROUTER_MODELS = [
  "nvidia/nemotron-3.5-lightning:free",
  "baidu/ernie-5.5-flash-preview:free",
  "google/gemma-4-26b-a4b-it:free",
  "openrouter/free",
];
const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

export class LLMError extends Error {
  constructor(code, message, httpStatus = 503) {
    super(message);
    this.name = "LLMError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

function redactSecrets(text) {
  let safe = String(text || "");
  const secrets = [
    process.env.OPENROUTER_API_KEY,
    process.env.GEMINI_API_KEY,
  ].filter((s) => typeof s === "string" && s.trim().length >= 6);

  for (const secret of secrets) {
    safe = safe.split(secret.trim()).join("[REDACTED]");
  }
  return safe.slice(0, 400);
}

function classifyProviderError(status, rawDetail) {
  const lower = String(rawDetail || "").toLowerCase();

  if (status === 401 || status === 403) {
    return { code: "LLM_AUTH", httpStatus: 502 };
  }
  if (status === 402) {
    return { code: "LLM_CREDITS", httpStatus: 502 };
  }
  if (
    status === 404 ||
    lower.includes("no endpoints") ||
    lower.includes("tool use") ||
    lower.includes("does not support tools") ||
    lower.includes("model not found") ||
    lower.includes("not a valid model") ||
    lower.includes("invalid model")
  ) {
    return { code: "LLM_MODEL", httpStatus: 502 };
  }
  if (status === 429) {
    return { code: "LLM_QUOTA", httpStatus: 429 };
  }
  return { code: "ASSISTANT_UNAVAILABLE", httpStatus: 503 };
}

/**
 * Recursively convert Gemini uppercase JSON schema types ("OBJECT", "STRING", ...)
 * to standard OpenAI / JSON Schema lowercase types ("object", "string", ...).
 */
function toJsonSchemaParameters(schema) {
  if (!schema || typeof schema !== "object") {
    return { type: "object", properties: {} };
  }

  const out = {};
  for (const [k, v] of Object.entries(schema)) {
    if (k === "type" && typeof v === "string") {
      out[k] = v.toLowerCase();
    } else if (k === "properties" && v && typeof v === "object") {
      const props = {};
      for (const [propName, propSchema] of Object.entries(v)) {
        props[propName] = toJsonSchemaParameters(propSchema);
      }
      out.properties = props;
    } else if (k === "items" && v && typeof v === "object") {
      out.items = toJsonSchemaParameters(v);
    } else {
      out[k] = v;
    }
  }
  if (!out.type) out.type = "object";
  if (out.type === "object" && !out.properties) out.properties = {};
  return out;
}

function toOpenAITools(toolDeclarations) {
  if (!Array.isArray(toolDeclarations) || toolDeclarations.length === 0) {
    return undefined;
  }
  return toolDeclarations.map((decl) => ({
    type: "function",
    function: {
      name: decl.name,
      description: decl.description || "",
      parameters: toJsonSchemaParameters(decl.parameters),
    },
  }));
}

function safeParseToolArgs(rawArgs) {
  if (rawArgs && typeof rawArgs === "object") return rawArgs;
  if (typeof rawArgs !== "string" || !rawArgs.trim()) return {};
  try {
    const parsed = JSON.parse(rawArgs);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function callSingleOpenRouterModel({
  apiKey,
  model,
  openAiMessages,
  openAiTools,
}) {
  const payload = {
    model,
    messages: openAiMessages,
    temperature: 0.2,
    max_tokens: 1500,
    ...(openAiTools ? { tools: openAiTools, tool_choice: "auto" } : {}),
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LLM_TIMEOUT_MS);

  try {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "X-Title": "PUI Pedagogie",
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      let detail = "";
      try {
        const errJson = await res.json();
        detail = errJson?.error?.message || JSON.stringify(errJson);
      } catch {
        detail = await res.text().catch(() => "");
      }
      const safeDetail = redactSecrets(detail);
      const { code, httpStatus } = classifyProviderError(res.status, safeDetail);
      console.error(
        `[Assistant LLM] openrouter (${model}) HTTP ${res.status} (${code}): ${safeDetail}`
      );
      throw new LLMError(code, safeDetail || `HTTP ${res.status}`, httpStatus);
    }

    const data = await res.json();
    const message = data?.choices?.[0]?.message || {};
    const rawToolCalls = Array.isArray(message.tool_calls)
      ? message.tool_calls
      : [];

    const toolCalls = rawToolCalls.map((tc, idx) => ({
      id: tc.id || `call_${Date.now()}_${idx}`,
      name: String(tc?.function?.name || ""),
      args: safeParseToolArgs(tc?.function?.arguments),
    }));

    const text =
      typeof message.content === "string" ? message.content.trim() : "";

    if (!text && toolCalls.length === 0) {
      throw new LLMError(
        "ASSISTANT_UNAVAILABLE",
        `Model ${model} returned an empty response.`,
        503
      );
    }

    const rawAssistantMessage = {
      role: "assistant",
      content: message.content ?? null,
      ...(rawToolCalls.length > 0 ? { tool_calls: rawToolCalls } : {}),
    };

    return { text, toolCalls, rawAssistantMessage };
  } catch (err) {
    if (err instanceof LLMError) throw err;
    const msg =
      err?.name === "AbortError"
        ? `OpenRouter (${model}) timed out after ${LLM_TIMEOUT_MS / 1000}s.`
        : redactSecrets(err?.message || "Network error");
    console.error(`[Assistant LLM] openrouter (${model}) error: ${msg}`);
    throw new LLMError("ASSISTANT_UNAVAILABLE", msg, 503);
  } finally {
    clearTimeout(timer);
  }
}

async function callOpenRouter({ systemPrompt, messages, tools }) {
  const apiKey = (process.env.OPENROUTER_API_KEY || "").trim();
  const primaryModel = (
    process.env.OPENROUTER_MODEL || DEFAULT_OPENROUTER_MODEL
  ).trim();

  if (!apiKey) {
    console.error("[Assistant LLM] openrouter: OPENROUTER_API_KEY is missing.");
    throw new LLMError("LLM_AUTH", "Missing OpenRouter API key.", 503);
  }

  const openAiMessages = [
    { role: "system", content: systemPrompt },
    ...messages,
  ];
  const openAiTools = toOpenAITools(tools);

  const candidateModels = Array.from(
    new Set([primaryModel, ...FALLBACK_OPENROUTER_MODELS].filter(Boolean))
  );

  let lastErr = null;
  for (const model of candidateModels) {
    try {
      return await callSingleOpenRouterModel({
        apiKey,
        model,
        openAiMessages,
        openAiTools,
      });
    } catch (err) {
      lastErr = err;
      // Don't retry other models on invalid API key or exhausted credits
      if (err instanceof LLMError && (err.code === "LLM_AUTH" || err.code === "LLM_CREDITS")) {
        throw err;
      }
      console.warn(
        `[Assistant LLM] Falling back from ${model} due to ${err?.code || "ERROR"}`
      );
    }
  }

  throw (
    lastErr ||
    new LLMError("ASSISTANT_UNAVAILABLE", "All OpenRouter models failed.", 503)
  );
}

/**
 * Convert OpenAI-format messages into Gemini REST `contents` so Gemini remains
 * available via LLM_PROVIDER=gemini without changing the agent loop.
 */
function openAiMessagesToGeminiContents(messages) {
  const contents = [];
  const toolNameById = new Map();

  for (const msg of messages) {
    if (msg.role === "user") {
      contents.push({ role: "user", parts: [{ text: String(msg.content || "") }] });
    } else if (msg.role === "assistant") {
      if (msg._geminiParts) {
        contents.push({ role: "model", parts: msg._geminiParts });
      } else if (Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) {
        const parts = msg.tool_calls.map((tc) => {
          const name = String(tc?.function?.name || "");
          if (tc.id) toolNameById.set(tc.id, name);
          return {
            functionCall: {
              name,
              args: safeParseToolArgs(tc?.function?.arguments),
            },
          };
        });
        contents.push({ role: "model", parts });
      } else {
        contents.push({
          role: "model",
          parts: [{ text: String(msg.content || "") }],
        });
      }
    } else if (msg.role === "tool") {
      const name = msg.name || toolNameById.get(msg.tool_call_id) || "tool";
      let parsedResult = {};
      try {
        parsedResult = JSON.parse(msg.content || "{}");
      } catch {
        parsedResult = { text: String(msg.content || "") };
      }
      const responsePart = {
        functionResponse: {
          name,
          response: { result: parsedResult },
        },
      };
      const prev = contents[contents.length - 1];
      if (prev && prev.role === "user" && prev.parts?.[0]?.functionResponse) {
        prev.parts.push(responsePart);
      } else {
        contents.push({ role: "user", parts: [responsePart] });
      }
    }
  }

  return contents;
}

async function callGeminiProvider({ systemPrompt, messages, tools }) {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  const model = (process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();

  if (!apiKey) {
    console.error("[Assistant LLM] gemini: GEMINI_API_KEY is missing.");
    throw new LLMError("LLM_AUTH", "Missing Gemini API key.", 503);
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LLM_TIMEOUT_MS);

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: openAiMessagesToGeminiContents(messages),
        tools:
          Array.isArray(tools) && tools.length > 0
            ? [{ functionDeclarations: tools }]
            : undefined,
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 700,
        },
      }),
    });

    if (!res.ok) {
      let detail = "";
      try {
        const errJson = await res.json();
        detail = errJson?.error?.message || JSON.stringify(errJson);
      } catch {
        detail = await res.text().catch(() => "");
      }
      const safeDetail = redactSecrets(detail);
      const { code, httpStatus } = classifyProviderError(res.status, safeDetail);
      console.error(
        `[Assistant LLM] gemini HTTP ${res.status} (${code}): ${safeDetail}`
      );
      throw new LLMError(code, safeDetail || `HTTP ${res.status}`, httpStatus);
    }

    const data = await res.json();
    const parts = Array.isArray(data?.candidates?.[0]?.content?.parts)
      ? data.candidates[0].content.parts
      : [];

    const functionCalls = parts.filter((p) => Boolean(p?.functionCall));
    const toolCalls = functionCalls.map((p, idx) => ({
      id: `gemini_call_${Date.now()}_${idx}`,
      name: String(p.functionCall?.name || ""),
      args: safeParseToolArgs(p.functionCall?.args),
    }));

    const text = parts
      .filter((p) => typeof p?.text === "string")
      .map((p) => p.text)
      .join("\n")
      .trim();

    const rawAssistantMessage = {
      role: "assistant",
      content: text || null,
      _geminiParts: parts,
      ...(toolCalls.length > 0
        ? {
            tool_calls: toolCalls.map((tc) => ({
              id: tc.id,
              type: "function",
              function: { name: tc.name, arguments: JSON.stringify(tc.args) },
            })),
          }
        : {}),
    };

    return { text, toolCalls, rawAssistantMessage };
  } catch (err) {
    if (err instanceof LLMError) throw err;
    const msg =
      err?.name === "AbortError"
        ? `Gemini request timed out after ${LLM_TIMEOUT_MS / 1000}s.`
        : redactSecrets(err?.message || "Network error");
    console.error(`[Assistant LLM] gemini error: ${msg}`);
    throw new LLMError("ASSISTANT_UNAVAILABLE", msg, 503);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Single provider-agnostic entry point used by the agent loop.
 */
export async function callLLM({ systemPrompt, messages, tools }) {
  const provider = (process.env.LLM_PROVIDER || "openrouter")
    .trim()
    .toLowerCase();

  if (provider === "gemini") {
    return callGeminiProvider({ systemPrompt, messages, tools });
  }
  return callOpenRouter({ systemPrompt, messages, tools });
}
