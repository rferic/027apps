import { notFound } from "next/navigation";

/** The route is request-time: a module screen always resolves the key first. */
export const instant = false;

/**
 * `/app/<key>` for a module whose own screen does not exist yet. OweNo and
 * NotNow land here until tasks 06 and 09 add `/app/owe-no` and `/app/todo`,
 * which take precedence over this dynamic segment. Unknown keys answer the
 * same readable 404: never an invented screen.
 */
export default async function ModuleScreenPage({
  params,
}: {
  params: Promise<{ module: string }>;
}) {
  await params;
  notFound();
}
