import fs from 'node:fs/promises';
import path from 'node:path';
import { processFiles } from './bom.mjs';

const dir = process.argv[2];

try {
    const input = path.join(dir, 'input');
    const temp = path.join(dir, 'output.tmp');
    const output = path.join(dir, 'output');

    await processFiles(
        [
            path.join(input, 'bom.csv'),
            path.join(input, 'orders.csv'),
            path.join(input, 'stock.csv')
        ],
        temp
    );

    await fs.rename(temp, output);

    process.exitCode = 0;
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
