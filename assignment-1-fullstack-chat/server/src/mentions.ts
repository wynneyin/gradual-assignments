import type { IUser } from './models/User';

const MENTION_PATTERN = /@([a-z0-9_]+)/gi;

/**
 * Resolves `@username` tokens in a message against the members of the
 * conversation. Only members can be mentioned; unknown tokens are ignored.
 */
export function extractMentionedUserIds(
  content: string,
  members: Pick<IUser, '_id' | 'username'>[],
): string[] {
  const byUsername = new Map(
    members.map((member) => [member.username.toLowerCase(), String(member._id)]),
  );
  const ids = new Set<string>();

  for (const match of content.matchAll(MENTION_PATTERN)) {
    const id = byUsername.get(match[1].toLowerCase());
    if (id) ids.add(id);
  }

  return [...ids];
}
