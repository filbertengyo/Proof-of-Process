import { RouterProvider } from "@tanstack/react-router";
import ReactDOM from "react-dom/client";
import { loadEnv } from "./env";
import { getRouter } from "./router";

const rootElement = document.getElementById("app");
if (!rootElement) throw new Error("index.html has no #app element");

loadEnv().then(
	() => {
		const router = getRouter();

		if (!rootElement.innerHTML) {
			const root = ReactDOM.createRoot(rootElement);
			root.render(<RouterProvider router={router} />);
		}
	},
	(err: unknown) => {
		console.error(err);
		rootElement.textContent = `Could not load the app's configuration: ${err}`;
	},
);
