import { Link, useParams } from "react-router";
import { useWorkspace } from "../shell/workspace-context";

// A stand-in until the item screen (W4), so the links in the list lead somewhere.
export function ItemPlaceholder() {
  const workspace = useWorkspace();
  const { number } = useParams();
  return (
    <div className="page">
      <h1>
        {workspace.key_prefix}-{number}
      </h1>
      <p className="k2">The item screen comes later.</p>
      <p>
        <Link to={`/w/${workspace.id}`}>Back to the list</Link>
      </p>
    </div>
  );
}
