# Действующий сервер «Таблицы Входа»

[На главную](../README.md) · [Инструкция по Docker](docker.md) · [База данных](database.md)

Сайт [sheets.razevpn.com](https://sheets.razevpn.com) работает через Docker Compose в `/opt/tablitsa-docker`. Контейнеры `web`, `api` и `db` обслуживают сайт и текущую базу; `migrate` применяется при запуске и затем завершается. Дополнительный контейнер `gateway`, описанный в `compose.gateway.yaml` и `gateway.conf`, принимает локальный трафик на портах 8088 и 8443, обслуживает HTTPS и перенаправляет запросы на `web`. Внешний HAProxy направляет на него запросы домена и также обслуживает другие настройки сервера.

Рабочие настройки находятся в `/opt/tablitsa-docker/.env.docker`; этот файл в Git не отправляется. По просьбе владельца пароль серверной базы также указан в `.env.docker.example`, поэтому доступ к репозиторию нужно ограничивать. База хранится в Docker volume `tablitsa-docker_postgres_data`; она переживает обычную остановку или пересоздание контейнера. Установленная ранее системная база `sheets_prod` осталась как прежняя копия на момент переноса; после переключения новые данные пишутся в Docker-базу и старая копия не синхронизируется.

Бывшие службы приложения `sheets-api` и `sheets-web` остановлены и отключены от автозапуска. Системный PostgreSQL намеренно не удалён и может использоваться другими сервисами. После обновления сертификата системный Certbot выполняет `/etc/letsencrypt/renewal-hooks/deploy/sheets-reload.sh`, который перечитывает сертификат в контейнере `gateway`. На сервере также настроен файл подкачки `/swapfile-sheets` для сборки на машине с небольшим объёмом памяти.

## Проверка и управление

На сервере:

```bash
cd /opt/tablitsa-docker
docker compose --env-file .env.docker -f compose.yaml -f compose.gateway.yaml ps
docker compose --env-file .env.docker -f compose.yaml -f compose.gateway.yaml logs --tail=100 migrate api web gateway
curl -fsS https://sheets.razevpn.com/api/v1/health
```

Используйте **оба** Compose-файла при управлении этой установкой, чтобы не потерять конфигурацию HTTPS-шлюза. `docker` включён в автозапуск, а контейнеры настроены на автоматический перезапуск. Текущий каталог был развёрнут из архива исходного кода, поэтому сам по себе не является Git-клоном и не обновляется автоматически из GitHub.

Перед обновлением подготовьте проверенную версию кода, создайте резервную копию и предусмотрите возможность отката, учитывая изменения структуры базы. После размещения файлов и проверки настроек для сборки используются оба файла:

```bash
docker compose --env-file .env.docker -f compose.yaml -f compose.gateway.yaml up -d --build
```

Не перезаписывайте `.env.docker`, не удаляйте volume и не выполняйте `down -v`. На сервере ограничены память и свободное место; контролируйте `free -h` и `df -h /` перед сборкой.

## Резервные копии

При переносе сохранена копия старой базы `/var/backups/tablitsa-vhoda/pre-docker-final.dump`. Это снимок на момент переноса, а не постоянно обновляемая копия. Создать новый архив текущей Docker-базы:

```bash
cd /opt/tablitsa-docker
docker compose --env-file .env.docker -f compose.yaml -f compose.gateway.yaml exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > sheets-backup.dump
chmod 600 sheets-backup.dump
```

Перенесите архив в защищённое хранилище вне этого сервера и проверяйте восстановление отдельно. Автоматическое резервное копирование этой командой не настраивается.
