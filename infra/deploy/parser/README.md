# UKMA Data (parser) infrastructure

Terraform and Kubernetes config for the UKMA Data service. Design and decisions: [`docs/parser-service/deployment-infrastructure.md`](../../../docs/parser-service/deployment-infrastructure.md), narrowed to one environment by [ADR-0015](../../../docs/architecture/decisions/0015-parser-single-live-environment.md).

There is one environment, live, at `data.rateukma.com`. There is no parser staging: every environment would crawl the same real САЗ, so a second one only doubles the crawls. Changes are checked locally (`docker compose --profile dev` in `src`) and by the PR checks below before they reach live. The node was staging until 2026-11; [the migration runbook](../../../docs/runbooks/parser-staging-to-live.md) records how it was renamed.

```text
infra/deploy/parser/
├── grafana/              # alert rules and notifications, its own state file (grafana/terraform.tfstate)
├── terraform/
│   ├── modules/
│   │   └── k3s-node/     # Hetzner VM + firewall, k3s installed by cloud-init
│   └── envs/
│       └── live/         # the root module and its state file (live/terraform.tfstate)
└── k8s/
    ├── platform/
    │   ├── operators/    # cert-manager, CloudNativePG (pinned upstream manifests)
    │   ├── config/       # parser namespace, Let's Encrypt ClusterIssuers
    │   └── database/     # parser-db Postgres cluster
    └── app/
        ├── base/         # api, worker, migrate Job, Service, Ingress
        └── overlays/
            └── live/     # host data.rateukma.com
```

Terraform runs from CI only, via [`.github/workflows/parser-infra.yml`](../../../.github/workflows/parser-infra.yml):

- **Pull requests** touching `terraform/` run `terraform fmt -check` and `terraform validate`. These need no credentials.
- **Actions → Provision Parser VM → Run workflow** runs `plan`, or `plan` followed by `apply`:
  1. The **plan** job runs at once and writes the full plan to the run summary.
  2. The **apply** job waits for the reviewer, then applies exactly that plan. It is skipped when the plan has no changes.

  One run at a time, so nothing can change the state between plan and apply.

Don't run `apply` from a laptop. The state holds secrets and must live only in the bucket.

## One-time setup

These steps are manual because Terraform needs them before it can run.

1. **Hetzner project.** Use a dedicated Hetzner Cloud project for the parser, separate from the Rate UKMA VMs. Then neither the API token nor the S3 keys can reach the main app's servers.
2. **State bucket.** In that project, open Object Storage and create the bucket `rate-ukma-parser-tfstate` in `hel1`. All environments share the bucket and are kept apart by key (`<env>/terraform.tfstate`).
   - Keep it **private** (the default).
   - Turn on **versioning** so a broken state can be rolled back.
   - If the bucket name is taken, pick another and update `bucket` in `envs/live/backend.tf`.
3. **Credentials.** In the same project, create:
   - an API token with read & write access (Security → API tokens);
   - an S3 credential pair (Object Storage → S3 credentials);
   - a state encryption key (SSE-C): `openssl rand -base64 32`. Store it in the team password manager too. Terraform needs this exact key for every later plan and apply, and the state can't be read without it.
