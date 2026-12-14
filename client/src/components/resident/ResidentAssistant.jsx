import {
  AlertTriangle,
  Bot,
  CalendarDays,
  CheckCircle2,
  Clock,
  MapPin,
  Megaphone,
  MessageCircle,
  Mic,
  MicOff,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useOfflineQueue } from '../../hooks/useOfflineQueue'
import { useLanguage } from '../../lib/i18n'
import {
  getResidentAssistantAnswer,
  loadGroundedResidentContext,
} from '../../lib/residentAssistant'
import { summarizeActiveOutages } from '../../lib/residentAssistantRules'

const QUICK_PROMPTS = {
  bce: [
    'Naa bay brownout karon?',
    'Status sa akong report',
    'Nag-spark ang poste sa Poblacion',
    'Naa bay scheduled outage?',
    'Unsaon pag-report offline?',
  ],
  fil: [
    'May brownout ba ngayon?',
    'Status ng aking report',
    'Nag-spark ang poste sa Poblacion',
    'May scheduled outage ba?',
    'Paano mag-report offline?',
  ],
  en: [
    'Any active brownouts?',
    'Status of my report',
    'Sparking pole in Poblacion',
    'Upcoming scheduled outages?',
    'How to report offline?',
  ],
}

const WELCOME_COPY = {
  bce: 'Kumusta! Ako ang PowerWatch Assistant. Makatabang ko check sa active brownouts sa tanang 31 barangays, track sa 5-stage report status, safety tips, ug pag-andam og pre-filled outage report bisag offline.',
  fil: 'Kumusta! Ako ang PowerWatch Assistant. Makakatulong ako mag-check ng brownout sa 31 barangays, status ng report, safety tips, at mabilis na pag-pre-fill ng ulat kahit offline.',
  en: 'Hi! I am the PowerWatch Assistant. I can check live outages across all 31 barangays, track your 5-stage report status, share safety guidance, and pre-fill outage reports—even offline.',
}

const STAGE_STEPS = ['Submitted', 'Verified', 'Dispatched', 'Arrived', 'Resolved']

const LANG_OPTIONS = [
  { code: 'bce', short: 'BCE', name: 'Bisaya' },
  { code: 'fil', short: 'FIL', name: 'Filipino' },
  { code: 'en', short: 'EN', name: 'English' },
]

const SPEECH_LOCALE = {
  bce: 'ceb-PH',
  fil: 'fil-PH',
  en: 'en-PH',
}

let messageSeq = 0
function createMessageId(prefix) {
  messageSeq += 1
  return `${prefix}-${messageSeq}`
}

function makeWelcomeMessage() {
  return {
    id: 'welcome',
    role: 'assistant',
    isWelcome: true,
    links: [],
    followUps: [],
    card: null,
  }
}

function getStorageKey(mode) {
  return `pw:assistant-history:v1:${mode}`
}

function readStoredHistory(mode) {
  try {
    const raw = sessionStorage.getItem(getStorageKey(mode))
    if (!raw) return [makeWelcomeMessage()]
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed) || parsed.length === 0) return [makeWelcomeMessage()]
    return parsed.slice(-24)
  } catch {
    return [makeWelcomeMessage()]
  }
}

function writeStoredHistory(mode, list) {
  try {
    sessionStorage.setItem(getStorageKey(mode), JSON.stringify(list.slice(-24)))
  } catch {
    // Ignore storage limits in private mode
  }
}

function supportsSpeechRecognition() {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition)
  )
}

