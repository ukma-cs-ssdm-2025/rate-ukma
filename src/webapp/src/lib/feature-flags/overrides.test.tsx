import { act, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { withAuth } from "@/lib/auth/withAuth";
import { fakeApi } from "@/test-utils/api";
import {
	FLAGS_URL,
	flags,
	renderInApp,
	SESSION_URL,
	signedIn,
} from "@/test-utils/app";
import {
	clearFeatureFlagOverride,
	clearFeatureFlagOverrides,
	readFeatureFlagOverrides,
	setFeatureFlagOverride,
} from "./overrides";
import { useFeatureFlagState } from "./useFeatureFlag";

const { fetcherMock } = vi.hoisted(() => ({ fetcherMock: vi.fn() }));

vi.mock("@/lib/api/apiClient", async () => ({
	...(await vi.importActual("@/lib/api/apiClient")),
	authorizedFetcher: fetcherMock,
}));

const STORAGE_KEY = "ff:overrides";

const PlanEntry = withAuth(function PlanEntry() {
	const { enabled, isReady } = useFeatureFlagState("fe_personal_plan");
	if (!isReady) {
		return <p>Прапорці завантажуються</p>;
	}
	return <p>{enabled ? "ІНП увімкнено" : "ІНП вимкнено"}</p>;
});

async function renderPlanEntry(serverValue: boolean) {
	fetcherMock.mockImplementation(
		fakeApi({
			[SESSION_URL]: signedIn(),
			[FLAGS_URL]: flags({ fe_personal_plan: serverValue }),
		}),
	);
	renderInApp(<PlanEntry />, { path: "/plan" });
	await screen.findByText(/ІНП (увімкнено|вимкнено)/);
}

beforeEach(() => {
	fetcherMock.mockReset();
});

describe("feature flag overrides", () => {
	it("lets a stored override beat the server value", async () => {
		// Arrange
		localStorage.setItem(
			STORAGE_KEY,
			JSON.stringify({ fe_personal_plan: true }),
		);

		// Act
		await renderPlanEntry(false);

		// Assert
		expect(screen.getByText("ІНП увімкнено")).toBeInTheDocument();
	});

	it("applies an override set from the console without a reload", async () => {
		// Arrange
		await renderPlanEntry(false);

		// Act
		act(() => setFeatureFlagOverride("fe_personal_plan", true));

		// Assert
		expect(screen.getByText("ІНП увімкнено")).toBeInTheDocument();
	});

	it("goes back to the server value when the override is cleared", async () => {
		// Arrange
		localStorage.setItem(
			STORAGE_KEY,
			JSON.stringify({ fe_personal_plan: false, fe_rate_flow: true }),
		);
		await renderPlanEntry(true);
		expect(screen.getByText("ІНП вимкнено")).toBeInTheDocument();

		// Act
		act(() => clearFeatureFlagOverride("fe_personal_plan"));

		// Assert
		expect(screen.getByText("ІНП увімкнено")).toBeInTheDocument();
		expect(readFeatureFlagOverrides()).toEqual({ fe_rate_flow: true });
	});

	it("follows an override changed in another tab", async () => {
		// Arrange
		await renderPlanEntry(false);
		localStorage.setItem(
			STORAGE_KEY,
			JSON.stringify({ fe_personal_plan: true }),
		);

		// Act
		act(() => {
			globalThis.dispatchEvent(
				new StorageEvent("storage", { key: STORAGE_KEY }),
			);
		});

		// Assert
		expect(screen.getByText("ІНП увімкнено")).toBeInTheDocument();
	});
});

describe("readFeatureFlagOverrides", () => {
	it.each([
		{ name: "nothing stored", stored: null, expected: {} },
		{ name: "broken JSON", stored: "{not json", expected: {} },
		{ name: "a JSON string", stored: '"on"', expected: {} },
		{
			name: "non-boolean values",
			stored: JSON.stringify({ fe_rate_flow: "yes", fe_ukma_data: false }),
			expected: { fe_ukma_data: false },
		},
	])("keeps only boolean overrides from $name", ({ stored, expected }) => {
		// Arrange
		if (stored !== null) {
			localStorage.setItem(STORAGE_KEY, stored);
		}

		// Act & Assert
		expect(readFeatureFlagOverrides()).toEqual(expected);
	});

	it("is empty after every override is cleared", () => {
		// Arrange
		setFeatureFlagOverride("fe_rate_flow", true);

		// Act
		clearFeatureFlagOverrides();

		// Assert
		expect(readFeatureFlagOverrides()).toEqual({});
	});
});
