import { Array, pipe } from "effect";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

const formatInitials = (name: string): string =>
  pipe(
    name.trim().split(/\s+/),
    Array.take(2),
    Array.map((part) => part.charAt(0)),
    Array.join(""),
  ).toUpperCase();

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
      <AvatarFallback>{formatInitials(member.name)}</AvatarFallback>
    </Avatar>
  );
}
