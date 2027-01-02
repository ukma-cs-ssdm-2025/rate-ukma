import { useEffect, useRef } from "react";

import { useRouterState } from "@tanstack/react-router";

import { ProductEventNameEnum } from "@/lib/api/generated";
import { useAuth } from "@/lib/auth/useAuth";
import { sendProductEvent } from "./sendProductEvent";
import { usePagePattern } from "./usePagePattern";

export function PageViewEvents() {
	const { status } = useAuth();
	const pathname = useRouterState({
		select: (state) => state.matches.at(-1)?.pathname,
	});
	const page = usePagePattern();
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
