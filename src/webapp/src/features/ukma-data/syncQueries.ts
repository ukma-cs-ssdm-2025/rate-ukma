import type { QueryClient } from "@tanstack/react-query";

import {
	getUkmaDataReviewCasesListQueryKey,
	getUkmaDataStatusRetrieveQueryKey,
} from "@/lib/api/generated";

export const NO_RETRY = { query: { retry: false } } as const;

const SYNC_API_ROOT = "/api/v1/ukma-data/sync";
const PREVIEW_QUERY_KEY = "ukma-data-sync-preview";
export const PREVIEW_ROWS_QUERY_KEY = "ukma-data-sync-preview-rows";
export const JOURNAL_QUERY_KEY = "ukma-data-sync-journal";
export const REVERT_CHECK_QUERY_KEY = "ukma-data-sync-revert-check";

const isServerSyncKey = (queryKey: readonly unknown[]): boolean =>
	typeof queryKey[0] === "string" && queryKey[0].startsWith(SYNC_API_ROOT);

export function invalidateSyncQueries(queryClient: QueryClient): void {
	void queryClient.invalidateQueries({
		predicate: (query) => isServerSyncKey(query.queryKey),
	});
	void queryClient.invalidateQueries({ queryKey: [JOURNAL_QUERY_KEY] });
	void queryClient.invalidateQueries({
		queryKey: [PREVIEW_QUERY_KEY],
		refetchType: "none",
	});
	void queryClient.invalidateQueries({
		queryKey: [PREVIEW_ROWS_QUERY_KEY],
	});
}

export function invalidateCaseQueries(queryClient: QueryClient): void {
	void queryClient.invalidateQueries({
		queryKey: getUkmaDataReviewCasesListQueryKey(),
	});
	void queryClient.invalidateQueries({
		queryKey: getUkmaDataStatusRetrieveQueryKey(),
	});
	void queryClient.invalidateQueries({ queryKey: [JOURNAL_QUERY_KEY] });
}
