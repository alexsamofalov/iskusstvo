"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAskForAccount } from "@/components/accounts";
import { CheckIcon, CloseIcon, LockIcon, PlusIcon } from "@/components/icons";
import type { CollectionType } from "@/gql/graphql";
import { CollectionForm } from "./collection-form";
import {
  createCollection,
  pickerCollections,
  setInCollection,
  updateCollection,
  type CollectionFields,
  type PickerCollection,
  type Ref,
} from "./collections.actions";

/** What the dialog is asked to do. */
type Request =
  /** Put works in one of your galleries (or playlists), or a new one. */
  | { mode: "save"; type: CollectionType; works: Ref[]; noun: string }
  /** Make a new, empty one (or with works you liked), then open it. */
  | { mode: "new"; type: CollectionType }
  /** Change a collection's name, description or visibility. */
  | { mode: "edit"; type: CollectionType; id: string; fields: CollectionFields };

const DialogContext = createContext<((request: Request) => void) | null>(null);

/** Opens the gallery and playlist dialog: save to, new, edit. */
export function useCollectionsDialog() {
  const open = useContext(DialogContext);
  if (!open) throw new Error("CollectionsDialogProvider is missing");
  return open;
}

const noun = (type: CollectionType) => (type === "PLAYLIST" ? "playlist" : "gallery");

