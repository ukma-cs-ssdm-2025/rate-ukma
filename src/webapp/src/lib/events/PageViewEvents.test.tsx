import { act, render } from "@testing-library/react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AuthContextValue, AuthStatus } from "@/lib/auth/AuthContext";
import { AuthContext } from "@/lib/auth/AuthContext";
import { PageViewEvents } from "./PageViewEvents";
import { eventsCreate } from "@/lib/api/generated";

const authAs = (status: AuthStatus): AuthContextValue => ({
	status,
	user: null,
	sessionExpired: false,
	isStudent: true,
	isSuperuser: false,
	speciality: null,
	loginWithMicrosoft: vi.fn(),
	loginWithDjango: vi.fn(),
	logout: vi.fn(),
	checkAuth: vi.fn(),
});

const createTestRouter = (path: string) => {
	const rootRoute = createRootRoute({
		component: () => (
			<>
				<PageViewEvents />
				<Outlet />
			</>
		),
	});
	const routeTree = rootRoute.addChildren([
		createRoute({ getParentRoute: () => rootRoute, path: "/" }),
		createRoute({ getParentRoute: () => rootRoute, path: "/explore" }),
		createRoute({
			getParentRoute: () => rootRoute,
			path: "/courses/$courseId",
		}),
	]);
	return createRouter({
		routeTree,
		history: createMemoryHistory({ initialEntries: [path] }),
	});
};

type TestRouter = ReturnType<typeof createTestRouter>;

const app = (router: TestRouter, status: AuthStatus) => (
	<AuthContext.Provider value={authAs(status)}>
		<RouterProvider router={router} />
	</AuthContext.Provider>
);

const renderAt = async (path: string, status: AuthStatus = "authenticated") => {
	const router = createTestRouter(path);
	const view = render(app(router, status));
	await act(() => router.load());
	return { router, view };
};

vi.mock("@/lib/api/generated", async () => ({
	...(await vi.importActual("@/lib/api/generated")),
	eventsCreate: vi.fn().mockResolvedValue(undefined),
}));

describe("PageViewEvents", () => {
	beforeEach(() => {
		vi.mocked(eventsCreate).mockClear();
	});

	it("sends the course page pattern with the course id", async () => {
		// Arrange & Act
		await renderAt("/courses/course-1");

		// Assert
		expect(eventsCreate).toHaveBeenCalledOnce();
		expect(eventsCreate).toHaveBeenCalledWith({
			name: "page_view",
			page: "/courses/$courseId",
			course: "course-1",
		});
	});

	it("waits for sign-in before sending", async () => {
		// Arrange
		const { router, view } = await renderAt("/explore", "loading");
		expect(eventsCreate).not.toHaveBeenCalled();

		// Act
		view.rerender(app(router, "authenticated"));

		// Assert
		expect(eventsCreate).toHaveBeenCalledOnce();
		expect(eventsCreate).toHaveBeenCalledWith({
			name: "page_view",
			page: "/explore",
			course: undefined,
		});
	});

	it("does not repeat the view when the session is checked again", async () => {
		// Arrange
		const { router, view } = await renderAt("/explore");

		// Act
		view.rerender(app(router, "loading"));
		view.rerender(app(router, "authenticated"));

		// Assert
		expect(eventsCreate).toHaveBeenCalledOnce();
	});

	it("sends nothing for an unknown path", async () => {
		// Arrange & Act
		await renderAt("/no-such-page");

		// Assert
		expect(eventsCreate).not.toHaveBeenCalled();
	});

	it("sends nothing for a signed-out visitor", async () => {
		// Arrange & Act
		await renderAt("/explore", "unauthenticated");

		// Assert
		expect(eventsCreate).not.toHaveBeenCalled();
	});
});
