/**
 * Public facade for outage report queries, status transitions, evidence uploads,
 * offline queuing, and incident matching across all portals.
 */

export {
  DUPLICATE_INCIDENT_RADIUS_METERS,
  priorityLabels,
  reportPriorities,
} from './reports/constants'
export {
  findMatchingResidentIncident,
  isActiveResidentReport,
} from './reports/normalize'
export {
  getAdminAccess,
  loadActiveResidentReports,
  loadAllReports,
  loadAssignedReports,
  loadPublicOutages,
  loadReport,
  loadReports,
  loadStaff,
  refreshReview,
} from './reports/queries'
export {
  addReport,
  dispatchReportToTeam,
  setReportDemoFlag,
  setReportDuplicateFlag,
  stopStaffLiveSharing,
  updateReportStatus,
} from './reports/mutations'
export {
  addReportOrQueue,
  confirmArrivalOrQueue,
  startOfflineAutoSync,
  syncPendingOfflineActions,
  updateReportStatusOrQueue,
} from './reports/offlineSync'
export {
  deriveReportStage,
  getReportStageMeta,
  isActiveReportStage,
  isDemoRecord,
  isDispatchedOrArrivedStage,
  isVerifiedWorkflowStage,
  REPORT_STAGE_META,
  REPORT_STAGE_ORDER,
  REPORT_WORKFLOW_STAGES,
} from './reportStages'
