import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { withAuth } from "@/lib/auth/withAuth";
import { testIds } from "@/lib/test-ids";
import { fakeApi } from "@/test-utils/api";
import {
	FLAGS_URL,
	flags,
	renderInApp,
	SESSION_URL,
	signedIn,
} from "@/test-utils/app";
import Layout from "./Layout";

const { fetcherMock } = vi.hoisted(() => ({ fetcherMock: vi.fn() }));

vi.mock("@/lib/api/apiClient", async () => ({
	...(await vi.importActual("@/lib/api/apiClient")),
	authorizedFetcher: fetcherMock,
}));

const LOGOUT_URL = "POST /api/v1/auth/logout/";

function serve(routes: Readonly<Record<string, unknown>> = {}) {
	fetcherMock.mockImplementation(
		fakeApi({
			[SESSION_URL]: signedIn(),
			[FLAGS_URL]: flags(),
			[LOGOUT_URL]: {},
			...routes,
		}),
	);
}

const Page = withAuth(() => (
	<Layout>
		<p>Вміст сторінки</p>
	</Layout>
));

async function renderLayout() {
	const view = renderInApp(<Page />, { path: "/my-ratings" });
	await screen.findByText("Вміст сторінки");
	return view;
}

function desktopNav() {
	return within(screen.getByTestId(testIds.header.nav));
}

beforeEach(() => {
	fetcherMock.mockReset();
	serve();
	document.body.style.overflow = "";
	delete document.documentElement.dataset.colorScheme;
});

describe("Layout", () => {
	it("links the main sections and the logo home, and credits the repo in the footer", async () => {
		// Arrange & Act
		await renderLayout();

		// Assert
		expect(
			desktopNav().getByRole("link", { name: "Дисципліни" }),
		).toHaveAttribute("href", "/");
		expect(
			desktopNav().getByRole("link", { name: "Мої оцінки" }),
		).toHaveAttribute("href", "/my-ratings");
		expect(screen.getByTestId(testIds.header.logo)).toHaveAttribute(
			"href",
			"/",
		);
		expect(
			screen.getByText(
				`© ${new Date().getFullYear()} Rate UKMA. Зроблено студентами НаУКМА`,
			),
		).toBeInTheDocument();
		expect(screen.getByTestId(testIds.footer.repoLink)).toHaveAttribute(
			"href",
			"https://github.com/ukma-cs-ssdm-2025/rate-ukma",
		);
	});

	it("leaves the footer out when the page asks", async () => {
		// Arrange
		const NoFooter = withAuth(() => (
			<Layout showFooter={false}>
				<p>Без футера</p>
			</Layout>
		));

		// Act
		renderInApp(<NoFooter />, { path: "/plan" });

		// Assert
		await screen.findByText("Без футера");
		expect(screen.queryByTestId(testIds.footer.repoLink)).toBeNull();
	});

	it.each([
		{ flag: false, shown: false },
		{ flag: true, shown: true },
	])(
		"shows the ІНП link only while fe_personal_plan is $flag",
		async ({ flag, shown }) => {
			// Arrange
			serve({ [FLAGS_URL]: flags({ fe_personal_plan: flag }) });

			// Act
			await renderLayout();

			// Assert
			await waitFor(() =>
				expect(
					desktopNav().queryByRole("link", { name: /Мій ІНП/ }) !== null,
				).toBe(shown),
			);
			if (shown) {
				expect(
					desktopNav().getByRole("link", { name: /Мій ІНП/ }),
				).toHaveTextContent("Мій ІНПнове");
			}
		},
	);
});

describe("Header user menu", () => {
	it("shows the signed-in name and email", async () => {
		// Arrange
		const user = userEvent.setup();
		await renderLayout();

		// Act
		await user.click(screen.getByTestId(testIds.header.userMenuTrigger));

		// Assert
		const menu = screen.getByTestId(testIds.header.userMenu);
		expect(within(menu).getByText("Тарас Коваль")).toBeInTheDocument();
		expect(
			within(menu).getByText("test.student@example.com"),
		).toBeInTheDocument();
	});

	it("falls back to the email when the account has no name", async () => {
		// Arrange
		serve({
			[SESSION_URL]: signedIn({
				user: { id: 3, email: "no.name@example.com" },
			}),
		});
		const user = userEvent.setup();
		await renderLayout();

		// Act
		await user.click(screen.getByTestId(testIds.header.userMenuTrigger));

		// Assert
		const menu = within(screen.getByTestId(testIds.header.userMenu));
		expect(menu.getAllByText("no.name@example.com")).toHaveLength(2);
		expect(
			screen.getByTestId(testIds.header.userMenuTrigger),
		).toHaveTextContent("NO");
	});

	it("signs out and sends the user to the login page", async () => {
		// Arrange
		const user = userEvent.setup();
		await renderLayout();
		await user.click(screen.getByTestId(testIds.header.userMenuTrigger));

		// Act
		await user.click(screen.getByTestId(testIds.header.logoutButton));

		// Assert
		expect(await screen.findByText("Сторінка /login")).toBeInTheDocument();
		await waitFor(() =>
			expect(fetcherMock).toHaveBeenCalledWith(
				expect.objectContaining({
					url: "/api/v1/auth/logout/",
					method: "POST",
				}),
			),
		);
	});
});

describe("Header mobile menu", () => {
	async function openMobileMenu() {
		const user = userEvent.setup();
		await renderLayout();
		await user.click(screen.getByRole("button", { name: "Відкрити меню" }));
		return {
			user,
			menu: within(screen.getByRole("dialog", { name: "Мобільне меню" })),
		};
	}

	it("opens with the nav, the account and a locked page scroll", async () => {
		// Arrange & Act
		const { menu } = await openMobileMenu();

		// Assert
		expect(menu.getByRole("link", { name: "Мої оцінки" })).toHaveAttribute(
			"href",
			"/my-ratings",
		);
		expect(menu.getByText("Тарас Коваль")).toBeInTheDocument();
		expect(document.body.style.overflow).toBe("hidden");
	});

	it("closes on Escape and gives the page its scroll back", async () => {
		// Arrange
		const { user } = await openMobileMenu();

		// Act
		await user.keyboard("{Escape}");

		// Assert
		await waitFor(() =>
			expect(
				screen.queryByRole("dialog", { name: "Мобільне меню" }),
			).toBeNull(),
		);
		expect(document.body.style.overflow).toBe("");
	});

	it("closes from its close button", async () => {
		// Arrange
		const { user, menu } = await openMobileMenu();

		// Act
		await user.click(menu.getByRole("button", { name: "Закрити меню" }));

		// Assert
		await waitFor(() =>
			expect(
				screen.queryByRole("dialog", { name: "Мобільне меню" }),
			).toBeNull(),
		);
	});

	it("switches the theme and marks the chosen one as pressed", async () => {
		// Arrange
		const { user, menu } = await openMobileMenu();
		const dark = menu.getByRole("button", { name: "Темна" });

		// Act
		await user.click(dark);

		// Assert
		expect(dark).toHaveAttribute("aria-pressed", "true");
		expect(menu.getByRole("button", { name: "Система" })).toHaveAttribute(
			"aria-pressed",
			"false",
		);
		expect(document.documentElement.dataset.colorScheme).toBe("dark");
	});

	it("signs out from the account row", async () => {
		// Arrange
		const { user, menu } = await openMobileMenu();

		// Act
		await user.click(menu.getByRole("button", { name: "Вийти" }));

		// Assert
		expect(await screen.findByText("Сторінка /login")).toBeInTheDocument();
	});
});
