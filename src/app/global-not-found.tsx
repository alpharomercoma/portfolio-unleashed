// The 404 for URLs that match no route at all. The app has two root layouts
// (the site in (site) and the CMS in (payload)), so there is no single layout
// for Next to wrap a not-found page in; this file brings its own <html>.
import type { Metadata } from "next";
import { Inter, Inter_Tight } from "next/font/google";

import "./(site)/globals.css";
import NotFound from "./(site)/not-found";

const interTight = Inter_Tight({
	subsets: ["latin"],
	variable: "--font-inter-tight",
	display: "swap",
});

const inter = Inter({
	subsets: ["latin"],
	variable: "--font-inter",
	display: "swap",
});

export const metadata: Metadata = {
	title: "Page not found | Alpha Romer Coma",
	robots: { index: false },
};

export default function GlobalNotFound() {
	return (
		<html lang="en">
			<body
				className={`${interTight.variable} ${inter.variable} font-sans antialiased`}
			>
				<NotFound />
			</body>
		</html>
	);
}
