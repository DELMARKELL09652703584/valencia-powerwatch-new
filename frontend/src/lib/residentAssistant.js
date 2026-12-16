import { requestGroundedAssistantReply } from './aiClient'
import { loadAnnouncements } from './announcements'
import { loadPublicOutages, loadReports } from './reports'
import {
  answerResidentQuestionLocally,
  detectSymptomDiagnosis,
  summarizeActiveOutages,
} from './residentAssistantRules'
import { loadActiveSchedules } from './schedules'

export { answerResidentQuestionLocally }

export async function loadGroundedResidentContext({ isPublic = false, homeBarangay = '' } = {}) {
  const [outages, announcements, schedules, userReports] = await Promise.all([
    loadPublicOutages().catch(() => []),
    loadAnnouncements(10).catch(() => []),
    loadActiveSchedules().catch(() => []),
    isPublic ? Promise.resolve([]) : loadReports().catch(() => []),
  ])

  const pendingOfflineCount = userReports.filter((r) => Boolean(r.isOfflinePending)).length

  return {
    outages,
    announcements,
    schedules,
    userReports,
    homeBarangay,
    pendingOfflineCount,
    syncedAt: Date.now(),
  }
}

export async function getResidentAssistantAnswer({
  question,
  language = 'bce',
  context = {},
  history = [],
} = {}) {
  const outages = context.outages ?? []
  const announcements = context.announcements ?? []
  const schedules = context.schedules ?? []
  const userReports = context.userReports ?? []
  const homeBarangay = context.homeBarangay || ''

  const localResult = answerResidentQuestionLocally({
    question,
    language,
    outages,
    announcements,
    schedules,
    userReports,
    homeBarangay,
    history,
  })

  const latestUserReport = userReports[0]
    ? {
        id: userReports[0].id,
        barangay: userReports[0].barangay,
        outageType: userReports[0].outageType,
        status: userReports[0].status,
        stage: userReports[0].tone,
        progress: userReports[0].progress,
        restorationEta: userReports[0].restorationEta || null,
        isOfflinePending: Boolean(userReports[0].isOfflinePending),
      }
    : null

  const symptom = detectSymptomDiagnosis(question)

  const aiReply = await requestGroundedAssistantReply({
    question,
    language,
    history: history.slice(-6).map((item) => ({
      role: item.role === 'user' ? 'user' : 'assistant',
      text: String(item.text || '').slice(0, 300),
    })),
    context: {
      homeBarangay,
      userReportCount: userReports.length,
      pendingOfflineCount: userReports.filter((r) => Boolean(r.isOfflinePending)).length,
      latestUserReport,
      detectedCategoryHint: symptom?.typeLabel || null,
      outages: summarizeActiveOutages(outages).slice(0, 12),
      announcements: announcements.slice(0, 5),
      schedules: schedules.slice(0, 6),
    },
  })

  if (aiReply?.reply) {
    return {
      text: aiReply.reply,
      source: 'ai',
      card: localResult.card || null,
      links: localResult.links || [],
      followUps: localResult.followUps || [],
    }
  }

  return {
    text: localResult.text,
    source: 'local',
    card: localResult.card || null,
    links: localResult.links || [],
    followUps: localResult.followUps || [],
  }
}
