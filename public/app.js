const form = document.getElementById('job-form');
const message = document.getElementById('message');
const jobsContainer = document.getElementById('jobs');
const submitButton = document.getElementById('submit-button');

const statuses = {
    queued: 'В очереди',
    running: 'Выполняется',
    succeeded: 'Выполнено',
    failed: 'Ошибка'
};

function element(tag, text, className) {
    const node = document.createElement(tag);

    if (text !== undefined) {
        node.textContent = text;
    }

    if (className) {
        node.className = className;
    }

    return node;
}

async function request(url, options) {
    const response = await fetch(url, options);

    if (!response.ok) {
        const data = await response.json().catch(() => ({}));

        throw new Error(
            data.error?.message || `HTTP ${response.status}`
        );
    }

    return response.json();
}

form.addEventListener('submit', async event => {
    event.preventDefault();

    submitButton.disabled = true;
    message.textContent = 'Отправка задания...';
    message.className = '';

    try {
        const data = new FormData();

        for (const name of ['bom', 'orders', 'stock']) {
            const file = document.getElementById(name).files[0];

            if (!file) {
                throw new Error('Выберите все три файла');
            }

            if (!file.name.toLowerCase().endsWith('.csv')) {
                throw new Error('Допускаются только CSV-файлы');
            }

            if (file.size > 10 * 1024 * 1024) {
                throw new Error('Размер файла превышает 10 МиБ');
            }

            data.append('files', file, `${name}.csv`);
        }

        data.append('params', '{}');

        const job = await request('/api/jobs', {
            method: 'POST',
            body: data
        });

        message.textContent = `Задание создано: ${job.id}`;
        message.style.color = '#6ee7b7';

        form.reset();
        await loadJobs();

    } catch (error) {
        message.textContent = error.message;
        message.style.color = '#fca5a5';

    } finally {
        submitButton.disabled = false;
    }
});

function renderTable(requirements) {
    const wrapper = element('div');
    wrapper.style.overflowX = 'auto';

    const table = element('table');
    const head = element('thead');
    const header = element('tr');

    for (const name of [
        'Компонент',
        'Потребность',
        'Остаток',
        'К закупке'
    ]) {
        header.append(element('th', name));
    }

    head.append(header);
    table.append(head);

    const body = element('tbody');

    for (const item of requirements) {
        const row = element('tr');

        row.append(element('td', item.component));
        row.append(element('td', item.gross));
        row.append(element('td', item.stock));

        const net = element('td', item.net);
        net.style.color = item.net > 0
            ? '#fbbf24'
            : '#6ee7b7';

        net.style.fontWeight = 'bold';

        row.append(net);
        body.append(row);
    }

    table.append(body);
    wrapper.append(table);

    return wrapper;
}

async function renderJob(job) {
    const card = element('article', undefined, 'job');

    card.append(element('h3', `Задание ${job.id}`));

    card.append(element(
        'span',
        statuses[job.state] || job.state,
        `status ${job.state}`
    ));

    card.append(element(
        'p',
        `Создано: ${new Date(job.createdAt).toLocaleString('ru-RU')}`
    ));

    if (job.startedAt && job.finishedAt) {
        const duration =
            new Date(job.finishedAt) - new Date(job.startedAt);

        card.append(element(
            'p',
            `Время обработки: ${duration} мс`
        ));
    }

    if (job.error) {
        card.append(element(
            'p',
            `${job.error.code}: ${job.error.message}`,
            'error'
        ));
    }

    if (job.state === 'succeeded') {
        const report = job.results.find(
            file => file.name === 'explanation.json'
        );

        if (report) {
            try {
                const data = await request(report.url);
                card.append(renderTable(data.requirements));

            } catch (error) {
                card.append(element(
                    'p',
                    'Не удалось загрузить таблицу результатов',
                    'error'
                ));
            }
        }

        const links = element('p');

        for (const file of job.results) {
            const link = element('a', `Скачать ${file.name}`);

            link.href = file.url;
            link.download = file.name;
            link.style.display = 'inline-block';
            link.style.marginRight = '20px';

            links.append(link);
        }

        card.append(links);
    }

    return card;
}

let loading = false;

async function loadJobs() {
    if (loading) return;

    loading = true;

    try {
        const data = await request('/api/jobs');
        const fragment = document.createDocumentFragment();

        if (data.jobs.length === 0) {
            fragment.append(element('p', 'Заданий пока нет'));
        }

        for (const job of data.jobs) {
            fragment.append(await renderJob(job));
        }

        jobsContainer.replaceChildren(fragment);

    } catch (error) {
        jobsContainer.textContent =
            `Ошибка загрузки заданий: ${error.message}`;

    } finally {
        loading = false;
    }
}

loadJobs();
setInterval(loadJobs, 3000);
