import { screen, waitFor } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getNotificationsUnreadCountRetrieveQueryKey } from "@/lib/api/generated";
import { testIds } from "@/lib/test-ids";
import { fakeApi } from "@/test-utils/api";
import { renderWithProviders } from "@/test-utils/render";
import { NotificationBell } from "./NotificationBell";

const { fetcherMock } = vi.hoisted(() => ({ fetcherMock: vi.fn() }));

vi.mock("@/lib/api/apiClient", async () => ({
	...(await vi.importActual("@/lib/api/apiClient")),
	authorizedFetcher: fetcherMock,
}));

vi.mock("@tanstack/react-router", async () => {
	const actual = await vi.importActual("@tanstack/react-router");
	return {
		...actual,
		Link: ({
			children,
			className,
			onClick,
		}: {
			to: string;
			params?: Record<string, string>;
			children: React.ReactNode;
			className?: string;
			onClick?: () => void;
		}) => (
			<button type="button" className={className} onClick={onClick}>
				{children}
			</button>
		),
	};
});

type Notification = {
	group_key: string;
	event_type: string;
	message: string;
	is_unread: boolean;
};

function serve({
	unreadCount = 0,
	notifications = [],
}: {
	unreadCount?: number;
	notifications?: Notification[];
} = {}) {
	let count = unreadCount;
	fetcherMock.mockImplementation(
		fakeApi({
			"GET /api/v1/notifications/unread-count/": () => ({ count }),
			"GET /api/v1/notifications/": notifications,
			"POST /api/v1/notifications/mark-read/": () => {
				count = 0;
				return {};
			},
		}),
	);
}

function renderBell() {
	return renderWithProviders(<NotificationBell />, { auth: {} });
}

describe("NotificationBell", () => {
	beforeEach(() => {
		fetcherMock.mockReset();
		serve();
	});

	it("should not show badge when unread count is 0", () => {
		serve({ unreadCount: 0 });
		const queryClient = new QueryClient();
		queryClient.setQueryData(getNotificationsUnreadCountRetrieveQueryKey(), {
			count: 0,
		});
		renderWithProviders(<NotificationBell />, { auth: {}, queryClient });

		const button = screen.getByTestId(testIds.notifications.bellTrigger);
		expect(button.querySelector("span")).not.toBeInTheDocument();
	});

	it("should show badge with unread count", async () => {
		serve({ unreadCount: 5 });
		renderBell();

		expect(await screen.findByText("5")).toBeInTheDocument();
	});

	it("should show 99+ for large unread counts", async () => {
		serve({ unreadCount: 150 });
		renderBell();

		expect(await screen.findByText("99+")).toBeInTheDocument();
	});

	it("should include unread count in aria-label", async () => {
		serve({ unreadCount: 3 });
		renderBell();

		expect(
			await screen.findByLabelText("Сповіщення (3 непрочитаних)"),
		).toBeInTheDocument();
	});

	it("should not show mark-all-read button when no unread notifications", async () => {
		const user = userEvent.setup();
		serve({ unreadCount: 0 });

		renderBell();

		await user.click(screen.getByTestId(testIds.notifications.bellTrigger));

		await waitFor(() => {
			expect(
				screen.getByTestId(testIds.notifications.panel),
			).toBeInTheDocument();
		});
		expect(
			screen.queryByTestId(testIds.notifications.markReadButton),
		).not.toBeInTheDocument();
	});

	it("clears the unread badge when mark-all-read is clicked", async () => {
		const user = userEvent.setup();
		serve({ unreadCount: 3 });

		renderBell();

		await screen.findByText("3");
		await user.click(screen.getByTestId(testIds.notifications.bellTrigger));

		await waitFor(() => {
			expect(
				screen.getByTestId(testIds.notifications.markReadButton),
			).toBeInTheDocument();
		});

		await user.click(screen.getByTestId(testIds.notifications.markReadButton));
		await waitFor(() =>
			expect(
				screen.getByLabelText(/^Сповіщення/, { selector: "button" }),
			).not.toHaveAccessibleName(/непрочитаних/),
		);
	});

	it("should show empty state when no notifications exist", async () => {
		const user = userEvent.setup();
		serve({ notifications: [] });

		renderBell();

		await user.click(screen.getByTestId(testIds.notifications.bellTrigger));

		await waitFor(() => {
			expect(
				screen.getByTestId(testIds.notifications.empty),
			).toBeInTheDocument();
		});
	});
});
