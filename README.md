# NUTRACK starter

A small React + Vite + Supabase starter for the NUTRACK nutrition journal.

## 1. Install
```bash
npm install
```

## 2. Configure Supabase
Copy `.env.example` to `.env` and fill in:
- `VITE_SUPABASE_URL` — the base project URL, without `/rest/v1/`
- `VITE_SUPABASE_PUBLISHABLE_KEY` — the `sb_publishable_...` key

Never put a Supabase secret/service-role key in this app or commit `.env`.

## 3. Run locally
```bash
npm run dev
```

## 4. Database expectations
The app expects `public.food_entries` with these columns:
`id`, `user_id`, `food_name`, `amount_g`, `energy_kcal`, `protein_g`, `carbs_g`, `fat_g`, `consumed_at`, `created_at`.

Row Level Security must be enabled and policies must restrict each authenticated user to rows where `auth.uid() = user_id`.

## Notes
This is a starter project, not a deployed production app. Photo-based food recognition, barcode lookup, date filtering, profile settings, and production PWA/offline support are not implemented yet.
NUTRACK update
