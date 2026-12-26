# Olist Delivery Performance — public portfolio demo

[Open the public dashboard](https://leorm96.github.io/olist-delivery-demo/).

Static, no-account, read-only deployment of the Olist delivery analytics interface. Filters, date coverage, chart metric selection, region selection, and seller sorting/search are calculated in the browser from additive aggregates, not from simulated data.

The aggregate snapshot is derived from 99,441 historical orders in the **Brazilian E-Commerce Public Dataset by Olist** (2016–2018). Original data and license: [Kaggle dataset listing](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). The original dataset was described by Olist as anonymized.

Adaptation: orders are grouped by purchase month and destination state, and order/seller involvement is grouped separately by month, state, and randomly assigned stable alias. The public bundle has **no customer IDs, order IDs, original seller IDs, exact timestamps, names, addresses, raw CSVs, credentials or databases**. Rates and mean delay are recomputed from additive numerators and denominators, not averaged across groups. The aggregate adaptation under data/ is likewise licensed CC BY-NC-SA 4.0. Noncommercial educational portfolio use only; not endorsed by Olist.

The Python/SQLite processing and original-data verification remain in the separate private project. Public repository contains only deployable frontend assets and the derived data snapshot. Run this static demo locally via a simple static server (e.g., `python -m http.server 8000`).
