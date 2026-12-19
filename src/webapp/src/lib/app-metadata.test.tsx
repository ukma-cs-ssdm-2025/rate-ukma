import { render, waitFor } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { describe, expect, it } from "vitest";

import {
	AppMetadataDefaults,
	buildCourseOgDescription,
	formatPageTitle,
} from "./app-metadata";
import { DEFAULT_PAGE_DESCRIPTION, DEFAULT_PAGE_TITLE } from "./site-metadata";

describe("formatPageTitle", () => {
	it("appends the app name", () => {
		expect(formatPageTitle("Мої оцінки")).toBe("Мої оцінки | Rate UKMA");
	});
});

describe("buildCourseOgDescription", () => {
	it("uses the course description when there is one", () => {
		expect(
			buildCourseOgDescription({
				description: "Вступ до теорії графів",
				department_name: "Кафедра математики",
				ratings_count: 12,
			}),
		).toBe("Вступ до теорії графів");
	});

	it("sums up the department, review count and both scores on the 1 to 5 scale", () => {
		expect(
			buildCourseOgDescription({
				description: "",
				department_name: "Кафедра математики",
				ratings_count: 12,
				avg_difficulty: 3.456,
				avg_usefulness: 4,
			}),
		).toBe(
			"Кафедра математики · 12 відгуків · складність 3.5/5 · корисність 4.0/5",
		);
	});

	it("keeps a course with no reviews yet honest about it", () => {
		expect(
			buildCourseOgDescription({
				department_name: null,
				ratings_count: 0,
				avg_difficulty: null,
				avg_usefulness: null,
			}),
		).toBe("0 відгуків");
	});

	it.each([
		{ count: 1, text: "1 відгук" },
		{ count: 3, text: "3 відгуки" },
		{ count: 5, text: "5 відгуків" },
		{ count: 21, text: "21 відгук" },
	])("says $text in Ukrainian", ({ count, text }) => {
		expect(buildCourseOgDescription({ ratings_count: count })).toBe(text);
	});

	it("falls back to the site description when nothing is known", () => {
		expect(buildCourseOgDescription({})).toBe(DEFAULT_PAGE_DESCRIPTION);
	});
});

describe("AppMetadataDefaults", () => {
	it("gives a page without its own title the site title and description", async () => {
		// Arrange & Act
		render(
			<HelmetProvider>
				<AppMetadataDefaults />
			</HelmetProvider>,
		);

		// Assert
		await waitFor(() => expect(document.title).toBe(DEFAULT_PAGE_TITLE));
		expect(document.querySelector('meta[name="description"]')).toHaveAttribute(
			"content",
			DEFAULT_PAGE_DESCRIPTION,
		);
	});
});
