import { useEffect, useRef, useState } from "react";
import type { FocusEvent, PointerEvent } from "react";

import { CircleAlert } from "lucide-react";

import { Button } from "@/components/ui/Button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/Popover";
import { testIds } from "@/lib/test-ids";
import { checkYearCredits, PLAN_LIMITS } from "../planRules";

const WARNING_TEXT = {
	below: {
		title: "Менше кредитів, ніж рекомендовано",
		advice: "Варто додати дисципліну, щоб не добирати кредити пізніше.",
	},
	above: {
		title: "Більше кредитів, ніж рекомендовано",
		advice:
			"Під час запису на САЗі не вийде записатись більше ніж на 62 кредити за рік. Можливий примусовий дозапис провідним спеціалістом деканату.",
	},
};

const CLOSE_DELAY_MS = 150;

function useHoverOpen() {
	const [open, setOpenState] = useState(false);
	const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const pinned = useRef(false);
	const focusInside = useRef(false);

	useEffect(() => () => clearTimeout(closeTimer.current), []);

	const setOpen = (next: boolean) => {
		clearTimeout(closeTimer.current);
		if (!next) {
			focusInside.current = false;
			pinned.current = false;
		}
		setOpenState(next);
	};

	const onPointerEnter = (event: PointerEvent) => {
		if (event.pointerType !== "mouse") {
			return;
		}
		clearTimeout(closeTimer.current);
		if (!open) {
			pinned.current = false;
			setOpenState(true);
		}
	};
	const onPointerLeave = (event: PointerEvent) => {
		if (
			event.pointerType !== "mouse" ||
			pinned.current ||
			focusInside.current
		) {
			return;
		}
		closeTimer.current = setTimeout(() => setOpen(false), CLOSE_DELAY_MS);
	};

	const openOnClick = () => {
		clearTimeout(closeTimer.current);
		pinned.current = true;
		setOpenState(true);
	};

	const contentFocus = {
		onOpenAutoFocus: (event: Event) => {
			if (!pinned.current) {
				event.preventDefault();
			}
		},
		onFocus: () => {
			focusInside.current = true;
			clearTimeout(closeTimer.current);
		},
		onBlur: (event: FocusEvent<HTMLElement>) => {
			if (
				!(event.relatedTarget instanceof Node) ||
				!event.currentTarget.contains(event.relatedTarget)
			) {
				focusInside.current = false;
			}
		},
	};

	return {
		open,
		setOpen,
		openOnClick,
		hoverHandlers: { onPointerEnter, onPointerLeave },
		contentFocus,
	};
}

export function YearCreditsWarning({
	credits,
	onDismiss,
}: Readonly<{ credits: number; onDismiss: () => void }>) {
	const check = checkYearCredits(credits);
	const { open, setOpen, openOnClick, hoverHandlers, contentFocus } =
		useHoverOpen();

	if (check === "within") {
		return null;
	}
	const text = WARNING_TEXT[check];

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label={text.title}
					className="-m-1.5 size-7 text-tint-caution-foreground hover:bg-tint-caution hover:text-tint-caution-foreground"
					data-testid={testIds.personalPlan.limitWarning}
					onClick={(event) => {
						event.preventDefault();
						openOnClick();
					}}
					{...hoverHandlers}
				>
					<CircleAlert aria-hidden />
				</Button>
			</PopoverTrigger>
			<PopoverContent
				align="end"
				className="flex flex-col gap-2 text-sm"
				{...hoverHandlers}
				{...contentFocus}
			>
				<p className="font-medium">{text.title}</p>
				<p className="text-muted-foreground">
					За рік рекомендовано набрати від {PLAN_LIMITS.minYearCredits} до{" "}
					{PLAN_LIMITS.maxYearCredits} кредитів.
				</p>
				<p className="text-muted-foreground">{text.advice}</p>
				<Button
					variant="outline"
					size="sm"
					className="mt-1 self-start"
					onClick={() => {
						onDismiss();
						setOpen(false);
					}}
				>
					Не показувати для цього року
				</Button>
			</PopoverContent>
		</Popover>
	);
}
