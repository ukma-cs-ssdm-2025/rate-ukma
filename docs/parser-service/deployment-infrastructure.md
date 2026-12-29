# Deployment Infrastructure Specification: Parser Service

> **Superseded in part by [ADR-0015](../architecture/decisions/0015-parser-single-live-environment.md).** There is one environment, live, on the k3s node that was staging, at `data.rateukma.com`. The production cluster (kubeadm, 16 GB) and the staging/production split below were not built. The rest of this spec still describes how the node runs.

## Overview

The parser service (currently a Django app within the monolith at `src/backend/scraper/`, run only via ad-hoc management commands) is being extracted into a standalone, independently deployable service. This specification documents how that service will be deployed across two environments (staging and production): a Kubernetes cluster provisioned with Terraform on self-managed VMs via Hetzner, a self-hosted PostgreSQL database within each cluster, container image builds and pushes via the existing GitHub Actions CI, and a publicly exposed API endpoint (API design and business logic are out of scope).

## Problem Space

### Functional Requirements

- Standalone service: independently deployable from the rate-ukma monolith, with its own release/deployment lifecycle.
- Two deployment environments: staging (for testing, non-critical load) and production (for live parser operations).
- Own database: a PostgreSQL 18 instance per environment, not shared with the main rate-ukma application. The migrations call `uuidv7()`, which is new in 18.
- Public API: the service's HTTP endpoint(s) are reachable by external clients; internal routing/DNS details are not in scope.
- Container-based: packaged and deployed via container images, built once and run everywhere.

### Non-Functional Requirements & Constraints

- **Monorepo coexistence**: deployment configuration (Terraform, Kubernetes manifests) is stored in the rate-ukma repository for now, in [`infra/deploy/parser/`](../../infra/deploy/parser/), with the understanding that this may be extracted to a separate infrastructure repository in the future.
- **Reuse existing CI**: the parser service must not require a new CI system; deployment is triggered via the existing GitHub Actions workflows (`.github/workflows/`), extended with parser-specific build and rollout steps.
- **Reuse existing cloud provider**: follow ADR-0007 and continue using Hetzner Cloud for VM provisioning, avoiding vendor lock-in to a new cloud or managed Kubernetes service (EKS, GKE, AKS).
- **Resource-conscious sizing**: staging is budgeted at 4GB RAM (lightweight Kubernetes distro, fewer concurrent pods); production is budgeted at 16GB RAM (standard Kubernetes distro, single node, no multi-node HA). Both are single-node clusters.
- **Environment isolation**: maintain the blast-radius isolation achieved in ADR-0007 — staging and production failures must not affect each other. Achieved via fully separate clusters on separate VMs.
- **No multi-node HA yet**: today, each cluster is a single node. Multi-node high-availability is out of scope pending traffic/uptime requirements.

### Explicitly Out of Scope

- API design and endpoint specification.
- Observability (metrics, logging, tracing, alerting) — see Appendices: Open Questions.
- Multi-node Kubernetes cluster design and cross-node networking.
- GitOps tooling (e.g., ArgoCD) and continuous deployment reconciliation.
- Disaster recovery and cross-region replication.

## Architecture Diagram

```mermaid
graph LR
    A["GitHub<br/>Repo + Actions"] 
    B["Build &amp; Push<br/>ghcr.io"]
    C["GitHub Environments<br/>Secrets<br/>(kubeconfig,<br/>DB creds,<br/>API keys)"]
    D["Terraform<br/>Apply"]
    E["Hetzner<br/>Object Storage<br/>(encrypted state<br/>+ backups)"]
    
    F["STAGING 4GB<br/>k3s/microk8s<br/>kube-apiserver"]
    G["PROD 16GB<br/>kubeadm<br/>kube-apiserver"]
    
    F2["Traefik<br/>cert-manager<br/>Parser Pods<br/>PostgreSQL Op.<br/>Backup Agent"]
    G2["Traefik<br/>cert-manager<br/>Parser Pods<br/>PostgreSQL Op.<br/>Backup Agent"]
    
    A -->|code push| B
    B -->|image| A
    C -->|read secrets| D
    C -->|read kubeconfig| A
    D -->|terraform state| E
    A -->|kubectl apply<br/>least-priv SA| F
    A -->|kubectl apply<br/>least-priv SA| G
    F -->|state, backups| E
    G -->|state, backups| E
    F --> F2
    G --> G2
    F2 -->|backup| E
```

