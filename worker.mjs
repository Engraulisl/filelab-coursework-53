import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

import {
    DATA_DIR,
    claimJob,
    succeedJob,
    failJob,
    recoverJobs
} from './src/db.mjs';

const concurrency = Number(
    process.env.CONCURRENCY || 1
);

const timeout = Number(
    process.env.JOB_TIMEOUT_MS || 120000
);

if (![1, 2].includes(concurrency) ||
    !Number.isSafeInteger(timeout) ||
    timeout <= 0) {
    throw new Error('Invalid worker configuration');
}

const active = new Map();
let stopping = false;

function log(event, id, extra = {}) {
    console.log(JSON.stringify({
        time: new Date().toISOString(),
        event,
        id,
        ...extra
    }));
}

function execute(job) {
    const dir = path.join(
        DATA_DIR, 'jobs', job.id
    );

    const child = spawn(
        process.execPath,
        [
            path.resolve('src/run-job.mjs'),
            dir
        ],
        {
            cwd: dir,
            shell: false,
            stdio: ['ignore', 'ignore', 'pipe']
        }
    );

    active.set(job.id, child);

    log('started', job.id, {
        pid: child.pid
    });

    let stderr = '';
    let timedOut = false;
    let spawnError = false;

    child.stderr.on('data', chunk => {
        stderr = (stderr + chunk.toString())
            .slice(0, 4096);
    });

    child.on('error', () => {
        spawnError = true;
    });

    const timer = setTimeout(() => {
        timedOut = true;
        child.kill('SIGKILL');
    }, timeout);

    child.on('close', async (code) => {
        clearTimeout(timer);

        try {
            if (timedOut) {
                throw new Error('Processing timeout');
            }

            if (stopping) {
                throw new Error('Worker interrupted');
            }

            if (spawnError || code !== 0) {
                throw new Error(
                    stderr.trim() || 'Processing failed'
                );
            }

            const results = [];

            for (const name of [
                'requirements.csv',
                'explanation.json'
            ]) {
                const stat = await fs.stat(
                    path.join(dir, 'output', name)
                );

                results.push({
                    name,
                    size: stat.size
                });
            }

            succeedJob(job.id, results);

            log('succeeded', job.id);
        } catch (error) {
            const errorCode = timedOut
                ? 'timeout'
                : stopping
                    ? 'interrupted'
                    : 'processing_error';

            failJob(
                job.id,
                errorCode,
                error.message
            );

            await fs.rm(
                path.join(dir, 'output.tmp'),
                {
                    recursive: true,
                    force: true
                }
            ).catch(() => {});

            log('failed', job.id, {
                reason: errorCode
            });
        } finally {
            active.delete(job.id);
        }
    });
}

function tick() {
    if (stopping) return;

    try {
        while (active.size < concurrency) {
            const job = claimJob();

            if (!job) break;

            execute(job);
        }
    } catch (error) {
        console.error(error.message);
    }
}

recoverJobs();

console.log(
    `Worker started: concurrency=${concurrency}, timeout=${timeout}`
);

const interval = setInterval(tick, 500);

tick();

function stop() {
    stopping = true;
    clearInterval(interval);

    for (const child of active.values()) {
        child.kill('SIGKILL');
    }
}

process.on('SIGTERM', stop);
process.on('SIGINT', stop);
