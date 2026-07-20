# ReLoop REST API Summary

All protected routes use the JWT session cookie created during login.

## Authentication

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `POST /api/auth/forgot-password`
- `POST /api/auth/reset-password`

## Users

- `GET /api/users/dashboard`
- `PUT /api/users/profile`
- `PUT /api/users/password`
- `POST /api/users/refresh-trust-score`

## Products

- `GET /api/products`
- `GET /api/products/:id`
- `GET /api/products/mine`
- `GET /api/products/wishlist`
- `POST /api/products`
- `PUT /api/products/:id`
- `DELETE /api/products/:id`
- `POST /api/products/:id/wishlist`
- `POST /api/products/price-suggestion/calculate`
- `GET /api/products/:id/recommendations`

## Purchase and Exchange

- `POST /api/purchases`
- `GET /api/purchases/mine`
- `PATCH /api/purchases/:id/status`
- `POST /api/exchanges`
- `GET /api/exchanges/mine`
- `GET /api/exchanges/:id/history`
- `POST /api/exchanges/:id/counter`
- `PATCH /api/exchanges/:id/status`

## Chat

- `POST /api/chat/conversations`
- `GET /api/chat/conversations`
- `GET /api/chat/conversations/:id/messages`
- `POST /api/chat/conversations/:id/messages` for image/text attachments
- `POST /api/chat/block`
- `DELETE /api/chat/block/:userId`
- Socket events: `joinConversation`, `sendMessage`, `newMessage`

## Transactions

- `GET /api/transactions/mine`
- `GET /api/transactions/:id`
- `POST /api/transactions/:id/pay`
- `GET /api/transactions/:id/qr`
- `POST /api/transactions/:id/confirm-handover`
- `PATCH /api/transactions/:id/status`

## Reviews, Notifications and Reports

- `GET /api/reviews/user/:userId`
- `POST /api/reviews`
- `GET /api/notifications`
- `PATCH /api/notifications/:id/read`
- `PATCH /api/notifications/read-all`
- `POST /api/reports`

## Administrator

- `GET /api/admin/stats`
- `GET /api/admin/users`
- `PATCH /api/admin/users/:id/status`
- `GET /api/admin/products`
- `PATCH /api/admin/products/:id/status`
- `GET /api/admin/reports`
- `PATCH /api/admin/reports/:id`
- `GET /api/admin/audit`
