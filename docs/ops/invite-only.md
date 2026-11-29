# Invite-only organizers (pilot, D31 and D32)

During the pilot, anyone can sign in (Google or an email link), but only people
on the **organizer allowlist** can create a new club. Everyone else who signs in
without a club sees "Pilaball is invite-only for now" instead of the form.

Not affected:

- **Players** (anonymous, via the QR code).
- **Co-organizers** who join an existing club through the club's invite link
  (Settings › Co-organizers). The club's owner vouches for them; they don't
  need to be on the list. Being a co-organizer doesn't let them create a club
  of their own.
- **Everyone who was already staff of a club** when invite-only shipped. That
  migration added their emails to the list.

The list lives in `private.organizer_allowlist` (email, note, added_at). The app
can't read or change it directly; only admins (through /admin) and the database
owner (SQL editor) can. Emails are stored trimmed and lower-case, so
`' Person@Example.com '` and `person@example.com` are the same entry.

## Become an admin (once)

Admins are emails in `private.platform_admins`. It starts empty. In the
Supabase dashboard › SQL Editor, add the email you sign in with:

```sql
insert into private.platform_admins (email) values (lower('owner@example.com'));
```

Then open Settings: an **Admin** row appears (reload if the page was open).
Anyone who isn't an admin gets the normal "This page can't be found" on /admin.

To remove an admin: `delete from private.platform_admins where email = lower('owner@example.com');`

## Add an organizer with an invite link (/admin)

1. Settings › **Admin** › **New invite link**. Add a note if you like (e.g. the
   club's name, up to 60 characters) and tap **Create link**.
2. Tap **Copy** and send the link in Messenger. It works **once**, for one
   person, for **7 days**.
3. They open it, sign in (Google or email link), and tap **Continue**. Their
   email is added to the organizer list (with your note), and they land on
   "Create your club".

Under **Invite links** you see every link, newest first: Unused (with Copy and
Revoke), Used by <their email>, Expired, or Revoked. Revoke turns an unused
link off right away. People who open a used, expired or turned-off link see a
friendly screen that asks them to get a new link; it never shows who used it.

If someone who is already on the list opens a link, they see "You already have
access" and the link stays unused (you can send it to someone else).

## Add or remove an organizer by hand (/admin)

Under **Organizers**: **Add email** (email + optional note) puts someone on the
list without a link. **Remove** takes them off after a confirm. Removing only
stops them from creating **new** clubs: a club they already created stays, and
they stay its owner with full access. To remove them from a club, use Settings ›
Co-organizers in that club (or ask its owner).

## SQL fallback (Supabase dashboard › SQL Editor)

Add an organizer:

```sql
insert into private.organizer_allowlist (email, note)
values (lower('person@example.com'), 'Club name');
```

List organizers:

```sql
select * from private.organizer_allowlist order by added_at desc;
```

Remove an organizer (their clubs stay):

```sql
delete from private.organizer_allowlist where email = lower('person@example.com');
```

List invite links and who used them:

```sql
select note, created_at, expires_at, used_email, used_at, revoked_at
from private.organizer_invites order by created_at desc;
```

Turn off a link:

```sql
update private.organizer_invites set revoked_at = now() where id = '…' and used_at is null;
```

## If someone sees an error when creating a club

If they had the "Create your club" page open from before they were added,
saving it shows "Pilaball is invite-only for now. Message us and we'll set up
your club." Add them (above) and ask them to reload the page.

## Contact line on the invite-only screen

If `NEXT_PUBLIC_CONTACT_EMAIL` is set (Vercel › Project › Environment
Variables), the screen shows it as an "Email us" link. When it's empty, there's
no contact line. The same variable is used at the bottom of Terms and Privacy.
