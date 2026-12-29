import { assert, describe, layer } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { TestDatabase, testDatabaseUrl } from "../testing.ts";

layer(TestDatabase(testDatabaseUrl))((it) => {
	describe("0019_monitoring_api_read", () => {
		it.effect(
			"lets pg_monitor read audit actions per key id and nothing of api_keys",
			() =>
				Effect.gen(function* () {
					const sql = yield* SqlClient.SqlClient;

					const rows = yield* sql<{
						readonly target: string;
						readonly canSelect: boolean;
					}>`
					SELECT 'audit_log.' || c AS target,
						has_column_privilege('pg_monitor', 'audit_log', c, 'SELECT') AS "canSelect"
					FROM unnest(ARRAY['key_id', 'action', 'route', 'target_id', 'related_id']) AS c
					UNION ALL
					SELECT 'api_keys.' || c,
						has_column_privilege('pg_monitor', 'api_keys', c, 'SELECT')
					FROM unnest(ARRAY['id', 'name', 'secret_hash', 'scopes']) AS c
				`;

					assert.deepStrictEqual(
						Object.fromEntries(rows.map((row) => [row.target, row.canSelect])),
						{
							"audit_log.key_id": true,
							"audit_log.action": true,
							"audit_log.route": true,
							"audit_log.target_id": false,
							"audit_log.related_id": false,
							"api_keys.id": false,
							"api_keys.name": false,
							"api_keys.secret_hash": false,
							"api_keys.scopes": false,
						},
					);
				}),
		);
	});
});
