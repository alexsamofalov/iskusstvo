import { AccountButton } from "./accounts";
import { BookmarkIcon, HeartIcon } from "./icons";
import { ShareButton } from "./share-button";

const ACTION =
  "inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-medium";

/**
 * The like, share and save row under a work. Share works now; the others ask for an
 * account. `on` is the card's colour: page or the dark music card.
 */
export function WorkActions({
  title,
  path,
  noun,
  like = true,
  save = true,
  className = "",
}: {
  title: string;
  path: string;
  /** "painting", "poem"…: for the account dialog's question. */
  noun: string;
  like?: boolean;
  save?: boolean;
  className?: string;
}) {
  return (
    <div className={`flex flex-wrap gap-1 ${className}`}>
      {like && (
        <AccountButton title={`Like this ${noun}?`} className={ACTION}>
          <HeartIcon />
          Like
        </AccountButton>
      )}
      <ShareButton title={title} path={path} className={ACTION} />
      {save && (
        <AccountButton title={`Save this ${noun}?`} className={ACTION}>
          <BookmarkIcon />
          Save
        </AccountButton>
      )}
    </div>
  );
}
