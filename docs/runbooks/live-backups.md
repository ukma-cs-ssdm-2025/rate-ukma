# Live Server Backups

Hetzner Cloud's server backups cover the live server, with its Postgres. Per [Hetzner's docs](https://docs.hetzner.com/cloud/servers/backups-snapshots/overview/), they copy the server's disk automatically every day and keep seven; a new one replaces the oldest. Attached Volumes are not included. A copy of a running server is not guaranteed to be consistent.

The backups belong to the server: [deleting the server deletes them](https://docs.hetzner.com/general/security-and-identify/technical-and-organizational-measures/). To keep one longer, convert it to a snapshot.

To restore ([Hetzner's FAQ](https://docs.hetzner.com/cloud/servers/backups-snapshots/faq/)), use a new server first:

1. In the Hetzner Console, open the backup's menu and select **Create new Server**. Any location works; the architecture must match the backup's.
2. Check the data on the new server. Only then consider rebuilding the live server from the backup: a rebuild overwrites its disk.

Before a risky data change, still take a manual `pg_dump`.
