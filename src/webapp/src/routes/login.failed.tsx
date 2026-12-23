import { createFileRoute, useRouter, useSearch } from "@tanstack/react-router";

import { Button } from "@/components/ui/Button";

type LoginFailedSearch = {
	technical?: 1;
	reason?: string;
};

export const Route = createFileRoute("/login/failed")({
	component: LoginFailedPage,
	validateSearch: (search: Record<string, string>): LoginFailedSearch => ({
		technical: Number(search.technical) === 1 ? 1 : undefined,
		reason: search.reason,
	}),
});

function LoginFailedPage() {
	const router = useRouter();
	const search = useSearch({ from: "/login/failed" });
	const isTechnicalError = search.technical === 1;
	const accessMessage =
		search.reason === "admins_only"
			? "Ця тестова версія доступна лише команді Rate UKMA. Скористайтеся rateukma.com."
			: "Тільки студенти та викладачі НаУКМА можуть використовувати цю платформу.";

	const handleRetry = () => {
		void router.navigate({ to: "/login" });
	};

	return (
		<div className="w-full space-y-6">
			<div className="space-y-2">
				<h1 className="text-2xl font-bold tracking-tight">
					{isTechnicalError ? "Технічна помилка" : "Немає доступу"}
				</h1>
				<p className="text-base text-muted-foreground">
					{isTechnicalError
						? "Сталася технічна помилка під час спроби входу."
						: accessMessage}
				</p>
			</div>
			<Button
				onClick={handleRetry}
				className="h-11 w-full text-base font-medium"
			>
				{isTechnicalError ? "Спробувати знову" : "Повернутися до входу"}
			</Button>
		</div>
	);
}