---

## Solution Space

### 1. Cloud Substrate (where to run Kubernetes)

| Option                              | Pros                                                          | Cons                                             | Decision      |
| ----------------------------------- | ------------------------------------------------------------- | ------------------------------------------------ | ------------- |
| **Managed K8s (EKS, GKE, AKS)**     | Zero control-plane ops; vendor HA.                            | Vendor lock-in; control-plane costs; new vendor. | ✗             |
| **Self-managed K8s on Hetzner VMs** | Reuses Hetzner (ADR-0007); full control; lower per-node cost. | We own patching, upgrades.                       | ✓ **Decided** |

**Rationale:** Reuses existing vendor and team experience from ADR-0007; avoids new vendor lock-in and managed service costs.

### 2. Cluster Topology

| Option                          | Pros                                                                    | Cons                                                    | Decision      |
| ------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------- | ------------- |
| **One cluster, two namespaces** | Single control plane; lower cost.                                       | Shared failure domain; resource contention across envs. | ✗             |
| **Two separate clusters**       | Complete blast-radius isolation (mirrors ADR-0007); resource isolation. | Double control-plane ops; higher cost.                  | ✓ **Decided** |

**Rationale:** Maintains ADR-0007's per-environment isolation principle; production stability worth the ops cost.

---

### 3. Kubernetes Distribution per Environment

| Option                                                              | Pros                                              | Cons                                                            | Decision      |
| ------------------------------------------------------------------- | ------------------------------------------------- | --------------------------------------------------------------- | ------------- |
| **Same distro both** (e.g., k3s everywhere)                         | Consistency; same ops/troubleshooting.            | k3s is lightweight; prod needs standard K8s without constraints. | ✗             |
| **Lightweight staging, standard prod** (k3s/microk8s vs. kubeadm)   | Efficient 4GB staging; full standard K8s on prod. | Distro differences between envs.                                | ✓ **Decided** |

**Rationale:** Staging: k3s (lightweight, optimized for 4GB node). Production: kubeadm (standard, full-featured Kubernetes on 16GB node with no resource trade-offs).

### 4. Database: Managed Service / In-Cluster

| Option                                           | Pros                                                                   | Cons                                                                                   | Decision      |
| ------------------------------------------------ | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------- |
| **Managed Postgres (RDS, Hetzner managed)**      | Vendor-managed HA, backups, monitoring.                                | Vendor dependency, cost, external service, new account.                                | ✗             |
| **Self-hosted Postgres in K8s (operator)**       | Self-contained; full control; operator automates init/backups/scaling. | We own maintenance, backup reliability, operator monitoring.                           | ✓ **Decided** |
| **Juju charms (Postgres charm deployed on K8s)** | Declarative charm-based deployment; Canonical support.                 | Adds Juju runtime/tooling; less native to K8s ecosystem; Juju-specific learning curve. | ✗             |

**Rationale:** K8s operators (CloudNativePG or Zalando postgres-operator) are the native K8s approach for lifecycle management; tighter integration with K8s APIs, RBAC, and declarative manifests. Juju is an alternative orchestration layer, better suited to multi-cloud deployments outside K8s, and would introduce another dependency/tool. Operators keep the infra self-contained and auditable in the repository.

### 5. Database Availability

| Option                                                          | Pros                                                                       | Cons                                                                      | Decision          |
| --------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ----------------- |
| **Single instance + backups** (to object storage)               | Simple, low resource cost; straightforward recovery (restore from backup). | Manual restore required; brief downtime; no automatic failover.           | ✗                |
| **HA with standby replica** (primary + replica, auto-promotion) | Automatic failover; near-zero downtime; high availability.                 | Higher resource cost (2 Postgres pods); operator complexity; replica lag. | ✓ **Decided**    |

**Decided:** HA with primary + 1 standby replica, automatic promotion on primary failure (pod-level HA only).

