# UX Decisions

- **Terminal-first layout**: Operators enter directly into the order queue after selecting a profile and starting a shift—no marketing hero cards or oversized KPI tiles.
- **Compact metrics strip**: Key balances and shift metrics sit in a single horizontal divider bar above the queue.
- **Non-disruptive real-time queue**: Incoming WebSocket orders increment a `"Поступило N новых заявок"` banner instead of resetting scroll position, filters, sorting, or closing the open drawer.
- **Resizable Split Drawer**: Order details open in a right-hand drawer (400–640px) with sticky bottom primary actions and `Prev`/`Next` navigation, staying open after actions so operators can complete multi-step flows smoothly.
- **Keyboard & QoL**: `Ctrl+K` Command Palette, `ArrowUp`/`ArrowDown`/`Esc` table navigation, `Ctrl+V` screenshot paste into order files, one-click copy on IDs and monetary values, and rate-limited Web Audio alerts.
