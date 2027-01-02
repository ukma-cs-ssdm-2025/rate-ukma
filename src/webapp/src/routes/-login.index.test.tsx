import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError, AxiosHeaders } from "axios";
import type { AxiosRequestConfig } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { testIds } from "@/lib/test-ids";
import { fakeApi, never } from "@/test-utils/api";
import {
	FLAGS_URL,
	flags,
	renderApp,
	SESSION_URL,
	signedIn,
	signedOut,
} from "@/test-utils/app";

const { fetcherMock } = vi.hoisted(() => ({ fetcherMock: vi.fn() }));

vi.mock("@/lib/api/apiClient", async () => ({
	...(await vi.importActual("@/lib/api/apiClient")),
	authorizedFetcher: fetcherMock,
}));

const LOGIN_URL = "POST /api/v1/auth/login/";

function axiosError(
	status: number | undefined,
	data: unknown = {},
	code = "ERR_BAD_REQUEST",
) {
	const config = { headers: new AxiosHeaders() };
	return new AxiosError(
		"Request failed",
		code,
		config,
		null,
		status === undefined
			? undefined
			: { status, statusText: "", headers: {}, config, data },
	);
}

function serve(
	routes: Readonly<Record<string, unknown>> = {},
	session: () => unknown = () => signedOut,
) {
	fetcherMock.mockImplementation(
		fakeApi({
			[SESSION_URL]: session,
			[FLAGS_URL]: flags(),
			...routes,
		}),
	);
}

async function openAdminLogin(user: ReturnType<typeof userEvent.setup>) {
	await screen.findByTestId(testIds.login.microsoftButton);
	await user.keyboard("{Control>}{Shift>}D{/Shift}{/Control}");
	return screen.getByTestId(testIds.login.form);
}

const replaceMock = vi.fn();

