import type { PublishableDTO } from "@pulse/shared";
import { Badge } from "@/components/ui/badge";

export function PublishStatusBadge({
  item,
}: {
  item: Pick<PublishableDTO<unknown>, "status" | "hasUnpublishedChanges" | "published">;
}) {
  if (item.status === "archived") return <Badge variant="outline">Archived</Badge>;
  if (item.published) {
    return item.hasUnpublishedChanges ? (
      <Badge variant="warning">Live · unpublished edits</Badge>
    ) : (
      <Badge variant="success">Live</Badge>
    );
  }
  return <Badge variant="secondary">Draft</Badge>;
}
