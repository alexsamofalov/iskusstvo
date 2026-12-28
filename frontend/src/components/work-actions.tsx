import type { ReactNode } from "react";
import { ShareButton } from "./share-button";
import { LikeButton, SaveButton, type WorkRef } from "./work-state";

/** The look of a button in the row, for one added through `children`. */
export const WORK_ACTION =
  "inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-medium aria-pressed:text-accent";

/**
 * The like, share and save row under a work. A guest who likes or saves is asked to sign in.
 * Without `work` (a pair of paintings, say) it only shares.
 */
export function WorkActions({
  title,
  path,
  noun,
  work,
  like = true,
  save = true,
  className = "",
  children,
}: {
  title: string;
  path: string;
  /** "painting", "poem"…: for labels and the account dialog's question. */
  noun: string;
  work?: WorkRef;
  like?: boolean;
  save?: boolean;
  className?: string;
  /** More buttons at the end of the row ("Add to playlist"). */
  children?: ReactNode;
}) {
  return (
    <div className={`flex flex-wrap gap-1 ${className}`}>
      {work && like && <LikeButton work={work} noun={noun} className={WORK_ACTION} />}
      <ShareButton title={title} path={path} className={WORK_ACTION} />
      {work && save && <SaveButton work={work} noun={noun} className={WORK_ACTION} />}
      {children}
    </div>
  );
}
