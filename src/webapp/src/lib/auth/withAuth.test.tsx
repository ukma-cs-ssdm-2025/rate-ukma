import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FakeApiError, fakeApi, never } from "@/test-utils/api";
import {
	FLAGS_URL,
	flags,
	renderInApp,
	SESSION_URL,
	signedIn,
	signedOut,
} from "@/test-utils/app";
import { notifySessionExpired } from "./sessionExpiry";
import { useAuth } from "./useAuth";
import { withAuth } from "./withAuth";

const { fetcherMock } = vi.hoisted(() => ({ fetcherMock: vi.fn() }));

vi.mock("@/lib/api/apiClient", async () => ({
	...(await vi.importActual("@/lib/api/apiClient")),
	authorizedFetcher: fetcherMock,
}));

function serveSession(session: () => unknown) {
	fetcherMock.mockImplementation(
		fakeApi({ [SESSION_URL]: session, [FLAGS_URL]: flags() }),
	);
}

function Account() {
	const { user, isStudent, isSuperuser, speciality } = useAuth();
	return (
		<dl>
			<dt>Ім'я</dt>
			<dd>{`${user?.firstName} ${user?.lastName}`}</dd>
			<dt>Пошта</dt>
			<dd>{user?.email}</dd>
			<dt>Роль</dt>
			<dd>{`${isStudent ? "студент" : "не студент"}, ${isSuperuser ? "адмін" : "не адмін"}`}</dd>
			<dt>Спеціальність</dt>
			<dd>{speciality?.name ?? "немає"}</dd>
		</dl>
	);
}

const ProtectedAccount = withAuth(Account);

beforeEach(() => {
	fetcherMock.mockReset();
	globalThis.history.replaceState(null, "", "/");
	vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("withAuth", () => {
	it("shows a spinner with its text while the session is checked", async () => {
		// Arrange
		serveSession(never);
		const Page = withAuth(Account, { loadingText: "Зачекайте" });

		// Act
		renderInApp(<Page />, { path: "/account" });

		// Assert
		expect(await screen.findByText("Зачекайте")).toBeInTheDocument();
		expect(screen.queryByText("Пошта")).toBeNull();
	});

	it("renders the page with the signed-in account", async () => {
		// Arrange
		serveSession(() =>
			signedIn({
				speciality: {
					id: "spec-1",
					name: "Інженерія програмного забезпечення",
				},
			}),
		);

		// Act
		renderInApp(<ProtectedAccount />, { path: "/account" });

		// Assert
		expect(await screen.findByText("Тарас Коваль")).toBeInTheDocument();
		expect(screen.getByText("test.student@example.com")).toBeInTheDocument();
		expect(screen.getByText("студент, не адмін")).toBeInTheDocument();
		expect(
			screen.getByText("Інженерія програмного забезпечення"),
		).toBeInTheDocument();
	});

	it.each([
		{ name: "a signed-out session", session: () => signedOut },
		{
			name: "a 401 from the session endpoint",
			session: () => {
				throw new FakeApiError(401, "Unauthorized");
			},
		},
	])(
		"sends $name to the login page and remembers where it was going",
		async ({ session }) => {
			// Arrange
			serveSession(session);
			globalThis.history.replaceState(null, "", "/account?tab=ratings");

			// Act
			const { router } = renderInApp(<ProtectedAccount />, {
				path: "/account?tab=ratings",
			});

			// Assert
			await waitFor(() =>
				expect(router.state.location.pathname).toBe("/login"),
			);
			expect(router.state.location.search).toEqual({
				redirect: "/account?tab=ratings",
			});
			expect(router.history.length).toBe(1);
			expect(screen.queryByText("Пошта")).toBeNull();
		},
	);

	it("redirects to a custom page when given one", async () => {
		// Arrange
		serveSession(() => signedOut);
		const Page = withAuth(Account, { redirectTo: "/welcome" });

		// Act
		const { router } = renderInApp(<Page />, { path: "/account" });

		// Assert
		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/welcome"),
		);
	});

	it("tells the user the session expired and sends them to log in again", async () => {
		// Arrange
		let session: () => unknown = () => signedIn();
		serveSession(() => session());
		const { router } = renderInApp(<ProtectedAccount />, {
			path: "/account",
		});
		await screen.findByText("Тарас Коваль");
		session = () => {
			throw new FakeApiError(401, "Unauthorized");
		};

		// Act
		act(() => notifySessionExpired());

		// Assert
		expect(
			await screen.findByText("Час сесії закінчився, перезайдіть, будь ласка"),
		).toBeInTheDocument();
		await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
	});

	it("does not mention an expired session to a visitor who never signed in", async () => {
		// Arrange
		serveSession(() => signedOut);

		// Act
		const { router } = renderInApp(<ProtectedAccount />, {
			path: "/account",
		});

		// Assert
		await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
		expect(
			screen.queryByText("Час сесії закінчився, перезайдіть, будь ласка"),
		).toBeNull();
	});
});

describe("useAuth", () => {
	it("fails loudly outside the auth provider", () => {
		// Arrange
		function Orphan() {
			useAuth();
			return null;
		}

		// Act & Assert
		expect(() => render(<Orphan />)).toThrow(
			"useAuth must be used within an AuthProvider",
		);
	});
});
