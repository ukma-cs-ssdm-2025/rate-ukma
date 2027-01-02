import { rootRouteId, useRouterState } from "@tanstack/react-router";

export function usePagePattern(): string | undefined {
	return useRouterState({
		select: (state) => {
			const match = state.matches.at(-1);
			return match?.routeId === rootRouteId ? undefined : match?.fullPath;
		},
	});
}
