import { useState } from "react";

import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { FallbackProps } from "react-error-boundary";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeApi } from "@/test-utils/api";
import {
	FLAGS_URL,
	flags,
	renderInApp,
	SESSION_URL,
	signedOut,
} from "@/test-utils/app";
import { ErrorBoundary } from "./ErrorBoundary";

const { fetcherMock } = vi.hoisted(() => ({ fetcherMock: vi.fn() }));

vi.mock("@/lib/api/apiClient", async () => ({
	...(await vi.importActual("@/lib/api/apiClient")),
	authorizedFetcher: fetcherMock,
}));

const crash = { next: true };

function CourseCard() {
	if (crash.next) {
		throw new Error("Невідомий формат курсу");
	}
	return <p>Картка курсу</p>;
}

function Page(
	props: Readonly<{
		fallback?: React.ComponentType<FallbackProps>;
		onError?: (error: Error) => void;
	}>,
) {
	return (
		<ErrorBoundary {...props}>
			<CourseCard />
		</ErrorBoundary>
	);
}

beforeEach(() => {
	crash.next = true;
	fetcherMock.mockImplementation(
		fakeApi({ [SESSION_URL]: signedOut, [FLAGS_URL]: flags() }),
	);
	vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("ErrorBoundary", () => {
	it("replaces a crashed page with an apology and reports the error", async () => {
		// Arrange
		const onError = vi.fn();

		// Act
		renderInApp(<Page onError={onError} />, { path: "/courses" });

		// Assert
		expect(
			await screen.findByRole("heading", { name: "Щось пішло не так" }),
		).toBeInTheDocument();
		expect(onError).toHaveBeenCalledWith(
			expect.objectContaining({ message: "Невідомий формат курсу" }),
			expect.objectContaining({ componentStack: expect.any(String) }),
		);
	});

	it("renders the page again on retry", async () => {
		// Arrange
		const user = userEvent.setup();
		renderInApp(<Page />, { path: "/courses" });
		await screen.findByRole("heading", { name: "Щось пішло не так" });
		crash.next = false;

		// Act
		await user.click(screen.getByRole("button", { name: "Спробувати знову" }));

		// Assert
		expect(screen.getByText("Картка курсу")).toBeInTheDocument();
	});

	it("takes the user home", async () => {
		// Arrange
		const user = userEvent.setup();
		const { router } = renderInApp(<Page />, { path: "/courses" });
		await screen.findByRole("heading", { name: "Щось пішло не так" });

		// Act
		await user.click(screen.getByRole("button", { name: "На головну" }));

		// Assert
		await waitFor(() => expect(router.state.location.pathname).toBe("/"));
	});

	it("uses a custom fallback when given one", async () => {
		// Arrange
		function Fallback({ error }: FallbackProps) {
			const [message] = useState(
				error instanceof Error ? error.message : "невідомо",
			);
			return <p>{`Помилка: ${message}`}</p>;
		}

		// Act
		renderInApp(<Page fallback={Fallback} />, { path: "/courses" });

		// Assert
		expect(
			await screen.findByText("Помилка: Невідомий формат курсу"),
		).toBeInTheDocument();
	});
});
