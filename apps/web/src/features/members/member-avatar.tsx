import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { initials } from "@/lib/initials";

export function MemberAvatar({
  member,
  className,
}: {
  member: { name: string; image?: string | null | undefined };
  className?: string;
}) {
  return (
    <Avatar aria-hidden className={className}>
      <AvatarImage src={member.image ?? undefined} alt="" />
      <AvatarFallback>{initials(member.name)}</AvatarFallback>
    </Avatar>
  );
}
