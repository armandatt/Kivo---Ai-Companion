# Kivo → Kio: what keeps the old name, and why

The product, its emails, legal pages, prompts, store copy and directory copy say **Kio** (and **Kio Connect**) from Release 1. The names below keep the old spelling on purpose: each one is part of a saved file, a stored record, an installed client, a signed request or a deployment, and changing it would break something that already exists.

`packages/api/src/brand/__tests__/brand-name.test.ts` fails on the word "Kivo" anywhere else in the product's source.

## Files people already have

| Kept | Where | Rule |
|---|---|---|
| `.kivo` files, `application/vnd.kivo.map+zip`, `application/vnd.kivo.note+zip` | `packages/api/src/portable/kivo-archive.ts`, `apps/api/lib/nova/portable-access.ts`, the web file pickers | Accepted for ever. New exports are `.kio` with the `vnd.kio` types. Pickers accept `.kio` and `.kivo`. |
| Format names `kivo.archive/1`, `kivo.map/1`, `kivo.map/2`, `kivo.note/1` | `packages/api/src/portable/format-names.ts` | Read for ever. New files say `kio.archive/1`, `kio.map/2`, `kio.note/1`. A reader turns the other spelling into the written one as soon as a file is parsed. `kivo.map/1` has no new spelling: nothing has written it since 25 Nov 2026. |
| `kivo-image:` and `kivo-file:` links | Note bodies in the database, and inside portable files | Kept as the internal link scheme, read and written. Learners never see it. A `kio-image:` scheme was optional in the spec and is not introduced. |
| `kivo-` prefixes on import keys (`linkClientId`, `assetClientKey`, `taskKeyPrefix`), `kivo-map-source` | `packages/api/src/portable/import.ts`, `export.ts` | Keep re-imports recognising what an earlier import made. Changing them would duplicate maps. |

## Stored records and reporting

| Kept | Where | Rule |
|---|---|---|
| Polar metadata `kivo_user_id`, `kivo_plan` | `packages/api/src/billing/polar.ts` | Read as is. Existing subscriptions are never rewritten. |
| Usage class `"kivo"` and cost key `kivo_funded` | `packages/api/src/billing/accounting/` | Historical usage rows. Labels shown to people say Kio. |
| Reporting key `kivo_connect` | `packages/api/src/connect/`, usage reports | Historical rows. |
| `placedBy: "kivo"` | Capture drafts (`capture-draft-rules.ts`) | A stored value meaning "placed automatically". |
| Note export request `format: "kivo"` | `apps/api/app/api/nova/portable/notes/export/route.ts`, `note-share.tsx` | A value sent by the web app. The file it returns is `.kio`. |
| Journey field `daysWithKivo`, connect field `kivoUrl` | `apps/api/journey/route.ts`, connect responses | Field names in responses. The text shown says Kio. A `kioUrl` alias can be added if a client needs it. |
| Creature name "Kivo" | `UserProfile.creatureName` (no database default) | A learner's chosen or saved name is never rewritten. The page's fallback is now "Kio", and activity text matches both names. |

## Installed clients, signing and operations

| Kept | Where | Rule |
|---|---|---|
| MCP server id `kivo` | `apps/api/lib/connect/mcp.ts`, `docs/integrations/chatgpt-plugin/*.json` | What installed ChatGPT and Claude connections know the server as. Its title is Kio. |
| `KIVO_CONNECT_ORIGIN`, `KIVO_DISABLE`, `KIVO_READ_ONLY`, `KIVO_E2E_API` | Environment | Unchanged in Release 1. Release 2 adds `KIO_*` names that are read first, falling back to these. |
| Signing input `kivo-auth-proxy-v1`, header `x-kivo-file-name` | `apps/web/app/api/auth-proxy.ts`, `packages/api/src/auth/secrets.ts`, portable uploads | Rotated only in Release 2, with both versions accepted until every session has expired. |
| Safari ids `app.kivo.Nova`, `app.kivo.Nova.Extension` | `apps/extension/safari` | Changing them makes a new app in Apple's eyes. Not changed until signing is checked and the founders approve. |
| CSS classes and component names (`.kivo-app`, `data-kivo-theme`, `KivoLogo`, `useKivoTheme`, `buildKivo`, …) and file names (`kivo-archive.ts`, `kivo-brand.tsx`) | Code | Never shown to anyone. Renaming them adds risk and no visible change. |
| Browser storage keys | Web app and extension | Renaming loses what people have open (drafts, settings). Release 2 adds the drafts move step. |
| Render service names, Vercel project names, the GitHub repository name | Hosting | Not visible to learners. Renaming them moves deploy hooks; out of scope. |
| `thekivo.in` addresses | Web, emails, extension (`NOVA_URL`), directory copy | Release 1 keeps the current origin. Release 2 moves to `www.thekio.in`; `thekivo.in` stays attached and later redirects. |
| `Contact@thekivo.in` | Legal pages, support links, plugin author | Kept until a test email to `contact@thekio.in` is confirmed to arrive; the old address keeps working after the switch. |
| Sender address on `thekivo.in` | `RESEND_FROM_EMAIL` | Kept until `thekio.in` is verified in Resend. The sender's display name is already Kio. |

## History, kept as it was

- The Terms and Privacy Policy published on 23 Nov 2026 stay readable at `/terms/2026-11-23` and `/privacy/2026-11-23` (not indexed), with their original text.
- The previous ChatGPT plugin package `docs/integrations/kivo-chatgpt-plugin.zip`; the new one is `kio-chatgpt-plugin.zip`.
- Dated reports, audits and design records under `docs/` and `design/review/`, and the separate IP audit. New dated editions are made where the brief asks; originals are never edited.
- Tests that use made-up bot names (`@KivoBot`) as input data.
