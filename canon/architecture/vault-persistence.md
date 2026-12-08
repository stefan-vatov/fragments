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
  - tests/draft-ledger.test.ts
  - tests/stored-drafts.test.ts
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
version. The change is detected in the file content Obsidian reads for the
write. Obsidian does not lock the file between that read and its own write,
so an external write that lands in between (typically under a millisecond,
longer when Obsidian is busy or the disk is slow) is not detected and is
overwritten; the same limit applies to scratchpad saves.
The editor keeps the local draft visible and states the conflict in
place, without timing out, until the user chooses. While the conflict stands,
automatic saves stop, the save control does not offer a write, and operations
that must persist the draft first (rename, move, trash) are refused instead of
overwriting the file. Leaving the note and returning keeps both the draft and
the conflict; returning never adopts the file silently. Copying the draft out
is offered beside an explicit "Load file version", which discards the note's
draft and adopts the file as it is on disk once queued saves for that note
have settled. Saves resume against the adopted file; a discarded draft never
returns.

A draft belongs to its note's file, not to a path. Obsidian keeps one file
for a note through every rename or move it reports and makes a new one for
each create; the open editor, its draft and its saves follow that file. A
keystroke is saved only into the file being edited, at its current path: a
save that runs after the note was renamed or moved writes at the new path,
and a save whose file is gone, or has left the library, when the write runs
writes nothing and keeps the draft. No event at a path (an intermediate
indexing gap, a late vault event, a save completing after a rename, a file
created where the note was) moves a draft or the open editor to another
file. A draft is never dropped silently.

A delete of a note, or of a folder above it, keeps the note's unsaved, failed
or conflicted draft in the recovery block, whether the note was open or
another note was. A move out of the library (an Obsidian rename or move to a
path outside the library folder, or a change of the library folder that
leaves the note outside) does the same and releases the open editor. Kept
drafts for several notes are offered one after another. The block names the
note each draft came from by its last known title and says why it was kept
(the snippet was deleted, it moved out of the library, or the draft is from an
earlier session); while more than one is queued it says which of how many it
is. Its status text changes with each draft, so the next one is announced.
Each draft can be copied out or dismissed; a dismissed draft never returns.

A draft kept for a deleted note is claimable by its note's last path until it
is dismissed or a note arrives at that path. The first note that then appears
at that path from outside Fragments (an external create; a rename or move
that Obsidian reports, of an open or a not-open note; or a change of the
library folder that brings a note already at that path into the library) and
has no draft of its own is that note re-created: the kept draft returns as its conflict as above, whatever state
the draft was in, is never written over the new file, and the recovery block
stops offering it at once. A note that Fragments itself creates at that path,
or renames or moves onto it, is not a re-creation: it opens as it is, without
a conflict. A note that arrives at that path with its own draft keeps that
draft, with its conflict if it had one. In both cases the kept draft stays in
the recovery block and no later note at that path claims it. A path a note
was renamed or moved away from holds no claim, and a draft kept because its
note moved out of the library, or from an earlier session, is never claimed
by path.

A local rename retains the selected file and typed title while metadata writes
settle. A rename or move that Obsidian reports as a rename (one made through
Obsidian while the vault is open, such as from its file explorer or another
plugin) within the configured library, of the open note or of a folder above
it, retains the open editor and its draft, including keys typed while the move
lands, even when that note is outside the current list filter. It is not a
removal: keyboard focus stays where it was. Focus in the note's text, title or
language field stays there. Focus on the note's list row returns to that row,
under its new path, once the list shows it again; a rename or move of the note
file itself keeps the row, so focus never leaves it. When the note settles
outside the current list (moved out of its scope), focus moves to the list
search, the note stays open and the scope stays unchanged. An open tag field
stays open with its uncommitted text and focus; the move commits nothing, and
the tags are written to the note's new path only when the user commits them.

A rename or move made on disk outside Obsidian arrives as a delete of the old
path and a create at the new one, and is handled as both: the old note is
removed, its draft is kept in the recovery block as for a delete, and the
file at the new path is a different note with the content on disk. Only a
real removal of the open note (a delete, a rename or move made on disk outside
Obsidian, or a move out of the library) may move focus or switch the editor.

Drafts follow their note through a rename or move that Obsidian reports
within the library, whether the note is open or not and whatever the draft's
state; returning to the note at its new path shows the draft, with its
conflict if it had one, and never adopts the file silently. A note that
appears at a path another note was renamed or moved away from, or passed
through, is its own note: it shows and saves its own content, never receives
the moved note's draft, and never reads or writes the moved note's file. A
draft kept because its note left the library returns to that note, with its
state, when Obsidian reports the same file renamed or moved back into the
library, when a change of the library folder brings it back in, or when
Fragments next sees that same file inside the library through a change to
it; until then it stays in the recovery block.

Kept drafts survive closing the view, a plugin reload and a restart. Drafts
whose save failed or conflicted and drafts in the recovery block are written
to the plugin's data shortly after they change; closing the view or unloading
the plugin also writes every unsaved draft. When the view opens again they
return in the recovery block as drafts from an earlier session, named by their
note's last known title; they are not attached to any note, not claimed by
path and not written to any file. One whose path already holds exactly its
text is dropped. A failure to write them is reported.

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
