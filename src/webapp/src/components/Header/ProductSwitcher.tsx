import type { ReactNode } from "react";
import { useId } from "react";

import { Link } from "@tanstack/react-router";
import { Check, ChevronDown } from "lucide-react";

import { ProductEventNameEnum } from "@/lib/api/generated";
import { sendProductEvent } from "@/lib/events/sendProductEvent";
import { usePagePattern } from "@/lib/events/usePagePattern";
import { testIds } from "@/lib/test-ids";
import { ProductMark } from "./ProductMark";
import { PRODUCT_MENU_LABEL, PRODUCTS, SIGN_IN_NOTE } from "./products";
import { Button } from "../ui/Button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "../ui/DropdownMenu";

const ITEM_CLASS = "cursor-pointer gap-3 py-2";

export function ProductSwitcher() {
	const noteId = useId();
	const page = usePagePattern();
	const [rate, schedule] = PRODUCTS;

	const count = (name: ProductEventNameEnum) => {
		if (page) {
			sendProductEvent({ name, page });
		}
	};

	return (
		<DropdownMenu
			onOpenChange={(open) => {
				if (open) {
					count(ProductEventNameEnum.product_menu_opened);
				}
			}}
		>
			<DropdownMenuTrigger asChild>
				<Button
					variant="ghost"
					size="icon"
					aria-label={PRODUCT_MENU_LABEL}
					title={PRODUCT_MENU_LABEL}
					className="size-10 justify-start pl-1 text-muted-foreground md:h-7 md:w-6"
					data-testid={testIds.header.productSwitcher}
				>
					<ChevronDown className="size-3.5" />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start" collisionPadding={8} className="w-72">
				<DropdownMenuItem asChild className={ITEM_CLASS}>
					<Link to="/" aria-current="true">
						<ProductLabel product={rate}>
							<Check className="text-primary" aria-hidden="true" />
						</ProductLabel>
					</Link>
				</DropdownMenuItem>
				<DropdownMenuItem
					asChild
					className={ITEM_CLASS}
					onSelect={() => count(ProductEventNameEnum.schedule_opened)}
				>
					<a href={schedule.href} aria-describedby={noteId}>
						<ProductLabel product={schedule} />
					</a>
				</DropdownMenuItem>
				<DropdownMenuSeparator />
				<p id={noteId} className="px-2 py-1.5 text-xs text-muted-foreground">
					{SIGN_IN_NOTE}
				</p>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

function ProductLabel({
	product,
	children,
}: Readonly<{ product: (typeof PRODUCTS)[number]; children?: ReactNode }>) {
	return (
		<>
			<ProductMark product={product.id} />
			<span className="flex min-w-0 flex-1 flex-col">
				<span className="text-sm font-medium">{product.name}</span>
				<span className="text-xs text-muted-foreground">{product.blurb}</span>
			</span>
			{children}
		</>
	);
}
