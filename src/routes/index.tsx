import { createFileRoute } from "@tanstack/react-router";
import { Desk } from "@/components/desk";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [{ title: "Менеджер ЦМ — Главная" }],
  }),
  component: Desk,
});
