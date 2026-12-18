import { Effect } from "effect";
import { SqlClient } from "effect/sql";

/** The `students:read` scope that serves enrollments with each student's
 *  identity. It carries personal data, so no default key holds it. */
export default Effect.gen(function* () {
	const sql = yield* SqlClient.SqlClient;

	yield* sql`ALTER TABLE api_keys DROP CONSTRAINT api_keys_scopes_check`;
	yield* sql`
		ALTER TABLE api_keys ADD CONSTRAINT api_keys_scopes_check CHECK (
			cardinality(scopes) > 0
			AND scopes <@ ARRAY['catalog:read', 'review:read', 'review:decide', 'instructors:read', 'students:read']
		)
	`;
});
