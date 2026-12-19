---
name: lead-finder
description: Pull leads from the live Dr Youth Clinic website (dryouthclinics.com) — booking/enquiry forms, landing-page forms, WhatsApp/Meta leads and AI skin-assessment leads — filter them (date, branch, status, hot/warm/cold, campaign, service, source), export a CSV and summarise them. Use when the user asks for "leads", "new enquiries", "who booked", "hot leads", "leads from campaign X", "leads this week", or wants a lead list/report/export.
---

# Lead Finder — dr-youth-clinic

Leads already land in the site's database. This skill reads them through
the **existing admin API** (the same one the Admin → Leads page uses), so
branch restrictions and phone masking stay as configured. It is
**read-only** — never PATCH/PUT/DELETE a lead from this skill.

Where leads come from:

| Kind | Stored in | Endpoint | Server-side filters |
|---|---|---|---|
| Bookings / enquiries / LP forms / WhatsApp / Meta lead ads | `Booking` | `GET /api/admin/leads` | dateFrom, dateTo, location, status, service, temperature, minScore, maxScore, assignedTo, campaign, search |
| AI skin-assessment (quiz) | `Lead` | `GET /api/admin/quiz/leads` | none (script filters locally) |

## 1. Work out the filters from the request

Turn the user's words into flags. Convert relative dates to absolute
`YYYY-MM-DD` (today's date is in context).

| User says | Flag |
|---|---|
| "this week", "since Monday", "in November" | `--from` / `--to` |
| "hot / warm / cold leads" | `--temperature hot` |
| "new / not contacted / confirmed / no-show" | `--status new` (values: new, contacted, follow_up, confirmed, arrived, completed, no_show, cancelled) |
| a branch / city | `--location "<branch>"` |
| a treatment | `--service "<text>"` |
| a campaign / ad | `--campaign "<text>"` |
| "from Google / Meta / WhatsApp / landing page" | `--source <text>` (matches `source` or `utmSource`) |
| a name or phone | `--search "<text>"` |
| only quiz / only bookings | `--type assessment` / `--type bookings` (default `all`) |

If the request is just "get me leads", default to the last 7 days, all types.
Don't ask questions you can answer with a sensible default.

## 2. Run the script

Node: use system `node` if present; otherwise a portable Node (22+) left in an
earlier scratchpad — find it with
`Get-ChildItem "$env:TEMP\claude" -Recurse -Filter node.exe -Depth 5`.
Write output to **this session's scratchpad**, never inside the repo
(the CSV holds patient contact details).

```bash
node --use-system-ca .claude/skills/lead-finder/scripts/fetch-leads.mjs --from 2026-12-12 --to 2026-12-19 --out "<scratchpad>/leads"
```

`--use-system-ca` is required on this machine: without it Node rejects the
Zscaler proxy certificate (`UNABLE_TO_GET_ISSUER_CERT_LOCALLY`). Run from
PowerShell with `Set-Location "D:\drYCProject\dr-youth-clinic"`.

Credentials come from `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `.env.local`.
`--base` defaults to `https://dryouthclinics.com` (with the "s" — the
no-"s" domain is a different server).

Gotchas:
- Login is rate-limited to **5 tries / 15 min per IP**. On a 401, stop and
  tell the user the credentials were refused — do not retry in a loop.
- The Zscaler proxy drops the odd request (fetch fails / times out). Retry
  once before calling it broken.
- `--max` caps rows (default 2000) to keep runs quick.

## 3. Report

The script prints JSON: totals, top-10 breakdowns (by kind, source,
status, branch, temperature, campaign, service, day), the newest five
leads and the CSV path. Give the user:

1. One line: how many leads, for which period and filters.
2. The breakdowns that matter for their question (e.g. by campaign for an
   ads question, by branch for a branch question) as a short table.
3. Anything actionable: count of `new` leads not yet contacted, hot leads,
   partial (abandoned) forms.
4. The **full absolute path** of the CSV (it opens in Excel; UTF-8 BOM).

Do not paste full phone numbers / emails into chat unless the user asks
for a specific lead. Don't upload the CSV anywhere (Drive, Sheets, an
artifact) unless the user explicitly asks — it is patient data.
