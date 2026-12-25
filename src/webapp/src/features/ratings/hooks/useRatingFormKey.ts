import { useState } from "react";

interface RatingFormTarget {
	readonly isOpen: boolean;
	readonly courseId: string;
	readonly ratingId: string | undefined;
}

export function useRatingFormKey({
	isOpen,
	courseId,
	ratingId,
}: RatingFormTarget): number {
	const [last, setLast] = useState({ key: 0, isOpen, courseId, ratingId });
	const reopened = isOpen && !last.isOpen;
	const switchedCourse = courseId !== last.courseId;
	const ratingChanged = ratingId !== last.ratingId;
	const switchedRating = ratingChanged && !!ratingId && !!last.ratingId;

	if (isOpen !== last.isOpen || switchedCourse || ratingChanged) {
		const startsOver = reopened || switchedCourse || switchedRating;
		setLast({
			key: startsOver ? last.key + 1 : last.key,
			isOpen,
			courseId,
			ratingId,
		});
	}

	return last.key;
}