**Rationale:** HA provides automatic failover and near-zero downtime **for pod/container failures only** (e.g., container crash, OOM kill, process failure). Both replicas run on the same single-node cluster, so infrastructure failures (node crash, storage failure, control-plane failure) eliminate both instances simultaneously, requiring manual restore from backups. This is acceptable for a new service with unknown uptime requirements; once traffic/SLAs are known, true infrastructure-level HA requires either: (a) multi-node cluster with replicas on different nodes, or (b) cross-cluster replication. The operator (CloudNativePG or Zalando) handles pod-level lifecycle (init, backup, automatic promotion on primary pod failure). Backup strategy remains: backups still go to Hetzner Object Storage for disaster recovery (data loss protection and infrastructure failure recovery).

### 6. Container Image Build & Registry

| Option                       | Pros                                                                         | Cons                                                     | Decision      |
| ---------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------- | ------------- |
| **ghcr.io + GitHub Actions** | Zero new accounts; images alongside code; team familiar with GitHub Actions. | GitHub-tied; images require re-push to other registries. | ✓ **Decided** |
| **Docker Hub**               | Widely used; free tier.                                                      | Separate account/credentials; extra management overhead. | ✗             |
| **Self-hosted registry**     | Full control.                                                                | Another service to operate, backup, monitor.             | ✗             |

**Rationale:** Reuses existing GitHub Actions CI; no new tooling or credentials needed.

### 7. Secrets & Configuration Management

| Option                                           | Pros                                                        | Cons                                                                                  | Decision      |
| ------------------------------------------------ | ----------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------- |
| **K8s Secrets (GitHub Env Secrets → Terraform)** | Simple, built-in; matches ADR-0007 pattern; no new tooling. | Secrets at-rest in API-server store (etcd) unencrypted by default; mitigated by Kubernetes API-server encryption-at-rest. | ✓ **Decided** |
| **Sealed Secrets / SOPS**                        | Version-controlled secrets; GitOps-friendly.                | New tooling; sealing/unsealing overhead; key management.                              | ✗             |
| **External manager (Vault, KMS)**                | Centralized; audit logs; rotation.                          | Vendor lock-in; operational overhead; new auth mechanism.                             | ✗             |

**Rationale:** Reuses ADR-0007 pattern (GitHub Environment secrets + Terraform); no new tooling. Secrets stored in Kubernetes Secrets; protect at rest via **Kubernetes API-server encryption-at-rest** (encrypts etcd data on disk). **Staging encryption setup** (k3s): k3s has it built in. The `secrets-encryption: true` server option (set by cloud-init in `/etc/rancher/k3s/config.yaml`) generates an AES-CBC key and encrypts Secrets in the datastore. **Validation**: `kubectl` always returns Secrets decrypted, so check on the node instead: `sudo k3s secrets-encrypt status` must report `Encryption Status: Enabled`. Production (kubeadm) needs an explicit `EncryptionConfiguration` passed via `--encryption-provider-config`. **Terraform state protection**: Terraform state files (stored in Hetzner Object Storage) will contain plaintext secret values. Protect state with: (1) **Encryption at rest**: enable S3-compatible server-side encryption (SSE), (2) **Access control**: least-privileged IAM/bucket policies (CI runner credentials read/write only, human access restricted), (3) **Audit logging**: enable object storage access logging to detect unauthorized reads, (4) **Backup protection**: state backups inherit encryption; retention policies follow organization standards, (5) **Never commit state locally**: CI-only state management via remote backend. If plaintext state is unacceptable, future work should evaluate `terraform-vault-backend` or other secret-aware state backends.

