import { act, renderHook, waitFor } from "@testing-library/react";
import type { AxiosRequestConfig } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { NotificationGroup } from "@/lib/api/generated";
import { fakeApi } from "@/test-utils/api";
import { hookWrapper } from "@/test-utils/app";
import {
	useMarkAllRead,
	useMarkGroupRead,
	useNotifications,
	useUnreadCount,
} from "./useNotifications";

const { fetcherMock } = vi.hoisted(() => ({ fetcherMock: vi.fn() }));

vi.mock("@/lib/api/apiClient", async () => ({
	...(await vi.importActual("@/lib/api/apiClient")),
	authorizedFetcher: fetcherMock,
}));

const LIST_URL = "GET /api/v1/notifications/";
const UNREAD_URL = "GET /api/v1/notifications/unread-count/";

function notification(index: number, isUnread = true): NotificationGroup {
	return {
		group_key: `group-${index}`,
		event_type: "RATING_UPVOTED",
		latest_notification_id: `notification-${index}`,
		source_object_id: `rating-${index}`,
		count: 1,
		latest_created_at: "2026-11-02T10:00:00Z",
		is_unread: isUnread,
		message: `Вашу оцінку вподобали (${index})`,
		rating_id: `rating-${index}`,
		course_id: null,
	};
}

function inbox(total: number, isUnread = true) {
	return Array.from({ length: total }, (_, index) =>
		notification(index, isUnread),
	);
}

function serveInbox(all: () => NotificationGroup[]) {
	return (config: AxiosRequestConfig) => {
		const { limit, offset } = config.params as {
			limit: number;
			offset: number;
		};
		return all().slice(offset, offset + limit);
	};
}

function messages(list: readonly NotificationGroup[]) {
	return list.map((item) => item.message);
}

beforeEach(() => {
	fetcherMock.mockReset();
});

describe("useNotifications", () => {
	it("is empty and has nothing more to load for an empty inbox", async () => {
		// Arrange
		fetcherMock.mockImplementation(fakeApi({ [LIST_URL]: [] }));

		// Act
		const { result } = renderHook(() => useNotifications(), hookWrapper());

		// Assert
		await waitFor(() => expect(result.current.isLoading).toBe(false));
		expect(result.current.notifications).toEqual([]);
		expect(result.current.hasMore).toBe(false);
		expect(result.current.isError).toBe(false);
	});

	it("reports a failed first page", async () => {
		// Arrange
		fetcherMock.mockImplementation(fakeApi({}));

		// Act
		const { result } = renderHook(() => useNotifications(), hookWrapper());

		// Assert
		await waitFor(() => expect(result.current.isError).toBe(true));
		expect(result.current.notifications).toEqual([]);
	});

	it("offers more only when the first page came back full", async () => {
		// Arrange
		fetcherMock.mockImplementation(
			fakeApi({ [LIST_URL]: serveInbox(() => inbox(19)) }),
		);

		// Act
		const { result } = renderHook(() => useNotifications(), hookWrapper());

		// Assert
		await waitFor(() => expect(result.current.notifications).toHaveLength(19));
		expect(result.current.hasMore).toBe(false);
	});

	it("appends the next pages until the inbox runs out", async () => {
		// Arrange
		fetcherMock.mockImplementation(
			fakeApi({ [LIST_URL]: serveInbox(() => inbox(45)) }),
		);
		const { result } = renderHook(() => useNotifications(), hookWrapper());
		await waitFor(() => expect(result.current.notifications).toHaveLength(20));
		expect(result.current.hasMore).toBe(true);

		// Act
		await act(() => result.current.loadMore());
		await act(() => result.current.loadMore());

		// Assert
		expect(messages(result.current.notifications)).toEqual(messages(inbox(45)));
		expect(result.current.hasMore).toBe(false);
		expect(result.current.isLoadingMore).toBe(false);
	});

	it("keeps what it has when loading more fails, and can try again", async () => {
		// Arrange
		let failNext = true;
		fetcherMock.mockImplementation(
			fakeApi({
				[LIST_URL]: (config: AxiosRequestConfig) => {
					const { offset } = config.params as { offset: number };
					if (offset > 0 && failNext) {
						failNext = false;
						throw new Error("Network Error");
					}
					return serveInbox(() => inbox(30))(config);
				},
			}),
		);
		const { result } = renderHook(() => useNotifications(), hookWrapper());
		await waitFor(() => expect(result.current.notifications).toHaveLength(20));

		// Act
		await act(async () => {
			await expect(result.current.loadMore()).rejects.toThrow("Network Error");
		});

		// Assert
		expect(result.current.notifications).toHaveLength(20);
		expect(result.current.isLoadingMore).toBe(false);
		await act(() => result.current.loadMore());
		expect(result.current.notifications).toHaveLength(30);
	});

	it("starts over from the first page on reset", async () => {
		// Arrange
		let all = inbox(30);
		fetcherMock.mockImplementation(
			fakeApi({ [LIST_URL]: serveInbox(() => all) }),
		);
		const { result } = renderHook(() => useNotifications(), hookWrapper());
		await waitFor(() => expect(result.current.notifications).toHaveLength(20));
		await act(() => result.current.loadMore());
		all = inbox(30, false);

		// Act
		act(() => result.current.resetPagination());

		// Assert
		await waitFor(() =>
			expect(result.current.notifications.every((n) => !n.is_unread)).toBe(
				true,
			),
		);
		expect(result.current.notifications).toHaveLength(20);
		expect(result.current.hasMore).toBe(true);
	});
});

