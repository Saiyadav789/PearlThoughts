import { getDb } from '../db/connection.js';
import { Task } from '../utils/types.js';

const MAX_RETRIES = 3;
const BATCH_SIZE = Number(process.env.BATCH_SIZE || 50);

function nowIso() {
  return new Date().toISOString();
}

export type SyncRunResult = {
  processed: number;
  succeeded: number;
  failed: number;
  conflicts: number;
};

export function getSyncStatus() {
  const db = getDb();
  const queued = db.prepare(`SELECT COUNT(*) as c FROM sync_queue`).get().c as number;
  return { queued };
}

export function syncOnce(): SyncRunResult {
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM sync_queue ORDER BY id LIMIT ?`)
    .all(BATCH_SIZE) as any[];
  let processed = 0,
    succeeded = 0,
    failed = 0,
    conflicts = 0;

  const transaction = db.transaction((batch: any[]) => {
    for (const item of batch) {
      processed += 1;
      try {
        const payload: Task = JSON.parse(item.payload);
        const outcome = applyToRemote(item.op_type, payload);
        if (outcome === 'conflict-local-wins' || outcome === 'conflict-remote-wins') {
          conflicts += 1;
        }
        // mark task as synced when not deleted or remote accepted deletion
        const markSyncedStmt = db.prepare(
          `UPDATE tasks SET sync_status='synced', server_id=COALESCE(server_id, ?), last_synced_at=? WHERE id=?`
        );
        markSyncedStmt.run(payload.server_id ?? payload.id, nowIso(), payload.id);

        db.prepare(`DELETE FROM sync_queue WHERE id=?`).run(item.id);
        succeeded += 1;
      } catch (err) {
        const attempts = (item.attempts as number) + 1;
        if (attempts >= MAX_RETRIES) {
          // mark task as error and drop from queue
          db.prepare(`UPDATE tasks SET sync_status='error' WHERE id=?`).run(item.task_id);
          db.prepare(`DELETE FROM sync_queue WHERE id=?`).run(item.id);
        } else {
          db.prepare(`UPDATE sync_queue SET attempts=? WHERE id=?`).run(attempts, item.id);
        }
        failed += 1;
      }
    }
  });

  transaction(rows);

  return { processed, succeeded, failed, conflicts };
}

// Simulated remote: uses table remote_tasks as the server state
function applyToRemote(
  op: 'create' | 'update' | 'delete',
  task: Task
): 'ok' | 'conflict-local-wins' | 'conflict-remote-wins' {
  const db = getDb();
  const remote = db.prepare(`SELECT * FROM remote_tasks WHERE server_id=?`).get(task.server_id ?? task.id);
  if (!remote) {
    if (op === 'delete') {
      // nothing to delete remotely
      return 'ok';
    }
    db.prepare(
      `INSERT INTO remote_tasks (server_id, title, description, completed, created_at, updated_at, is_deleted)
       VALUES (@server_id, @title, @description, @completed, @created_at, @updated_at, @is_deleted)`
    ).run({
      server_id: task.server_id ?? task.id,
      title: task.title,
      description: task.description ?? null,
      completed: task.completed ? 1 : 0,
      created_at: task.created_at,
      updated_at: task.updated_at,
      is_deleted: task.is_deleted ? 1 : 0,
    });
    return 'ok';
  }

  // conflict resolution: last-write-wins on updated_at
  const localNewer = new Date(task.updated_at).getTime() >= new Date(remote.updated_at).getTime();
  if (localNewer) {
    if (op === 'delete') {
      db.prepare(`UPDATE remote_tasks SET is_deleted=1, updated_at=? WHERE server_id=?`).run(task.updated_at, task.server_id ?? task.id);
    } else {
      db.prepare(
        `UPDATE remote_tasks SET title=@title, description=@description, completed=@completed, updated_at=@updated_at, is_deleted=@is_deleted WHERE server_id=@server_id`
      ).run({
        server_id: task.server_id ?? task.id,
        title: task.title,
        description: task.description ?? null,
        completed: task.completed ? 1 : 0,
        updated_at: task.updated_at,
        is_deleted: task.is_deleted ? 1 : 0,
      });
    }
    logConflictIfNeeded(task.id, task.server_id ?? task.id, task.updated_at, remote.updated_at, 'local', !timestampsEqual(task.updated_at, remote.updated_at));
    return 'conflict-local-wins';
  } else {
    // remote wins: update local to remote state
    const winner = db.prepare(`SELECT * FROM remote_tasks WHERE server_id=?`).get(task.server_id ?? task.id);
    db.prepare(
      `UPDATE tasks SET title=@title, description=@description, completed=@completed, updated_at=@updated_at, is_deleted=@is_deleted, sync_status='synced' WHERE id=@id`
    ).run({
      id: task.id,
      title: winner.title,
      description: winner.description,
      completed: winner.completed,
      updated_at: winner.updated_at,
      is_deleted: winner.is_deleted,
    });
    logConflictIfNeeded(task.id, task.server_id ?? task.id, task.updated_at, remote.updated_at, 'remote', !timestampsEqual(task.updated_at, remote.updated_at));
    return 'conflict-remote-wins';
  }
}

function timestampsEqual(a: string, b: string) {
  return new Date(a).getTime() === new Date(b).getTime();
}

function logConflictIfNeeded(
  taskId: string,
  serverId: string,
  localUpdatedAt: string,
  remoteUpdatedAt: string,
  winner: 'local' | 'remote',
  shouldLog: boolean
) {
  if (!shouldLog) return;
  const db = getDb();
  db.prepare(
    `INSERT INTO sync_conflicts (task_id, server_id, local_updated_at, remote_updated_at, resolved_winner, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(taskId, serverId, localUpdatedAt, remoteUpdatedAt, winner, nowIso());
}


