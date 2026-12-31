# Frontend engineering

How the pages are built, where data lives in the browser, how forms and errors work, and how to find a problem on the screen.

## In plain words

The browser shows **copies** of facts. The real facts are in the database. Good frontend code does two things: it refreshes copies at the right time, and it never decides a rule on its own. The "Confirm" button does not know if the time is free. It asks.

## Routes

In Next.js, a folder is an address. `(app)` in round brackets groups the staff pages without appearing in the address.

| Address | File | Who |
|---|---|---|
| `/login`, `/register` | `apps/web/src/app/login/screen.tsx`, `apps/web/src/app/register/screen.tsx` | Everyone |
| `/overview`, `/calendar`, `/waitlist` | `apps/web/src/app/(app)/overview/screen.tsx` and neighbours | Owner, staff |
| `/recoveries`, `/recoveries/[id]` | `apps/web/src/app/(app)/recoveries/[id]/screen.tsx` | Owner, staff |
| `/customers`, `/reports`, `/team`, `/settings` | One folder each | Owner; staff with limits |
| `/inbox` | `apps/web/src/app/(app)/inbox/screen.tsx` | Practice workspaces |
| `/join/[slug]` | `apps/web/src/app/join/[slug]/screen.tsx` | Customers |
| `/offer`, `/receipt` | `apps/web/src/app/offer/screen.tsx`, `apps/web/src/app/receipt/screen.tsx` | Customers with a link |

## Server and client components

Each route has two files. `page.tsx` runs on the server and sets the title. `screen.tsx` starts with `'use client'` and runs in the browser.

```tsx apps/web/src/app/(app)/overview/page.tsx
export const metadata: Metadata = { title: 'Overview' };
export default function Page() { return <OverviewScreen />; }
```

**Why not fetch on the server?** Staff pages change every second and need the user's cookie for another origin. Fetching in the browser keeps one path for the first load, live updates and retries. The price: the first paint shows grey placeholders for a moment. That is acceptable for a tool behind a login. A public marketing page would be built the other way.

## Layouts and components

`apps/web/src/components/shell.tsx#useSession` belongs to the frame around all staff pages. The shell loads the session, draws the menu, opens the live connection and holds the appointment dialog. A page below it can rely on a signed-in user.

| Component | Job |
|---|---|
| `apps/web/src/components/appointment-drawer.tsx#AppointmentDrawer` | Booking details, cancel, outcome |
| `apps/web/src/components/appointment-form.tsx#AppointmentDialog` | New booking and moving |
| `apps/web/src/components/recovery-panel.tsx#LivePanel` | Live recovery on the overview |
| `apps/web/src/components/schedule-grid.tsx` | Day and week grid |
| `apps/web/src/components/demo-clock.tsx#DemoClock` | Practice clock |

Small parts such as buttons and dialogs are in `apps/web/src/components/ui/button.tsx` and its neighbours. They follow the shadcn/ui style: Radix gives keyboard and screen-reader behaviour, Tailwind CSS gives the look.

## State and caching

*Server state* is data that belongs to the server, such as a list of bookings. TanStack Query keeps it in a cache under a *key*. *Local state* is something only this screen knows, such as an open dialog; `useState` holds it.

```ts apps/web/src/lib/hooks.ts
export function useLiveQuery<T>(key: readonly unknown[], path: string, enabled = true) {
const connected = useConnection() === 'live';
return useQuery({ queryKey: key, queryFn: ({ signal }) => api<T>(path, { signal }), enabled, refetchInterval: connected ? 60_000 : 8_000, placeholderData: (previous) => previous });
```

With a live connection, a refetch every 60 seconds is only a safety net. Without it, the page asks every 8 seconds. After each change, every query except the session is refreshed. This makes a few more requests than needed, but no screen can be forgotten.

## The live connection

```ts apps/web/src/lib/live.ts
socket.on('ready', () => { set('live'); if (lost) void refresh(); lost = false; });
socket.on('changed', () => void refresh());
```

