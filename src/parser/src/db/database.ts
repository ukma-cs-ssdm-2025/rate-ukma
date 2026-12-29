import { PgClient, PgMigrator } from "@effect/sql-pg";
import { Config, Effect } from "effect";
import Init from "./migrations/0001_init.ts";
import SazSnapshots from "./migrations/0002_saz_snapshots.ts";
import Offerings from "./migrations/0003_offerings.ts";
import Parses from "./migrations/0004_parses.ts";
import ChangeNumbers from "./migrations/0005_change_numbers.ts";
import Removals from "./migrations/0006_removals.ts";
import Keys from "./migrations/0007_keys.ts";
import Students from "./migrations/0008_students.ts";
import SmartSnapshots from "./migrations/0009_smart_snapshots.ts";
import MonitoringRead from "./migrations/0010_monitoring_read.ts";
import Courses from "./migrations/0011_courses.ts";
import CourseMergeSource from "./migrations/0012_course_merge_source.ts";
import CourseDecisions from "./migrations/0013_course_decisions.ts";
import StudentCaseDecisions from "./migrations/0014_student_case_decisions.ts";
import SmartCatalog from "./migrations/0015_smart_catalog.ts";
import OfferingInstructors from "./migrations/0016_offering_instructors.ts";
import ReviewRead from "./migrations/0017_review_read.ts";
import StudentsRead from "./migrations/0018_students_read.ts";
import MonitoringApiRead from "./migrations/0019_monitoring_api_read.ts";

export const PgLive = PgClient.layerConfig({
	url: Config.Redacted("DATABASE_URL"),
});

/** Keyed `<number>_<name>`; the migrator skips a key without a number. */
export const migrations = {
	"0001_init": Init,
	"0002_saz_snapshots": SazSnapshots,
	"0003_offerings": Offerings,
	"0004_parses": Parses,
	"0005_change_numbers": ChangeNumbers,
	"0006_removals": Removals,
	"0007_keys": Keys,
	"0008_students": Students,
	"0009_smart_snapshots": SmartSnapshots,
	"0010_monitoring_read": MonitoringRead,
	"0011_courses": Courses,
	"0012_course_merge_source": CourseMergeSource,
	"0013_course_decisions": CourseDecisions,
	"0014_student_case_decisions": StudentCaseDecisions,
	"0015_smart_catalog": SmartCatalog,
	"0016_offering_instructors": OfferingInstructors,
	"0017_review_read": ReviewRead,
	"0018_students_read": StudentsRead,
	"0019_monitoring_api_read": MonitoringApiRead,
};

export const runMigrations = PgMigrator.run({
	loader: PgMigrator.fromRecord(migrations),
}).pipe(
	Effect.tap((applied) =>
		Effect.logInfo(
			"Migrations applied",
			applied.map(([, name]) => name),
		),
	),
);
