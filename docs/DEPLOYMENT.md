# Production server

One script installs the PSA on a fresh Ubuntu 24.04 server. After that the server backs itself up and installs new releases at night, and undoes a release that does not work. The script belongs to the RMM's repository and handles both apps:
**[Production servers](https://github.com/ace027/custom-rmm/blob/main/docs/runbooks/deployment.md)** explains the install, the Cloudflare tunnel, updates, undo, backups and restore. This page has only what is special about the PSA.

The dev server ([dev-server.md](dev-server.md)) and `docker-compose.yml` are not part of this. [AZURE_DEPLOY.md](AZURE_DEPLOY.md) is another way to run the PSA, on Azure Container Apps, without the nightly updates.

## Before you start
- A server with 8 GB of memory. The malware scanner alone uses up to 3 GB.
- The staff sign-in app in Entra ([ENTRA_SETUP.md](ENTRA_SETUP.md)), with the redirect addresses for your web address.

The setup asks for the web address, the first administrator's sign-in address, and that app's tenant ID, client ID and secret. It makes everything else, including `CREDENTIALS_KEY`.

## Settings that can wait
Set them with `sudo mspctl set psa NAME`. The PSA restarts by itself.

| Name | For |
|---|---|
| `RMM_WS_ORIGIN` | Remote sessions in the browser, such as `wss://rmm.example.com` |
| `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET`, `MAIL_MAILBOX` | Email to tickets ([MAIL_SETUP.md](MAIL_SETUP.md)). **The PSA sends no email until all four are set** |
| `PORTAL_ENTRA_CLIENT_ID`, `PORTAL_ENTRA_CLIENT_SECRET` | Microsoft sign-in for the client portal ([PORTAL_SSO.md](PORTAL_SSO.md)) |
| `ENTRA_CLIENT_SECRET` | Renewing the staff sign-in secret before it expires |

## Release
Actions > **Release server** > Run workflow. Servers install it the next night.

During an update the worker stays off until the new release has passed its test, so an update that is undone has not sent or fetched any email.

## After an undo or a restore
The PSA goes back to an earlier moment, but the outside world does not. Before people carry on, compare the time of the update or the backup with now:

- **Emails** that arrived since then are missing from the PSA, and it does not fetch them again because they are marked as read. Mark them as unread in the support mailbox, and the PSA takes them in again.
- **Invoices** sent since then are missing too, so their numbers would be used a second time. Look up the last one in the mailbox's sent items, and raise the next number past it under Settings > General > Invoice numbers.

## Changing the stack
- `deploy/compose.prod.yaml` is the production stack and `deploy/app.json` says how each setting is made or asked for. `deploy/tests/test_psa_server.py` checks that they match, and runs a whole install, update, undo and restore in CI.
- A new setting that an administrator must answer (`"required": true` without a default) stops the nightly update until someone answers it. Give it a default if you can.
