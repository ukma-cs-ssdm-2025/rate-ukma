import { useAuth } from "@/lib/auth/useAuth";
import { useFeatureFlags } from "@/lib/feature-flags/useFeatureFlag";
import { navigationItems } from "./navigationData";
import type { NavigationItem } from "./navigationData";

export function useNavigationItems(): NavigationItem[] {
	const { flags } = useFeatureFlags();
	const { personalPlanAvailable } = useAuth();
	return navigationItems.filter(
		(item) =>
			(!item.flag || flags[item.flag]) &&
			(!item.needsPersonalPlan || personalPlanAvailable),
	);
}
