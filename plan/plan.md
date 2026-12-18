# Empire RP DOJ Portal — Discord Login & Judges' Case Archive

## What it is
A web portal for the Empire RP community where members sign in with Discord only. Their role in the Empire RP Discord server decides what they can see, and judges get a private archive of every case and its ruling.

## Who it's for
- **Civilians** and **LSCSO** members, who sign in and see their profile and role.
- **Judges**, who sign in and manage the case archive.

## Core features and experience
- **Discord-only sign-in.** One "Continue with Discord" button. There are no passwords or other accounts. The connect page from the code you shared is rebuilt here:
  - A loading state, a success state and an "already connected" state.
  - A clear error page for cancelled or failed sign-ins. If the problem is a redirect setup issue, it shows the exact Redirect URI to register in the Discord Developer Portal.
  - When the app runs inside a preview frame, Discord opens in a new tab. A "I've authorized — check connection" button then finishes sign-in.
- **Real server role check.** At each sign-in the app reads the member's roles in the Empire RP Discord server and maps them like this:
  - Judge role → **Judge**
  - LSCSO role → **LSCSO**
  - Anything else → **Civilian**
  - If someone holds both, Judge wins.
  - People who aren't in the server get a clear "join the Empire RP server first" message and are not let in.
- **Dashboard.** Shows your Discord avatar, your username and a role badge. Judges also see an entry point to the case archive.
- **Judges' case archive (judges only):**
  - A searchable, filterable list of cases: case number, title, defendant, charges, filing date, status (Open / Closed) and presiding judge.
  - A case detail page with a full description and the **ruling**: verdict (Guilty / Not Guilty / Dismissed / Other), sentence or outcome, ruling date and the judge's written notes.
  - Judges can create cases, edit them and record or update a ruling.
  - Civilians and LSCSO cannot see or open the archive. The server blocks them, not just the screen.
- **Sign out** from any page.

## Phase 1: what gets built now
- Discord sign-in and the connect page with every state from your current code.
- The role check against your Discord server, plus access rules by role.
- The dashboard with the profile and role badge.
- The full judges' case archive: list, search and filter, detail view, create, edit and ruling.
- **What you'll need to provide** (entered securely in the app, never in chat), all from https://discord.com/developers/applications:
  - Discord app Client ID
  - Client Secret
  - Bot Token. The bot must be invited to the Empire RP server.
  - Server (Guild) ID
  - Role IDs for Judge and LSCSO
- The Redirect URI shown on the connect page must be added under OAuth2 → Redirects in your Discord app.
