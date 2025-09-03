import { Router } from 'express';
import { getSyncStatus, syncOnce } from '../services/syncService.js';

const router = Router();

router.post('/trigger', (req, res) => {
  const result = syncOnce();
  res.json({ started: true, result });
});

router.post('/batch', (req, res) => {
  const result = syncOnce();
  res.json(result);
});

router.get('/status', (req, res) => {
  res.json(getSyncStatus());
});

export default router;

