import { barangayCenters } from './geo.js'

const ALL_BARANGAYS = barangayCenters.map((b) => b.name)

const BARANGAY_ALIASES = {
  bagontaas: 'Bagontaas',
  bagontapay: 'Bagontaas',
  banlag: 'Banlag',
  maapag: 'Maapag',
  'nabag o': 'Nabag-o',
  sinabuagan: 'Sinabuagan',
  guinyoran: 'Guinoyuran',
  lurogan: 'Lurugan',
  kidavao: 'Dagat-Kidavao',
  'dagat kidavao': 'Dagat-Kidavao',
  'mt nebo': 'Mt. Nebo',
  'mount nebo': 'Mt. Nebo',
  'san isidro': 'San Isidro',
  'san carlos': 'San Carlos',
  pob: 'Poblacion',
}

const TRIAGE_PATTERNS = [
  {
    typeId: 'transformer-issue',
    typeLabel: 'Transformer Issue',
    regex: /(transformer|transfo|nagbuto|buto|nag-spark ang poste|explode|spark.*pole|pole.*spark|hum.*box)/,
  },
  {
    typeId: 'line-fault',
    typeLabel: 'Line Fault',
    regex: /(tumba.*poste|natumba|poste|kable|live wire|wire|nagbitay|putol|naputol|line fault|sagging|arcing|kuryente sa dalan)/,
  },
  {
    typeId: 'weather-disturbance',
    typeLabel: 'Weather Disturbance',
    regex: /(kilat|dalugdog|bagyo|ulan|baha|hangin|kahoy|branch|tree|storm|rain|wind|lightning)/,
  },
  {
    typeId: 'equipment-related',
    typeLabel: 'Equipment-related',
    regex: /(meter|kontador|breaker|main switch|service drop|fuse|panel|equipment)/,
  },
  {
    typeId: 'power-supply-interruption',
    typeLabel: 'Power Supply Interruption',
    regex: /(flicker|nag-?kurog|low voltage|hinay ang boltahe|fluctuat|blackout|brownout|walay kuryente|walay suga|nawala ang kuryente|no power|power out|palong)/,
  },
]

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s.-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function summarizeActiveOutages(outages = []) {
  return (outages || []).filter(
    (item) => !item.isDemo && item.tone !== 'resolved' && item.tone !== 'rejected',
  )
}

function buildReportUrl({ typeId = '', barangay = '' } = {}) {
  const params = new URLSearchParams()
  if (typeId) params.set('type', typeId)
  if (barangay) params.set('barangay', barangay)
  const qs = params.toString()
  return `/community/reports/new${qs ? `?${qs}` : ''}`
}

function formatOutageList(items, limit = 3) {
  return items
    .slice(0, limit)
    .map(
      (item) =>
        `${item.barangay ? `Brgy. ${item.barangay}` : item.location || 'Valencia'} (${item.outageType || 'Outage'} · ${item.status})`,
    )
    .join('; ')
}

export function matchBarangayFromText(text, extraCandidates = []) {
  const clean = normalizeText(text)
  if (!clean) return ''

  for (const [alias, canonical] of Object.entries(BARANGAY_ALIASES)) {
    if (new RegExp(`(^|\\s)${alias.replace('.', '\\.')}(\\s|$)`).test(clean)) {
      return canonical
    }
  }

  const allCandidates = [...new Set([...ALL_BARANGAYS, ...extraCandidates.filter(Boolean)])]
  // Longest first so multi-word barangays match cleanly before short substrings
  allCandidates.sort((a, b) => b.length - a.length)

  for (const name of allCandidates) {
    const cleanName = normalizeText(name)
    if (cleanName.length >= 3 && clean.includes(cleanName)) {
      return name
    }
  }
  return ''
}

function inferConversationMemory(history = [], homeBarangay = '') {
  let lastBarangay = ''
  let lastReportId = ''

  for (let i = history.length - 1; i >= 0; i -= 1) {
    const entryText = String(history[i]?.text || '')
    if (!lastReportId) {
      const ref = entryText.match(/\bpw-\d{4}-\d+\b/i)?.[0]?.toUpperCase()
      if (ref) lastReportId = ref
    }
    if (!lastBarangay) {
      const b = matchBarangayFromText(entryText)
      if (b) lastBarangay = b
    }
    if (lastBarangay && lastReportId) break
  }

  return { lastBarangay: lastBarangay || '', lastReportId, homeBarangay }
}

