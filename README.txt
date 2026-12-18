# HAMSTER LOG - Complete Front-end bundle

## Included
- `index.html`: all app screens and dialogs
- `styles.css`: mobile-first beige/brown UI
- `app.js`: Supabase Auth, household dashboard, hamster CRUD, photo upload, individual/bulk weight records, history, charts, family invite/member management
- `supabase_additions.sql`: additional secure RPCs and private Storage bucket/policies

## Before upload
1. Open `app.js`.
2. Replace `ここにSupabaseのPublishable keyまたはanon public key` with the project's Publishable key (or legacy anon public key).
3. Never put a `service_role` or `secret` key in browser code.
4. Run `supabase_additions.sql` in Supabase SQL Editor.
5. Confirm the existing `invite-member` and `accept-invitation` Edge Functions are deployed and their request/response contracts match the app.
6. Upload/replace `index.html`, `styles.css`, `app.js` at the root of the GitHub Pages repository.

## Assumptions about existing schema
This front end uses the existing tables:
- `households(id,name,...)`
- `household_members(id,household_id,user_id,role,joined_at)`
- `hamsters(id,household_id,name,sex,birth_date,photo_path,status,created_by,...)`
- `weight_records(id,household_id,hamster_id,measured_at,weight_g,note,created_by,...)`
- `household_invitations(id,household_id,email,status,expires_at,created_at,...)`

It expects existing RPCs:
- `create_household(p_name text)`
- `accept_household_invitation(p_invitation_id uuid,p_token_hash text)`

## Permissions / limitations
- Member: view, create and edit hamster profiles and weight records.
- Admin: additionally delete hamsters/weight records, invite members, change roles and remove members.
- One household membership per user is assumed by the current UI (first membership returned is selected).
- Weight history displays the latest 300 records.
- Bulk weight save sends one insert per filled row. If a later insert fails, earlier rows may already have been saved; check history before retrying.
- Photo uploads use a private bucket and signed URLs.
- The app has not been connected to the live Supabase project or end-to-end tested by this package generation. Verify with test accounts before using real family data.