beforeEach(() => {
	fetcherMock.mockReset();
	replaceMock.mockReset();
	serve();
	vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe("Microsoft sign-in", () => {
	it("sends the visitor to Microsoft with the page they came from", async () => {
		// Arrange
		const user = userEvent.setup();
		renderApp("/login?redirect=%2Fmy-ratings");
		const button = await screen.findByTestId(testIds.login.microsoftButton);
		await waitFor(() => expect(button).toBeEnabled());
		vi.stubGlobal("location", {
			pathname: "/login",
			search: "?redirect=%2Fmy-ratings",
			hash: "",
			origin: "http://localhost:3000",
			replace: replaceMock,
		});

		// Act
		await user.click(button);

		// Assert
		expect(replaceMock).toHaveBeenCalledWith(
			"http://localhost:8000/api/v1/auth/login/microsoft/?redirect=%2Fmy-ratings",
		);
		expect(button).toBeDisabled();
	});

	it("stays disabled while the session is still being checked", async () => {
		// Arrange
		serve({}, never);

		// Act
		renderApp("/login");

		// Assert
		expect(
			await screen.findByTestId(testIds.login.microsoftButton),
		).toBeDisabled();
	});

	it("sends an already signed-in visitor straight to the redirect target", async () => {
		// Arrange
		serve({}, () => signedIn());

		// Act
		const { router } = renderApp("/login?redirect=%2Fsome-page");

		// Assert
		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/some-page"),
		);
	});
});

describe("Admin login form", () => {
	it("toggles in on Ctrl+Shift+D and out on Back", async () => {
		// Arrange
		const user = userEvent.setup();
		renderApp("/login");
		await openAdminLogin(user);
		expect(
			screen.getByRole("heading", { name: "Admin Panel" }),
		).toBeInTheDocument();

		// Act
		await user.click(screen.getByRole("button", { name: "Back" }));

		// Assert
		expect(screen.getByRole("heading", { name: "Вхід" })).toBeInTheDocument();
		expect(screen.queryByTestId(testIds.login.form)).toBeNull();
	});

	it("asks for both fields before it sends anything", async () => {
		// Arrange
		const user = userEvent.setup();
		renderApp("/login");
		await openAdminLogin(user);

		// Act
		await user.click(screen.getByRole("button", { name: "Login" }));

		// Assert
		expect(await screen.findByText("Username is required")).toBeInTheDocument();
		expect(screen.getByText("Password is required")).toBeInTheDocument();
		expect(fetcherMock).not.toHaveBeenCalledWith(
			expect.objectContaining({ url: "/api/v1/auth/login/" }),
		);
	});

	it("shows and hides the password", async () => {
		// Arrange
		const user = userEvent.setup();
		renderApp("/login");
		await openAdminLogin(user);
		const password = screen.getByLabelText("Password");

		// Act
		await user.click(screen.getByRole("button", { name: "Show password" }));

		// Assert
		expect(password).toHaveAttribute("type", "text");
		await user.click(screen.getByRole("button", { name: "Hide password" }));
		expect(password).toHaveAttribute("type", "password");
	});

	it("signs in and lands on the redirect target", async () => {
		// Arrange
		let session: unknown = signedOut;
		serve(
			{
				[LOGIN_URL]: (config: AxiosRequestConfig) => {
					expect(config.data).toEqual({
						username: "admin",
						password: "secret",
					});
					session = signedIn();
					return {};
				},
			},
			() => session,
		);
		const user = userEvent.setup();
		const { router } = renderApp("/login?redirect=%2Fsome-page");
		await openAdminLogin(user);

		// Act
		await user.type(screen.getByLabelText("Username"), "admin");
		await user.type(screen.getByLabelText("Password"), "secret");
		await user.click(screen.getByRole("button", { name: "Login" }));

		// Assert
		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/some-page"),
		);
	});

	it.each([
		{
			name: "the server's own detail",
			error: axiosError(400, { detail: "Account is locked" }),
			message: "Account is locked",
		},
		{
			name: "the first detail of a list",
			error: axiosError(400, { detail: [42, "Too many attempts"] }),
			message: "Too many attempts",
		},
		{
			name: "wrong credentials",
			error: axiosError(401),
			message:
				"Invalid credentials. Please double-check your username and password.",
		},
		{
			name: "a server error",
			error: axiosError(500),
			message: "Server error. Please try again later.",
		},
		{
			name: "no connection",
			error: axiosError(undefined, {}, "ERR_NETWORK"),
			message: "Cannot reach the server. Check your connection and try again.",
		},
		{
			name: "a blank detail on a 400",
			error: axiosError(400, { detail: "  " }),
			message: "Something went wrong. Please try again.",
		},
		{
			name: "an error that is not from the HTTP client",
			error: new Error("boom"),
			message: "Something went wrong. Please try again.",
		},
	])("explains $name", async ({ error, message }) => {
		// Arrange
		serve({
			[LOGIN_URL]: () => {
				throw error;
			},
		});
		const user = userEvent.setup();
		renderApp("/login");
		await openAdminLogin(user);

		// Act
		await user.type(screen.getByLabelText("Username"), "admin");
		await user.type(screen.getByLabelText("Password"), "wrong");
		await user.click(screen.getByRole("button", { name: "Login" }));

		// Assert
		expect(
			await screen.findByTestId(testIds.login.errorMessage),
		).toHaveTextContent(message);
		expect(screen.getByRole("button", { name: "Login" })).toBeEnabled();
	});

	it("clears the last error when the form is closed and opened again", async () => {
		// Arrange
		serve({
			[LOGIN_URL]: () => {
				throw axiosError(401);
			},
		});
		const user = userEvent.setup();
		renderApp("/login");
		await openAdminLogin(user);
		await user.type(screen.getByLabelText("Username"), "admin");
		await user.type(screen.getByLabelText("Password"), "wrong");
		await user.click(screen.getByRole("button", { name: "Login" }));
		await screen.findByTestId(testIds.login.errorMessage);

		// Act
		await user.click(screen.getByRole("button", { name: "Back" }));
		await openAdminLogin(user);

		// Assert
		expect(screen.queryByTestId(testIds.login.errorMessage)).toBeNull();
		expect(screen.getByLabelText("Username")).toHaveValue("");
	});

	it("locks the form while the login request is in flight", async () => {
		// Arrange
		serve({ [LOGIN_URL]: never });
		const user = userEvent.setup();
		renderApp("/login");
		await openAdminLogin(user);
		await user.type(screen.getByLabelText("Username"), "admin");
		await user.type(screen.getByLabelText("Password"), "secret");

		// Act
		await user.click(screen.getByRole("button", { name: "Login" }));

		// Assert
		await waitFor(() =>
			expect(screen.getByRole("button", { name: "Login" })).toBeDisabled(),
		);
		expect(screen.getByLabelText("Username")).toBeDisabled();
		expect(screen.getByRole("button", { name: "Back" })).toBeDisabled();
	});
});
