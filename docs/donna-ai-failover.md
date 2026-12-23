# Donna: AI service failover

When there is no `ANTHROPIC_API_KEY`, Donna (dashboard `/api/ai`, agent API `/api/agent`, daily reports and automations) uses
OpenAI-compatible services. They are tried in this order, and a service whose key is not set is skipped:

| # | Service | Cloudflare Pages env | Models tried (override) | May keep data? |
|---|---------|----------------------|-------------------------|----------------|
| 1 | OpenRouter (or `AI_BASE_URL`) | `AI_API_KEY` | free tool-capable models from its list (`ASSISTANT_MODEL`, `AI_FALLBACK_MODELS`) | No by default (`data_collection: deny`); yes if `AI_ALLOW_DATA_COLLECTION=true` |
| 2 | FreeLLMAPI (our own, on the VPS, `https://189-31-45-1.sslip.io`) | `FREELLMAPI_BASE_URL`, `FREELLMAPI_API_KEY` | `nemotron-3-ultra-550b`, `kilo-auto`, `auto` (`FREELLMAPI_MODELS`) | **Yes** |
| 3 | NVIDIA NIM (`integrate.api.nvidia.com/v1`) | `NVIDIA_API_KEY` | `nvidia/nemotron-3-ultra-550b-a55b`, `qwen/qwen4-35b-a3b`, `nvidia/nemotron-3.5-lightning-30b-a3b` (`NVIDIA_MODELS`) | **Yes** |
| 4 | Groq (`api.groq.com/openai/v1`) | `GROQ_API_KEY` | `openai/gpt-oss-120b`, `llama-3.3-70b-versatile`, `qwen/qwen3.8-27b` (`GROQ_MODELS`) | No (set `GROQ_MAY_LOG=true` to treat it as yes) |

Order set by Vincent on 2026-12-22. With the default privacy setting, the services that keep nothing (OpenRouter, Groq)
are tried first with everything, then FreeLLMAPI and NVIDIA with private material held back, so the effective order is
OpenRouter, Groq, FreeLLMAPI, NVIDIA. Set `AI_SHARE_EVERYTHING=true` to use the table order exactly, with nothing held back.

FreeLLMAPI endpoint: Caddy on the VPS (`/etc/caddy/Caddyfile`) serves only `/v1/chat/completions` and `/v1/models` with a
Let's Encrypt certificate; everything else (including the unauthenticated dashboard) returns 404, and FreeLLMAPI itself
returns 401 without its key. Set `FREELLMAPI_BASE_URL=https://189-31-45-1.sslip.io` and `FREELLMAPI_API_KEY` = the unified
key in `~/llm/freellmapi/.unified-key` on the VPS (Jarvis can hand it over privately).

## When it moves on
- **OpenRouter daily limit (429 "per day")**: all its free models share it, so Donna goes straight to the next service and
  skips OpenRouter for 30 minutes (while that server copy stays warm). Groq's daily limits are per model, so there the next
  Groq model is tried.
- **Key refused (401) or unreachable**: next service (rested 5 minutes).
- **No answer within 90 s** (40 s for reports): next model; a second slow model on the same service: next service.
- **Other 429, 403, 4xx, empty answer**: next model; **500/502/503**: one retry, then next model.
- If the whole request runs out of time (240 s), it stops there.
- One conversation stays on the service and model that answered first, so tool calls are not split between models.
- If every service fails, the error names each one and why, for example:
  `None of the AI services could answer. Tried OpenRouter (free daily allowance used up), NVIDIA (key refused), Groq (429 …), FreeLLMAPI (could not be reached). Daily allowances reset at midnight UTC.`
- The reply's "Answered by" line names the model and service, e.g. `gpt-oss-120b via Groq`.

## Privacy
Donna reads private meeting notes, docs, chats and Drive files. Services that may keep or train on what they are sent never get them:

1. First pass: only services that do not keep data (OpenRouter with `data_collection: deny`, Groq), with everything.
2. Only if none of them answers: services that may keep data (NVIDIA, FreeLLMAPI, and OpenRouter when `AI_ALLOW_DATA_COLLECTION=true`),
   with meetings, docs, chats and Drive held back. This is the same rule as before for OpenRouter with data collection allowed.
   The context is rebuilt from scratch, so nothing read in the first pass carries over. Donna's earlier replies in the
   conversation are left out too (they may quote private material), so that service sees only the person's own messages.
   The reply then says *"Answered by NVIDIA, which may keep what it is sent, so meetings, documents, chats, Drive files and
   my earlier replies were not shared with it."*
