Инструкция по развёртыванию FileLab

1. Системные требования

- Ubuntu Linux.
- Node.js 24.
- npm.
- Nginx.
- systemd.

2. Установка зависимостей

Перейти в каталог проекта и выполнить:

npm ci

3. Проверка приложения

npm test

Все 9 автоматических тестов должны завершиться успешно.

4. Настройка системных служб

Перед установкой необходимо проверить параметры
User, Group, WorkingDirectory и ExecStart
в файлах каталога deploy.

Они должны соответствовать имени пользователя,
расположению проекта и пути к Node.js.

sudo cp deploy/filelab-api.service /etc/systemd/system/
sudo cp deploy/filelab-worker.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now filelab-api
sudo systemctl enable --now filelab-worker

5. Настройка Nginx

sudo cp deploy/nginx-filelab.conf /etc/nginx/sites-available/filelab

На отдельном учебном сервере отключить стандартный
сайт Nginx, если он активирован:

sudo unlink /etc/nginx/sites-enabled/default

Активировать конфигурацию FileLab:

sudo ln -s /etc/nginx/sites-available/filelab /etc/nginx/sites-enabled/filelab

sudo nginx -t
sudo systemctl enable nginx
sudo systemctl reload nginx

6. Проверка работоспособности

systemctl is-active nginx filelab-api filelab-worker

curl http://127.0.0.1/api/health

Ожидаемый ответ:

{"status":"ok","version":"1.0.0","topic":"53"}

7. Использование приложения

Открыть в браузере IP-адрес сервера.
Загрузить файлы bom.csv, orders.csv и stock.csv.
Нажать кнопку "Выполнить расчёт".
Дождаться завершения обработки задания.
Просмотреть таблицу и скачать результаты.

Примеры исходных файлов находятся в каталоге fixtures.

8. Просмотр журналов

sudo journalctl -u filelab-api -n 50 --no-pager
sudo journalctl -u filelab-worker -n 50 --no-pager

9. Архитектура развёртывания

Nginx принимает HTTP-запросы на порту 80
и перенаправляет их на локальный API-сервер
127.0.0.1:3000.

Фоновый обработчик выполняет расчёт заданий.
Автоматический запуск обеспечивается systemd.

Версия приложения: 1.0.0.
Тема курсовой работы: 53.
