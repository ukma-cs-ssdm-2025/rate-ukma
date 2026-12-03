import {
	ProductEventNameEnum,
	RatingFormSourceEnum,
} from "@/lib/api/generated";
import { sendProductEvent } from "@/lib/events/sendProductEvent";

const COURSE_PAGE = "/courses/$courseId";

const PAGE_BY_SOURCE = {
	[RatingFormSourceEnum.course_page]: COURSE_PAGE,
	[RatingFormSourceEnum.after_review]: COURSE_PAGE,
	[RatingFormSourceEnum.rate_next]: COURSE_PAGE,
	[RatingFormSourceEnum.my_ratings]: "/my-ratings",
} satisfies Record<RatingFormSourceEnum, string>;

export function sendRatingFormOpened(
	source: RatingFormSourceEnum,
	course: string | undefined,
): void {
	sendProductEvent({
		name: ProductEventNameEnum.rating_form_opened,
		page: PAGE_BY_SOURCE[source],
		course,
		source,
	});
}
