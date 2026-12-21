import type { ReactNode } from "react";

import { Monitor, Moon, Sun } from "lucide-react";

import type { FeatureFlagName } from "@/lib/feature-flags/useFeatureFlag";

export type NavigationItem = {
	label: string;
	href: string;
	flag?: FeatureFlagName;
	badge?: string;
	needsPersonalPlan?: boolean;
};

export type ThemeOption = "light" | "dark" | "system";

export const navigationItems: NavigationItem[] = [
	{ label: "Дисципліни", href: "/" },
	{ label: "Мої оцінки", href: "/my-ratings" },
	{
		label: "Мій ІНП",
		href: "/plan",
		flag: "fe_personal_plan",
		badge: "нове",
		needsPersonalPlan: true,
	},
];

export const themeOptions: {
	value: ThemeOption;
	label: string;
	icon: (props: { className?: string }) => ReactNode;
}[] = [
	{ value: "light", label: "Світла", icon: (props) => <Sun {...props} /> },
	{ value: "dark", label: "Темна", icon: (props) => <Moon {...props} /> },
	{
		value: "system",
		label: "Система",
		icon: (props) => <Monitor {...props} />,
	},
];
