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
Editing a "check" step here? Change the alert's `action` in `rules.tf` too.

## Where to look

- **Dashboard:** "UKMA Data" in Grafana.
- **Logs:** Explore → Loki, `{cluster="parser-live", namespace="parser", component="worker"}` (or `api`, `migrate`).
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
Check the sign-in first: if [Sign in failed](#sign-in-failed) fires too, the crawls stay stopped until the worker restarts.
If the worker logged an HTTP 5xx, from the sign-in or from the first pages, and then `Next crawl scheduled` an hour later, the site itself failed.
No restart is needed: the worker tries again every hour for a day, then once a day, and a try sends the password if it gets as far as the sign-in. After a good try the crawls go back to the time of day of the first failed one.
This alert ends 24 hours after the last failed run, also when a later try worked.
If the sign-in worked, read the run's `report` and the worker's `Page failed` lines. The next crawl then tries again by itself.

### Daily source stale

One of the two latest academic years, or smart.ukma, has had no successful run for 36 hours.
Check whether the worker runs, whether a sign-in failed ([Sign in failed](#sign-in-failed)) and whether its runs fail.
If the last run failed and the cause is fixed, restart the worker to try again at once ([Sign in failed](#sign-in-failed)).

### Older year stale

An older academic year has had no successful run for 10 days.
Older years take turns, one per crawl, so each comes round about weekly.
Check that year's latest run.

### Crawl stalled

A run is `running`, and no page has finished for an hour, in any running run.
The metric is one value for the whole crawl: progress on one run keeps the alert quiet for another run that is idle.
Check the worker's logs and the database.
A crawl left open by a database outage resumes an hour later by itself.
So does a САЗ crawl whose new sign-in the site answered with a 5xx: it is tried every hour for a day, then once a day, and this alert can fire between the tries.
A run that stays `running` with nothing working on it keeps this alert firing.

## Logs

### Sign in failed

A sign-in was refused or ended in a way the worker can't judge, and that source's crawls stopped until the worker restarts: a Microsoft error page, another host such as an MFA page, a broken connection, a form that did not parse, or a site still signed out after a fresh sign-in.
A site that answers 5xx after Microsoft accepted the account does not stop the crawls and does not fire this alert ([Run failed](#run-failed)).
The alert keeps firing until the worker signs in to that source again, however long that takes.
After a restart the worker tries again at once, or 10 minutes after the last page it asked for if that is later. If the source's last run succeeded, it waits 24 hours from the start of that run instead.
Changing the rule's query or pausing the rule in the meantime ends the alert with ⚪ although nothing is fixed. [Daily source stale](#daily-source-stale) still fires after 36 hours.
Each try, so each restart after a failure, sends the password: check the account first.
To change it, see [Before the first deploy](../../infra/deploy/parser/README.md#before-the-first-deploy), then restart the worker.

From GitHub: Actions → "UKMAData Parser Pipeline" → Run workflow, on `main`.
It deploys `main` as it is, and the worker restarts when the image tag changes.
If "Roll out" in the deploy job says `deployment.apps/parser-worker unchanged`, that commit was already live and nothing restarted. Then restart on the node:

```bash
sudo k3s kubectl -n parser rollout restart deployment/parser-worker
```

Restart when no САЗ crawl is running (it runs from 22:05 to about 02:00 Kyiv time): a restart cuts it, and it resumes within 10 minutes with one more sign-in.
After a failed САЗ crawl a restart also sets the time of the next ones: restart in the daytime, and САЗ is crawled at that time every day.
Don't run `crawl-smart` with `kubectl exec` in the worker's container: two Node processes don't fit its memory limit, so the container is killed and the restarted worker sends the password again.

### Error logged

The api, worker or migrate Job logged an `ERROR` or `FATAL` line, other than the one that says a source's crawls stopped.
A site that answers 5xx during the sign-in logs one too, at each try ([Run failed](#run-failed)).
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
