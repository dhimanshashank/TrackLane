import type { RecordItem, Round } from "../../api/record";

// Only references. A branch name, a merge request number, a commit count. Never code.
export function GitPanel({ item, round }: { item: RecordItem; round: Round }) {
  const branch = round.git_refs.filter((ref) => ref.kind === "branch").at(-1);
  const mr = round.git_refs.filter((ref) => ref.kind === "merge_request").at(-1);
  const commits = round.git_refs.filter((ref) => ref.kind === "commit").length;
  const clickup = item.external_source === "clickup" ? item.external_id : null;

  return (
    <section className="inspector-section" aria-label="Git and links">
      <header className="inspector-head">
        <h2>Git and links</h2>
      </header>
      <dl className="git-list">
        <dt>Branch</dt>
        <dd className="tl-mono">{branch ? branch.ref : "None"}</dd>
        <dt>Merge request</dt>
        <dd className="tl-mono">{mr ? `!${mr.ref} ${mr.mr_state ?? ""}`.trim() : "None"}</dd>
        <dt>Commits</dt>
        <dd className="tl-mono">{commits}</dd>
        <dt>ClickUp</dt>
        <dd className="tl-mono">{clickup ?? "None"}</dd>
      </dl>
      <p className="k3 inspector-pad">
        References only. Source code and diffs stay in your repository.
      </p>
    </section>
  );
}
