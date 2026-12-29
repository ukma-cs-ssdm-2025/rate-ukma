import { Effect } from "effect";
import { SqlClient } from "effect/sql";

/**
 * Lets pg_monitor count API requests per key and route, for the queries in
 * infra/deploy/parser/k8s/platform/database/queries.yaml.
 * Of audit_log it reads the key id, action and route only, never the target or related ids.
 * It reads nothing of api_keys: a key's name may be its holder's, and the metrics leave the cluster.
 */
export default Effect.gen(function* () {
	const sql = yield* SqlClient.SqlClient;

	yield* sql`GRANT SELECT (key_id, action, route) ON audit_log TO pg_monitor`;
});
