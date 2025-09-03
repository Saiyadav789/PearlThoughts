import { Router } from 'express';
import { z } from 'zod';
import { createTask, getTask, listTasks, softDeleteTask, updateTask } from '../services/taskService.js';

const router = Router();

router.get('/', (req, res) => {
  res.json(listTasks());
});

router.get('/:id', (req, res) => {
  const task = getTask(req.params.id);
  if (!task) return res.status(404).json({ error: 'Task not found' });
  res.json(task);
});

const createSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  completed: z.boolean().optional(),
});

router.post('/', (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const task = createTask(parsed.data);
  res.status(201).json(task);
});

const updateSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  completed: z.boolean().optional(),
});

router.put('/:id', (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const task = updateTask(req.params.id, parsed.data);
  if (!task) return res.status(404).json({ error: 'Task not found' });
  res.json(task);
});

router.delete('/:id', (req, res) => {
  const ok = softDeleteTask(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Task not found' });
  res.status(204).send();
});

export default router;

