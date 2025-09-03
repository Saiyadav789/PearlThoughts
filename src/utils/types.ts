export type SyncStatus = 'pending' | 'synced' | 'error';

export interface Task {
  id: string;
  title: string;
  description?: string | null;
  completed: boolean;
  created_at: string;
  updated_at: string;
  is_deleted: boolean;
  sync_status: SyncStatus;
  server_id?: string | null;
  last_synced_at?: string | null;
}

export type SyncOpType = 'create' | 'update' | 'delete';

export interface SyncQueueItem {
  id: number;
  op_type: SyncOpType;
  task_id: string;
  payload: string;
  attempts: number;
  created_at: string;
}

