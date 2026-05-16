import { ALL_GROUP_ID, type Group } from "@/lib/sector-watch-store";

export interface GroupBarProps {
  groups: Group[];
  activeGroupId: string;
  onSelectGroup: (groupId: string) => void;
  onCreateGroup: () => void;
  onEditGroup: (groupId: string) => void;
}

/**
 * Vertical sidebar group list matching the Lovable `.sw-group-list` design.
 * Renders inside the sidebar <aside> of SectorWatchView.
 */
export function GroupBar({
  groups,
  activeGroupId,
  onSelectGroup,
  onCreateGroup,
  onEditGroup,
}: GroupBarProps) {
  const allGroup = groups.find((g) => g.id === ALL_GROUP_ID);
  const otherGroups = groups.filter((g) => g.id !== ALL_GROUP_ID);
  const orderedGroups: Group[] = allGroup ? [allGroup, ...otherGroups] : otherGroups;

  return (
    <div className="sw-group-list">
      {orderedGroups.map((group) => {
        const isActive = group.id === activeGroupId;
        const showEdit = group.id !== ALL_GROUP_ID;
        const count = group.builtin ? "" : String(group.tickerIds.length);

        return (
          <button
            key={group.id}
            type="button"
            className={`sw-group-item${isActive ? " active" : ""}`}
            onClick={() => onSelectGroup(group.id)}
          >
            {/* Icon */}
            {group.id === ALL_GROUP_ID ? (
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="3" width="7" height="7" />
                <rect x="14" y="3" width="7" height="7" />
                <rect x="3" y="14" width="7" height="7" />
                <rect x="14" y="14" width="7" height="7" />
              </svg>
            ) : (
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
              </svg>
            )}

            <span>{group.name}</span>
            {count && <span className="sw-count">{count}</span>}

            {showEdit && (
              <span
                className="sw-group-edit"
                role="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.stopPropagation();
                  onEditGroup(group.id);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.stopPropagation();
                    onEditGroup(group.id);
                  }
                }}
              >
                编辑
              </span>
            )}
          </button>
        );
      })}

      {/* Create group button */}
      <button type="button" className="sw-group-item" onClick={onCreateGroup}>
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
        <span>新建分组</span>
      </button>
    </div>
  );
}
