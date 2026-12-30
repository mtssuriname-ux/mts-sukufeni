import { handleSchedule } from '@vercel/schedules';
import { refreshCmeRate } from '../server/exchange-rate.js';

export const POST = handleSchedule(async ({ scheduledAt }) => {
  const { observedAt, saved, retrievedVia } = await refreshCmeRate();
  console.info('CME cash sale rate checked', {
    scheduledAt: scheduledAt.toISOString(),
    observedAt,
    saved,
    retrievedVia,
  });
});
