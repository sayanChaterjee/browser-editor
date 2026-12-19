"use client";

import { useState } from "react";
import type { Contest } from "@/lib/adminApi";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Modal, ModalBody, ModalFooter } from "@/components/ui/modal";
import { Spinner } from "@/components/ui/spinner";

interface Props {
  contest: Contest;
  onCancel: () => void;
  /** Deletes it; a rejection is shown here */
  onDelete: () => Promise<void>;
}

/** Deleting takes every entry and score with it, so the admin types the title first. */
export default function DeleteContestModal({ contest, onCancel, onDelete }: Props) {
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const title = contest.title.trim();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleting(true);
    setError(null);
    try {
      await onDelete();
    } catch (err) {
      setError((err instanceof Error && err.message) || "Failed to delete contest");
      setDeleting(false);
    }
  };

  return (
    <Modal onClose={deleting ? undefined : onCancel}>
      <form onSubmit={submit}>
        <ModalBody
          title="Delete this contest?"
          description="Its participants, entries, scores, results and replays are deleted for good. Students keep their own projects. Export the CSV first if you need a record."
        >
          <Label htmlFor="delete-title" className="mt-4 block">
            Type <span className="break-words text-foreground">{title}</span> to confirm
          </Label>
          <Input
            id="delete-title"
            className="mt-1.5"
            autoFocus
            autoComplete="off"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
          {error && (
            <p role="alert" className="mt-3 text-[13px] text-destructive">
              {error}
            </p>
          )}
        </ModalBody>
        <ModalFooter>
          <Button type="button" variant="secondary" onClick={onCancel} disabled={deleting}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" disabled={deleting || typed.trim() !== title}>
            {deleting && <Spinner />} Delete contest
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