**UKMA Data worker:** reads the САЗ account as `CORPORATE_EMAIL` and `CORPORATE_PASSWORD` from a Kubernetes Secret, next to `DATABASE_URL`. The worker also crawls smart.ukma once a day with the same account, and the `crawl-smart` command does one such crawl by hand; both need the same three values. Optional settings with defaults: `SAZ_REQUEST_GAP` and `SMART_REQUEST_GAP` (1 second between requests), `SAZ_REQUEST_TIMEOUT` and `SMART_REQUEST_TIMEOUT` (30 seconds per request, response body included), `CRAWL_INTERVAL` (24 hours from the start of one САЗ crawl to the start of the next, at least 1 hour; the api reads it too, for the next crawl in `/v1/stats`, so set it on both) and `REMOVAL_THRESHOLD` (the share of a year's offerings one run may remove before the removals are held, default 0.05).

**Traces (api and worker):** with `OTEL_EXPORTER_OTLP_ENDPOINT` set, such as `http://alloy.monitoring:4318`, each process exports its spans over OTLP/HTTP JSON to `<endpoint>/v1/traces`, as service `parser-api` or `parser-worker`. Unset, nothing is exported. Spans carry only the origin of a URL (`url.full` cut to scheme and host, no `url.path` or `url.query`), and queries are cut from exception messages and stacks. Each export times out after 10 seconds, reply included, and the exporter retries. On live both point at Alloy (`alloy.monitoring:4318`), which turns spans into request-rate and latency metrics by span name, route, method, status, host and outcome, sends those to Grafana Cloud and drops the traces. The CNPG exporter also reports pages per run and API requests per key id and route; key names stay in the cluster, since a name may be the holder's. Migration `0019_monitoring_api_read` lets `pg_monitor` read only `key_id`, `action` and `route` of `audit_log`, and nothing of `api_keys`.

**UKMA Data reparse:** `reparse` is a command of the image that needs only `DATABASE_URL`. It rebuilds the parsed tables from stored snapshots after a parser fix and sends no request to САЗ. It exits non-zero when Postgres refuses a page, so a Job running it would show Failed; a page that only fails to parse does not fail it. `infra/deploy/parser` has manifests for the api, the worker and the migrate Job only, and the deploy workflow runs only migrate, so no Job manifest runs `reparse` yet: run it by hand with the image and the parser's `DATABASE_URL`.

**UKMA Data API:** `api` reads `DATABASE_URL` too: API keys and the audit log live in the database. Every endpoint but `/health` needs a key in `Authorization: Bearer ukd_...`.

**UKMA Data keys:** `create-key --name <holder> [--scope <scope> ...] [--all-scopes] [--expires-in-days 365]`, `revoke-key <key id>` and `list-keys` run with only `DATABASE_URL`. `create-key` prints the token once to stdout and stores only its hash, so run it through `kubectl exec`, not a Job: a Job's stdout is its pod log, which a log collector keeps. Copy the token into the reader's secret. `revoke-key` and `list-keys` print no token and may run as a Job.

**UKMA Data review decisions:** `cases list [--kind <kind>] [--status <status>]`, `cases show <id>`, `cases decide <id> same_person [--yes]`, `courses merge <id> --into <id> [--yes]` and `courses unmerge <id> [--yes]` run with only `DATABASE_URL`. They call the services behind the review endpoints. Without `--yes` a write command runs the write in a transaction, prints the changes and rolls it back. An error prints one line to stderr and exits non-zero. The audit log records these decisions with no key. `cases show` and `cases decide` print student names and study details, so run every `cases` command through `kubectl exec`, never as a Job: a Job's stdout is its pod log, which a log collector keeps.

### 8. Ingress & TLS

| Option                                 | Pros                                                                                                    | Cons                                                                                     | Decision      |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------- |
| **ingress-nginx + cert-manager**       | Closest to ADR-0007 Nginx+Certbot; team's Nginx knowledge transfers.                                    | Retired upstream: best-effort maintenance ended March 2026, so no further security fixes. | ✗             |
| **Traefik (Ingress API) + cert-manager** | Bundled with k3s, so staging needs no extra controller; maintained; also implements Gateway API.        | Less familiar to the team than Nginx.                                                    | ✓ **Decided** |
| **Gateway API (via Traefik)**          | Successor to Ingress; richer routing.                                                                   | More objects for one HTTP service; cert-manager setup is more involved.                  | Later         |
| **Manual Nginx + Certbot in pod**      | Mirrors ADR-0007 setup.                                                                                 | Stateful pod; manual renewal scripting; not K8s-native.                                  | ✗             |

**Rationale:** ingress-nginx was the original choice, but the project was retired, so it was revisited in #770. Traefik ships with k3s, so staging uses the bundled controller (IngressClass `traefik`) with no extra manifests; production (kubeadm) installs the same controller. cert-manager stays for Let's Encrypt certificates, using HTTP-01 challenges through Traefik (`letsencrypt-staging` and `letsencrypt-prod` ClusterIssuers). Routes use the Ingress API for now; Traefik also implements Gateway API, so moving to it later doesn't change the controller.

### 9. Terraform State Backend

| Option                                                     | Pros                                                                      | Cons                                                                | Decision      |
| ---------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------- |
| **Remote backend (Hetzner Object Storage, S3-compatible)** | Shared state; locking prevents concurrent corruption; no local file sync. | Requires S3-compatible bucket + credentials.                        | ✓ **Decided** |
| **Local state file**                                       | Simplicity; no external service.                                          | Merge conflicts; embedded credentials (security risk); state drift. | ✗             |

**Rationale:** Remote backend with locking prevents concurrent apply corruption. Hetzner Object Storage provides S3-compatible API. Credentials in GitHub Environments, passed to Terraform via CI.

### 10. CI/CD Pipeline Shape

| Option                                       | Pros                                                | Cons                                                                       | Decision      |
| -------------------------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------- | ------------- |
| **Extend GitHub Actions workflows**          | Reuses existing CI; team familiar; minimal tooling. | Can become complex; additional workflow files to maintain.                 | ✓ **Decided** |
| **New CI system** (GitLab CI, Jenkins, Argo) | Tailored to K8s deployments.                        | Abandons GitHub Actions investment; new tool burden; operational overhead. | ✗             |

**Rationale:** Reuses mature GitHub Actions setup and team expertise. Extend existing workflows (build → push → terraform apply → kubectl rollout); no new tooling. **Kubernetes access from CI**: GitHub Actions runner must reach kube-apiserver and authenticate. Approach: store kubeconfig in GitHub Secrets (per environment), mount in runner, use least-privileged service account per environment (staging + prod separate accounts). kube-apiserver can be public (restrict by source IP: GitHub Actions IP ranges) or private (via SSH tunnel through bastion or cluster egress; VPN also acceptable). Least-privilege RBAC: CI service account has `create`, `update`, `patch`, `get`, `list` on Deployments/StatefulSets/Services in its namespace only — no cluster-wide perms, no RBAC or Secrets modification. Future: consider Kubernetes OIDC to exchange GitHub Actions JWT for temporary credentials instead of long-lived kubeconfig.

---

## Summary

| Aspect                  | Staging                                                | Production                                             | Notes                                                                                                                                     |
| ----------------------- | ------------------------------------------------------ | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **Compute**             | 4GB Hetzner VM                                         | 16GB Hetzner VM                                        | Self-managed, separate VMs per environment.                                                                                               |
| **Kubernetes Distro**   | k3s or microk8s (lightweight)                          | kubeadm (standard Kubernetes)                          | Lightweight distro for staging's 4GB constraint; standard full-featured K8s for prod's 16GB node.                                       |
| **Cluster Topology**    | Single-node cluster                                    | Single-node cluster                                    | Separate clusters for blast-radius isolation.                                                                                             |
| **Database**            | PostgreSQL (primary + 1 replica)                       | PostgreSQL (primary + 1 replica)                       | Self-hosted via operator (CloudNativePG or Zalando); HA with automatic failover. Scheduled backups to Hetzner Object Storage.            |
| **Database HA**         | Configured: primary + 1 standby, auto-promotion (pod-level only) | Configured: primary + 1 standby, auto-promotion (pod-level only) | Automatic failover on primary **pod** failure; near-zero downtime RTO for container crashes. Node/storage/control-plane failures require manual restore from backups. Multi-node HA is a future upgrade.                  |
| **Image Registry**      | GitHub Container Registry (ghcr.io)                    | GitHub Container Registry (ghcr.io)                    | Built via GitHub Actions, pushed per commit/release.                                                                                      |
| **Ingress & TLS**       | Traefik (bundled with k3s) + cert-manager              | Traefik + cert-manager                                 | Let's Encrypt certificates; automatic renewal.                                                                                            |
| **Secrets Management**  | GitHub Env Secrets → K8s Secrets (via Terraform + CI)  | GitHub Env Secrets → K8s Secrets (via Terraform + CI)  | No new secrets tooling; reuses ADR-0007 pattern.                                                                                          |
| **Terraform State**     | Remote backend (Hetzner Object Storage, S3-compatible) | Remote backend (Hetzner Object Storage, S3-compatible) | Locked state per environment to prevent concurrent applies.                                                                               |
| **CI/CD**               | Extended GitHub Actions workflows                      | Extended GitHub Actions workflows                      | Build → push → terraform apply → rollout within existing CI system.                                                                       |
| **Deployment Approach** | Code-driven (Terraform + Kubernetes manifests in git)  | Code-driven (Terraform + Kubernetes manifests in git)  | Infrastructure declared in rate-ukma repository; applied via CI.                                                                          |

---

## References

**Architectural Decision Records (rate-ukma):**

- [ADR-0002: v1.0 Deployment Strategy](../architecture/decisions/0002-initial-deployment-strategy.md) — Initial single-VM per environment pattern.
- [ADR-0007: Migrate Deployment from AWS EC2 to Hetzner Cloud](../architecture/decisions/0007-hetzner-deployment.md) — Current production deployment on Hetzner; Docker Compose + Nginx + Certbot; GitHub Environments for secrets.
- [ADR-0003: Technology Stack](../architecture/decisions/0003-tech-stack.md) — Django/Python backend, React frontend; provides context for container-based deployment.

**Rate-UKMA Codebase:**

- [`.github/workflows/`](../../.github/workflows/) — Existing CI/CD workflows (build.yml, deploy.yml, prod-pipeline.yml, etc.).
- [`scripts/ci/deploy.sh`](../../scripts/ci/deploy.sh) — Current deployment script; pattern for extending to Terraform + K8s.
- [`src/backend/scraper/`](../../src/backend/scraper/) — Parser service codebase to be extracted.

**External Technologies & Documentation:**

- **Kubernetes:**
  - [Kubernetes Official Docs](https://kubernetes.io/docs/)
  - [k3s Documentation](https://docs.k3s.io/)
  - [microk8s Documentation](https://microk8s.io/docs)

- **PostgreSQL Operators (choose one):**
  - [CloudNativePG Documentation](https://cloudnative-pg.io/)
  - [Zalando postgres-operator](https://github.com/zalando/postgres-operator)

- **Kubernetes Add-ons:**
  - [Traefik Kubernetes Ingress](https://doc.traefik.io/traefik/providers/kubernetes-ingress/)
  - [cert-manager Documentation](https://cert-manager.io/docs/)

- **Infrastructure-as-Code:**
  - [Terraform Official Docs](https://www.terraform.io/docs)
  - [Terraform Hetzner Cloud Provider](https://registry.terraform.io/providers/hetznercloud/hcloud/latest/docs)

- **Container Registry:**
  - [GitHub Container Registry (ghcr.io) Docs](https://docs.github.com/en/packages/working-with-a-docker-registry/working-with-the-container-registry)

- **Secrets & State:**
  - [Kubernetes Secrets Docs](https://kubernetes.io/docs/concepts/configuration/secret/)
  - [Terraform Remote State (Backends)](https://www.terraform.io/language/state/remote)
  - [Hetzner Object Storage (S3-compatible)](https://www.hetzner.cloud/docs/object-storage/)

---

## Appendices

### A. Glossary

- **Cluster**: A Kubernetes cluster; in this spec, a single-node cluster (control plane + worker on one machine).
- **k3s**: A lightweight, optimized Kubernetes distribution; uses less CPU/memory, good for resource-constrained nodes (staging). Production-ready but designed for edge/IoT.
- **microk8s**: Another lightweight Kubernetes distro (Canonical); alternative to k3s for staging with similar constraints.
- **kubeadm**: A tool for bootstrapping standard, full-featured Kubernetes clusters. Recommended for production where resource constraints are not a concern.
- **StatefulSet**: A Kubernetes workload for stateful services (databases, key-value stores). Used for PostgreSQL.
- **Operator**: A Kubernetes controller that extends the API with domain-specific knowledge (e.g., a Postgres operator understands backup, replication, recovery).
- **Ingress**: A Kubernetes API object that exposes HTTP(S) routes to services within the cluster to external clients.
- **Traefik**: An ingress controller and reverse proxy; bundled with k3s and also implements Gateway API.
- **cert-manager**: A Kubernetes controller that automates TLS certificate provisioning and renewal (e.g., via Let's Encrypt).
- **Terraform State**: The source of truth for Terraform-managed infrastructure; typically stored in a remote backend for team collaboration and locking.
- **GitHub Container Registry (ghcr.io)**: GitHub's container image registry; free for public and private repositories.
- **Hetzner Object Storage**: S3-compatible object storage provided by Hetzner Cloud, suitable for backups and Terraform state.

---

### B. Open Questions (Future ADRs/Specs)

1. **Observability**: Decided for staging in [ADR-0014](../architecture/decisions/0014-parser-observability.md). Monitoring, logging, tracing, and alerting for the parser service are out of scope for this spec. A future ADR should detail: metrics collection (Prometheus or equivalent), log aggregation (ELK, Loki, or equivalent), distributed tracing (Jaeger or equivalent), and alerting rules (Alertmanager or equivalent). This spec assumes the service will be integrated into the rate-ukma observability stack once that is defined.

2. **Infrastructure-Level HA (Future)**: This spec defines pod-level HA (automatic failover on container/pod failure). True infrastructure-level HA — protecting against node, storage, or control-plane failures — requires either: (a) multi-node Kubernetes cluster with replicas on different nodes, or (b) cross-cluster replication (active-passive standby in a separate cluster). This should be revisited once uptime/SLA requirements are known and traffic justifies the operational complexity.

3. **Disaster Recovery Procedures & Testing**: This spec defines pod-level HA with automatic failover (RTO ≈ 0 for pod failures) and backups to object storage (RTO hours for infrastructure failures). A future runbook should detail: tested backup/restore procedures (monthly testing), retention policies, RTO/RPO targets, and incident response procedures for replica lag, data corruption, or infrastructure failure recovery.

4. **GitOps & Continuous Deployment**: This spec describes a CI-driven deployment model (push → CI runs terraform + kubectl). A future spec could consider GitOps tooling (e.g., ArgoCD) to auto-sync desired state from git to cluster, adding additional automation and auditability.

5. **Cost Optimization**: As the service grows, a future review should assess: pod resource requests/limits (right-sizing), node utilization, and cost vs. multi-node cluster design (could 2 smaller nodes be cheaper and more efficient than 1 large node?).

6. **Multi-Region**: As the service scales and availability requirements grow, a future spec should address: data residency, replication across regions, failover strategy, and cost/complexity trade-offs.

---

### C. Implementation Notes (Out of Scope, But Listed for Reference)

- **Terraform module structure**: The Terraform code should be organized into modules per concern (VMs, Kubernetes setup, Postgres operator, ingress, etc.) for reusability and clarity.
- **Helm or Kustomize**: Kubernetes manifests will likely be packaged via Helm charts or Kustomize overlays for staging vs. prod differences (e.g., resource limits, replica counts). This decision is deferred to implementation.
- **NetworkPolicy**: Once traffic patterns are understood, Kubernetes NetworkPolicy should be configured to restrict traffic between pods (defense-in-depth).
- **Pod Security Standards (PSS)**: Kubernetes' Pod Security Standards should be enforced (at least "restricted" mode) to harden the cluster against common misconfigurations.
- **RBAC (Role-Based Access Control)**: Least-privilege RBAC policies should be enforced for all service accounts and admin operations.
- **API-Server Encryption at Rest**: k3s (staging) enables it with the `secrets-encryption: true` server option; verify with `sudo k3s secrets-encrypt status`. kubeadm (production) needs an `EncryptionConfiguration` (AES-CBC or KMS) passed via `--encryption-provider-config`; verify by reading a Secret straight from etcd (`etcdctl get /registry/secrets/<ns>/<name>`) and checking it starts with `k8s:enc:`. `kubectl` can't show this, since the API always returns Secrets decrypted.
- **Terraform State Security**: Enforce encryption at rest (SSE) on the Hetzner Object Storage bucket, restrict bucket access via least-privileged credentials (separate from general CI/CD credentials), enable access logging for audit trails, and document the policy: state files are managed by CI only, never committed locally or shared manually. State backups inherit encryption; automate cleanup per retention policy.
- **CI/CD to Kubernetes Authentication**: Store kubeconfig in GitHub Secrets (separate per environment). GitHub Actions runner mounts kubeconfig from Secrets, uses least-privileged service account per cluster (staging + prod separate accounts). kube-apiserver endpoint: if public, restrict by GitHub Actions IP ranges (documented in GH docs); if private, establish tunnel (SSH bastion, VPN, or tailnet). Least-privilege RBAC: CI service account can create/update/patch/get/list Deployments/StatefulSets/Services in its namespace only — no cluster-wide permissions, no RBAC/Secrets modification. Test credentials with `kubectl auth can-i` during CI validation.
- **Backup Testing**: Backup+restore procedures must be tested regularly (at least monthly); a runbook should document the process and expected RTOs/RPOs.
