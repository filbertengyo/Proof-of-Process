import { createFileRoute } from "@tanstack/react-router";
import { PaintCanvas } from "#/paint/PaintCanvas.tsx";

export const Route = createFileRoute("/draw")({ component: PaintCanvas });
