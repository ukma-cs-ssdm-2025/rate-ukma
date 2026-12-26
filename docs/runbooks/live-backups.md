# Live Server Backups

Hetzner Cloud's server backups cover the live server, with its Postgres. Per [Hetzner's docs](https://docs.hetzner.com/cloud/servers/backups-snapshots/overview/), they copy the server's disk automatically every day and keep seven; a new one replaces the oldest. Attached Volumes are not included. A copy of a running server is not guaranteed to be consistent.

The backups belong to the server: [deleting the server deletes them](https://docs.hetzner.com/general/security-and-identify/technical-and-organizational-measures/). To keep one longer, convert it to a snapshot.

Delete protection is on for the live server, because deleting it deletes the backups. Turn it off only for a rebuild or a planned removal, and turn it on again right after a rebuild.

To restore ([Hetzner's FAQ](https://docs.hetzner.com/cloud/servers/backups-snapshots/faq/)), use a new server first:

1. Create a Hetzner firewall: inbound, only SSH; outbound, one dummy rule, TCP 443 to `192.0.2.1/32` (a reserved address no server uses). [With no outbound rule everything is allowed; with one, all other new connections out are dropped](https://docs.hetzner.com/cloud/firewalls/faq/), except to Hetzner's DNS. The copy starts the live containers with live settings by itself, `scheduler` and `pdc-agent` included.
2. In the Hetzner Console, open the backup's menu and select **Create new Server**. Any location works; the architecture must match the backup's. Select the firewall in the create form, not after the start: it does not cut open connections. Attach no private network: the firewall does not filter it.
3. Check the data on the new server. Only then consider rebuilding the live server from the backup: a rebuild overwrites its disk.

Before a risky data change, still take a manual `pg_dump`.
