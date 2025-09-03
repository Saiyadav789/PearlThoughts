import 'dotenv/config';
import express from 'express';
import tasksRouter from './routes/tasks.js';
import syncRouter from './routes/sync.js';
import { initDatabase } from './db/init.js';

const app = express();
app.use(express.json());

app.use('/api/tasks', tasksRouter);
app.use('/api/sync', syncRouter);

const port = process.env.PORT ? Number(process.env.PORT) : 3000;

initDatabase();

app.listen(port, () => {
  console.log(`Server listening on port ${port}`);
});

export default app;

