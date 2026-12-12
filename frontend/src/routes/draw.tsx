import { createFileRoute } from "@tanstack/react-router";
import { DrawPage } from "#/session/DrawPage.tsx";

export const Route = createFileRoute("/draw")({ component: DrawPage });
