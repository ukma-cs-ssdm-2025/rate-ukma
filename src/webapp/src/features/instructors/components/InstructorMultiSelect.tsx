import * as React from "react";

import { CheckIcon, ChevronDownIcon, Loader2Icon, XIcon } from "lucide-react";

import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@/components/ui/Command";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/Popover";
import type { Instructor } from "@/lib/api/generated";
import { cn } from "@/lib/utils";
import { formatInstructorName } from "../formatInstructorName";
import { useInfiniteInstructors } from "../hooks/useInfiniteInstructors";

const SEARCH_DEBOUNCE_MS = 200;

interface InstructorMultiSelectProps {
	readonly value: readonly string[];
	readonly onChange: (next: string[]) => void;
	readonly onOptionPicked?: (instructor: Instructor) => void;
	readonly initialOptions?: readonly Instructor[];
	readonly courseOfferingId?: string;
	readonly courseId?: string;
	readonly "data-testid"?: string;
}

function InstructorMultiSelect({
	value,
	onChange,
	onOptionPicked,
	initialOptions = [],
	courseOfferingId,
	courseId,
	"data-testid": testId,
}: InstructorMultiSelectProps) {
	const [open, setOpen] = React.useState(false);
	const [searchTerm, setSearchTerm] = React.useState("");
	const [debouncedSearch, setDebouncedSearch] = React.useState("");
	const [selectedOptionsById, setSelectedOptionsById] = React.useState<
		Map<string, Instructor>
	>(() => new Map());

	React.useEffect(() => {
		const handle = setTimeout(
			() => setDebouncedSearch(searchTerm.trim()),
			SEARCH_DEBOUNCE_MS,
		);
		return () => clearTimeout(handle);
	}, [searchTerm]);

	const { allInstructors, hasMore, isFetchingNextPage, isLoading, loaderRef } =
		useInfiniteInstructors({
			search: debouncedSearch || undefined,
			courseOfferingId,
			courseId,
			enabled: open,
		});

	const optionsById = React.useMemo(() => {
		const map = new Map<string, Instructor>();
		for (const option of initialOptions) {
			map.set(option.id, option);
		}
		for (const option of allInstructors) {
			map.set(option.id, option);
		}
		return map;
	}, [initialOptions, allInstructors]);

	const selectedSet = React.useMemo(() => new Set(value), [value]);

	React.useEffect(() => {
		setSelectedOptionsById((current) => {
			let changed = false;
			const next = new Map(current);

			for (const id of next.keys()) {
				if (!selectedSet.has(id)) {
					next.delete(id);
					changed = true;
				}
			}

			for (const option of [...initialOptions, ...allInstructors]) {
				if (!selectedSet.has(option.id)) {
					continue;
				}

				if (next.get(option.id) !== option) {
					next.set(option.id, option);
					changed = true;
				}
			}

			return changed ? next : current;
		});
	}, [initialOptions, allInstructors, selectedSet]);

	const toggleValue = (instr: Instructor) => {
		const { id } = instr;

		if (selectedSet.has(id)) {
			onChange(value.filter((v) => v !== id));
			return;
		}
		setSelectedOptionsById((current) => {
			const next = new Map(current);
			next.set(id, instr);
			return next;
		});
		onOptionPicked?.(instr);
		onChange([...value, id]);
	};

	const listId = React.useId();

	const removeValue = (event: React.MouseEvent, id: string) => {
		event.preventDefault();
		event.stopPropagation();
		onChange(value.filter((v) => v !== id));
	};

	const selectedInstructors = value
		.map((id) => selectedOptionsById.get(id) ?? optionsById.get(id))
		.filter((instr) => instr !== undefined);

	return (
		<Popover open={open} onOpenChange={setOpen} modal>
			<PopoverTrigger asChild>
				<div
					role="combobox"
					tabIndex={0}
					aria-expanded={open}
					aria-haspopup="listbox"
					aria-controls={listId}
					onKeyDown={(event) => {
						if (event.key === "Enter" || event.key === " ") {
							event.preventDefault();
							setOpen(!open);
						}
					}}
					className="border-input data-[placeholder]:text-muted-foreground [&_svg:not([class*='text-'])]:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 dark:bg-input/30 dark:hover:bg-input/50 flex min-h-9 w-full cursor-pointer flex-wrap items-center gap-1 rounded-md border bg-transparent px-3 py-1.5 text-sm shadow-xs transition-[color,box-shadow] outline-none focus-visible:ring-[3px]"
					data-testid={testId}
				>
					{selectedInstructors.length === 0 ? (
						<span className="text-muted-foreground truncate">
							Обрати викладача…
						</span>
					) : (
						selectedInstructors.map((instr) => (
							<button
								key={instr.id}
								type="button"
								aria-label={`Видалити ${formatInstructorName(instr)}`}
								className="group/chip bg-secondary text-secondary-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:ring-ring/50 inline-flex cursor-pointer items-center gap-1 rounded-sm px-2 py-0.5 text-left text-xs transition-colors outline-none focus-visible:ring-[3px] motion-reduce:transition-none"
								onClick={(e) => removeValue(e, instr.id)}
								onKeyDown={(e) => e.stopPropagation()}
								data-testid={testId ? `${testId}-chip` : undefined}
							>
								<span className="break-words">
									{formatInstructorName(instr)}
								</span>
								<XIcon
									className="size-3 shrink-0 text-current opacity-60 group-hover/chip:opacity-100"
									aria-hidden="true"
								/>
							</button>
						))
					)}
					<ChevronDownIcon
						className="ml-auto size-4 shrink-0 opacity-50"
						data-testid={testId ? `${testId}-toggle` : undefined}
					/>
				</div>
			</PopoverTrigger>
			<PopoverContent
				className="w-(--radix-popover-trigger-width) p-0"
				data-testid={testId ? `${testId}-content` : undefined}
			>
				<Command shouldFilter={false}>
					<CommandInput
						value={searchTerm}
						onValueChange={setSearchTerm}
						placeholder="Пошук викладача…"
					/>
					<CommandList
						id={listId}
						className="max-h-[min(18rem,calc(var(--radix-popover-content-available-height)-3rem))] overflow-y-auto"
						data-testid={testId ? `${testId}-list` : undefined}
					>
						{!isLoading && allInstructors.length === 0 ? (
							<CommandEmpty>Викладачів не знайдено.</CommandEmpty>
						) : null}
						<CommandGroup>
							{allInstructors.map((instr) => {
								const { id } = instr;
								const isSelected = selectedSet.has(id);
								return (
									<CommandItem
										key={id}
										value={id}
										onSelect={() => toggleValue(instr)}
										className="flex items-start gap-2"
									>
										<span className="break-words">
											{formatInstructorName(instr)}
										</span>
										<CheckIcon
											className={cn(
												"ml-auto size-4 shrink-0",
												isSelected ? "opacity-100" : "opacity-0",
											)}
										/>
									</CommandItem>
								);
							})}
						</CommandGroup>
						{(isLoading || isFetchingNextPage) && (
							<div className="text-muted-foreground flex items-center justify-center gap-2 py-2 text-xs">
								<Loader2Icon className="size-3 animate-spin" />
								Завантаження…
							</div>
						)}
						{hasMore ? <div ref={loaderRef} className="h-2" /> : null}
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	);
}

export { InstructorMultiSelect };
