# rental-manager
A general modular accommodation manager for hose rentals, hotels, lodges and air BNB apartments


## Lodge booking app

Next.js 16, Tailwind CSS and Supabase. Covers 14 rooms and one events hall.

1. `npm install`
2. Create a Supabase project. In its SQL editor, run `supabase/schema.sql`, then `supabase/seed.sql`.
3. Copy `.env.example` to `.env.local` and fill in the project's URL and keys.
4. `npm run dev`

To make someone staff, create their user in Supabase Auth, then run:

```sql
update auth.users
set raw_app_meta_data = raw_app_meta_data || '{"role": "staff"}'
where email = 'person@example.com';
```

They need to sign out and back in for it to take effect.

Lodge name, timezone, currency and check-in times are in `src/lib/config.ts`.
