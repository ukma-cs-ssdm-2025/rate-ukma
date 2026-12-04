import type { ProductEvent } from "@/lib/api/generated";
import { eventsCreate } from "@/lib/api/generated";

export function sendProductEvent(event: ProductEvent): void {
	eventsCreate(event).catch(() => undefined);
}
