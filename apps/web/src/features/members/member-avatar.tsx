import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { initials } from "@/lib/initials";

export function MemberAvatar({
  member,
}: {
  member: { name: string; image?: string | null | undefined };
}) {
  return (
    <Avatar>
      <AvatarImage src={member.image ?? undefined} alt="" />
      <AvatarFallback>{initials(member.name)}</AvatarFallback>
    </Avatar>
  );
}
