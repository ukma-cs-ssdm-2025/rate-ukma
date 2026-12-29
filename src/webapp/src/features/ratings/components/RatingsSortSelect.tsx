import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/Select";

export type SortOption = "newest" | "oldest" | "most-popular";

interface RatingsSortSelectProps {
	value: SortOption;
	onValueChange: (value: SortOption) => void;
}

export const SORT_OPTIONS: ReadonlyArray<{
	value: SortOption;
	label: string;
}> = [
	{
		value: "newest",
		label: "Найновіші",
	},
	{
		value: "oldest",
		label: "Найстаріші",
	},
	{
		value: "most-popular",
		label: "Найпопулярніші",
	},
];

export function RatingsSortSelect({
	value,
	onValueChange,
}: Readonly<RatingsSortSelectProps>) {
	return (
		<Select value={value} onValueChange={onValueChange}>
			<SelectTrigger className="h-9 w-fit border-0 bg-transparent shadow-none">
				<SelectValue />
			</SelectTrigger>
			<SelectContent>
				{SORT_OPTIONS.map((option) => (
					<SelectItem key={option.value} value={option.value}>
						{option.label}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}
