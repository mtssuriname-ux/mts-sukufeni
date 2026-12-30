import { neon } from '@neondatabase/serverless';
import { handleSchedule } from '@vercel/schedules';
import { retryRegistrationNotifications } from '../server/registration-notifications.js';

export const POST = handleSchedule(async () => {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('Registration notifications require DATABASE_URL');
  await retryRegistrationNotifications(neon(databaseUrl));
});
