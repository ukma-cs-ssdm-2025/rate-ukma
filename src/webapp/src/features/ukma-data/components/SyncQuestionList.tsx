import { Fragment, useState } from "react";

import { useQueryClient } from "@tanstack/react-query";
import { HelpCircle } from "lucide-react";

import { Button } from "@/components/ui/Button";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@/components/ui/Empty";
import { Skeleton } from "@/components/ui/Skeleton";
import { getSemesterDisplay } from "@/lib/semester-term";
import type { AnswerEnum, SyncQuestion } from "@/lib/api/generated";
import {
	useUkmaDataSyncQuestionAnswer,
	useUkmaDataSyncQuestionsList,
} from "@/lib/api/generated";
import { kindLabel } from "../sync";
import { actionFailure } from "../syncActions";
import { NO_RETRY, invalidateSyncQueries } from "../syncQueries";
import { ApplyAnswers, SettleUnrated } from "./SyncQuestionActions";
import { countWith, RATINGS } from "../syncFormat";
import { ANSWER_LABELS } from "../syncLabels";
import { Ago } from "./Term";
import { UkmaDataError } from "./UkmaDataError";

const SHOWN = 50;

function offeringText(offering: SyncQuestion["offering"]): string {
	return offering === null || offering === undefined
		? ""
		: `, ${getSemesterDisplay(offering.year, offering.term).toLowerCase()}`;
}

interface Choice {
	answer: AnswerEnum;
	label: string;
}

interface QuestionCopy {
	title: string;
	perCourse: Choice | null;
	overall: readonly Choice[];
}

function questionCopy(kind: string): QuestionCopy {
	switch (kind) {
		case "merge_courses":
			return {
				title: "Це одна дисципліна?",
				perCourse: { answer: "merge", label: "Об'єднати сюди" },
				overall: [{ answer: "keep_apart", label: "Лишити окремо" }],
			};
		case "move_offering":
			return {
				title: "Перенести семестр на іншу сторінку?",
				perCourse: null,
				overall: [
					{ answer: "move", label: "Перенести" },
					{ answer: "keep", label: "Лишити як є" },
				],
			};
		case "relink_course":
			return {
				title: "Зв'язати сторінку з іншою дисципліною САЗ?",
				perCourse: null,
				overall: [
					{ answer: "relink", label: "Переприв'язати" },
					{ answer: "keep", label: "Лишити як є" },
				],
			};
		case "place_offering":
			return {
				title: "До якої сторінки належить семестр?",
				perCourse: { answer: "place", label: "Прикріпити сюди" },
				overall: [],
			};
		default:
			return { title: kindLabel(kind), perCourse: null, overall: [] };
	}
}

function yearsText(years: readonly number[]): string {
	const first = years[0];
	const last = years.at(-1);
	if (first === undefined || last === undefined) {
		return "";
	}
	return first === last ? `${first}` : `${first}–${last}`;
}

function CourseColumn({
	course,
	suggested,
	action,
}: Readonly<{
	course: SyncQuestion["courses"][number];
	suggested: boolean;
	action: React.ReactNode;
}>) {
	const facts = [
		course.department,
		yearsText(course.years),
		course.ratings > 0 ? countWith(course.ratings, RATINGS) : "без оцінок",
	].filter((part) => part.length > 0);
	return (
		<div className="min-w-0 space-y-1 px-4 py-3 sm:px-5">
			<a
				href={course.url}
				className="font-medium break-words underline-offset-4 hover:underline"
			>
				{course.title}
			</a>
			<p className="text-sm text-muted-foreground">{facts.join(", ")}</p>
			{suggested ? (
				<p className="text-sm text-muted-foreground">Пропонуємо лишити цю</p>
			) : null}
			{action}
		</div>
	);
}

interface Answer {
	answer: AnswerEnum;
	into: string | null;
}

const sameAnswer = (question: SyncQuestion, answer: Answer): boolean =>
	question.answer?.answer === answer.answer &&
	(answer.into === null || question.answer.into === answer.into);

