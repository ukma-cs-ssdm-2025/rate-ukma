import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Instructor, InstructorsListParams } from "@/lib/api/generated";
import { useInfiniteInstructors } from "./useInfiniteInstructors";

vi.mock("@/lib/api/generated", async () => {
	const actual = await vi.importActual("@/lib/api/generated");
	return {
		...actual,
		useInstructorsListInfinite: vi.fn(),
	};
});

const { useInstructorsListInfinite } = await import("@/lib/api/generated");
const mockedInfinite = vi.mocked(useInstructorsListInfinite);

interface MockPage {
	items: Instructor[];
	total: number;
	next_page: number | null;
}

function createMockInfiniteReturn(
	overrides: Partial<{
		pages: MockPage[];
		hasNextPage: boolean;
		isFetchingNextPage: boolean;
		isLoading: boolean;
	}> = {},
) {
	const pages = overrides.pages ?? [];
	return {
		data: pages.length > 0 ? { pages, pageParams: [] } : undefined,
		fetchNextPage: vi.fn(),
		hasNextPage: overrides.hasNextPage ?? false,
		isFetchingNextPage: overrides.isFetchingNextPage ?? false,
		isLoading: overrides.isLoading ?? false,
	} as unknown as ReturnType<typeof useInstructorsListInfinite>;
}

function createMockInstructor(overrides: Partial<Instructor> = {}): Instructor {
	return {
		id: "instructor-1",
		first_name: "Іван",
		last_name: "Іваненко",
		...overrides,
	};
}

function lastCallParams(): InstructorsListParams {
	const calls = mockedInfinite.mock.calls;
	return calls.at(-1)?.[0] as InstructorsListParams;
}

beforeEach(() => {
	vi.clearAllMocks();
	mockedInfinite.mockReturnValue(createMockInfiniteReturn());
});

describe("useInfiniteInstructors", () => {
	describe("Query Params", () => {
		it("should omit empty search, courseOfferingId, and specialityId", () => {
			renderHook(() => useInfiniteInstructors());

			expect(lastCallParams()).toEqual({ page_size: 20 });
		});

		it("should include provided filters with snake_case keys", () => {
			renderHook(() =>
				useInfiniteInstructors({
					search: "Іван",
					courseOfferingId: "offering-1",
					specialityId: "spec-1",
				}),
			);

			expect(lastCallParams()).toEqual({
				page_size: 20,
				search: "Іван",
				course_offering_id: "offering-1",
				speciality_id: "spec-1",
			});
		});

		it("should request only mentioned instructors when mentionedOnly is set", () => {
			renderHook(() => useInfiniteInstructors({ mentionedOnly: true }));

			expect(lastCallParams()).toEqual({
				page_size: 20,
				mentioned_only: true,
			});
		});
	});

	describe("Derived Output", () => {
		it("should return an empty list and undefined total when no data", () => {
			const { result } = renderHook(() => useInfiniteInstructors());

			expect(result.current.allInstructors).toEqual([]);
			expect(result.current.total).toBeUndefined();
		});

		it("should derive hasMore from hasNextPage", () => {
			mockedInfinite.mockReturnValue(
				createMockInfiniteReturn({
					pages: [{ items: [createMockInstructor()], total: 1, next_page: 2 }],
					hasNextPage: true,
				}),
			);

			const { result } = renderHook(() => useInfiniteInstructors());

			expect(result.current.hasMore).toBe(true);
		});

		it("should report hasMore as false when there is no next page", () => {
			mockedInfinite.mockReturnValue(
				createMockInfiniteReturn({
					pages: [
						{ items: [createMockInstructor()], total: 1, next_page: null },
					],
					hasNextPage: false,
				}),
			);

			const { result } = renderHook(() => useInfiniteInstructors());

			expect(result.current.hasMore).toBe(false);
		});
	});

	describe("Query Options", () => {
		it("should forward enabled=false to the query options", () => {
			renderHook(() => useInfiniteInstructors({ enabled: false }));

			const options = mockedInfinite.mock.calls.at(-1)?.[1];
			expect(options?.query?.enabled).toBe(false);
		});
	});
});
