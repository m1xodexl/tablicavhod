# REST API & WebSocket

Base URL: `/api/v1` | Swagger UI: `/docs` | WebSocket namespace: `/ws`

All endpoints (except `/health`, `/employees`, `/employees/select`) require `x-session-token` header (`SessionGuard`).

## Key Endpoints
- `GET /employees`, `POST /employees/select`
- `GET /shifts/current`, `GET /shifts/history`, `GET /shifts/:id`, `GET /shifts/:id/statistics`, `POST /shifts/start`, `POST /shifts/:id/break/start`, `POST /shifts/:id/break/end`, `POST /shifts/:id/finish`
- `GET /orders`, `GET /orders/:id`, `GET /orders/:id/history`, `GET /orders/:id/comments`, `POST /orders/:id/comments`, `POST /orders/:id/accept`, `POST /orders/:id/payment/report`, `POST /orders/:id/payment/verify`, `POST /orders/:id/usdt/confirm`, `POST /orders/:id/complete`, `POST /orders/:id/cancel`
- `POST /files/upload`, `GET /files/:id`, `GET /files/:id/download`, `DELETE /files/:id`
- `GET /requisites`, `GET /requisites/banks`, `POST /requisites`, `PATCH /requisites/:id`
- `GET /wallets`, `GET /wallets/summary`, `GET /ledger/transactions`, `GET /ledger/transactions/:id`
- `GET /disputes`, `GET /disputes/:id`, `POST /disputes`, `POST /disputes/:id/messages`, `POST /disputes/:id/resolve`
- `GET /analytics/summary`, `GET /analytics/volume`, `GET /analytics/orders`, `GET /analytics/sla`
- `GET /notifications`, `POST /notifications/:id/read`, `POST /notifications/read-all`
- `GET /preferences`, `PATCH /preferences`, `POST /preferences/filters`, `DELETE /preferences/filters/:id`
- `GET /simulator/status`, `PATCH /simulator/configuration`, `POST /simulator/start`, `POST /simulator/stop`, `POST /simulator/orders`, `POST /simulator/scenarios`
