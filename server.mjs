import express from 'express';
import multer from 'multer';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import {
    DATA_DIR,
    createJob,
    getJob,
    listJobs
} from './src/db.mjs';

const app = express();
const PORT = Number(process.env.PORT || 3000);

const expected = [
    'bom.csv',
    'orders.csv',
    'stock.csv'
];

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 10 * 1024 * 1024,
        files: 3,
        fields: 1,
        fieldSize: 4096,
        parts: 4
    }
});

function log(event, id) {
    console.log(JSON.stringify({
        time: new Date().toISOString(),
        event,
        id
    }));
}

function describe(job) {
    const results = job.status === 'succeeded'
        ? JSON.parse(job.result_files || '[]')
        : [];

    return {
        id: job.id,
        state: job.status,
        createdAt: job.created_at,
        startedAt: job.started_at,
        finishedAt: job.finished_at,
        params: JSON.parse(job.params),
        inputFiles: JSON.parse(job.input_files),
        error: job.error_code ? {
            code: job.error_code,
            message: job.error_message
        } : null,
        results: results.map(file => ({
            name: file.name,
            size: file.size,
            url: `/api/jobs/${job.id}/results/${file.name}`
        }))
    };
}

app.use(express.static(path.resolve('public')));

app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        version: '1.0.0',
        topic: '53'
    });
});

app.post('/api/jobs',
    upload.array('files', 3),
    async (req, res, next) => {
        let params;

        try {
            params = JSON.parse(req.body.params ?? '{}');

            if (!params ||
                typeof params !== 'object' ||
                Array.isArray(params) ||
                Object.keys(params).length !== 0) {
                throw new Error();
            }
        } catch {
            return res.status(400).json({
                error: {
                    code: 'invalid_params',
                    message: 'Expected empty JSON object'
                }
            });
        }

        const files = req.files || [];

        if (files.length !== 3 ||
            !expected.every(name =>
                files.some(f => f.originalname === name)
            )) {
            return res.status(400).json({
                error: {
                    code: 'invalid_files',
                    message: 'Required: bom.csv, orders.csv, stock.csv'
                }
            });
        }

        const id = randomUUID();
        const dir = path.join(DATA_DIR, 'jobs', id);
        const input = path.join(dir, 'input');

        let accepted = false;

        try {
            await fs.mkdir(input, {
                recursive: true
            });

            const metadata = [];

            for (const name of expected) {
                const file = files.find(
                    f => f.originalname === name
                );

                await fs.writeFile(
                    path.join(input, name),
                    file.buffer
                );

                metadata.push({
                    name,
                    size: file.size
                });
            }

            createJob(metadata, params, id);
            accepted = true;

            log('accepted', id);

            res.status(202).json({
                id,
                state: 'queued'
            });
        } catch (error) {
            if (!accepted) {
                await fs.rm(dir, {
                    recursive: true,
                    force: true
                }).catch(console.error);
            }

            next(error);
        }
    }
);

app.get('/api/jobs', (req, res) => {
    res.json({
        jobs: listJobs().slice(0, 100).map(describe)
    });
});

app.get('/api/jobs/:id', (req, res) => {
    const job = getJob(req.params.id);

    if (!job) {
        return res.status(404).json({
            error: {
                code: 'not_found',
                message: 'Job not found'
            }
        });
    }

    res.json(describe(job));
});

app.get('/api/jobs/:id/results/:name',
    (req, res, next) => {
        const job = getJob(req.params.id);
        const name = req.params.name;

        if (!job || job.status !== 'succeeded' ||
            !['requirements.csv', 'explanation.json']
                .includes(name)) {
            return res.status(404).json({
                error: {
                    code: 'not_found',
                    message: 'Result not available'
                }
            });
        }

        const files = JSON.parse(job.result_files || '[]');

        if (!files.some(f => f.name === name)) {
            return res.status(404).json({
                error: {
                    code: 'not_found',
                    message: 'Result not found'
                }
            });
        }

        const file = path.join(
            DATA_DIR, 'jobs', job.id, 'output', name
        );

        res.download(file, name, error => {
            if (error) next(error);
        });
    }
);

app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);

    if (err instanceof multer.MulterError) {
        return res.status(
            err.code === 'LIMIT_FILE_SIZE' ? 413 : 400
        ).json({
            error: {
                code: err.code,
                message: err.message
            }
        });
    }

    console.error(err.message);

    res.status(err.status === 404 ? 404 : 500).json({
        error: {
            code: 'server_error',
            message: 'Request could not be completed'
        }
    });
});

app.listen(PORT, '127.0.0.1', () => {
    console.log(`FileLab API: http://127.0.0.1:${PORT}`);
});
