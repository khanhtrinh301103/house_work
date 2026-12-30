import { httpServerHandler } from 'cloudflare:node';
import { app } from './app';
import { processDue } from './jobs/process-due';

app.listen(3000);
const http = httpServerHandler({ port: 3000 });

// One Worker, two entry points: HTTP (Express) and Cron, sharing the same business modules.
export default {
  ...http,
  async scheduled(controller) {
    await processDue(Math.floor(controller.scheduledTime / 1000));
  },
} satisfies ExportedHandler<Env>;
