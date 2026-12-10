import fs from 'node:fs/promises';
import { parse } from 'csv-parse/sync';
import { stringify } from 'csv-stringify/sync';

async function readCSV(file, headers) {
    const buffer = await fs.readFile(file);
    const text = new TextDecoder('utf-8', {
        fatal: true
    }).decode(buffer);

    const rows = parse(text, {
        bom: true,
        skip_empty_lines: true
    });

    const header = rows.shift();

    if (!header || JSON.stringify(header) !==
        JSON.stringify(headers)) {
        throw new Error('Invalid CSV header');
    }

    return rows;
}

function quantity(value, allowZero = false) {
    const n = Number(value);

    if (!/^[0-9]+$/.test(value) ||
        !Number.isSafeInteger(n) ||
        n < (allowZero ? 0 : 1)) {
        throw new Error('Invalid quantity: ' + value);
    }

    return n;
}

function safe(n) {
    if (!Number.isSafeInteger(n)) {
        throw new Error('Integer overflow');
    }
    return n;
}

function name(value) {
    if (!value || !value.trim()) {
        throw new Error('Empty component name');
    }
    return value;
}

export async function calculate(bomFile, ordersFile, stockFile) {
    const bom = await readCSV(bomFile,
        ['parent', 'component', 'quantity']);

    const orders = await readCSV(ordersFile,
        ['item', 'quantity']);

    const stockRows = await readCSV(stockFile,
        ['component', 'quantity']);

    const graph = new Map();
    const stock = new Map();
    const gross = new Map();
    const contributions = [];

    for (const [p, c, q] of bom) {
        const parent = name(p);
        const component = name(c);

        if (!graph.has(parent)) {
            graph.set(parent, []);
        }

        graph.get(parent).push({
            component,
            quantity: quantity(q)
        });
    }

    for (const [c, q] of stockRows) {
        const component = name(c);

        stock.set(component, safe(
            (stock.get(component) || 0) +
            quantity(q, true)
        ));
    }

    const active = new Set();
    const checked = new Set();

    function checkCycle(item) {
        if (active.has(item)) {
            throw new Error('Cycle detected: ' + item);
        }

        if (checked.has(item)) return;

        active.add(item);

        for (const edge of graph.get(item) || []) {
            checkCycle(edge.component);
        }

        active.delete(item);
        checked.add(item);
    }

    for (const item of graph.keys()) {
        checkCycle(item);
    }

    function expand(item, count, path) {
        const children = graph.get(item);
        const currentPath = [...path, item];

        if (!children || children.length === 0) {
            gross.set(item, safe(
                (gross.get(item) || 0) + count
            ));

            contributions.push({
                component: item,
                path: currentPath,
                quantity: count
            });

            return;
        }

        for (const edge of children) {
            expand(
                edge.component,
                safe(count * edge.quantity),
                currentPath
            );
        }
    }

    for (const [item, q] of orders) {
        expand(name(item), quantity(q), []);
    }

    const requirements = [];

    for (const [component, total] of gross) {
        const available = stock.get(component) || 0;

        requirements.push({
            component,
            gross: total,
            stock: available,
            net: Math.max(0, total - available)
        });
    }

    requirements.sort((a, b) =>
        a.component.localeCompare(b.component)
    );

    return { requirements, contributions };
}

export async function processFiles(files, outputDir) {
    const result = await calculate(...files);

    await fs.mkdir(outputDir, { recursive: true });

    const csv = stringify(result.requirements, {
        header: true,
        columns: ['component', 'gross', 'stock', 'net']
    });

    await fs.writeFile(
        outputDir + '/requirements.csv', csv
    );

    await fs.writeFile(
        outputDir + '/explanation.json',
        JSON.stringify(result, null, 2)
    );

    return result;
}
