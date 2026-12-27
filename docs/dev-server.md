# Dev server deploy

On every push to `main` (a merged PR, already tested by PR CI), `.github/workflows/deploy-dev.yml` redeploys the stack
(compose project `psa-dev`) on the home Ubuntu 24.04 VM through a self-hosted runner.

## Runner
1. In GitHub: Settings > Actions > Runners > New self-hosted runner (Linux x64). Follow the
   download and `config.sh` steps, and give it the labels `self-hosted,linux,dev-server`.
   A runner serves one repo, so register a separate runner for each repo (PSA and RMM),
   each in its own directory.
2. Run it as a service: `sudo ./svc.sh install <user> && sudo ./svc.sh start`.
3. Let that user run Docker: `sudo usermod -aG docker <user>`, then restart the service.
   Docker with the compose plugin must be installed.

## Server env file
The file is never in git. Create it from the example and fill in real secrets:

    sudo mkdir -p /srv/psa
    sudo cp .env.example /srv/psa/.env
    sudo chown <runner-user> /srv/psa/.env && chmod 600 /srv/psa/.env

The deploy fails with a clear message if `/srv/psa/.env` is missing.

## Malware scanner memory
The deploy also starts ClamAV (`clamav`), which checks ticket attachments. It uses about 1.5 GB of memory, at
most 3 GB. It runs in a step of its own, so the deploy succeeds even if the scanner does not start; Settings >
Mail and calendar then says it cannot be reached. If the VM is short of memory, turn it off in `/srv/psa/.env`:

    CLAMAV_HOST=
    CLAMAV_REPLICAS=0

and re-run the deploy. See "Malware scanning" in [MAIL_SETUP.md](MAIL_SETUP.md).

## Sharing the VM with the RMM
The PSA proxy publishes host ports 80 and 443 (`HTTP_PORT`, `HTTPS_PORT`). The RMM
also defaults to 443, so set `RMM_HTTPS_PORT=8443` in `/srv/rmm/.env`. The RMM's other
host ports (127.0.0.1 only: 5432, 4222, 8222, and `RMM_API_PORT` 8080) do not clash
with the PSA, which publishes nothing else.

## Remote shell on the dev VM
Add `RMM_WS_ORIGIN=wss://192.168.250.10:8443` to `/srv/psa/.env` so the PSA's CSP lets the
browser open the RMM shell WebSocket (see the Remote shell section of
[INTEGRATIONS.md](INTEGRATIONS.md)). The browser must also trust the dev RMM's CA.

RMM follow-up: the RMM dev manifest (`scripts/dev-trust.sh` in the RMM repo) hard-codes
`console_rp_id` `localhost` and `console_origins` `['https://localhost']`. Until it lists the
PSA origin and the PSA host as RP ID, key registration and shell signing from the PSA fail on the
dev VM.
