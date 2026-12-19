import { describe, expect, it } from "vitest";

import type { UkmaDataStudentCase } from "@/lib/api/generated";
import {
	studentComparison,
	studentSummary,
	studentVerdict,
} from "./studentCase";

const base: UkmaDataStudentCase = {
	id: "rc-1",
	kind: "student_match",
	status: "open",
	opened_at: "2030-09-01T08:00:00Z",
	record: {
		student_id: "s-1",
		record_id: "pr-1",
		first_name: "Тест",
		middle_name: "Тестович",
		last_name: "Об'єктенко",
		programme: "Тестова програма",
		study_year: 1,
		status: "active",
	},
	joined_student_id: "s-2",
	candidates: [
		{
			student_id: "s-2",
			record_id: null,
			first_name: "тест",
			middle_name: null,
			last_name: "Об'єктенко",
			programme: null,
			study_year: null,
			status: null,
		},
	],
};

describe("studentComparison", () => {
	it("ignores case, apostrophe variants and fields САЗ does not know", () => {
		const { rows, summary } = studentComparison(base);

		expect(rows.flatMap((row) => row.differs)).not.toContain(true);
		expect(rows.find((row) => row.field === "study_year")?.values).toEqual([
			"1",
			"—",
		]);
		expect(summary).toBe(
			"Усе, що знає САЗ, збігається зі студентом, до якого запис приєднано.",
		);
	});

	it("shows the patronymic and skips it when one side lacks it", () => {
		const { rows } = studentComparison(base);

		expect(rows.map((row) => row.label).slice(0, 3)).toEqual([
			"Прізвище",
			"Ім'я",
			"По батькові",
		]);
		expect(rows.find((row) => row.field === "middle_name")?.values).toEqual([
			"Тестович",
			"—",
		]);
	});

	it("names the fields that differ from the record", () => {
		const { rows, summary } = studentComparison({
			...base,
			candidates: [
				{
					...base.record,
					student_id: "s-2",
					status: "inactive",
					study_year: 4,
				},
			],
		});

		expect(rows.find((row) => row.field === "status")?.values).toEqual([
			"Навчається",
			"Не навчається",
		]);
		expect(summary).toBe("Відрізняється від запису: рік навчання, статус.");
	});
});

const person = (
	studentId: string,
	lastName: string,
	middleName: string | null = "Тестівна",
	firstName = "Тестя",
) => ({
	student_id: studentId,
	record_id: null,
	first_name: firstName,
	middle_name: middleName,
	last_name: lastName,
	programme: "Тестова програма",
	study_year: 4,
	status: "inactive" as const,
});

const studentCase = (
	record: ReturnType<typeof person>,
	...candidates: ReturnType<typeof person>[]
): UkmaDataStudentCase => ({
	...base,
	record: { ...record, programme: "Нова програма", study_year: 1 },
	joined_student_id: candidates[0]?.student_id ?? null,
	candidates,
});

describe("studentVerdict", () => {
	it.each([
		[
			"surname",
			studentCase(person("s-1", "Новенко"), person("s-1", "Давненко")),
		],
		[
			"same_name",
			studentCase(
				person("s-1", "Давненко", "Тест`ївна"),
				person("s-1", "давненко", "Тест'ївна"),
			),
		],
		[
			"other_name",
			studentCase(person("s-1", "Новенко"), person("s-1", "Давненко", "Інша")),
		],
		[
			"other_name",
			studentCase(
				person("s-1", "Давненко"),
				person("s-1", "Давненко", "Тестівна", "Інна"),
			),
		],
		[
			"unknown",
			studentCase(person("s-1", "Новенко", null), person("s-1", "Давненко")),
		],
		[
			"several",
			studentCase(
				person("s-1", "Новенко"),
				person("s-1", "Давненко"),
				person("s-2", "Третенко"),
			),
		],
		["several", studentCase(person("s-1", "Новенко"))],
	])("reads %s", (verdict, found) => {
		expect(studentVerdict(found)).toBe(verdict);
	});
});

describe("studentSummary", () => {
	it("shows the surname change and both programmes", () => {
		expect(
			studentSummary(
				studentCase(person("s-1", "Новенко"), person("s-1", "Давненко")),
			),
		).toEqual({
			verdict: "surname",
			title: "Давненко → Новенко Тестя Тестівна",
			detail: "Тестова програма, 4 рік → Нова програма, 1 рік",
		});
	});

	it("shows both full names when they differ otherwise", () => {
		expect(
			studentSummary(
				studentCase(
					person("s-1", "Новенко"),
					person("s-1", "Давненко", "Інша"),
				),
			).title,
		).toBe("Давненко Тестя Інша / Новенко Тестя Тестівна");
	});
});
