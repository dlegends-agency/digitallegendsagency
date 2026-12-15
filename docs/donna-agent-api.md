# Donna agent API

Lets an AI agent on another website, or on your Mac, use Donna and her brain.

**Endpoint:** `https://digitallegendsagency.com/api/agent`
**Auth:** `Authorization: Bearer <DONNA_API_KEY>` (or the header `x-api-key`).
Call it from a server or a local agent, **never from browser JavaScript**: anything in a web page can be read by visitors, and the key would leak. There is no CORS on purpose.

## One-time setup

1. Make a key (at least 24 characters). On your Mac:
   ```bash
   openssl rand -hex 32
   ```
2. In Cloudflare, Pages project, Settings, Variables and Secrets, add a **Secret** named `DONNA_API_KEY` with that value.
   - Several agents: `website-agent:KEY1,mac-agent:KEY2`. The name is only a label, and shows as the author of notes an agent saves.
   - Optional **Text** variable `DONNA_API_WRITE` = `true` lets agents save to the brain. Leave it unset for read-only.
3. Run `supabase/add-agent-api.sql` once in the Supabase SQL Editor.
4. Redeploy.

To revoke an agent, remove its key and redeploy. To rotate, add the new key, update the agent, then remove the old one.

## Actions

Every call is `POST /api/agent` with a JSON body. `GET /api/agent` (with the key) lists the actions.

| action | body | returns |
| --- | --- | --- |
| `ask` | `{ "message": "..." }` or `{ "messages": [{ "role": "user", "content": "..." }] }` (keep history yourself, last message must be the user's) | `{ reply, sources, recalled, model }` |
| `search` | `{ "query": "...", "kind": "all\|task\|project\|doc\|meeting\|note" }` | `{ results }` (matching items with extracts and ids) |
| `read` | `{ "kind": "task\|project\|doc\|meeting\|note", "id": "..." }` | `{ text }` |
| `notes` | `{}` | `{ notes: [{ id, title, kind, updated }] }` (the brain) |
| `drive_search` | `{ "query": "..." }` | `{ results }` (Drive files shared with the service account) |
| `drive_read` | `{ "id": "..." }` | `{ text }` |
| `remember` | `{ "title": "...", "kind": "client\|project\|person\|decision\|meeting\|note", "content": "..." }` | `{ saved }` (needs `DONNA_API_WRITE=true`; an existing title gets the text appended) |

`ask` can take up to a minute or two; leading spaces may come before the JSON, which any JSON parser accepts.

## Examples

```bash
curl -s https://digitallegendsagency.com/api/agent \
  -H "Authorization: Bearer $DONNA_API_KEY" -H "content-type: application/json" \
  -d '{"action":"ask","message":"What did we decide in the last meeting?"}'
```

```python
import os, requests
def donna(**body):
    r = requests.post("https://digitallegendsagency.com/api/agent",
                      headers={"Authorization": f"Bearer {os.environ['DONNA_API_KEY']}"},
                      json=body, timeout=180)
    r.raise_for_status()
    return r.json()

print(donna(action="search", query="Adlington onboarding")["results"])
```

```js
const donna = (body) => fetch('https://digitallegendsagency.com/api/agent', {
  method: 'POST',
  headers: { authorization: `Bearer ${process.env.DONNA_API_KEY}`, 'content-type': 'application/json' },
  body: JSON.stringify(body),
}).then((r) => r.json())
```

### As tools for an agent (function calling)

Give your agent these and have each one call `donna(...)` above:

```json
[
  { "name": "donna_ask", "description": "Ask Donna, the Digital Legends Agency assistant, a question about projects, tasks, meetings and documents.", "parameters": { "type": "object", "required": ["message"], "properties": { "message": { "type": "string" } } } },
  { "name": "donna_search", "description": "Search Donna's company memory and brain.", "parameters": { "type": "object", "required": ["query"], "properties": { "query": { "type": "string" }, "kind": { "type": "string", "enum": ["all", "task", "project", "doc", "meeting", "note"] } } } },
  { "name": "donna_read", "description": "Read one item found by donna_search in full.", "parameters": { "type": "object", "required": ["kind", "id"], "properties": { "kind": { "type": "string" }, "id": { "type": "string" } } } },
  { "name": "donna_remember", "description": "Save a lasting fact to Donna's brain.", "parameters": { "type": "object", "required": ["title", "content"], "properties": { "title": { "type": "string" }, "kind": { "type": "string" }, "content": { "type": "string" } } } }
]
```
Map `donna_ask` to `{action:"ask", message}`, and so on.

## What an agent can and cannot reach

- Can: projects, tasks (with comments and checklists), non-private docs, meeting notes, brain notes, Drive files shared with the service account.
- Cannot: anyone's private Donna chats, private docs, or login details. Lines that look like passwords or keys are hidden before text is returned. `ask` is read-only; it cannot create or change tasks.
- With the key, an agent sees everything above, like a super admin. Treat the key like a password, and give each agent its own.

## Errors

`401` bad or missing key · `400` bad body · `403` writing is off · `424` the AI model or Drive failed (the message says why) · `503` not set up (the message names the missing setting).
