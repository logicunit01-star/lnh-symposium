"use client";
import { useEffect } from "react";

/** Scrolls to an element after a server-action redirect (the redirect drops the #fragment). */
export function ScrollTo({ id }: { id: string }) {
  useEffect(() => { document.getElementById(id)?.scrollIntoView({ block: "start" }); }, [id]);
  return null;
}