3. `AI_SHARE_EVERYTHING=true` switches this off (everything goes to every service). Not recommended.

Task data, projects, team profiles and brain notes are sent to every service, as before.

Why each service is classified the way it is (checked 2026-12-22):
- **NVIDIA**: [NVIDIA API Trial Terms of Service](https://assets.ngc.nvidia.com/products/api-catalog/legal/NVIDIA%20API%20Trial%20Terms%20of%20Service.pdf)
  §3.3(iv): NVIDIA collects "User Content and Generated Content to improve NVIDIA products and services, including AI models";
  §2.6(a): do not send confidential information. Also §1.2/§1.4: the free trial is for "internal testing and evaluation
  purposes, not in production". Kevin should decide whether Donna counts as production.
- **Groq**: [Your Data in GroqCloud](https://console.groq.com/docs/your-data): inference data is not retained by default and not
  used for training; it may be logged for up to 30 days for reliability or abuse investigations unless Zero Data Retention is
  switched on. **Switch ZDR on** in Groq Console → Data Controls when the key is created.
- **FreeLLMAPI**: forwards requests to many free services (kilo, ovh, …) whose terms we have not checked, so it is treated as
  "may keep data".

## Exposing FreeLLMAPI to Cloudflare (needs Kevin's approval, not done yet)
FreeLLMAPI runs on the VPS on `127.0.0.1:3001` only (checked: only sshd listens publicly, ufw is inactive). Cloudflare Pages
cannot reach loopback, so FreeLLMAPI stays unused until it is reachable over HTTPS. What we checked on the VPS:
`/v1/models` and `/v1/chat/completions` return **401 without the unified key**, but the **dashboard at `/` returns 200 without a key**,
so the whole port must never be exposed, only the two `/v1` paths.

**Recommended: a named Cloudflare Tunnel** (no open inbound port, TLS by Cloudflare, nothing to renew):

```sh
# on dl-vps
# 1. Install cloudflared from Cloudflare's apt repo (pkg.cloudflare.com), then:
cloudflared tunnel login                         # Kevin authorises the Cloudflare zone in the browser
cloudflared tunnel create dl-freellmapi
cloudflared tunnel route dns dl-freellmapi llm.<our-domain>
# 2. /etc/cloudflared/config.yml
#   tunnel: dl-freellmapi
#   credentials-file: /etc/cloudflared/<tunnel-id>.json
#   ingress:
#     - hostname: llm.<our-domain>
#       path: ^/v1/(chat/completions|models)$
#       service: http://127.0.0.1:3001
#     - service: http_status:404                 # dashboard, /api/* and everything else stay private
sudo cloudflared service install && sudo systemctl enable --now cloudflared
# 3. Rate limit and real client IP in ~/llm/freellmapi/.env, then restart the container:
#   PROXY_RATE_LIMIT_RPM=60
#   TRUST_PROXY=1
cd ~/llm/freellmapi && sudo env -u PORT HOST_BIND=127.0.0.1 PORT=3001 docker compose up -d freellmapi
```

Also add a Cloudflare WAF rate-limiting rule on `llm.<our-domain>` (e.g. 60 requests/min per IP, block 10 min).

Check before setting the Pages env:
- `curl https://llm.<our-domain>/` → 404 (dashboard not reachable)
- `curl https://llm.<our-domain>/v1/models` → 401 (key required)
- `curl -H "Authorization: Bearer $(cat ~/llm/freellmapi/.unified-key)" https://llm.<our-domain>/v1/models` → 200

Then set `FREELLMAPI_BASE_URL=https://llm.<our-domain>/v1` and `FREELLMAPI_API_KEY=<VPS unified key>` in Cloudflare Pages.
Rollback: `sudo systemctl stop cloudflared` (and unset the two env vars).

Alternative: Caddy with automatic Let's Encrypt on the same subdomain, `ufw allow 22,80,443`, a Caddy `path` matcher for the same
two paths (everything else `respond 404`), and FreeLLMAPI's `PROXY_RATE_LIMIT_RPM` for the rate limit. More moving parts
(open ports, certificate renewal), so the tunnel is preferred.

Capacity note: VPS FreeLLMAPI uses keyless free tiers only (kilo does most of the work), and the VPS's own free-model jobs share it.

## Tests
`npm test` runs `tests/failover.test.mjs` with `fetch` mocked (no AI service is called): daily limit → next service, keyless
service skipped, every service failing → one error naming each, timeouts, 5xx retry, tool calls through the fallback, the privacy
passes, and Donna's tool loop (`askCompatible`) answering through the fallback.
