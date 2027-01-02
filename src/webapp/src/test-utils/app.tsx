import type { ReactElement, ReactNode } from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
	useLocation,
} from "@tanstack/react-router";

import { ThemeProvider } from "@/components/ThemeProvider";
import { Toaster } from "@/components/ui/Toaster";
import { AuthContext, AuthProvider } from "@/lib/auth/AuthContext";
import type { AuthContextValue } from "@/lib/auth/AuthContext";
import { FeatureFlagsProvider } from "@/lib/feature-flags/FeatureFlagsContext";

import type {
	PublicFeatureFlags,
	Session,
	SessionUser,
} from "@/lib/api/generated";
import { routeTree } from "@/routeTree.gen";

export const SESSION_URL = "GET /api/v1/auth/session/";
export const FLAGS_URL = "GET /api/v1/flags/";

export const testStudent: SessionUser = {
	id: 7,
	email: "test.student@example.com",
	first_name: "Тарас",
	last_name: "Коваль",
	avatar_url: null,
};

export function signedIn(overrides?: Partial<Session>): Session {
	return {
		is_authenticated: true,
		user: testStudent,
		is_student: true,
		is_superuser: false,
		speciality: null,
		...overrides,
	};
}

export const signedOut: Session = {
	is_authenticated: false,
	user: null,
	is_student: false,
	is_superuser: false,
	speciality: null,
};

export function flags(overrides?: Partial<PublicFeatureFlags>): {
	flags: PublicFeatureFlags;
} {
	return {
		flags: {
			fe_rate_flow: false,
			fe_ukma_data: false,
			fe_course_instructors: false,
			fe_personal_plan: false,
			...overrides,
		},
	};
}

export function createTestQueryClient() {
	return new QueryClient({
		defaultOptions: {
			queries: { retry: false, gcTime: Number.POSITIVE_INFINITY },
			mutations: { retry: false },
		},
	});
}

function OtherPage() {
	const pathname = useLocation({ select: (location) => location.pathname });
	return <p>{`Сторінка ${pathname}`}</p>;
}

export function renderInApp(
	ui: ReactElement,
	{ path = "/" }: Readonly<{ path?: string }> = {},
) {
	const queryClient = createTestQueryClient();
	const rootRoute = createRootRoute({
		component: () => (
			<AuthProvider>
				<FeatureFlagsProvider>
					<ThemeProvider>
						<Outlet />
						<Toaster />
					</ThemeProvider>
				</FeatureFlagsProvider>
			</AuthProvider>
		),
	});
	const pathname = path.split("?")[0];
	const routeTree = rootRoute.addChildren([
		createRoute({
			getParentRoute: () => rootRoute,
			path: pathname,
			component: () => ui,
		}),
		createRoute({
			getParentRoute: () => rootRoute,
			path: "$",
			component: OtherPage,
		}),
	]);
	const router = createRouter({
		routeTree,
		history: createMemoryHistory({ initialEntries: [path] }),
	});
	const view = render(
		<QueryClientProvider client={queryClient}>
			<RouterProvider router={router} />
		</QueryClientProvider>,
	);
	return { ...view, router, queryClient };
}

export function renderApp(path: string) {
	const queryClient = createTestQueryClient();
	const router = createRouter({
		routeTree,
		context: { queryClient },
		history: createMemoryHistory({ initialEntries: [path] }),
	});
	const view = render(
		<QueryClientProvider client={queryClient}>
			<RouterProvider router={router} />
		</QueryClientProvider>,
	);
	return { ...view, router, queryClient };
}

export const signedInStudent: AuthContextValue = {
	status: "authenticated",
	user: { id: 7, firstName: "Тарас", lastName: "Коваль" },
	sessionExpired: false,
	isStudent: true,
	isSuperuser: false,
	speciality: null,
	loginWithMicrosoft: () => undefined,
	loginWithDjango: async () => undefined,
	logout: async () => undefined,
	checkAuth: () => undefined,
};

export function hookWrapper(auth?: Partial<AuthContextValue>) {
	const queryClient = createTestQueryClient();
	function Wrapper({ children }: Readonly<{ children: ReactNode }>) {
		return (
			<QueryClientProvider client={queryClient}>
				<AuthContext.Provider value={{ ...signedInStudent, ...auth }}>
					{children}
				</AuthContext.Provider>
			</QueryClientProvider>
		);
	}
	return { wrapper: Wrapper, queryClient };
}
