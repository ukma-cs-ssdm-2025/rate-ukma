import type {
	UkmaDataCasePerson,
	UkmaDataCasePerson1,
	UkmaDataStudentCase,
	UkmaDataStudentStatusEnum,
} from "@/lib/api/generated";

type CasePerson = UkmaDataCasePerson | UkmaDataCasePerson1;

type StudentField =
	| "first_name"
	| "middle_name"
	| "last_name"
	| "programme"
	| "study_year"
	| "status";

interface StudentColumn {
	key: string;
	heading: string;
}

interface StudentRow {
	field: StudentField;
	label: string;
	values: readonly string[];
	differs: readonly boolean[];
}

export interface StudentComparison {
	columns: readonly StudentColumn[];
	rows: readonly StudentRow[];
	summary: string;
}

const MISSING = "—";

const FIELDS: readonly (readonly [StudentField, string])[] = [
	["last_name", "Прізвище"],
	["first_name", "Ім'я"],
	["middle_name", "По батькові"],
	["programme", "Програма"],
	["study_year", "Рік навчання"],
	["status", "Статус"],
];

const STATUS_WORDS = {
	active: "Навчається",
	inactive: "Не навчається",
} satisfies Record<UkmaDataStudentStatusEnum, string>;

function fieldValue(person: CasePerson, field: StudentField): string {
	switch (field) {
		case "first_name":
			return person.first_name || MISSING;
		case "middle_name":
			return person.middle_name || MISSING;
		case "last_name":
			return person.last_name || MISSING;
		case "programme":
			return person.programme ?? MISSING;
		case "study_year":
			return person.study_year === null ? MISSING : `${person.study_year}`;
		case "status":
			return person.status === null ? MISSING : STATUS_WORDS[person.status];
	}
}

const normalized = (value: string): string =>
	value
		.trim()
		.toLowerCase()
		.replaceAll(/[`’ʼ]/g, "'")
		.replaceAll(/\s+/g, " ");

const differsFrom = (record: string, other: string): boolean =>
	record !== MISSING &&
	other !== MISSING &&
	normalized(record) !== normalized(other);

function orderedCandidates(found: UkmaDataStudentCase): CasePerson[] {
	return [...found.candidates].sort(
		(left, right) =>
			Number(right.student_id === found.joined_student_id) -
			Number(left.student_id === found.joined_student_id),
	);
}

function heading(found: UkmaDataStudentCase, person: CasePerson): string {
	if (found.joined_student_id === null) {
		return "Схожий студент";
	}
	return person.student_id === found.joined_student_id
		? "Приєднано до студента"
		: "Ще схожий студент";
}

function summaryText(rows: readonly StudentRow[], joined: boolean): string {
	if (rows.every((row) => row.values.length < 2)) {
		return "У САЗ немає схожих студентів для порівняння.";
	}
	const differ = rows.flatMap((row) =>
		row.differs[1] ? [row.label.toLowerCase()] : [],
	);
	const against = joined
		? "зі студентом, до якого запис приєднано"
		: "зі студентом";
	if (differ.length === 0) {
		return `Усе, що знає САЗ, збігається ${against}.`;
	}
	return `Відрізняється від запису: ${differ.join(", ")}.`;
}

export function studentComparison(
	found: UkmaDataStudentCase,
): StudentComparison {
	const people = [found.record, ...orderedCandidates(found)];
	const columns = people.map((person, index) => ({
		key: `${index}-${person.student_id}`,
		heading: index === 0 ? "Новий запис із САЗ" : heading(found, person),
	}));
	const rows = FIELDS.map(([field, label]) => {
		const values = people.map((person) => fieldValue(person, field));
		return {
			field,
			label,
			values,
			differs: values.map(
				(value, index) => index > 0 && differsFrom(values[0] ?? MISSING, value),
			),
		};
	});
	return {
		columns,
		rows,
		summary: summaryText(rows, found.joined_student_id !== null),
	};
}

export type StudentVerdict =
	| "surname"
	| "same_name"
	| "other_name"
	| "several"
	| "unknown";

export const SAME_PERSON_VERDICTS: ReadonlySet<StudentVerdict> = new Set([
	"surname",
	"same_name",
]);

export const VERDICT_TEXT = {
	surname: {
		label: "Інше лише прізвище",
		advice:
			"Ім'я, по батькові й пошта ті самі: схоже, людина змінила прізвище. Рекомендація: це та сама людина.",
	},
	same_name: {
		label: "Те саме ПІБ, інша програма",
		advice: "Ім'я, прізвище й пошта ті самі. Рекомендація: це та сама людина.",
	},
	other_name: {
		label: "Інше ім'я чи по батькові",
		advice:
			"Можливо, це різні люди з однією поштою. Не закривайте справу: розділити їх звідси поки не можна.",
	},
	several: {
		label: "Кілька схожих студентів",
		advice: "Відкрийте справу й порівняйте кожного.",
	},
	unknown: {
		label: "Бракує даних для порівняння",
		advice: "У САЗ немає по батькові. Відкрийте справу й порівняйте.",
	},
} satisfies Record<StudentVerdict, { label: string; advice: string }>;

const sameText = (
	left: string | null | undefined,
	right: string | null | undefined,
) => normalized(left ?? "") === normalized(right ?? "");

export function studentVerdict(found: UkmaDataStudentCase): StudentVerdict {
	const [other, ...rest] = found.candidates;
	if (other === undefined || rest.length > 0) {
		return "several";
	}
	const { record } = found;
	if (!record.middle_name || !other.middle_name) {
		return "unknown";
	}
	if (
		!sameText(record.first_name, other.first_name) ||
		!sameText(record.middle_name, other.middle_name)
	) {
		return "other_name";
	}
	return sameText(record.last_name, other.last_name) ? "same_name" : "surname";
}

const fullName = (person: CasePerson): string =>
	[person.last_name, person.first_name, person.middle_name]
		.filter(Boolean)
		.join(" ");

const studyText = (person: CasePerson): string =>
	[
		person.programme ?? "програма невідома",
		person.study_year === null ? null : `${person.study_year} рік`,
	]
		.filter(Boolean)
		.join(", ");

export interface StudentSummary {
	verdict: StudentVerdict;
	title: string;
	detail: string;
}

function pairTitle(
	verdict: StudentVerdict,
	record: CasePerson,
	other: CasePerson,
): string {
	if (verdict === "same_name") {
		return fullName(record);
	}
	if (verdict === "surname") {
		const given = [record.first_name, record.middle_name]
			.filter(Boolean)
			.join(" ");
		return `${other.last_name} → ${record.last_name} ${given}`;
	}
	return `${fullName(other)} / ${fullName(record)}`;
}

export function studentSummary(found: UkmaDataStudentCase): StudentSummary {
	const verdict = studentVerdict(found);
	const { record } = found;
	const [other] = orderedCandidates(found);
	if (other === undefined) {
		return { verdict, title: fullName(record), detail: studyText(record) };
	}
	return {
		verdict,
		title: pairTitle(verdict, record, other),
		detail: `${studyText(other)} → ${studyText(record)}`,
	};
}