export function detectSymptomDiagnosis(question = '') {
  const q = normalizeText(question)
  if (!q) return null

  const isHazard =
    /(tumba|natumba|poste|spark|kalayo|sunog|fire|wire|kable|live wire|electroc|kuryente sa dalan|danger|delikado|nagbitay|nagbuto)/.test(
      q,
    )

  for (const rule of TRIAGE_PATTERNS) {
    if (rule.regex.test(q)) {
      return { ...rule, isHazard }
    }
  }

  if (isHazard) {
    return { typeId: 'line-fault', typeLabel: 'Line Fault', isHazard: true }
  }
  return null
}

function replyByLang(language, { bce, fil, en }) {
  if (language === 'bce') return bce
  if (language === 'fil') return fil
  return en
}

/**
 * Rich, dependency-free Bisaya/Filipino/English resident assistant engine.
 * Combines live/cached outage records, 31 Valencia City barangays, symptom triage,
 * multi-turn follow-up memory, safety rules, and structured UI card payloads.
 */
export function answerResidentQuestionLocally({
  question,
  language = 'bce',
  outages = [],
  announcements = [],
  schedules = [],
  userReports = [],
  homeBarangay = '',
  history = [],
}) {
  const q = normalizeText(question)
  const activeOutages = summarizeActiveOutages(outages)
  const realAdvisories = (announcements || []).filter((item) => !item.isDemo)
  const realSchedules = (schedules || []).filter((item) => !item.isDemo)
  const memory = inferConversationMemory(history, homeBarangay)

  const extraNames = [
    homeBarangay,
    ...activeOutages.map((o) => o.barangay),
    ...realSchedules.map((s) => s.barangay),
    ...realAdvisories.map((a) => a.barangay),
  ]

  const explicitBarangay = matchBarangayFromText(q, extraNames)
  const usesDeicticPlace = /(didto|diha|nako|among lugar|sa amo|here|there|my area|our barangay|sa amin)/.test(q)
  const targetBarangay =
    explicitBarangay || (usesDeicticPlace ? memory.lastBarangay || homeBarangay : '')

  const symptom = detectSymptomDiagnosis(q)
  const wantsToReport = /(i-?report|mag-?report|report.*now|submit.*report|unsaon pag-?report|how to report|file a report|i-?file)/.test(
    q,
  )

  // 1. Emergency electrical hazard warning (highest priority)
  if (symptom?.isHazard) {
    const prefillHref = buildReportUrl({
      typeId: symptom.typeId,
      barangay: targetBarangay || homeBarangay,
    })
    const areaNote = targetBarangay || homeBarangay
    return {
      text: replyByLang(language, {
        bce: `Pahimangno sa kaluwasan: Palayo dayon og labing menos 10 meters gikan sa natumba nga poste, nagbitay nga kable, o nag-spark nga ${symptom.typeLabel.toLowerCase()}. Ayaw hikapa o agii kung basa ang dalan. I-report dayon kini aron ma-dispatch ang emergency crew (maka-save gihapon bisag walay signal).`,
        fil: `Paalala sa kaligtasan: Lumayo agad nang hindi bababa sa 10 metro mula sa natumbang poste, nakalaylay na kable, o umuusok/nag-spark na ${symptom.typeLabel.toLowerCase()}. Huwag hawakan at i-report agad (mase-save kahit offline).`,
        en: `Emergency safety notice: Stay at least 10 meters away from any fallen pole, dangling live wire, or sparking ${symptom.typeLabel.toLowerCase()}. Keep clear of wet ground and submit a priority report right away (works offline too).`,
      }),
      card: {
        type: 'safety_alert',
        severity: 'high',
        title: replyByLang(language, {
          bce: 'Emergency Electrical Safety (10m Rule)',
          fil: 'Babala sa Kuryente (10m Distance)',
          en: 'Electrical Hazard Safety (10m Perimeter)',
        }),
        typeLabel: symptom.typeLabel,
        barangay: areaNote,
        checklist: replyByLang(language, {
          bce: [
            'Palayo og >= 10 meters; ayaw hikapa ang kable o poste',
            'I-off ang main breaker kung luwas ug naay spark sa sulod',
            'Magkuha og photo gikan sa luwas nga distansya ug i-submit',
          ],
          fil: [
            'Lumayo nang >= 10 metro at huwag hawakan ang anumang kable',
            'I-off ang main breaker kung ligtas at may spark sa loob',
            'Kumuha ng litrato mula sa ligtas na distansya at i-submit',
          ],
          en: [
            'Keep >= 10 meters away and warn neighbors or vehicles clear',
            'Switch off main breaker if safe when indoor sparks occur',
            'Capture a photo from a safe distance and submit a report',
          ],
        }),
      },
      links: [
        {
          label: areaNote ? `Report ${symptom.typeLabel} · Brgy. ${areaNote}` : 'Report an interruption',
          href: prefillHref,
        },
        { label: 'Outage map', href: '/community/map' },
      ],
      followUps: replyByLang(language, {
        bce: ['Naa bay active outage sa among barangay?', 'Unsaon pag-report kung offline?'],
        fil: ['May active outage ba sa barangay namin?', 'Paano mag-report kapag offline?'],
        en: ['Any active outage in my barangay?', 'How does offline reporting work?'],
      }),
    }
  }

  // 2. User Report Tracking (explicit PW-XXXX-XXXX or status inquiry or follow-up memory)
  const refMatch = q.match(/\bpw-\d{4}-\d+\b/i)?.[0]?.toUpperCase()
  const asksReportStatus =
    Boolean(refMatch) ||
    /(status|akong report|my report|track|nahitabo|update sa report|ginadispatsa|naabot na|asa na.*crew|eta sa akong)/.test(
      q,
    ) ||
    (/(unya|how about it|what stage|progress)/.test(q) && Boolean(memory.lastReportId))

  if (asksReportStatus) {
    const lookupRef = refMatch || (!/(akong report|my report|latest)/.test(q) ? memory.lastReportId : '')
    const matched = lookupRef
      ? userReports.find((r) => String(r.id).toUpperCase() === lookupRef)
      : userReports[0]

    if (!userReports || userReports.length === 0) {
      return {
        text: replyByLang(language, {
          bce: 'Wala kay naka-save nga report sa imong account karon. Kung bag-o ka nag-submit offline, makita nimo kini sa "My Reports" isip Pending Sync ug mo-upload awtomatiko inig balik sa signal.',
          fil: 'Wala ka pang naka-save na report sa account ngayon. Kung nag-submit ka nang offline, makikita ito sa "My Reports" bilang Pending Sync at mag-upload pagbalik ng signal.',
          en: 'You do not have any submitted reports yet. Offline reports appear in "My Reports" as Pending Sync and upload automatically once online.',
        }),
        links: [
          { label: 'My Reports', href: '/community/reports' },
          { label: 'Report an interruption', href: buildReportUrl({ barangay: homeBarangay }) },
        ],
        followUps: replyByLang(language, {
          bce: ['Naa bay brownout karon?', 'Unsaon pag-report offline?'],
          fil: ['May brownout ba ngayon?', 'Paano mag-report offline?'],
          en: ['Any active brownouts?', 'How to report offline?'],
        }),
      }
    }

    if (refMatch && !matched) {
      return {
        text: replyByLang(language, {
          bce: `Wala nako makita ang ${refMatch} sa imong lista sa mga report. Susiha ang saktong reference number sa My Reports.`,
          fil: `Hindi mahanap ang ${refMatch} sa iyong mga ulat. Pakisuri ang reference number sa My Reports.`,
          en: `Could not find ${refMatch} in your report history. Check your reference code under My Reports.`,
        }),
        links: [{ label: 'My Reports', href: '/community/reports' }],
      }
    }

    const activeReport = matched || userReports[0]
    const stageOrder = ['submitted', 'verified', 'dispatched', 'arrived', 'resolved']
    const stageNum =
      activeReport.progress ||
      Math.max(1, stageOrder.indexOf(String(activeReport.tone || activeReport.status).toLowerCase()) + 1)

    return {
      text: replyByLang(language, {
        bce: `Ang imong report (${activeReport.id}) sa Brgy. ${activeReport.barangay || 'Valencia'} naa karon sa stage ${stageNum} of 5: ${activeReport.status}${activeReport.isOfflinePending ? ' (Pending offline sync — mo-upload inig balik sa signal)' : ''}${activeReport.restorationEta ? `. Estimated restoration: ${activeReport.restorationEta}` : ''}.`,
        fil: `Ang ulat mo (${activeReport.id}) sa Brgy. ${activeReport.barangay || 'Valencia'} ay nasa stage ${stageNum} of 5: ${activeReport.status}${activeReport.isOfflinePending ? ' (Naghihintay ng offline sync)' : ''}${activeReport.restorationEta ? `. Tinatayang oras: ${activeReport.restorationEta}` : ''}.`,
        en: `Your report ${activeReport.id} in Brgy. ${activeReport.barangay || 'Valencia'} is at stage ${stageNum} of 5 (${activeReport.status})${activeReport.isOfflinePending ? ' — waiting for offline sync' : ''}${activeReport.restorationEta ? `. ETA: ${activeReport.restorationEta}` : ''}.`,
      }),
      card: {
        type: 'report_tracker',
        id: activeReport.id,
        barangay: activeReport.barangay || 'Valencia',
        outageType: activeReport.outageType || 'Power interruption',
        status: activeReport.status,
        tone: activeReport.tone || 'submitted',
        progress: stageNum,
        isOfflinePending: Boolean(activeReport.isOfflinePending),
        restorationEta: activeReport.restorationEta || '',
        staffRemarks: activeReport.staffRemarks || '',
      },
      links: [
        { label: 'View details', href: `/community/reports/${encodeURIComponent(activeReport.id)}` },
        { label: 'My Reports', href: '/community/reports' },
      ],
      followUps: replyByLang(language, {
        bce: [
          'Unsay meaning sa 5 report stages?',
          activeReport.barangay ? `Naa bay laing outage sa ${activeReport.barangay}?` : 'Naa bay brownout karon?',
        ],
        fil: [
          'Ano ang ibig sabihin ng 5 report stages?',
          activeReport.barangay ? `May iba bang outage sa ${activeReport.barangay}?` : 'May brownout ba ngayon?',
        ],
        en: [
          'What do the 5 report stages mean?',
          activeReport.barangay ? `Other outages in ${activeReport.barangay}?` : 'Any active brownouts?',
        ],
      }),
    }
  }

  // 3. Scheduled maintenance (supports filtering by barangay)
  if (/(sched|maintenance|kanus-a|petsa|ugma|planned)/.test(q)) {
    const areaFilter = explicitBarangay || (usesDeicticPlace ? memory.lastBarangay || homeBarangay : '')
    const areaMatches = areaFilter
      ? realSchedules.filter((s) => normalizeText(s.barangay) === normalizeText(areaFilter))
      : realSchedules

    if (realSchedules.length === 0 || (areaFilter && areaMatches.length === 0)) {
      return {
        text: replyByLang(language, {
          bce: areaFilter
            ? `Walay naka-schedule nga power maintenance sa Brgy. ${areaFilter} karon${realSchedules.length > 0 ? ` (naay ${realSchedules.length} sa ubang barangay)` : ''}.`
            : 'Walay naka-schedule nga power maintenance sa system karon.',
          fil: areaFilter
            ? `Walang naka-schedule na maintenance sa Brgy. ${areaFilter} ngayon.`
            : 'Walang naka-schedule na power maintenance sa system ngayon.',
          en: areaFilter
            ? `There are no upcoming scheduled maintenance outages listed for Brgy. ${areaFilter} right now.`
            : 'There are no upcoming scheduled maintenance interruptions published right now.',
        }),
        links: [{ label: 'Scheduled outages', href: '/community/schedule' }],
        followUps: replyByLang(language, {
          bce: ['Naa bay unscheduled brownout karon?', 'Tan-awa ang pinakabag-ong advisories'],
          fil: ['May unscheduled brownout ba ngayon?', 'Tingnan ang mga bagong advisory'],
          en: ['Any active brownouts?', 'Read latest advisories'],
        }),
      }
    }

    const listToShow = (areaMatches.length > 0 ? areaMatches : realSchedules).slice(0, 3)
    const nextSched = listToShow[0]
    return {
      text: replyByLang(language, {
        bce: `Naay ${listToShow.length} ka naka-schedule nga maintenance${areaFilter ? ` sa Brgy. ${areaFilter}` : ''}. Sunod: "${nextSched.title || 'Scheduled outage'}" sa ${nextSched.barangay ? `Brgy. ${nextSched.barangay}` : 'Valencia City'} (${nextSched.dateLabel} · ${nextSched.timeLabel}).`,
        fil: `May ${listToShow.length} naka-schedule na maintenance${areaFilter ? ` sa Brgy. ${areaFilter}` : ''}. Susunod: "${nextSched.title || 'Scheduled outage'}" sa ${nextSched.barangay ? `Brgy. ${nextSched.barangay}` : 'Valencia City'} (${nextSched.dateLabel} · ${nextSched.timeLabel}).`,
        en: `There are ${listToShow.length} upcoming scheduled outages${areaFilter ? ` in Brgy. ${areaFilter}` : ''}. Next: "${nextSched.title || 'Scheduled outage'}" in ${nextSched.barangay ? `Brgy. ${nextSched.barangay}` : 'Valencia City'} (${nextSched.dateLabel} · ${nextSched.timeLabel}).`,
      }),
      card: {
        type: 'schedule_preview',
        items: listToShow.map((item) => ({
          title: item.title || 'Scheduled outage',
          barangay: item.barangay || 'Valencia City',
          dateLabel: item.dateLabel || '',
          timeLabel: item.timeLabel || '',
        })),
      },
      links: [{ label: 'Scheduled outages', href: '/community/schedule' }],
      followUps: replyByLang(language, {
        bce: ['Appliance safety tips inig balik sa kuryente', 'Naa bay active brownout karon?'],
        fil: ['Appliance safety tips pagbalik ng kuryente', 'May active brownout ba ngayon?'],
        en: ['Appliance safety tips when power returns', 'Any active brownouts?'],
      }),
    }
  }

  // 4. Advisories / announcements
  if (/(advis|announc|pahibalo|abiso|news|balita)/.test(q)) {
    if (realAdvisories.length === 0) {
      return {
        text: replyByLang(language, {
          bce: 'Wala pay bag-ong opisyal nga advisory gikan sa utility karon.',
          fil: 'Wala pang bagong opisyal na advisory mula sa utility sa ngayon.',
          en: 'No official utility advisories have been posted yet.',
        }),
        links: [{ label: 'Advisories', href: '/community/announcements' }],
      }
    }
    const latest = realAdvisories[0]
    return {
      text: replyByLang(language, {
        bce: `Pinakabag-ong abiso: "${latest.title}"${latest.barangay ? ` (Brgy. ${latest.barangay})` : ''}. ${String(latest.body || '').slice(0, 140)}`,
        fil: `Pinakabagong abiso: "${latest.title}"${latest.barangay ? ` (Brgy. ${latest.barangay})` : ''}. ${String(latest.body || '').slice(0, 140)}`,
        en: `Latest advisory: "${latest.title}"${latest.barangay ? ` (Brgy. ${latest.barangay})` : ''}. ${String(latest.body || '').slice(0, 140)}`,
      }),
      card: {
        type: 'advisory_preview',
        title: latest.title,
        barangay: latest.barangay || 'Valencia City',
        excerpt: String(latest.body || '').slice(0, 180),
      },
      links: [{ label: 'Read advisories', href: '/community/announcements' }],
    }
  }

  // 5. Educational FAQ: 5 stages, appliance surge safety, AI media verification
  if (/(5 stage|stages|meaning.*stage|submitted.*resolved|verified.*dispatched|kalahian)/.test(q)) {
    return {
      text: replyByLang(language, {
        bce: 'Mao ni ang 5 ka stages sa PowerWatch:\n1. Submitted — nadawat na sa system\n2. Verified — gi-check na sa Admin dispatcher\n3. Dispatched — naa nay gi-assign nga team paingon sa lugar\n4. Arrived — niabot na ang crew (GPS-verified)\n5. Resolved — nahuman na ug na-restore ang linya.',
        fil: 'Ito ang 5 stages ng PowerWatch:\n1. Submitted — natanggap na ng system\n2. Verified — na-review na ng Admin dispatcher\n3. Dispatched — may na-assign nang crew papunta sa lugar\n4. Arrived — dumating na sa site (GPS-verified)\n5. Resolved — naayos na ang linya.',
        en: 'PowerWatch uses 5 unified stages:\n1. Submitted — logged by resident\n2. Verified — confirmed by Admin\n3. Dispatched — crew/team assigned en route\n4. Arrived — GPS-confirmed on site\n5. Resolved — repair completed with proof.',
      }),
      card: {
        type: 'tips_card',
        title: replyByLang(language, {
          bce: '5-Stage Report Lifecycle',
          fil: '5-Stage Report Lifecycle',
          en: '5-Stage Report Lifecycle',
        }),
        bullets: [
          'Submitted → Verified → Dispatched → Arrived → Resolved',
        ],
      },
      links: [{ label: 'My Reports', href: '/community/reports' }],
    }
  }

  if (/(appliance|surge|damage|ref|aircon|tv|fridge|volt|voltage|protect|guba)/.test(q)) {
    return {
      text: replyByLang(language, {
        bce: 'Pahimangno para iwas guba sa appliances: i-unplug ang refrigerator, aircon, TV, ug computer samtang walay kuryente. Inig balik sa suga, paghulat og 3 to 5 minutes usa i-plug balik aron stable na ang boltahe.',
        fil: 'Paalala laban sa power surge: i-unplug ang ref, aircon, TV, at computer habang brownout. Pagbalik ng kuryente, maghintay ng 3–5 minuto bago isaksak muli para iwas sira.',
        en: 'Surge protection tip: unplug refrigerators, AC units, TVs, and computers during an outage. Wait 3–5 minutes after power stabilizes before plugging them back in.',
      }),
      card: {
        type: 'tips_card',
        title: replyByLang(language, {
          bce: 'Appliance Safety Checklist',
          fil: 'Appliance Safety Checklist',
          en: 'Appliance Safety Checklist',
        }),
        bullets: replyByLang(language, {
          bce: [
            'I-unplug ang heavy appliances (ref, aircon, washing machine)',
            'Pagbilin og isa ka suga nga naka-on aron mahibal-an dayon inig balik',
            'Hulat og 3–5 minutes usa i-saksak balik inig restore',
          ],
          fil: [
            'I-unplug ang malalaking appliances (ref, aircon, TV)',
            'Mag-iwan ng isang ilaw na bukas bilang indicator pagbalik',
            'Maghintay ng 3–5 minuto bago isaksak muli',
          ],
          en: [
            'Unplug compressors & electronics (fridge, AC, TV)',
            'Leave one lamp on to notice restoration right away',
            'Wait 3–5 minutes after power returns before reconnecting',
          ],
        }),
      },
      links: [{ label: 'Outage map', href: '/community/map' }],
    }
  }

  // 6. Symptom-based Pre-Report Triage OR explicit "how to report / offline reporting"
  const isPurePowerQuestion =
    symptom?.typeId === 'power-supply-interruption' && !wantsToReport && !/(flicker|hinay|kurog|low voltage)/.test(q)

  if ((symptom && !isPurePowerQuestion) || wantsToReport || /(offline|signal|internet|install|push|alert|notif|indexeddb)/.test(q)) {
    const areaForReport = targetBarangay || homeBarangay
    const categoryId = symptom?.typeId || ''
    const categoryLabel = symptom?.typeLabel || ''
    const areaExistingOutages = areaForReport
      ? activeOutages.filter((o) => normalizeText(o.barangay) === normalizeText(areaForReport))
      : []

    if (categoryId) {
      const prefillHref = buildReportUrl({ typeId: categoryId, barangay: areaForReport })
      return {
        text: replyByLang(language, {
          bce: `Morag "${categoryLabel}" kini${areaForReport ? ` sa Brgy. ${areaForReport}` : ''}. ${
            areaExistingOutages.length > 0
              ? `Naa nay ${areaExistingOutages.length} ka active report diri sa system (${formatOutageList(areaExistingOutages, 2)}), pero kung lahi imong lokasyon o naay clear photo, i-tap ang button sa ubos aron ma-pre-fill imong report!`
              : 'Poydi ka mo-submit dayon gamit ang quick button sa ubos (bisag walay internet, mo-save sa phone ug mo-upload inig balik sa signal).'
          }`,
          fil: `Mukhang "${categoryLabel}" ito${areaForReport ? ` sa Brgy. ${areaForReport}` : ''}. ${
            areaExistingOutages.length > 0
              ? `May ${areaExistingOutages.length} active report na rito, pero kung iba ang lokasyon o may malinaw na larawan, i-tap ang button sa ibaba para ma-pre-fill ang ulat.`
              : 'I-tap ang button sa ibaba para diretso nang naka-pre-fill ang ulat (gumagana kahit offline).'
          }`,
          en: `This sounds like a "${categoryLabel}" issue${areaForReport ? ` in Brgy. ${areaForReport}` : ''}. ${
            areaExistingOutages.length > 0
              ? `Note: ${areaExistingOutages.length} active report(s) are already logged here (${formatOutageList(areaExistingOutages, 2)}). Use the button below if you need to submit a distinct report.`
              : 'Tap below to open the report form pre-filled with this category (works offline too).'
          }`,
        }),
        card: {
          type: 'triage_action',
          typeId: categoryId,
          typeLabel: categoryLabel,
          barangay: areaForReport,
          existingCount: areaExistingOutages.length,
          prefillHref,
        },
        links: [
          {
            label: areaForReport ? `Report ${categoryLabel} · Brgy. ${areaForReport}` : `Report ${categoryLabel}`,
            href: prefillHref,
          },
          { label: 'Outage map', href: '/community/map' },
        ],
        followUps: replyByLang(language, {
          bce: ['Unsay 5 report stages?', 'Appliance safety tips'],
          fil: ['Ano ang 5 report stages?', 'Appliance safety tips'],
          en: ['How do the 5 stages work?', 'Appliance safety tips'],
        }),
      }
    }

    return {
      text: replyByLang(language, {
        bce: 'Poydi ka maka-report bisag walay internet: i-tap ang "Report an interruption", pilia ang outage type, pin sa map, ug photo. Mo-save kini sa imong phone (IndexedDB) ug mo-upload dayon inig balik sa signal! Para sa phone alerts, adto sa Profile -> Phone push alerts.',
        fil: 'Pwede kang mag-report kahit walang internet: i-tap ang "Report an interruption", piliin ang outage type, lokasyon, at larawan. Mase-save ito sa phone at mag-a-upload pagbalik ng signal. Para sa phone alerts, buksan ang Profile -> Phone push alerts.',
        en: 'You can submit outage reports even offline: tap "Report an interruption", pick the outage type, location pin, and optional photo. Reports stay queued in IndexedDB and sync automatically once signal returns. Enable device alerts in Profile.',
      }),
      links: [{ label: 'Report an interruption', href: buildReportUrl({ barangay: areaForReport }) }],
      followUps: replyByLang(language, {
        bce: ['Naa bay brownout karon?', 'Status sa akong report'],
        fil: ['May brownout ba ngayon?', 'Status ng aking report'],
        en: ['Any active brownouts?', 'Status of my report'],
      }),
    }
  }

  // 7. Area / Citywide active outage lookup (covers ALL 31 barangays)
  if (
    targetBarangay ||
    explicitBarangay ||
    /(brownout|blackout|outage|walay suga|walay kuryente|active|naa bay|karon|map)/.test(q)
  ) {
    const queryBarangay = explicitBarangay || targetBarangay
    if (queryBarangay) {
      const areaOutages = activeOutages.filter(
        (item) => normalizeText(item.barangay) === normalizeText(queryBarangay),
      )
      if (areaOutages.length === 0) {
        return {
          text: replyByLang(language, {
            bce: `Walay naka-log nga active outage report para sa Brgy. ${queryBarangay} karon${activeOutages.length > 0 ? ` (${activeOutages.length} sa ubang dapit sa Valencia)` : ''}. Kung walay kuryente sa inyo, poydi ka mo-submit og bag-ong report.`,
            fil: `Walang naka-log na active outage report para sa Brgy. ${queryBarangay} ngayon. Kung walang kuryente sa inyo, maaari kang mag-submit ng ulat.`,
            en: `There are no active outage reports logged in Brgy. ${queryBarangay} right now. If your area lost power, feel free to submit a report.`,
          }),
          links: [
            { label: 'Outage map', href: '/community/map' },
            {
              label: `Report in Brgy. ${queryBarangay}`,
              href: buildReportUrl({ barangay: queryBarangay }),
            },
          ],
          followUps: replyByLang(language, {
            bce: [`Naa bay scheduled maintenance sa ${queryBarangay}?`, 'Status sa akong report'],
            fil: [`May scheduled maintenance ba sa ${queryBarangay}?`, 'Status ng aking report'],
            en: [`Scheduled maintenance in ${queryBarangay}?`, 'Status of my report'],
          }),
        }
      }
      return {
        text: replyByLang(language, {
          bce: `Naay ${areaOutages.length} ka active report sa Brgy. ${queryBarangay}: ${formatOutageList(areaOutages)}.`,
          fil: `May ${areaOutages.length} active report sa Brgy. ${queryBarangay}: ${formatOutageList(areaOutages)}.`,
          en: `There are ${areaOutages.length} active report(s) in Brgy. ${queryBarangay}: ${formatOutageList(areaOutages)}.`,
        }),
        card: {
          type: 'outages_summary',
          scope: `Brgy. ${queryBarangay}`,
          items: areaOutages.slice(0, 3).map((item) => ({
            barangay: item.barangay || queryBarangay,
            outageType: item.outageType || 'Outage',
            status: item.status,
            tone: item.tone || 'submitted',
          })),
        },
        links: [{ label: 'Outage map', href: '/community/map' }],
        followUps: replyByLang(language, {
          bce: [`Naa bay scheduled maintenance sa ${queryBarangay}?`, 'Appliance safety tips'],
          fil: [`May scheduled maintenance ba sa ${queryBarangay}?`, 'Appliance safety tips'],
          en: [`Scheduled maintenance in ${queryBarangay}?`, 'Appliance safety tips'],
        }),
      }
    }

    return {
      text:
        activeOutages.length === 0
          ? replyByLang(language, {
              bce: 'Walay active outage incident nga naka-log sa Valencia City karon. Tan-awa ang Outage Map para sa dugang detalye.',
              fil: 'Walang active outage incident na naka-log sa Valencia City ngayon. Tingnan ang Outage Map para sa detalye.',
              en: 'There are currently no active outage incidents logged across Valencia City.',
            })
          : replyByLang(language, {
              bce: `Naay ${activeOutages.length} ka active outage karon sa system: ${formatOutageList(activeOutages)}.`,
              fil: `May ${activeOutages.length} active outage ngayon sa system: ${formatOutageList(activeOutages)}.`,
              en: `There are ${activeOutages.length} active outage(s) currently tracked: ${formatOutageList(activeOutages)}.`,
            }),
      ...(activeOutages.length > 0
        ? {
            card: {
              type: 'outages_summary',
              scope: 'Valencia City',
              items: activeOutages.slice(0, 3).map((item) => ({
                barangay: item.barangay || item.location || 'Valencia',
                outageType: item.outageType || 'Outage',
                status: item.status,
                tone: item.tone || 'submitted',
              })),
            },
          }
        : {}),
      links: [{ label: 'Outage map', href: '/community/map' }],
      followUps: replyByLang(language, {
        bce: ['Naa bay scheduled outage?', 'Status sa akong report'],
        fil: ['May scheduled outage ba?', 'Status ng aking report'],
        en: ['Upcoming scheduled outages?', 'Status of my report'],
      }),
    }
  }

  // 8. Conversational overview / welcome fallback
  return {
    text: replyByLang(language, {
      bce: `Maayong adlaw! Active outages karon: ${activeOutages.length} | Upcoming schedules: ${realSchedules.length} | Advisories: ${realAdvisories.length}. Pangutana lang about sa brownout sa bisan unsang barangay (e.g. "Naa bay brownout sa Poblacion?"), status sa report, o i-describe ang problema aron tabangan tika mag-report.`,
      fil: `Magandang araw! Active outages ngayon: ${activeOutages.length} | Upcoming schedules: ${realSchedules.length} | Advisories: ${realAdvisories.length}. Magtanong tungkol sa brownout sa kahit anong barangay, status ng report, o ilarawan ang problema para matulungan kitang mag-report.`,
      en: `Hello! Active outages: ${activeOutages.length} | Scheduled notices: ${realSchedules.length} | Advisories: ${realAdvisories.length}. Ask about brownouts in any of Valencia's 31 barangays, track a report, or describe an issue for quick pre-filled reporting.`,
    }),
    links: [{ label: 'Outage map', href: '/community/map' }],
    followUps: replyByLang(language, {
      bce: ['Naa bay brownout karon?', 'Status sa akong report', 'Nag-spark ang poste sa Poblacion'],
      fil: ['May brownout ba ngayon?', 'Status ng aking report', 'Nag-spark ang poste sa Poblacion'],
      en: ['Any active brownouts?', 'Status of my report', 'Sparking pole in Poblacion'],
    }),
  }
}
