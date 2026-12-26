/**
 * Authenticated Gemini API proxy client used by resident evidence analysis
 * and admin AI workflows, with explicit endpoint-configuration checks.
 */
import { supabase } from './supabase'

const DEFAULT_MODEL = 'gemini-2.5-flash'

function getBackendUrl() {
  return import.meta.env?.VITE_POWERWATCH_API_URL?.trim().replace(/\/+$/, '') || ''
}

function getModelName() {
  const raw = import.meta.env?.VITE_GEMINI_MODEL || DEFAULT_MODEL
  return raw.trim() || DEFAULT_MODEL
}

export function isAiEndpointConfigured() {
  return Boolean(getBackendUrl())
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

// All model requests use the authenticated API. Callers retain local rule fallbacks.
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
        // Use the caller's offline fallback.
      }
    }
  }
  return { ok: false, data: null, status: 503, via: 'unconfigured' }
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
