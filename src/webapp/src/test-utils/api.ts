import type { AxiosRequestConfig } from "axios";

export class FakeApiError extends Error {
	readonly response: { status: number };

	constructor(status: number, message: string) {
		super(message);
		this.response = { status };
	}
}

export const never = () => new Promise<never>(() => undefined);

export function fakeApi(routes: Readonly<Record<string, unknown>>) {
	return async (config: AxiosRequestConfig) => {
		const key = `${(config.method ?? "GET").toUpperCase()} ${config.url}`;
		if (!(key in routes)) {
			throw new FakeApiError(404, `No fake response for ${key}`);
		}
		const reply = routes[key];
		return typeof reply === "function" ? reply(config) : reply;
	};
}
