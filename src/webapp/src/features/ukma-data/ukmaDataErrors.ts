import axios from "axios";
import * as z from "zod";

const UKMA_DATA_FORBIDDEN = "ukma_data_forbidden";

export type UkmaErrorKind = "forbidden" | "staff" | "down" | "unset" | "other";

const errorBody = z.object({
	code: z.string().optional(),
	detail: z.string().min(1).optional(),
});

export interface ApiFailure {
	status: number | undefined;
	timedOut: boolean;
	code: string | null;
	detail: string | null;
}

export function apiFailure(error: unknown): ApiFailure | null {
	if (!axios.isAxiosError(error)) {
		return null;
	}
	const body = errorBody.safeParse(error.response?.data);
	return {
		status: error.response?.status,
		timedOut: error.code === "ECONNABORTED",
		code: body.success ? (body.data.code ?? null) : null,
		detail: body.success ? (body.data.detail ?? null) : null,
	};
}

export const errorStatus = (error: unknown): number | undefined =>
	apiFailure(error)?.status;

export function ukmaErrorKind(error: unknown): UkmaErrorKind {
	switch (errorStatus(error)) {
		case 403:
			return apiFailure(error)?.code === UKMA_DATA_FORBIDDEN
				? "forbidden"
				: "staff";
		case 502:
			return "down";
		case 503:
			return "unset";
		default:
			return "other";
	}
}

export interface ErrorCopy {
	title: string;
	description: string | null;
	retry: boolean;
}

export const STAFF_ONLY = {
	title: "Розділ лише для суперкористувачів",
	description: "Попросіть адміністратора Rate UKMA, якщо вам потрібен доступ.",
} as const;

export function errorCopy(kind: UkmaErrorKind, title: string): ErrorCopy {
	switch (kind) {
		case "forbidden":
			return {
				title: "Немає доступу до цих даних",
				description:
					"У сайту немає дозволу бачити цей розділ. Зверніться до розробників.",
				retry: false,
			};
		case "staff":
			return { ...STAFF_ONLY, retry: false };
		case "down":
			return {
				title: "Дані САЗ зараз недоступні",
				description:
					"UKMA Data не дала правильної відповіді. Спробуйте трохи згодом.",
				retry: true,
			};
		case "unset":
			return {
				title: "Доступ до даних САЗ не налаштовано",
				description:
					"Серверу бракує адреси або ключа доступу до даних САЗ. Зверніться до адміністратора.",
				retry: false,
			};
		case "other":
			return { title, description: null, retry: true };
	}
}
