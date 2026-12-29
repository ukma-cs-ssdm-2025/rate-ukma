import type { ReactElement, ReactNode } from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, renderHook } from "@testing-library/react";
import type { RenderOptions } from "@testing-library/react";

import { AuthContext, AuthProvider } from "@/lib/auth/AuthContext";
import type { AuthContextValue } from "@/lib/auth/AuthContext";
import { FeatureFlagsContext } from "@/lib/feature-flags/FeatureFlagsContext";

export const signedInStudent: AuthContextValue = {
	status: "authenticated",
	user: { id: 1, firstName: "Тарас", lastName: "Коваль" },
	sessionExpired: false,
	isStudent: true,
	isSuperuser: false,
	speciality: null,
	loginWithMicrosoft: () => undefined,
	loginWithDjango: async () => undefined,
	logout: async () => undefined,
	checkAuth: () => undefined,
};

function Auth({
	value,
	children,
}: Readonly<{ value?: Partial<AuthContextValue>; children: ReactNode }>) {
	if (value === undefined) {
		return <AuthProvider>{children}</AuthProvider>;
	}
	return (
		<AuthContext.Provider value={{ ...signedInStudent, ...value }}>
			{children}
		</AuthContext.Provider>
	);
}

export function renderWithProviders(
	ui: ReactElement,
	options?: Readonly<
		RenderOptions & {
			queryClient?: QueryClient;
			flags?: Record<string, boolean>;
			flagsReady?: boolean;
			auth?: Partial<AuthContextValue>;
		}
	>,
) {
	const queryClient =
		options?.queryClient ??
		new QueryClient({
			defaultOptions: {
				queries: {
					gcTime: Number.POSITIVE_INFINITY,
				},
			},
		});

	function Wrapper({ children }: Readonly<{ children: ReactNode }>) {
		return (
			<QueryClientProvider client={queryClient}>
				<Auth value={options?.auth}>
					<FeatureFlagsContext.Provider
						value={{
							flags: options?.flags ?? {},
							isReady: options?.flagsReady ?? true,
						}}
					>
						{children}
					</FeatureFlagsContext.Provider>
				</Auth>
			</QueryClientProvider>
		);
	}

	return {
		...render(ui, { wrapper: Wrapper, ...options }),
		queryClient,
	};
}

export function renderHookWithProviders<Result, Props>(
	renderCallback: (initialProps: Props) => Result,
	options?: Readonly<{
		queryClient?: QueryClient;
		initialProps?: Props;
	}>,
) {
	const queryClient =
		options?.queryClient ??
		new QueryClient({
			defaultOptions: {
				queries: {
					gcTime: Number.POSITIVE_INFINITY,
				},
			},
		});

	function Wrapper({ children }: Readonly<{ children: ReactNode }>) {
		return (
			<QueryClientProvider client={queryClient}>
				<AuthProvider>
					<FeatureFlagsContext.Provider value={{ flags: {}, isReady: true }}>
						{children}
					</FeatureFlagsContext.Provider>
				</AuthProvider>
			</QueryClientProvider>
		);
	}

	return {
		...renderHook(renderCallback, {
			wrapper: Wrapper,
			initialProps: options?.initialProps,
		}),
		queryClient,
	};
}

// oxlint-disable-next-line import/export -- the custom render below replaces RTL's, as Testing Library's setup guide does
export * from "@testing-library/react";
export { renderWithProviders as render };
