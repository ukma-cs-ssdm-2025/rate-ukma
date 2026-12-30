# UKMA Data alerts

What each alert means and what to check.
The two alerts for the site itself, rateukma.com, are under [Rate UKMA](#rate-ukma).
The numbers here are the defaults in [`variables.tf`](../../infra/deploy/parser/grafana/variables.tf).
The rules are in [`infra/deploy/parser/grafana/rules.tf`](../../infra/deploy/parser/grafana/rules.tf), decided in [ADR-0024](../architecture/decisions/0024-parser-alerting.md).
Setup and changes are in the [infrastructure README](../../infra/deploy/parser/README.md#alerts-grafana).

## The Telegram message

🔴 is critical, ⚠️ is a warning, 🟢 is over, ⚪ is no longer reported.
🟢 says what is true now. "No new errors" or "No failed crawl run" only means that time passed, not that somebody fixed it.
⚪ means that the alert ended without a normal value: its series is gone, or its rule was changed, paused or deleted. Check it yourself.
One message covers one alert: what broke, for which sources or pods, the first step, and links to the entry below and to the alert's rule in Grafana.
The rule's page shows the graph of its query and every instance.
When the parser's logs help, the message also has a `Logs` link, which opens them from an hour before the alert.
Editing a "check" step here? Change the alert's `action` in `rules.tf` too.

## Where to look

- **Dashboard:** "UKMA Data" in Grafana.
- **Logs:** Explore → Loki, `{cluster="parser-live", namespace="parser", component="worker"}` (or `api`, `migrate`). The "UKMA Data logs" dashboard has ready queries.
- **Node:** `ssh deploy@<ipv4>`, then `sudo k3s kubectl -n parser get cluster,pods`.
- **Runs:** `sudo k3s kubectl -n parser exec -it <primary> -- psql parser`, then

  ```sql
  SELECT id, source_part, status, started_at, finished_at, report FROM runs ORDER BY id DESC LIMIT 10;
  ```

Don't paste page content or student data into chats, issues or PRs.

To mute an alert during planned work, add a silence in Grafana (Alerting → Silences) with an end time.

## Crawls

### Run failed

A run ended `failed` in the last 24 hours.
A failed catalog page, a long rate limit or a failed sign-in fails a САЗ run, and any failed list fails a smart.ukma run.
Check the sign-in first: if it failed, the crawls need a restart only when the worker's log says `Crawling stopped until the worker restarts` ([Sign in failed](#sign-in-failed)).
If it worked, read the run's `report` and the worker's `Page failed` lines.
In every other case the next crawl tries again by itself.

### Daily source stale

One of the two latest academic years, or smart.ukma, has had no successful run for 36 hours.
Check whether the worker runs, whether a sign-in failed ([Sign in failed](#sign-in-failed)) and whether its runs fail.
If only smart.ukma is stale and the cause is fixed, crawl it now instead of waiting for the next day: [Crawl smart.ukma by hand](#crawl-smartukma-by-hand).

### Older year stale

An older academic year has had no successful run for 10 days.
Older years take turns, one per crawl, so each comes round about weekly.
Check that year's latest run.

### Crawl stalled

A run is `running`, and no page has finished for an hour, in any running run.
The metric is one value for the whole crawl: progress on one run keeps the alert quiet for another run that is idle.
Check the worker's logs and the database.
A crawl left open by a database outage resumes an hour later by itself.
If its sign-in failed too, it waits for the next regular crawl after a site failure, or for a worker restart after any other failure ([Sign in failed](#sign-in-failed)).
A run that stays `running` with nothing working on it keeps this alert firing.

## Logs

### Sign in failed

A sign-in to a source failed. The worker's log line says which kind:

- `Crawling waits for the next crawl: the <source> site failed after the sign-in`: Microsoft accepted the account, and the site then answered HTTP 5xx.
  The account is fine and nothing needs doing: the next regular crawl, about a day later, signs in again.
  If it keeps failing day after day, check the site in a browser.
- `Crawling stopped until the worker restarts: the <source> sign-in failed`: the account was refused (`Microsoft error …`), the sign-in stopped on another host such as an MFA page, or the worker could not tell what happened.
  Its crawls stay stopped until the worker restarts; follow the steps below.

The alert keeps firing until the worker signs in to that source again, however long that takes.
After a restart that is at the source's next crawl, which can be a day away.
Changing the rule's query or pausing the rule in the meantime ends the alert with ⚪ although nothing is fixed. [Daily source stale](#daily-source-stale) still fires after 36 hours.
Each try sends the password, so check the account first.
To change it, see [Before the first deploy](../../infra/deploy/parser/README.md#before-the-first-deploy), then restart the worker:

1. Open **Actions → Restart Parser Worker → Run workflow** and keep the branch on `main`.
2. Wait for the run to finish. It fails if the new worker doesn't start.

The new worker may send the password again, so don't restart to see if it helps.
A restart waits for a running deploy, and doesn't change the version or touch the API.

If GitHub Actions is unavailable, restart from the node:

```bash
sudo k3s kubectl -n parser rollout restart deployment/parser-worker
```

#### Crawl smart.ukma by hand

Use it after the cause is fixed, to check the smart.ukma sign-in and store its lists without waiting for the worker's next crawl.
It usually sends the password once, and again if smart.ukma rejects the new token mid-crawl, so don't repeat it after a refusal.
The account works only if the output says `Signed in to smart.ukma`: a run that a crash left open can finish without signing in.

```bash
sudo k3s kubectl -n parser exec deploy/parser-worker -- node main.js crawl-smart
```

- After changing the account, restart the worker first: the command uses the container's account.
- It only stores the lists. The worker parses them when it next starts or crawls smart.ukma, so restart it after a good run. That also starts a stopped crawl loop again.
- It moves the worker's schedule: after a restart the worker waits 24 hours from the start of the last run, a failed one and one by hand included. An open run this command finishes keeps its first start, so after more than 24 hours the restart crawls at once and sends the password again.
- Its log goes to your terminal, not to Loki, so a good run does not end this alert. The worker's own next sign-in does.

### Error logged

The api, worker or migrate Job logged an `ERROR` or `FATAL` line, other than a failed sign-in.
Read the lines around it in Loki.

### SAZ rate limit

More than 9 pages failed with HTTP 429 in an hour.
САЗ asks us to slow down: check that only one crawl runs against the account, and consider a longer request gap.

### SAZ server errors

More than 200 pages failed with HTTP 5xx in an hour.
Some students pages always answer 500, up to about 80 an hour during a crawl.
A surge means САЗ itself is unwell: check it in a browser and let the next crawl retry.

### No logs

No log line arrived for 2 hours, so the log alerts are blind.
Check Alloy: `sudo k3s kubectl -n monitoring logs deploy/alloy`.

## Service

### API down

`https://data.rateukma.com/health` has failed from every probe for 5 minutes.
Check the node, the `parser-api` pods, Traefik, DNS and the certificate.
The alert also fires when the check itself reports nothing.

### Worker missing

No worker container has reported for 15 minutes.
`sudo k3s kubectl -n parser get pods`, then `describe` the worker pod.

### OOM kill

A container was killed for using more memory than its limit.
The counter can miss a kill whose container disappears before the next scrape, so restarts without this alert can still be memory.
Check memory per pod on the dashboard.

## Node

### Disk space low

Less than 20% of the node's disk is free.
The database volume, container images and unarchived WAL are the usual growth, so check which of them grew.
`local-path` doesn't enforce volume sizes.

### Disk almost full

Less than 10% is free.
Postgres stops when `pg_wal` has no room, so first check [WAL archiving failing](#wal-archiving-failing).

### Memory low

Less than 10% of the node's memory has been available for 15 minutes.
Check memory per pod on the dashboard.

### Certificate expiring

A certificate expires in under 14 days, so renewal is not working.
`sudo k3s kubectl get certificate,certificaterequest,challenge -A`.
HTTP-01 needs port 80 and the DNS record.

### Certificate not ready

cert-manager has reported a certificate as not ready for an hour.
`sudo k3s kubectl -n <namespace> describe certificate <name>`.

## Database

See [Database](../../infra/deploy/parser/README.md#database-parser-db) and [Backups](../../infra/deploy/parser/README.md#backups) for the commands.

### Postgres exporter down

An instance's exporter can't reach its Postgres.
Check the pod and its logs.

### Postgres instance missing

Fewer than 2 `parser-db` instances have answered for 10 minutes.
A failover or restart explains a short gap, not this long one.
Check the cluster and its pods.

### Replica not streaming

The primary has no streaming standby, so a failover has nowhere to go.
Check the cluster and its pods.

### Replication lag

The standby is more than 5 minutes behind.
A failover now would lose those writes.
Check the cluster and its pods.

### WAL archiving failing

Postgres failed to archive WAL.
Unarchived WAL grows until the disk is full: follow "If the bucket is unreachable" in [Backups](../../infra/deploy/parser/README.md#backups).

### WAL archive stale

No WAL was archived for 26 hours.
An idle database is normal for hours, but the daily base backup should have produced WAL.
Check archiving and the base backup as in [Backups](../../infra/deploy/parser/README.md#backups).

### WAL never archived

Postgres has recorded no archived WAL at all for 26 hours.
A new primary or a statistics reset starts this way, but the daily base backup should have produced WAL since.
Check archiving and the base backup as in [Backups](../../infra/deploy/parser/README.md#backups).

### Base backup old

No base backup has succeeded for 26 hours, or the metric is gone.
`sudo k3s kubectl -n parser get scheduledbackup,backup`, and check the `plugin-barman-cloud` container's logs.

## Telemetry

### No metrics

No node metrics have arrived for 10 minutes.
The node or Alloy is down, and the other alerts can't be trusted until this resolves.
Check `https://data.rateukma.com/health`, then the node.

### Scrape down

Alloy can't scrape one of its targets.
Check that the target's pod runs and read Alloy's logs.

### Crawl metrics missing

Postgres reports no `cnpg_parser_*` metrics, so the crawl alerts see nothing.
A migration that renames a column or a missing grant does this.
The CNPG instance logs name the failing query.

## Rate UKMA

### Site down

`https://rateukma.com/api/v1/promo-banner/` has failed from every probe for 5 minutes.
The route reads Postgres on every request, so a 200 means that nginx, the app and its database all answered.
Open the site first.
If the pages load but show no data, check the backend and Postgres containers on the server: `sudo docker ps -a`, then `sudo docker logs --since 1h <container>`.
If nothing loads, check the server, nginx, DNS and the certificate.

The checks run every 3 minutes, so the message comes 5 to 10 minutes after the site stops.
The alert needs results from two probes to fire and one successful check to end.
If only one probe reports and it fails, or neither reports, the alert keeps its state.
[API down](#api-down) uses the same probes and fires when they report nothing.

### Nightly update failed

At 05:00 UTC, a job that is switched on had no successful run since 00:00 UTC: it failed or did not run.
A run whose automatic apply failed is not a success, even if its read was.

| In the message | Job | Starts, UTC | Switch |
| --- | --- | --- | --- |
| Teachers | `sync_offering_instructors` | 02:00 | none, always on |
| Catalog | `build_catalog_proposals` | 02:30 | `catalog_sync_proposals` |
| Enrollments | `build_enrollment_proposals` | 03:30 | `enrollments_sync` |

1. Open [/data](https://rateukma.com/data) → «Журнал і правила». A failed read shows its reason.
2. Read the scheduler's logs on the server: `sudo docker logs --since 24h rate_ukma_scheduler`.
   If last night's read succeeded, its automatic apply failed: look for `sync_apply_failed` and `auto_apply_failed`.
   If there was no read, the job did not start or stopped early: look for `skipped`, `ukma_data_forbidden` and `scheduler_job_failed`. A job missed while the scheduler was down waits for the next night.
3. After fixing the cause, wait for the next night or run the job now: `sudo docker exec rate_ukma_scheduler uv run python manage.py <job>`. Like the nightly run, it applies the kinds that are `auto`.

🟢 comes only after a successful run. Applying the waiting changes by hand does not end the alert.
A job that is switched off has no alert. Switching it off, or saving its switch again, while the alert fires ends the alert with ⚪.
A job switched on during a UTC day is first checked at 05:00 UTC the next day.
If Grafana cannot read the site's Postgres, the alert keeps its state and nothing says so: the rule's page in Grafana then shows an error.
