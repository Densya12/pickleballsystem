# Invite-only organizers (pilot, D31)

During the pilot, anyone can sign in (Google or an email link), but only people
on the **organizer allowlist** can create a new club. Everyone else who signs in
without a club sees "Pilaball is invite-only for now" instead of the form.

Not affected:

- **Players** (anonymous, via the QR code).
- **Co-organizers** who join an existing club through the club's invite link
  (Settings › Co-organizers). The club's owner vouches for them; they don't
  need to be on the list. Being a co-organizer doesn't let them create a club
  of their own.
- **Everyone who was already staff of a club** when the change shipped. The
  migration added their emails to the list.

The list lives in `private.organizer_allowlist` (email, note, added_at). The app
can't read or change it; only the database owner can. Emails are stored
trimmed and lower-case, so `' Person@Example.com '` and `person@example.com`
are the same entry.

## Add an organizer

Supabase dashboard › SQL Editor:

```sql
insert into private.organizer_allowlist (email, note)
values (lower('person@example.com'), 'Club name');
```

Use the email they sign in with (their Google account's email, or the address
they type for the email link). They don't need to do anything else: the next
time they open the app (or reload `/club/new`), they see the "Create your club"
form.

## List organizers

```sql
select * from private.organizer_allowlist order by added_at desc;
```

## Remove an organizer

```sql
delete from private.organizer_allowlist where email = lower('person@example.com');
```

Removing someone only stops them from creating **new** clubs. A club they
already created stays, and they stay its owner with full access. To remove
them from a club, use Settings › Co-organizers in that club (or ask its owner).

## If someone sees an error when creating a club

If they had the "Create your club" page open from before the pilot rule, saving
it shows "Pilaball is invite-only for now. Message us and we'll set up your
club." Add them to the list (above), and ask them to reload the page.

## Contact line on the invite-only screen

If `NEXT_PUBLIC_CONTACT_EMAIL` is set (Vercel › Project › Environment
Variables), the screen shows it as an "Email us" link. When it's empty, there's
no contact line. The same variable is used at the bottom of Terms and Privacy.
