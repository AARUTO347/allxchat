# ALLXCHAT — WebMCP Setup

WebMCP (Chrome origin trial, Chrome 149+) lets AI agents call structured page tools instead of simulating clicks. ALLXCHAT registers tools as a **progressive enhancement**: unsupported browsers see no change.

## Tools registered (`src/lib/webmcp.ts`)
| Tool | Effect | Safety |
|---|---|---|
| `list_conversations` | Lists the signed-in user's conversations (titles, unread, previews) | read-only, untrusted content |
| `open_conversation` | Navigates to a conversation by id or name | navigation only |
| `search_people` | Searches users by name/username | read-only |
| `search_messages` | Searches message text in one conversation | read-only, untrusted content |
| `summarize_conversation` | AI-summarizes recent messages (Groq proxy, authenticated) | read-only |
| `focus_message_search` | Opens conversation + directs to in-chat search | navigation only |

Registration happens in `AppBootstrap` (`src/App.tsx`) with component-lifecycle AbortControllers (unregister on unmount). Tools return structured JSON (no raw HTML). Message content is flagged `untrustedContentHint` so agent hosts apply prompt-injection handling.

## Security model
- **Signed-in only**: every tool re-checks `useAuthStore` profile and throws otherwise; data comes from the same RTDB reads the UI uses (rules still enforce membership).
- **No send/delete tools** in v1 — agents can read/navigate/summarize but cannot send messages, delete, or call. Adding a consequential send tool is a deliberate future decision (would need `consequentialHint: true` + in-app confirmation).
- `Permissions-Policy: tools=(self)` is set on Firebase/Netlify/Vercel (default is already `self`; explicit for clarity). Cross-origin iframes get no tools unless delegated.
- Nothing changes on browsers without `navigator.modelContext` (all non-Chrome-trial browsers today): `registerWebMCPTools` returns `false` immediately.

## Trying it
1. Chrome 149+ with `chrome://flags/#enable-webmcp-testing` Enabled (or the WebMCP origin trial on your origin).
2. Sign in to ALLXCHAT, open DevTools → Application → WebMCP to inspect registered tools/schemas.
3. Or install Google's *Model Context Tool Inspector* extension and prompt e.g. "summarize my conversation with Test B".
