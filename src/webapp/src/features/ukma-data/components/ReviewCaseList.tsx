import { useId, useState } from "react";

import { useQueries, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { parseAsInteger, parseAsStringEnum, useQueryStates } from "nuqs";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import type { UkmaDataReviewCase } from "@/lib/api/generated";
import {
	getUkmaDataStudentCaseRetrieveQueryOptions,
	useUkmaDataReviewCaseDecide,
} from "@/lib/api/generated";
import {
	caseActionError,
	groupDecideConfirm,
	groupDecideLabel,
	groupResultText,
} from "../caseActions";
import {
	caseDetail,
	caseKinds,
	caseStatuses,
	caseTitle,
	detailsFailedText,
	formatDateTime,
	groupCases,
	KIND_SEGMENTS,
	receivedText,
	STATUS_LABELS,
	STATUS_SEGMENTS,
	waitedFor,
} from "../reviewCases";
import type { CaseGroup } from "../reviewCases";
import { SAME_PERSON_VERDICTS, studentSummary } from "../studentCase";
import type { StudentSummary } from "../studentCase";
import { formatCount } from "../syncFormat";
import { invalidateCaseQueries, NO_RETRY } from "../syncQueries";
import { Guarded } from "./CaseActions";
import { DataSegments } from "./DataBits";
import { ResultLine } from "./ResultLine";
import type { ActionResult } from "./ResultLine";

const ALL = "all";

const kindParser = parseAsStringEnum([...caseKinds, ALL]);
const statusParser = parseAsStringEnum([...caseStatuses, ALL]);

export function useCaseFilterParams() {
	return useQueryStates({
		kind: kindParser.withDefault(ALL),
		status: statusParser.withDefault("open"),
		page: parseAsInteger.withDefault(1),
	});
}

const STATUS_VARIANTS = {
	open: "soft",
	decided: "success",
	obsolete: "outline",
} as const;

function FilterRow({
	label,
	children,
}: Readonly<{ label: string; children: React.ReactNode }>) {
	return (
		<div className="flex min-w-0 items-center gap-3">
			<span className="w-10 shrink-0 text-sm text-muted-foreground">
				{label}
			</span>
			{children}
		</div>
	);
}

export function ReviewCaseFilters() {
	const [{ kind, status }, setParams] = useCaseFilterParams();
	return (
		<div className="flex flex-col gap-3">
			<FilterRow label="Стан">
				<DataSegments
					label="Стан"
					value={status}
					onChange={(value) => void setParams({ status: value, page: 1 })}
					items={[
						...caseStatuses.map((item) => ({
							value: item,
							label: STATUS_SEGMENTS[item],
						})),
						{ value: ALL, label: "Усі" },
					]}
				/>
			</FilterRow>
			<FilterRow label="Тип">
				<DataSegments
					label="Тип"
					value={kind}
					onChange={(value) => void setParams({ kind: value, page: 1 })}
					items={[
						{ value: ALL, label: "Усі" },
						...caseKinds.map((item) => ({
							value: item,
							label: KIND_SEGMENTS[item],
						})),
					]}
				/>
			</FilterRow>
		</div>
	);
}

export function useCaseSearch() {
	const [{ kind, status, page }] = useCaseFilterParams();
	return { kind, status, page };
}

function CaseRow({
	reviewCase,
	summary,
}: Readonly<{
	reviewCase: UkmaDataReviewCase;
	summary: StudentSummary | undefined;
}>) {
	const search = useCaseSearch();
	return (
		<li className="relative flex flex-col gap-1.5 px-4 py-3 text-sm hover:bg-muted/50 sm:grid sm:grid-cols-[minmax(0,1fr)_8rem_9rem] sm:items-start sm:gap-x-4 sm:px-5">
			<div className="min-w-0">
				<Link
					to="/data/cases/$caseId"
					params={{ caseId: reviewCase.id }}
					search={search}
					className="font-medium break-words after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
				>
					{summary?.title ?? caseTitle(reviewCase)}
				</Link>
				<p className="text-muted-foreground">
					{summary?.detail ?? caseDetail(reviewCase)}
				</p>
			</div>
			<p className="text-muted-foreground">
				<span title={formatDateTime(reviewCase.opened_at)}>
					{receivedText(reviewCase.opened_at)}
				</span>
			</p>
			<div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end">
				<Badge variant={STATUS_VARIANTS[reviewCase.status]}>
					{STATUS_LABELS[reviewCase.status]}
				</Badge>
				{reviewCase.status === "open" ? (
					<span className="text-muted-foreground">
						чекає {waitedFor(reviewCase.opened_at)}
					</span>
				) : null}
			</div>
		</li>
	);
}

interface GroupProps {
	group: CaseGroup;
	decideEnabled: boolean;
	onResult: (result: ActionResult) => void;
}

function GroupDecide({ group, decideEnabled, onResult }: Readonly<GroupProps>) {
	const queryClient = useQueryClient();
	const decide = useUkmaDataReviewCaseDecide();
	const [confirming, setConfirming] = useState(false);
	const [running, setRunning] = useState(false);
	const open = group.items.filter((item) => item.reviewCase.status === "open");
	if (
		group.verdict === null ||
		!SAME_PERSON_VERDICTS.has(group.verdict) ||
		open.length === 0
	) {
		return null;
	}
	const run = async () => {
		setConfirming(false);
		setRunning(true);
		let done = 0;
		let failure: string | null = null;
		for (const { reviewCase } of open) {
			try {
				await decide.mutateAsync({ caseId: reviewCase.id });
				done += 1;
			} catch (error) {
				failure = caseActionError(error);
				break;
			}
		}
		onResult({
			ok: failure === null,
			text: groupResultText(done, open.length, failure),
		});
		setRunning(false);
		invalidateCaseQueries(queryClient);
	};
	const confirm = groupDecideConfirm(
		open.map((item) => item.summary?.title ?? item.reviewCase.id),
	);
	return (
		<div>
			<Guarded enabled={decideEnabled}>
				<Button
					size="sm"
					disabled={!decideEnabled || running}
					onClick={() => setConfirming(true)}
				>
					{groupDecideLabel(open.length)}
				</Button>
			</Guarded>
			<ConfirmDialog
				open={confirming}
				onOpenChange={setConfirming}
				onConfirm={() => void run()}
				title={confirm.title}
				description={confirm.description}
				confirmText="Закрити справи"
			/>
		</div>
	);
}

function GroupCard({ group, decideEnabled, onResult }: Readonly<GroupProps>) {
	const headingId = useId();
	return (
		<section
			aria-labelledby={headingId}
			className="overflow-hidden rounded-xl border bg-card"
		>
			<div className="flex flex-col gap-3 border-b bg-muted/30 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:px-5">
				<div className="min-w-0 space-y-1">
					<h3 id={headingId} className="font-medium">
						{group.label}{" "}
						<span className="font-normal text-muted-foreground">
							· {formatCount(group.items.length)}
						</span>
					</h3>
					{group.advice ? (
						<p className="text-sm text-muted-foreground">{group.advice}</p>
					) : null}
				</div>
				<GroupDecide
					group={group}
					decideEnabled={decideEnabled}
					onResult={onResult}
				/>
			</div>
			<ul aria-label={group.label} className="divide-y">
				{group.items.map(({ reviewCase, summary }) => (
					<CaseRow
						key={reviewCase.id}
						reviewCase={reviewCase}
						summary={summary}
					/>
				))}
			</ul>
		</section>
	);
}

export function ReviewCaseTable({
	cases,
	decideEnabled,
}: Readonly<{
	cases: readonly UkmaDataReviewCase[];
	decideEnabled: boolean;
}>) {
	const studentIds = cases
		.filter((item) => item.kind === "student_match")
		.map((item) => item.id);
	const found = useQueries({
		queries: studentIds.map((caseId) =>
			getUkmaDataStudentCaseRetrieveQueryOptions(caseId, NO_RETRY),
		),
	});
	const [result, setResult] = useState<ActionResult | null>(null);
	const summaries = new Map<string, StudentSummary>();
	for (const query of found) {
		if (query.data) {
			summaries.set(query.data.id, studentSummary(query.data));
		}
	}
	const failed = found.filter((query) => query.isError);
	const groups = groupCases(cases, summaries);
	return (
		<div aria-label="Справи UKMA Data" role="region" className="space-y-4">
			<ResultLine result={result} />
			{failed.length > 0 ? (
				<div
					role="alert"
					className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3 text-sm"
				>
					<p>{detailsFailedText(failed.length)}</p>
					<Button
						variant="outline"
						size="sm"
						disabled={failed.some((query) => query.isFetching)}
						onClick={() => {
							for (const query of failed) {
								void query.refetch();
							}
						}}
					>
						Спробувати ще
					</Button>
				</div>
			) : null}
			{groups.map((group) => (
				<GroupCard
					key={group.key}
					group={group}
					decideEnabled={decideEnabled}
					onResult={setResult}
				/>
			))}
		</div>
	);
}
