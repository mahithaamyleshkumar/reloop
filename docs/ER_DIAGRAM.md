# ReLoop ER Diagram

```mermaid
erDiagram
  USERS ||--o{ PRODUCTS : lists
  USERS ||--o{ WISHLISTS : saves
  PRODUCTS ||--o{ WISHLISTS : appears_in
  CATEGORIES ||--o{ PRODUCTS : classifies
  PRODUCTS ||--o{ PRODUCT_IMAGES : has
  PRODUCTS ||--o{ PRODUCT_VIEWS : receives
  USERS ||--o{ PURCHASE_REQUESTS : sends
  PRODUCTS ||--o{ PURCHASE_REQUESTS : receives
  USERS ||--o{ EXCHANGE_REQUESTS : creates
  PRODUCTS ||--o{ EXCHANGE_REQUESTS : requested_product
  PRODUCTS ||--o{ EXCHANGE_REQUESTS : offered_product
  EXCHANGE_REQUESTS ||--o{ EXCHANGE_HISTORY : records
  PRODUCTS ||--o{ CONVERSATIONS : discusses
  USERS ||--o{ CONVERSATIONS : participates
  CONVERSATIONS ||--o{ MESSAGES : contains
  PRODUCTS ||--o{ TRANSACTIONS : included_in
  USERS ||--o{ TRANSACTIONS : buyer
  USERS ||--o{ TRANSACTIONS : seller
  TRANSACTIONS ||--o| DEMO_PAYMENTS : has
  TRANSACTIONS ||--o{ REVIEWS : verifies
  USERS ||--o{ REVIEWS : writes
  USERS ||--o{ NOTIFICATIONS : receives
  USERS ||--o{ REPORTS : submits
  PRODUCTS ||--o{ REPORTS : may_reference
  USERS ||--o{ BLOCKED_USERS : controls
  USERS ||--o{ PASSWORD_RESET_TOKENS : owns
  USERS ||--o{ AUDIT_LOGS : generates
  USERS ||--o{ ADMIN_ACTIONS : performs
```

The full SQL schema is in `sql/schema.sql` and includes column definitions, keys, constraints, indexes, a view, a trigger, and a stored procedure.
