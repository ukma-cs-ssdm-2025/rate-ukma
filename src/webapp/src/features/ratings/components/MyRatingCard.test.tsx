import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { StudentRatingsDetailed } from "@/lib/api/generated";
import { sendProductEvent } from "@/lib/events/sendProductEvent";
import { testIds } from "@/lib/test-ids";
import { renderWithProviders } from "@/test-utils/render";
import { CANNOT_RATE_TOOLTIP_TEXT } from "../definitions/ratingDefinitions";
import { MyRatingCard } from "./MyRatingCard";
import {
	createMockInlineRatingDetailed,
	createMockStudentRating,
} from "@/test-utils/factories";

vi.mock("@tanstack/react-router", async () => {
	const actual = await vi.importActual("@tanstack/react-router");
	return {
		...actual,
		Link: ({ children, ...props }: { children: React.ReactNode }) => (
			<a {...props}>{children}</a>
		),
	};
});

vi.mock("@/lib/events/sendProductEvent", () => ({
	sendProductEvent: vi.fn(),
}));

function makeCourse(
	overrides?: Partial<StudentRatingsDetailed>,
): StudentRatingsDetailed {
	return createMockStudentRating({
		course_id: "course-1",
		course_title: "Тестовий курс",
		course_code: "C101",
		course_offering_id: "offering-1",
		...overrides,
	});
}

describe("MyRatingCard", () => {
	it("shows difficulty and usefulness values for rated courses", () => {
		renderWithProviders(
			<MyRatingCard
				course={makeCourse({
					rated: createMockInlineRatingDetailed({
						id: "rating-1",
						difficulty: 4,
						usefulness: 5,
					}),
				})}
				onRatingChanged={vi.fn()}
			/>,
		);

		expect(screen.getByText("Складність")).toBeInTheDocument();
		expect(screen.getByText("Корисність")).toBeInTheDocument();
		expect(screen.getByText("4.0")).toBeInTheDocument();
		expect(screen.getByText("5.0")).toBeInTheDocument();
		expect(
			screen.queryByTestId(testIds.myRatings.leaveReviewLink),
		).not.toBeInTheDocument();
	});

	it("shows the rated comment under the scores", () => {
		renderWithProviders(
			<MyRatingCard
				course={makeCourse({
					rated: createMockInlineRatingDetailed({
						id: "rating-1",
						difficulty: 4,
						usefulness: 5,
						comment: "Багато практики, але саме вона вчить думати",
					}),
				})}
				onRatingChanged={vi.fn()}
			/>,
		);

		expect(
			screen.getByText("Багато практики, але саме вона вчить думати"),
		).toBeInTheDocument();
	});

	it("offers a written review when the rating has scores only", async () => {
		renderWithProviders(
			<MyRatingCard
				course={makeCourse({
					rated: createMockInlineRatingDetailed({
						id: "rating-1",
						difficulty: 4,
						usefulness: 5,
					}),
				})}
				onRatingChanged={vi.fn()}
			/>,
		);

		await userEvent.click(
			screen.getByRole("button", { name: "Додати текстовий відгук" }),
		);

		expect(screen.getByTestId(testIds.rating.modal)).toBeInTheDocument();
	});

	it("drops the written-review prompt once the rating has text", () => {
		renderWithProviders(
			<MyRatingCard
				course={makeCourse({
					rated: createMockInlineRatingDetailed({
						id: "rating-1",
						difficulty: 4,
						usefulness: 5,
						comment: "Корисно",
					}),
				})}
				onRatingChanged={vi.fn()}
			/>,
		);

		expect(
			screen.queryByRole("button", { name: "Додати текстовий відгук" }),
		).not.toBeInTheDocument();
	});

	it("shows edit and delete actions for rated courses", () => {
		renderWithProviders(
			<MyRatingCard
				course={makeCourse({
					rated: createMockInlineRatingDetailed({
						id: "rating-1",
						difficulty: 4,
						usefulness: 5,
					}),
				})}
				onRatingChanged={vi.fn()}
			/>,
		);

		expect(
			screen.getByTestId(testIds.myRatings.editButton),
		).toBeInTheDocument();
		expect(
			screen.getByTestId(testIds.myRatings.deleteButton),
		).toBeInTheDocument();
	});

	it("explains instead of rating when the course cannot be rated yet", async () => {
		renderWithProviders(
			<MyRatingCard
				course={makeCourse({ can_rate: false })}
				onRatingChanged={vi.fn()}
			/>,
		);

		const rate = screen.getByRole("button", { name: "Оцінити" });
		expect(rate).toHaveAttribute("aria-disabled", "true");
		await userEvent.click(rate);
		expect(await screen.findByRole("tooltip")).toHaveTextContent(
			CANNOT_RATE_TOOLTIP_TEXT,
		);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it.each([
		["the rate button", makeCourse(), "Оцінити", "rating_form_opened"],
		[
			"the edit button",
			makeCourse({
				rated: createMockInlineRatingDetailed({ id: "rating-1" }),
			}),
			"Редагувати оцінку",
			"rating_edit_opened",
		],
		[
			"the written-review prompt",
			makeCourse({
				rated: createMockInlineRatingDetailed({
					id: "rating-1",
					comment: "",
				}),
			}),
			"Додати текстовий відгук",
			"rating_edit_opened",
		],
	])(
		"reports the form opened from %s",
		async (_label, course, button, name) => {
			// Arrange
			vi.mocked(sendProductEvent).mockClear();
			renderWithProviders(
				<MyRatingCard course={course} onRatingChanged={vi.fn()} />,
			);

			// Act
			await userEvent.click(screen.getByRole("button", { name: button }));

			// Assert
			expect(sendProductEvent).toHaveBeenCalledOnce();
			expect(sendProductEvent).toHaveBeenCalledWith({
				name,
				page: "/my-ratings",
				course: "course-1",
				source: "my_ratings",
			});
		},
	);
});
