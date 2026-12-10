import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { calculate } from '../src/bom.mjs';

async function run(bom, orders, stock) {
    const dir = await fs.mkdtemp(
        path.join(os.tmpdir(), 'bom-test-')
    );

    try {
        const files = [
            path.join(dir, 'bom.csv'),
            path.join(dir, 'orders.csv'),
            path.join(dir, 'stock.csv')
        ];

        await fs.writeFile(files[0],
            'parent,component,quantity\n' + bom);

        await fs.writeFile(files[1],
            'item,quantity\n' + orders);

        await fs.writeFile(files[2],
            'component,quantity\n' + stock);

        return await calculate(...files);
    } finally {
        await fs.rm(dir, {
            recursive: true,
            force: true
        });
    }
}

test('Control example', async () => {
    const result = await run(
        'P,A,2\nP,B,1\nA,X,3\nB,X,1\nB,Y,2\n',
        'P,2\n',
        'X,10\nY,1\n'
    );

    assert.deepEqual(result.requirements, [
        { component: 'X', gross: 14, stock: 10, net: 4 },
        { component: 'Y', gross: 4, stock: 1, net: 3 }
    ]);

    assert.deepEqual(
        result.contributions.map(x => x.quantity),
        [12, 2, 4]
    );
});

test('Cycle detection', async () => {
    await assert.rejects(
        run('A,B,1\nB,A,1\n', 'A,1\n', ''),
        /Cycle detected/
    );
});

test('Excess stock', async () => {
    const result = await run(
        'P,X,2\n', 'P,1\n', 'X,10\n'
    );

    assert.equal(result.requirements[0].net, 0);
});

test('Integer overflow', async () => {
    await assert.rejects(
        run(
            'P,X,9007199254740991\n',
            'P,2\n',
            ''
        ),
        /Integer overflow/
    );
});

test('Invalid quantity', async () => {
    await assert.rejects(
        run('P,X,-2\n', 'P,1\n', ''),
        /Invalid quantity/
    );
});

test('Leaf component order', async () => {
    const result = await run(
        '', 'X,5\n', 'X,2\n'
    );

    assert.equal(result.requirements[0].net, 3);
});

test('Multiple orders', async () => {
    const result = await run(
        'P,X,2\n', 'P,3\nP,4\n', 'X,0\n'
    );

    assert.equal(result.requirements[0].gross, 14);
});

test('Missing stock', async () => {
    const result = await run(
        'P,X,3\n', 'P,2\n', ''
    );

    assert.equal(result.requirements[0].stock, 0);
    assert.equal(result.requirements[0].net, 6);
});
