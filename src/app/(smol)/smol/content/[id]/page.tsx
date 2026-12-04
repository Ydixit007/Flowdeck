import { notFound } from "next/navigation";
import { ContentEditorPage } from "@/components/smol/content/content-editor";

export const metadata = { title: "Edit content" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ kind?: string }> };

/** `/smol/content/new?kind=blog|landing` starts a page; an id opens one. */
export default async function ContentEditRoute({ params, searchParams }: Props) {
  const { id } = await params;
  const { kind } = await searchParams;
  if (id !== "new" && !/^[a-f\d]{24}$/i.test(id)) notFound();
  return <ContentEditorPage id={id === "new" ? null : id} kind={kind === "landing" ? "landing" : "blog"} />;
}
