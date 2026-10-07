# Деплой TaskTreker

Сборка, обратный прокси, бэкапы и план отката миграций (SPEC §12).
Для локального запуска см. `README.md`.

## 1. Требования

- Node.js ≥ 20.11 (рекомендуется LTS 24), npm ≥ 10.
- Постоянный диск под SQLite-файл и каталог `backups/` (десятки мегабайт, не больше 1 ГБ на 100 000 задач).
- Домен и TLS-сертификат для HTTPS (например, Let's Encrypt + certbot).
- Один инстанс приложения на файл базы: SQLite не рассчитан на запись с нескольких хостов.

## 2. Переменные окружения

Берутся из `.env` (см. `.env.example`):

| Переменная | Обязательна | Назначение |
|---|---|---|
| `DATABASE_URL` | да | Путь к SQLite, например `file:./prod.db` (относительный путь считается от `prisma/`) |
| `AUTH_SECRET` | в production | Подпись сессионной cookie; генерация: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` |
| `SEED_PASSWORD` | только для seed | Пароль демо-пользователя при `npm run db:seed` |
| `BACKUP_KEEP` | нет | Сколько копий держать в `backups/` (по умолчанию 30) |

`.env` никогда не коммитится; на новом сервере файл создаётся вручную из `.env.example`.

## 3. Первичный деплой

```bash
git clone <репозиторий> tasktreker
cd tasktreker
npm ci                     # точная установка по package-lock.json
cp .env.example .env       # заполнить DATABASE_URL и AUTH_SECRET
npm run db:generate        # сгенерировать Prisma Client
npm run db:deploy          # применить миграции (prisma migrate deploy)
npm run db:seed            # только для демо-базы; на чистом проде можно пропустить
npm run build              # next build
npm start                  # next start, порт 3000 (меняется через PORT)
```

Проверка:

```bash
curl -fsS http://127.0.0.1:3000/api/v1/healthz
# {"status":"ok","service":"tasktreker","apiVersion":"v1","stage":"A","time":"..."}
```

Перед запуском на проде обязательно: `npm run verify` (typecheck + lint + тесты).

## 4. Автозапуск (systemd)

`/etc/systemd/system/tasktreker.service`:

```ini
[Unit]
Description=TaskTreker
After=network.target

[Service]
Type=simple
User=www-data
WorkingDirectory=/srv/tasktreker
EnvironmentFile=/srv/tasktreker/.env
ExecStart=/usr/bin/npm start
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now tasktreker
journalctl -u tasktreker -f   # логи приложения идут в stdout
```

Альтернатива без systemd: `pm2 start npm --name tasktreker -- start`.

## 5. Обратный прокси

Приложение отдаёт только HTTP на `127.0.0.1:3000`, TLS и сжатие — на прокси.

```nginx
server {
    listen 443 ssl http2;
    server_name tasks.example.com;

    ssl_certificate     /etc/letsencrypt/live/tasks.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/tasks.example.com/privkey.pem;

    client_max_body_size 1m;   # API принимает только JSON

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }
}

server {
    listen 80;
    server_name tasks.example.com;
    return 301 https://$host$request_uri;
}
```

`X-Real-IP` нужен приложению: по нему считается лимит попыток входа (SPEC 9).

## 6. Обновление релиза

```bash
cd /srv/tasktreker
sudo systemctl stop tasktreker
npm run db:backup                      # бэкап ДО любых миграций
git fetch --tags
git checkout v1.0.0-stage1             # или main
npm ci
npm run db:generate
npm run db:deploy                      # prisma migrate deploy
npm run verify
npm run build
sudo systemctl start tasktreker
curl -fsS http://127.0.0.1:3000/api/v1/healthz
```

Релизы помечаются тегами `v1.0.0-stage1`, `v1.0.0-stage2`, `v1.0.0-stage3` (SPEC §12);
статус этапов — в `docs/KNOWN_ISSUES.md`.

## 7. Бэкапы

Команда `npm run db:backup` (`scripts/backup.ts`):

1. делает `PRAGMA wal_checkpoint(TRUNCATE)` — дописывает WAL-журнал в основной файл;
2. копирует базу в `backups/tasktreker-<UTC-время>.db` (непустой WAL копируется рядом);
3. оставляет `BACKUP_KEEP` последних копий (по умолчанию 30), старые удаляет.

Расписание — ежедневно в 03:00 по времени сервера:

```cron
0 3 * * * cd /srv/tasktreker && /usr/bin/npm run db:backup >> /var/log/tasktreker-backup.log 2>&1
```

Плюс бэкап перед каждым обновлением (§6) и раз в месяц — копия каталога на другой хост:

```cron
30 3 1 * * rsync -a --delete /srv/tasktreker/backups/ backup@other-host:/backup/tasktreker/
```

Каталог `backups/` добавлен в `.gitignore` — копии не попадают в репозиторий.
Восстановление из бэкапа проверяется раз в месяц (§8, шаги 3–6).

## 8. Откат миграций

Prisma применяет миграции только вперёд (`prisma migrate deploy`), автоматического `down` нет.
Поэтому порядок фиксированный: **сначала бэкап, потом миграция** — без исключений.

**Откат приложения (код):**

1. `sudo systemctl stop tasktreker`
2. `git checkout <предыдущий тег>` → `npm ci` → `npm run db:generate` → `npm run build`
3. `sudo systemctl start tasktreker`, проверить `/api/v1/healthz`

**Откат базы (когда миграция изменила данные или структуру):**

1. Остановить приложение — иначе копия получится «прыгающей».
2. Выбрать бэкап: `ls -t /srv/tasktreker/backups/`
3. Заменить файл базы: `cp backups/tasktreker-<время>.db prisma/prod.db`; если рядом лежит
   такой же `-wal`, скопировать его тоже и удалить `prisma/prod.db-shm` (SQLite пересоздаст его сам).
4. Откатить код на тег без этой миграции (см. выше) — иначе приложение упадёт на несовместимой схеме.
5. Запустить и проверить `healthz` и сценарий входа.

**Миграция упала на середине** (`prisma migrate deploy` прерван):

1. Не перезапускать deploy «ещё раз на всякий случай» — посмотреть состояние:
   `npx prisma migrate status`
2. Если часть миграции применилась, пометить её откатённой:
   `npx prisma migrate resolve --rolled-back <имя_миграции>`
3. Восстановить бэкап (шаги выше), исправить миграцию и повторить обновление.

**Важно:** деструктивные миграции (`DROP TABLE`/`DROP COLUMN`) уничтожают данные необратимо —
единственный способ их вернуть файл из `backups/`. Ручные правки SQL в прод-базе без бэкапа запрещены.

## 9. Логи и мониторинг

- Приложение пишет в stdout/stderr: `journalctl -u tasktreker -f` (или PM2-логи).
- Ошибки API уровня 500 логируются с префиксом `[api] внутренняя ошибка`.
- Простейший чек: раз в минуту `curl -fsS .../api/v1/healthz` (при недоступности БД отвечает 503).
- Перед мержем — `npm run verify`, перед релизом — `npm run build`.

## 10. Чек-лист релиза

- [ ] `npm run verify` зелёный
- [ ] `npm run build` проходит
- [ ] `npm run db:backup` выполнен
- [ ] миграции применены (`npm run db:deploy`), `npx prisma migrate status` — без ошибок
- [ ] `/api/v1/healthz` отвечает `ok`
- [ ] релиз помечен тегом `v1.0.0-stageN`
- [ ] `docs/API.md` перегенерирован (`npm run docs:api`), если менялись Zod-схемы