function AssistantMessageCard({ card, t, onNavigate }) {
  if (!card) return null

  if (card.type === 'safety_alert') {
    return (
      <div className="mt-2.5 rounded-xl border border-rose-200 bg-rose-50/90 p-2.5 text-[11px] text-rose-950">
        <div className="flex items-center gap-1.5 font-extrabold text-rose-800">
          <ShieldAlert className="size-3.5 shrink-0 text-rose-600" aria-hidden="true" />
          <span className="truncate">{card.title}</span>
        </div>
        {Array.isArray(card.checklist) && card.checklist.length > 0 && (
          <ul className="mt-1.5 space-y-1 text-[11px] leading-snug text-rose-900">
            {card.checklist.map((step) => (
              <li key={step} className="flex items-start gap-1.5">
                <span className="mt-1 size-1 shrink-0 rounded-full bg-rose-500" />
                <span>{step}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    )
  }

  if (card.type === 'report_tracker') {
    const currentStep = Math.min(5, Math.max(1, Number(card.progress) || 1))
    const isRejected = card.tone === 'rejected'
    return (
      <div className="mt-2.5 rounded-xl border border-brand-line bg-brand-paper/80 p-2.5 text-[11px] text-brand-ink">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono font-extrabold text-brand-navy">{card.id}</span>
          <span className="rounded-full bg-brand-tint px-2 py-0.5 text-[10px] font-bold text-brand-blue">
            {t(card.status)}
          </span>
        </div>
        <p className="mt-0.5 truncate text-[11px] font-semibold text-brand-muted">
          Brgy. {card.barangay} · {card.outageType}
        </p>

        {!isRejected && (
          <div className="mt-2">
            <div className="grid grid-cols-5 gap-1">
              {STAGE_STEPS.map((label, idx) => {
                const done = idx + 1 <= currentStep
                return (
                  <div key={label} className="flex flex-col items-center gap-1">
                    <span
                      className={`h-1.5 w-full rounded-full ${
                        done ? 'bg-brand-blue' : 'bg-slate-200'
                      }`}
                    />
                    <span
                      className={`text-[9px] font-semibold ${
                        idx + 1 === currentStep ? 'text-brand-navy' : 'text-brand-muted'
                      }`}
                    >
                      {t(label)}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {(card.restorationEta || card.isOfflinePending || card.staffRemarks) && (
          <div className="mt-2 space-y-1 border-t border-brand-line/70 pt-1.5 text-[10px] text-brand-muted">
            {card.isOfflinePending && (
              <p className="flex items-center gap-1 font-bold text-amber-700">
                <Clock className="size-3 shrink-0" aria-hidden="true" />
                <span>{t('Pending sync · Auto-retry')}</span>
              </p>
            )}
            {card.restorationEta && (
              <p className="font-semibold text-brand-navy">
                ETA: {card.restorationEta}
              </p>
            )}
            {card.staffRemarks && <p className="line-clamp-2">{card.staffRemarks}</p>}
          </div>
        )}
      </div>
    )
  }

  if (card.type === 'triage_action') {
    return (
      <div className="mt-2.5 rounded-xl border border-amber-200 bg-amber-50/75 p-2.5 text-[11px] text-brand-ink">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 font-extrabold text-brand-navy">
            <AlertTriangle className="size-3.5 text-amber-600" aria-hidden="true" />
            <span>{card.typeLabel}</span>
          </span>
          {card.barangay && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-brand-navy">
              <MapPin className="size-2.5 text-brand-blue" aria-hidden="true" />
              {card.barangay}
            </span>
          )}
        </div>
        {card.existingCount > 0 && (
          <p className="mt-1 text-[10px] font-semibold text-amber-900">
            {card.existingCount} active report(s) already tracked in this barangay.
          </p>
        )}
        <a
          href={card.prefillHref}
          onClick={onNavigate}
          className="pw-interactive mt-2 inline-flex w-full items-center justify-center rounded-lg bg-brand-navy px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-brand-blue no-underline"
        >
          {card.barangay
            ? `${t('Quick-fill')}: ${card.typeLabel} (${card.barangay})`
            : `${t('Quick-fill')}: ${card.typeLabel}`}
        </a>
      </div>
    )
  }

  if (card.type === 'outages_summary' && Array.isArray(card.items)) {
    return (
      <div className="mt-2.5 space-y-1.5 rounded-xl border border-brand-line bg-brand-paper/80 p-2.5 text-[11px]">
        <p className="text-[10px] font-bold uppercase tracking-wider text-brand-muted">
          {card.scope}
        </p>
        {card.items.map((item, idx) => (
          <div
            key={`${item.barangay}-${idx}`}
            className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 border border-brand-line/70"
          >
            <div className="min-w-0">
              <p className="truncate font-bold text-brand-navy">Brgy. {item.barangay}</p>
              <p className="truncate text-[10px] text-brand-muted">{item.outageType}</p>
            </div>
            <span className="shrink-0 rounded-full bg-brand-tint px-2 py-0.5 text-[10px] font-bold text-brand-blue">
              {t(item.status)}
            </span>
          </div>
        ))}
      </div>
    )
  }

  if (card.type === 'schedule_preview' && Array.isArray(card.items)) {
    return (
      <div className="mt-2.5 space-y-1.5 rounded-xl border border-brand-line bg-brand-paper/80 p-2.5 text-[11px]">
        {card.items.map((item, idx) => (
          <div
            key={`${item.title}-${idx}`}
            className="flex items-start gap-2 rounded-lg bg-white px-2.5 py-1.5 border border-brand-line/70"
          >
            <CalendarDays className="mt-0.5 size-3.5 shrink-0 text-brand-blue" aria-hidden="true" />
            <div className="min-w-0">
              <p className="truncate font-bold text-brand-navy">{item.title}</p>
              <p className="truncate text-[10px] text-brand-muted">
                Brgy. {item.barangay} · {item.dateLabel} · {item.timeLabel}
              </p>
            </div>
          </div>
        ))}
      </div>
    )
  }

  if (card.type === 'advisory_preview') {
    return (
      <div className="mt-2.5 rounded-xl border border-brand-line bg-brand-paper/80 p-2.5 text-[11px]">
        <div className="flex items-center gap-1.5 font-extrabold text-brand-navy">
          <Megaphone className="size-3.5 shrink-0 text-brand-blue" aria-hidden="true" />
          <span className="truncate">{card.title}</span>
        </div>
        <p className="mt-1 line-clamp-3 text-[10px] leading-relaxed text-brand-muted">
          {card.barangay ? `Brgy. ${card.barangay} — ` : ''}
          {card.excerpt}
        </p>
      </div>
    )
  }

  if (card.type === 'tips_card') {
    return (
      <div className="mt-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 text-[11px] text-emerald-950">
        <div className="flex items-center gap-1.5 font-extrabold text-emerald-900">
          <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
          <span>{card.title}</span>
        </div>
        {Array.isArray(card.bullets) && (
          <ul className="mt-1.5 space-y-1 text-[10px] leading-snug text-emerald-900">
            {card.bullets.map((line) => (
              <li key={line}>• {line}</li>
            ))}
          </ul>
        )}
      </div>
    )
  }

  return null
}

export function ResidentAssistant({
  isPublic = false,
  homeBarangay = '',
  mode = 'portal', // 'portal' | 'landing'
}) {
  const { language, setLanguage, t } = useLanguage()
  const { isOnline } = useOfflineQueue()
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isListening, setIsListening] = useState(false)
  const [contextData, setContextData] = useState(null)
  const [messages, setMessages] = useState(() => readStoredHistory(mode))

  const scrollRef = useRef(null)
  const recognitionRef = useRef(null)
  const speechAvailable = supportsSpeechRecognition()

  useEffect(() => {
    writeStoredHistory(mode, messages)
  }, [mode, messages])

  const refreshContext = useCallback(async () => {
    setIsRefreshing(true)
    try {
      const fresh = await loadGroundedResidentContext({ isPublic, homeBarangay })
      setContextData(fresh)
      return fresh
    } finally {
      setIsRefreshing(false)
    }
  }, [isPublic, homeBarangay])

  useEffect(() => {
    if (!open || contextData) return undefined
    let active = true
    loadGroundedResidentContext({ isPublic, homeBarangay })
      .then((data) => {
        if (active) setContextData(data)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [open, contextData, isPublic, homeBarangay])

  useEffect(() => {
    if (!open) return undefined
    const handleKey = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open])

  useEffect(() => () => {
    recognitionRef.current?.stop?.()
  }, [])

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages, isSending, open])

  const toggleVoiceInput = () => {
    if (!speechAvailable) return
    if (isListening) {
      recognitionRef.current?.stop?.()
      setIsListening(false)
      return
    }

    const SpeechCtor = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechCtor) return

    const recognition = new SpeechCtor()
    recognition.lang = SPEECH_LOCALE[language] || 'ceb-PH'
    recognition.interimResults = false
    recognition.maxAlternatives = 1

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || ''
      if (transcript.trim()) {
        setInput((prev) => (prev ? `${prev.trim()} ${transcript.trim()}` : transcript.trim()))
      }
      setIsListening(false)
    }
    recognition.onerror = () => setIsListening(false)
    recognition.onend = () => setIsListening(false)

    recognitionRef.current = recognition
    setIsListening(true)
    recognition.start()
  }

  const sendQuestion = async (rawText) => {
    const clean = String(rawText || '').trim()
    if (!clean || isSending) return

    const historySnapshot = messages
      .filter((item) => !item.isWelcome && item.text)
      .slice(-6)
      .map((item) => ({ role: item.role, text: item.text }))

    const userMsg = { id: createMessageId('u'), role: 'user', text: clean }
    setMessages((prev) => [...prev, userMsg])
    setInput('')
    setIsSending(true)

    try {
      const freshContext =
        contextData ?? (await loadGroundedResidentContext({ isPublic, homeBarangay }))
      if (!contextData) setContextData(freshContext)

      const answer = await getResidentAssistantAnswer({
        question: clean,
        language,
        context: freshContext,
        history: historySnapshot,
      })

      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId('a'),
          role: 'assistant',
          text: answer.text,
          card: answer.card || null,
          links: answer.links || [],
          followUps: answer.followUps || [],
          source: answer.source,
        },
      ])
    } finally {
      setIsSending(false)
    }
  }

  const handleClearChat = () => {
    const reset = [makeWelcomeMessage()]
    setMessages(reset)
    writeStoredHistory(mode, reset)
  }

  const launcherPos =
    mode === 'landing'
      ? 'bottom-5 right-5'
      : 'bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] right-3 sm:right-5 md:bottom-6'

  const panelPos =
    mode === 'landing'
      ? 'bottom-20 right-3 left-3 sm:left-auto sm:right-5'
      : 'bottom-[calc(8.75rem+env(safe-area-inset-bottom,0px))] right-2.5 left-2.5 sm:left-auto sm:right-5 md:bottom-22'

  const quickChips = QUICK_PROMPTS[language] || QUICK_PROMPTS.bce
  const activeOutageCount = contextData ? summarizeActiveOutages(contextData.outages).length : null
  const pendingCount = contextData?.pendingOfflineCount || 0

  return (
    <>
      {open && (
        <div
          aria-hidden="true"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-[518] bg-brand-navy/25 backdrop-blur-[1px] sm:hidden"
        />
      )}

      {open && (
        <section
          role="dialog"
          aria-modal="false"
          aria-label={t('PowerWatch Assistant')}
          className={`pw-modal-panel fixed ${panelPos} z-[520] flex max-h-[min(76dvh,35rem)] w-auto flex-col overflow-hidden rounded-3xl border border-brand-line bg-white shadow-[0_22px_60px_rgba(20,38,92,0.26)] sm:w-[400px]`}
        >
          <header className="flex items-center justify-between gap-2 bg-gradient-to-r from-brand-navy to-brand-blue px-3.5 py-2.5 text-white">
            <div className="flex min-w-0 items-center gap-2">
              <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-brand-yellow text-brand-navy shadow-2xs">
                <Bot className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="truncate text-[11px] font-extrabold tracking-tight text-white sm:text-xs">
                  {t('PowerWatch Assistant')}
                </h2>
                <p className="flex items-center gap-1 truncate text-[10px] font-medium text-blue-100">
                  {isOnline ? (
                    <>
                      <Sparkles className="size-2.5 shrink-0 text-brand-yellow" aria-hidden="true" />
                      <span className="truncate">{t('Live · 31 barangays')}</span>
                    </>
                  ) : (
                    <>
                      <WifiOff className="size-2.5 shrink-0 text-brand-yellow" aria-hidden="true" />
                      <span className="truncate">{t('Offline cached answers')}</span>
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <div className="flex items-center rounded-full bg-white/15 p-0.5">
                {LANG_OPTIONS.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    title={item.name}
                    onClick={() => setLanguage(item.code)}
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold transition-colors cursor-pointer ${
                      language === item.code
                        ? 'bg-brand-yellow text-brand-navy'
                        : 'text-white/85 hover:text-white'
                    }`}
                  >
                    {item.short}
                  </button>
                ))}
              </div>
              {messages.length > 1 && (
                <button
                  type="button"
                  onClick={handleClearChat}
                  aria-label={t('Clear conversation')}
                  title={t('Clear conversation')}
                  className="pw-interactive grid size-7 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
                >
                  <Trash2 className="size-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t('Close assistant')}
                className="pw-interactive grid size-7 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
              >
                <X className="size-3.5" />
              </button>
            </div>
          </header>

          {/* Compact telemetry & refresh strip */}
          <div className="flex items-center justify-between gap-2 border-b border-brand-line bg-brand-paper px-3.5 py-1.5 text-[10px] font-semibold text-brand-muted">
            <div className="flex min-w-0 items-center gap-1.5 truncate">
              <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-brand-navy border border-brand-line">
                <MapPin className="size-2.5 text-brand-blue" aria-hidden="true" />
                <span className="truncate max-w-[95px]">
                  {homeBarangay || t('Valencia City')}
                </span>
              </span>
              {activeOutageCount !== null && (
                <span className="rounded-full bg-white px-2 py-0.5 border border-brand-line text-brand-ink">
                  {t('Active')}: {activeOutageCount}
                </span>
              )}
              {pendingCount > 0 && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-900">
                  {t('Pending')}: {pendingCount}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={refreshContext}
              disabled={isRefreshing || !isOnline}
              title={t('Refresh live outage data')}
              aria-label={t('Refresh live outage data')}
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-brand-blue hover:bg-white disabled:opacity-45 cursor-pointer"
            >
              <RefreshCw className={`size-2.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>{t('Sync')}</span>
            </button>
          </div>

          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-brand-paper/60 p-3.5">
            {messages.map((msg, index) => {
              const isLast = index === messages.length - 1
              const msgFollowUps = isLast && msg.role === 'assistant' ? msg.followUps : []
              const footerLinks = Array.isArray(msg.links)
                ? msg.links.filter((link) => link.href !== msg.card?.prefillHref)
                : []
              return (
                <div
                  key={msg.id}
                  className={`pw-fade-up flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-2xs ${
                      msg.role === 'user'
                        ? 'rounded-br-sm bg-brand-blue font-medium text-white'
                        : 'rounded-bl-sm border border-brand-line bg-white text-brand-ink'
                    }`}
                  >
                    <p className="whitespace-pre-line">
                      {msg.isWelcome ? WELCOME_COPY[language] || WELCOME_COPY.bce : msg.text}
                    </p>

                    <AssistantMessageCard
                      card={msg.card}
                      t={t}
                      onNavigate={() => setOpen(false)}
                    />

                    {footerLinks.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5 border-t border-brand-line/60 pt-2">
                        {footerLinks.map((link) => (
                          <a
                            key={link.href}
                            href={link.href}
                            onClick={() => setOpen(false)}
                            className="pw-interactive inline-flex items-center rounded-lg bg-brand-tint px-2.5 py-1 text-[11px] font-bold text-brand-blue hover:bg-[#dce3f8] no-underline"
                          >
                            {link.label.includes('·') || link.label.startsWith('Report ') ? link.label : t(link.label)}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>

                  {Array.isArray(msgFollowUps) && msgFollowUps.length > 0 && !isSending && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {msgFollowUps.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => sendQuestion(chip)}
                          className="pw-interactive rounded-full border border-brand-blue/25 bg-brand-tint/60 px-2.5 py-1 text-[11px] font-semibold text-brand-blue hover:bg-brand-tint cursor-pointer"
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}

            {isSending && (
              <div className="pw-fade-up flex items-start">
                <div className="rounded-2xl rounded-bl-sm border border-brand-line bg-white px-3.5 py-2 text-xs font-semibold text-brand-muted">
                  {t('Checking live outage records…')}
                </div>
              </div>
            )}

            {messages.length === 1 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {quickChips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={isSending}
                    onClick={() => sendQuestion(chip)}
                    className="pw-interactive rounded-full border border-brand-line bg-white px-2.5 py-1 text-[11px] font-semibold text-brand-blue hover:border-brand-blue/40 hover:bg-brand-tint/60 cursor-pointer disabled:opacity-50"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault()
              sendQuestion(input)
            }}
            className="flex items-center gap-1.5 border-t border-brand-line bg-white px-3 py-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={
                isListening
                  ? t('Listening… speak now')
                  : t('Ask about outages, report status, or describe an issue…')
              }
              aria-label={t('Ask PowerWatch Assistant')}
              className="min-w-0 flex-1 rounded-xl border border-brand-line bg-brand-paper px-3 py-2 text-xs text-brand-ink placeholder:text-brand-muted focus:border-brand-blue focus:bg-white focus:outline-none"
            />
            {speechAvailable && (
              <button
                type="button"
                onClick={toggleVoiceInput}
                aria-label={isListening ? t('Stop voice input') : t('Speak question')}
                title={isListening ? t('Stop voice input') : t('Speak question')}
                className={`pw-interactive grid size-9 shrink-0 place-items-center rounded-xl border cursor-pointer ${
                  isListening
                    ? 'border-rose-300 bg-rose-50 text-rose-600'
                    : 'border-brand-line bg-brand-paper text-brand-navy hover:bg-brand-tint'
                }`}
              >
                {isListening ? (
                  <MicOff className="size-4" aria-hidden="true" />
                ) : (
                  <Mic className="size-4" aria-hidden="true" />
                )}
              </button>
            )}
            <button
              type="submit"
              disabled={!input.trim() || isSending}
              aria-label={t('Send message')}
              className="pw-interactive grid size-9 shrink-0 place-items-center rounded-xl bg-brand-blue text-white hover:bg-brand-navy disabled:opacity-40 cursor-pointer"
            >
              <Send className="size-4" aria-hidden="true" />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={t('Open PowerWatch Assistant')}
        className={`pw-interactive pw-fade-up fixed ${launcherPos} z-[515] inline-flex min-h-11 items-center gap-2 rounded-full border border-brand-navy/15 bg-brand-navy px-4 py-2 text-xs font-extrabold text-white shadow-[0_10px_28px_rgba(20,38,92,0.28)] hover:bg-brand-blue cursor-pointer`}
      >
        <span className="grid size-6 place-items-center rounded-full bg-brand-yellow text-brand-navy">
          <MessageCircle className="size-3.5" aria-hidden="true" />
        </span>
        <span>{open ? t('Hide helper') : t('Ask PowerWatch')}</span>
      </button>
    </>
  )
}
