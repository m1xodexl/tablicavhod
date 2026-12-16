# API: как сайт получает и меняет данные

[На главную](../README.md) · [Общий гайд](guide.md) · [База данных](database.md)

## Что такое API

API — набор адресов, по которым сайт просит сервер выполнить действие. Например, `GET` получает информацию, `POST` создаёт или запускает действие, `PATCH` меняет часть записи, `DELETE` удаляет или архивирует её в зависимости от метода. Базовый путь — `/api/v1`. Локально: `http://localhost:3001/api/v1`; на сайте путь добавляется к домену, например `https://sheets.razevpn.com/api/v1/health`.

API работает с JSON, проверяет входные данные и права, обращается к PostgreSQL, выполняет нужные вычисления и возвращает ответ. Тело запроса и ответа зависит от метода. Денежные значения нередко возвращаются строками, чтобы сохранить точность: например `"125.0000"`, а не обязательно числом JSON.

## Как проверить работу

```bash
curl https://sheets.razevpn.com/api/v1/health
```

Успешный ответ содержит `status: "ok"`, `database: "connected"`, `sandboxMode` и время. Проверка выполняет запрос к базе, но не гарантирует, что каждая функция системы работает. В процессе разработки документация Swagger находится на `http://localhost:3001/docs`: в ней видны маршруты, хотя схемы некоторых тел запросов могут быть неполными. На рабочем домене доступность `/docs` зависит от настроек сервера.

## Вход и токен

1. `GET /employees` возвращает доступные профили для выбора. У каждого есть идентификатор `id`.
2. Администратор создаёт профиль через `POST /employees` с полями `displayName`, `role` и `password` (6–128 символов). Для старого профиля без пароля администратор вызывает `POST /employees/:id/password` с полями `password` и `onlyIfUnset: true`. Для входа с выданным паролем `POST /employees/select` принимает `employeeId` и `password`.
3. Полученный при входе токен используется в заголовке `x-session-token` следующих защищённых запросов. В браузере токен хранится в localStorage; на сервере хранится его хеш. Относитесь к токену как к паролю.
4. `POST /employees/logout` отзывает сессию. При истечении срока, отзыве или отключении сотрудника сервер требует войти снова.

Пример входа в PowerShell, используя отдельный тестовый профиль:

```powershell
$base = 'http://localhost:3001/api/v1'
$login = @{ employeeId = 'UUID-СОТРУДНИКА'; password = 'ВАШ-ПАРОЛЬ' } | ConvertTo-Json
$session = Invoke-RestMethod -Method Post -Uri "$base/employees/select" -ContentType 'application/json' -Body $login
```

Ответ содержит поле `sessionToken`. Для запроса с полученным токеном:

```powershell
$headers = @{ 'x-session-token' = $session.sessionToken }
Invoke-RestMethod -Uri "$base/shifts/current" -Headers $headers
```

Не вставляйте настоящие пароли и токены в документацию, репозиторий или скриншоты. `401` обычно означает отсутствие или недействительность сессии, `403` — недостаточно прав, `400` — неверные данные, `404` — запись или адрес не найдены, `409` — конфликт состояния. Сообщение ответа помогает определить конкретную причину.

## Основные адреса

Все пути ниже указаны после `/api/v1`. Наличие метода не означает, что он доступен всем: сервер проверяет роль, владельца, состояние заявки и смены.

| Группа | Методы | Назначение |
| --- | --- | --- |
| Состояние | `GET /health` | Проверка API и соединения с БД. |
| Сотрудники | `GET /employees`, `GET /employees/all`, `POST /employees`, `PATCH /employees/:id`, `DELETE /employees/:id` | Выбор, список и управление сотрудниками; удаление в реализации архивирует профиль. |
| Вход | `POST /employees/select`, `/employees/logout`, `/employees/change-password`, `/employees/:id/password` | Вход, выход и смена паролей. |
| Смена | `GET /shifts/current`, `/shifts/post-shift-deadline`, `/shifts/active`; `POST /shifts/start` | При старте обязателен `shiftPeriod` со значением `MORNING`, `EVENING` или `NIGHT`. Смена открыта до явного завершения. |
| Завершение | `GET /shifts/:id/finish-check`; `POST /shifts/:id/finish` | Проверка условий и завершение смены. |
| Отчёты | `GET /shifts/history`, `/shifts/admin-reports`, `/shifts/admin-reports/:id`, `/shifts/:id/statistics` | История и данные отчётов; предусмотрены фильтры и постраничная выдача. |
| Заявки | `GET /sheet-orders`, `/sheet-orders/:id`; `POST /sheet-orders`; `PATCH` и `DELETE /sheet-orders/:id` | Просмотр и работа с заявками. В списке поддерживаются `search`, `page`, `pageSize`, `shiftId`, `employeeId`, `statusId` и другие фильтры. |
| Телефоны | `POST /sheet-orders/:id/phones`; `PATCH` и `DELETE /sheet-orders/:id/phones/:phoneId` | Контакты и реквизиты внутри заявки. |
| Платежи | `POST /sheet-orders/:id/payments`; `PATCH` и `DELETE /sheet-orders/:id/payments/:paymentId` | Новый чек требует `merchantId`. При ответе 409 с кодом `CONFIRM_ORDER:…` повторять запрос можно только после подтверждения пользователем. В поле `confirmation` передайте часть кода после префикса. Тот же порядок действует для релиза. |
| Передачи | `GET /sheet-orders/handovers`, `/sheet-orders/handovers/report`; `POST /sheet-orders/:id/handover`, `/handover/assign`, `/handover/claim` | Очередь, отчёт, передача, назначение и получение. |
| Потеряшки | `GET /sheet-orders/lost-payments`, `/sheet-orders/lost-payments/history`; `PATCH /sheet-orders/lost-payments/:paymentId`; `POST /sheet-orders/lost-payments/:paymentId/success` | Список, история, изменение и закрытие потеряшки. |
| Обновления | `GET /sheet-orders/events` | Поток событий SSE для обновления данных в открытом интерфейсе. |
| Справочники | `GET /dictionaries`; `POST`, `PATCH`, `DELETE` для `/dictionaries/categories`, `/statuses`, `/sources`, `/accounts`, `/banks`, `/merchants` с `/:id` для изменения или удаления. | Категории, статусы, источники, аккаунты, банки и площадки. `merchants` — техническое название площадок. |
| Настройки | `GET` и `PATCH /preferences`; `GET` и `PATCH /preferences/system` | Личные и общие настройки. |
| Аналитика и журнал | `GET /analytics/dashboard`, `GET /audit` | Сводные показатели и история действий для разрешённых ролей. |

Параметры, схемы тел и ограничения проверяются в контроллерах и Zod-схемах: [модуль заявок](../apps/api/src/modules/sheet-orders/sheet-orders.module.ts), [смен](../apps/api/src/modules/shifts/shifts.module.ts), [сотрудников](../apps/api/src/modules/employees/employees.module.ts) и [справочников](../apps/api/src/modules/dictionaries/dictionaries.module.ts). Заменяйте `:id` реальным UUID, а не номером строки таблицы.

## Откуда берутся данные на экране

После открытия страницы браузер отправляет запрос, например `GET /sheet-orders`. Сервер по токену определяет сотрудника, проверяет условия доступа и фильтры, через Prisma запрашивает нужные записи и возвращает результат. При добавлении платежа сервер сохраняет платёж и пересчитывает итоги заявки. Интерфейс обновляет данные по ответам и событиям. Excel-отчёт формируется приложением из данных системы; исходный Excel не является работающей базой данных.
