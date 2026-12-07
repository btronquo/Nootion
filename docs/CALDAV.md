# CalDAV calendar

The **CalDAV calendar** plugin ships with Nootion. It syncs a database with a calendar of any server that speaks
CalDAV, the open standard for calendars (RFC 4791): Radicale, Nextcloud, Baïkal, SOGo, iCloud, Fastmail, Infomaniak,
mailbox.org, Synology Calendar… It works **both ways**:

- each row with a date in the chosen column becomes an event (its title is the row's title, its description a link
  back to the row);
- events created, moved, renamed or deleted in the calendar (on a phone, in Thunderbird, in the server's web
  interface…) change the database: a new event adds a row, a deleted one sends its row to the trash (from where it can
  be restored).

Syncs run every minute, and on demand with **Sync now**. When a row and its event both changed since the last sync,
the latest change wins.

## Setting it up (administrator)

Turn the plugin on in **Administration › Plugins › CalDAV calendar**. Then choose one of two ways:

- **One server for everyone**: type its address in **Server address**, for example `http://radicale:5232` or
  `https://cloud.example.org/remote.php/dav`. People then only type their user name and password. This address may be
  on the local network (it's yours).
- **Each person their own server** (leave **Server address** empty): people type the address of their server
  when they connect. To protect your network, Nootion then refuses local addresses (`192.168.…`, `10.…`, a Docker
  name, `localhost`…), unless you turn on **Allow servers on the local network**. Only turn it on if you trust
  everyone who uses Nootion: they could make the server read other machines of the network.

### Radicale on the same server

With Docker Compose, add Radicale next to Nootion and give Nootion its service name:

```yaml
services:
  nootion:
    # … as in docker-compose.yml
  radicale:
    image: tomsquest/docker-radicale
    restart: unless-stopped
    volumes:
      - ./radicale/data:/data
      - ./radicale/config:/config:ro
    # ports: ["5232:5232"]  # only to reach it from phones and other apps too
```

Then **Server address**: `http://radicale:5232`. If Radicale runs outside Docker on the same machine, use the
machine's address on the network (`http://192.168.1.20:5232`), not `localhost`, which is the Nootion container itself.

Radicale must check passwords (`[auth] type = htpasswd`); each person signs in with their Radicale user name.

## Syncing a database (everyone)

1. In any page, type `/caldav`.
2. Connect your account: the server's address (unless the administrator set one), your user name and your password.
   For services with two-factor sign-in, use an **app password** (see below). The password is stored encrypted (with
   `APP_SECRET`), and is only used by Nootion's server.
3. Choose the **database**, its **date column**, the **calendar** and the **time zone** of the times (your browser's
   by default, or the calendar's when the server gives it), then **Sync**.

The block then shows the sync: what it links, how many events, when it last ran and any error. The person who set it
up can stop it; events already in the calendar stay there. Disconnecting the account (link at the bottom of the
setup, or **My account › Connected services**) forgets the password and stops that person's syncs.

The sync works with the rights of the person who set it up: they must be able to edit the database.

### Server addresses

The address of the server is enough: Nootion finds your calendars from there (it asks the server, then tries
`/.well-known/caldav`). If it doesn't, give the address of your calendars as your server documents it.

| Server | Address | Password |
|---|---|---|
| Radicale | `http://radicale:5232` (or its address) | your Radicale password |
| Nextcloud | `https://cloud.example.org/remote.php/dav` | an app password (Settings › Security) |
| Baïkal | `https://dav.example.org/dav.php` | your password ("Basic" authentication, set in Baïkal's admin) |
| iCloud | `https://caldav.icloud.com` | an app-specific password (account.apple.com › Sign-In and Security) |
| Fastmail | `https://caldav.fastmail.com` | an app password with CalDAV access (Settings › Privacy & Security) |
| Infomaniak | `https://sync.infomaniak.com` | an app password |
| mailbox.org | `https://dav.mailbox.org` | your password |
| Synology | `https://nas.example.org:5001/caldav/` | your DSM password |

Google Calendar has its own plugin, see [GOOGLE_CALENDAR.md](GOOGLE_CALENDAR.md): Google's CalDAV access needs OAuth.

### Good to know

- **Use a calendar made for it** ("Nootion tasks"…): the first sync imports every event of the calendar into the
  database.
- Dates: a date without time is an all-day event; a date with a time is an event 1 hour long when the row has no end
  date. Times are written in UTC, so every app shows them at the right time whatever its time zone; they are read in
  the sync's time zone.
- Changing an event in Nootion only changes its title and dates: its place, alarms, guests and notes made in another
  app stay.
- A repeating event is one row, at its first date. Occurrences changed on their own in the calendar are not synced.
- Only the title and the dates are synced; other columns stay in Nootion.
- Calendars that only hold tasks (VTODO) aren't offered.
- The server must accept a user name and password ("Basic" authentication), which all the servers above do.