4. **GitHub Environments.** Create two under Settings → Environments (the third, `Parser Deploy`, comes with [the first deploy](#before-the-first-deploy)):

   | Environment | Used by | Required reviewer | `HCLOUD_TOKEN` |
   | --- | --- | --- | --- |
   | `Parser Plan` | plan job, Parser Platform diff | none (see [Parser Platform](#platform-add-ons-k8splatform)) | **read-only** token |
   | `Parser` | apply job, Parser Platform apply | yes | read & write token |

   - On both, under **Deployment branches and tags**, pick **Selected branches and tags** and allow only `main`. Otherwise a run from any branch could read the secrets.
   - On `Parser`, leave **Prevent self-review** off if you are the only reviewer.
   - With a read-only token in the plan environment, only an approved run can change Hetzner resources.
   - Add these secrets to both:

     | Secret | Value |
     | --- | --- |
     | `HCLOUD_TOKEN` | Hetzner API token (see the table above) |
     | `TF_STATE_ACCESS_KEY` | S3 access key |
     | `TF_STATE_SECRET_KEY` | S3 secret key |
     | `TF_STATE_SSE_CUSTOMER_KEY` | state encryption key (base64, 32 bytes) |
     | `TF_PLAN_ENCRYPTION_KEY` | plan file encryption key: `openssl rand -base64 32`. The plan is uploaded as an artifact, which anyone signed in to GitHub can download from this public repo |

   The plan job also needs `PARSER_SSH_PUBLIC_KEY` and `PARSER_TUNNEL_SSH_PUBLIC_KEY` (see below). The apply job doesn't: the saved plan already holds them.

5. **Check.** Run the workflow with `action: plan`. On an empty project it should plan the server, firewall and SSH key, and `live/terraform.tfstate` should appear in the bucket after the first `apply`.

## Cluster node (`modules/k3s-node`)

The environment is one Hetzner VM running single-node k3s:

- **Firewall:** only 22, 80 and 443 are open. The Kubernetes API (6443) is never public. Reach it through an SSH tunnel.
- **First boot:** cloud-init creates the `deploy` user (sudo) and the `tunnel` user, turns off root and password SSH logins, and installs the pinned k3s. `tunnel` has no shell and no sudo, and its key may only forward to `127.0.0.1:6443`. Deploy Parser logs in as `tunnel`, so an unreviewed deploy gets no shell on the node.
- **k3s settings:** `/etc/rancher/k3s/config.yaml` turns on Secrets encryption at rest. The bundled Traefik is the ingress controller.
- **Later changes:** Terraform ignores changes to `user_data` and SSH keys, because applying them would rebuild the server and wipe the cluster. Upgrade k3s and rotate keys on the node instead.
- **Delete protection:** the server has Hetzner delete and rebuild protection and `prevent_destroy`, so a plan that would replace it (new `image` or `location`, a renamed resource, `terraform destroy`) fails. `server_type`, `name` and `labels` change in place. To rebuild on purpose, first merge a PR that turns the protection off.
- **Upgrading k3s:** bumping `k3s_version` doesn't upgrade a running node. Upgrade on the node, one minor version at a time, then bump `k3s_version` to match so a rebuilt node gets the same version:

  ```bash
  ssh deploy@<ipv4> 'curl -fsSL -o /tmp/k3s-install.sh https://get.k3s.io && sudo INSTALL_K3S_VERSION=<new-version> sh /tmp/k3s-install.sh server'
  ```

  The installer keeps `/etc/rancher/k3s/config.yaml`, so Secrets encryption stays on. system-upgrade-controller can automate this later.

### Before the first `apply`

1. Generate two key pairs for the node, with no passphrase so CI can use them:

   ```bash
   ssh-keygen -t ed25519 -N "" -C parser -f parser                # deploy (admin)
   ssh-keygen -t ed25519 -N "" -C parser-tunnel -f parser-tunnel  # tunnel only
   ```
2. Add these secrets:

   | Secret | Environment | Value |
   | --- | --- | --- |
   | `PARSER_SSH_PUBLIC_KEY` | `Parser Plan` | contents of `parser.pub` |
   | `PARSER_SSH_KEY` | `Parser Plan` and `Parser` | contents of `parser` (the private key) |
   | `PARSER_TUNNEL_SSH_PUBLIC_KEY` | `Parser Plan` | contents of `parser-tunnel.pub` |
   | `PARSER_TUNNEL_SSH_KEY` | `Parser Deploy` | contents of `parser-tunnel` (the private key) |

   Then delete the local private keys, or store them in the team password manager.

### After the first `apply`

1. **DNS:** add a Route 53 A record pointing `data.rateukma.com` at the `ipv4` from the run summary.
2. **Check the node:** wait ~2 minutes for cloud-init, then:

   ```bash
   ssh deploy@<ipv4> 'cloud-init status --wait && sudo k3s kubectl get nodes && sudo k3s secrets-encrypt status'
   ```

   The node should be `Ready` and encryption `Enabled`.
3. **Kubeconfig:** copy the admin kubeconfig into the `PARSER_KUBECONFIG` secret of both `Parser Plan` and `Parser`. Keep its `server: https://127.0.0.1:6443`, because CI reaches it through the tunnel.

   ```bash
   ssh deploy@<ipv4> sudo cat /etc/rancher/k3s/k3s.yaml
   ```

   Its client certificate is valid for 1 year. k3s renews it on the node when it starts within 90 days of expiry, but the secret keeps the old copy, and CI then fails with `Unauthorized`. Check the expiry and refresh the secret yearly:

   ```bash
   ssh deploy@<ipv4> sudo cat /etc/rancher/k3s/k3s.yaml | grep client-certificate-data | awk '{print $2}' | base64 -d | openssl x509 -noout -enddate
   CONFIG=$(ssh deploy@<ipv4> sudo cat /etc/rancher/k3s/k3s.yaml) \
     && for ENV in "Parser Plan" "Parser"; do
          gh secret set PARSER_KUBECONFIG --env "$ENV" --body "$CONFIG"
        done
   ```

4. **Admin access from a laptop:** open a tunnel with `ssh -N -L 6443:127.0.0.1:6443 deploy@<ipv4>`, then use the kubeconfig as is.

## Platform add-ons (`k8s/platform`)

Cluster-wide add-ons, applied by [`.github/workflows/parser-platform.yml`](../../../.github/workflows/parser-platform.yml):

- **`operators/`:** upstream cert-manager and CloudNativePG manifests, pinned to exact releases.
- **`config/`:** the `parser` namespace, the `letsencrypt-staging` and `letsencrypt-prod` ClusterIssuers, and the `parser-deployer` ServiceAccount that Deploy Parser and Restart Parser Worker use. It needs the operator CRDs, so it is applied second.
- **`plugins/`:** the CNPG barman-cloud plugin, pinned to an exact release. It needs cert-manager, so it comes after `config/`.
- **`database/`:** the `parser-db` Postgres cluster and its backups. It needs the CNPG and barman-cloud CRDs and the `parser` namespace.
- **Ingress:** the Traefik bundled with k3s, IngressClass `traefik`. It is not in this folder.

The workflow reaches the API server through [`.github/actions/k8s-tunnel`](../../../.github/actions/k8s-tunnel/action.yml), an SSH tunnel to `127.0.0.1:6443` on the node.
Pull requests only render the kustomizations.
**Actions → Parser Platform → Run workflow** runs `diff`, or `diff` followed by `apply`:
1. The **diff** job runs at once in `Parser Plan` and writes the diff to the run summary.
2. The **apply** job waits for the reviewer in `Parser`, then applies the same commit. It runs even when there are no changes, so its readiness checks show whether an earlier failed apply has recovered.

The longer step scripts live in `scripts/ci/parser-platform-*.sh`.

`Parser Plan` has no reviewer, but its `PARSER_KUBECONFIG` is the admin kubeconfig of the live cluster: a dispatch from any branch its deployment branch policy allows runs that branch's scripts as cluster-admin without approval.
Keep the policy to `main` only, so only reviewed code runs with it. To test an unmerged platform change, add the branch for that one run and remove it right after, or add a required reviewer to `Parser Plan`. A scoped read-only identity for the diff would remove the risk.

### Before the first run

Both jobs open the tunnel, so add these secrets to **both** `Parser Plan` and `Parser`, next to `PARSER_SSH_KEY` and `PARSER_KUBECONFIG` (which both need too):

| Secret | Value |
| --- | --- |
| `PARSER_SSH_HOST` | the node's `ipv4` |
| `PARSER_SSH_KNOWN_HOSTS` | the node's host key line, `<ipv4> ssh-ed25519 AAAA...` |

Read the host key from the node itself, so there is nothing to compare by hand.
The secret is only written if the key was read, so a failed login leaves the old value in place:

```bash
IP=<ipv4>
KEY=$(ssh deploy@$IP cat /etc/ssh/ssh_host_ed25519_key.pub | cut -d' ' -f1,2) \
  && [[ $KEY == "ssh-ed25519 "* ]] \
  && for ENV in "Parser Plan" "Parser" "Parser Deploy"; do
       gh secret set PARSER_SSH_KNOWN_HOSTS --env "$ENV" --body "$IP $KEY"
     done
```

If the VM is recreated, its IP and host key change: update both secrets in all three environments.

### Check

Run the workflow with `action: apply`.
The run summary should show the cert-manager and CNPG pods `Running`, both ClusterIssuers `True`, and `parser-db` in `Cluster in healthy state`.
A following `diff` run should print no changes.

### Database (`parser-db`)

- **Two instances**, Postgres 18 (`imageName` in `database/cluster.yaml`), database and owner `parser`: a primary and a streaming standby.
- **Backups** (`database/backup.yaml`): the barman-cloud plugin archives WAL continuously and takes a base backup daily at 02:00 UTC to the `rate-ukma-parser-backups` bucket. Retention is a 7-day recovery window: the database can be restored to any point in the last 7 days. The apply fails if WAL archiving doesn't start or no base backup completes within 10 minutes.
- **Failover:** when the primary pod fails, CNPG promotes the standby and moves the `parser-db-rw` Service to it, then recreates the old pod as the new standby. Both run on the one node, so a node failure still takes the database down. Replication is asynchronous, so a failover can lose the last commits not yet streamed.
- **WAL cap:** while the standby is down, its replication slot keeps WAL on the primary, up to `max_slot_wal_keep_size` (2GB), so it can't fill the node's disk. A standby further behind than that loses its slot and has to be recreated.
- **Credentials:** CNPG generates them and stores them in the `parser-db-app` Secret. Its `uri` key is the service's `DATABASE_URL`, so no DB password passes through GitHub or Terraform.
- **Storage:** k3s `local-path`, a directory on the node under `/var/lib/rancher/k3s/storage`. Recreating the VM deletes the data.

On the node:

```bash
sudo k3s kubectl -n parser get cluster parser-db               # STATUS: Cluster in healthy state
sudo k3s kubectl -n parser get pods -L cnpg.io/instanceRole     # which instance is the primary
sudo k3s kubectl -n parser exec -it <primary> -- psql parser    # psql as the postgres superuser
```

Changing `imageName` (a minor Postgres update) or a parameter that needs a restart restarts the standby first, then switches over to it (`primaryUpdateMethod: switchover`). Writes pause for a few seconds during the switchover.

To check failover, delete the primary pod and watch the standby take over:

```bash
sudo k3s kubectl -n parser delete pod <primary>
sudo k3s kubectl -n parser get cluster parser-db -w   # Failing over, then Cluster in healthy state with the other instance as primary
```

### Backups

**Before the first apply with backups:**

1. In a **separate Hetzner project** from the one that holds the Terraform state, open Object Storage and create the bucket `rate-ukma-parser-backups` in `hel1`. Keep it **private**. Leave versioning off: barman deletes expired backups itself, and versioning would keep them anyway.
2. In that project, create an S3 credential pair (Object Storage → S3 credentials). Hetzner keys reach every bucket in their project, so a separate project is what keeps the keys from the state bucket: `parser-deployer` can create Jobs in `parser`, so it can mount the `parser-db-backup-s3` Secret, and SSE-C protects the state's contents but not from being deleted or replaced.
3. Add the pair to `Parser` as `PARSER_BACKUP_S3_ACCESS_KEY` and `PARSER_BACKUP_S3_SECRET_KEY`. **Parser Platform** creates the `parser-db-backup-s3` Secret from them on apply.

Adding the plugin to `parser-db` restarts both instances, the standby first, with a switchover (`primaryUpdateMethod: switchover`).

**Check** on the node:

```bash
sudo k3s kubectl -n parser get cluster parser-db \
  -o jsonpath='{.status.conditions[?(@.type=="ContinuousArchiving")].status}'   # True
sudo k3s kubectl -n parser get scheduledbackup,backup   # parser-db-daily, and a Backup with PHASE completed
sudo k3s kubectl -n parser get objectstore parser-backups -o jsonpath='{.status.serverRecoveryWindow}'   # first and last recoverability point
```

**If the bucket is unreachable**, Postgres keeps every WAL segment it could not archive in `pg_wal` on the primary and retries. The database keeps working, but the WAL grows until the bucket is back. `max_slot_wal_keep_size` does not limit this: it only caps what the standby's slot holds, and `local-path` enforces no size, so unarchived WAL can fill the node's disk, and Postgres stops when `pg_wal` has no room. Archiving shows as `ContinuousArchiving` = `False` on the Cluster (the check above), and the sidecar logs say why: `kubectl -n parser logs <primary> -c plugin-barman-cloud | grep -i wal`. Fix the bucket or the keys in `parser-db-backup-s3` before the disk fills.

**Whether a restore point exists** is answered by the bucket, not by the `Backup` objects: they are Kubernetes records, and the docs for the barman-cloud plugin do not say what happens to them when retention deletes the files. Trust `serverRecoveryWindow` on the `ObjectStore` (the last command above), which is read from the bucket. The apply's check looks at the `Backup` objects, so it only shows that a base backup completed at some point.

The backups hold the crawled САЗ data, student lists included. Keep the bucket private and the keys in the password manager.

### Restoring a backup

Two cases: a **drill** restores into a throwaway cluster next to `parser-db` and leaves it untouched; a **recovery** replaces `parser-db` with its backup. Do the drill at least once after backups are set up, and after every Postgres major or plugin upgrade, so a recovery isn't the first restore.

Both need the admin kubeconfig: run them on the node with `sudo k3s kubectl`. A restore replays WAL since the base backup it starts from, so it takes minutes to tens of minutes.

#### Drill

[`k8s/restore/parser-db-restore.yaml`](k8s/restore/parser-db-restore.yaml) is a one-instance cluster, `parser-db-restore`, bootstrapped from the latest backup. It has no WAL archiving, so it can't write to the bucket. It takes another 512 Mi on the node: check `free -m` first, and wait for the crawl to finish if memory is tight.

```bash
sudo k3s kubectl -n parser get objectstore parser-backups -o jsonpath='{.status.serverRecoveryWindow}'   # what can be restored
sudo k3s kubectl apply -f parser-db-restore.yaml   # copied to the node, or piped over ssh
sudo k3s kubectl -n parser get cluster parser-db-restore -w   # Setting up primary, then Cluster in healthy state
```

Compare the two databases. The restored one should match `parser-db` up to the last archived WAL, so allow for runs the worker finished in the last minutes:

```bash
Q="SELECT status, count(*), max(finished_at) FROM runs GROUP BY status ORDER BY status"
for c in parser-db parser-db-restore; do
  pod=$(sudo k3s kubectl -n parser get pods -l cnpg.io/cluster=$c,cnpg.io/instanceRole=primary -o name)
  echo "== $c"; sudo k3s kubectl -n parser exec "$pod" -c postgres -- psql -d parser -c "$Q"
done
```

Then delete the drill cluster. CNPG deletes its volume with it:

```bash
sudo k3s kubectl -n parser delete cluster parser-db-restore
```

Write the date and the result in #772 or the follow-up issue, not in the repo.

#### Recovery

Use it when `parser-db`'s data is lost or broken: the node was recreated, the volume was deleted, or a bad migration damaged the data. Every write since the restore point is lost, and the crawl redoes them.

1. **Stop the app,** so nothing writes to the old database or fails against a missing one:

   ```bash
   sudo k3s kubectl -n parser scale deployment parser-api parser-worker --replicas=0
   ```

2. **Pick the target.** The latest state by default. After a bad migration, pick a time just before it (UTC, inside `serverRecoveryWindow`).
3. **Change `database/cluster.yaml` in a PR:**
   - replace `bootstrap.initdb` with the `bootstrap.recovery` and `externalClusters` blocks from `k8s/restore/parser-db-restore.yaml`, with the `recoveryTarget` from step 2 if any;
   - add `serverName: parser-db-2` (the next free name) to the plugin's `parameters`. The restored cluster starts a new timeline, and barman refuses to archive into a path that already holds `parser-db`'s backups;
   - set the same `serverName` in `k8s/restore/parser-db-restore.yaml`, so later drills restore from the new path.

   Merge it. `bootstrap` only matters when the cluster is created, so the recovery block can stay.
4. **Delete the old cluster**, if it still exists. This deletes its volumes and everything in them, and leaves the bucket alone:

   ```bash
   sudo k3s kubectl -n parser delete cluster parser-db
   ```

5. **Run Parser Platform** with `apply`. It recreates `parser-db` from the backup and waits until it is ready and archiving WAL again.
6. **Start the app.** The restored cluster gets a new password in `parser-db-app`, and pods read it only when they start:

   ```bash
   sudo k3s kubectl -n parser scale deployment parser-api parser-worker --replicas=1
   curl -sI https://data.rateukma.com/health   # HTTP/2 200
   ```

7. **Clean up after 7 days.** Nothing prunes the old `parser-db/` path in the bucket any more. Once the new path has a week of backups, delete `parser-db/` from `rate-ukma-parser-backups`.

### Upgrading an operator

Change its version in `operators/kustomization.yaml` and check the release notes for the supported Kubernetes versions.
Run `diff`, then `apply`.

## App (`k8s/app`)

The UKMA Data image `ghcr.io/ukma-cs-ssdm-2025/rate-ukma/parser` runs as three workloads in the `parser` namespace:

| Workload | Command | Notes |
| --- | --- | --- |
| `parser-api` Deployment | `api` | port 8080, probes on `GET /health`, reached through the `parser-api` Service and Ingress |
| `parser-worker` Deployment | `worker` | no port; `Recreate`, so two workers never run at once |
| `parser-migrate` Job | `migrate` | runs before each rollout |

- **Database:** all three read `DATABASE_URL` from the `uri` key of the `parser-db-app` Secret.
- **САЗ account:** the worker reads `CORPORATE_EMAIL` and `CORPORATE_PASSWORD` from the `parser-saz` Secret. Without the Secret its pod stays in `CreateContainerConfigError` and the rollout fails.
- **Crawling:** the worker starts a crawl every `CRAWL_INTERVAL` (default 24 hours, at least 1 hour), counted from the start of the last one, a resumed crawl included, and parses it when it ends. Each crawl covers the two latest academic years and one older year, the one crawled longest ago, so with 7 older years each is refreshed weekly. That is about 19,000 pages, roughly 6 hours at the default request gap; a crawl that outlasts the interval is followed by the next right away. The schedule is read from the `runs` table, so a restart or deploy resumes a crawl it cut short and otherwise parses once and waits for the next one. A crawl left open by a database outage longer than its retries resumes an hour later; if its sign-in failed too, it waits for the next regular crawl after a site failure, or for a worker restart after any other failure.
- **Security:** pods run as uid 1000 with a read-only root filesystem; `/tmp` is the only writable path. They meet Pod Security `restricted` and get no service account token.
- **Image tag:** the base sets only the image name; the deploy sets the tag.
- **Order:** apply the Job alone first (`-l app.kubernetes.io/component=migrate`) and wait for it, then the rest (`-l 'app.kubernetes.io/component!=migrate'`). A Job can't be updated, so delete the previous `parser-migrate` before applying a new one.

Deploys run from [`.github/workflows/parser-deploy.yml`](../../../.github/workflows/parser-deploy.yml):

- **Pull requests** render the `live` overlay and validate it with kubeconform against the Kubernetes 1.36 schemas.
- **A push to main** that changes `src/parser` or `k8s/app` runs [`.github/workflows/parser-pipeline.yml`](../../../.github/workflows/parser-pipeline.yml), separate from the web app's RateUKMA WebApp Staging Build:
  1. cuts a parser version, `parser-vX.Y.Z`, from the commits that changed the parser since the last one (`feat!` major, `feat` minor, any other type patch);
  2. runs the parser checks;
  3. builds and pushes the image, tagged with that version. When nothing in the parser changed since the last version (a push that only changes the pipeline), it is tagged with the commit SHA instead, so a released version's image is never replaced;
  4. deploys that tag with the `deploy` job below;
  5. creates a GitHub release for the new version, with the parser's commits since the previous one. It is a full release, since it is already live, but not marked latest: that label stays with the web app.

  It runs one push at a time, in push order, and a newer push replaces a waiting run, so an older commit never deploys after a newer one. A re-run of an old run skips the deploy when main already has a newer parser commit; dispatch Deploy Parser to put an older version on live on purpose. A re-run after a failure reuses the version the first attempt tagged.
- **Actions → Deploy Parser → Run workflow** deploys a version (or a commit SHA). It is also the way to roll back. The `deploy` job:
  1. picks the parser image with `scripts/ci/find-image-tags.sh`: the exact tag for a parser version or a SHA. Images from before the parser had its own versions are tagged with the web app's `vX.Y.Z`; for those it picks the newest image at or below the version;
  2. renders the overlay with that tag;
  3. opens the tunnel as the `tunnel` user with the `parser-deployer` kubeconfig, and checks with `kubectl auth can-i` that it can't read Secrets or change RBAC;
  4. runs the `parser-migrate` Job (`scripts/ci/parser-deploy-migrate.sh`). If it fails, the deploy stops there and the old pods keep serving;
  5. applies the rest and waits for both rollouts;
  6. curls `https://<host>/health`, which checks the certificate too, and waits for the worker's `Worker connected to Postgres` log line.
- There is no reviewer: one deploy runs at a time, and a newer one waits for it.

**Actions → Restart Parser Worker → Run workflow**, on `main`, restarts `parser-worker` with the image it already runs ([`.github/workflows/parser-restart.yml`](../../../.github/workflows/parser-restart.yml)).
It doesn't touch `parser-api` or run migrations.
It uses the same `Parser Deploy` environment and `parser-deployer` kubeconfig as a deploy, and waits its turn behind a running or waiting one.
The run fails if the rollout doesn't finish in 5 minutes or the new worker doesn't log `Worker connected to Postgres`.
Check the САЗ account before restarting after a failed sign-in: [Sign in failed](../../../docs/runbooks/parser-alerts.md#sign-in-failed).

`parser-deployer` is a ServiceAccount in `parser` with a Role (`platform/config/deployer.yaml`) that allows only what the deploy and the restart do: apply the Deployments, Service, Ingress and Job, delete the Job, and read pods, logs and events.
It can't read Secrets through the API, change RBAC or touch anything outside `parser`.
It isn't a Secret boundary, though: a pod it deploys can mount any Secret in `parser`, as the app does with `parser-db-app`. Keep only the app's own Secrets in this namespace.

### Before the first deploy

1. **Pull token.** The image is private, so the pods pull it with the `parser-ghcr-pull` Secret, which **Parser Platform** creates on apply.
   - Create a **classic** personal access token with only **`read:packages`**. ghcr.io accepts no other kind.
   - Add it to `Parser` as `PARSER_GHCR_PULL_TOKEN`, and its owner's GitHub username as `PARSER_GHCR_PULL_USER`.
   - **On a cluster installed before this Secret existed, and to rotate the token,** apply it over the admin tunnel. A Parser Platform run with no other changes skips apply. When rotating, update both GitHub secrets too.

     ```bash
     GHCR_PULL_USER=<user> GHCR_PULL_TOKEN=<token> bash scripts/ci/parser-platform-pull-secret.sh \
       | kubectl apply --server-side --field-manager=parser-platform -f -
     ```
2. **САЗ account.** There is no service account yet, so the worker signs in with a team member's own account. **The first deploy starts a crawl with it.**
   - Add the account to `Parser` as `PARSER_CORPORATE_EMAIL` and `PARSER_CORPORATE_PASSWORD`. **Parser Platform** creates the `parser-saz` Secret from them on apply.
   - To change the account, update both GitHub secrets and run Parser Platform `apply`, then **Restart Parser Worker**, since a running worker keeps the old values. A failed sign-in stops the crawls until the worker restarts, unless the site itself failed after Microsoft accepted the account. Each try sends the password, so check the account before restarting.
3. **DNS.** Add a Route 53 A record `data.rateukma.com` → the node's `ipv4`. cert-manager needs it to pass the HTTP-01 challenge.
4. **Tunnel user.** A node created before the `tunnel` user existed doesn't have it, and Terraform won't add it (it ignores `user_data`). Create it over the admin login, with the `parser-tunnel` key pair from [Before the first `apply`](#before-the-first-apply):

   ```bash
   IP=<ipv4>
   ADMIN_KEY=<the deploy private key file>
   PUB=$(cat parser-tunnel.pub)
   ssh -i "$ADMIN_KEY" deploy@$IP sudo bash -s <<EOF
   set -euo pipefail
   id tunnel > /dev/null 2>&1 || useradd --create-home --shell /usr/sbin/nologin tunnel
   install -d -m 700 -o tunnel -g tunnel /home/tunnel/.ssh
   echo 'restrict,port-forwarding,permitopen="127.0.0.1:6443" $PUB' > /home/tunnel/.ssh/authorized_keys
   chown tunnel:tunnel /home/tunnel/.ssh/authorized_keys
   chmod 600 /home/tunnel/.ssh/authorized_keys
   EOF
   ```

   Check that it can forward to the API server and do nothing else:

   ```bash
   ssh -i parser-tunnel tunnel@$IP true                                # "This account is currently not available."
   ssh -i parser-tunnel -N -L 6443:127.0.0.1:6443 tunnel@$IP &         # the tunnel opens
   kubectl --kubeconfig ~/.kube/parser.yaml get --raw /readyz; echo   # ok
   kill %1
   ```
5. **Deploy environment.** Create `Parser Deploy` under Settings → Environments, with no reviewer and, under **Deployment branches and tags**, only `main` allowed. Add `PARSER_SSH_HOST` and `PARSER_SSH_KNOWN_HOSTS` with the same values as in `Parser`, and `PARSER_TUNNEL_SSH_KEY`. Never add `PARSER_SSH_KEY` here: it logs in with sudo.
   GitHub can't read a secret back, so it can't copy one between environments: set each again from its source. The host key is read from the node, as in [Before the first run](#before-the-first-run):

   ```bash
   ENV="Parser Deploy"
   KEY=$(ssh -i "$ADMIN_KEY" deploy@$IP cat /etc/ssh/ssh_host_ed25519_key.pub | cut -d' ' -f1,2) \
     && [[ $KEY == "ssh-ed25519 "* ]] \
     && gh secret set PARSER_SSH_HOST --env "$ENV" --body "$IP" \
     && gh secret set PARSER_SSH_KNOWN_HOSTS --env "$ENV" --body "$IP $KEY" \
     && gh secret set PARSER_TUNNEL_SSH_KEY --env "$ENV" < parser-tunnel
   ```

   Then delete the local private keys, or store them in the team password manager.
6. **Deploy access.** Run **Parser Platform** with `action: apply`, which creates `parser-deployer` and its token Secret `parser-deployer-token`. Then build the kubeconfig over the admin tunnel and store it as `PARSER_DEPLOY_KUBECONFIG`. Never put the admin kubeconfig in this environment: the deploy stops if it can read Secrets.

   ```bash
   bash scripts/ci/parser-deployer-kubeconfig.sh > /tmp/parser-deploy.yaml \
     && gh secret set PARSER_DEPLOY_KUBECONFIG --env "Parser Deploy" < /tmp/parser-deploy.yaml
   rm -f /tmp/parser-deploy.yaml
   ```

   The token doesn't expire. To revoke it, delete the Secret (`kubectl -n parser delete secret parser-deployer-token`), run Parser Platform `apply` to create a new one, and run the commands above again.

### Check

Run **Deploy Parser** with a parser tag CI pushed. Its run summary shows the image and the pods.
By hand:

```bash
curl -sI https://data.rateukma.com/health                  # HTTP/2 200, trusted certificate
sudo k3s kubectl -n parser logs deploy/parser-worker        # "Worker connected to Postgres", then "Signed in to САЗ"
sudo k3s kubectl -n parser get certificate parser-api-tls   # READY True
```

## Alerts (`grafana/`)

Alert rules, the Telegram contact point, the notification policy and the outside checks of the API and of rateukma.com, decided in [ADR-0024](../../../docs/architecture/decisions/0024-parser-alerting.md).
What each alert means: [the runbook](../../../docs/runbooks/parser-alerts.md).

[`.github/workflows/parser-alerts.yml`](../../../.github/workflows/parser-alerts.yml) runs it like the VM's Terraform: pull requests check format and validate, a push to `main` runs `plan` followed by a reviewed `apply`, and **Actions → Parser Alerts → Run workflow** runs `plan`, or `plan` followed by a reviewed `apply`, by hand.
The rules are read-only in the Grafana UI.
Change a rule in `rules.tf` or a threshold's default in `variables.tf`, through a PR.
An alert's Telegram text is its `summary`, `item`, `action` and `fixed` or `cleared` in `rules.tf`; the message around them is the template in `contact.tf`.
Terraform owns the stack's whole notification policy, so routes added in the UI are removed by the next apply.

The nightly update alert reads the view `analytics.nightly_sync`, so approve its first apply after the backend release with that view is live.
Apply **Parser Platform** before **Parser Alerts** when a change adds a metric and its alert, so the metric exists first.

### Alert setup

1. **Telegram.** Create a bot with [@BotFather](https://t.me/BotFather) and add it to the alerts chat. Post a message that mentions the bot, then read the chat id (`message.chat.id`, and `message_thread_id` for a topic) from `https://api.telegram.org/bot<token>/getUpdates`.
2. **Grafana service account** (Administration → Users and access → Service accounts) with the `Admin` role, and a token for it.
3. **Synthetic Monitoring** (Testing & synthetics → Synthetics → Config): create an access token, and note the API URL shown there.
4. Add these secrets to **both** `Parser Plan` and `Parser`. The state keys and `TF_PLAN_ENCRYPTION_KEY` from the [one-time setup](#one-time-setup) are reused.

   | Secret | Value |
   | --- | --- |
   | `GRAFANA_URL` | the stack's URL, `https://<stack>.grafana.net` |
   | `GRAFANA_TF_TOKEN` | the service account token |
   | `GRAFANA_SM_URL` | the Synthetic Monitoring API URL |
   | `GRAFANA_SM_TOKEN` | the Synthetic Monitoring access token |
   | `TELEGRAM_BOT_TOKEN` | the bot token |
   | `TELEGRAM_CHAT_ID` | the chat id |
   | `TELEGRAM_TOPIC_ID` | the topic id, only for a chat with topics |
   | `GRAFANA_SITE_POSTGRES_UID` | the UID of the data source that reads the site's Postgres ([ADR-0025](../../../docs/architecture/decisions/0025-analytics-in-grafana-cloud.md)): the last part of its page's address under Connections → Data sources |

   `Parser Plan` has no reviewer, so keep its deployment branches limited to `main`.

### Check

After `apply`, open Alerting → Alert rules → **UKMA Data alerts**: every rule shows `Normal`, none `Error`.
Send a test message from Alerting → Contact points → `ukma-data-telegram`.
A following `plan` shows no changes.
Open **Nightly update failed** too: a query Grafana cannot run keeps the rule `Normal`, with `Error` only on its instances.

## Upgrading Terraform or providers

The Terraform version is pinned in the workflow (`TF_VERSION`), and provider versions in `envs/live/versions.tf` and `grafana/versions.tf`. Keep `TF_VERSION` the same in `parser-infra.yml` and `parser-alerts.yml`. After a provider bump, regenerate the lock file for every platform the team uses and commit it:

```bash
cd infra/deploy/parser/terraform/envs/live   # or infra/deploy/parser/grafana
terraform init -backend=false -upgrade
terraform providers lock -platform=linux_amd64 -platform=darwin_arm64 -platform=darwin_amd64 -platform=windows_amd64
```
