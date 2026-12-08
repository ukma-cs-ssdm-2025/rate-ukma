import type { PropsWithChildren } from "react";

import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AuthContext } from "@/lib/auth/AuthContext";
import type { AuthContextValue } from "@/lib/auth/AuthContext";
import { signedInStudent } from "@/test-utils/render";
import { FeatureFlagsProvider } from "./FeatureFlagsContext";
import {
	useFeatureFlag,
	useFeatureFlags,
	useFeatureFlagState,
} from "./useFeatureFlag";
import type { FeatureFlagName } from "./useFeatureFlag";

const FLAGS_QUERY_KEY = ["/api/v1/flags/"];
const mockUseFlagsList = vi.fn();
const FE_EXAMPLE: FeatureFlagName = "fe_rate_flow";

const authState: { current: Pick<AuthContextValue, "status" | "user"> } = {
	current: { status: "unauthenticated", user: null },
};

vi.mock("../api/generated", () => ({
	useFlagsList: (...args: unknown[]) => mockUseFlagsList(...args),
	getFlagsListQueryKey: () => [...FLAGS_QUERY_KEY],
}));

function wrapper({ children }: PropsWithChildren) {
	return (
		<AuthContext.Provider value={{ ...signedInStudent, ...authState.current }}>
			<FeatureFlagsProvider>{children}</FeatureFlagsProvider>
		</AuthContext.Provider>
	);
}

function lastQueryKey() {
	const lastCall = mockUseFlagsList.mock.calls.at(-1)?.[0];
	return lastCall?.query?.queryKey;
}

describe("feature flags", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		authState.current = { status: "unauthenticated", user: null };
		mockUseFlagsList.mockReturnValue({
			data: { flags: { [FE_EXAMPLE]: true } },
			isSuccess: true,
			isError: false,
		});
	});

	it("returns true for an enabled flag", () => {
		const { result } = renderHook(() => useFeatureFlag(FE_EXAMPLE), {
			wrapper,
		});
		expect(result.current).toBe(true);
	});

	it("separates an unresolved flag from an off one", () => {
		mockUseFlagsList.mockReturnValue({
			data: undefined,
			isSuccess: false,
			isError: false,
		});
		const { result } = renderHook(() => useFeatureFlagState(FE_EXAMPLE), {
			wrapper,
		});
		expect(result.current).toEqual({ enabled: false, isReady: false });
	});

	it("is not ready and exposes no flags before the query resolves", () => {
		mockUseFlagsList.mockReturnValue({
			data: undefined,
			isSuccess: false,
			isError: false,
		});
		const { result } = renderHook(() => useFeatureFlags(), { wrapper });
		expect(result.current.isReady).toBe(false);
		expect(result.current.flags).toEqual({});
	});

	it("is ready with default-off flags after a failed fetch", () => {
		mockUseFlagsList.mockReturnValue({
			data: undefined,
			isSuccess: false,
			isError: true,
		});
		const { result } = renderHook(() => useFeatureFlags(), { wrapper });
		expect(result.current.isReady).toBe(true);
		expect(result.current.flags).toEqual({});
	});

	it("keys the flags query by auth identity", () => {
		const { rerender } = renderHook(() => useFeatureFlags(), { wrapper });
		const anonKey = lastQueryKey();
		expect(anonKey).toEqual([...FLAGS_QUERY_KEY, "unauthenticated", null]);

		authState.current = { status: "authenticated", user: { id: 1 } };
		rerender();
		expect(lastQueryKey()).toEqual([...FLAGS_QUERY_KEY, "authenticated", 1]);
	});

	it("waits for the session before requesting flags", () => {
		authState.current = { status: "loading", user: null };
		const { rerender } = renderHook(() => useFeatureFlags(), { wrapper });
		expect(mockUseFlagsList.mock.calls.at(-1)?.[0]?.query?.enabled).toBe(false);

		authState.current = { status: "authenticated", user: { id: 1 } };
		rerender();
		expect(mockUseFlagsList.mock.calls.at(-1)?.[0]?.query?.enabled).toBe(true);
	});

	it("throws when used outside the provider", () => {
		expect(() => renderHook(() => useFeatureFlag(FE_EXAMPLE))).toThrow(
			/within a FeatureFlagsProvider/,
		);
	});
});
