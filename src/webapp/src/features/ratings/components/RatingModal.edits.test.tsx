import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";

import userEvent from "@testing-library/user-event";

import { testIds } from "@/lib/test-ids";
import { render, screen, waitFor, within } from "@/test-utils/render";
import { RatingModal } from "./RatingModal";

const { fetcherMock } = vi.hoisted(() => ({ fetcherMock: vi.fn() }));

vi.mock("@/lib/api/apiClient", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/lib/api/apiClient")>()),
	authorizedFetcher: fetcherMock,
}));

type ModalProps = ComponentProps<typeof RatingModal>;
type SavedRating = NonNullable<ModalProps["existingRating"]>;

const DEMCHENKO = {
	id: "11111111-1111-4111-8111-111111111111",
	first_name: "Олена",
	patronymic: "Петрівна",
	last_name: "Демченко",
};
const REMOVE_DEMCHENKO = "Видалити Демченко Олена Петрівна";

function savedRating(over: Partial<SavedRating> = {}): SavedRating {
	return {
		id: "22222222-2222-4222-8222-222222222222",
		difficulty: 3,
		usefulness: 4,
		comment: "Старий текст",
		instructor: "",
		instructors: [],
		is_anonymous: false,
		...over,
	};
}

function modal(over: Partial<ModalProps> = {}) {
	return (
		<RatingModal
			isOpen
			onClose={vi.fn()}
			courseId="33333333-3333-4333-8333-333333333333"
			offeringId="44444444-4444-4444-8444-444444444444"
			existingRating={savedRating()}
			{...over}
		/>
	);
}

const comment = () => screen.getByTestId(testIds.rating.commentTextarea);
const score = (label: string, value: number) =>
	within(screen.getByRole("radiogroup", { name: label })).getByRole("radio", {
		name: `${value} з 5`,
	});

async function editEveryField(user: ReturnType<typeof userEvent.setup>) {
	await user.clear(comment());
	await user.type(comment(), "Новий текст");
	await user.click(score("Складність", 5));
	await user.click(score("Корисність", 1));
	await user.click(
		await screen.findByRole("button", {
			name: "Додати: Демченко Олена Петрівна",
		}),
	);
	await user.click(screen.getByTestId(testIds.rating.anonymousCheckbox));
}

function expectEveryEditKept() {
	expect(comment()).toHaveValue("Новий текст");
	expect(score("Складність", 5)).toBeChecked();
	expect(score("Корисність", 1)).toBeChecked();
	expect(
		screen.getByRole("button", { name: REMOVE_DEMCHENKO }),
	).toBeInTheDocument();
	expect(screen.getByTestId(testIds.rating.anonymousCheckbox)).toBeChecked();
}

describe("RatingModal keeps what the student typed", () => {
	beforeEach(() => {
		fetcherMock.mockImplementation((config: { method?: string }) =>
			config.method?.toUpperCase() === "GET"
				? Promise.resolve({
						items: [
							{
								instructor: DEMCHENKO,
								ratings_count: 3,
								offering_ratings_count: 1,
								planned: false,
							},
						],
					})
				: Promise.reject(new Error("save failed")),
		);
	});

	afterEach(() => {
		vi.restoreAllMocks();
		fetcherMock.mockReset();
	});

	it("keeps every edit when the page renders again with the same rating", async () => {
		const user = userEvent.setup();
		const { rerender } = render(modal());
		await editEveryField(user);

		rerender(modal());

		expectEveryEditKept();
	});

	it("keeps every edit when the save fails", async () => {
		const user = userEvent.setup();
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const onClose = vi.fn();
		render(modal({ onClose }));
		await editEveryField(user);

		await user.click(screen.getByTestId(testIds.rating.submitButton));

		await waitFor(() =>
			expect(fetcherMock).toHaveBeenCalledWith(
				expect.objectContaining({
					method: "PATCH",
					data: expect.objectContaining({ comment: "Новий текст" }),
				}),
			),
		);
		await waitFor(() =>
			expect(screen.getByTestId(testIds.rating.submitButton)).toBeEnabled(),
		);
		expectEveryEditKept();
		expect(onClose).not.toHaveBeenCalled();
	});

	it("keeps every edit when a refetch brings a changed rating", async () => {
		const user = userEvent.setup();
		const { rerender } = render(modal());
		await editEveryField(user);

		rerender(
			modal({
				existingRating: savedRating({
					difficulty: 2,
					usefulness: 2,
					comment: "Текст з іншої вкладки",
				}),
			}),
		);

		expectEveryEditKept();
	});

	it("shows the newly saved text next to an edited score", async () => {
		const user = userEvent.setup();
		const { rerender } = render(modal());
		await user.click(score("Складність", 5));

		rerender(
			modal({
				existingRating: savedRating({ comment: "Текст з іншої вкладки" }),
			}),
		);

		expect(comment()).toHaveValue("Текст з іншої вкладки");
		expect(score("Складність", 5)).toBeChecked();
	});

	it("keeps a new review when a refetch finds a rating saved elsewhere", async () => {
		const user = userEvent.setup();
		const { rerender } = render(modal({ existingRating: null }));
		await editEveryField(user);

		rerender(modal());

		expectEveryEditKept();
	});
});

describe("RatingModal shows the right saved rating", () => {
	beforeEach(() => {
		fetcherMock.mockResolvedValue({ items: [] });
	});

	afterEach(() => {
		vi.restoreAllMocks();
		fetcherMock.mockReset();
	});

	it("drops the edits when it switches to another rating", async () => {
		const user = userEvent.setup();
		const { rerender } = render(modal());
		await user.type(comment(), " і чернетка");

		rerender(
			modal({
				existingRating: savedRating({
					id: "55555555-5555-4555-8555-555555555555",
					comment: "Інший відгук",
				}),
			}),
		);

		expect(comment()).toHaveValue("Інший відгук");
	});

	it("drops the draft when it switches to another course", async () => {
		const user = userEvent.setup();
		const { rerender } = render(modal({ existingRating: null }));
		await user.type(comment(), "Чернетка");

		rerender(
			modal({
				existingRating: null,
				courseId: "66666666-6666-4666-8666-666666666666",
			}),
		);

		expect(comment()).toHaveValue("");
	});

	it("drops cancelled edits when it reopens before the closing animation ends", async () => {
		const user = userEvent.setup();
		const readStyle = globalThis.getComputedStyle;
		vi.spyOn(globalThis, "getComputedStyle").mockImplementation(
			(element, pseudo) =>
				Object.defineProperty(readStyle(element, pseudo), "animationName", {
					configurable: true,
					get: () => element.getAttribute("data-state") ?? "none",
				}),
		);
		const { rerender } = render(modal());
		await user.type(comment(), " і чернетка");

		rerender(modal({ isOpen: false }));
		expect(comment()).toBeInTheDocument();
		rerender(modal());

		expect(comment()).toHaveValue("Старий текст");
	});

	it("fills in the saved rating when it reopens before the refetch lands", () => {
		const { rerender } = render(modal({ existingRating: null }));
		rerender(modal({ existingRating: null, isOpen: false }));
		rerender(modal({ existingRating: null }));
		expect(comment()).toHaveValue("");

		rerender(modal({ existingRating: savedRating({ comment: "Збережено" }) }));

		expect(comment()).toHaveValue("Збережено");
		expect(score("Складність", 3)).toBeChecked();
	});
});
