import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
	return (
		<main className="grid h-screen place-items-center bg-gray-100 text-gray-900">
			<div className="flex flex-col items-center gap-4">
				<h1 className="text-2xl font-semibold">Proof of Process</h1>
				<Link
					to="/draw"
					className="rounded border border-gray-900 bg-gray-900 px-4 py-2 text-sm text-white hover:bg-gray-700"
				>
					Go to canvas
				</Link>
			</div>
		</main>
	);
}
