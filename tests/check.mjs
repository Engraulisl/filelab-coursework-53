import { processFiles } from '../src/bom.mjs';

const result = await processFiles(
    [
        'fixtures/bom.csv',
        'fixtures/orders.csv',
        'fixtures/stock.csv'
    ],
    'test-results'
);

console.table(result.requirements);
