import { getDb } from '../db/connection.js';
import { Task } from '../utils/types.js';
import { v4 as uuidv4 } from 'uuid';

function nowIso() {
  return new Date().toISOString();
}

export function listTasks(): Task[] {
  const db = getDb();
  const stmt = db.prepare(
    `SELECT id, title, description, completed, created_at, updated_at, is_deleted, sync_status, server_id, last_synced_at
     FROM tasks WHERE is_deleted = 0`
  );
  const rows = stmt.all();
  return rows.map((r: any) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    completed: !!r.completed,
    created_at: r.created_at,
    updated_at: r.updated_at,
    is_deleted: !!r.is_deleted,
    sync_status: r.sync_status,
    server_id: r.server_id,
    last_synced_at: r.last_synced_at,
  }));
}

export function getTask(id: string): Task | null {
  const db = getDb();
  const stmt = db.prepare(
    `SELECT id, title, description, completed, created_at, updated_at, is_deleted, sync_status, server_id, last_synced_at
     FROM tasks WHERE id = ?`
  );
  const r = stmt.get(id);
  if (!r) return null;
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    completed: !!r.completed,
    created_at: r.created_at,
    updated_at: r.updated_at,
    is_deleted: !!r.is_deleted,
    sync_status: r.sync_status,
    server_id: r.server_id,
    last_synced_at: r.last_synced_at,
  };
}

export function createTask(input: {
  title: string;
  description?: string | null;
  completed?: boolean;
}): Task {
  const db = getDb();
  const id = uuidv4();
  const createdAt = nowIso();
  const updatedAt = createdAt;
  const completed = input.completed ?? false;
  db.prepare(
    `INSERT INTO tasks (id, title, description, completed, created_at, updated_at, is_deleted, sync_status)
     VALUES (@id, @title, @description, @completed, @created_at, @updated_at, 0, 'pending')`
  ).run({
    id,
    title: input.title,
    description: input.description ?? null,
    completed: completed ? 1 : 0,
    created_at: createdAt,
    updated_at: updatedAt,
  });

  queueSync('create', id);

  return getTask(id)!;
}

export function updateTask(
  id: string,
  input: Partial<Pick<Task, 'title' | 'description' | 'completed' | 'is_deleted'>>
): Task | null {
  const db = getDb();
  const existing = getTask(id);
  if (!existing) return null;
  const updatedAt = nowIso();
  const newTitle = input.title ?? existing.title;
  const newDesc = input.description ?? existing.description ?? null;
  const newCompleted = input.completed ?? existing.completed;
  const newIsDeleted = input.is_deleted ?? existing.is_deleted;

  db.prepare(
    `UPDATE tasks SET title=@title, description=@description, completed=@completed,
      updated_at=@updated_at, is_deleted=@is_deleted, sync_status='pending'
      WHERE id=@id`
  ).run({
    id,
    title: newTitle,
    description: newDesc,
    completed: newCompleted ? 1 : 0,
    updated_at: updatedAt,
    is_deleted: newIsDeleted ? 1 : 0,
  });

  queueSync('update', id);
  return getTask(id);
}

export function softDeleteTask(id: string): boolean {
  const db = getDb();
  const existing = getTask(id);
  if (!existing) return false;
  const updatedAt = nowIso();
  db.prepare(
    `UPDATE tasks SET is_deleted=1, updated_at=@updated_at, sync_status='pending' WHERE id=@id`
  ).run({ id, updated_at: updatedAt });
  queueSync('delete', id);
  return true;
}

function queueSync(op: 'create' | 'update' | 'delete', taskId: string) {
  const db = getDb();
  const task = getTask(taskId);
  if (!task) return;
  db.prepare(
    `INSERT INTO sync_queue (op_type, task_id, payload, created_at) VALUES (@op_type, @task_id, @payload, @created_at)`
  ).run({
    op_type: op,
    task_id: taskId,
    payload: JSON.stringify(task),
    created_at: nowIso(),
  });
}


