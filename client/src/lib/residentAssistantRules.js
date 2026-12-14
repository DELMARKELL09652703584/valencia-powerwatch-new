function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function summarizeActiveOutages(outages = []) {
  return (outages || []).filter(
    (item) => !item.isDemo && item.tone !== 'resolved' && item.tone !== 'rejected',
  )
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

function pickBarangayMatch(normalizedQuestion, outages, schedules, announcements, homeBarangay) {
  const candidates = new Set()
  if (homeBarangay) candidates.add(homeBarangay)
  outages.forEach((o) => {
    if (o.barangay) candidates.add(o.barangay)
  })
  schedules.forEach((s) => {
    if (s.barangay) candidates.add(s.barangay)
  })
  announcements.forEach((a) => {
    if (a.barangay) candidates.add(a.barangay)
  })

  for (const name of candidates) {
    const clean = normalizeText(name)
    if (clean.length >= 3 && normalizedQuestion.includes(clean)) {
      return name
    }
  }
  return ''
}

function replyByLang(language, { bce, fil, en }) {
  if (language === 'bce') return bce
  if (language === 'fil') return fil
  return en
}

/**
 * Answers common resident questions in Bisaya, Filipino, or English strictly grounded
 * in live or cached outages, advisories, schedules, and user report status.
 */
export function answerResidentQuestionLocally({
  question,
  language = 'bce',
  outages = [],
  announcements = [],
  schedules = [],
  userReports = [],
  homeBarangay = '',
}) {
  const q = normalizeText(question)
  const activeOutages = summarizeActiveOutages(outages)
  const realAdvisories = (announcements || []).filter((item) => !item.isDemo)
  const realSchedules = (schedules || []).filter((item) => !item.isDemo)
  const mentionedBarangay = pickBarangayMatch(
    q,
    activeOutages,
    realSchedules,
    realAdvisories,
    homeBarangay,
  )

  if (
    /(tumba|poste|spark|kalayo|sunog|fire|wire|kable|live wire|electroc|kuryente sa dalan|danger|delikado)/.test(
      q,
    )
  ) {
    return {
      text: replyByLang(language, {
        bce: 'Pahimangno sa kaluwasan: Palayo dayon og labing menos 10 meters sa natumba nga poste o nag-spark nga kable. Ayaw hikapa o duoli. I-submit dayon sa "Report an interruption" (maski offline, mo-save kini sa imong phone) aron ma-dispatch ang emergency crew.',
        fil: 'Paalala sa kaligtasan: Lumayo agad nang hindi bababa sa 10 metro mula sa natumbang poste o umuusok/nag-spark na kable. I-report agad sa "Report an interruption" (mase-save kahit offline) para madispatsa ang crew.',
        en: 'Safety warning: Stay at least 10 meters away from any fallen pole, sparking transformer, or downed live wires. Submit a report right away (works offline too) so crews can respond safely.',
      }),
      links: [{ label: 'Report an interruption', href: '/community/reports/new' }],
    }
  }

  const refMatch = q.match(/\bpw-\d{4}-\d+\b/i)?.[0]?.toUpperCase()
  if (
    refMatch ||
    /(status|akong report|my report|track|nahitabo|update sa report|ginadispatsa|abot)/.test(q)
  ) {
    const matched = refMatch
      ? userReports.find((r) => String(r.id).toUpperCase() === refMatch)
      : userReports[0]

    if (!userReports || userReports.length === 0) {
      return {
        text: replyByLang(language, {
          bce: 'Wala kay naka-save nga report sa imong account karon. Kung nakahimo ka og offline report, makita nimo kini sa "My Reports" ug mo-upload dayon inig balik sa signal.',
          fil: 'Wala ka pang naka-save na report sa iyong account ngayon. Kung nag-submit ka nang offline, makikita ito sa "My Reports" at awtomatikong mag-upload pagbalik ng signal.',
          en: 'You do not have any submitted reports yet. Offline reports appear in "My Reports" as Pending Sync and upload automatically once online.',
        }),
        links: [
          { label: 'My Reports', href: '/community/reports' },
          { label: 'Report an interruption', href: '/community/reports/new' },
        ],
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

    return {
      text: replyByLang(language, {
        bce: `Ang imong latest report (${matched.id}) sa Brgy. ${matched.barangay || 'Valencia'} naa sa stage: ${matched.status}${matched.isOfflinePending ? ' (Pending offline sync — mo-upload inig balik sa internet)' : ''}.`,
        fil: `Ang pinakahuli mong ulat (${matched.id}) sa Brgy. ${matched.barangay || 'Valencia'} ay nasa stage: ${matched.status}${matched.isOfflinePending ? ' (Naghihintay ng offline sync)' : ''}.`,
        en: `Your report ${matched.id} in Brgy. ${matched.barangay || 'Valencia'} is currently: ${matched.status}${matched.isOfflinePending ? ' (Pending offline sync)' : ''}.`,
      }),
      links: [
        { label: 'View details', href: `/community/reports/${encodeURIComponent(matched.id)}` },
      ],
    }
  }

  if (/(sched|maintenance|kanus-a|petsa|ugma|planned)/.test(q)) {
    if (realSchedules.length === 0) {
      return {
        text: replyByLang(language, {
          bce: 'Walay naka-schedule nga power maintenance sa system karon.',
          fil: 'Walang naka-schedule na power maintenance sa system ngayon.',
          en: 'There are no upcoming scheduled maintenance interruptions published right now.',
        }),
        links: [{ label: 'Scheduled outages', href: '/community/schedule' }],
      }
    }
    const nextSched = realSchedules[0]
    return {
      text: replyByLang(language, {
        bce: `Naay ${realSchedules.length} ka naka-schedule nga maintenance. Ang sunod: "${nextSched.title || 'Scheduled outage'}" sa ${nextSched.barangay ? `Brgy. ${nextSched.barangay}` : 'Valencia City'} (${nextSched.dateLabel} · ${nextSched.timeLabel}).`,
        fil: `May ${realSchedules.length} naka-schedule na maintenance. Susunod: "${nextSched.title || 'Scheduled outage'}" sa ${nextSched.barangay ? `Brgy. ${nextSched.barangay}` : 'Valencia City'} (${nextSched.dateLabel} · ${nextSched.timeLabel}).`,
        en: `There are ${realSchedules.length} upcoming scheduled outages. Next: "${nextSched.title || 'Scheduled outage'}" in ${nextSched.barangay ? `Brgy. ${nextSched.barangay}` : 'Valencia City'} (${nextSched.dateLabel} · ${nextSched.timeLabel}).`,
      }),
      links: [{ label: 'Scheduled outages', href: '/community/schedule' }],
    }
  }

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
      links: [{ label: 'Read advisories', href: '/community/announcements' }],
    }
  }

  if (/(offline|signal|internet|unsaon|how to|report|install|push|alert|notif)/.test(q)) {
    return {
      text: replyByLang(language, {
        bce: 'Poydi ka maka-report bisag walay internet: i-tap ang "Report an interruption", pilia ang outage type, pin sa map, ug photo. Mo-save kini sa imong phone (IndexedDB) ug mo-upload dayon inig balik sa signal! Para sa phone alerts, adto sa Profile -> Phone push alerts.',
        fil: 'Pwede kang mag-report kahit walang internet: i-tap ang "Report an interruption", piliin ang outage type, lokasyon, at larawan. Mase-save ito sa phone at mag-a-upload pagbalik ng signal. Para sa phone alerts, buksan ang Profile -> Phone push alerts.',
        en: 'You can submit outage reports even offline: tap "Report an interruption", pick the outage type, location pin, and optional photo. Reports stay queued in IndexedDB and sync automatically once signal returns. Enable device alerts in Profile.',
      }),
      links: [{ label: 'Report an interruption', href: '/community/reports/new' }],
    }
  }

  if (
    mentionedBarangay ||
    /(brownout|blackout|outage|walay suga|walay kuryente|active|naa bay|karon|map)/.test(q)
  ) {
    if (mentionedBarangay) {
      const areaOutages = activeOutages.filter(
        (item) => normalizeText(item.barangay) === normalizeText(mentionedBarangay),
      )
      if (areaOutages.length === 0) {
        return {
          text: replyByLang(language, {
            bce: `Walay naka-log nga active outage report para sa Brgy. ${mentionedBarangay} karon. Kung walay kuryente sa inyo, poydi ka mo-submit og bag-ong report.`,
            fil: `Walang naka-log na active outage report para sa Brgy. ${mentionedBarangay} ngayon. Kung walang kuryente sa inyo, maaari kang mag-submit ng ulat.`,
            en: `There are no active outage reports logged in Brgy. ${mentionedBarangay} right now. If your area lost power, feel free to submit a report.`,
          }),
          links: [
            { label: 'Outage map', href: '/community/map' },
            { label: 'Report an interruption', href: '/community/reports/new' },
          ],
        }
      }
      return {
        text: replyByLang(language, {
          bce: `Naay ${areaOutages.length} ka active report sa Brgy. ${mentionedBarangay}: ${formatOutageList(areaOutages)}.`,
          fil: `May ${areaOutages.length} active report sa Brgy. ${mentionedBarangay}: ${formatOutageList(areaOutages)}.`,
          en: `There are ${areaOutages.length} active report(s) in Brgy. ${mentionedBarangay}: ${formatOutageList(areaOutages)}.`,
        }),
        links: [{ label: 'Outage map', href: '/community/map' }],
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
      links: [{ label: 'Outage map', href: '/community/map' }],
    }
  }

  return {
    text: replyByLang(language, {
      bce: `Maayong adlaw! Active outages karon: ${activeOutages.length} | Upcoming schedules: ${realSchedules.length} | Advisories: ${realAdvisories.length}. Pangutana lang about sa brownout sa barangay, status sa report, o unsaon pag-report bisag offline.`,
      fil: `Magandang araw! Active outages ngayon: ${activeOutages.length} | Upcoming schedules: ${realSchedules.length} | Advisories: ${realAdvisories.length}. Magtanong tungkol sa brownout sa barangay, status ng report, o offline reporting.`,
      en: `Hello! Active outages: ${activeOutages.length} | Scheduled notices: ${realSchedules.length} | Advisories: ${realAdvisories.length}. Ask me about outages in your barangay, your report status, or offline reporting.`,
    }),
    links: [{ label: 'Outage map', href: '/community/map' }],
  }
}
