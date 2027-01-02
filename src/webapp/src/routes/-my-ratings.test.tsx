import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { testIds } from "@/lib/test-ids";
import { FakeApiError, fakeApi, never } from "@/test-utils/api";
import {
	FLAGS_URL,
	flags,
	renderApp,
	SESSION_URL,
	signedIn,
} from "@/test-utils/app";
import {
	createMockInlineRatingDetailed,
	createMockStudentRating,
} from "@/test-utils/factories";

const { fetcherMock } = vi.hoisted(() => ({ fetcherMock: vi.fn() }));

vi.mock("@/lib/api/apiClient", async () => ({
	...(await vi.importActual("@/lib/api/apiClient")),
	authorizedFetcher: fetcherMock,
}));

const GRADES_URL = "GET /api/v1/students/me/grades/";

function serve(grades: () => unknown, session: unknown = signedIn()): void {
	fetcherMock.mockImplementation(
		fakeApi({
			[SESSION_URL]: session,
			[FLAGS_URL]: flags(),
			"GET /api/v1/notifications/unread-count/": { count: 0 },
			[GRADES_URL]: grades,
		}),
	);
}

const RATED = createMockStudentRating({
	course_title: "Алгебра",
	semester: { year: 2025, season: "FALL" },
	rated: createMockInlineRatingDetailed({ difficulty: 3, usefulness: 5 }),
});
const UNRATED = createMockStudentRating({
	course_title: "Логіка",
	semester: { year: 2025, season: "FALL" },
	can_rate: true,
});
const NOT_YET = createMockStudentRating({
	course_title: "Топологія",
	semester: { year: 2025, season: "FALL" },
	can_rate: false,
});

function header() {
	return within(screen.getByTestId(testIds.myRatings.header));
}

beforeEach(() => {
	fetcherMock.mockReset();
	globalThis.history.replaceState(null, "", "/my-ratings");
});

describe("/my-ratings", () => {
	it("shows the progress and every course the student took", async () => {
		// Arrange
		serve(() => [RATED, UNRATED, NOT_YET]);

		// Act
		renderApp("/my-ratings");

		// Assert
		const list = await screen.findByTestId(testIds.myRatings.list);
		expect(header().getByText("Оцінено 1 з 3")).toBeInTheDocument();
		for (const title of ["Алгебра", "Логіка", "Топологія"]) {
			expect(within(list).getByText(title)).toBeInTheDocument();
		}
	});

	it("narrows the list to courses still waiting for a rating", async () => {
		// Arrange
		serve(() => [RATED, UNRATED, NOT_YET]);
		const user = userEvent.setup();
		renderApp("/my-ratings");
		const filter = await screen.findByRole("button", {
			name: /Лише неоцінені/,
		});
		expect(filter).toHaveTextContent("1");

		// Act
		await user.click(filter);

		// Assert
		const list = screen.getByTestId(testIds.myRatings.list);
		expect(filter).toHaveAttribute("aria-pressed", "true");
		expect(within(list).getByText("Логіка")).toBeInTheDocument();
		expect(within(list).queryByText("Алгебра")).toBeNull();
		expect(within(list).queryByText("Топологія")).toBeNull();
	});

	it("says the rest opens later when nothing is rateable yet", async () => {
		// Arrange
		serve(() => [RATED, NOT_YET]);

		// Act
		renderApp("/my-ratings");

		// Assert
		expect(
			await screen.findByText("Оцінено 1 з 2, решта відкриється згодом"),
		).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /Лише неоцінені/ })).toBeNull();
	});

	it("shows a loading header until the grades arrive", async () => {
		// Arrange
		serve(never);

		// Act
		renderApp("/my-ratings");

		// Assert
		expect(
			await screen.findByTestId(testIds.myRatings.header),
		).toBeInTheDocument();
		expect(screen.queryByTestId(testIds.myRatings.list)).toBeNull();
		expect(screen.queryByTestId(testIds.myRatings.emptyState)).toBeNull();
		expect(screen.queryByText(/Оцінено/)).toBeNull();
	});

	it("invites a student with no courses to browse instead", async () => {
		// Arrange
		serve(() => []);

		// Act
		renderApp("/my-ratings");

		// Assert
		const empty = await screen.findByTestId(testIds.myRatings.emptyState);
		expect(within(empty).getByText("Дисциплін поки немає")).toBeInTheDocument();
		expect(
			within(empty).getByRole("link", { name: "Переглянути дисципліни" }),
		).toHaveAttribute("href", "/");
	});

	it("offers a retry after a failed load and shows the grades once it works", async () => {
		// Arrange
		let fail = true;
		serve(() => {
			if (fail) {
				throw new FakeApiError(500, "Server Error");
			}
			return [RATED];
		});
		const user = userEvent.setup();
		renderApp("/my-ratings");
		const error = await screen.findByTestId(testIds.myRatings.errorState);
		expect(
			within(error).getByText("Не вдалося завантажити оцінки"),
		).toBeInTheDocument();
		fail = false;

		// Act
		await user.click(
			within(error).getByRole("button", { name: "Спробувати знову" }),
		);

		// Assert
		expect(await screen.findByText("Оцінено 1 з 1")).toBeInTheDocument();
	});

	it("explains to a signed-in non-student why there is nothing here", async () => {
		// Arrange
		serve(() => [RATED], signedIn({ is_student: false }));

		// Act
		renderApp("/my-ratings");

		// Assert
		expect(
			await screen.findByText("Ви не зареєстровані як студент"),
		).toBeInTheDocument();
		await waitFor(() =>
			expect(fetcherMock).not.toHaveBeenCalledWith(
				expect.objectContaining({ url: "/api/v1/students/me/grades/" }),
			),
		);
	});
});
