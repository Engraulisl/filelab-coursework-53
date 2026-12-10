import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

test('Job lifecycle', async () => {
    const dir = await fs.mkdtemp(
        path.join(os.tmpdir(), 'filelab-db-')
    );

    process.env.DATA_DIR = dir;

    const {
        db,
        createJob,
        getJob,
        claimJob,
        succeedJob,
        failJob,
        recoverJobs
    } = await import('../src/db.mjs');

    try {
        const job = createJob(['bom.csv']);
        assert.equal(job.status, 'queued');

        const running = claimJob();
        assert.equal(running.id, job.id);
        assert.equal(running.status, 'running');

        assert.equal(claimJob(), undefined);

        succeedJob(job.id, ['requirements.csv']);

        assert.equal(
            getJob(job.id).status,
            'succeeded'
        );

        const bad = createJob([]);
        claimJob();

        failJob(bad.id, 'invalid_input', 'Bad input');

        assert.equal(
            getJob(bad.id).status,
            'failed'
        );

        const interrupted = createJob([]);
        claimJob();
        recoverJobs();

        assert.equal(
            getJob(interrupted.id).error_code,
            'interrupted'
        );
    } finally {
        db.close();
        await fs.rm(dir, {
            recursive: true,
            force: true
        });
    }
});