After a break, `ready` arrives again and everything is loaded fresh, because events sent during the break are gone. Without this line, a laptop that wakes up would show the morning's calendar.

**Two tabs, two accounts.** Tabs share one cookie. If you sign in to Bay Dental in tab 2, tab 1 would still *show* Palm & Pine but *act* as Bay Dental. `apps/web/src/lib/session.ts#announceSession` tells the other tabs, and they load again (case SES-03).

## Forms and validation

React Hook Form keeps the values. Zod describes what is valid.

```tsx apps/web/src/components/appointment-form.tsx
const schema = z.object({
customerId: z.string().min(1, 'Choose or add a customer.'), serviceId: z.string().min(1, 'Choose a service.'), staffId: z.string().min(1, 'Choose who will do it.'),
```

The browser checks for quick help. The server checks again, because anyone can send a request without the form. When the server refuses, `apps/web/src/lib/api.ts#applyFieldErrors` puts each message next to its field and moves the focus to the first one.

One key is made for each opened booking form. Two clicks send the same key, and the server returns the same booking (guide 15).

## Loading, empty and error states

| State | What you see | Where |
|---|---|---|
| Loading | Grey shapes with the size of the content | `Skeleton` in `apps/web/src/components/ui/bits.tsx` |
| Empty | A sentence that says what to do next | "No open times", "No messages yet" |
| Refused, 4xx | The server's message next to the button or field | `messageOf` |
| No network | "No connection right now. Check it and try again." | `apps/web/src/lib/api.ts#ApiError` with code OFFLINE |
| Signed out | The sign-in page | Shell |

## The customer pages

The link looks like `/offer#…`. A browser never sends the part after `#` to a server. The page reads it and sends it in a header:

```ts apps/web/src/lib/token.ts
export const useHashToken = () => useSyncExternalStore(subscribe, () => window.location.hash.slice(1), () => null);
```

If the token were in the path, it would appear in server logs and could leak through the *Referer* header.

![The offer page on a small screen](../Screenshots/A-phone-offer.png)

The countdown is for display only. The server decides if the offer is over, because a phone's clock can be wrong.

## Accessibility and responsive layout

- Every field has a label. Errors are connected to their field. Dialogs keep the focus inside and give it back when they close.
- The countdown is not read out every second.
- On a narrow window, the calendar becomes a list.
- Automated tests open eleven kinds of screen at 1440, 1024, 390 and 360 pixels, light and dark, and run the axe checker for WCAG 2.2 A and AA rules.

**Limits.** Automated tools find only a part of all accessibility problems. No screen reader and no physical phone was used. The phone pictures come from a desktop browser that imitates a phone.

## Practical lab: debug a wrong time

A colleague says: "The offer shows 11:30 am, but it should be 4:00 pm."

1. Replay Palm & Pine, cancel the 4:00 pm haircut and open the offer.
2. In **Network**, open `offer`. Read `startsAt` and `timezone`.
3. Change the time zone in DevTools: **More tools**, **Sensors**, *Location*, choose London. Reload.

**Expected observations.** `startsAt` is `2026-12-30T10:30:00.000Z`. The `Z` means UTC. The page shows 4:00 pm in every browser time zone, because `apps/web/src/lib/time.ts` formats with the zone of the business.

**Common mistakes.** Comparing `10:30Z` with 4:00 pm and calling it an error: Colombo is 5 hours 30 minutes ahead of UTC. Formatting a date without a zone: that uses the zone of the visitor's computer.

## Check yourself

1. Why does the browser validate a form if the server checks it again?
2. What happens on the overview when the live connection is lost for five minutes?
3. Why is the accept key kept in `sessionStorage` and not made new on every click?

**Answers.** (1) Speed and clear help. The server check is the rule. (2) The page asks every 8 seconds, and loads everything again when the connection is back. (3) A retry after a lost answer must be recognised as the same tap, so the customer gets the same receipt.