describe("useUnreadCount", () => {
	it("returns the server's count for a signed-in user", async () => {
		// Arrange
		fetcherMock.mockImplementation(fakeApi({ [UNREAD_URL]: { count: 4 } }));

		// Act
		const { result } = renderHook(() => useUnreadCount(), hookWrapper());

		// Assert
		await waitFor(() => expect(result.current.data).toEqual({ count: 4 }));
	});

	it("does not ask while signed out", async () => {
		// Arrange
		fetcherMock.mockImplementation(fakeApi({ [UNREAD_URL]: { count: 4 } }));

		// Act
		const { result } = renderHook(
			() => useUnreadCount(),
			hookWrapper({ status: "unauthenticated", user: null }),
		);

		// Assert
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(result.current.data).toBeUndefined();
		expect(fetcherMock).not.toHaveBeenCalled();
	});
});

describe("marking notifications read", () => {
	function serveReadableInbox() {
		const unread = new Set(inbox(3).map((n) => n.group_key));
		fetcherMock.mockImplementation(
			fakeApi({
				[LIST_URL]: () =>
					inbox(3).map((n) => ({ ...n, is_unread: unread.has(n.group_key) })),
				[UNREAD_URL]: () => ({ count: unread.size }),
				"POST /api/v1/notifications/mark-read/": () => {
					unread.clear();
				},
				"POST /api/v1/notifications/mark-group-read/": (
					config: AxiosRequestConfig,
				) => {
					unread.delete((config.data as { group_key: string }).group_key);
				},
			}),
		);
	}

	function renderInbox() {
		return renderHook(
			() => ({
				list: useNotifications(),
				unread: useUnreadCount(),
				all: useMarkAllRead(),
				group: useMarkGroupRead(),
			}),
			hookWrapper(),
		);
	}

	it("marks everything read and refreshes the list and the badge", async () => {
		// Arrange
		serveReadableInbox();
		const { result } = renderInbox();
		await waitFor(() => expect(result.current.unread.data?.count).toBe(3));

		// Act
		await act(() => result.current.all.markAllRead());

		// Assert
		await waitFor(() => expect(result.current.unread.data?.count).toBe(0));
		await waitFor(() =>
			expect(result.current.list.notifications.some((n) => n.is_unread)).toBe(
				false,
			),
		);
	});

	it("marks one group read and leaves the others unread", async () => {
		// Arrange
		serveReadableInbox();
		const { result } = renderInbox();
		await waitFor(() => expect(result.current.unread.data?.count).toBe(3));

		// Act
		act(() => result.current.group.markGroupRead("group-1"));

		// Assert
		await waitFor(() => expect(result.current.unread.data?.count).toBe(2));
		await waitFor(() =>
			expect(result.current.list.notifications.map((n) => n.is_unread)).toEqual(
				[true, false, true],
			),
		);
	});
});
