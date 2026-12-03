import { useEffect, useRef } from "react";

import { rootRouteId, useRouterState } from "@tanstack/react-router";

import { ProductEventNameEnum } from "@/lib/api/generated";
import { useAuth } from "@/lib/auth/useAuth";
import { sendProductEvent } from "./sendProductEvent";

export function PageViewEvents() {
	const { status } = useAuth();
	const pathname = useRouterState({
		select: (state) => state.matches.at(-1)?.pathname,
	});
	const page = useRouterState({
		select: (state) => {
			const match = state.matches.at(-1);
			return match?.routeId === rootRouteId ? undefined : match?.fullPath;
		},
	});
	const courseId = useRouterState({
		select: (state) => {
			const params = state.matches.at(-1)?.params;
			return params && "courseId" in params ? params.courseId : undefined;
		},
	});
	const lastSentPathname = useRef<string | null>(null);

	useEffect(() => {
		if (status !== "authenticated" || !pathname || !page) {
			return;
		}
		if (lastSentPathname.current === pathname) {
			return;
		}
		lastSentPathname.current = pathname;
		sendProductEvent({
			name: ProductEventNameEnum.page_view,
			page,
			course: courseId,
		});
	}, [status, pathname, page, courseId]);

	return null;
}
