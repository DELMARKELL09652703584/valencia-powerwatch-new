import { supabase } from './supabase'

const DEFAULT_MODEL = 'gemini-2.5-flash'

function getBackendUrl() {
  return import.meta.env?.VITE_POWERWATCH_API_URL?.trim().replace(/\/+$/, '') || ''
}

function getClientGeminiKey() {
  const rawKey = import.meta.env?.VITE_GEMINI_API_KEY || ''
  return (rawKey.includes('VITE_') ? rawKey.split('VITE_')[0] : rawKey).trim()
}

function getModelName() {
  const raw = import.meta.env?.VITE_GEMINI_MODEL || DEFAULT_MODEL
  return raw.trim() || DEFAULT_MODEL
}

/**
 * Returns true when either the secure backend AI proxy or an optional client Gemini key is present.
 */
export function isAiEndpointConfigured() {
  return Boolean(getBackendUrl() || getClientGeminiKey())
}

async function getAccessToken() {
  if (!supabase?.auth?.getSession) return ''
  try {
    const { data } = await supabase.auth.getSession()
    return data?.session?.access_token || ''
  } catch {
    return ''
  }
}

/**
 * Calls Gemini via the authenticated Express backend proxy first so production
 * deployments never expose GEMINI_API_KEY in client JS bundles, falling back to
 * an optional client key only if provided.
 */
export async function executeGeminiRequest({
  contents,
  systemInstruction,
  prompt,
  generationConfig = { responseMimeType: 'application/json', temperature: 0.2 },
  timeoutMs = 20000,
} = {}) {
  const apiUrl = getBackendUrl()
  const model = getModelName()

  if (apiUrl) {
    const token = await getAccessToken()
    if (token) {
      try {
        const response = await fetch(`${apiUrl}/api/ai/generate`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            model,
            contents,
            systemInstruction,
            prompt,
            generationConfig,
          }),
          signal: AbortSignal.timeout(timeoutMs),
        })

        if (response.ok) {
          const data = await response.json()
          return { ok: true, data, status: response.status, via: 'proxy' }
        }
        if (response.status !== 503 && response.status !== 404) {
          return { ok: false, data: null, status: response.status, via: 'proxy' }
        }
      } catch {
        // Fall through to optional client key when proxy is unreachable
      }
    }
  }

  const clientKey = getClientGeminiKey()
  if (!clientKey) {
    return { ok: false, data: null, status: 503, via: 'unconfigured' }
  }

  const requestBody = Array.isArray(contents) && contents.length > 0
    ? { contents, generationConfig }
    : {
        contents: [
          {
            role: 'user',
            parts: [
              ...(systemInstruction ? [{ text: systemInstruction }] : []),
              { text: prompt || '' },
            ],
          },
        ],
        generationConfig,
      }

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${clientKey}`
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(timeoutMs),
    })

    if (!response.ok) {
      return { ok: false, data: null, status: response.status, via: 'direct' }
    }
    const data = await response.json()
    return { ok: true, data, status: response.status, via: 'direct' }
  } catch {
    return { ok: false, data: null, status: 0, via: 'direct' }
  }
}

/**
 * Calls the grounded resident assistant backend (/api/chat), returning null when
 * offline or unconfigured so deterministic local answers respond instantaneously.
 */
export async function requestGroundedAssistantReply({
  question,
  language = 'bce',
  context = {},
  history = [],
}) {
  const apiUrl = getBackendUrl()
  if (!apiUrl || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return null
  }

  try {
    const response = await fetch(`${apiUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, language, context, history }),
      signal: AbortSignal.timeout(9000),
    })
    if (!response.ok) return null
    const data = await response.json()
    return data?.reply ? { reply: String(data.reply), source: data.source || 'ai' } : null
  } catch {
    return null
  }
}
