---
status: reference
scope: [fragments]
validation:
  - e2e/fragments.spec.mjs
  - e2e/exploration.spec.mjs
  - tests/body-roundtrip.test.tsx
  - tests/vault-frontmatter.test.ts
  - tests/collection-names.test.tsx
  - tests/rename-reject.test.tsx
  - tests/title-case.test.ts
  - tests/tags.test.ts
  - tests/tag-draft-commit.test.tsx
  - tests/unreadable-tag-note.test.tsx
  - tests/stale-read.test.tsx
  - tests/external-rename-draft.test.tsx
  - tests/fragment-conflict-reload.test.tsx
  - tests/failed-draft-replacement.test.tsx
  - tests/deleted-draft-recovery.test.tsx
  - tests/kept-draft-lifecycle.test.tsx
  - tests/scratchpad-conflict.test.tsx
  - tests/scratchpad-external.test.tsx
  - tests/scratchpad-reload.test.tsx
  - tests/scratchpad-reservation.test.tsx
related:
  - ../standards.md
  - ./application-lifecycle.md
---

# Vault persistence

The README's published product contract makes each fragment (a snippet in
the interface) an ordinary Markdown note under the selected vault folder. YAML frontmatter
stores `tags`, `starred`, `language`, and an optional `title`; the Markdown body
is the fragment. These files remain editable in Obsidian or another editor.
Tags committed in the editor are written in a form Obsidian reads as tags:
whitespace becomes `-`; characters other than letters, numbers, marks, `_`,
`-`, `/` and emoji are removed, where emoji include flags, skin-tone
modifiers and variation selectors but not the zero-width joiner, which
Obsidian does not read; repeated slashes collapse and leading or trailing
slashes are dropped; values left empty or made only of ASCII digits
are not written. Tags are lowercased and deduplicated in order, and the editor
names any tag it changed or left out, and any existing tag a commit dropped
(as replaced when a new tag extends or shortens it, otherwise as removed). Tags already in a note are read as
written; a commit whose written form equals the note's tags writes nothing.
A number or boolean in a note's tag list (an unquoted year) is not shown as a
tag, but it is not silently lost either: a commit that writes the tags drops
it and names it as removed.
Collections correspond to subfolders of the library folder.

A new collection name is compared with the existing collections without
regard to case: an existing collection is refused instead of duplicated as
a case variant, and a nested name keeps an existing parent's spelling. A
folder segment containing `\ : * ? " < > |`, or a Windows device name
(`con`, `prn`, `aux`, `nul`, `com1`–`com9`, `lpt1`–`lpt9`, with or without an
extension), is refused with an explanation; the name is never rewritten.
Whitespace around each segment is trimmed and empty segments are dropped.
A segment that then starts with `.` (including one made only of dots), which
Obsidian hides, or ends with `.`, which Windows removes, is refused the same
way. `.` and `..` segments, empty names and segments over 200 bytes stay
refused. Each refusal is a punctuated sentence.

The README's Use section requires Fragments to read external
file changes and avoid overwriting a note changed while a draft was open.
Edits save after a short pause and through the save command. Renames and moves
that would duplicate a fragment name choose an available suffix such as `(1)`
or `(2)`; names compare without regard to case, so `TAKEN` duplicates `Taken`
on every platform. A rename or move that took a suffix names the title it
chose.

A fragment save whose note changed on disk after the draft's baseline was
read is a conflict: the write is refused and the file keeps the external
version. The editor keeps the local draft visible and states the conflict in
place, without timing out, until the user chooses. While the conflict stands,
automatic saves stop, the save control does not offer a write, and operations
that must persist the draft first (rename, move, trash) are refused instead of
overwriting the file. Leaving the note and returning keeps both the draft and
the conflict; returning never adopts the file silently. A draft whose save
failed or conflicted, and whose file was then deleted and re-created at the
same path, returns as such a conflict: it is neither dropped silently nor
written over the new file. A delete without re-creation keeps the deleted
fragment's draft in the recovery block, whether the note was open or another
note was; kept drafts for several deleted notes are offered one after
another. The block names the note each draft came from by its last known
title and, while more than one is queued, says which of how many it is; its
status text changes with each draft, so the next one is announced. A draft offered this way, including an unsaved draft whose note was open
when its file was deleted, is still kept for its note until dismissed, so an
external re-creation before dismissal returns it as the conflict above and the
recovery block stops offering it. A note that Fragments itself
creates at that path, or renames or moves onto it, is not a re-creation: it
opens as it is, without a conflict, and the draft stays in the recovery block. Copying the
draft out is offered beside an explicit "Load file version", which discards
the draft and adopts the file as it is on disk once queued saves for that note
have settled. Saves resume against the adopted file. Dismissing the recovery
block or choosing "Load file version" discards every kept draft for that
note, older ones included; a discarded draft never returns.

A local rename retains the selected file and typed title while metadata writes
settle. A rename or move that Obsidian reports as a rename (one made through
Obsidian while the vault is open, such as from its file explorer or another
plugin) within the configured library, of the open note or of a folder above
it, retains the open editor and its draft, including keys typed while the move
lands, even when that note is outside the current list filter. It is not a
removal: keyboard focus stays where it was. Focus in the note's text, title or
language field stays there. Focus on the note's list row returns to that row,
under its new path, once the list shows it again; when the note settles outside
the current list (moved out of its scope), focus moves to the list search, the
note stays open and the scope stays unchanged. An open tag field stays open
with its uncommitted text and focus; the move commits nothing, and the tags are
written to the note's new path only when the user commits them. Neither an
intermediate indexing gap nor a late vault event authorizes switching the
editor to another note.

A rename or move made on disk outside Obsidian arrives as a delete of the old
path and a create at the new one, and is handled as both: the old note is
removed, its unsaved draft is kept in the recovery block as for a delete, and
the file at the new path is a different note with the content on disk. Only a
real removal of the open note (a delete, a rename or move made on disk outside
Obsidian, or a move out of the library) may move focus or switch the editor.

Drafts follow their note through a rename or move that Obsidian reports. A
note whose save failed or conflicted keeps that draft when it is renamed or
moved while another note is open; returning to it at its new path shows the
draft, with its conflict if it had one, and never adopts the file silently. An
external rename or move of a note onto the path of a kept draft is a
re-creation at that path as above, whether that note was open or not: the
draft returns as its conflict and the recovery block stops offering it. A note
that appears at a path another note was renamed or moved away from is its own
note: it shows and saves its own content and never reads or writes the moved
note's file.

The scratchpad is shared across fragments and persists in
`_fragments-scratchpad.md` inside the selected library folder. It survives
closing the window and is excluded from the snippet list. That reserved
path cannot become a fragment through creation, rename, or move. While the
open pad holds no unsaved local text, an external edit to its file is adopted
in place and becomes the new baseline; an external delete is not adopted (the
visible text stays and the next save re-creates the file). External
scratchpad edits must not be silently overwritten by a pending local draft.
An external-content conflict keeps the local draft visible and fences saves
until an explicit Reload adopts the file. Reload works on its first activation,
including when the textarea blurs or earlier saves are still settling. Temporary
storage failures retain the draft and allow a later save attempt without
discarding the buffer through Reload.

The README's Development section states that no note
content leaves the vault and that Fragments has no telemetry or network calls.
The validation paths above cover storage behavior, not an automated proof
of the absence of network activity.
