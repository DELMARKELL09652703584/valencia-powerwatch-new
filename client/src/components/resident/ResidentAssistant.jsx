import { Bot, MessageCircle, Send, Sparkles, WifiOff, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useOfflineQueue } from '../../hooks/useOfflineQueue'
import { useLanguage } from '../../lib/i18n'
import {
  getResidentAssistantAnswer,
  loadGroundedResidentContext,
} from '../../lib/residentAssistant'

const QUICK_PROMPTS = {
  bce: [
    'Naa bay brownout karon?',
    'Status sa akong report',
    'Naa bay scheduled outage?',
    'Unsaon pag-report offline?',
  ],
  fil: [
    'May brownout ba ngayon?',
    'Status ng aking report',
    'May scheduled outage ba?',
    'Paano mag-report offline?',
  ],
  en: [
    'Any active brownouts?',
    'Status of my report',
    'Upcoming scheduled outages?',
    'How to report offline?',
  ],
}

const WELCOME_COPY = {
  bce: 'Kumusta! Ako ang PowerWatch Assistant. Pangutana about sa brownout sa imong barangay, status sa imong report, o unsaon pag-report bisag walay internet.',
  fil: 'Kumusta! Ako ang PowerWatch Assistant. Magtanong tungkol sa brownout sa iyong barangay, status ng report, o pag-report kahit offline.',
  en: 'Hi! I am the PowerWatch Assistant. Ask about active outages in your barangay, your report status, or how offline reporting works.',
}

let messageSeq = 0
function createMessageId(prefix) {
  messageSeq += 1
  return `${prefix}-${messageSeq}`
}

export function ResidentAssistant({
  isPublic = false,
  homeBarangay = '',
  mode = 'portal', // 'portal' | 'landing'
}) {
  const { language, t } = useLanguage()
  const { isOnline } = useOfflineQueue()
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [contextData, setContextData] = useState(null)
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      isWelcome: true,
      links: [],
    },
  ])
  const scrollRef = useRef(null)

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

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages, isSending, open])

  const sendQuestion = async (rawText) => {
    const clean = String(rawText || '').trim()
    if (!clean || isSending) return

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
      })

      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId('a'),
          role: 'assistant',
          text: answer.text,
          links: answer.links || [],
          source: answer.source,
        },
      ])
    } finally {
      setIsSending(false)
    }
  }

  const launcherPos =
    mode === 'landing'
      ? 'bottom-5 right-5'
      : 'bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] right-3 sm:right-5 md:bottom-6'

  const panelPos =
    mode === 'landing'
      ? 'bottom-20 right-4 left-4 sm:left-auto sm:right-5'
      : 'bottom-[calc(8.75rem+env(safe-area-inset-bottom,0px))] right-3 left-3 sm:left-auto sm:right-5 md:bottom-22'

  const quickChips = QUICK_PROMPTS[language] || QUICK_PROMPTS.bce

  return (
    <>
      {open && (
        <section
          role="dialog"
          aria-modal="false"
          aria-label={t('PowerWatch Assistant')}
          className={`pw-modal-panel fixed ${panelPos} z-[520] flex max-h-[min(70dvh,30rem)] w-auto flex-col overflow-hidden rounded-3xl border border-brand-line bg-white shadow-[0_18px_50px_rgba(20,38,92,0.22)] sm:w-[360px]`}
        >
          <header className="flex items-center justify-between gap-2 bg-gradient-to-r from-brand-navy to-brand-blue px-4 py-3 text-white">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-brand-yellow text-brand-navy">
                <Bot className="size-4.5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="truncate text-xs font-extrabold tracking-tight text-white">
                  {t('PowerWatch Assistant')}
                </h2>
                <p className="flex items-center gap-1 text-[10px] font-medium text-blue-100">
                  {isOnline ? (
                    <>
                      <Sparkles className="size-2.5 text-brand-yellow" aria-hidden="true" />
                      <span>{t('Bisaya · English · Filipino')}</span>
                    </>
                  ) : (
                    <>
                      <WifiOff className="size-2.5 text-brand-yellow" aria-hidden="true" />
                      <span>{t('Offline cached answers')}</span>
                    </>
                  )}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t('Close assistant')}
              className="pw-interactive grid size-8 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
            >
              <X className="size-4" />
            </button>
          </header>

          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-brand-paper/60 p-3.5">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`pw-fade-up flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-2xs ${
                    msg.role === 'user'
                      ? 'rounded-br-sm bg-brand-blue font-medium text-white'
                      : 'rounded-bl-sm border border-brand-line bg-white text-brand-ink'
                  }`}
                >
                  <p className="whitespace-pre-line">
                    {msg.isWelcome ? WELCOME_COPY[language] || WELCOME_COPY.bce : msg.text}
                  </p>
                  {Array.isArray(msg.links) && msg.links.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5 pt-1.5 border-t border-brand-line/60">
                      {msg.links.map((link) => (
                        <a
                          key={link.href}
                          href={link.href}
                          onClick={() => setOpen(false)}
                          className="pw-interactive inline-flex items-center rounded-lg bg-brand-tint px-2.5 py-1 text-[11px] font-bold text-brand-blue hover:bg-[#dce3f8] no-underline"
                        >
                          {t(link.label)}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {isSending && (
              <div className="pw-fade-up flex items-start">
                <div className="rounded-2xl rounded-bl-sm border border-brand-line bg-white px-3.5 py-2 text-xs font-semibold text-brand-muted">
                  {t('Checking live outage records…')}
                </div>
              </div>
            )}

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
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault()
              sendQuestion(input)
            }}
            className="flex items-center gap-2 border-t border-brand-line bg-white px-3 py-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={t('Ask in Bisaya or English…')}
              aria-label={t('Ask PowerWatch Assistant')}
              className="min-w-0 flex-1 rounded-xl border border-brand-line bg-brand-paper px-3 py-2 text-xs text-brand-ink placeholder:text-brand-muted focus:border-brand-blue focus:bg-white focus:outline-none"
            />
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
