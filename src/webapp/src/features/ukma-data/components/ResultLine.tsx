import { useEffect, useRef } from "react";

import { cn } from "@/lib/utils";

export interface ActionResult {
	ok: boolean;
	text: string;
}

export function ResultLine({
	result,
	className,
}: Readonly<{ result: ActionResult | null; className?: string }>) {
	const ref = useRef<HTMLParagraphElement>(null);
	useEffect(() => {
		if (result) {
			ref.current?.focus();
		}
	}, [result]);
	if (!result) {
		return null;
	}
	return (
		<p
			ref={ref}
			role={result.ok ? "status" : "alert"}
			tabIndex={-1}
			className={cn(
				"text-sm whitespace-normal",
				!result.ok && "text-destructive",
				className,
			)}
		>
			<span aria-hidden="true">{result.ok ? "✓" : "✗"}</span> {result.text}
		</p>
	);
}
