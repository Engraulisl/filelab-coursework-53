import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { randomUUID } from 'node:crypto';

export const DATA_DIR = resolve(
    process.env.DATA_DIR || 'data'
);

mkdirSync(join(DATA_DIR, 'jobs'), {
    recursive: true
});

export const db = new DatabaseSync(
    join(DATA_DIR, 'jobs.sqlite')
);

db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS jobs (
        id TEXT PRIMARY KEY,
        status TEXT NOT NULL DEFAULT 'queued'
            CHECK (status IN (
                'queued',
                'running',
                'succeeded',
                'failed'
            )),
        created_at TEXT NOT NULL,
        started_at TEXT,
        finished_at TEXT,
        params TEXT NOT NULL DEFAULT '{}',
        input_files TEXT NOT NULL,
        result_files TEXT,
        error_code TEXT,
        error_message TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_jobs_queue
        ON jobs(status, created_at, id);
`);

function now() {
    return new Date().toISOString();
}

export function createJob(files, params = {}, id = randomUUID()) {
    db.prepare(`
        INSERT INTO jobs (
            id, status, created_at,
            input_files, params
        )
        VALUES (?, 'queued', ?, ?, ?)
    `).run(
        id,
        now(),
        JSON.stringify(files),
        JSON.stringify(params)
    );

    return getJob(id);
}

export function getJob(id) {
    return db.prepare(`
        SELECT * FROM jobs WHERE id = ?
    `).get(id);
}

export function listJobs() {
    return db.prepare(`
        SELECT * FROM jobs
        ORDER BY created_at DESC, id DESC
    `).all();
}

export function claimJob() {
    return db.prepare(`
        UPDATE jobs
        SET status = 'running',
            started_at = ?
        WHERE id = (
            SELECT id FROM jobs
            WHERE status = 'queued'
            ORDER BY created_at, id
            LIMIT 1
        )
        AND status = 'queued'
        RETURNING *
    `).get(now());
}

export function succeedJob(id, files) {
    return db.prepare(`
        UPDATE jobs
        SET status = 'succeeded',
            finished_at = ?,
            result_files = ?
        WHERE id = ? AND status = 'running'
    `).run(now(), JSON.stringify(files), id);
}

export function failJob(id, code, message) {
    return db.prepare(`
        UPDATE jobs
        SET status = 'failed',
            finished_at = ?,
            error_code = ?,
            error_message = ?
        WHERE id = ? AND status = 'running'
    `).run(now(), code, message, id);
}

export function recoverJobs() {
    return db.prepare(`
        UPDATE jobs
        SET status = 'failed',
            finished_at = ?,
            error_code = 'interrupted',
            error_message = 'Worker interrupted'
        WHERE status = 'running'
    `).run(now());
}
