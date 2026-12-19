import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { describe, expect, it, vi } from "vitest";

import type { CourseList, PlanSlot } from "@/lib/api/generated";
import { useCoursesOfferingsList } from "@/lib/api/generated";
import { CatalogCourseRow } from "./CatalogCourseRow";

vi.mock("@/lib/api/generated", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@/lib/api/generated")>();
	return { ...actual, useCoursesOfferingsList: vi.fn() };
});

const COURSE: CourseList = {
	id: "8f0c2a6e-4d1b-4c3a-9e57-2b6f1d0a7c11",
	title: "Інформаційний пошук",
	description: null,
	status: "PLANNED",
	education_level: null,
	department: "dep-1",
	department_name: "Кафедра інформатики",
	faculty: "fac-1",
	faculty_name: "Факультет інформатики",
	faculty_custom_abbreviation: null,
	avg_difficulty: 4.3,
	avg_usefulness: 3.9,
	ratings_count: 10,
	specialities: [],
};

async function renderRow(onAdd: (slot: PlanSlot) => void) {
	vi.mocked(useCoursesOfferingsList).mockReturnValue({
		data: { course_offerings: [] },
		isLoading: false,
	} as unknown as ReturnType<typeof useCoursesOfferingsList>);
	const rootRoute = createRootRoute();
	const routeTree = rootRoute.addChildren([
		createRoute({
			getParentRoute: () => rootRoute,
			path: "/plan",
			component: () => (
				<CatalogCourseRow
					course={COURSE}
					term="SPRING"
					specialityId={undefined}
					onAdd={onAdd}
				/>
			),
		}),
		createRoute({
			getParentRoute: () => rootRoute,
			path: "/courses/$courseId",
		}),
	]);
	const router = createRouter({
		routeTree,
		history: createMemoryHistory({ initialEntries: ["/plan"] }),
	});
	render(<RouterProvider router={router} />);
	await act(() => router.load());
}

describe("CatalogCourseRow", () => {
	it("links the course title to its page in a new tab, so the picker stays open", async () => {
		// Arrange & Act
		await renderRow(vi.fn());

		// Assert
		const link = screen.getByRole("link", { name: COURSE.title });
		expect(link).toHaveAttribute("href", `/courses/${COURSE.id}`);
		expect(link).toHaveAttribute("target", "_blank");
		expect(link).toHaveAttribute("rel", "noopener");
	});

	it("still adds the course as main or backup from its buttons", async () => {
		// Arrange
		const onAdd = vi.fn();
		await renderRow(onAdd);

		// Act
		await userEvent.click(screen.getByRole("button", { name: "Додати" }));
		await userEvent.click(screen.getByRole("button", { name: "Як запасну" }));

		// Assert
		expect(onAdd.mock.calls).toEqual([["MAIN"], ["BACKUP"]]);
	});
});
