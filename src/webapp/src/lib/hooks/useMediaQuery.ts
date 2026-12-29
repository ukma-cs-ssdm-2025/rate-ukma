import { useEffect, useState } from "react";

function getMatches(query: string) {
	return globalThis.matchMedia(query).matches;
}

function useMediaQuery(query: string) {
	const [matches, setMatches] = useState(() => getMatches(query));

	useEffect(() => {
		const mediaQuery = globalThis.matchMedia(query);
		const handleChange = (event: MediaQueryListEvent) => {
			setMatches(event.matches);
		};

		setMatches(mediaQuery.matches);
		mediaQuery.addEventListener("change", handleChange);

		return () => {
			mediaQuery.removeEventListener("change", handleChange);
		};
	}, [query]);

	return matches;
}

export { useMediaQuery };
