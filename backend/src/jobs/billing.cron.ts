import cron, { ScheduledTask } from 'node-cron';
import { runAutomatedBilling } from '../services/billing.service';

/**
 * Schedules daily automated billing at 00:00.
 * Should only be invoked from `src/server.ts` (never `src/app.ts`) to keep tests isolated.
 */
export function initBillingCron(): ScheduledTask {
  const task = cron.schedule('0 0 * * *', async () => {
    try {
      const summary = await runAutomatedBilling(new Date());
      console.log('[Billing Cron] Automated billing completed:', summary);
    } catch (error) {
      console.error('[Billing Cron] Automated billing failed:', error);
    }
  });

  console.log('[Billing Cron] Scheduled daily automated billing at 00:00');
  return task;
}
