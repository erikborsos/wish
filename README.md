# Wish

Wish gives people on a Jellyfin server a place to request movies, TV shows and anime. Members can choose seasons and discuss a request with admins. Admins manage the queue manually. Saving a wish never starts a download.

**1.0.0-rc.1** · [Installation and operations](INSTALL.md)

## Start with Docker Compose

You need Docker Compose v2, the project files, a [TMDB API credential](https://www.themoviedb.org/settings/api) and a Jellyfin server for sign-in. Docker builds the image locally. You can browse the catalog without Jellyfin.

**Already using Wish?** [Back up or import your database](INSTALL.md#storage-and-upgrades) before starting. A new Compose volume starts with an empty library of requests.

From the project directory, create the settings file if it does not exist.

```sh
cp -n .env.example .env
```

Set `TMDB_API_READ_ACCESS_TOKEN` or `TMDB_API_KEY` in `.env`. Set `JELLYFIN_URL` to an address both the container and your browser can reach, such as `https://media.example.com/jellyfin`. Inside the container, `localhost` points to Wish.

```sh
docker compose up -d --build
docker compose ps
```

Open [Wish](http://localhost:3000). Docker Compose loads `compose.yml` automatically.

## Make your first request

1. Open **Sign in** and select **Use Quick Connect**. In a Jellyfin client where you’re already signed in, open **Profile → Quick Connect** and enter the six-digit code. Wish checks for approval automatically. You can also use your Jellyfin username and password.
2. Browse Movies, TV or Anime, or search for a title. Open its details to check availability. **Watch now** opens a matching title in Jellyfin Web.
3. Save a movie or choose seasons for a series. **All seasons** includes future seasons. Specific selections stay fixed and can include specials when TMDB lists them.
4. Open **Requests** to track progress. Reopen the title to edit your selection. Only you can edit or remove your wish.
5. Expand **Discussion** to ask about subtitles, language or a particular edition. Each requester has a private thread with the server’s admins, even when several people request the same title. Messages can contain up to 1,000 characters.

Choose **Low**, **Normal**, or **High** priority when saving or editing a wish. Existing wishes start at Normal. In Requests, **Highest priority first** sorts shared titles by the highest priority among matching requesters.

**Removing a wish deletes its discussion and alerts.** Other people’s requests for the same title stay intact.

## Follow progress

| Tab       | What appears here                                                                  |
| --------- | ---------------------------------------------------------------------------------- |
| Active    | Pending, approved or downloading titles, including partial or unknown availability |
| Completed | The full request is available to the viewing Jellyfin account                      |
| Declined  | Declined requests that are not fully available                                     |

The list opens on Active. Search and sort within each tab. You can share or bookmark the filtered URL. Requests and the admin dashboard refresh every minute while visible and when you return to the tab. Use **Refresh** for an immediate check.

The bell shows the latest 50 notifications. Your own requests, status changes and comments do not trigger alerts for you. You receive tracking updates and alerts when Wish detects availability. A discussion message alerts the requester and admins on that server, excluding the sender. Select the alert to open the thread. Dismissing a toast keeps the notification unread. Read state persists across sessions.

## Manage requests as an admin

Wish uses your Jellyfin administrator role. Open `/admin` for counts and the review queue, or **Requests → All requests** to see requesters and season selections grouped by title. Filter by requester, media type or status. Regular members can see only their own wishes.

- Set **Pending**, **Approved**, **Downloading** or **Declined**. Each title shares one tracking status across the server until its last wish is removed. Reopen a declined request by changing its status.
- A decline reason of up to 500 characters is visible to **every requester** for that title. Use Discussion for individual replies.
- Tracking history shows changes with UTC timestamps and admin names when recorded. Fully available titles display **Available** while retaining their tracking status if availability changes.
- Admins receive an alert when another user creates a wish. Editing an existing selection does not generate another new-request alert.

## Discover

Use the search bar to find a title, or browse the paginated poster grid. Choose All, Movies, TV shows or Anime to switch catalogs. Open **Filters** to narrow results. The header theme button switches between dark, system and light. Wish remembers your choice.

## How discovery works

TMDB supplies metadata, artwork, genre filters, ratings and season numbering. Discovery supports genre, year and minimum rating. TV uses the first air year. The “On this page” selector and title-search filters apply to the current page, so a page can have few or no matches. A new search starts on page one. Pagination supports up to 500 pages.

Anime combines Japanese-language animated movies and TV shows. Jellyfin matches titles by TMDB ID and respects the viewing account’s library access. Requests and notification checks refresh season counts after six hours. Failed lookups retain the last known counts and can retry after five minutes.

## Development

Use Node.js 24 and npm. See [running from source](INSTALL.md#run-from-source) for configuration. The automated suite uses simulated Jellyfin responses and temporary SQLite databases.

```sh
npm install
npm run dev
```

Run these checks before publishing a build.

```sh
npm run check
npm test
npm run lint
npm run build
```

## Credits

This product uses the TMDB API but is not endorsed or certified by TMDB.

## License

Wish's original code is available under the [BSD Zero Clause License (0BSD)](LICENSE). Third-party dependencies, artwork, logos and media retain their respective licenses and terms.

## Listen for new wishes

Set `WISH_WEBHOOK_URL` or `WISH_HOOK_COMMAND` in `.env` to [send new wishes to a webhook or executable](INSTALL.md#new-wish-integrations). Both can run together. See the [example JSON payload](INSTALL.md#example-wish-payload).

For a custom in-process integration, register a listener once at module scope in `src/hooks.server.ts`. It runs after a new wish commits, including when someone removes and later recreates a wish. Editing priority or seasons does not fire it.

```ts
import { onWishCreated } from "#lib/server/wish-events.ts"

onWishCreated(({ item, priority }) => {
	console.info("New wish", item.id, priority)
})
```

The event also includes the private account identifier `owner`, `requesterName` and `seasons` (null for movies or all seasons). The registration returns an unsubscribe function. Listeners can be asynchronous and run in the process handling the save. Delivery is best effort with no retries. Listener failures leave the wish saved.
