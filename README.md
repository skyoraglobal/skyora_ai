# Skyora Cloud Foundation

This is an early starter foundation for Skyora Global Travel & Tourism, not a complete ERP and not a deployed or connected production system.

## Included
- Vite web app starter
- Supabase email/password sign-in example
- Starter profile and company settings SQL
- Environment variable example

## Setup overview
1. Create a Supabase project.
2. Review `supabase/schema.sql` and run it in the Supabase SQL Editor.
3. Copy `.env.example` to `.env` and fill in your Supabase Project URL and publishable key.
4. Install dependencies with `npm install`.
5. Run locally with `npm run dev`; build with `npm run build`.

For deployment, configure the same environment variables in your hosting provider.

## Important
- Never put a Supabase secret/service-role key in browser code.
- The publishable key is intended for browser use only when Row Level Security and policies are correctly configured.
- The SQL is a development starting point and needs a security review before production.
- This does not yet include accounting, booking workflows, WhatsApp integration, payroll, or full ERP features.