export function CollectionsDialogProvider({
  signedIn,
  children,
}: {
  signedIn: Promise<boolean>;
  children: ReactNode;
}) {
  const [request, setRequest] = useState<Request | null>(null);
  const [member, setMember] = useState<boolean | null>(null);
  const ask = useAskForAccount();
  useEffect(() => {
    let live = true;
    Promise.resolve(signedIn)
      .then((s) => live && setMember(s))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [signedIn]);
  const open = useCallback(
    (r: Request) => {
      if (member === false) {
        ask(r.mode === "save" ? `Save this ${r.noun} to a ${noun(r.type)}?` : `Make a ${noun(r.type)}?`);
        return;
      }
      setRequest(r);
    },
    [member, ask],
  );
  const close = () => setRequest(null);
  return (
    <DialogContext.Provider value={open}>
      {children}
      {request && (
        <Dialog
          key={JSON.stringify(request)}
          request={request}
          onClose={close}
          onSignedOut={() => {
            close();
            setMember(false);
            ask(`Sign in again to keep your ${noun(request.type)}s?`);
          }}
        />
      )}
    </DialogContext.Provider>
  );
}

function Dialog({
  request,
  onClose,
  onSignedOut,
}: {
  request: Request;
  onClose: () => void;
  onSignedOut: () => void;
}) {
  const router = useRouter();
  const [step, setStep] = useState<"pick" | "form">(request.mode === "save" ? "pick" : "form");
  const [list, setList] = useState<PickerCollection[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const kind = noun(request.type);
  // A new function each time the provider renders: kept aside so loading doesn't start over.
  const signedOut = useRef(onSignedOut);
  useEffect(() => {
    signedOut.current = onSignedOut;
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const show = useCallback((answer: Awaited<ReturnType<typeof pickerCollections>>) => {
    if (answer.ok) {
      setList(answer.value);
      if (!answer.value.length) setStep("form");
    } else if (answer.signedOut) signedOut.current();
    else setError(answer.error);
  }, []);
  const load = async () => {
    if (request.mode === "save") show(await pickerCollections(request.type, request.works));
  };
  useEffect(() => {
    if (request.mode !== "save") return;
    let live = true;
    pickerCollections(request.type, request.works).then(
      (answer) => live && show(answer),
      () => live && setError("Something went wrong. Try again."),
    );
    return () => {
      live = false;
    };
  }, [request, show]);

  async function toggle(c: PickerCollection) {
    if (request.mode !== "save" || busy) return;
    setBusy(true);
    setError(undefined);
    setList((l) => l?.map((x) => (x.id === c.id ? { ...x, has: !c.has } : x)) ?? l);
    const answer = await setInCollection(c.id, request.works, !c.has);
    setBusy(false);
    if (answer.ok) {
      setList((l) =>
        l?.map((x) =>
          x.id === c.id
            ? { ...x, itemCount: Math.max(0, x.itemCount + (c.has ? -1 : 1) * request.works.length) }
            : x,
        ) ?? l,
      );
      router.refresh();
      return;
    }
    setList((l) => l?.map((x) => (x.id === c.id ? c : x)) ?? l);
    if (answer.signedOut) onSignedOut();
    else setError(answer.error);
  }

  async function submit(fields: CollectionFields, start: Ref[]) {
    setBusy(true);
    setError(undefined);
    if (request.mode === "edit") {
      const answer = await updateCollection(request.id, fields);
      setBusy(false);
      if (answer.ok) {
        onClose();
        router.refresh();
      } else if (answer.signedOut) onSignedOut();
      else setError(answer.error);
      return;
    }
    const works = request.mode === "save" ? [...request.works, ...start] : start;
    const seen = new Set<string>();
    const unique = works.filter((w) => !seen.has(`${w.kind}:${w.id}`) && seen.add(`${w.kind}:${w.id}`));
    const answer = await createCollection(request.type, fields, unique);
    setBusy(false);
    if (!answer.ok) {
      if (answer.signedOut) onSignedOut();
      else setError(answer.error);
      return;
    }
    if (request.mode === "new") {
      onClose();
      router.push(`/${kind === "playlist" ? "playlists" : "galleries"}/${answer.value.id}`);
      return;
    }
    setStep("pick");
    await load();
    router.refresh();
  }

  const title =
    request.mode === "edit"
      ? `Edit ${kind}`
      : step === "form"
        ? `New ${kind}`
        : request.type === "PLAYLIST"
          ? "Add to playlist"
          : "Save to gallery";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="collections-title"
        className="flex max-h-[min(860px,100%)] w-full max-w-[680px] flex-col overflow-hidden rounded-xl bg-surface shadow-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-line px-8 py-6">
          <h2 id="collections-title" className="font-display text-[34px] leading-tight font-medium">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex size-11 items-center justify-center rounded-full hover:bg-chip"
          >
            <CloseIcon />
          </button>
        </div>
        {step === "form" ? (
          <CollectionForm
            type={request.type}
            editing={request.mode === "edit" ? request.fields : undefined}
            including={
              request.mode === "save"
                ? `This ${request.noun} goes in it${request.works.length > 1 ? " with the rest of the set" : ""}.`
                : undefined
            }
            busy={busy}
            error={error}
            onCancel={() => (request.mode === "save" && list?.length ? setStep("pick") : onClose())}
            onSubmit={(fields, start) => void submit(fields, start)}
          />
        ) : (
          <>
            <div className="flex flex-col overflow-y-auto px-4 py-3">
              {list === null && !error && <div className="m-4 h-32 rounded bg-well" aria-busy="true" />}
              <ul>
                {list?.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={c.has}
                      onClick={() => void toggle(c)}
                      className="flex w-full items-center gap-4 rounded-lg px-4 py-3 text-left hover:bg-chip"
                    >
                      <span
                        className={`flex size-6 shrink-0 items-center justify-center rounded border ${c.has ? "border-ink bg-ink text-surface" : "border-line-strong"}`}
                      >
                        {c.has && <CheckIcon size={15} />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{c.name}</span>
                        <span className="flex items-center gap-1 text-[13px] text-muted">
                          {c.visibility === "PRIVATE" && <LockIcon size={12} />}
                          {c.visibility === "PRIVATE" ? "Private" : "Public"} ·{" "}
                          {c.itemCount} {request.type === "PLAYLIST" ? "piece" : "work"}
                          {c.itemCount === 1 ? "" : "s"}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {error && (
                <p role="alert" className="px-4 py-2 text-sm text-danger">
                  {error}
                </p>
              )}
            </div>
            <div className="flex justify-between gap-3 border-t border-line px-8 py-5">
              <button
                type="button"
                onClick={() => {
                  setError(undefined);
                  setStep("form");
                }}
                className="inline-flex h-11 items-center gap-2 rounded-full border border-line-strong px-5 text-sm font-medium"
              >
                <PlusIcon size={16} />
                New {kind}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="h-11 rounded-full bg-ink px-6 text-sm font-semibold text-surface"
              >
                Done
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** "Save to gallery" (or "Add to playlist") for one work or a set of them. */
export function SaveToCollectionButton({
  works,
  noun: what,
  type = "GALLERY",
  className,
  children,
}: {
  works: Ref[];
  /** "painting", "set"…: for the dialog's words. */
  noun: string;
  type?: CollectionType;
  className?: string;
  children: ReactNode;
}) {
  const open = useCollectionsDialog();
  return (
    <button
      type="button"
      className={className}
      onClick={() => open({ mode: "save", type, works, noun: what })}
    >
      {children}
    </button>
  );
}

/** "New gallery" (or playlist): the form, then the new page. */
export function NewCollectionButton({
  type,
  className,
  children,
}: {
  type: CollectionType;
  className?: string;
  children: ReactNode;
}) {
  const open = useCollectionsDialog();
  return (
    <button type="button" className={className} onClick={() => open({ mode: "new", type })}>
      {children}
    </button>
  );
}
