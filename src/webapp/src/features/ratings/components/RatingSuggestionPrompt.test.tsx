import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeApi } from "@/test-utils/api";
import { render, screen, waitFor } from "@/test-utils/render";
import { RatingSuggestionPrompt } from "./RatingSuggestionPrompt";

const { fetcherMock } = vi.hoisted(() => ({ fetcherMock: vi.fn() }));

vi.mock("@/lib/api/apiClient", async () => ({
	...(await vi.importActual("@/lib/api/apiClient")),
	authorizedFetcher: fetcherMock,
}));

const SUGGESTIONS_URL = "/api/v1/students/me/rating-suggestions/";

const SUGGESTION = {
	course_id: "c-db",
	course_offering_id: "offering-c-db",
	course_title: "Бази даних",
	semester: { year: 2026, season: "SPRING" },
	ratings_count: 0,
};

function requestsTo(url: string) {
	return fetcherMock.mock.calls.filter(([config]) => config.url === url);
}

function renderPrompt(flags: Record<string, boolean>, flagsReady = true) {
	render(<RatingSuggestionPrompt />, {
		flags,
		flagsReady,
		auth: { isStudent: true },
	});
}

beforeEach(() => {
	fetcherMock.mockReset();
	fetcherMock.mockImplementation(
		fakeApi({
			[`GET ${SUGGESTIONS_URL}`]: [SUGGESTION],
			"POST /api/v1/events/": undefined,
		}),
	);
});

describe("RatingSuggestionPrompt behind fe_rate_flow", () => {
	it.each([
		["off", { fe_rate_flow: false }, true],
		["unresolved", { fe_rate_flow: true }, false],
	])(
		"renders nothing and requests nothing when the flag is %s",
		async (_name, flags, ready) => {
			renderPrompt(flags, ready);

			await waitFor(() => expect(requestsTo(SUGGESTIONS_URL)).toHaveLength(0));
			expect(
				screen.queryByRole("region", { name: "Що оцінити далі" }),
			).toBeNull();
		},
	);
});

describe("RatingSuggestionPrompt events", () => {
	it("reports the form opened for the suggested course", async () => {
		renderPrompt({ fe_rate_flow: true });

		await userEvent.click(
			await screen.findByRole("button", { name: "Оцінити «Бази даних»" }),
		);

		await waitFor(() =>
			expect(requestsTo("/api/v1/events/")).toEqual([
				[
					expect.objectContaining({
						method: "POST",
						data: {
							name: "rating_form_opened",
							page: "/courses/$courseId",
							course: "c-db",
							source: "rate_next",
						},
					}),
				],
			]),
		);
	});
});
