# Permissions

Roles and what they may do live in one place, `backend/app/permissions.py` (`MATRIX`). Default is deny. `/api/v1/auth/me` returns the signed-in user's permission list, so the UI hides actions the user cannot take; the server enforces them regardless.

## Clients (organizations)
| Action | Permission | Roles |
| --- | --- | --- |
| See clients, sites and contacts | `org:read` | every staff role |
| Add and edit clients, sites and contacts (including archiving a site or contact) | `org:write` | admin, manager, tech |
| Archive or restore a client (`POST /organizations/{id}/archive`, `/unarchive`) | `org:archive` | admin |

## Security
| Action | Permission | Roles |
| --- | --- | --- |
| See the Security page and its history | `org:read` | every staff role |
| Accept a problem on a device until a date, or stop accepting it (`/security/accepted-risks`) | `risk:accept` (never on an API key) | admin, manager |

## Projects
| Action | Permission | Roles |
| --- | --- | --- |
| Cancel a project (`POST /projects/{id}/status` with `cancelled`) | `project:cancel` | admin |

Project money (`budget_cents`, `fixed_fee_cents`, and in the budget `cost_at_rates_cents`, `billed_cents`, `remaining_cents`) needs `invoice:read`; other roles get `null` there but still see hours. Setting a billing field needs `billing:write`. Cost rates are only on the admin endpoints (`GET /users/cost-rates`, `GET|PUT /users/{id}/cost-rate`, `user:manage`); `GET /users` never carries them.

## Finance data shown outside billing
Agreement prices and the amount of a renewal opportunity (copied from the agreement) need `invoice:read` (admin, manager, billing). Other roles get `null` for those amounts, and the CRM forecast leaves withheld renewal amounts out of its money totals. See CRM.md.
