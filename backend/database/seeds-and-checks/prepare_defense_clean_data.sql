-- Valencia PowerWatch — Pre-Defense Inventory & Sample/Demo Record Prep
-- Step 1 (SAFE READ-ONLY): Run the SELECT queries first to inspect your live counts.
-- Only run the UPDATE section if you explicitly want to tag specific test records as demo records.

-- =============================================================================
-- 1. READ-ONLY INVENTORY (Safe to run anytime)
-- =============================================================================
select
  reference,
  barangay,
  outage_type,
  status,
  priority,
  is_demo,
  created_at
from public.reports
order by created_at desc
limit 50;

select
  count(*) filter (where not is_demo) as live_reports,
  count(*) filter (where is_demo) as demo_reports,
  count(*) as total_reports
from public.reports;

select
  channel,
  status,
  count(*) as delivery_count
from public.alert_deliveries
group by channel, status
order by channel, status;

-- =============================================================================
-- 2. OPTIONAL: Mark specific test references as sample/demo records (`is_demo = true`)
-- =============================================================================
-- Example (uncomment and replace references ONLY for records created during testing):
-- update public.reports
-- set is_demo = true,
--     updated_at = now()
-- where reference in ('PW-2026-0028', 'PW-2026-0029');
