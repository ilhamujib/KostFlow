import 'dotenv/config';
import app from './app';
import { initBillingCron } from './jobs/billing.cron';

const PORT = Number(process.env.PORT) || 4000;

initBillingCron();

app.listen(PORT, () => {
  console.log(`KostFlow API server listening on port ${PORT}`);
});
