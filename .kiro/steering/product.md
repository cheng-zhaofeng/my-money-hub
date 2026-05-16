# Product: My Money Hub (资金看板)

A single-page personal finance dashboard for tracking all scattered funds in one place. Users can manage assets across categories (cash, investments, frozen assets, liabilities) with multi-currency support and real-time exchange rates.

## Core Features

- Four fixed categories: 现金 (cash), 投资 (investment), 冻结 (frozen), 负债 (liability)
- Unlimited nested sub-items within each category (tree structure)
- Multi-currency support (CNY, USD, HKD) with automatic CNY conversion
- Real-time exchange rate fetching from fawazahmed0/exchange-api (free, no API key)
- Summary dashboard: net worth, usable assets, broad assets, liabilities
- Data import/export (JSON, CSV, PDF print)
- All data stored locally in browser localStorage — no backend, no login

## Key Constraints

- Data is 100% client-side (localStorage). No server-side persistence.
- Categories are fixed (4 types). Items within categories are user-defined.
- All monetary summaries are converted to CNY using configured exchange rates.
- Parent items auto-sum their children's amounts.
- Items sorted by amount descending within each category.

## Language

- UI is in Chinese (Simplified). Code comments and variable names are in English.
