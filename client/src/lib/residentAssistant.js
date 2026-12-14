import { requestGroundedAssistantReply } from './aiClient'
import { loadAnnouncements } from './announcements'
import { loadPublicOutages, loadReports } from './reports'
import {
  answerResidentQuestionLocally,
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

  return { outages, announcements, schedules, userReports, homeBarangay }
}

export async function getResidentAssistantAnswer({
  question,
  language = 'bce',
  context = {},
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
  })

  const latestUserReport = userReports[0]
    ? {
        id: userReports[0].id,
        barangay: userReports[0].barangay,
        status: userReports[0].status,
        isOfflinePending: Boolean(userReports[0].isOfflinePending),
      }
    : null

  const aiReply = await requestGroundedAssistantReply({
    question,
    language,
    context: {
      homeBarangay,
      userReportCount: userReports.length,
      latestUserReport,
      outages: summarizeActiveOutages(outages).slice(0, 10),
      announcements: announcements.slice(0, 5),
      schedules: schedules.slice(0, 5),
    },
  })

  if (aiReply?.reply) {
    return {
      text: aiReply.reply,
      source: 'ai',
      links: localResult.links,
    }
  }

  return {
    text: localResult.text,
    source: 'local',
    links: localResult.links,
  }
}
