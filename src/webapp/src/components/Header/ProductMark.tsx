import { Star } from "lucide-react";

import type { ProductId } from "./products";

function ScheduleGlyph() {
	return (
		<svg
			viewBox="0 0 24 24"
			aria-hidden="true"
			className="size-[72%] text-primary-foreground"
			fill="currentColor"
		>
			<rect x="3" y="8" width="4" height="8" rx="2" opacity="0.45" />
			<rect x="10" y="4" width="4" height="6.5" rx="2" opacity="0.45" />
			<rect x="10" y="12" width="4" height="8" rx="2" />
			<rect x="17" y="6.5" width="4" height="9.5" rx="2" opacity="0.45" />
		</svg>
	);
}

export function ProductMark({ product }: Readonly<{ product: ProductId }>) {
	return (
		<span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary">
			{product === "rate" ? (
				<Star
					className="size-4 text-primary-foreground"
					fill="currentColor"
					aria-hidden="true"
				/>
			) : (
				<ScheduleGlyph />
			)}
		</span>
	);
}
