import { createApp } from './app.js';
import { env } from './config.js';
import { createPool } from './db/pool.js';

const pool = createPool();
const app = createApp({ pool });

app.listen(env.PORT, () => {
  console.log(`Harbor API listening on http://localhost:${env.PORT}`);
});