function QuestionCard({ question }: Readonly<{ question: SyncQuestion }>) {
	const queryClient = useQueryClient();
	const [error, setError] = useState<string | null>(null);
	const [note, setNote] = useState<string | null>(null);
	const answer = useUkmaDataSyncQuestionAnswer({
		mutation: {
			onSuccess: (response) => {
				setError(null);
				setNote(response.detail);
			},
			onError: (failure) => setError(actionFailure(failure).text),
			onSettled: () => invalidateSyncQueries(queryClient),
		},
	});
	const copy = questionCopy(question.kind);
	const send = (choice: Answer) =>
		answer.mutate({
			changeId: question.id,
			data: { answer: choice.answer, into: choice.into },
		});
	const button = (choice: Answer, label: string) => {
		const chosen = sameAnswer(question, choice);
		return (
			<Button
				size="sm"
				variant={chosen ? "default" : "outline"}
				aria-pressed={chosen}
				disabled={answer.isPending}
				onClick={() => send(choice)}
			>
				{label}
			</Button>
		);
	};
	return (
		<div className="overflow-hidden rounded-xl border bg-card">
			<div className="space-y-1 px-4 py-3 sm:px-5">
				<h3 className="font-medium">{copy.title}</h3>
				{question.ukma_title ? (
					<p className="text-sm text-muted-foreground">
						У САЗ: {question.ukma_title}
						{question.ukma_department ? `, ${question.ukma_department}` : ""}
						{offeringText(question.offering)}
					</p>
				) : null}
			</div>
			<div className="grid divide-y border-t sm:grid-flow-col sm:auto-cols-fr sm:divide-x sm:divide-y-0">
				{question.courses.map((course) => (
					<CourseColumn
						key={course.id}
						course={course}
						suggested={course.id === question.suggested_into}
						action={
							copy.perCourse === null ? null : (
								<div className="pt-1">
									{button(
										{ answer: copy.perCourse.answer, into: course.id },
										copy.perCourse.label,
									)}
								</div>
							)
						}
					/>
				))}
			</div>
			<div className="space-y-2 border-t px-4 py-3 text-sm sm:px-5">
				{copy.overall.length > 0 ? (
					<div className="flex flex-wrap gap-2">
						{copy.overall.map((choice) => (
							<Fragment key={choice.answer}>
								{button({ answer: choice.answer, into: null }, choice.label)}
							</Fragment>
						))}
					</div>
				) : null}
				<p className="text-muted-foreground" aria-live="polite">
					{note ??
						(question.answer === null ? (
							"Відповіді ще немає."
						) : (
							<>
								Відповідь: {ANSWER_LABELS[question.answer.answer]},{" "}
								<Ago iso={question.answer.decided_at} />.
							</>
						))}
				</p>
				{error === null ? null : (
					<p role="alert" className="text-destructive">
						{error}
					</p>
				)}
			</div>
		</div>
	);
}

export function SyncQuestionList() {
	const questions = useUkmaDataSyncQuestionsList({ limit: SHOWN }, NO_RETRY);
	if (questions.isLoading) {
		return <Skeleton className="h-64 rounded-xl" />;
	}
	if (questions.error) {
		return (
			<UkmaDataError
				error={questions.error}
				title="Не вдалося завантажити питання"
				onRetry={() => void questions.refetch()}
				isRetrying={questions.isRefetching}
			/>
		);
	}
	const items = questions.data?.items ?? [];
	if (items.length === 0) {
		return (
			<Empty className="border">
				<EmptyHeader>
					<EmptyMedia variant="icon">
						<HelpCircle />
					</EmptyMedia>
					<EmptyTitle>Питань немає</EmptyTitle>
					<EmptyDescription>
						САЗ і сайт групують дисципліни однаково.
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	}
	return (
		<>
			<SettleUnrated />
			<ul className="space-y-3" aria-label="Питання">
				{items.map((question) => (
					<li key={question.id}>
						<QuestionCard question={question} />
					</li>
				))}
			</ul>
			{questions.data?.next_after ? (
				<p className="text-sm text-muted-foreground">
					Показано перші {SHOWN}: спершу без відповіді, потім з найбільшою
					кількістю оцінок. Решта з'явиться тут, коли ці отримають відповідь.
				</p>
			) : null}
			<ApplyAnswers />
		</>
	);
}
